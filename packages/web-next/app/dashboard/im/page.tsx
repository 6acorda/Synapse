"use client"

import Link from "next/link"
import Image from "next/image"
import QRCode from "qrcode"
import { useEffect, useMemo, useState } from "react"
import type {
  Actor,
  TransportAccountInboundActorMode,
  TransportAccountSummary,
  TransportConnectionMode,
  TransportAccountOwnerScope,
  TransportConversationInboundActorMode,
  TransportExternalUserSummary,
  TransportSessionSummary,
  WeixinQrLoginSessionSummary,
  WeixinQrLoginStatus,
  DingtalkDeviceFlowSessionSummary,
  DingtalkDeviceFlowStatus,
  DingtalkDeviceFlowStartResponse,
  TrustLevel,
} from "@synapse/shared"
import {
  DINGTALK_DEVICE_FLOW_STATUS,
  MODEL_GROUP_GRANT_SCOPE,
  WEIXIN_QR_LOGIN_STATUS,
  describeTransportKind,
} from "@synapse/shared"
import { useConnectorMetadata } from "@/lib/im-connector-metadata"
import {
  ArrowUpRight,
  Bot,
  Link2,
  MessageSquare,
  RefreshCw,
  ScanLine,
  Users,
} from "lucide-react"
import { toast } from "sonner"

import { useWorkspace } from "@/app/dashboard/workspace-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { API_BASE, api, ApiError } from "@/lib/api"
import type { WhatsappUnofficialLoginSession } from "@/lib/api"

import { createLogger } from "@/lib/client-logger"

const clientLog = createLogger("web.dashboard.im")

const WEIXIN_QR_POLLING_STATUSES = new Set<WeixinQrLoginStatus>([
  WEIXIN_QR_LOGIN_STATUS.WAITING,
  WEIXIN_QR_LOGIN_STATUS.SCANNED,
  WEIXIN_QR_LOGIN_STATUS.NEED_VERIFYCODE,
])

const DINGTALK_DEVICE_FLOW_MANUAL_FALLBACK_STATUSES =
  new Set<DingtalkDeviceFlowStatus>([
    DINGTALK_DEVICE_FLOW_STATUS.FAIL,
    DINGTALK_DEVICE_FLOW_STATUS.EXPIRED,
  ])

function isWeixinQrPollingStatus(
  status: WeixinQrLoginStatus | null | undefined
) {
  return status != null && WEIXIN_QR_POLLING_STATUSES.has(status)
}

function shouldShowDingtalkManualFallback(
  status: DingtalkDeviceFlowStatus | null | undefined
) {
  return (
    status != null && DINGTALK_DEVICE_FLOW_MANUAL_FALLBACK_STATUSES.has(status)
  )
}

type TransportAccountOwnerFormState = {
  ownerScope: TransportAccountOwnerScope
  ownerWorkspaceMemberId: string
  inboundActorMode: TransportAccountInboundActorMode
  inboundActorId: string
}

type FeishuFormState = TransportAccountOwnerFormState & {
  displayName: string
  appId: string
  appSecret: string
  connectionMode: TransportConnectionMode
  verificationToken: string
  encryptKey: string
}

type WeixinFormState = TransportAccountOwnerFormState & {
  displayName: string
  baseUrl: string
}

type WecomFormState = TransportAccountOwnerFormState & {
  displayName: string
  botId: string
  secret: string
  baseWsUrl: string
}

type DingtalkFormState = TransportAccountOwnerFormState & {
  displayName: string
  clientId: string
  clientSecret: string
}

type QqFormState = TransportAccountOwnerFormState & {
  displayName: string
  appId: string
  clientSecret: string
  botSecret: string
  connectionMode: TransportConnectionMode
  /**
   * OQ2 gate: webhook accounts ignore inbound message events until the
   * operator manually flips this to true after sandbox validation.
   * long_connection accounts ignore this field.
   */
  webhookInboundConfirmed: boolean
  /**
   * Legacy field — QQ proactive messaging API was discontinued 2025-04-21,
   * so toggling this has no runtime effect; kept for future revivals.
   */
  allowProactiveBestEffort: boolean
  /**
   * Allowlist of URL hostnames that may appear in outbound text. QQ
   * console must have these registered under "消息URL配置" or the send
   * will be rejected.
   */
  configuredUrlDomains: string
}

type TelegramFormState = TransportAccountOwnerFormState & {
  displayName: string
  connectionMode: TransportConnectionMode
  botToken: string
  /** Required only for webhook mode. */
  webhookSecretToken: string
  apiRoot: string
}

type WhatsappFormState = {
  // WhatsApp Cloud API only accepts owner scope (no inbound-actor fields).
  ownerScope: TransportAccountOwnerScope
  ownerWorkspaceMemberId: string
  displayName: string
  phoneNumberId: string
  wabaId: string
  accessToken: string
  appSecret: string
  appId: string
  webhookVerifyToken: string
  graphApiVersion: string
}

type WhatsappUnofficialFormState = TransportAccountOwnerFormState & {
  displayName: string
  /** "qr" → QR scan login; "pairing" → pairing-code via phone number. */
  loginMethod: "qr" | "pairing"
  phoneNumberE164: string
}

type WorkspaceDirectoryMember = {
  id: string
  userId: string
  userName?: string
  userEmail?: string
  avatarUrl?: string | null
  trustLevel?: TrustLevel
}

type WorkspaceActorOption = {
  actorId: string
  displayName: string
  title?: string
}

type SessionDraft = {
  outboundEnabled: boolean
  inboundActorMode: TransportConversationInboundActorMode
  inboundActorId: string
}

type AccountSettingsDraft = {
  ownerScope: TransportAccountOwnerScope
  ownerWorkspaceMemberId: string
  inboundActorMode: TransportAccountInboundActorMode
  inboundActorId: string
}

const UNASSIGNED_VALUE = "__none__"

const EMPTY_FEISHU_FORM: FeishuFormState = {
  displayName: "",
  appId: "",
  appSecret: "",
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  inboundActorMode: "none",
  inboundActorId: "",
  connectionMode: "webhook",
  verificationToken: "",
  encryptKey: "",
}

const EMPTY_WEIXIN_FORM: WeixinFormState = {
  displayName: "",
  baseUrl: "",
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  inboundActorMode: "none",
  inboundActorId: "",
}

const EMPTY_WECOM_FORM: WecomFormState = {
  displayName: "",
  botId: "",
  secret: "",
  baseWsUrl: "",
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  inboundActorMode: "none",
  inboundActorId: "",
}

const EMPTY_DINGTALK_FORM: DingtalkFormState = {
  displayName: "",
  clientId: "",
  clientSecret: "",
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  inboundActorMode: "none",
  inboundActorId: "",
}

const EMPTY_QQ_FORM: QqFormState = {
  displayName: "",
  appId: "",
  clientSecret: "",
  botSecret: "",
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  inboundActorMode: "none",
  inboundActorId: "",
  connectionMode: "long_connection",
  webhookInboundConfirmed: false,
  allowProactiveBestEffort: false,
  configuredUrlDomains: "",
}

const EMPTY_TELEGRAM_FORM: TelegramFormState = {
  displayName: "",
  connectionMode: "long_connection",
  botToken: "",
  webhookSecretToken: "",
  apiRoot: "",
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  inboundActorMode: "none",
  inboundActorId: "",
}

const EMPTY_WHATSAPP_FORM: WhatsappFormState = {
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  displayName: "",
  phoneNumberId: "",
  wabaId: "",
  accessToken: "",
  appSecret: "",
  appId: "",
  webhookVerifyToken: "",
  graphApiVersion: "v23.0",
}

const EMPTY_WHATSAPP_UNOFFICIAL_FORM: WhatsappUnofficialFormState = {
  displayName: "",
  loginMethod: "qr",
  phoneNumberE164: "",
  ownerScope: "workspace",
  ownerWorkspaceMemberId: "",
  inboundActorMode: "none",
  inboundActorId: "",
}

/**
 * Statuses that mean the whatsapp_unofficial login session is still in
 * progress and should keep being polled. The backend status strings come
 * straight from the Baileys login machine (qr_pending / pairing_pending /
 * connecting / ...); a session is considered "settled" once it has a
 * transportAccountId (linked) or carries an errorMessage / has expired.
 */
function isWhatsappUnofficialPollingStatus(
  session: { transportAccountId?: string; errorMessage?: string } | null
): boolean {
  if (!session) return false
  if (session.transportAccountId) return false
  if (session.errorMessage) return false
  return true
}

function prettyTransportAccountOwnerScope(scope: TransportAccountOwnerScope) {
  return scope === MODEL_GROUP_GRANT_SCOPE.WORKSPACE
    ? "Workspace-owned"
    : "Member-owned"
}

function prettyEndpointType(endpointType: "direct" | "group") {
  return endpointType === "group" ? "Group chat" : "Direct chat"
}

function prettyConnectionMode(mode: TransportConnectionMode) {
  return mode === "webhook" ? "Webhook" : "Long connection"
}

function prettyAccountInboundActorMode(mode: TransportAccountInboundActorMode) {
  switch (mode) {
    case "follow_owner_chief_actor":
      return "Seguir o agente principal do proprietário"
    case "specified_actor":
      return "Agente específico"
    default:
      return "Sem agente padrão"
  }
}

function prettySessionInboundActorMode(
  mode: TransportConversationInboundActorMode
) {
  switch (mode) {
    case "inherit_account":
      return "Seguir a configuração do vínculo"
    case "specified_actor":
      return "Agente específico"
    default:
      return "Sem agente padrão"
  }
}

function formatDateTime(value?: string | number) {
  if (!value) return "Nunca"
  try {
    return new Date(value).toLocaleString("pt-BR")
  } catch {
    return "Desconhecido"
  }
}

function buildWebhookUrl(account: TransportAccountSummary) {
  if (typeof window === "undefined") return ""
  try {
    const path = `${API_BASE}/im/webhooks/${account.transportKind}/${account.id}`
    return new URL(path, window.location.origin).toString()
  } catch {
    return ""
  }
}

function workspaceMemberLabel(member: WorkspaceDirectoryMember) {
  return member.userName || member.userEmail || member.userId
}

function actorOptionLabel(actor: WorkspaceActorOption) {
  return actor.title
    ? `${actor.displayName} · ${actor.title}`
    : actor.displayName
}

function transportAccountOwnerLabel(
  account: Pick<
    TransportAccountSummary,
    "ownerScope" | "ownerWorkspaceMemberId"
  >,
  workspaceMemberById: Map<string, WorkspaceDirectoryMember>,
  workspaceName?: string | null
) {
  if (account.ownerScope === "workspace") {
    return workspaceName || "Workspace"
  }
  const member = account.ownerWorkspaceMemberId
    ? workspaceMemberById.get(account.ownerWorkspaceMemberId)
    : undefined
  return member
    ? workspaceMemberLabel(member)
    : account.ownerWorkspaceMemberId || "Unknown member"
}

function transportAccountInboundActorLabel(
  account: Pick<
    TransportAccountSummary,
    "ownerScope" | "inboundActorMode" | "inboundActorId"
  >,
  actorById: Map<string, WorkspaceActorOption>
) {
  if (account.inboundActorMode === "specified_actor") {
    const actor = account.inboundActorId
      ? actorById.get(account.inboundActorId)
      : undefined
    return actor
      ? actorOptionLabel(actor)
      : account.inboundActorId || "Unknown actor"
  }
  return prettyAccountInboundActorMode(account.inboundActorMode)
}

function sessionInboundActorLabel(
  session: Pick<TransportSessionSummary, "inboundActorMode" | "inboundActorId">,
  actorById: Map<string, WorkspaceActorOption>
) {
  if (session.inboundActorMode === "specified_actor") {
    const actor = session.inboundActorId
      ? actorById.get(session.inboundActorId)
      : undefined
    return actor
      ? actorOptionLabel(actor)
      : session.inboundActorId || "Unknown actor"
  }
  return prettySessionInboundActorMode(session.inboundActorMode)
}

type TransportAccountOwnerFieldsProps = {
  idPrefix: string
  ownerScope: TransportAccountOwnerScope
  ownerWorkspaceMemberId: string
  workspaceMembers: WorkspaceDirectoryMember[]
  onOwnerScopeChange: (value: TransportAccountOwnerScope) => void
  onOwnerWorkspaceMemberIdChange: (value: string) => void
}

function TransportAccountOwnerFields({
  idPrefix,
  ownerScope,
  ownerWorkspaceMemberId,
  workspaceMembers,
  onOwnerScopeChange,
  onOwnerWorkspaceMemberIdChange,
}: TransportAccountOwnerFieldsProps) {
  return (
    <div className="space-y-4 rounded-2xl border bg-muted/20 p-4">
      <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-owner-scope`}>
            Proprietário da conta
          </Label>
          <Select
            value={ownerScope}
            onValueChange={(value) =>
              onOwnerScopeChange(value as TransportAccountOwnerScope)
            }
          >
            <SelectTrigger id={`${idPrefix}-owner-scope`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="workspace">Espaço de trabalho</SelectItem>
              <SelectItem value="workspace_member">
                Membro do espaço de trabalho
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {ownerScope === "workspace_member" ? (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-owner-user`}>
              Membro proprietário
            </Label>
            <Select
              value={ownerWorkspaceMemberId || UNASSIGNED_VALUE}
              onValueChange={(value) =>
                onOwnerWorkspaceMemberIdChange(
                  value === UNASSIGNED_VALUE ? "" : value
                )
              }
              disabled={workspaceMembers.length === 0}
            >
              <SelectTrigger id={`${idPrefix}-owner-user`}>
                <SelectValue placeholder="Selecionar membro do espaço de trabalho" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED_VALUE}>
                  Selecionar membro do espaço de trabalho
                </SelectItem>
                {workspaceMembers.map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {workspaceMemberLabel(member)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>
      <div className="text-xs text-muted-foreground">
        As contas pertencentes ao espaço de trabalho são infraestrutura
        compartilhada do espaço de trabalho. As contas pertencentes a membros
        mantêm o login de transporte vinculado a um único membro do espaço de
        trabalho, enquanto as sessões ainda se sincronizam nas conversas do
        espaço de trabalho.
      </div>
    </div>
  )
}

type TransportAccountInboundActorFieldsProps = {
  idPrefix: string
  ownerScope: TransportAccountOwnerScope
  inboundActorMode: TransportAccountInboundActorMode
  inboundActorId: string
  actors: WorkspaceActorOption[]
  onInboundActorModeChange: (value: TransportAccountInboundActorMode) => void
  onInboundActorIdChange: (value: string) => void
}

function TransportAccountInboundActorFields({
  idPrefix,
  ownerScope,
  inboundActorMode,
  inboundActorId,
  actors,
  onInboundActorModeChange,
  onInboundActorIdChange,
}: TransportAccountInboundActorFieldsProps) {
  return (
    <div className="space-y-4 rounded-2xl border bg-muted/20 p-4">
      <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-inbound-actor-mode`}>
            Ator de entrada
          </Label>
          <Select
            value={inboundActorMode}
            onValueChange={(value) =>
              onInboundActorModeChange(
                value as TransportAccountInboundActorMode
              )
            }
          >
            <SelectTrigger id={`${idPrefix}-inbound-actor-mode`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sem agente padrão</SelectItem>
              <SelectItem value="specified_actor">Agente específico</SelectItem>
              {ownerScope === "workspace_member" ? (
                <SelectItem value="follow_owner_chief_actor">
                  Seguir o agente principal do proprietário
                </SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </div>

        {inboundActorMode === "specified_actor" ? (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-inbound-actor-id`}>Agente</Label>
            <Select
              value={inboundActorId || UNASSIGNED_VALUE}
              onValueChange={(value) =>
                onInboundActorIdChange(value === UNASSIGNED_VALUE ? "" : value)
              }
              disabled={actors.length === 0}
            >
              <SelectTrigger id={`${idPrefix}-inbound-actor-id`}>
                <SelectValue placeholder="Selecionar agente" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED_VALUE}>
                  Selecionar agente
                </SelectItem>
                {actors.map((actor) => (
                  <SelectItem key={actor.actorId} value={actor.actorId}>
                    {actorOptionLabel(actor)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>
    </div>
  )
}

type TransportSessionInboundActorFieldsProps = {
  sessionId: string
  draft: SessionDraft
  actors: WorkspaceActorOption[]
  disabled?: boolean
  onChange: (next: SessionDraft) => void
}

function TransportSessionInboundActorFields({
  sessionId,
  draft,
  actors,
  disabled,
  onChange,
}: TransportSessionInboundActorFieldsProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor={`session-inbound-actor-mode-${sessionId}`}>
        Ator de entrada
      </Label>
      <Select
        value={draft.inboundActorMode}
        onValueChange={(value) =>
          onChange({
            ...draft,
            inboundActorMode: value as TransportConversationInboundActorMode,
            inboundActorId:
              value === "specified_actor" ? draft.inboundActorId : "",
          })
        }
        disabled={disabled}
      >
        <SelectTrigger id={`session-inbound-actor-mode-${sessionId}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="inherit_account">
            Seguir a configuração do vínculo
          </SelectItem>
          <SelectItem value="specified_actor">Agente específico</SelectItem>
          <SelectItem value="none">Sem agente padrão</SelectItem>
        </SelectContent>
      </Select>
      {draft.inboundActorMode === "specified_actor" ? (
        <Select
          value={draft.inboundActorId || UNASSIGNED_VALUE}
          onValueChange={(value) =>
            onChange({
              ...draft,
              inboundActorId: value === UNASSIGNED_VALUE ? "" : value,
            })
          }
          disabled={disabled || actors.length === 0}
        >
          <SelectTrigger>
            <SelectValue placeholder="Selecionar agente" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNASSIGNED_VALUE}>Selecionar agente</SelectItem>
            {actors.map((actor) => (
              <SelectItem key={actor.actorId} value={actor.actorId}>
                {actorOptionLabel(actor)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  )
}

interface QqAccountConfigDraft {
  webhookInboundConfirmed: boolean
  configuredUrlDomains: string
}

function QqAccountConfigEditor({
  account,
  draft,
  saving,
  onChangeDraft,
  onSave,
}: {
  account: TransportAccountSummary
  draft: QqAccountConfigDraft | undefined
  saving: boolean
  onChangeDraft: (next: QqAccountConfigDraft) => void
  onSave: () => void
}) {
  // Lazy-init the draft from the live account when the user first
  // expands this row. We don't seed in state because the parent doesn't
  // know which accounts the user is currently viewing.
  const live: QqAccountConfigDraft = draft ?? {
    webhookInboundConfirmed:
      (account.config as Record<string, unknown> | undefined)
        ?.webhookInboundConfirmed === true,
    configuredUrlDomains: Array.isArray(
      (account.config as Record<string, unknown> | undefined)
        ?.configuredUrlDomains
    )
      ? (
          (account.config as Record<string, unknown>)
            .configuredUrlDomains as string[]
        ).join("\n")
      : "",
  }
  return (
    <div className="space-y-3 rounded-2xl border border-dashed bg-muted/20 p-4">
      <div className="text-xs font-medium text-foreground">
        Configuração da conta QQ
      </div>
      {account.connectionMode === "webhook" ? (
        <Label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={live.webhookInboundConfirmed}
            onChange={(event) =>
              onChangeDraft({
                ...live,
                webhookInboundConfirmed: event.target.checked,
              })
            }
            className="size-4"
          />
          Webhook de entrada confirmado (OQ2 verificado)
        </Label>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor={`qq-domains-${account.id}`}>
          Domínios de URL permitidos (um por linha)
        </Label>
        <textarea
          id={`qq-domains-${account.id}`}
          value={live.configuredUrlDomains}
          onChange={(event) =>
            onChangeDraft({
              ...live,
              configuredUrlDomains: event.target.value,
            })
          }
          className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm"
          placeholder={"dashboard.example.com"}
        />
        <p className="text-xs text-muted-foreground">
          Use as entradas de &quot;消息URL配置&quot; no console do QQ. O
          servidor rejeita curingas e endereços IP.
        </p>
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="outline" disabled={saving} onClick={onSave}>
          {saving ? "Saving..." : "Salvar configuração do QQ"}
        </Button>
      </div>
    </div>
  )
}

export default function ImPage() {
  const { workspaceId, workspaceName } = useWorkspace()
  const connectorMetadata = useConnectorMetadata()
  // Resolve a transport label inside the component so we can read
  // the live connector metadata. Falls back to `describeTransportKind`
  // before the provider has loaded.
  const prettyTransportKind = (
    kind: TransportAccountSummary["transportKind"]
  ) => connectorMetadata?.get(kind)?.displayName ?? describeTransportKind(kind)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [creatingFeishu, setCreatingFeishu] = useState(false)
  const [creatingWeixin, setCreatingWeixin] = useState(false)
  const [creatingWecom, setCreatingWecom] = useState(false)
  const [savingAccountId, setSavingAccountId] = useState<string | null>(null)
  const [disconnectingAccountId, setDisconnectingAccountId] = useState<
    string | null
  >(null)
  const [savingSessionId, setSavingSessionId] = useState<string | null>(null)
  const [linkingAddressId, setLinkingAddressId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [accounts, setAccounts] = useState<TransportAccountSummary[]>([])
  const [sessions, setSessions] = useState<TransportSessionSummary[]>([])
  const [externalUsers, setExternalUsers] = useState<
    TransportExternalUserSummary[]
  >([])
  const [actors, setActors] = useState<Actor[]>([])
  const [workspaceMembers, setWorkspaceMembers] = useState<
    WorkspaceDirectoryMember[]
  >([])
  const [accountSettingsDrafts, setAccountSettingsDrafts] = useState<
    Record<string, AccountSettingsDraft>
  >({})
  const [sessionDrafts, setSessionDrafts] = useState<
    Record<string, SessionDraft>
  >({})
  const [externalUserDrafts, setExternalUserDrafts] = useState<
    Record<string, string>
  >({})
  const [feishuForm, setFeishuForm] =
    useState<FeishuFormState>(EMPTY_FEISHU_FORM)
  const [weixinForm, setWeixinForm] =
    useState<WeixinFormState>(EMPTY_WEIXIN_FORM)
  const [wecomForm, setWecomForm] = useState<WecomFormState>(EMPTY_WECOM_FORM)
  const [qqForm, setQqForm] = useState<QqFormState>(EMPTY_QQ_FORM)
  const [creatingQq, setCreatingQq] = useState(false)
  // Per-account QQ config edit drafts. Keyed by accountId; initialized
  // lazily from the loaded account so re-loads don't blow away pending
  // edits.
  const [qqConfigDrafts, setQqConfigDrafts] = useState<
    Record<
      string,
      {
        webhookInboundConfirmed: boolean
        configuredUrlDomains: string
      }
    >
  >({})
  const [savingQqConfigId, setSavingQqConfigId] = useState<string | null>(null)
  const [weixinSession, setWeixinSession] =
    useState<WeixinQrLoginSessionSummary | null>(null)
  const [weixinQrImageUrl, setWeixinQrImageUrl] = useState<string | null>(null)
  const [weixinVerifyCode, setWeixinVerifyCode] = useState("")
  const [submittingWeixinVerifyCode, setSubmittingWeixinVerifyCode] =
    useState(false)
  const [dingtalkForm, setDingtalkForm] =
    useState<DingtalkFormState>(EMPTY_DINGTALK_FORM)
  const [dingtalkSession, setDingtalkSession] =
    useState<DingtalkDeviceFlowSessionSummary | null>(null)
  const [dingtalkQrImageUrl, setDingtalkQrImageUrl] = useState<string | null>(
    null
  )
  // When the Device Flow start fails (providerStartFailed:true) or the
  // poll transitions to fail/expired, we flip this so the manual form
  // becomes the primary affordance.
  const [dingtalkManualMode, setDingtalkManualMode] = useState(false)
  const [dingtalkTransientError, setDingtalkTransientError] = useState<
    string | null
  >(null)
  const [creatingDingtalk, setCreatingDingtalk] = useState(false)
  const [creatingDingtalkManual, setCreatingDingtalkManual] = useState(false)
  const [telegramForm, setTelegramForm] =
    useState<TelegramFormState>(EMPTY_TELEGRAM_FORM)
  const [creatingTelegram, setCreatingTelegram] = useState(false)
  const [whatsappForm, setWhatsappForm] =
    useState<WhatsappFormState>(EMPTY_WHATSAPP_FORM)
  const [creatingWhatsapp, setCreatingWhatsapp] = useState(false)
  // After a WhatsApp Cloud account is created, surface the webhook callback
  // URL + verify token the operator must register in the Meta App dashboard.
  const [whatsappWebhookInfo, setWhatsappWebhookInfo] = useState<{
    callbackUrl: string
    verifyToken: string
  } | null>(null)
  const [whatsappUnofficialForm, setWhatsappUnofficialForm] =
    useState<WhatsappUnofficialFormState>(EMPTY_WHATSAPP_UNOFFICIAL_FORM)
  const [startingWhatsappUnofficial, setStartingWhatsappUnofficial] =
    useState(false)
  const [whatsappUnofficialSession, setWhatsappUnofficialSession] =
    useState<WhatsappUnofficialLoginSession | null>(null)
  // Per-account operator kill-switch (session-guard) state for
  // whatsapp_unofficial rows. Keyed by accountId.
  const [whatsappGuardState, setWhatsappGuardState] = useState<
    Record<string, { paused: boolean; remainingMs: number }>
  >({})
  const [togglingGuardAccountId, setTogglingGuardAccountId] = useState<
    string | null
  >(null)

  const sortedWorkspaceMembers = useMemo(
    () =>
      [...workspaceMembers].sort((left, right) =>
        workspaceMemberLabel(left).localeCompare(workspaceMemberLabel(right))
      ),
    [workspaceMembers]
  )
  const workspaceMemberById = useMemo(
    () => new Map(workspaceMembers.map((member) => [member.id, member])),
    [workspaceMembers]
  )
  const actorOptions = useMemo<WorkspaceActorOption[]>(
    () =>
      actors
        .filter((actor) => actor.isActive)
        .map((actor) => ({
          actorId: actor.id,
          displayName:
            actor.displayName ||
            actor.definition.title ||
            actor.definition.role ||
            "Untitled actor",
          title: actor.definition.title || actor.definition.role,
        }))
        .sort((left, right) =>
          actorOptionLabel(left).localeCompare(actorOptionLabel(right))
        ),
    [actors]
  )
  const actorById = useMemo(
    () => new Map(actorOptions.map((actor) => [actor.actorId, actor])),
    [actorOptions]
  )

  useEffect(() => {
    let cancelled = false

    async function renderWeixinQr() {
      const qrTarget = weixinSession?.qrCodeUrl?.trim()
      if (!qrTarget) {
        setWeixinQrImageUrl(null)
        return
      }

      try {
        const imageUrl = await QRCode.toDataURL(qrTarget, {
          width: 288,
          margin: 1,
          color: {
            dark: "#111827",
            light: "#ffffff",
          },
        })
        if (!cancelled) {
          setWeixinQrImageUrl(imageUrl)
        }
      } catch (error) {
        clientLog.error("Failed to render WeChat QR image:", error)
        if (!cancelled) {
          setWeixinQrImageUrl(null)
        }
      }
    }

    void renderWeixinQr()

    return () => {
      cancelled = true
    }
  }, [weixinSession?.qrCodeUrl])

  useEffect(() => {
    let cancelled = false

    async function renderDingtalkQr() {
      const target = dingtalkSession?.verificationUriComplete?.trim()
      if (!target) {
        setDingtalkQrImageUrl(null)
        return
      }
      try {
        const imageUrl = await QRCode.toDataURL(target, {
          width: 288,
          margin: 1,
          color: { dark: "#111827", light: "#ffffff" },
        })
        if (!cancelled) {
          setDingtalkQrImageUrl(imageUrl)
        }
      } catch (error) {
        clientLog.error("Failed to render DingTalk QR image:", error)
        if (!cancelled) {
          setDingtalkQrImageUrl(null)
        }
      }
    }

    void renderDingtalkQr()
    return () => {
      cancelled = true
    }
  }, [dingtalkSession?.verificationUriComplete])

  function syncSessionDrafts(nextSessions: TransportSessionSummary[]) {
    setSessionDrafts(
      Object.fromEntries(
        nextSessions.map((session) => [
          session.id,
          {
            outboundEnabled: session.outboundEnabled,
            inboundActorMode: session.inboundActorMode,
            inboundActorId: session.inboundActorId || "",
          },
        ])
      )
    )
  }

  function syncAccountSettingsDrafts(nextAccounts: TransportAccountSummary[]) {
    setAccountSettingsDrafts(
      Object.fromEntries(
        nextAccounts.map((account) => [
          account.id,
          {
            ownerScope: account.ownerScope,
            ownerWorkspaceMemberId: account.ownerWorkspaceMemberId || "",
            inboundActorMode: account.inboundActorMode,
            inboundActorId: account.inboundActorId || "",
          },
        ])
      )
    )
  }

  function syncExternalUserDrafts(
    nextExternalUsers: TransportExternalUserSummary[]
  ) {
    setExternalUserDrafts(
      Object.fromEntries(
        nextExternalUsers.map((externalUser) => [
          externalUser.id,
          externalUser.linkedWorkspaceMemberId || UNASSIGNED_VALUE,
        ])
      )
    )
  }

  async function loadData(showSpinner = false) {
    if (!workspaceId) return
    if (showSpinner) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    setError(null)
    try {
      const [
        accountsRes,
        sessionsRes,
        externalUsersRes,
        workspaceMembersRes,
        actorsRes,
      ] = await Promise.all([
        api.getTransportAccounts(workspaceId),
        api.getTransportSessions(workspaceId),
        api.getTransportExternalUsers(workspaceId),
        api.getWorkspaceMembers(workspaceId).catch((loadError) => {
          clientLog.error(
            "Failed to load workspace members for IM page:",
            loadError
          )
          return null
        }),
        api.getActors(workspaceId).catch((loadError) => {
          clientLog.error("Failed to load actors for IM page:", loadError)
          return []
        }),
      ])

      const nextAccounts = accountsRes?.accounts || []
      const nextSessions = sessionsRes?.sessions || []
      const nextExternalUsers = externalUsersRes?.externalUsers || []
      const nextWorkspaceMembers = Array.isArray(workspaceMembersRes)
        ? (workspaceMembersRes as WorkspaceDirectoryMember[])
        : []
      const nextActors = Array.isArray(actorsRes) ? (actorsRes as Actor[]) : []

      setAccounts(nextAccounts)
      setSessions(nextSessions)
      setExternalUsers(nextExternalUsers)
      setWorkspaceMembers(nextWorkspaceMembers)
      setActors(nextActors)
      syncAccountSettingsDrafts(nextAccounts)
      syncSessionDrafts(nextSessions)
      syncExternalUserDrafts(nextExternalUsers)
    } catch (loadError) {
      clientLog.error("Failed to load IM workspace state:", loadError)
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Falha ao carregar o estado do espaço de trabalho IM"
      )
    } finally {
      setRefreshing(false)
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [workspaceId])

  useEffect(() => {
    if (!workspaceId || !weixinSession) return
    const activeWorkspaceId = workspaceId
    const activeSessionId = weixinSession.sessionId
    if (!isWeixinQrPollingStatus(weixinSession.status)) {
      if (weixinSession.transportAccount) {
        void loadData(true)
      }
      return
    }

    let cancelled = false

    async function poll() {
      try {
        const result = await api.getWeixinQrTransportSession(
          activeWorkspaceId,
          activeSessionId
        )
        if (cancelled) return
        setWeixinSession(result?.session || null)
        if (result?.session?.transportAccount) {
          toast.success("Conta WeChat conectada")
          await loadData(true)
          return
        }
        if (
          result?.session?.status === WEIXIN_QR_LOGIN_STATUS.EXPIRED ||
          result?.session?.status === WEIXIN_QR_LOGIN_STATUS.ERROR
        ) {
          return
        }
      } catch (pollError) {
        if (cancelled) return
        clientLog.error("Failed to poll WeChat QR session:", pollError)
        setError(
          pollError instanceof Error
            ? pollError.message
            : "Falha ao consultar a sessão QR do WeChat"
        )
        return
      }

      if (!cancelled) {
        setTimeout(() => {
          if (!cancelled) {
            void poll()
          }
        }, 1500)
      }
    }

    void poll()

    return () => {
      cancelled = true
    }
  }, [workspaceId, weixinSession])

  useEffect(() => {
    if (!workspaceId || !dingtalkSession) return
    const activeWorkspaceId = workspaceId
    const activeSessionId = dingtalkSession.sessionId
    const intervalSeconds = dingtalkSession.intervalSeconds || 5
    // Stop polling on terminal states. Reload accounts on success so the
    // newly-connected DingTalk row shows up in the bottom list.
    if (dingtalkSession.status !== DINGTALK_DEVICE_FLOW_STATUS.WAITING) {
      if (dingtalkSession.status === DINGTALK_DEVICE_FLOW_STATUS.SUCCESS) {
        void loadData(true)
      }
      if (shouldShowDingtalkManualFallback(dingtalkSession.status)) {
        setDingtalkManualMode(true)
      }
      return
    }

    let cancelled = false

    async function poll() {
      try {
        const result = await api.pollDingtalkDeviceFlow(
          activeWorkspaceId,
          activeSessionId
        )
        if (cancelled) return
        // Successful poll resets the transient error banner.
        setDingtalkTransientError(null)
        // Skip the setter when the payload is a no-op: the previous version
        // re-rendered the whole DingTalk Card (and re-rasterized the QR via
        // a downstream useEffect) on every interval, even when nothing
        // changed. Compare the user-visible fields directly.
        const next = result?.session ?? null
        setDingtalkSession((prev) => {
          if (
            prev?.sessionId === next?.sessionId &&
            prev?.status === next?.status &&
            prev?.message === next?.message &&
            prev?.userCode === next?.userCode &&
            prev?.verificationUriComplete === next?.verificationUriComplete &&
            prev?.transportAccount?.id === next?.transportAccount?.id
          ) {
            return prev
          }
          return next
        })
        if (result?.session?.transportAccount) {
          toast.success("Conta DingTalk conectada")
          await loadData(true)
          return
        }
        if (shouldShowDingtalkManualFallback(result?.session?.status)) {
          setDingtalkManualMode(true)
          return
        }
      } catch (pollError) {
        if (cancelled) return
        // 502 is the controller's signal that the upstream registration
        // provider is having a transient hiccup — keep polling, just
        // surface a banner. Anything else (401/403/404/500) stops the
        // loop with an error so a misconfigured backend doesn't poll
        // forever.
        if (pollError instanceof ApiError && pollError.status === 502) {
          setDingtalkTransientError(
            pollError.message ||
              "Registration provider transient error, retrying..."
          )
          // fall through to schedule the next poll
        } else {
          clientLog.error("Failed to poll DingTalk Device Flow:", pollError)
          setError(
            pollError instanceof Error
              ? pollError.message
              : "Falha ao consultar o fluxo de dispositivo do DingTalk"
          )
          return
        }
      }

      if (!cancelled) {
        setTimeout(() => {
          if (!cancelled) {
            void poll()
          }
        }, intervalSeconds * 1000)
      }
    }

    void poll()

    return () => {
      cancelled = true
    }
  }, [workspaceId, dingtalkSession])

  // Poll the whatsapp_unofficial (Baileys) login session until it links
  // (carries transportAccountId) or settles (errorMessage / expiry). Mirrors
  // the weixin QR poll loop but the session shape already carries a ready
  // qrDataUrl so no client-side QR rasterization is needed.
  useEffect(() => {
    if (!workspaceId || !whatsappUnofficialSession) return
    const activeWorkspaceId = workspaceId
    const activeSessionId = whatsappUnofficialSession.sessionId
    if (!isWhatsappUnofficialPollingStatus(whatsappUnofficialSession)) {
      if (whatsappUnofficialSession.transportAccountId) {
        void loadData(true)
      }
      return
    }

    let cancelled = false

    async function poll() {
      try {
        const result = await api.pollWhatsappUnofficialLogin(
          activeWorkspaceId,
          activeSessionId
        )
        if (cancelled) return
        const next = result?.session || null
        setWhatsappUnofficialSession(next)
        if (next?.transportAccountId) {
          toast.success("Conta WhatsApp vinculada")
          await loadData(true)
          return
        }
        if (next?.errorMessage) {
          return
        }
      } catch (pollError) {
        if (cancelled) return
        clientLog.error(
          "Failed to poll WhatsApp unofficial login session:",
          pollError
        )
        setError(
          pollError instanceof Error
            ? pollError.message
            : "Falha ao consultar a sessão de login do WhatsApp"
        )
        return
      }

      if (!cancelled) {
        setTimeout(() => {
          if (!cancelled) {
            void poll()
          }
        }, 2000)
      }
    }

    void poll()

    return () => {
      cancelled = true
    }
  }, [workspaceId, whatsappUnofficialSession])

  async function handleCreateFeishuAccount() {
    if (!workspaceId) return
    setCreatingFeishu(true)
    setError(null)
    if (
      feishuForm.ownerScope === "workspace_member" &&
      !feishuForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário para a conta Feishu."
      )
      setCreatingFeishu(false)
      return
    }
    if (
      feishuForm.inboundActorMode === "specified_actor" &&
      !feishuForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      setCreatingFeishu(false)
      return
    }
    try {
      const result = await api.createFeishuTransportAccount(workspaceId, {
        displayName: feishuForm.displayName.trim() || "Feishu Bot",
        appId: feishuForm.appId.trim(),
        appSecret: feishuForm.appSecret.trim(),
        ownerScope: feishuForm.ownerScope,
        ownerWorkspaceMemberId:
          feishuForm.ownerScope === "workspace_member"
            ? feishuForm.ownerWorkspaceMemberId
            : null,
        inboundActorMode: feishuForm.inboundActorMode,
        inboundActorId:
          feishuForm.inboundActorMode === "specified_actor"
            ? feishuForm.inboundActorId
            : null,
        connectionMode: feishuForm.connectionMode,
        verificationToken: feishuForm.verificationToken.trim() || undefined,
        encryptKey: feishuForm.encryptKey.trim() || undefined,
      })
      setFeishuForm((current) => ({
        ...EMPTY_FEISHU_FORM,
        connectionMode: current.connectionMode,
        ownerScope: current.ownerScope,
        ownerWorkspaceMemberId:
          current.ownerScope === "workspace_member"
            ? current.ownerWorkspaceMemberId
            : "",
        inboundActorMode:
          current.ownerScope === "workspace_member"
            ? current.inboundActorMode
            : current.inboundActorMode === "follow_owner_chief_actor"
              ? "none"
              : current.inboundActorMode,
        inboundActorId:
          current.inboundActorMode === "specified_actor"
            ? current.inboundActorId
            : "",
      }))
      await loadData(true)
      if (result?.account?.connectionMode === "webhook") {
        toast.success(
          "Conta Feishu criada. Configure o URL de callback a seguir."
        )
      } else {
        toast.success("Conta Feishu criada")
      }
    } catch (createError) {
      clientLog.error("Failed to create Feishu account:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao criar conta Feishu"
      )
    } finally {
      setCreatingFeishu(false)
    }
  }

  async function handleCreateWecomAccount() {
    if (!workspaceId) return
    setCreatingWecom(true)
    setError(null)
    if (
      wecomForm.ownerScope === "workspace_member" &&
      !wecomForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário para a conta WeCom."
      )
      setCreatingWecom(false)
      return
    }
    if (
      wecomForm.inboundActorMode === "specified_actor" &&
      !wecomForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      setCreatingWecom(false)
      return
    }
    if (!wecomForm.botId.trim() || !wecomForm.secret.trim()) {
      setError("BotID e Secret são obrigatórios para a conta WeCom.")
      setCreatingWecom(false)
      return
    }
    try {
      await api.createWecomTransportAccount(workspaceId, {
        displayName: wecomForm.displayName.trim() || "WeCom Bot",
        botId: wecomForm.botId.trim(),
        secret: wecomForm.secret.trim(),
        baseWsUrl: wecomForm.baseWsUrl.trim() || undefined,
        ownerScope: wecomForm.ownerScope,
        ownerWorkspaceMemberId:
          wecomForm.ownerScope === "workspace_member"
            ? wecomForm.ownerWorkspaceMemberId
            : null,
        inboundActorMode: wecomForm.inboundActorMode,
        inboundActorId:
          wecomForm.inboundActorMode === "specified_actor"
            ? wecomForm.inboundActorId
            : null,
        connectionMode: "long_connection",
      })
      setWecomForm((current) => ({
        ...EMPTY_WECOM_FORM,
        ownerScope: current.ownerScope,
        ownerWorkspaceMemberId:
          current.ownerScope === "workspace_member"
            ? current.ownerWorkspaceMemberId
            : "",
        inboundActorMode:
          current.ownerScope === "workspace_member"
            ? current.inboundActorMode
            : current.inboundActorMode === "follow_owner_chief_actor"
              ? "none"
              : current.inboundActorMode,
        inboundActorId:
          current.inboundActorMode === "specified_actor"
            ? current.inboundActorId
            : "",
      }))
      await loadData(true)
      toast.success("Conta WeCom criada")
    } catch (createError) {
      clientLog.error("Failed to create WeCom account:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao criar conta WeCom"
      )
    } finally {
      setCreatingWecom(false)
    }
  }

  async function handleCreateQqAccount() {
    if (!workspaceId) return
    setCreatingQq(true)
    setError(null)
    if (!qqForm.appId.trim() || !qqForm.clientSecret.trim()) {
      setError("appId e clientSecret são obrigatórios para contas de bot QQ.")
      setCreatingQq(false)
      return
    }
    if (
      qqForm.ownerScope === "workspace_member" &&
      !qqForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário para a conta QQ."
      )
      setCreatingQq(false)
      return
    }
    if (
      qqForm.inboundActorMode === "specified_actor" &&
      !qqForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      setCreatingQq(false)
      return
    }
    const configuredUrlDomains = qqForm.configuredUrlDomains
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean)
    try {
      const result = await api.createQqTransportAccount(workspaceId, {
        displayName: qqForm.displayName.trim() || "QQ Bot",
        appId: qqForm.appId.trim(),
        clientSecret: qqForm.clientSecret.trim(),
        botSecret: qqForm.botSecret.trim() || undefined,
        ownerScope: qqForm.ownerScope,
        ownerWorkspaceMemberId:
          qqForm.ownerScope === "workspace_member"
            ? qqForm.ownerWorkspaceMemberId
            : null,
        inboundActorMode: qqForm.inboundActorMode,
        inboundActorId:
          qqForm.inboundActorMode === "specified_actor"
            ? qqForm.inboundActorId
            : null,
        connectionMode: qqForm.connectionMode,
        webhookInboundConfirmed: qqForm.webhookInboundConfirmed,
        allowProactiveBestEffort: qqForm.allowProactiveBestEffort,
        configuredUrlDomains,
      })
      setQqForm((current) => ({
        ...EMPTY_QQ_FORM,
        connectionMode: current.connectionMode,
        ownerScope: current.ownerScope,
        ownerWorkspaceMemberId:
          current.ownerScope === "workspace_member"
            ? current.ownerWorkspaceMemberId
            : "",
        inboundActorMode:
          current.ownerScope === "workspace_member"
            ? current.inboundActorMode
            : current.inboundActorMode === "follow_owner_chief_actor"
              ? "none"
              : current.inboundActorMode,
        inboundActorId:
          current.inboundActorMode === "specified_actor"
            ? current.inboundActorId
            : "",
      }))
      await loadData(true)
      if (result?.account?.connectionMode === "webhook") {
        toast.success(
          "Conta QQ criada. Configure o URL de callback no console do QQ a seguir."
        )
      } else {
        toast.success("Conta QQ criada")
      }
    } catch (createError) {
      clientLog.error("Failed to create QQ account:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao criar conta QQ"
      )
    } finally {
      setCreatingQq(false)
    }
  }

  async function handleCreateTelegramAccount() {
    if (!workspaceId) return
    setCreatingTelegram(true)
    setError(null)
    if (!telegramForm.botToken.trim()) {
      setError("Token do bot é obrigatório para contas Telegram.")
      setCreatingTelegram(false)
      return
    }
    if (
      telegramForm.connectionMode === "webhook" &&
      !telegramForm.webhookSecretToken.trim()
    ) {
      setError("Token secreto do webhook é obrigatório para modo webhook.")
      setCreatingTelegram(false)
      return
    }
    if (
      telegramForm.ownerScope === "workspace_member" &&
      !telegramForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário para a conta Telegram."
      )
      setCreatingTelegram(false)
      return
    }
    if (
      telegramForm.inboundActorMode === "specified_actor" &&
      !telegramForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      setCreatingTelegram(false)
      return
    }
    try {
      const result = await api.createTelegramTransportAccount(workspaceId, {
        displayName: telegramForm.displayName.trim() || "Telegram Bot",
        connectionMode: telegramForm.connectionMode,
        botToken: telegramForm.botToken.trim(),
        webhookSecretToken:
          telegramForm.connectionMode === "webhook"
            ? telegramForm.webhookSecretToken.trim()
            : undefined,
        apiRoot: telegramForm.apiRoot.trim() || undefined,
        ownerScope: telegramForm.ownerScope,
        ownerWorkspaceMemberId:
          telegramForm.ownerScope === "workspace_member"
            ? telegramForm.ownerWorkspaceMemberId
            : null,
        inboundActorMode: telegramForm.inboundActorMode,
        inboundActorId:
          telegramForm.inboundActorMode === "specified_actor"
            ? telegramForm.inboundActorId
            : null,
      })
      setTelegramForm((current) => ({
        ...EMPTY_TELEGRAM_FORM,
        connectionMode: current.connectionMode,
        ownerScope: current.ownerScope,
        ownerWorkspaceMemberId:
          current.ownerScope === "workspace_member"
            ? current.ownerWorkspaceMemberId
            : "",
        inboundActorMode:
          current.ownerScope === "workspace_member"
            ? current.inboundActorMode
            : current.inboundActorMode === "follow_owner_chief_actor"
              ? "none"
              : current.inboundActorMode,
        inboundActorId:
          current.inboundActorMode === "specified_actor"
            ? current.inboundActorId
            : "",
      }))
      await loadData(true)
      if (result?.account?.connectionMode === "webhook") {
        toast.success(
          "Conta Telegram criada. Webhook registrado com token do BotFather."
        )
      } else {
        toast.success("Conta do Telegram criada")
      }
    } catch (createError) {
      clientLog.error("Failed to create Telegram account:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao criar conta do Telegram"
      )
    } finally {
      setCreatingTelegram(false)
    }
  }

  async function handleCreateWhatsappAccount() {
    if (!workspaceId) return
    setCreatingWhatsapp(true)
    setError(null)
    const required: Array<[keyof WhatsappFormState, string]> = [
      ["phoneNumberId", "Phone number ID"],
      ["wabaId", "WABA ID"],
      ["accessToken", "Access token"],
      ["appSecret", "App secret"],
      ["appId", "App ID"],
      ["webhookVerifyToken", "Webhook verify token"],
    ]
    const missing = required.find(([key]) => !whatsappForm[key].trim())
    if (missing) {
      setError(`${missing[1]} é obrigatório para contas da WhatsApp Cloud.`)
      setCreatingWhatsapp(false)
      return
    }
    if (
      whatsappForm.ownerScope === "workspace_member" &&
      !whatsappForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário da conta da WhatsApp."
      )
      setCreatingWhatsapp(false)
      return
    }
    try {
      const result = await api.createWhatsappTransportAccount(workspaceId, {
        displayName: whatsappForm.displayName.trim() || "WhatsApp Cloud",
        phoneNumberId: whatsappForm.phoneNumberId.trim(),
        wabaId: whatsappForm.wabaId.trim(),
        accessToken: whatsappForm.accessToken.trim(),
        appSecret: whatsappForm.appSecret.trim(),
        appId: whatsappForm.appId.trim(),
        webhookVerifyToken: whatsappForm.webhookVerifyToken.trim(),
        graphApiVersion: whatsappForm.graphApiVersion.trim() || undefined,
        ownerScope: whatsappForm.ownerScope,
        ownerWorkspaceMemberId:
          whatsappForm.ownerScope === "workspace_member"
            ? whatsappForm.ownerWorkspaceMemberId
            : null,
      })
      // Surface the webhook URL + verify token the operator must register in
      // the Meta App dashboard. The webhook URL convention matches
      // buildWebhookUrl (/api/v1/im/webhooks/whatsapp/:accountId).
      if (result?.account) {
        setWhatsappWebhookInfo({
          callbackUrl: buildWebhookUrl(result.account),
          verifyToken: whatsappForm.webhookVerifyToken.trim(),
        })
      }
      setWhatsappForm((current) => ({
        ...EMPTY_WHATSAPP_FORM,
        ownerScope: current.ownerScope,
        ownerWorkspaceMemberId:
          current.ownerScope === "workspace_member"
            ? current.ownerWorkspaceMemberId
            : "",
      }))
      await loadData(true)
      toast.success(
        "Conta da WhatsApp criada. Configure o webhook Meta a seguir."
      )
    } catch (createError) {
      clientLog.error("Failed to create WhatsApp account:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao criar conta da WhatsApp"
      )
    } finally {
      setCreatingWhatsapp(false)
    }
  }

  async function handleStartWhatsappUnofficialLogin() {
    if (!workspaceId) return
    setStartingWhatsappUnofficial(true)
    setError(null)
    if (
      whatsappUnofficialForm.ownerScope === "workspace_member" &&
      !whatsappUnofficialForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário da conta da WhatsApp."
      )
      setStartingWhatsappUnofficial(false)
      return
    }
    if (
      whatsappUnofficialForm.inboundActorMode === "specified_actor" &&
      !whatsappUnofficialForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      setStartingWhatsappUnofficial(false)
      return
    }
    if (
      whatsappUnofficialForm.loginMethod === "pairing" &&
      !whatsappUnofficialForm.phoneNumberE164.trim()
    ) {
      setError(
        "Digite um número de telefone para login com código de pareamento."
      )
      setStartingWhatsappUnofficial(false)
      return
    }
    try {
      const result = await api.startWhatsappUnofficialLogin(workspaceId, {
        displayName: whatsappUnofficialForm.displayName.trim() || undefined,
        phoneNumberE164:
          whatsappUnofficialForm.loginMethod === "pairing"
            ? whatsappUnofficialForm.phoneNumberE164.trim()
            : undefined,
        ownerScope: whatsappUnofficialForm.ownerScope,
        ownerWorkspaceMemberId:
          whatsappUnofficialForm.ownerScope === "workspace_member"
            ? whatsappUnofficialForm.ownerWorkspaceMemberId
            : null,
        inboundActorMode: whatsappUnofficialForm.inboundActorMode,
        inboundActorId:
          whatsappUnofficialForm.inboundActorMode === "specified_actor"
            ? whatsappUnofficialForm.inboundActorId
            : null,
      })
      setWhatsappUnofficialSession(result?.session || null)
      toast.success(
        whatsappUnofficialForm.loginMethod === "pairing"
          ? "Código de pareamento pronto"
          : "Código QR da WhatsApp pronto"
      )
    } catch (createError) {
      clientLog.error("Failed to start WhatsApp unofficial login:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao iniciar sessão de login da WhatsApp"
      )
    } finally {
      setStartingWhatsappUnofficial(false)
    }
  }

  async function handleCancelWhatsappUnofficialLogin() {
    if (!workspaceId || !whatsappUnofficialSession) return
    const sessionId = whatsappUnofficialSession.sessionId
    setWhatsappUnofficialSession(null)
    try {
      await api.cancelWhatsappUnofficialLogin(workspaceId, sessionId)
    } catch (cancelError) {
      clientLog.error(
        "Failed to cancel WhatsApp unofficial login:",
        cancelError
      )
    }
  }

  async function handleToggleWhatsappGuard(
    account: TransportAccountSummary,
    paused: boolean
  ) {
    if (!workspaceId) return
    setTogglingGuardAccountId(account.id)
    setError(null)
    try {
      const result = await api.toggleWhatsappUnofficialSessionGuard(
        workspaceId,
        { accountId: account.id, paused }
      )
      setWhatsappGuardState((current) => ({
        ...current,
        [account.id]: {
          paused: result.paused,
          remainingMs: result.remainingMs,
        },
      }))
      toast.success(
        result.paused
          ? "Sessão pausada (interruptor de operador ativado)"
          : "Sessão retomada"
      )
    } catch (guardError) {
      clientLog.error("Failed to toggle WhatsApp session guard:", guardError)
      setError(
        guardError instanceof Error
          ? guardError.message
          : "Falha ao alternar guarda de sessão"
      )
    } finally {
      setTogglingGuardAccountId(null)
    }
  }

  async function handleStartWeixinQr() {
    if (!workspaceId) return
    setCreatingWeixin(true)
    setError(null)
    if (
      weixinForm.ownerScope === "workspace_member" &&
      !weixinForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário da conta do WeChat."
      )
      setCreatingWeixin(false)
      return
    }
    if (
      weixinForm.inboundActorMode === "specified_actor" &&
      !weixinForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      setCreatingWeixin(false)
      return
    }
    try {
      const result = await api.startWeixinQrTransportSession(workspaceId, {
        displayName: weixinForm.displayName.trim() || undefined,
        baseUrl: weixinForm.baseUrl.trim() || undefined,
        ownerScope: weixinForm.ownerScope,
        ownerWorkspaceMemberId:
          weixinForm.ownerScope === "workspace_member"
            ? weixinForm.ownerWorkspaceMemberId
            : null,
        inboundActorMode: weixinForm.inboundActorMode,
        inboundActorId:
          weixinForm.inboundActorMode === "specified_actor"
            ? weixinForm.inboundActorId
            : null,
      })
      setWeixinSession(result?.session || null)
      toast.success("Código QR do WeChat pronto")
    } catch (createError) {
      clientLog.error("Failed to start WeChat QR session:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao iniciar sessão QR do WeChat"
      )
    } finally {
      setCreatingWeixin(false)
    }
  }

  async function handleSubmitWeixinVerifyCode() {
    if (!workspaceId || !weixinSession || !weixinVerifyCode.trim()) return
    setSubmittingWeixinVerifyCode(true)
    setError(null)
    try {
      const result = await api.submitWeixinQrTransportVerifyCode(
        workspaceId,
        weixinSession.sessionId,
        weixinVerifyCode.trim()
      )
      setWeixinSession(result?.session || null)
      setWeixinVerifyCode("")
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Falha ao enviar código de verificação"
      )
    } finally {
      setSubmittingWeixinVerifyCode(false)
    }
  }

  async function handleStartDingtalkDeviceFlow() {
    if (!workspaceId) return
    if (!dingtalkForm.displayName.trim()) {
      setError(
        "O nome de exibição é obrigatório para iniciar o registro do DingTalk."
      )
      return
    }
    if (
      dingtalkForm.ownerScope === "workspace_member" &&
      !dingtalkForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário da conta do DingTalk."
      )
      return
    }
    if (
      dingtalkForm.inboundActorMode === "specified_actor" &&
      !dingtalkForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      return
    }
    setCreatingDingtalk(true)
    setError(null)
    setDingtalkTransientError(null)
    try {
      const result: DingtalkDeviceFlowStartResponse =
        await api.startDingtalkDeviceFlow(workspaceId, {
          displayName: dingtalkForm.displayName.trim(),
          ownerScope: dingtalkForm.ownerScope,
          ownerWorkspaceMemberId:
            dingtalkForm.ownerScope === "workspace_member"
              ? dingtalkForm.ownerWorkspaceMemberId
              : null,
          inboundActorMode: dingtalkForm.inboundActorMode,
          inboundActorId:
            dingtalkForm.inboundActorMode === "specified_actor"
              ? dingtalkForm.inboundActorId
              : null,
        })
      if (result.providerStartFailed) {
        // Provider business/transient error during init/begin — switch
        // the UI to the manual form with an explanatory toast, no need
        // to throw or block the user.
        setDingtalkSession(null)
        setDingtalkManualMode(true)
        toast.warning(
          result.error
            ? `Fluxo de dispositivo do DingTalk indisponível: ${result.error}`
            : "Fluxo de dispositivo do DingTalk indisponível; por favor, insira credenciais manualmente."
        )
      } else {
        setDingtalkSession(result.session)
        setDingtalkManualMode(false)
        toast.success(
          "Código QR do DingTalk pronto — escaneie com o aplicativo móvel do DingTalk"
        )
      }
    } catch (createError) {
      clientLog.error("Failed to start DingTalk Device Flow:", createError)
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao iniciar fluxo de dispositivo do DingTalk"
      )
    } finally {
      setCreatingDingtalk(false)
    }
  }

  async function handleCreateDingtalkManual() {
    if (!workspaceId) return
    if (!dingtalkForm.clientId.trim() || !dingtalkForm.clientSecret.trim()) {
      setError("Ambos clientId e clientSecret são obrigatórios.")
      return
    }
    if (!dingtalkForm.displayName.trim()) {
      setError(
        "O nome de exibição é obrigatório para a conta manual do DingTalk."
      )
      return
    }
    if (
      dingtalkForm.ownerScope === "workspace_member" &&
      !dingtalkForm.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um membro do espaço de trabalho como proprietário da conta do DingTalk."
      )
      return
    }
    if (
      dingtalkForm.inboundActorMode === "specified_actor" &&
      !dingtalkForm.inboundActorId
    ) {
      setError("Selecione um agente para roteamento de entrada.")
      return
    }
    setCreatingDingtalkManual(true)
    setError(null)
    try {
      await api.createDingtalkAccountManual(workspaceId, {
        clientId: dingtalkForm.clientId.trim(),
        clientSecret: dingtalkForm.clientSecret.trim(),
        displayName: dingtalkForm.displayName.trim(),
        ownerScope: dingtalkForm.ownerScope,
        ownerWorkspaceMemberId:
          dingtalkForm.ownerScope === "workspace_member"
            ? dingtalkForm.ownerWorkspaceMemberId
            : null,
        inboundActorMode: dingtalkForm.inboundActorMode,
        inboundActorId:
          dingtalkForm.inboundActorMode === "specified_actor"
            ? dingtalkForm.inboundActorId
            : null,
      })
      toast.success("Conta do DingTalk criada")
      setDingtalkForm(EMPTY_DINGTALK_FORM)
      setDingtalkSession(null)
      setDingtalkManualMode(false)
      await loadData(true)
    } catch (createError) {
      clientLog.error(
        "Failed to create DingTalk account manually:",
        createError
      )
      setError(
        createError instanceof Error
          ? createError.message
          : "Falha ao criar conta do DingTalk"
      )
    } finally {
      setCreatingDingtalkManual(false)
    }
  }

  async function handleSaveSessionSettings(session: TransportSessionSummary) {
    if (!workspaceId) return
    const draft = sessionDrafts[session.id]
    if (!draft) return
    if (draft.inboundActorMode === "specified_actor" && !draft.inboundActorId) {
      setError("Selecione um agente para esta sessão.")
      return
    }

    setSavingSessionId(session.id)
    setError(null)
    try {
      const result = await api.updateTransportSessionSettings(
        workspaceId,
        session.id,
        {
          outboundEnabled: draft.outboundEnabled,
          inboundActorMode: draft.inboundActorMode,
          inboundActorId:
            draft.inboundActorMode === "specified_actor"
              ? draft.inboundActorId
              : null,
        }
      )
      const updatedSession = result?.session
      if (updatedSession) {
        setSessions((current) =>
          current.map((entry) =>
            entry.id === updatedSession.id ? updatedSession : entry
          )
        )
        setSessionDrafts((current) => ({
          ...current,
          [session.id]: {
            outboundEnabled: updatedSession.outboundEnabled,
            inboundActorMode: updatedSession.inboundActorMode,
            inboundActorId: updatedSession.inboundActorId || "",
          },
        }))
      }
      toast.success("Configurações da sessão IM salvas")
    } catch (saveError) {
      clientLog.error("Failed to update IM session settings:", saveError)
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Falha ao atualizar as configurações da sessão IM"
      )
    } finally {
      setSavingSessionId(null)
    }
  }

  async function handleSaveAccountSettings(account: TransportAccountSummary) {
    if (!workspaceId) return
    const draft = accountSettingsDrafts[account.id]
    if (!draft) return
    if (
      draft.ownerScope === "workspace_member" &&
      !draft.ownerWorkspaceMemberId
    ) {
      setError(
        "Selecione um proprietário de conta de membro do espaço de trabalho antes de salvar."
      )
      return
    }
    if (draft.inboundActorMode === "specified_actor" && !draft.inboundActorId) {
      setError("Selecione um agente antes de salvar a conta.")
      return
    }

    setSavingAccountId(account.id)
    setError(null)
    try {
      const result = await api.updateTransportAccount(workspaceId, account.id, {
        ownerScope: draft.ownerScope,
        ownerWorkspaceMemberId:
          draft.ownerScope === "workspace_member"
            ? draft.ownerWorkspaceMemberId
            : null,
        inboundActorMode: draft.inboundActorMode,
        inboundActorId:
          draft.inboundActorMode === "specified_actor"
            ? draft.inboundActorId
            : null,
      })
      const updatedAccount = result?.account
      if (updatedAccount) {
        setAccounts((current) =>
          current.map((entry) =>
            entry.id === updatedAccount.id ? updatedAccount : entry
          )
        )
        setAccountSettingsDrafts((current) => ({
          ...current,
          [account.id]: {
            ownerScope: updatedAccount.ownerScope,
            ownerWorkspaceMemberId: updatedAccount.ownerWorkspaceMemberId || "",
            inboundActorMode: updatedAccount.inboundActorMode,
            inboundActorId: updatedAccount.inboundActorId || "",
          },
        }))
      }
      toast.success("Configurações de vinculação salvas")
    } catch (saveError) {
      clientLog.error("Failed to update transport account settings:", saveError)
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Falha ao atualizar as configurações da conta de transporte"
      )
    } finally {
      setSavingAccountId(null)
    }
  }

  async function handleSaveQqConfig(account: TransportAccountSummary) {
    if (!workspaceId) return
    if (account.transportKind !== "qq") return
    const draft = qqConfigDrafts[account.id]
    if (!draft) return
    setSavingQqConfigId(account.id)
    setError(null)
    const configuredUrlDomains = draft.configuredUrlDomains
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean)
    try {
      const result = await api.updateQqTransportAccount(
        workspaceId,
        account.id,
        {
          webhookInboundConfirmed: draft.webhookInboundConfirmed,
          configuredUrlDomains,
        }
      )
      const updatedAccount = result?.account
      if (updatedAccount) {
        setAccounts((current) =>
          current.map((entry) =>
            entry.id === updatedAccount.id ? updatedAccount : entry
          )
        )
        // Reset the draft to match server-confirmed state so the
        // textarea reflects normalization (lowercasing, IDNA, etc.).
        const cfg = (updatedAccount.config || {}) as Record<string, unknown>
        setQqConfigDrafts((current) => ({
          ...current,
          [account.id]: {
            webhookInboundConfirmed: cfg.webhookInboundConfirmed === true,
            configuredUrlDomains: Array.isArray(cfg.configuredUrlDomains)
              ? (cfg.configuredUrlDomains as string[]).join("\n")
              : "",
          },
        }))
      }
      toast.success("Configuração da conta QQ salva")
    } catch (saveError) {
      clientLog.error("Failed to update QQ account config:", saveError)
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Falha ao atualizar a configuração da conta QQ"
      )
    } finally {
      setSavingQqConfigId(null)
    }
  }

  async function handleDisconnectAccount(account: TransportAccountSummary) {
    if (!workspaceId || account.status !== "active") return
    const confirmed = window.confirm(
      "Desconectar esta conta? Isso interromperá a recepção e envio de novas mensagens."
    )
    if (!confirmed) return

    setDisconnectingAccountId(account.id)
    setError(null)
    try {
      const result = await api.updateTransportAccount(workspaceId, account.id, {
        status: "disabled",
      })
      const updatedAccount = result?.account
      if (updatedAccount) {
        setAccounts((current) =>
          current.map((entry) =>
            entry.id === updatedAccount.id ? updatedAccount : entry
          )
        )
      }
      toast.success("Conta desconectada")
    } catch (disconnectError) {
      clientLog.error(
        "Failed to disconnect transport account:",
        disconnectError
      )
      setError(
        disconnectError instanceof Error
          ? disconnectError.message
          : "Falha ao desconectar a conta de transporte"
      )
    } finally {
      setDisconnectingAccountId(null)
    }
  }

  async function handleLinkExternalUser(
    addressId: string,
    workspaceMemberId: string
  ) {
    if (!workspaceId) return
    setLinkingAddressId(addressId)
    setError(null)
    try {
      const result = await api.setTransportExternalUserWorkspaceMember(
        workspaceId,
        addressId,
        workspaceMemberId === UNASSIGNED_VALUE ? null : workspaceMemberId
      )
      const updatedExternalUser = result?.externalUser
      if (updatedExternalUser) {
        setExternalUsers((current) =>
          current.map((entry) =>
            entry.id === updatedExternalUser.id ? updatedExternalUser : entry
          )
        )
        setExternalUserDrafts((current) => ({
          ...current,
          [addressId]:
            updatedExternalUser.linkedWorkspaceMemberId || UNASSIGNED_VALUE,
        }))
      }
      toast.success("Mapeamento de usuário externo atualizado")
    } catch (linkError) {
      clientLog.error("Failed to update external user mapping:", linkError)
      setError(
        linkError instanceof Error
          ? linkError.message
          : "Falha ao atualizar o mapeamento de usuário externo"
      )
    } finally {
      setLinkingAddressId(null)
    }
  }

  if (!workspaceId) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-muted-foreground">
        Nenhum espaço de trabalho selecionado.
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-8">
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/20">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle className="text-2xl">IM</CardTitle>
              <CardDescription className="mt-1 max-w-3xl">
                Conecte Feishu, WeChat, WeCom, DingTalk, QQ, Telegram e WhatsApp
                como contas de espaço de trabalho compartilhadas ou vincule o
                login a um membro específico do espaço de trabalho. Cada chat
                direto ou grupo externo ainda cria automaticamente sua própria
                conversa no espaço de trabalho. O roteamento de sessão e o
                mapeamento de propriedade de endereço são gerenciados aqui, não
                na página de chat.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              onClick={() => void loadData(true)}
              disabled={refreshing}
            >
              {refreshing ? (
                <RefreshCw className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Atualizar
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 px-6 py-5 text-sm text-muted-foreground md:grid-cols-4">
          <div>
            <div className="font-medium text-foreground">
              Espaço de trabalho
            </div>
            <div>{workspaceName || workspaceId}</div>
          </div>
          <div>
            <div className="font-medium text-foreground">Contas</div>
            <div>{accounts.length}</div>
          </div>
          <div>
            <div className="font-medium text-foreground">Sessões</div>
            <div>{sessions.length}</div>
          </div>
          <div>
            <div className="font-medium text-foreground">Endereços</div>
            <div>{externalUsers.length}</div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="size-4" />
              Adicionar Bot do App Feishu
            </CardTitle>
            <CardDescription>
              Insira as credenciais do aplicativo diretamente. Escolha se esta
              conta de transporte é de propriedade do espaço de trabalho ou de
              um membro. Para o modo webhook, o Synapse gera a URL de chamada
              após a criação da conta.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="feishu-display-name">Nome de exibição</Label>
                <Input
                  id="feishu-display-name"
                  value={feishuForm.displayName}
                  onChange={(event) =>
                    setFeishuForm((current) => ({
                      ...current,
                      displayName: event.target.value,
                    }))
                  }
                  placeholder="Bot de Suporte ao Cliente"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="feishu-connection-mode">Modo de conexão</Label>
                <Select
                  value={feishuForm.connectionMode}
                  onValueChange={(value) =>
                    setFeishuForm((current) => ({
                      ...current,
                      connectionMode: value as TransportConnectionMode,
                    }))
                  }
                >
                  <SelectTrigger id="feishu-connection-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="webhook">Webhook</SelectItem>
                    <SelectItem value="long_connection">
                      Conexão longa
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="feishu-app-id">ID do aplicativo</Label>
                <Input
                  id="feishu-app-id"
                  value={feishuForm.appId}
                  onChange={(event) =>
                    setFeishuForm((current) => ({
                      ...current,
                      appId: event.target.value,
                    }))
                  }
                  placeholder="cli_xxxxxxxxx"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="feishu-app-secret">Segredo do aplicativo</Label>
                <Input
                  id="feishu-app-secret"
                  type="password"
                  value={feishuForm.appSecret}
                  onChange={(event) =>
                    setFeishuForm((current) => ({
                      ...current,
                      appSecret: event.target.value,
                    }))
                  }
                  placeholder="Insira o segredo do aplicativo"
                />
              </div>
            </div>

            {feishuForm.connectionMode === "webhook" ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="feishu-verification-token">
                    Token de verificação
                  </Label>
                  <Input
                    id="feishu-verification-token"
                    value={feishuForm.verificationToken}
                    onChange={(event) =>
                      setFeishuForm((current) => ({
                        ...current,
                        verificationToken: event.target.value,
                      }))
                    }
                    placeholder="token de verificação"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="feishu-encrypt-key">
                    Criar chave de criptografia
                  </Label>
                  <Input
                    id="feishu-encrypt-key"
                    type="password"
                    value={feishuForm.encryptKey}
                    onChange={(event) =>
                      setFeishuForm((current) => ({
                        ...current,
                        encryptKey: event.target.value,
                      }))
                    }
                    placeholder="criar chave de criptografia"
                  />
                </div>
              </div>
            ) : null}

            <TransportAccountOwnerFields
              idPrefix="feishu"
              ownerScope={feishuForm.ownerScope}
              ownerWorkspaceMemberId={feishuForm.ownerWorkspaceMemberId}
              workspaceMembers={sortedWorkspaceMembers}
              onOwnerScopeChange={(value) =>
                setFeishuForm((current) => ({
                  ...current,
                  ownerScope: value,
                  ownerWorkspaceMemberId:
                    value === "workspace" ? "" : current.ownerWorkspaceMemberId,
                  inboundActorMode:
                    value === "workspace" &&
                    current.inboundActorMode === "follow_owner_chief_actor"
                      ? "none"
                      : current.inboundActorMode,
                }))
              }
              onOwnerWorkspaceMemberIdChange={(value) =>
                setFeishuForm((current) => ({
                  ...current,
                  ownerWorkspaceMemberId: value,
                }))
              }
            />

            <TransportAccountInboundActorFields
              idPrefix="feishu"
              ownerScope={feishuForm.ownerScope}
              inboundActorMode={feishuForm.inboundActorMode}
              inboundActorId={feishuForm.inboundActorId}
              actors={actorOptions}
              onInboundActorModeChange={(value) =>
                setFeishuForm((current) => ({
                  ...current,
                  inboundActorMode: value,
                  inboundActorId:
                    value === "specified_actor" ? current.inboundActorId : "",
                }))
              }
              onInboundActorIdChange={(value) =>
                setFeishuForm((current) => ({
                  ...current,
                  inboundActorId: value,
                }))
              }
            />

            <div className="flex justify-end">
              <Button
                onClick={() => void handleCreateFeishuAccount()}
                disabled={creatingFeishu}
              >
                {creatingFeishu ? "Creating..." : "Criar conta Feishu"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="size-4" />
              Adicionar Bot AI WeCom (conexão longa)
            </CardTitle>
            <CardDescription>
              Insira o BotID e a Secret do console administrativo WeCom (modo
              API &gt; conexão longa). O Synapse abre um WebSocket persistente
              para wss://openws.work.weixin.qq.com — não é necessário URL de
              callback público. A versão v1 suporta apenas texto e markdown;
              imagem / arquivo / template_card estão fora do escopo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="wecom-display-name">Nome de exibição</Label>
                <Input
                  id="wecom-display-name"
                  value={wecomForm.displayName}
                  onChange={(event) =>
                    setWecomForm((current) => ({
                      ...current,
                      displayName: event.target.value,
                    }))
                  }
                  placeholder="Bot AI WeCom"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wecom-base-ws-url">
                  URL WSS base (opcional)
                </Label>
                <Input
                  id="wecom-base-ws-url"
                  value={wecomForm.baseWsUrl}
                  onChange={(event) =>
                    setWecomForm((current) => ({
                      ...current,
                      baseWsUrl: event.target.value,
                    }))
                  }
                  placeholder="wss://openws.work.weixin.qq.com"
                />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="wecom-bot-id">BotID</Label>
                <Input
                  id="wecom-bot-id"
                  value={wecomForm.botId}
                  onChange={(event) =>
                    setWecomForm((current) => ({
                      ...current,
                      botId: event.target.value,
                    }))
                  }
                  placeholder="bot id do WeCom admin"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wecom-secret">Secret</Label>
                <Input
                  id="wecom-secret"
                  type="password"
                  value={wecomForm.secret}
                  onChange={(event) =>
                    setWecomForm((current) => ({
                      ...current,
                      secret: event.target.value,
                    }))
                  }
                  placeholder="bot secret"
                />
              </div>
            </div>

            <TransportAccountOwnerFields
              idPrefix="wecom"
              ownerScope={wecomForm.ownerScope}
              ownerWorkspaceMemberId={wecomForm.ownerWorkspaceMemberId}
              workspaceMembers={sortedWorkspaceMembers}
              onOwnerScopeChange={(value) =>
                setWecomForm((current) => ({
                  ...current,
                  ownerScope: value,
                  ownerWorkspaceMemberId:
                    value === "workspace" ? "" : current.ownerWorkspaceMemberId,
                  inboundActorMode:
                    value === "workspace" &&
                    current.inboundActorMode === "follow_owner_chief_actor"
                      ? "none"
                      : current.inboundActorMode,
                }))
              }
              onOwnerWorkspaceMemberIdChange={(value) =>
                setWecomForm((current) => ({
                  ...current,
                  ownerWorkspaceMemberId: value,
                }))
              }
            />

            <TransportAccountInboundActorFields
              idPrefix="wecom"
              ownerScope={wecomForm.ownerScope}
              inboundActorMode={wecomForm.inboundActorMode}
              inboundActorId={wecomForm.inboundActorId}
              actors={actorOptions}
              onInboundActorModeChange={(value) =>
                setWecomForm((current) => ({
                  ...current,
                  inboundActorMode: value,
                  inboundActorId:
                    value === "specified_actor" ? current.inboundActorId : "",
                }))
              }
              onInboundActorIdChange={(value) =>
                setWecomForm((current) => ({
                  ...current,
                  inboundActorId: value,
                }))
              }
            />

            <div className="flex justify-end">
              <Button
                onClick={() => void handleCreateWecomAccount()}
                disabled={creatingWecom}
              >
                {creatingWecom ? "Creating..." : "Criar conta WeCom"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ScanLine className="size-4" />
              Conectar WeChat via QR
            </CardTitle>
            <CardDescription>
              Inicie uma sessão QR, escaneie com WeChat e o Synapse armazenará o
              token do bot automaticamente após a confirmação. A conta conectada
              pode ser propriedade do workspace ou de um membro específico do
              workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="weixin-display-name">Nome de exibição</Label>
              <Input
                id="weixin-display-name"
                value={weixinForm.displayName}
                onChange={(event) =>
                  setWeixinForm((current) => ({
                    ...current,
                    displayName: event.target.value,
                  }))
                }
                placeholder="Bot WeChat de Vendas"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="weixin-base-url">URL base (opcional)</Label>
              <Input
                id="weixin-base-url"
                value={weixinForm.baseUrl}
                onChange={(event) =>
                  setWeixinForm((current) => ({
                    ...current,
                    baseUrl: event.target.value,
                  }))
                }
                placeholder="https://ilinkai.weixin.qq.com"
              />
            </div>

            <TransportAccountOwnerFields
              idPrefix="weixin"
              ownerScope={weixinForm.ownerScope}
              ownerWorkspaceMemberId={weixinForm.ownerWorkspaceMemberId}
              workspaceMembers={sortedWorkspaceMembers}
              onOwnerScopeChange={(value) =>
                setWeixinForm((current) => ({
                  ...current,
                  ownerScope: value,
                  ownerWorkspaceMemberId:
                    value === "workspace" ? "" : current.ownerWorkspaceMemberId,
                  inboundActorMode:
                    value === "workspace" &&
                    current.inboundActorMode === "follow_owner_chief_actor"
                      ? "none"
                      : current.inboundActorMode,
                }))
              }
              onOwnerWorkspaceMemberIdChange={(value) =>
                setWeixinForm((current) => ({
                  ...current,
                  ownerWorkspaceMemberId: value,
                }))
              }
            />

            <TransportAccountInboundActorFields
              idPrefix="weixin"
              ownerScope={weixinForm.ownerScope}
              inboundActorMode={weixinForm.inboundActorMode}
              inboundActorId={weixinForm.inboundActorId}
              actors={actorOptions}
              onInboundActorModeChange={(value) =>
                setWeixinForm((current) => ({
                  ...current,
                  inboundActorMode: value,
                  inboundActorId:
                    value === "specified_actor" ? current.inboundActorId : "",
                }))
              }
              onInboundActorIdChange={(value) =>
                setWeixinForm((current) => ({
                  ...current,
                  inboundActorId: value,
                }))
              }
            />

            <Button
              className="w-full"
              onClick={() => void handleStartWeixinQr()}
              disabled={creatingWeixin}
            >
              {creatingWeixin ? "Gerando QR..." : "Gerar QR WeChat"}
            </Button>

            {weixinSession ? (
              <div className="space-y-3 rounded-2xl border bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      Sessão QR
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Status: {weixinSession.status}
                    </div>
                  </div>
                  <Badge variant="outline">{weixinSession.status}</Badge>
                </div>

                {weixinQrImageUrl ? (
                  <div className="overflow-hidden rounded-2xl border bg-white p-3">
                    <Image
                      src={weixinQrImageUrl}
                      alt="QR WeChat"
                      width={288}
                      height={288}
                      unoptimized
                      className="mx-auto max-h-72 w-full max-w-72 rounded-xl object-contain"
                    />
                  </div>
                ) : null}

                <div className="text-sm text-muted-foreground">
                  {weixinSession.message}
                </div>
                {weixinSession.status ===
                WEIXIN_QR_LOGIN_STATUS.NEED_VERIFYCODE ? (
                  <div className="flex gap-2">
                    <Input
                      value={weixinVerifyCode}
                      onChange={(event) =>
                        setWeixinVerifyCode(event.target.value)
                      }
                      placeholder="Código de verificação"
                      inputMode="numeric"
                      disabled={submittingWeixinVerifyCode}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          void handleSubmitWeixinVerifyCode()
                        }
                      }}
                    />
                    <Button
                      onClick={() => void handleSubmitWeixinVerifyCode()}
                      disabled={
                        submittingWeixinVerifyCode || !weixinVerifyCode.trim()
                      }
                    >
                      Enviar
                    </Button>
                  </div>
                ) : null}
                <div className="text-xs text-muted-foreground">
                  Expira: {formatDateTime(weixinSession.expiresAt)}
                </div>
                {weixinSession.transportAccount ? (
                  <div className="rounded-xl bg-background px-3 py-3 text-sm">
                    Conta conectada:{" "}
                    <span className="font-medium text-foreground">
                      {weixinSession.transportAccount.displayName}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Adicionar Bot DingTalk</CardTitle>
          <CardDescription>
            Conecte um robô empresarial do DingTalk via modo Stream. O fluxo
            padrão usa o Device Flow scan-to-authorize; se o provedor de
            registro não estiver disponível, o formulário cai para a entrada
            manual do AppKey + AppSecret.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="dingtalk-display-name">Nome de exibição</Label>
              <Input
                id="dingtalk-display-name"
                placeholder="DingTalk Bot"
                value={dingtalkForm.displayName}
                onChange={(event) =>
                  setDingtalkForm((current) => ({
                    ...current,
                    displayName: event.target.value,
                  }))
                }
              />
            </div>
          </div>
          <TransportAccountOwnerFields
            idPrefix="dingtalk"
            ownerScope={dingtalkForm.ownerScope}
            ownerWorkspaceMemberId={dingtalkForm.ownerWorkspaceMemberId}
            workspaceMembers={sortedWorkspaceMembers}
            onOwnerScopeChange={(value) =>
              setDingtalkForm((current) => ({
                ...current,
                ownerScope: value,
                ownerWorkspaceMemberId:
                  value === "workspace" ? "" : current.ownerWorkspaceMemberId,
                // The backend rejects `follow_owner_chief_actor` for
                // workspace-owned accounts (controller/_shared.ts:132).
                // Mirror the Feishu/Weixin flow: reset to "none" when the
                // owner switches back so the user doesn't submit a stale
                // combination that fails 400.
                inboundActorMode:
                  value === "workspace" &&
                  current.inboundActorMode === "follow_owner_chief_actor"
                    ? "none"
                    : current.inboundActorMode,
              }))
            }
            onOwnerWorkspaceMemberIdChange={(value) =>
              setDingtalkForm((current) => ({
                ...current,
                ownerWorkspaceMemberId: value,
              }))
            }
          />

          <TransportAccountInboundActorFields
            idPrefix="dingtalk"
            ownerScope={dingtalkForm.ownerScope}
            inboundActorMode={dingtalkForm.inboundActorMode}
            inboundActorId={dingtalkForm.inboundActorId}
            actors={actorOptions}
            onInboundActorModeChange={(value) =>
              setDingtalkForm((current) => ({
                ...current,
                inboundActorMode: value,
                inboundActorId:
                  value === "specified_actor" ? current.inboundActorId : "",
              }))
            }
            onInboundActorIdChange={(value) =>
              setDingtalkForm((current) => ({
                ...current,
                inboundActorId: value,
              }))
            }
          />

          {dingtalkManualMode ? (
            <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
              <div className="text-sm font-medium text-foreground">
                Chave de Aplicativo Manual / Segredo do Aplicativo
              </div>
              <div className="text-xs text-muted-foreground">
                Cole as credenciais da Plataforma Aberta do DingTalk (Painel do
                Desenvolvedor → seu aplicativo → Credenciais).
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="dingtalk-client-id">
                    ID do Cliente (Chave de Aplicativo)
                  </Label>
                  <Input
                    id="dingtalk-client-id"
                    placeholder="dingxxxxxxxxxxxxxxxx"
                    value={dingtalkForm.clientId}
                    onChange={(event) =>
                      setDingtalkForm((current) => ({
                        ...current,
                        clientId: event.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="dingtalk-client-secret">
                    Segredo do Cliente (Segredo do Aplicativo)
                  </Label>
                  <Input
                    id="dingtalk-client-secret"
                    type="password"
                    placeholder="•••••••••••••••"
                    value={dingtalkForm.clientSecret}
                    onChange={(event) =>
                      setDingtalkForm((current) => ({
                        ...current,
                        clientSecret: event.target.value,
                      }))
                    }
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => void handleCreateDingtalkManual()}
                  disabled={creatingDingtalkManual}
                >
                  {creatingDingtalkManual
                    ? "Saving..."
                    : "Criar conta do DingTalk"}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDingtalkManualMode(false)
                    setDingtalkSession(null)
                    setDingtalkTransientError(null)
                  }}
                  disabled={creatingDingtalkManual}
                >
                  Voltar para varredura
                </Button>
              </div>
            </div>
          ) : (
            <Button
              onClick={() => void handleStartDingtalkDeviceFlow()}
              disabled={creatingDingtalk}
            >
              {creatingDingtalk
                ? "Starting..."
                : "Varra para registrar o bot do DingTalk"}
            </Button>
          )}

          {dingtalkSession ? (
            <div className="space-y-3 rounded-2xl border bg-muted/20 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-foreground">
                    Sessão de Fluxo de Dispositivo
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Status: {dingtalkSession.status}
                  </div>
                </div>
                <Badge variant="outline">{dingtalkSession.status}</Badge>
              </div>

              {dingtalkQrImageUrl ? (
                <div className="overflow-hidden rounded-2xl border bg-white p-3">
                  <Image
                    src={dingtalkQrImageUrl}
                    alt="QR Code de autorização do DingTalk"
                    width={288}
                    height={288}
                    unoptimized
                    className="mx-auto max-h-72 w-full max-w-72 rounded-xl object-contain"
                  />
                </div>
              ) : null}

              {dingtalkSession.userCode ? (
                <div className="rounded-xl bg-background px-3 py-2 text-sm">
                  Código do usuário:{" "}
                  <span className="font-mono font-semibold tracking-wide">
                    {dingtalkSession.userCode}
                  </span>
                </div>
              ) : null}

              {dingtalkSession.message ? (
                <div className="text-sm text-muted-foreground">
                  {dingtalkSession.message}
                </div>
              ) : null}

              {dingtalkTransientError ? (
                <div className="text-xs text-amber-600 dark:text-amber-400">
                  {dingtalkTransientError}
                </div>
              ) : null}

              <div className="text-xs text-muted-foreground">
                Expira: {formatDateTime(dingtalkSession.expiresAt)}
              </div>

              {dingtalkSession.transportAccount ? (
                <div className="rounded-xl bg-background px-3 py-3 text-sm">
                  Conta conectada:{" "}
                  <span className="font-medium text-foreground">
                    {dingtalkSession.transportAccount.displayName}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="size-4" />
            Adicionar Bot QQ
          </CardTitle>
          <CardDescription>
            Conecte um bot oficial do QQ via webhook ou conexão longa. A conexão
            longa é recomendada para v1 — o webhook precisa que o operador
            confirme que o QQ realmente entrega eventos C2C / GROUP_AT antes de
            aceitar mensagens de entrada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="qq-display-name">Nome de exibição</Label>
              <Input
                id="qq-display-name"
                value={qqForm.displayName}
                onChange={(event) =>
                  setQqForm((current) => ({
                    ...current,
                    displayName: event.target.value,
                  }))
                }
                placeholder="Bot do Cliente do QQ"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="qq-connection-mode">Modo de conexão</Label>
              <Select
                value={qqForm.connectionMode}
                onValueChange={(value) =>
                  setQqForm((current) => ({
                    ...current,
                    connectionMode: value as TransportConnectionMode,
                  }))
                }
              >
                <SelectTrigger id="qq-connection-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="long_connection">
                    Conexão longa (recomendada)
                  </SelectItem>
                  <SelectItem value="webhook">Webhook</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="qq-app-id">ID do aplicativo</Label>
              <Input
                id="qq-app-id"
                value={qqForm.appId}
                onChange={(event) =>
                  setQqForm((current) => ({
                    ...current,
                    appId: event.target.value,
                  }))
                }
                placeholder="102000000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="qq-client-secret">Segredo do cliente</Label>
              <Input
                id="qq-client-secret"
                type="password"
                value={qqForm.clientSecret}
                onChange={(event) =>
                  setQqForm((current) => ({
                    ...current,
                    clientSecret: event.target.value,
                  }))
                }
                placeholder="clientSecret do console do QQ"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="qq-bot-secret">
              Segredo do Bot (opcional, para webhook Ed25519)
            </Label>
            <Input
              id="qq-bot-secret"
              type="password"
              value={qqForm.botSecret}
              onChange={(event) =>
                setQqForm((current) => ({
                  ...current,
                  botSecret: event.target.value,
                }))
              }
              placeholder="Retorna ao clientSecret se vazio"
            />
            <p className="text-xs text-muted-foreground">
              Os webhooks do QQ assinam os payloads com uma semente Ed25519
              derivada do segredo do bot. Deixe em branco a menos que o console
              do QQ exponha um botSecret separado de clientSecret.
            </p>
          </div>

          {qqForm.connectionMode === "webhook" ? (
            <div className="space-y-2 rounded-2xl border border-dashed bg-muted/20 p-4">
              <Label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={qqForm.webhookInboundConfirmed}
                  onChange={(event) =>
                    setQqForm((current) => ({
                      ...current,
                      webhookInboundConfirmed: event.target.checked,
                    }))
                  }
                  className="size-4"
                />
                Conforme que o webhook do QQ entrega eventos de mensagem C2C /
                GROUP_AT para esta conta (OQ2 verificado).
              </Label>
              <p className="text-xs text-muted-foreground">
                Se desmarcado: as vinculações desta conta padrão como saída
                desativada e mensagens de entrada são descartadas. O modo de
                conexão longa ignora este controle.
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="qq-url-domains">
              Domínios de URL permitidos (um por linha)
            </Label>
            <textarea
              id="qq-url-domains"
              value={qqForm.configuredUrlDomains}
              onChange={(event) =>
                setQqForm((current) => ({
                  ...current,
                  configuredUrlDomains: event.target.value,
                }))
              }
              placeholder={"dashboard.example.com"}
              className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
            <p className="text-xs text-muted-foreground">
              Use os domínios cadastrados em &quot;消息URL 配置&quot; no console
              do QQ. Mensagens destinadas a outros domínios falham antes do
              envio e não consomem a cota. Curingas e endereços IP são
              rejeitados.
            </p>
          </div>

          <TransportAccountOwnerFields
            idPrefix="qq"
            ownerScope={qqForm.ownerScope}
            ownerWorkspaceMemberId={qqForm.ownerWorkspaceMemberId}
            workspaceMembers={sortedWorkspaceMembers}
            onOwnerScopeChange={(value) =>
              setQqForm((current) => ({
                ...current,
                ownerScope: value,
                ownerWorkspaceMemberId:
                  value === "workspace" ? "" : current.ownerWorkspaceMemberId,
                inboundActorMode:
                  value === "workspace" &&
                  current.inboundActorMode === "follow_owner_chief_actor"
                    ? "none"
                    : current.inboundActorMode,
              }))
            }
            onOwnerWorkspaceMemberIdChange={(value) =>
              setQqForm((current) => ({
                ...current,
                ownerWorkspaceMemberId: value,
              }))
            }
          />

          <TransportAccountInboundActorFields
            idPrefix="qq"
            ownerScope={qqForm.ownerScope}
            inboundActorMode={qqForm.inboundActorMode}
            inboundActorId={qqForm.inboundActorId}
            actors={actorOptions}
            onInboundActorModeChange={(value) =>
              setQqForm((current) => ({
                ...current,
                inboundActorMode: value,
                inboundActorId:
                  value === "specified_actor" ? current.inboundActorId : "",
              }))
            }
            onInboundActorIdChange={(value) =>
              setQqForm((current) => ({
                ...current,
                inboundActorId: value,
              }))
            }
          />

          <div className="flex justify-end">
            <Button
              onClick={() => void handleCreateQqAccount()}
              disabled={creatingQq}
            >
              {creatingQq ? "Creating..." : "Criar conta do QQ"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="size-4" />
            Adicionar Bot Telegram
          </CardTitle>
          <CardDescription>
            Conecte um bot do Telegram via token do BotFather. A conexão longa
            (getUpdates long-poll) não precisa URL pública; o modo webhook
            registra um callback com um token de segredo. O Synapse testa o
            token com getMe ao criar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="telegram-display-name">Nome de exibição</Label>
              <Input
                id="telegram-display-name"
                value={telegramForm.displayName}
                onChange={(event) =>
                  setTelegramForm((current) => ({
                    ...current,
                    displayName: event.target.value,
                  }))
                }
                placeholder="Bot de Suporte do Telegram"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="telegram-connection-mode">Modo de conexão</Label>
              <Select
                value={telegramForm.connectionMode}
                onValueChange={(value) =>
                  setTelegramForm((current) => ({
                    ...current,
                    connectionMode: value as TransportConnectionMode,
                  }))
                }
              >
                <SelectTrigger id="telegram-connection-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="long_connection">
                    Conexão longa (recomendada)
                  </SelectItem>
                  <SelectItem value="webhook">Webhook</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="telegram-bot-token">Token do bot</Label>
            <Input
              id="telegram-bot-token"
              type="password"
              value={telegramForm.botToken}
              onChange={(event) =>
                setTelegramForm((current) => ({
                  ...current,
                  botToken: event.target.value,
                }))
              }
              placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
            />
            <p className="text-xs text-muted-foreground">
              O token emitido por @BotFather. Validado ao vivo com getMe no
              create.
            </p>
          </div>

          {telegramForm.connectionMode === "webhook" ? (
            <div className="space-y-2">
              <Label htmlFor="telegram-webhook-secret">
                Token secreto do webhook
              </Label>
              <Input
                id="telegram-webhook-secret"
                type="password"
                value={telegramForm.webhookSecretToken}
                onChange={(event) =>
                  setTelegramForm((current) => ({
                    ...current,
                    webhookSecretToken: event.target.value,
                  }))
                }
                placeholder="Necessário para o modo de webhook"
              />
              <p className="text-xs text-muted-foreground">
                Enviado como cabeçalho X-Telegram-Bot-Api-Secret-Token. O
                Synapse registra o webhook para você com setWebhook.
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="telegram-api-root">Raiz da API (opcional)</Label>
            <Input
              id="telegram-api-root"
              value={telegramForm.apiRoot}
              onChange={(event) =>
                setTelegramForm((current) => ({
                  ...current,
                  apiRoot: event.target.value,
                }))
              }
              placeholder="https://api.telegram.org"
            />
            <p className="text-xs text-muted-foreground">
              Sobrescreva apenas para um servidor Bot API auto-hospedado. Deixe
              vazio para a API Telegram pública.
            </p>
          </div>

          <TransportAccountOwnerFields
            idPrefix="telegram"
            ownerScope={telegramForm.ownerScope}
            ownerWorkspaceMemberId={telegramForm.ownerWorkspaceMemberId}
            workspaceMembers={sortedWorkspaceMembers}
            onOwnerScopeChange={(value) =>
              setTelegramForm((current) => ({
                ...current,
                ownerScope: value,
                ownerWorkspaceMemberId:
                  value === "workspace" ? "" : current.ownerWorkspaceMemberId,
                inboundActorMode:
                  value === "workspace" &&
                  current.inboundActorMode === "follow_owner_chief_actor"
                    ? "none"
                    : current.inboundActorMode,
              }))
            }
            onOwnerWorkspaceMemberIdChange={(value) =>
              setTelegramForm((current) => ({
                ...current,
                ownerWorkspaceMemberId: value,
              }))
            }
          />

          <TransportAccountInboundActorFields
            idPrefix="telegram"
            ownerScope={telegramForm.ownerScope}
            inboundActorMode={telegramForm.inboundActorMode}
            inboundActorId={telegramForm.inboundActorId}
            actors={actorOptions}
            onInboundActorModeChange={(value) =>
              setTelegramForm((current) => ({
                ...current,
                inboundActorMode: value,
                inboundActorId:
                  value === "specified_actor" ? current.inboundActorId : "",
              }))
            }
            onInboundActorIdChange={(value) =>
              setTelegramForm((current) => ({
                ...current,
                inboundActorId: value,
              }))
            }
          />

          <div className="flex justify-end">
            <Button
              onClick={() => void handleCreateTelegramAccount()}
              disabled={creatingTelegram}
            >
              {creatingTelegram ? "Creating..." : "Criar conta do Telegram"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="size-4" />
            Adicionar WhatsApp (Cloud API)
          </CardTitle>
          <CardDescription>
            Conecte um número oficial de WhatsApp Business Cloud. Apenas
            webhook. Após criar a conta, registre o URL de callback e o token de
            verificação exibidos abaixo no dashboard do Meta App (WhatsApp &gt;
            Configurações).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="whatsapp-display-name">Nome de exibição</Label>
              <Input
                id="whatsapp-display-name"
                value={whatsappForm.displayName}
                onChange={(event) =>
                  setWhatsappForm((current) => ({
                    ...current,
                    displayName: event.target.value,
                  }))
                }
                placeholder="WhatsApp Cloud"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp-graph-version">
                Versão da Graph API
              </Label>
              <Input
                id="whatsapp-graph-version"
                value={whatsappForm.graphApiVersion}
                onChange={(event) =>
                  setWhatsappForm((current) => ({
                    ...current,
                    graphApiVersion: event.target.value,
                  }))
                }
                placeholder="v23.0"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="whatsapp-phone-number-id">
                ID do número de telefone
              </Label>
              <Input
                id="whatsapp-phone-number-id"
                value={whatsappForm.phoneNumberId}
                onChange={(event) =>
                  setWhatsappForm((current) => ({
                    ...current,
                    phoneNumberId: event.target.value,
                  }))
                }
                placeholder="1234567890"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp-waba-id">ID WABA</Label>
              <Input
                id="whatsapp-waba-id"
                value={whatsappForm.wabaId}
                onChange={(event) =>
                  setWhatsappForm((current) => ({
                    ...current,
                    wabaId: event.target.value,
                  }))
                }
                placeholder="ID da Conta de WhatsApp Business"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="whatsapp-app-id">ID do aplicativo</Label>
              <Input
                id="whatsapp-app-id"
                value={whatsappForm.appId}
                onChange={(event) =>
                  setWhatsappForm((current) => ({
                    ...current,
                    appId: event.target.value,
                  }))
                }
                placeholder="ID do Meta App"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp-app-secret">Segredo da aplicação</Label>
              <Input
                id="whatsapp-app-secret"
                type="password"
                value={whatsappForm.appSecret}
                onChange={(event) =>
                  setWhatsappForm((current) => ({
                    ...current,
                    appSecret: event.target.value,
                  }))
                }
                placeholder="Segredo do Meta App"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="whatsapp-access-token">Token de acesso</Label>
            <Input
              id="whatsapp-access-token"
              type="password"
              value={whatsappForm.accessToken}
              onChange={(event) =>
                setWhatsappForm((current) => ({
                  ...current,
                  accessToken: event.target.value,
                }))
              }
              placeholder="Token de acesso permanente do usuário-sistema"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="whatsapp-verify-token">
              Token de verificação do webhook
            </Label>
            <Input
              id="whatsapp-verify-token"
              value={whatsappForm.webhookVerifyToken}
              onChange={(event) =>
                setWhatsappForm((current) => ({
                  ...current,
                  webhookVerifyToken: event.target.value,
                }))
              }
              placeholder="Um token que você escolhe; o Meta ecoa em GET verify"
            />
            <p className="text-xs text-muted-foreground">
              Você escolhe este valor. Digite o MESMO token na configuração do
              webhook do Meta para que a handshake de verificação GET tenha
              sucesso.
            </p>
          </div>

          <TransportAccountOwnerFields
            idPrefix="whatsapp"
            ownerScope={whatsappForm.ownerScope}
            ownerWorkspaceMemberId={whatsappForm.ownerWorkspaceMemberId}
            workspaceMembers={sortedWorkspaceMembers}
            onOwnerScopeChange={(value) =>
              setWhatsappForm((current) => ({
                ...current,
                ownerScope: value,
                ownerWorkspaceMemberId:
                  value === "workspace" ? "" : current.ownerWorkspaceMemberId,
              }))
            }
            onOwnerWorkspaceMemberIdChange={(value) =>
              setWhatsappForm((current) => ({
                ...current,
                ownerWorkspaceMemberId: value,
              }))
            }
          />

          {whatsappWebhookInfo ? (
            <div className="space-y-2 rounded-2xl border border-dashed bg-muted/20 p-4">
              <div className="text-sm font-medium text-foreground">
                Configure o webhook do Meta a seguir
              </div>
              <p className="text-xs text-muted-foreground">
                No dashboard do Meta App (WhatsApp &gt; Configurações), defina o
                URL de callback e o token de verificação abaixo, depois
                inscreva-se no campo{" "}
                <span className="font-mono">mensagens.</span> campo.
              </p>
              <div className="rounded-xl bg-background px-3 py-2 text-xs">
                <div className="text-muted-foreground">URL de callback</div>
                <div className="font-mono break-all text-foreground">
                  {whatsappWebhookInfo.callbackUrl || "(set app.baseUrl)"}
                </div>
              </div>
              <div className="rounded-xl bg-background px-3 py-2 text-xs">
                <div className="text-muted-foreground">Verificar token</div>
                <div className="font-mono break-all text-foreground">
                  {whatsappWebhookInfo.verifyToken}
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button
              onClick={() => void handleCreateWhatsappAccount()}
              disabled={creatingWhatsapp}
            >
              {creatingWhatsapp ? "Creating..." : "Criar uma conta no WhatsApp"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ScanLine className="size-4" />
            Conecte o WhatsApp (não oficial)
          </CardTitle>
          <CardDescription>
            Vincule uma conta pessoal do WhatsApp pelo conector não oficial
            Baileys. Escaneie um código QR ou digite o código de pareamento. A
            verificação comercial da Meta é dispensada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50/70 p-4 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="text-sm font-semibold">
              Conector não oficial. Use por sua conta e risco.
            </div>
            <p className="text-xs">
              Isso conecta uma conta real do WhatsApp por meio de um protocolo
              não oficial que a <strong>Meta não autoriza</strong> e que viola
              os Termos de Serviço do WhatsApp. O número conectado pode sofrer{" "}
              <strong>limitação, suspensão ou banimento definitivo</strong> a
              qualquer momento e sem aviso. Não use seu número principal ou
              pessoal. Mantenha baixo o volume de mensagens automáticas e
              suspenda a sessão diante de qualquer sinal de falha no protocolo.
              O Synapse não pode recuperar uma conta banida.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="whatsapp-unofficial-display-name">
              Nome de exibição
            </Label>
            <Input
              id="whatsapp-unofficial-display-name"
              value={whatsappUnofficialForm.displayName}
              onChange={(event) =>
                setWhatsappUnofficialForm((current) => ({
                  ...current,
                  displayName: event.target.value,
                }))
              }
              placeholder="WhatsApp pessoal"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="whatsapp-unofficial-login-method">
              Método de login
            </Label>
            <Select
              value={whatsappUnofficialForm.loginMethod}
              onValueChange={(value) =>
                setWhatsappUnofficialForm((current) => ({
                  ...current,
                  loginMethod: value as "qr" | "pairing",
                }))
              }
            >
              <SelectTrigger id="whatsapp-unofficial-login-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="qr">Escanagem QR</SelectItem>
                <SelectItem value="pairing">
                  Código de emparelhamento (telefone)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {whatsappUnofficialForm.loginMethod === "pairing" ? (
            <div className="space-y-2">
              <Label htmlFor="whatsapp-unofficial-phone">
                Número de telefone (E.164)
              </Label>
              <Input
                id="whatsapp-unofficial-phone"
                value={whatsappUnofficialForm.phoneNumberE164}
                onChange={(event) =>
                  setWhatsappUnofficialForm((current) => ({
                    ...current,
                    phoneNumberE164: event.target.value,
                  }))
                }
                placeholder="+14155552671"
                inputMode="tel"
              />
            </div>
          ) : null}

          <TransportAccountOwnerFields
            idPrefix="whatsapp-unofficial"
            ownerScope={whatsappUnofficialForm.ownerScope}
            ownerWorkspaceMemberId={
              whatsappUnofficialForm.ownerWorkspaceMemberId
            }
            workspaceMembers={sortedWorkspaceMembers}
            onOwnerScopeChange={(value) =>
              setWhatsappUnofficialForm((current) => ({
                ...current,
                ownerScope: value,
                ownerWorkspaceMemberId:
                  value === "workspace" ? "" : current.ownerWorkspaceMemberId,
                inboundActorMode:
                  value === "workspace" &&
                  current.inboundActorMode === "follow_owner_chief_actor"
                    ? "none"
                    : current.inboundActorMode,
              }))
            }
            onOwnerWorkspaceMemberIdChange={(value) =>
              setWhatsappUnofficialForm((current) => ({
                ...current,
                ownerWorkspaceMemberId: value,
              }))
            }
          />

          <TransportAccountInboundActorFields
            idPrefix="whatsapp-unofficial"
            ownerScope={whatsappUnofficialForm.ownerScope}
            inboundActorMode={whatsappUnofficialForm.inboundActorMode}
            inboundActorId={whatsappUnofficialForm.inboundActorId}
            actors={actorOptions}
            onInboundActorModeChange={(value) =>
              setWhatsappUnofficialForm((current) => ({
                ...current,
                inboundActorMode: value,
                inboundActorId:
                  value === "specified_actor" ? current.inboundActorId : "",
              }))
            }
            onInboundActorIdChange={(value) =>
              setWhatsappUnofficialForm((current) => ({
                ...current,
                inboundActorId: value,
              }))
            }
          />

          <Button
            className="w-full"
            onClick={() => void handleStartWhatsappUnofficialLogin()}
            disabled={startingWhatsappUnofficial}
          >
            {startingWhatsappUnofficial
              ? "Starting..."
              : whatsappUnofficialForm.loginMethod === "pairing"
                ? "Obtenha o código de acoplamento"
                : "Gerar WhatsApp QR"}
          </Button>

          {whatsappUnofficialSession ? (
            <div className="space-y-3 rounded-2xl border bg-muted/20 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-foreground">
                    Sessão de login
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Status: {whatsappUnofficialSession.status}
                  </div>
                </div>
                <Badge variant="outline">
                  {whatsappUnofficialSession.status}
                </Badge>
              </div>

              {whatsappUnofficialSession.qrDataUrl ? (
                <div className="overflow-hidden rounded-2xl border bg-white p-3">
                  <Image
                    src={whatsappUnofficialSession.qrDataUrl}
                    alt="WhatsApp QR"
                    width={288}
                    height={288}
                    unoptimized
                    className="mx-auto max-h-72 w-full max-w-72 rounded-xl object-contain"
                  />
                </div>
              ) : null}

              {whatsappUnofficialSession.pairingCode ? (
                <div className="rounded-xl bg-background px-3 py-2 text-sm">
                  Código de acoplamento:{" "}
                  <span className="font-mono text-lg font-semibold tracking-widest">
                    {whatsappUnofficialSession.pairingCode}
                  </span>
                  <div className="mt-1 text-xs text-muted-foreground">
                    No celular, abra: WhatsApp &gt; Aparelhos conectados &gt;
                    Conectar com número de telefone.
                  </div>
                </div>
              ) : null}

              {whatsappUnofficialSession.errorMessage ? (
                <div className="text-xs text-destructive">
                  {whatsappUnofficialSession.errorMessage}
                </div>
              ) : null}

              <div className="text-xs text-muted-foreground">
                Expira: {formatDateTime(whatsappUnofficialSession.expiresAt)}
              </div>

              {whatsappUnofficialSession.transportAccountId ? (
                <div className="rounded-xl bg-background px-3 py-3 text-sm">
                  Identificação da conta vinculada:{" "}
                  <span className="font-mono text-foreground">
                    {whatsappUnofficialSession.transportAccountId}
                  </span>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleCancelWhatsappUnofficialLogin()}
                >
                  Cancelar o login
                </Button>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contas ligadas</CardTitle>
          <CardDescription>
            As contas podem pertencer ao espaço de trabalho ou a um de seus
            membros. As conversas são criadas a partir de sessões de mensagens
            recebidas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="text-sm text-muted-foreground">
              Carregando contas...
            </div>
          ) : accounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed px-4 py-4 text-sm text-muted-foreground">
              Ainda não há contas ligadas.
            </div>
          ) : (
            accounts.map((account) => {
              const accountBusy =
                savingAccountId === account.id ||
                disconnectingAccountId === account.id
              const webhookUrl =
                account.connectionMode === "webhook"
                  ? buildWebhookUrl(account)
                  : ""
              const draft = accountSettingsDrafts[account.id] || {
                ownerScope: account.ownerScope,
                ownerWorkspaceMemberId: account.ownerWorkspaceMemberId || "",
                inboundActorMode: account.inboundActorMode,
                inboundActorId: account.inboundActorId || "",
              }
              const savedOwnerLabel = transportAccountOwnerLabel(
                account,
                workspaceMemberById,
                workspaceName
              )
              const draftOwnerLabel = transportAccountOwnerLabel(
                {
                  ownerScope: draft.ownerScope,
                  ownerWorkspaceMemberId:
                    draft.ownerWorkspaceMemberId || undefined,
                },
                workspaceMemberById,
                workspaceName
              )
              const savedInboundActorLabel = transportAccountInboundActorLabel(
                account,
                actorById
              )
              const draftInboundActorLabel =
                draft.inboundActorMode === "specified_actor"
                  ? draft.inboundActorId
                    ? actorOptionLabel(
                        actorById.get(draft.inboundActorId) || {
                          actorId: draft.inboundActorId,
                          displayName: draft.inboundActorId,
                        }
                      )
                    : "Selecionar agente"
                  : prettyAccountInboundActorMode(draft.inboundActorMode)
              return (
                <div
                  key={account.id}
                  className="grid gap-4 rounded-2xl border bg-muted/20 px-4 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-sm font-medium text-foreground">
                        {account.displayName}
                      </div>
                      <Badge variant="secondary">
                        {prettyTransportKind(account.transportKind)}
                      </Badge>
                      <Badge variant="outline">
                        {prettyConnectionMode(account.connectionMode)}
                      </Badge>
                      <Badge variant="outline">
                        {prettyTransportAccountOwnerScope(account.ownerScope)}
                      </Badge>
                      <Badge variant="outline">{account.status}</Badge>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Chave da conta: {account.accountKey}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Proprietário: {savedOwnerLabel}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Atores de entrada: {savedInboundActorLabel}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Atualizado: {formatDateTime(account.updatedAt)}
                    </div>
                  </div>

                  <div className="min-w-0 space-y-3">
                    {connectorMetadata?.get(account.transportKind)
                      ?.showsBaseUrlConfig === true ? (
                      <div className="text-xs text-muted-foreground">
                        URL de base:{" "}
                        {String(
                          account.config?.baseUrl ||
                            "https://ilinkai.weixin.qq.com"
                        )}
                      </div>
                    ) : null}
                    {webhookUrl ? (
                      <div className="rounded-xl bg-background px-3 py-2 text-xs text-muted-foreground">
                        URL do Webhook:{" "}
                        <span className="break-all text-foreground">
                          {webhookUrl}
                        </span>
                      </div>
                    ) : null}
                    <div className="grid gap-3 rounded-xl border bg-background/80 p-3">
                      <div>
                        <div className="text-sm font-medium text-foreground">
                          Configurações vinculativas
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Proprietário e actor de entrada por defeito.
                        </div>
                      </div>
                      <div className="grid gap-3 md:grid-cols-[12rem_minmax(0,1fr)]">
                        <Select
                          value={draft.ownerScope}
                          onValueChange={(value) =>
                            setAccountSettingsDrafts((current) => ({
                              ...current,
                              [account.id]: {
                                ...draft,
                                ownerScope: value as TransportAccountOwnerScope,
                                ownerWorkspaceMemberId:
                                  value === "workspace"
                                    ? ""
                                    : draft.ownerWorkspaceMemberId,
                                inboundActorMode:
                                  value === "workspace" &&
                                  draft.inboundActorMode ===
                                    "follow_owner_chief_actor"
                                    ? "none"
                                    : draft.inboundActorMode,
                              },
                            }))
                          }
                          disabled={accountBusy}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="workspace">
                              Espaço de trabalho
                            </SelectItem>
                            <SelectItem value="workspace_member">
                              Membro do espaço de trabalho
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        {draft.ownerScope === "workspace_member" ? (
                          <Select
                            value={
                              draft.ownerWorkspaceMemberId || UNASSIGNED_VALUE
                            }
                            onValueChange={(value) =>
                              setAccountSettingsDrafts((current) => ({
                                ...current,
                                [account.id]: {
                                  ...draft,
                                  ownerWorkspaceMemberId:
                                    value === UNASSIGNED_VALUE ? "" : value,
                                },
                              }))
                            }
                            disabled={
                              accountBusy || sortedWorkspaceMembers.length === 0
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selecionar membro do espaço de trabalho" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={UNASSIGNED_VALUE}>
                                Selecionar membro do espaço de trabalho
                              </SelectItem>
                              {sortedWorkspaceMembers.map((member) => (
                                <SelectItem key={member.id} value={member.id}>
                                  {workspaceMemberLabel(member)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : null}
                      </div>
                      <TransportAccountInboundActorFields
                        idPrefix={`account-${account.id}`}
                        ownerScope={draft.ownerScope}
                        inboundActorMode={draft.inboundActorMode}
                        inboundActorId={draft.inboundActorId}
                        actors={actorOptions}
                        onInboundActorModeChange={(value) =>
                          setAccountSettingsDrafts((current) => ({
                            ...current,
                            [account.id]: {
                              ...draft,
                              inboundActorMode: value,
                              inboundActorId:
                                value === "specified_actor"
                                  ? draft.inboundActorId
                                  : "",
                            },
                          }))
                        }
                        onInboundActorIdChange={(value) =>
                          setAccountSettingsDrafts((current) => ({
                            ...current,
                            [account.id]: {
                              ...draft,
                              inboundActorId: value,
                            },
                          }))
                        }
                      />
                      {account.transportKind === "qq" ? (
                        <QqAccountConfigEditor
                          account={account}
                          draft={qqConfigDrafts[account.id]}
                          saving={savingQqConfigId === account.id}
                          onChangeDraft={(next) =>
                            setQqConfigDrafts((current) => ({
                              ...current,
                              [account.id]: next,
                            }))
                          }
                          onSave={() => void handleSaveQqConfig(account)}
                        />
                      ) : null}
                      {account.transportKind === "whatsapp_unofficial" ? (
                        <div className="space-y-2 rounded-2xl border border-dashed bg-muted/20 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <div className="text-sm font-medium text-foreground">
                                Interruptor de execução do operador
                              </div>
                              <div className="text-xs text-muted-foreground">
                                Pause esta sessão não oficial imediatamente se
                                suspeitar de falha no protocolo ou risco de
                                banimento. O envio e o recebimento ficam
                                suspensos até a retomada.
                              </div>
                            </div>
                            <Switch
                              checked={
                                whatsappGuardState[account.id]?.paused ?? false
                              }
                              disabled={togglingGuardAccountId === account.id}
                              onCheckedChange={(checked) =>
                                void handleToggleWhatsappGuard(account, checked)
                              }
                            />
                          </div>
                          {whatsappGuardState[account.id]?.paused ? (
                            <div className="text-xs text-amber-600 dark:text-amber-400">
                              Sessão suspensa
                              {whatsappGuardState[account.id].remainingMs > 0
                                ? ` — retoma automaticamente em cerca de ${Math.ceil(
                                    whatsappGuardState[account.id].remainingMs /
                                      1000
                                  )} s`
                                : ""}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-1 text-xs text-muted-foreground">
                          <div>Proprietário efectivo: {draftOwnerLabel}</div>
                          <div>
                            Atores de entrada eficazes: {draftInboundActorLabel}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {account.status === "active" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() =>
                                void handleDisconnectAccount(account)
                              }
                              disabled={accountBusy}
                            >
                              {disconnectingAccountId === account.id
                                ? "Disconnecting..."
                                : "Desligação"}
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleSaveAccountSettings(account)
                            }
                            disabled={accountBusy}
                          >
                            {savingAccountId === account.id
                              ? "Saving..."
                              : "Salvar"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sessões IM</CardTitle>
          <CardDescription>
            Cada conversa direta ou em grupo de um serviço externo tem uma
            conversa correspondente. Configure o roteamento e o envio para cada
            sessão.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="text-sm text-muted-foreground">
              Sessões de carregamento...
            </div>
          ) : sessions.length === 0 ? (
            <div className="rounded-2xl border border-dashed px-4 py-4 text-sm text-muted-foreground">
              Enviar uma mensagem para o bot a partir de Feishu, WeChat ou WeCom
              para criar uma automaticamente.
            </div>
          ) : (
            sessions.map((session) => {
              const draft = sessionDrafts[session.id] || {
                outboundEnabled: session.outboundEnabled,
                inboundActorMode: session.inboundActorMode,
                inboundActorId: session.inboundActorId || "",
              }
              return (
                <div
                  key={session.id}
                  className="grid gap-4 rounded-2xl border bg-muted/20 px-4 py-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(21rem,0.9fr)]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="truncate text-sm font-medium text-foreground">
                        {session.endpoint.displayName ||
                          session.endpoint.externalId}
                      </div>
                      <Badge variant="secondary">
                        {prettyTransportKind(session.transportKind)}
                      </Badge>
                      <Badge variant="outline">
                        {prettyEndpointType(session.endpoint.endpointType)}
                      </Badge>
                      <Badge variant="outline">
                        {draft.outboundEnabled ? "saída em" : "saída"}
                      </Badge>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Conta: {session.account.displayName}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Ponto final: {session.endpoint.externalId}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Última entrada: {formatDateTime(session.lastInboundAt)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Última saída: {formatDateTime(session.lastOutboundAt)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Atores de entrada:{" "}
                      {sessionInboundActorLabel(session, actorById)}
                    </div>
                    <div className="mt-3 text-sm">
                      <div className="font-medium text-foreground">
                        {session.conversationTitle || "Conversa pendente"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {session.conversationId
                          ? "Conversa ligada automaticamente"
                          : "Esperando para a criação de conversa"}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 rounded-2xl border bg-background/80 p-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-foreground">
                            Atividade de saída
                          </div>
                          <div className="text-xs text-muted-foreground">
                            A entrega externa só ocorre quando uma mensagem visa
                            explicitamente um participante que é acessível nesta
                            sessão de IM.
                          </div>
                        </div>
                        <Switch
                          checked={draft.outboundEnabled}
                          onCheckedChange={(checked) =>
                            setSessionDrafts((current) => ({
                              ...current,
                              [session.id]: {
                                ...draft,
                                outboundEnabled: checked,
                              },
                            }))
                          }
                          disabled={!session.conversationId}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <TransportSessionInboundActorFields
                        sessionId={session.id}
                        draft={draft}
                        actors={actorOptions}
                        disabled={!session.conversationId}
                        onChange={(next) =>
                          setSessionDrafts((current) => ({
                            ...current,
                            [session.id]: next,
                          }))
                        }
                      />
                      <div className="text-xs text-muted-foreground">
                        Escolha se esta sessão segue a ligação, usa um ator
                        específico ou não tem nenhum ator padrão.
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {session.conversationId ? (
                        <Button asChild variant="outline" size="sm">
                          <Link
                            href={`/dashboard/chat?conversation=${session.conversationId}`}
                          >
                            <MessageSquare className="size-4" />
                            Conversa aberta
                            <ArrowUpRight className="size-3.5" />
                          </Link>
                        </Button>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Link2 className="size-3.5" />
                          Criação automática em entrada
                        </div>
                      )}
                      <Button
                        size="sm"
                        onClick={() => void handleSaveSessionSettings(session)}
                        disabled={
                          !session.conversationId ||
                          savingSessionId === session.id
                        }
                      >
                        {savingSessionId === session.id
                          ? "Saving..."
                          : "Sessão de salvação"}
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="size-4" />
            Endereços de transporte
          </CardTitle>
          <CardDescription>
            No transporte, a vinculação de endereços vale para todo o espaço de
            trabalho. O mesmo endereço externo, atendido pelo mesmo bot,
            corresponde ao mesmo usuário em todas as sessões. As mensagens desse
            endereço aparecem em nome do usuário vinculado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="text-sm text-muted-foreground">
              Carregando endereços de transporte...
            </div>
          ) : externalUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed px-4 py-4 text-sm text-muted-foreground">
              Ainda não há endereços de transporte descobertos.
            </div>
          ) : (
            externalUsers.map((externalUser) => (
              <div
                key={externalUser.id}
                className="grid gap-4 rounded-2xl border bg-muted/20 px-4 py-4 xl:grid-cols-[minmax(0,1fr)_18rem]"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="truncate text-sm font-medium text-foreground">
                      {externalUser.displayName || externalUser.externalId}
                    </div>
                    <Badge variant="secondary">
                      {prettyTransportKind(externalUser.transportKind)}
                    </Badge>
                    <Badge variant="outline">
                      {externalUser.accountDisplayName}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Identificação externa: {externalUser.externalId}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Última vez visto: {formatDateTime(externalUser.lastSeenAt)}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {externalUser.sessions.length > 0 ? (
                      externalUser.sessions.map((sessionRef, index) =>
                        sessionRef.conversationId ? (
                          <Button
                            key={`${externalUser.id}-${sessionRef.endpointId || index}`}
                            asChild
                            variant="outline"
                            size="sm"
                          >
                            <Link
                              href={`/dashboard/chat?conversation=${sessionRef.conversationId}`}
                            >
                              {sessionRef.endpointDisplayName ||
                                sessionRef.conversationTitle ||
                                sessionRef.endpointExternalId ||
                                "Sessão aberta"}
                              <ArrowUpRight className="size-3.5" />
                            </Link>
                          </Button>
                        ) : (
                          <Badge
                            key={`${externalUser.id}-${sessionRef.endpointId || index}`}
                            variant="outline"
                          >
                            {sessionRef.endpointDisplayName ||
                              sessionRef.endpointExternalId ||
                              "Sessão"}
                          </Badge>
                        )
                      )
                    ) : (
                      <div className="text-xs text-muted-foreground">
                        Sem sessões ligadas ainda
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl border bg-background/80 p-4">
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      Utilizador de espaço de trabalho ligado
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Este vínculo é válido para o endereço do bot em todo o
                      espaço de trabalho. Ele identifica quem envia e quem
                      recebe mensagens nas conversas vinculadas.
                    </div>
                  </div>
                  <Select
                    value={
                      externalUserDrafts[externalUser.id] || UNASSIGNED_VALUE
                    }
                    onValueChange={(value) => {
                      setExternalUserDrafts((current) => ({
                        ...current,
                        [externalUser.id]: value,
                      }))
                      void handleLinkExternalUser(externalUser.id, value)
                    }}
                    disabled={linkingAddressId === externalUser.id}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Não vinculados" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={UNASSIGNED_VALUE}>
                        Não vinculados
                      </SelectItem>
                      {sortedWorkspaceMembers.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                          {workspaceMemberLabel(member)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="text-xs text-muted-foreground">
                    {externalUser.linkedWorkspaceMemberName
                      ? `Atualmente ligado a ${externalUser.linkedWorkspaceMemberName}`
                      : "Nenhum membro do espaço de trabalho ligado"}
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 text-xs text-muted-foreground md:grid-cols-2">
        <div className="rounded-2xl border bg-muted/20 px-4 py-3">
          O modo Feishu webhook requer um token de verificação e uma chave de
          encriptação.
        </div>
        <div className="rounded-2xl border bg-muted/20 px-4 py-3">
          O login QR do WeChat armazena o token após a confirmação e começa a
          votação através do tempo de execução do transporte automaticamente.
        </div>
      </div>
    </div>
  )
}
