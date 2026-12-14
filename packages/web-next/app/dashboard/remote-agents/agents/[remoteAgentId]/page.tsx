"use client"

import {
  RELATIONSHIP_APPROVAL_MODE,
  REMOTE_AGENT_RUNTIME_KIND,
  REMOTE_AGENT_RUNTIME_STATE,
  type TrustLevel,
} from "@synapse/shared"
import Link from "next/link"
import QRCode from "qrcode"
import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import { ArrowLeft, Bot, RefreshCcw, Shield, Trash2 } from "lucide-react"
import { RuntimeKindIcon } from "@/components/runtime-kind-icon"

import { useWorkspace } from "@/app/dashboard/workspace-provider"
import type {
  RelationshipProfileView,
  RemoteAgentGroupTaskGrantsResponseSchemaType,
  RemoteAgentMachineListResponseSchemaType,
  RemoteAgentResponseSchemaType,
  RemoteAgentRuntimeSummaryView,
} from "@/lib/api"
import { api } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"

import { createLogger } from "@/lib/client-logger"

const clientLog = createLogger(
  "web.dashboard.remote-agents.agents.[remoteAgentId]"
)

type RemoteAgentDetailView = RemoteAgentResponseSchemaType["remoteAgent"]
type RemoteAgentMachineListItemView =
  RemoteAgentMachineListResponseSchemaType["machines"][number]
type RemoteAgentGroupTaskGrantItemView =
  RemoteAgentGroupTaskGrantsResponseSchemaType["grants"][number]

function formatDateTime(value?: string) {
  if (!value) return "Nunca"
  return new Date(value).toLocaleString("pt-BR")
}

function toggleApprovalMode(current: RelationshipProfileView["approvalMode"]) {
  return current === RELATIONSHIP_APPROVAL_MODE.AUTO
    ? RELATIONSHIP_APPROVAL_MODE.MANUAL
    : RELATIONSHIP_APPROVAL_MODE.AUTO
}

function approvalModeLabel(value?: RelationshipProfileView["approvalMode"]) {
  return value || RELATIONSHIP_APPROVAL_MODE.MANUAL
}

function contactApprovalLabel(
  value?:
    | RelationshipProfileView["requiresContactApproval"]
    | RemoteAgentDetailView["requiresContactApproval"]
) {
  return value ? "approval required" : "open to workspace"
}

function runtimeLabel(value: string) {
  return value === REMOTE_AGENT_RUNTIME_KIND.CLAUDE_CODE
    ? "Claude Code"
    : "Codex CLI"
}

function sessionStateVariant(state?: RemoteAgentRuntimeSummaryView["state"]) {
  switch (state) {
    case REMOTE_AGENT_RUNTIME_STATE.RUNNING:
    case REMOTE_AGENT_RUNTIME_STATE.PLAN_DRAFTING:
      return "secondary"
    case REMOTE_AGENT_RUNTIME_STATE.WAITING_USER_INPUT:
    case REMOTE_AGENT_RUNTIME_STATE.WAITING_PLAN_APPROVAL:
      return "default"
    case REMOTE_AGENT_RUNTIME_STATE.ERROR:
      return "destructive"
    default:
      return "outline"
  }
}

function sessionStateLabel(state?: RemoteAgentRuntimeSummaryView["state"]) {
  switch (state) {
    case REMOTE_AGENT_RUNTIME_STATE.WAITING_USER_INPUT:
      return "waiting input"
    case REMOTE_AGENT_RUNTIME_STATE.WAITING_PLAN_APPROVAL:
      return "waiting approval"
    case REMOTE_AGENT_RUNTIME_STATE.PLAN_DRAFTING:
      return "planning"
    default:
      return state || REMOTE_AGENT_RUNTIME_STATE.OFFLINE
  }
}

type WorkspaceMemberDirectoryEntry = {
  id: string
  userId: string
  userName?: string
  userEmail?: string
  avatarUrl?: string | null
  trustLevel?: TrustLevel
}

type AgentDraft = {
  displayName: string
  title: string
  description: string
  avatarEmoji: string
  isActive: boolean
}

type BindingDraft = {
  machineId: string
  runtimePath: string
  localRootPath: string
}

export default function RemoteAgentDetailPage() {
  const params = useParams<{ remoteAgentId: string }>()
  const { workspaceId } = useWorkspace()
  const remoteAgentId = Array.isArray(params?.remoteAgentId)
    ? params.remoteAgentId[0]
    : params?.remoteAgentId

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [savingAgent, setSavingAgent] = useState(false)
  const [savingBinding, setSavingBinding] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [deletingAgent, setDeletingAgent] = useState(false)
  const [savingGrants, setSavingGrants] = useState(false)
  const [agent, setAgent] = useState<RemoteAgentDetailView | null>(null)
  const [machines, setMachines] = useState<RemoteAgentMachineListItemView[]>([])
  const [profile, setProfile] = useState<RelationshipProfileView | null>(null)
  const [groupGrants, setGroupGrants] = useState<
    RemoteAgentGroupTaskGrantItemView[]
  >([])
  const [workspaceMembers, setWorkspaceMembers] = useState<
    WorkspaceMemberDirectoryEntry[]
  >([])
  const [selectedGrantIds, setSelectedGrantIds] = useState<string[]>([])
  const [qrImage, setQrImage] = useState<string | null>(null)
  const [agentDraft, setAgentDraft] = useState<AgentDraft>({
    displayName: "",
    title: "",
    description: "",
    avatarEmoji: "",
    isActive: true,
  })
  const [bindingDraft, setBindingDraft] = useState<BindingDraft>({
    machineId: "",
    runtimePath: "",
    localRootPath: "",
  })
  const [identityIdDraft, setIdentityIdDraft] = useState("")
  const [identitySearchEnabled, setIdentitySearchEnabled] = useState(false)

  function syncAgentDraft(nextAgent: RemoteAgentDetailView) {
    setAgentDraft({
      displayName: nextAgent.displayName,
      title: nextAgent.title,
      description: nextAgent.description || "",
      avatarEmoji: nextAgent.avatarEmoji || "",
      isActive: nextAgent.isActive,
    })
    setBindingDraft({
      machineId: nextAgent.binding?.machineId || "",
      runtimePath: nextAgent.binding?.runtimePath || "",
      localRootPath: nextAgent.binding?.localRootPath || "",
    })
  }

  function applyProfileToAgent(nextProfile: RelationshipProfileView) {
    setAgent((current) =>
      current
        ? {
            ...current,
            requiresContactApproval: nextProfile.requiresContactApproval,
            isPublicShared:
              typeof nextProfile.isPublicShared === "boolean"
                ? nextProfile.isPublicShared
                : current.isPublicShared,
          }
        : current
    )
  }

  async function loadAgent(showLoading = true) {
    if (!workspaceId || !remoteAgentId) return
    if (showLoading) {
      setLoading(true)
    } else {
      setRefreshing(true)
    }
    try {
      const [
        agentResponse,
        machinesResponse,
        profileResponse,
        grantsResponse,
        workspaceMembersResponse,
      ] = await Promise.all([
        api.getRemoteAgent(workspaceId, remoteAgentId),
        api.getRemoteAgentMachines(workspaceId),
        api.getRemoteAgentRelationshipProfile(workspaceId, remoteAgentId),
        api.getRemoteAgentGroupTaskGrants(workspaceId, remoteAgentId),
        api.getWorkspaceMembers(workspaceId),
      ])
      setAgent(agentResponse.remoteAgent)
      setMachines(machinesResponse.machines)
      setProfile(profileResponse)
      setGroupGrants(grantsResponse.grants)
      setSelectedGrantIds(
        grantsResponse.grants.map((grant) => grant.workspaceMemberId)
      )
      setWorkspaceMembers(
        Array.isArray(workspaceMembersResponse)
          ? (workspaceMembersResponse as WorkspaceMemberDirectoryEntry[])
          : []
      )
      syncAgentDraft(agentResponse.remoteAgent)
      setIdentityIdDraft(profileResponse.identityId)
      setIdentitySearchEnabled(profileResponse.identitySearchEnabled)
    } catch (error) {
      clientLog.error("Failed to load remote agent:", error)
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu carregar agente remoto"
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void loadAgent()
  }, [remoteAgentId, workspaceId])

  useEffect(() => {
    if (!profile?.qrUrl) {
      setQrImage(null)
      return
    }
    let active = true
    void QRCode.toDataURL(profile.qrUrl, { width: 220, margin: 1 })
      .then((value) => {
        if (active) {
          setQrImage(value)
        }
      })
      .catch(() => {
        if (active) {
          setQrImage(null)
        }
      })
    return () => {
      active = false
    }
  }, [profile?.qrUrl])

  async function handleSaveAgent() {
    if (!workspaceId || !remoteAgentId) return
    setSavingAgent(true)
    try {
      const result = await api.updateRemoteAgent(workspaceId, remoteAgentId, {
        displayName: agentDraft.displayName.trim(),
        title: agentDraft.title.trim(),
        description: agentDraft.description.trim() || null,
        avatarEmoji: agentDraft.avatarEmoji.trim() || null,
        isActive: agentDraft.isActive,
      })
      setAgent(result.remoteAgent)
      syncAgentDraft(result.remoteAgent)
      toast.success("Agente remoto atualizado")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu actualizar o agente"
      )
    } finally {
      setSavingAgent(false)
    }
  }

  async function handleBindAgent() {
    if (!workspaceId || !remoteAgentId || !agent || !bindingDraft.machineId)
      return
    setSavingBinding(true)
    try {
      const result = await api.bindRemoteAgent(workspaceId, remoteAgentId, {
        machineId: bindingDraft.machineId,
        runtimeKind: agent.runtimeKind,
        runtimePath: bindingDraft.runtimePath.trim() || undefined,
        localRootPath: bindingDraft.localRootPath.trim() || undefined,
      })
      setAgent(result.remoteAgent)
      syncAgentDraft(result.remoteAgent)
      setBindingDraft({
        machineId:
          result.remoteAgent.binding?.machineId || bindingDraft.machineId,
        runtimePath: result.remoteAgent.binding?.runtimePath || "",
        localRootPath: result.remoteAgent.binding?.localRootPath || "",
      })
      toast.success("A ligação de agente remoto salva")
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não conseguiu ligar agente"
      )
    } finally {
      setSavingBinding(false)
    }
  }

  async function handleSaveIdentitySettings() {
    if (!workspaceId || !remoteAgentId || !profile) return
    setSavingProfile(true)
    try {
      const nextProfile = await api.updateRemoteAgentRelationshipProfile(
        workspaceId,
        remoteAgentId,
        {
          approvalMode: profile.approvalMode,
          identityId: identityIdDraft.trim() || undefined,
          identitySearchEnabled,
          isPublicShared: profile.isPublicShared,
        }
      )
      setProfile(nextProfile)
      setIdentityIdDraft(nextProfile.identityId)
      setIdentitySearchEnabled(nextProfile.identitySearchEnabled)
      applyProfileToAgent(nextProfile)
      toast.success("Perfil de relacionamento atualizado")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falhou na atualização do perfil de relacionamento"
      )
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleToggleApprovalMode() {
    if (!workspaceId || !remoteAgentId || !profile) return
    setSavingProfile(true)
    try {
      const nextApprovalMode = toggleApprovalMode(profile.approvalMode)
      const nextProfile = await api.updateRemoteAgentRelationshipProfile(
        workspaceId,
        remoteAgentId,
        {
          approvalMode: nextApprovalMode,
          identityId: identityIdDraft.trim() || undefined,
          identitySearchEnabled,
          isPublicShared: profile.isPublicShared,
        }
      )
      setProfile(nextProfile)
      setIdentityIdDraft(nextProfile.identityId)
      setIdentitySearchEnabled(nextProfile.identitySearchEnabled)
      applyProfileToAgent(nextProfile)
      toast.success(
        `Modo de aprovação alterado para ${approvalModeLabel(nextProfile.approvalMode)}`
      )
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falha em atualizar o modo de aprovação"
      )
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleTogglePublicShare() {
    if (!workspaceId || !remoteAgentId || !profile) return
    setSavingProfile(true)
    try {
      const nextProfile = await api.updateRemoteAgentRelationshipProfile(
        workspaceId,
        remoteAgentId,
        {
          approvalMode: profile.approvalMode,
          identityId: identityIdDraft.trim() || undefined,
          identitySearchEnabled,
          isPublicShared: !profile.isPublicShared,
        }
      )
      setProfile(nextProfile)
      applyProfileToAgent(nextProfile)
      toast.success(
        nextProfile.isPublicShared
          ? "Partilha pública habilitada"
          : "Participação pública com deficiência"
      )
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu atualizar o compartilhamento público"
      )
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleDeleteAgent() {
    if (!workspaceId || !remoteAgentId || !agent) return
    if (!window.confirm(`Excluir o agente remoto “${agent.displayName}”?`)) {
      return
    }
    setDeletingAgent(true)
    try {
      await api.deleteRemoteAgent(workspaceId, remoteAgentId)
      toast.success("Agente remoto apagado")
      window.location.href = "/dashboard/remote-agents"
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não conseguiu excluir agente"
      )
    } finally {
      setDeletingAgent(false)
    }
  }

  async function handleSaveGroupGrants() {
    if (!workspaceId || !remoteAgentId) return
    setSavingGrants(true)
    try {
      const result = await api.updateRemoteAgentGroupTaskGrants(
        workspaceId,
        remoteAgentId,
        {
          workspaceMemberIds: selectedGrantIds,
        }
      )
      setGroupGrants(result.grants)
      setSelectedGrantIds(result.grants.map((grant) => grant.workspaceMemberId))
      toast.success("Acesso às tarefas do grupo atualizado")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falha em atualizar o acesso de grupo"
      )
    } finally {
      setSavingGrants(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-6 px-4 py-4 lg:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Link
            href="/dashboard/remote-agents"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            De volta aos agentes remotos
          </Link>
          <div className="flex items-center gap-2">
            <Bot className="size-5 text-muted-foreground" />
            <h1 className="text-2xl font-semibold text-foreground">
              {agent?.displayName || "Agente remoto"}
            </h1>
          </div>
          <p className="text-sm text-muted-foreground">
            {agent?.title ||
              "Configurar metadados da sessão, perfil de ligação e de relacionamento."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            className="rounded-full"
            onClick={() => void loadAgent(false)}
            disabled={refreshing}
          >
            <RefreshCcw className="mr-2 size-4" />
            {refreshing ? "Refreshing..." : "Atualizar"}
          </Button>
          <Button
            variant="outline"
            className="rounded-full text-destructive hover:text-destructive"
            onClick={() => void handleDeleteAgent()}
            disabled={deletingAgent}
          >
            <Trash2 className="mr-2 size-4" />
            {deletingAgent ? "Deleting..." : "Agente de exclusão"}
          </Button>
        </div>
      </div>

      <Card className="rounded-[28px] shadow-sm">
        <CardContent className="pt-6">
          {loading || !agent ? (
            <Skeleton className="h-24 rounded-[24px]" />
          ) : (
            <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Badge variant={agent.isActive ? "secondary" : "outline"}>
                    {agent.isActive ? "ativo" : "deficientes"}
                  </Badge>
                  <Badge variant="outline">
                    <RuntimeKindIcon kind={agent.runtimeKind} />
                    {runtimeLabel(agent.runtimeKind)}
                  </Badge>
                  <Badge variant="outline">
                    {contactApprovalLabel(agent.requiresContactApproval)}
                  </Badge>
                  <Badge
                    variant={agent.isPublicShared ? "secondary" : "outline"}
                  >
                    {agent.isPublicShared ? "Público" : "privado"}
                  </Badge>
                  {agent.runtimeSummary ? (
                    <Badge
                      variant={sessionStateVariant(agent.runtimeSummary.state)}
                    >
                      {sessionStateLabel(agent.runtimeSummary.state)}
                    </Badge>
                  ) : null}
                </div>
                <div className="grid gap-2 text-sm text-muted-foreground">
                  <div>ID: {agent.id}</div>
                  <div>Criado: {formatDateTime(agent.createdAt)}</div>
                  <div>Atualizado: {formatDateTime(agent.updatedAt)}</div>
                  <div>
                    Máquina:{" "}
                    {agent.binding?.machineTitle || "Ainda não amarrado"}
                  </div>
                  <div>
                    Raiz: {agent.binding?.localRootPath || "Não configurado"}
                  </div>
                  {agent.runtimeSummary?.sessionId ? (
                    <div>
                      Identificação da sessão: {agent.runtimeSummary.sessionId}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="rounded-[24px] border border-border/70 p-4 text-sm text-muted-foreground">
                <div className="text-sm font-medium text-foreground">
                  Resumo do tempo de execução
                </div>
                <div className="mt-2 grid gap-2">
                  <div>
                    Status:{" "}
                    {agent.runtimeSummary?.statusText ||
                      sessionStateLabel(agent.runtimeSummary?.state)}
                  </div>
                  <div>
                    Conversas pendentes:{" "}
                    {agent.runtimeSummary?.pendingConversationCount || 0}
                  </div>
                  <div>
                    Entrega sem leitura:{" "}
                    {agent.runtimeSummary?.unreadDeliveryCount || 0}
                  </div>
                  <div>
                    Última actividade:{" "}
                    {formatDateTime(agent.runtimeSummary?.lastActivityAt)}
                  </div>
                  {agent.runtimeSummary?.lastError ? (
                    <div>Erro: {agent.runtimeSummary.lastError}</div>
                  ) : (
                    <div>
                      Um RemoteAgent mapeia uma sessão local de CLI, mesmo que
                      vários agentes compartilhem o mesmo caminho raiz.
                    </div>
                  )}
                  {agent.runtimeSummary?.capabilities ? (
                    <div>
                      Capacidades:{" "}
                      {[
                        agent.runtimeSummary.capabilities
                          .supportsRequestUserInput
                          ? "request_user_input"
                          : null,
                        agent.runtimeSummary.capabilities.supportsPlanMode
                          ? "plan_mode"
                          : null,
                        agent.runtimeSummary.capabilities
                          .supportsPersistentSession
                          ? "persistent_session"
                          : null,
                        agent.runtimeSummary.capabilities.supportsStructuredIo
                          ? "structured_io"
                          : null,
                        agent.runtimeSummary.capabilities.supportsCodexAppServer
                          ? "codex_app_server"
                          : null,
                      ]
                        .filter(Boolean)
                        .join(", ") || "Nenhum relatório"}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <Card className="rounded-[28px] shadow-sm">
          <CardHeader>
            <CardTitle>Configuração do agente</CardTitle>
            <CardDescription>
              Metadados orientados para sessões mostrados em todo o espaço de
              trabalho.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading || !agent ? (
              <div className="space-y-3">
                <Skeleton className="h-12 rounded-2xl" />
                <Skeleton className="h-12 rounded-2xl" />
                <Skeleton className="h-28 rounded-2xl" />
              </div>
            ) : (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="agent-name">Nome de exibição</FieldLabel>
                  <FieldContent>
                    <Input
                      id="agent-name"
                      value={agentDraft.displayName}
                      onChange={(event) =>
                        setAgentDraft((current) => ({
                          ...current,
                          displayName: event.target.value,
                        }))
                      }
                      className="rounded-2xl"
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="agent-title">Título</FieldLabel>
                  <FieldContent>
                    <Input
                      id="agent-title"
                      value={agentDraft.title}
                      onChange={(event) =>
                        setAgentDraft((current) => ({
                          ...current,
                          title: event.target.value,
                        }))
                      }
                      className="rounded-2xl"
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="agent-emoji">Emoji Avatar</FieldLabel>
                  <FieldContent>
                    <Input
                      id="agent-emoji"
                      value={agentDraft.avatarEmoji}
                      onChange={(event) =>
                        setAgentDraft((current) => ({
                          ...current,
                          avatarEmoji: event.target.value,
                        }))
                      }
                      placeholder="Opcional"
                      className="rounded-2xl"
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="agent-description">Descrição</FieldLabel>
                  <FieldContent>
                    <Textarea
                      id="agent-description"
                      value={agentDraft.description}
                      onChange={(event) =>
                        setAgentDraft((current) => ({
                          ...current,
                          description: event.target.value,
                        }))
                      }
                      className="min-h-28 rounded-2xl"
                    />
                  </FieldContent>
                </Field>
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="agent-active">Ativado</FieldLabel>
                  <FieldContent>
                    <div className="flex items-center justify-between rounded-2xl border border-border/70 px-4 py-3">
                      <div className="text-sm text-muted-foreground">
                        Desligue isto para impedir que o agente seja iniciado.
                      </div>
                      <Switch
                        id="agent-active"
                        checked={agentDraft.isActive}
                        onCheckedChange={(checked) =>
                          setAgentDraft((current) => ({
                            ...current,
                            isActive: checked,
                          }))
                        }
                      />
                    </div>
                  </FieldContent>
                </Field>
                <Button
                  className="rounded-full"
                  onClick={() => void handleSaveAgent()}
                  disabled={
                    savingAgent ||
                    !agentDraft.displayName.trim() ||
                    !agentDraft.title.trim()
                  }
                >
                  {savingAgent ? "Saving..." : "Salvar configurações"}
                </Button>
              </FieldGroup>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[28px] shadow-sm">
          <CardHeader>
            <CardTitle>Delimitação</CardTitle>
            <CardDescription>
              Ligue esta sessão a uma máquina daemon e diretório local raiz.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading || !agent ? (
              <div className="space-y-3">
                <Skeleton className="h-12 rounded-2xl" />
                <Skeleton className="h-12 rounded-2xl" />
                <Skeleton className="h-12 rounded-2xl" />
              </div>
            ) : (
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="binding-runtime">
                    Tempo de execução
                  </FieldLabel>
                  <FieldContent>
                    <Input
                      id="binding-runtime"
                      value={runtimeLabel(agent.runtimeKind)}
                      readOnly
                      className="rounded-2xl"
                    />
                    <FieldDescription>
                      Tipo de tempo de execução é definido quando o RemoteAgent
                      é criado.
                    </FieldDescription>
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="binding-machine">Máquina</FieldLabel>
                  <FieldContent>
                    <Select
                      value={bindingDraft.machineId}
                      onValueChange={(value) =>
                        setBindingDraft((current) => ({
                          ...current,
                          machineId: value,
                        }))
                      }
                    >
                      <SelectTrigger
                        id="binding-machine"
                        className="w-full rounded-2xl"
                      >
                        <SelectValue placeholder="Selecionar uma máquina" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {machines.map((machine) => (
                            <SelectItem key={machine.id} value={machine.id}>
                              {machine.title}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    {machines.length === 0 ? (
                      <FieldDescription>
                        Crie uma máquina primeiro a partir do console de Agentes
                        Remotos.
                      </FieldDescription>
                    ) : null}
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="binding-runtime-path">
                    Caminho de execução
                  </FieldLabel>
                  <FieldContent>
                    <Input
                      id="binding-runtime-path"
                      value={bindingDraft.runtimePath}
                      onChange={(event) =>
                        setBindingDraft((current) => ({
                          ...current,
                          runtimePath: event.target.value,
                        }))
                      }
                      placeholder="Caminho executável explícito opcional"
                      className="rounded-2xl"
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="binding-root">
                    Caminho local de raízes
                  </FieldLabel>
                  <FieldContent>
                    <Input
                      id="binding-root"
                      value={bindingDraft.localRootPath}
                      onChange={(event) =>
                        setBindingDraft((current) => ({
                          ...current,
                          localRootPath: event.target.value,
                        }))
                      }
                      placeholder="/path/to/repo"
                      className="rounded-2xl"
                    />
                    <FieldDescription>
                      Múltiples RemoteAgents podem compartilhar o mesmo caminho
                      raiz.
                    </FieldDescription>
                  </FieldContent>
                </Field>
                <Button
                  className="rounded-full"
                  onClick={() => void handleBindAgent()}
                  disabled={savingBinding || !bindingDraft.machineId}
                >
                  {savingBinding ? "Salvar a ligação..." : "Salvar vinculação"}
                </Button>
              </FieldGroup>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-[28px] shadow-sm">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle>Acesso a tarefas de grupo</CardTitle>
              <CardDescription>
                Todos no grupo podem ver os cartões de perguntas e de aprovação
                de planos. Só os membros escolhidos podem responder ou aprovar.
              </CardDescription>
            </div>
            <Shield className="mt-0.5 size-5 text-muted-foreground" />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 rounded-[24px]" />
              <Skeleton className="h-16 rounded-[24px]" />
            </div>
          ) : workspaceMembers.length > 0 ? (
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                {workspaceMembers.map((member) => {
                  const checked = selectedGrantIds.includes(member.id)
                  return (
                    <label
                      key={member.id}
                      className="flex items-center gap-3 rounded-[24px] border border-border/70 px-4 py-3"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => {
                          setSelectedGrantIds((current) => {
                            if (value) {
                              return Array.from(
                                new Set([...current, member.id])
                              )
                            }
                            return current.filter((item) => item !== member.id)
                          })
                        }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-foreground">
                          {member.userName || member.userEmail || member.id}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {member.userEmail ||
                            member.trustLevel ||
                            "Membro do espaço de trabalho"}
                        </div>
                      </div>
                    </label>
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-border/70 px-4 py-3 text-sm text-muted-foreground">
                <div>Membros autorizados: {groupGrants.length}</div>
                <Button
                  className="rounded-full"
                  onClick={() => void handleSaveGroupGrants()}
                  disabled={savingGrants}
                >
                  {savingGrants
                    ? "Salvar o acesso..."
                    : "Salvar acesso de grupo"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-[24px] border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
              Ainda não existem membros disponíveis para concessão.
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-[28px] shadow-sm">
        <CardHeader>
          <CardTitle>Profil de relacionamento</CardTitle>
          <CardDescription>
            Controle QR, busca de identidade, modo de aprovação e
            compartilhamento de espaço de trabalho.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading || !profile ? (
            <div className="grid gap-6 xl:grid-cols-[0.72fr_1.28fr]">
              <Skeleton className="aspect-square rounded-[24px]" />
              <div className="space-y-3">
                <Skeleton className="h-12 rounded-2xl" />
                <Skeleton className="h-12 rounded-2xl" />
                <Skeleton className="h-28 rounded-2xl" />
              </div>
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-[0.72fr_1.28fr]">
              <div className="space-y-3">
                {qrImage ? (
                  <img
                    src={qrImage}
                    alt="QR de relacionamento do Agente Remoto"
                    className="w-full rounded-[24px] border border-border bg-white p-4"
                  />
                ) : (
                  <Skeleton className="aspect-square rounded-[24px]" />
                )}
                <div className="rounded-[24px] border border-border/70 p-4 text-sm text-muted-foreground">
                  <div>
                    Modo de aprovação: {approvalModeLabel(profile.approvalMode)}
                  </div>
                  <div>
                    Visibilidade da pesquisa:{" "}
                    {profile.identitySearchEnabled ? "ligado" : "desligado"}
                  </div>
                  <div>
                    Autorização de contacto:{" "}
                    {contactApprovalLabel(profile.requiresContactApproval)}
                  </div>
                </div>
              </div>

              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="relationship-id">
                    Identificação de identidade
                  </FieldLabel>
                  <FieldContent>
                    <Input
                      id="relationship-id"
                      value={identityIdDraft}
                      onChange={(event) =>
                        setIdentityIdDraft(event.target.value)
                      }
                      autoCapitalize="none"
                      autoCorrect="off"
                      className="rounded-2xl"
                    />
                  </FieldContent>
                </Field>
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="relationship-search">
                    Pesquisa de identidade
                  </FieldLabel>
                  <FieldContent>
                    <div className="flex items-center justify-between rounded-2xl border border-border/70 px-4 py-3">
                      <div className="text-sm text-muted-foreground">
                        Permitir que este RemoteAgent seja encontrado pela
                        identificação.
                      </div>
                      <Switch
                        id="relationship-search"
                        checked={identitySearchEnabled}
                        onCheckedChange={setIdentitySearchEnabled}
                      />
                    </div>
                  </FieldContent>
                </Field>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button
                    variant="outline"
                    className="rounded-full"
                    onClick={() => void handleToggleApprovalMode()}
                    disabled={savingProfile}
                  >
                    Alternar para{" "}
                    {approvalModeLabel(
                      toggleApprovalMode(profile.approvalMode)
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-full sm:col-span-2"
                    onClick={() => void handleTogglePublicShare()}
                    disabled={savingProfile}
                  >
                    Torne a partilha pública{" "}
                    {profile.isPublicShared ? "desligado" : "ligado"}
                  </Button>
                </div>
                <Button
                  className="rounded-full"
                  onClick={() => void handleSaveIdentitySettings()}
                  disabled={savingProfile || !identityIdDraft.trim()}
                >
                  {savingProfile
                    ? "Salvar perfil..."
                    : "Salvar perfil de relacionamento"}
                </Button>
              </FieldGroup>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
