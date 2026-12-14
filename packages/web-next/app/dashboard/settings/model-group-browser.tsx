"use client"

import { useDeferredValue, useEffect, useMemo, useState } from "react"
import {
  MODEL_API_STYLE,
  MODEL_GROUP_OWNER_TYPE,
  MODEL_SERVER_TOOL,
  getDefaultModelBaseUrl,
  getDefaultModelName,
  getProviderKindForVendor,
  listModelVendorDefinitions,
  vendorSupportsServerTools,
  type ModelApiStyle,
  type ModelGroupDetailView,
  type ModelGroupItemView,
  type ModelGroupView,
  type ModelServerTool,
} from "@synapse/shared"
import { Cpu, Plus, RefreshCw, Save, Search, Star, Trash2 } from "lucide-react"
import { ModelVendorIcon } from "@/components/model-vendor-icons"
import { toast } from "sonner"

import { useWorkspace } from "../workspace-provider"
import { api } from "@/lib/api"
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
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import ModelGroupDialog from "./model-group-dialog"
import {
  getEffectiveMaxTokensLimit,
  getKnownModelOptions,
  getModelConfigValidationMessage,
  getSaveErrorMessage,
} from "./model-config-utils"
import {
  getModelGroupScopeMeta,
  getModelGroupStrategyLabel,
  resolveModelGroupScope,
  type ModelGroupScope,
} from "./model-group-shared"

import { createLogger } from "@/lib/client-logger"

const clientLog = createLogger("web.dashboard.settings.model-group-browser")

// API contract types are single-sourced from @synapse/shared (zod-derived in
// packages/shared/src/schemas/model-groups.ts); these aliases keep call sites terse.
type ModelGroupSummary = ModelGroupView
type ModelItem = ModelGroupItemView
type GroupDetail = ModelGroupDetailView

type ModelItemFormState = {
  displayName: string
  vendor: string
  apiKey: string
  baseUrl: string
  modelName: string
  maxOutputTokens: string
  priority: string
  weight: string
  apiStyle: ModelApiStyle
  serverTools: ModelServerTool[]
  multimodalTypes: string[]
  crossTurnToolHistory: boolean
  providerOptionsText: string
  isEnabled: boolean
}

const SERVER_TOOLS = [
  {
    key: MODEL_SERVER_TOOL.WEB_SEARCH,
    label: "Pesquisa na web",
    description:
      "Permitir que o modelo busque na web por informações em tempo real",
  },
  {
    key: MODEL_SERVER_TOOL.WEB_FETCH,
    label: "Leitura de páginas web",
    description:
      "Permitir que o modelo obtenha e leia o conteúdo completo da página web",
  },
]

const MULTIMODAL_TYPES = [
  { key: "image", label: "Imagens" },
  { key: "audio", label: "Áudio" },
  { key: "video", label: "Vídeo" },
  { key: "document", label: "Documentos" },
]

const VENDOR_OPTIONS = listModelVendorDefinitions()
const DEFAULT_VENDOR = VENDOR_OPTIONS[0]?.vendor || "anthropic"
const API_STYLE_OPTIONS = [
  { value: MODEL_API_STYLE.CHAT, label: "Chat Completions" },
  { value: MODEL_API_STYLE.RESPONSES, label: "API Responses" },
] as const

function createFormState(item?: ModelItem | null): ModelItemFormState {
  const features = (item?.features || {}) as Record<string, any>
  const multimodal = features.multimodal || {}
  const vendor = item?.vendor || DEFAULT_VENDOR

  return {
    displayName: item?.displayName || "",
    vendor,
    apiKey: "",
    baseUrl: item?.baseUrl || getDefaultModelBaseUrl(vendor),
    modelName: item?.modelName || getDefaultModelName(vendor),
    maxOutputTokens: String(item?.maxOutputTokens || 4096),
    priority: String(item?.priority ?? 0),
    weight: String(item?.weight ?? 100),
    apiStyle:
      features.apiStyle === MODEL_API_STYLE.RESPONSES
        ? MODEL_API_STYLE.RESPONSES
        : MODEL_API_STYLE.CHAT,
    serverTools: Array.isArray(features.serverTools)
      ? features.serverTools.filter(
          (tool: unknown): tool is ModelServerTool =>
            tool === MODEL_SERVER_TOOL.WEB_SEARCH ||
            tool === MODEL_SERVER_TOOL.WEB_FETCH
        )
      : [],
    multimodalTypes:
      multimodal.supported && Array.isArray(multimodal.types)
        ? multimodal.types
        : [],
    crossTurnToolHistory: Boolean(features.crossTurnToolHistory),
    providerOptionsText:
      item?.providerOptions && Object.keys(item.providerOptions).length > 0
        ? JSON.stringify(item.providerOptions, null, 2)
        : "",
    isEnabled: item ? Boolean(item.isEnabled) : true,
  }
}

async function fetchGroupDetail(
  scope: ModelGroupScope,
  groupId: string,
  workspaceId: string | null
) {
  if (scope === MODEL_GROUP_OWNER_TYPE.PLATFORM) {
    return api.getPlatformModelGroup(groupId)
  }
  if (scope === MODEL_GROUP_OWNER_TYPE.WORKSPACE_MEMBER) {
    if (!workspaceId) {
      throw new Error("Workspace is required")
    }
    return api.getWorkspaceMemberModelGroup(workspaceId!, groupId)
  }
  if (!workspaceId) {
    throw new Error("Workspace is required")
  }
  return api.getModelGroup(workspaceId, groupId)
}

function GroupListItem({
  group,
  selected,
  onSelect,
}: {
  group: ModelGroupSummary
  selected: boolean
  onSelect: () => void
}) {
  const resolvedScope = resolveModelGroupScope(group)
  const scopeMeta = getModelGroupScopeMeta(resolvedScope)
  const ScopeIcon = scopeMeta.icon

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-2xl border px-3 py-3 text-left transition-colors ${
        selected
          ? "border-primary bg-accent"
          : "border-transparent hover:bg-accent/60"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Cpu className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="truncate text-sm font-medium text-foreground">
              {group.name}
            </div>
            {group.isDefault ? (
              <Badge variant="outline">
                <Star className="mr-1 size-3" />
                Default
              </Badge>
            ) : null}
            <Badge className={scopeMeta.badgeClassName}>
              <ScopeIcon className="mr-1 size-3" />
              {scopeMeta.label}
            </Badge>
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            {getModelGroupStrategyLabel(group.routingStrategy)}
          </div>
          {group.description ? (
            <div className="mt-1 truncate text-sm text-muted-foreground">
              {group.description}
            </div>
          ) : null}
        </div>
      </div>
    </button>
  )
}

function ConfigListItem({
  item,
  selected,
  onSelect,
}: {
  item: ModelItem
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-2xl border px-3 py-3 text-left transition-colors ${
        selected
          ? "border-primary bg-accent"
          : "border-transparent hover:bg-accent/60"
      } ${item.isEnabled ? "" : "opacity-60"}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl ${
            item.isEnabled
              ? "bg-emerald-500/10 text-emerald-500"
              : "bg-muted text-muted-foreground"
          }`}
        >
          <ModelVendorIcon vendor={item.vendor} className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="truncate text-sm font-medium text-foreground">
              {item.displayName}
            </div>
            <Badge variant="secondary">v{item.version || 1}</Badge>
            {item.vendor ? (
              <Badge variant="outline">{item.vendor}</Badge>
            ) : null}
            {item.providerKind ? (
              <Badge variant="outline">{item.providerKind}</Badge>
            ) : null}
            {!item.isEnabled ? (
              <Badge variant="outline">Desativado</Badge>
            ) : null}
          </div>
          <div className="mt-1 truncate text-sm text-muted-foreground">
            {item.modelName || "Nenhum modelo configurado"}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>Prioridade {item.priority}</span>
            <span>Peso {item.weight}</span>
            {item.maxOutputTokens ? (
              <span>{item.maxOutputTokens} Tokens</span>
            ) : null}
          </div>
        </div>
      </div>
    </button>
  )
}

export default function ModelGroupBrowser({
  scope,
}: {
  scope: ModelGroupScope
}) {
  const { workspaceId } = useWorkspace()
  const [groups, setGroups] = useState<ModelGroupSummary[]>([])
  const [groupsLoading, setGroupsLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [selectedGroup, setSelectedGroup] = useState<GroupDetail | null>(null)
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  const [groupDialogOpen, setGroupDialogOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<ModelGroupSummary | null>(
    null
  )
  const [itemDraft, setItemDraft] =
    useState<ModelItemFormState>(createFormState())
  const [savingItem, setSavingItem] = useState(false)
  const [groupSearch, setGroupSearch] = useState("")
  const deferredGroupSearch = useDeferredValue(groupSearch)
  const providerKind = getProviderKindForVendor(itemDraft.vendor)
  const knownModels = getKnownModelOptions(itemDraft.vendor)
  const maxTokensLimit = getEffectiveMaxTokensLimit(
    itemDraft.vendor,
    itemDraft.modelName
  )
  const itemConfigError = getModelConfigValidationMessage({
    vendor: itemDraft.vendor,
    modelName: itemDraft.modelName,
    maxOutputTokens: itemDraft.maxOutputTokens,
  })
  const providerOptionsError = (() => {
    if (!itemDraft.providerOptionsText.trim()) return ""
    try {
      const parsed = JSON.parse(itemDraft.providerOptionsText)
      if (
        parsed === null ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      )
        return "As opções de fornecedor devem ser um objeto JSON."
      return ""
    } catch {
      return "As opções de fornecedor devem ser JSON válidas."
    }
  })()
  const modelDatalistId = `browser-model-options-${itemDraft.vendor}`.replace(
    /[^a-zA-Z0-9_-]/g,
    "-"
  )

  const currentItem = useMemo(
    () =>
      selectedGroup?.items.find((item) => item.id === selectedItemId) || null,
    [selectedGroup, selectedItemId]
  )

  async function loadGroups() {
    if (scope === MODEL_GROUP_OWNER_TYPE.WORKSPACE && !workspaceId) {
      return
    }

    setGroupsLoading(true)
    try {
      let nextGroups: ModelGroupSummary[] = []

      if (scope === MODEL_GROUP_OWNER_TYPE.PLATFORM) {
        nextGroups = await api.getPlatformModelGroups()
      } else if (scope === MODEL_GROUP_OWNER_TYPE.WORKSPACE_MEMBER) {
        nextGroups = await api.getWorkspaceMemberModelGroups(workspaceId!)
      } else {
        const groups = await api.getModelGroups(workspaceId!)
        nextGroups = groups.filter(
          (group: ModelGroupSummary) =>
            resolveModelGroupScope(group) === MODEL_GROUP_OWNER_TYPE.WORKSPACE
        )
      }

      setGroups(nextGroups)
      setSelectedGroupId((current) =>
        current && nextGroups.some((group) => group.id === current)
          ? current
          : nextGroups[0]?.id || null
      )
    } catch (error) {
      clientLog.error("Failed to load model groups:", error)
      setGroups([])
      setSelectedGroupId(null)
    } finally {
      setGroupsLoading(false)
    }
  }

  async function loadSelectedGroup(
    groupId: string,
    preferredItemId?: string | null
  ) {
    setDetailLoading(true)
    try {
      const nextGroup = (await fetchGroupDetail(
        scope,
        groupId,
        workspaceId
      )) as GroupDetail
      setSelectedGroup(nextGroup)
      setSelectedItemId((current) => {
        const nextSelectedId =
          preferredItemId &&
          nextGroup.items.some((item) => item.id === preferredItemId)
            ? preferredItemId
            : current && nextGroup.items.some((item) => item.id === current)
              ? current
              : nextGroup.items[0]?.id || null
        return nextSelectedId
      })
    } catch (error) {
      clientLog.error("Failed to load model group detail:", error)
      setSelectedGroup(null)
      setSelectedItemId(null)
    } finally {
      setDetailLoading(false)
    }
  }

  useEffect(() => {
    void loadGroups()
  }, [scope, workspaceId])

  useEffect(() => {
    if (!selectedGroupId) {
      setSelectedGroup(null)
      setSelectedItemId(null)
      return
    }
    void loadSelectedGroup(selectedGroupId)
  }, [selectedGroupId])

  useEffect(() => {
    setItemDraft(createFormState(currentItem))
  }, [currentItem])

  const filteredGroups = useMemo(() => {
    const needle = deferredGroupSearch.trim().toLowerCase()
    if (!needle) return groups
    return groups.filter((group) => {
      const haystack =
        `${group.name} ${group.description} ${group.routingStrategy}`.toLowerCase()
      return haystack.includes(needle)
    })
  }, [deferredGroupSearch, groups])

  const emptyLabel =
    scope === MODEL_GROUP_OWNER_TYPE.PLATFORM
      ? "Nenhum grupo de modelo da plataforma configurado"
      : scope === MODEL_GROUP_OWNER_TYPE.WORKSPACE_MEMBER
        ? "Nenhum grupo de modelo de membro configurado"
        : "Nenhum grupo de modelo do espaço de trabalho configurado"

  const editorTitle = currentItem
    ? currentItem.displayName
    : selectedGroup
      ? "Nova Configuração de Modelo"
      : "Selecionar um grupo modelo"

  function handleNewItem() {
    setSelectedItemId(null)
    setItemDraft(createFormState())
  }

  async function handleDeleteItem() {
    if (!selectedGroup || !currentItem) return

    try {
      if (scope === MODEL_GROUP_OWNER_TYPE.PLATFORM) {
        await api.deletePlatformModelItem(selectedGroup.id, currentItem.id)
      } else if (scope === MODEL_GROUP_OWNER_TYPE.WORKSPACE_MEMBER) {
        await api.deleteWorkspaceMemberModelItem(
          workspaceId!,
          selectedGroup.id,
          currentItem.id
        )
      } else if (workspaceId) {
        await api.deleteModelItem(workspaceId, selectedGroup.id, currentItem.id)
      }

      await loadSelectedGroup(selectedGroup.id)
    } catch (error) {
      clientLog.error("Failed to delete model config:", error)
    }
  }

  async function handleSaveItem() {
    if (!selectedGroup) return
    if (!itemDraft.displayName.trim()) return
    if (
      !currentItem &&
      (!itemDraft.apiKey.trim() ||
        !itemDraft.baseUrl.trim() ||
        !itemDraft.modelName.trim())
    )
      return
    if (itemConfigError) {
      toast.error(itemConfigError)
      return
    }
    if (providerOptionsError) {
      toast.error(providerOptionsError)
      return
    }

    setSavingItem(true)
    try {
      const features: Record<string, unknown> = {}
      if (providerKind === "openai") {
        features.apiStyle = itemDraft.apiStyle
      }
      if (
        vendorSupportsServerTools(itemDraft.vendor) &&
        itemDraft.serverTools.length > 0
      ) {
        features.serverTools = itemDraft.serverTools
      }
      if (itemDraft.multimodalTypes.length > 0) {
        features.multimodal = {
          supported: true,
          types: itemDraft.multimodalTypes,
        }
      }
      if (itemDraft.crossTurnToolHistory) {
        features.crossTurnToolHistory = true
      }

      const providerOptions = itemDraft.providerOptionsText.trim()
        ? (JSON.parse(itemDraft.providerOptionsText) as Record<string, unknown>)
        : undefined

      if (currentItem) {
        const payload: Record<string, unknown> = {
          displayName: itemDraft.displayName.trim(),
          priority: parseInt(itemDraft.priority, 10),
          weight: parseInt(itemDraft.weight, 10),
          features,
          isEnabled: itemDraft.isEnabled,
          maxOutputTokens: parseInt(itemDraft.maxOutputTokens, 10),
          vendor: itemDraft.vendor,
          providerKind,
        }
        if (providerOptions) payload.providerOptions = providerOptions
        if (itemDraft.modelName.trim())
          payload.modelName = itemDraft.modelName.trim()
        if (itemDraft.baseUrl.trim()) payload.baseUrl = itemDraft.baseUrl.trim()
        if (itemDraft.apiKey.trim()) payload.apiKey = itemDraft.apiKey.trim()

        if (scope === MODEL_GROUP_OWNER_TYPE.PLATFORM) {
          await api.updatePlatformModelItem(
            selectedGroup.id,
            currentItem.id,
            payload
          )
        } else if (scope === MODEL_GROUP_OWNER_TYPE.WORKSPACE_MEMBER) {
          await api.updateWorkspaceMemberModelItem(
            workspaceId!,
            selectedGroup.id,
            currentItem.id,
            payload
          )
        } else if (workspaceId) {
          await api.updateModelItem(
            workspaceId,
            selectedGroup.id,
            currentItem.id,
            payload
          )
        }

        await loadSelectedGroup(selectedGroup.id, currentItem.id)
      } else {
        const payload = {
          displayName: itemDraft.displayName.trim(),
          priority: parseInt(itemDraft.priority, 10),
          weight: parseInt(itemDraft.weight, 10),
          vendor: itemDraft.vendor,
          providerKind,
          apiKey: itemDraft.apiKey.trim(),
          baseUrl: itemDraft.baseUrl.trim(),
          modelName: itemDraft.modelName.trim(),
          maxOutputTokens: parseInt(itemDraft.maxOutputTokens, 10),
          features,
          ...(providerOptions ? { providerOptions } : {}),
        }

        let response
        if (scope === MODEL_GROUP_OWNER_TYPE.PLATFORM) {
          response = await api.addPlatformModelItem(selectedGroup.id, payload)
        } else if (scope === MODEL_GROUP_OWNER_TYPE.WORKSPACE_MEMBER) {
          response = await api.addWorkspaceMemberModelItem(
            workspaceId!,
            selectedGroup.id,
            payload
          )
        } else {
          response = await api.addModelItem(
            workspaceId!,
            selectedGroup.id,
            payload
          )
        }

        await loadSelectedGroup(selectedGroup.id, response?.id || null)
      }
    } catch (error) {
      clientLog.error("Failed to save model config:", error)
      toast.error(getSaveErrorMessage(error, "Failed to save model config."))
    } finally {
      setSavingItem(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <div className="flex min-h-0 w-[320px] shrink-0 flex-col border-r border-border bg-muted/20">
        <div className="border-b border-border px-4 py-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-foreground">
                Grupos de Modelo
              </div>
              <div className="text-sm text-muted-foreground">
                Escolha um grupo para inspecionar os config.
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => {
                setEditingGroup(null)
                setGroupDialogOpen(true)
              }}
            >
              <Plus data-icon="inline-start" />
              Novos
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={groupSearch}
              onChange={(event) => setGroupSearch(event.target.value)}
              placeholder="Grupos de busca..."
              className="pl-9"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {groupsLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
            </div>
          ) : filteredGroups.length > 0 ? (
            <div className="flex flex-col gap-2">
              {filteredGroups.map((group) => (
                <GroupListItem
                  key={group.id}
                  group={group}
                  selected={group.id === selectedGroupId}
                  onSelect={() => setSelectedGroupId(group.id)}
                />
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <Cpu className="size-10 text-muted-foreground/60" />
                <div>
                  <div className="font-medium text-foreground">
                    {emptyLabel}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Criar um grupo de modelos para começar a gerenciar o
                    roteamento.
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <div className="flex min-h-0 w-[360px] shrink-0 flex-col border-r border-border bg-background">
        <div className="border-b border-border px-4 py-4">
          {selectedGroup ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">
                    {selectedGroup.name}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      {getModelGroupStrategyLabel(
                        selectedGroup.routingStrategy
                      )}
                    </Badge>
                    {selectedGroup.isDefault ? (
                      <Badge variant="outline">Default</Badge>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void loadSelectedGroup(selectedGroup.id, selectedItemId)
                    }
                  >
                    <RefreshCw data-icon="inline-start" />
                    Atualizar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingGroup(selectedGroup)
                      setGroupDialogOpen(true)
                    }}
                  >
                    Edição
                  </Button>
                </div>
              </div>
              {selectedGroup.description ? (
                <div className="text-sm text-muted-foreground">
                  {selectedGroup.description}
                </div>
              ) : null}
              <Button size="sm" onClick={handleNewItem}>
                <Plus data-icon="inline-start" />
                Nova configuração
              </Button>
            </div>
          ) : (
            <div>
              <div className="text-sm font-medium text-foreground">
                Configuras
              </div>
              <div className="text-sm text-muted-foreground">
                Selecione um grupo modelo primeiro.
              </div>
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {detailLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
            </div>
          ) : !selectedGroup ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <Cpu className="size-10 text-muted-foreground/60" />
                <div>
                  <div className="font-medium text-foreground">
                    Nenhum grupo selecionado
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Escolha um grupo modelo para navegar nas suas configuras.
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : selectedGroup.items.length > 0 ? (
            <div className="flex flex-col gap-2">
              {selectedGroup.items.map((item) => (
                <ConfigListItem
                  key={item.id}
                  item={item}
                  selected={item.id === selectedItemId}
                  onSelect={() => setSelectedItemId(item.id)}
                />
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <Cpu className="size-10 text-muted-foreground/60" />
                <div>
                  <div className="font-medium text-foreground">
                    Ainda não há config.
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Crie a primeira configuração do modelo para este grupo.
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-h-full flex-col">
          <div className="border-b border-border px-6 py-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-foreground">
                  {editorTitle}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {selectedGroup
                    ? currentItem
                      ? "Edicionar a configuração selecionada. Salvar cria uma nova revisão de configuração."
                      : "Configurar um novo modelo para o grupo selecionado."
                    : "Selecione um grupo e uma configuração da esquerda para começar a editar."}
                </p>
              </div>
              {selectedGroup ? (
                <div className="flex items-center gap-2">
                  {currentItem ? (
                    <Button
                      variant="outline"
                      onClick={() => void handleDeleteItem()}
                    >
                      <Trash2 data-icon="inline-start" />
                      Excluir
                    </Button>
                  ) : null}
                  <Button
                    onClick={() => void handleSaveItem()}
                    disabled={
                      savingItem ||
                      !selectedGroup ||
                      !!itemConfigError ||
                      !!providerOptionsError
                    }
                  >
                    <Save data-icon="inline-start" />
                    {savingItem ? "Saving..." : "Salvar"}
                  </Button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex-1 p-6">
            {selectedGroup ? (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
                <Card>
                  <CardHeader>
                    <CardTitle>Configuração</CardTitle>
                    <CardDescription>
                      Fornecedor, ponto final, nome do modelo, limites e
                      interruptores de tempo de execução.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    <div className="space-y-2">
                      <Label>Nome de exibição</Label>
                      <Input
                        value={itemDraft.displayName}
                        onChange={(event) =>
                          setItemDraft((current) => ({
                            ...current,
                            displayName: event.target.value,
                          }))
                        }
                        placeholder="Por exemplo, Claude Sonnet"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Vendedor</Label>
                        <select
                          value={itemDraft.vendor}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              vendor: event.target.value,
                              baseUrl: getDefaultModelBaseUrl(
                                event.target.value
                              ),
                              modelName: getDefaultModelName(
                                event.target.value
                              ),
                              serverTools: vendorSupportsServerTools(
                                event.target.value
                              )
                                ? current.serverTools
                                : [],
                            }))
                          }
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none"
                        >
                          {VENDOR_OPTIONS.map((option) => (
                            <option key={option.vendor} value={option.vendor}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label>Fornecedor de bondade</Label>
                        <Input value={providerKind} readOnly disabled />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Nome do modelo</Label>
                        <Input
                          value={itemDraft.modelName}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              modelName: event.target.value,
                            }))
                          }
                          list={
                            knownModels.length > 0 ? modelDatalistId : undefined
                          }
                          placeholder="claude-sonnet-4-20250514"
                        />
                        {knownModels.length > 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Modelos sugeridos:{" "}
                            {knownModels
                              .slice(0, 6)
                              .map((model) => model.modelName)
                              .join(", ")}
                            {knownModels.length > 6 ? "..." : ""}
                          </p>
                        ) : null}
                        {itemConfigError ? (
                          <p className="text-xs text-red-500">
                            {itemConfigError}
                          </p>
                        ) : null}
                        {knownModels.length > 0 ? (
                          <datalist id={modelDatalistId}>
                            {knownModels.map((model) => (
                              <option
                                key={model.modelName}
                                value={model.modelName}
                              >
                                {model.label}
                              </option>
                            ))}
                          </datalist>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Chave de API</Label>
                      <Input
                        type="password"
                        value={itemDraft.apiKey}
                        onChange={(event) =>
                          setItemDraft((current) => ({
                            ...current,
                            apiKey: event.target.value,
                          }))
                        }
                        placeholder={
                          currentItem
                            ? "(deixe em branco para manter-se atual)"
                            : "sk-..."
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>URL de base</Label>
                      <Input
                        value={itemDraft.baseUrl}
                        onChange={(event) =>
                          setItemDraft((current) => ({
                            ...current,
                            baseUrl: event.target.value,
                          }))
                        }
                        placeholder={
                          getDefaultModelBaseUrl(itemDraft.vendor) ||
                          "https://api.example.com"
                        }
                      />
                    </div>

                    <div className="grid grid-cols-4 gap-4">
                      <div className="space-y-2">
                        <Label>Tokens de saída máxima</Label>
                        <Input
                          type="number"
                          value={itemDraft.maxOutputTokens}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              maxOutputTokens: event.target.value,
                            }))
                          }
                          max={maxTokensLimit}
                        />
                        {maxTokensLimit ? (
                          <p className="text-xs text-muted-foreground">
                            Este modelo suporta até {maxTokensLimit} Tokens de
                            saída.
                          </p>
                        ) : null}
                      </div>
                      <div className="space-y-2">
                        <Label>Prioridade</Label>
                        <Input
                          type="number"
                          value={itemDraft.priority}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              priority: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Peso</Label>
                        <Input
                          type="number"
                          value={itemDraft.weight}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              weight: event.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Status</Label>
                        <select
                          value={itemDraft.isEnabled ? "enabled" : "disabled"}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              isEnabled: event.target.value === "enabled",
                            }))
                          }
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none"
                        >
                          <option value="enabled">Ativado</option>
                          <option value="disabled">Desativado</option>
                        </select>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="flex flex-col gap-6">
                  {providerKind === "openai" ? (
                    <Card>
                      <CardHeader>
                        <CardTitle>Estilo de API</CardTitle>
                        <CardDescription>
                          Formatos de fio utilizados para este ponto final em
                          estilo OpenAI.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <select
                          value={itemDraft.apiStyle}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              apiStyle:
                                event.target.value === MODEL_API_STYLE.RESPONSES
                                  ? MODEL_API_STYLE.RESPONSES
                                  : MODEL_API_STYLE.CHAT,
                            }))
                          }
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none"
                        >
                          {API_STYLE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </CardContent>
                    </Card>
                  ) : null}

                  {vendorSupportsServerTools(itemDraft.vendor) ? (
                    <Card>
                      <CardHeader>
                        <CardTitle>Ferramentas de servidor</CardTitle>
                        <CardDescription>
                          Ferramentas do lado do vendedor expostas a esta
                          configuração.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-3">
                        {SERVER_TOOLS.map((tool) => {
                          const checked = itemDraft.serverTools.includes(
                            tool.key
                          )
                          return (
                            <label
                              key={tool.key}
                              className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setItemDraft((current) => ({
                                    ...current,
                                    serverTools: checked
                                      ? current.serverTools.filter(
                                          (value) => value !== tool.key
                                        )
                                      : [...current.serverTools, tool.key],
                                  }))
                                }
                                className="mt-1 accent-primary"
                              />
                              <div>
                                <div className="font-medium text-foreground">
                                  {tool.label}
                                </div>
                                <div className="text-sm text-muted-foreground">
                                  {tool.description}
                                </div>
                              </div>
                            </label>
                          )
                        })}
                      </CardContent>
                    </Card>
                  ) : null}

                  <Card>
                    <CardHeader>
                      <CardTitle>Multimodal</CardTitle>
                      <CardDescription>
                        Indicar quais são as modalidades de entrada suportadas
                        nesta configuração.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      {MULTIMODAL_TYPES.map((type) => {
                        const checked = itemDraft.multimodalTypes.includes(
                          type.key
                        )
                        return (
                          <label
                            key={type.key}
                            className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border p-3"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setItemDraft((current) => ({
                                  ...current,
                                  multimodalTypes: checked
                                    ? current.multimodalTypes.filter(
                                        (value) => value !== type.key
                                      )
                                    : [...current.multimodalTypes, type.key],
                                }))
                              }
                              className="accent-primary"
                            />
                            <span className="font-medium text-foreground">
                              {type.label}
                            </span>
                          </label>
                        )
                      })}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Comportamento</CardTitle>
                      <CardDescription>
                        Função de tempo de execução e opções opacas de
                        fornecedor.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3">
                        <input
                          type="checkbox"
                          checked={itemDraft.crossTurnToolHistory}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              crossTurnToolHistory: event.target.checked,
                            }))
                          }
                          className="mt-1 accent-primary"
                        />
                        <div>
                          <div className="font-medium text-foreground">
                            História das ferramentas de rotação cruzada
                          </div>
                          <div className="text-sm text-muted-foreground">
                            Reproduzir as chamadas/resultados anteriores das
                            ferramentas em curvas.
                          </div>
                        </div>
                      </label>
                      <div className="space-y-2">
                        <Label>Opções avançadas de fornecedor (JSON)</Label>
                        <textarea
                          value={itemDraft.providerOptionsText}
                          onChange={(event) =>
                            setItemDraft((current) => ({
                              ...current,
                              providerOptionsText: event.target.value,
                            }))
                          }
                          rows={4}
                          spellCheck={false}
                          placeholder='"Alto"'
                          className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs outline-none"
                        />
                        {providerOptionsError ? (
                          <p className="text-xs text-red-500">
                            {providerOptionsError}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Opções opacas e específicas do fornecedor passadas
                            para o fornecedor.
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>

                  {selectedGroup ? (
                    <Card>
                      <CardHeader>
                        <CardTitle>Grupo selecionado</CardTitle>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-3 text-sm">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-muted-foreground">Grupo</span>
                          <span className="font-medium text-foreground">
                            {selectedGroup.name}
                          </span>
                        </div>
                        <Separator />
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-muted-foreground">
                            Estratégia
                          </span>
                          <span className="font-medium text-foreground">
                            {getModelGroupStrategyLabel(
                              selectedGroup.routingStrategy
                            )}
                          </span>
                        </div>
                        <Separator />
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-muted-foreground">
                            Configuras
                          </span>
                          <span className="font-medium text-foreground">
                            {selectedGroup.items.length}
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  ) : null}
                </div>
              </div>
            ) : (
              <Card className="max-w-xl">
                <CardHeader>
                  <CardTitle>Selecionar um grupo modelo</CardTitle>
                  <CardDescription>
                    Escolha um grupo à esquerda, então escolha uma configuração
                    na coluna do meio para editá-lo aqui.
                  </CardDescription>
                </CardHeader>
              </Card>
            )}
          </div>
        </div>
      </div>

      <ModelGroupDialog
        open={groupDialogOpen}
        onOpenChange={(open) => {
          setGroupDialogOpen(open)
          if (!open) setEditingGroup(null)
        }}
        scope={scope}
        group={editingGroup}
        onSaved={() => {
          setGroupDialogOpen(false)
          setEditingGroup(null)
          void loadGroups()
        }}
      />
    </div>
  )
}
