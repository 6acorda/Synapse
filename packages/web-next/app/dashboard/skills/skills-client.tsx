"use client"

import {
  CONVERSATION_TYPE_MASK_PRESETS,
  type SkillAccessTargetType,
  conversationTypeKeysToMask,
  conversationTypeMaskToKeys,
  createCanonicalContentBlockId,
  extractText,
  textBlocks,
  type CanonicalContentBlock,
  type ConversationTypeKey,
  type InstalledSkill,
  type SkillMarketplaceEntry,
  type SkillSourceType,
} from "@synapse/shared"
import type { CapabilityAccessTarget } from "@synapse/shared/types"
type AccessTargetInput = CapabilityAccessTarget
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  ArrowUpRight,
  FilePlus2,
  FileText,
  FolderClosed,
  Loader2,
  Plus,
  Save,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react"
import { toast } from "sonner"

import { useWorkspace } from "@/app/dashboard/workspace-provider"
import WorkspaceResourceAccessStep from "@/app/dashboard/plugins/workspace-resource-access-step"
import { CanonicalContentEditor } from "@/components/canonical-content-editor"
import { CanonicalContentRenderer } from "@/components/canonical-content-renderer"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api } from "@/lib/api"
import { resolveFileUrl } from "@/lib/utils"

type ActorOption = {
  id: string
  displayName: string
  title?: string
}

type ConversationOption = {
  id: string
  title: string
}

type MemberOption = {
  id: string
  name: string
}

type SkillFileDraft = {
  path: string
  contentBlocks: CanonicalContentBlock[]
}

type ScopeDraft = {
  useScope: SkillUseScope
  actorId: string | null
  conversationId: string | null
  userId: string | null
}

type SkillUseScope = SkillAccessTargetType | "actor_conversation"

type UploadedFile = {
  id: string
  url?: string
  fullUrl?: string
}

const skillGrantAdapter = {
  loadGrants: (workspaceId: string, resourceId: string) =>
    api.getWorkspaceResourceGrants(workspaceId, resourceId),
  replaceGrants: (
    workspaceId: string,
    resourceId: string,
    payload: {
      grants: Array<{
        target: AccessTargetInput
        permissions: string[]
        conversationTypeMaskOverride?: number | null
        reason?: string
      }>
    }
  ) => api.replaceWorkspaceResourceGrants(workspaceId, resourceId, payload),
  updatePolicy: (
    workspaceId: string,
    resourceId: string,
    payload: {
      conversationTypeMaskOverride?: number | null
    }
  ) => api.updateInstalledSkill(workspaceId, resourceId, payload),
}

const skillConversationTypeOptions: Array<{
  key: ConversationTypeKey
  label: string
  description: string
}> = [
  {
    key: "direct",
    label: "Direta",
    description: "Conversas 1:1 no aplicativo (não IM).",
  },
  {
    key: "group",
    label: "Grupo",
    description: "Conversas em grupo no aplicativo (não IM).",
  },
  {
    key: "im_direct",
    label: "Direito IM",
    description: "Conversas de 1 a 1 feitas a partir de um IM de terceiros.",
  },
  {
    key: "im_group",
    label: "Grupo de IM",
    description:
      "As conversas em grupo são transmitidas a partir de um intermediário de terceiros.",
  },
]

const skillConversationTypePresets = [
  { label: "Todos", value: CONVERSATION_TYPE_MASK_PRESETS.ALL },
  {
    label: "Apenas nativos",
    value: CONVERSATION_TYPE_MASK_PRESETS.NATIVE_ONLY,
  },
  {
    label: "Somente IM",
    value: CONVERSATION_TYPE_MASK_PRESETS.IM_ONLY,
  },
  { label: "Somente grupos", value: CONVERSATION_TYPE_MASK_PRESETS.GROUP_ONLY },
  {
    label: "Somente conversas diretas",
    value: CONVERSATION_TYPE_MASK_PRESETS.DIRECT_ONLY,
  },
] as const

type EditorDraft = {
  skillId?: string
  slug: string
  name: string
  descriptionBlocks: CanonicalContentBlock[]
  iconFileId?: string | null
  iconPreviewUrl?: string
  tagsText: string
  version: string
  changelog: string
  defaultConversationTypeMask: number
  attachmentFiles: SkillFileDraft[]
}

type SkillListRow = {
  id: string
  kind: "custom" | "official-installed" | "official-available"
  name: string
  sourceSlug?: string
  descriptionText: string
  tags: string[]
  installedSkillId?: string
  marketplaceSkillId?: string
  version?: string
  updatedAt: import("@synapse/shared").Timestamp
}

type FileTreeEntry =
  | { kind: "folder"; path: string; label: string; depth: number }
  | { kind: "file"; path: string; label: string; depth: number }

const scopeOptions: Array<{
  value: SkillUseScope
  label: string
  description: string
}> = [
  {
    value: "workspace",
    label: "Espaço de trabalho completo",
    description:
      "Todas as conversas e atores neste espaço de trabalho podem usar a habilidade.",
  },
  {
    value: "conversation",
    label: "Uma conversa.",
    description:
      "Apenas uma conversa pode ver e usar a habilidade, em todos os espaços de trabalho que a participam.",
  },
  {
    value: "actor",
    label: "Um ator",
    description: "Um ator pode usar essa habilidade em suas conversas.",
  },
  {
    value: "actor_conversation",
    label: "Ator em conversa",
    description: "Um ator pode usar esta habilidade dentro de uma conversa.",
  },
]

function createEmptySkillFile(
  path = "attachments/new-note.md",
  text = ""
): SkillFileDraft {
  return {
    path,
    contentBlocks: [
      {
        id: createCanonicalContentBlockId("text"),
        type: "text",
        text,
      },
    ],
  }
}

const REQUIRED_SKILL_PATH = "SKILL.md"

function ensureRequiredSkillPath(files: SkillFileDraft[]) {
  const hasRequired = files.some(
    (file) => normalizeFilePath(file.path) === REQUIRED_SKILL_PATH
  )
  if (hasRequired) {
    return files
  }
  return [createEmptySkillFile(REQUIRED_SKILL_PATH), ...files]
}

function isRequiredSkillPath(path: string) {
  return normalizeFilePath(path) === REQUIRED_SKILL_PATH
}

function createEmptyDescriptionBlocks(text = "") {
  return [
    {
      id: createCanonicalContentBlockId("text"),
      type: "text" as const,
      text,
    },
  ]
}

function normalizeFilePath(input: string) {
  return input.replace(/\\/g, "/").trim().replace(/^\/+/, "")
}

function parseTags(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

function skillDescriptionText(description?: CanonicalContentBlock | null) {
  if (!description) return ""
  if (description.type === "text") return description.text
  if (description.type === "mention") {
    return `@${description.mention.name || "Unknown"}`
  }
  return description.name || extractText([description])
}

function ensureSingleDescriptionBlock(blocks: CanonicalContentBlock[]) {
  if (blocks.length === 0) {
    return createEmptyDescriptionBlocks()[0]
  }
  if (blocks.length > 1) {
    throw new Error(
      "Skill description must contain exactly one canonical content block."
    )
  }
  return blocks[0]!
}

function formatDate(value?: string) {
  if (!value) return "Desconhecido"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Desconhecido"
  return date.toLocaleDateString("pt-BR", {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

function skillVersionText(skill?: InstalledSkill | null) {
  if (!skill) return ""
  if (!skill.sourceVersion) {
    return "Habilidade do espaço de trabalho"
  }
  if (
    skill.latestSourceVersion &&
    skill.latestSourceVersion !== skill.sourceVersion
  ) {
    return `Versão ${skill.sourceVersion} · mais recente: ${skill.latestSourceVersion}`
  }
  return `Versão ${skill.sourceVersion}`
}

function skillFileName(path?: string) {
  if (!path) return "Prévia"
  const segments = path.split("/").filter(Boolean)
  return segments[segments.length - 1] || path
}

function objectValue(value: unknown) {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {}
}

function normalizeActorOption(actor: unknown): ActorOption {
  const actorRecord = objectValue(actor)
  const definition = objectValue(actorRecord.definition ?? actorRecord)
  return {
    id: typeof actorRecord.id === "string" ? actorRecord.id : "",
    displayName:
      typeof actorRecord.displayName === "string"
        ? actorRecord.displayName
        : typeof definition.title === "string"
          ? definition.title
          : "Untitled actor",
    title: typeof definition.title === "string" ? definition.title : "",
  }
}

function normalizeConversationOption(group: unknown): ConversationOption {
  const groupRecord = objectValue(group)
  return {
    id: typeof groupRecord.id === "string" ? groupRecord.id : "",
    title:
      typeof groupRecord.title === "string"
        ? groupRecord.title
        : "Conversa sem título",
  }
}

function normalizeMemberOption(member: unknown): MemberOption {
  const memberRecord = objectValue(member)
  return {
    id: typeof memberRecord.userId === "string" ? memberRecord.userId : "",
    name:
      typeof memberRecord.userName === "string"
        ? memberRecord.userName
        : typeof memberRecord.userEmail === "string"
          ? memberRecord.userEmail
          : typeof memberRecord.userId === "string"
            ? memberRecord.userId
            : "Unknown user",
  }
}

function findSkillFile(files: SkillFileDraft[] | undefined, path: string) {
  return files?.find((file) => file.path === path) || null
}

function buildFileTreeEntries(files: SkillFileDraft[]): FileTreeEntry[] {
  const entries: FileTreeEntry[] = []
  const seenFolders = new Set<string>()

  for (const file of [...files].sort((left, right) =>
    left.path.localeCompare(right.path)
  )) {
    const segments = file.path.split("/").filter(Boolean)
    const fileName = segments[segments.length - 1] || file.path

    for (let index = 0; index < segments.length - 1; index += 1) {
      const folderPath = segments.slice(0, index + 1).join("/")
      if (seenFolders.has(folderPath)) continue
      seenFolders.add(folderPath)
      entries.push({
        kind: "folder",
        path: folderPath,
        label: segments[index]!,
        depth: index,
      })
    }

    entries.push({
      kind: "file",
      path: file.path,
      label: fileName,
      depth: Math.max(segments.length - 1, 0),
    })
  }

  return entries
}

function scopeDescription(scope: SkillUseScope) {
  return (
    scopeOptions.find((option) => option.value === scope)?.description || ""
  )
}

function resolveScopeTarget(
  draft: Pick<ScopeDraft, "useScope" | "actorId" | "conversationId" | "userId">,
  actors: ActorOption[],
  conversations: ConversationOption[],
  members: MemberOption[]
) {
  void members
  switch (draft.useScope) {
    case "workspace":
      return "Espaço de trabalho completo"
    case "conversation":
      return (
        conversations.find((item) => item.id === draft.conversationId)?.title ||
        "Choose one conversation"
      )
    case "actor":
      return (
        actors.find((item) => item.id === draft.actorId)?.displayName ||
        "Choose one actor"
      )
    case "actor_conversation": {
      const actorName =
        actors.find((item) => item.id === draft.actorId)?.displayName ||
        "Choose actor"
      const conversationName =
        conversations.find((item) => item.id === draft.conversationId)?.title ||
        "choose conversation"
      return `${actorName} in ${conversationName}`
    }
    default:
      return "Não configurado"
  }
}

function createScopeDraft(): ScopeDraft {
  return {
    useScope: "workspace",
    actorId: null,
    conversationId: null,
    userId: null,
  }
}

function buildAccessTargetFromScopeDraft(
  draft: Pick<ScopeDraft, "useScope" | "actorId" | "conversationId" | "userId">,
  workspaceId: string
): AccessTargetInput {
  switch (draft.useScope) {
    case "workspace":
      return { subject: { kind: "workspace", workspaceId } }
    case "conversation":
      return {
        subject: {
          kind: "conversation",
          conversationId: draft.conversationId ?? "",
        },
      }
    case "actor":
      return { subject: { kind: "actor", actorId: draft.actorId ?? "" } }
    case "actor_conversation":
      return {
        subject: { kind: "actor", actorId: draft.actorId ?? "" },
        scope: {
          kind: "conversation",
          conversationId: draft.conversationId ?? "",
        },
      }
    default:
      return { subject: { kind: "workspace", workspaceId } }
  }
}

async function uploadSkillIcon(workspaceId: string | null, file: File) {
  if (!workspaceId) {
    throw new Error("Workspace is required to upload a skill icon")
  }

  const uploaded = (await api.uploadFile(workspaceId, file)) as UploadedFile
  return {
    iconFileId: uploaded.id,
    iconPreviewUrl: resolveFileUrl(uploaded.url || uploaded.fullUrl),
  }
}

function SkillIconField({
  previewUrl,
  uploading,
  onUpload,
  onClear,
}: {
  previewUrl?: string
  uploading: boolean
  onUpload: (file: File) => Promise<void>
  onClear: () => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const resolvedPreviewUrl = resolveFileUrl(previewUrl)

  return (
    <Field>
      <FieldLabel>Icon</FieldLabel>
      <div className="rounded-2xl border border-border bg-muted/10 p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-background">
            {resolvedPreviewUrl ? (
              <img
                src={resolvedPreviewUrl}
                alt="Previsão do ícone de habilidades"
                className="h-full w-full object-cover"
              />
            ) : (
              <Sparkles className="size-6 text-muted-foreground" />
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) {
                  void onUpload(file)
                }
                event.target.value = ""
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? (
                <Loader2 className="animate-spin" data-icon="inline-start" />
              ) : (
                <UploadCloud data-icon="inline-start" />
              )}
              Carregar ícone
            </Button>
            {previewUrl ? (
              <Button
                type="button"
                variant="outline"
                onClick={onClear}
                disabled={uploading}
              >
                <Trash2 data-icon="inline-start" />
                Remover ícone
              </Button>
            ) : null}
          </div>
        </div>

        <FieldDescription className="mt-3">
          Faça o upload de um arquivo de imagem. O editor armazena sua
          identificação interna de arquivo; o URL é derivado pela API.
        </FieldDescription>
      </div>
    </Field>
  )
}

function createMarketplaceDraft(
  skill?: SkillMarketplaceEntry | null
): EditorDraft {
  const latestVersion = skill?.latestVersion
  return {
    skillId: skill?.id,
    slug: skill?.slug || "",
    name: skill?.name || "",
    descriptionBlocks: skill?.description
      ? [skill.description]
      : createEmptyDescriptionBlocks(),
    iconFileId: undefined,
    iconPreviewUrl: skill?.iconUrl || undefined,
    tagsText: skill?.tags.join(", ") || "",
    version: latestVersion?.version || "1.0.0",
    changelog: latestVersion?.changelog || "",
    defaultConversationTypeMask:
      latestVersion?.defaultConversationTypeMask ||
      skill?.defaultConversationTypeMask ||
      CONVERSATION_TYPE_MASK_PRESETS.ALL,
    attachmentFiles: latestVersion?.attachmentFiles?.map((file) => ({
      path: file.path,
      contentBlocks: file.contentBlocks,
    })) || [createEmptySkillFile()],
  }
}

function createInstalledDraft(skill?: InstalledSkill | null): EditorDraft {
  const attachmentFiles = ensureRequiredSkillPath(
    skill?.attachmentFiles?.map((file) => ({
      path: file.path,
      contentBlocks: file.contentBlocks,
    })) || []
  )

  return {
    slug: "",
    name: skill?.displayName || "",
    descriptionBlocks: skill?.description
      ? [skill.description]
      : createEmptyDescriptionBlocks(),
    iconFileId: undefined,
    iconPreviewUrl: skill?.iconUrl || undefined,
    tagsText: skill?.tags.join(", ") || "",
    version: skill?.sourceVersion || "",
    changelog: "",
    defaultConversationTypeMask:
      skill?.sourceDefaultConversationTypeMask ||
      CONVERSATION_TYPE_MASK_PRESETS.ALL,
    attachmentFiles,
  }
}

function createWorkspaceDraft(): EditorDraft {
  return {
    slug: "",
    name: "",
    descriptionBlocks: createEmptyDescriptionBlocks(),
    iconFileId: undefined,
    iconPreviewUrl: undefined,
    tagsText: "",
    version: "",
    changelog: "",
    defaultConversationTypeMask: CONVERSATION_TYPE_MASK_PRESETS.ALL,
    attachmentFiles: [createEmptySkillFile(REQUIRED_SKILL_PATH)],
  }
}

function compareDatesDesc(left: string, right: string) {
  return new Date(right).getTime() - new Date(left).getTime()
}

function getSkillRowId(skill: Pick<InstalledSkill, "id" | "sourceSkillId">) {
  return skill.sourceSkillId
    ? `official-installed:${skill.sourceSkillId}`
    : `custom:${skill.id}`
}

function matchesSkillRowQuery(row: SkillListRow, query: string) {
  return [
    row.name,
    row.sourceSlug || "",
    row.descriptionText,
    row.tags.join(" "),
  ]
    .join(" ")
    .toLowerCase()
    .includes(query)
}

function rowSourceLabel(row: SkillListRow) {
  return row.kind === "custom" ? "Workspace" : "Official"
}

function rowStatusLabel(row: SkillListRow) {
  switch (row.kind) {
    case "custom":
      return "Custom"
    case "official-installed":
      return "Instalado"
    case "official-available":
      return "Disponível"
    default:
      return ""
  }
}

function rowStatusVariant(row: SkillListRow): "outline" | "secondary" {
  return row.kind === "official-available" ? "outline" : "secondary"
}

function rowStatusBadgeClassName(row: SkillListRow) {
  if (row.kind !== "official-installed") {
    return undefined
  }

  return "border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-200"
}

function ScopeFields({
  value,
  onChange,
  actors,
  conversations,
  members,
}: {
  value: ScopeDraft
  onChange: (next: ScopeDraft) => void
  actors: ActorOption[]
  conversations: ConversationOption[]
  members: MemberOption[]
}) {
  void members
  return (
    <FieldGroup>
      <Field>
        <FieldLabel>Ámbito de acesso inicial</FieldLabel>
        <Select
          value={value.useScope}
          onValueChange={(nextValue: SkillUseScope) =>
            onChange({
              useScope: nextValue,
              actorId:
                nextValue === "actor" || nextValue === "actor_conversation"
                  ? value.actorId
                  : null,
              conversationId:
                nextValue === "conversation" ||
                nextValue === "actor_conversation"
                  ? value.conversationId
                  : null,
              userId: null,
            })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="Escolher o escopo de acesso" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {scopeOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription>{scopeDescription(value.useScope)}</FieldDescription>
      </Field>

      {value.useScope === "conversation" ||
      value.useScope === "actor_conversation" ? (
        <Field>
          <FieldLabel>Conversa</FieldLabel>
          <Select
            value={value.conversationId || undefined}
            onValueChange={(nextValue) =>
              onChange({ ...value, conversationId: nextValue })
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="Escolha a conversa" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {conversations.map((conversation) => (
                  <SelectItem key={conversation.id} value={conversation.id}>
                    {conversation.title}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {value.useScope === "actor" || value.useScope === "actor_conversation" ? (
        <Field>
          <FieldLabel>Agente</FieldLabel>
          <Select
            value={value.actorId || undefined}
            onValueChange={(nextValue) =>
              onChange({ ...value, actorId: nextValue })
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="Escolha um ator" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {actors.map((actor) => (
                  <SelectItem key={actor.id} value={actor.id}>
                    {actor.displayName}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      ) : null}
    </FieldGroup>
  )
}

function SkillEditorDialog({
  open,
  mode,
  workspaceId,
  initialSkill,
  actors,
  conversations,
  members,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  mode: "marketplace" | "installed" | "workspace"
  workspaceId: string | null
  initialSkill: SkillMarketplaceEntry | InstalledSkill | null
  actors: ActorOption[]
  conversations: ConversationOption[]
  members: MemberOption[]
  onOpenChange: (open: boolean) => void
  onSaved: (skillId?: string) => Promise<void> | void
}) {
  const [draft, setDraft] = useState<EditorDraft>(() =>
    mode === "marketplace"
      ? createMarketplaceDraft(initialSkill as SkillMarketplaceEntry | null)
      : mode === "installed"
        ? createInstalledDraft(initialSkill as InstalledSkill | null)
        : createWorkspaceDraft()
  )
  const [selectedFilePath, setSelectedFilePath] = useState("")
  const [newFilePath, setNewFilePath] = useState("attachments/new-note.md")
  const [scopeDraft, setScopeDraft] = useState<ScopeDraft>(createScopeDraft())
  const [saving, setSaving] = useState(false)
  const [iconUploading, setIconUploading] = useState(false)
  const selectedConversationTypeKeys = useMemo(
    () =>
      conversationTypeMaskToKeys(
        draft.defaultConversationTypeMask || CONVERSATION_TYPE_MASK_PRESETS.ALL
      ),
    [draft.defaultConversationTypeMask]
  )

  useEffect(() => {
    const nextDraft =
      mode === "marketplace"
        ? createMarketplaceDraft(initialSkill as SkillMarketplaceEntry | null)
        : mode === "installed"
          ? createInstalledDraft(initialSkill as InstalledSkill | null)
          : createWorkspaceDraft()
    setDraft(nextDraft)
    setSelectedFilePath(nextDraft.attachmentFiles[0]?.path || "")
    setNewFilePath("attachments/new-note.md")
    setScopeDraft(createScopeDraft())
  }, [initialSkill, mode, open])

  const selectedFile =
    findSkillFile(draft.attachmentFiles, selectedFilePath) ||
    draft.attachmentFiles[0] ||
    null

  const treeEntries = useMemo(
    () => buildFileTreeEntries(draft.attachmentFiles),
    [draft.attachmentFiles]
  )

  const commitFile = useCallback(
    (filePath: string, updater: (file: SkillFileDraft) => SkillFileDraft) => {
      setDraft((current) => ({
        ...current,
        attachmentFiles: current.attachmentFiles.map((file) =>
          file.path === filePath ? updater(file) : file
        ),
      }))
    },
    []
  )

  async function handleIconUpload(file: File) {
    setIconUploading(true)
    try {
      const nextIcon = await uploadSkillIcon(workspaceId, file)
      setDraft((current) => ({
        ...current,
        ...nextIcon,
      }))
      toast.success("Icon de habilidade carregado")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "A carga do ícone de habilidade falhou"
      )
    } finally {
      setIconUploading(false)
    }
  }

  function clearIcon() {
    setDraft((current) => ({
      ...current,
      iconFileId: null,
      iconPreviewUrl: undefined,
    }))
  }

  function applyConversationTypePreset(mask: number) {
    setDraft((current) => ({
      ...current,
      defaultConversationTypeMask: mask,
    }))
  }

  function toggleConversationTypeKey(key: ConversationTypeKey) {
    setDraft((current) => {
      const existingKeys = conversationTypeMaskToKeys(
        current.defaultConversationTypeMask ||
          CONVERSATION_TYPE_MASK_PRESETS.ALL
      )
      const nextKeys = existingKeys.includes(key)
        ? existingKeys.filter((item) => item !== key)
        : [...existingKeys, key]

      return {
        ...current,
        defaultConversationTypeMask: conversationTypeKeysToMask(
          nextKeys,
          current.defaultConversationTypeMask ||
            CONVERSATION_TYPE_MASK_PRESETS.ALL
        ),
      }
    })
  }

  function addFile() {
    const nextPath = normalizeFilePath(newFilePath)
    if (!nextPath) {
      toast.error("Digite um caminho de arquivo primeiro")
      return
    }
    if (draft.attachmentFiles.some((file) => file.path === nextPath)) {
      toast.error("Esse arquivo já existe")
      return
    }

    setDraft((current) => ({
      ...current,
      attachmentFiles: [
        ...current.attachmentFiles,
        createEmptySkillFile(nextPath),
      ],
    }))
    setSelectedFilePath(nextPath)
    setNewFilePath("attachments/new-note.md")
  }

  function renameSelectedFile(nextPathInput: string) {
    if (!selectedFile) return
    const nextPath = normalizeFilePath(nextPathInput)
    if (!nextPath) {
      return
    }
    if (
      nextPath !== selectedFile.path &&
      draft.attachmentFiles.some((file) => file.path === nextPath)
    ) {
      toast.error("Esse caminho de arquivo já está em uso")
      return
    }

    setDraft((current) => ({
      ...current,
      attachmentFiles: current.attachmentFiles.map((file) =>
        file.path === selectedFile.path ? { ...file, path: nextPath } : file
      ),
    }))
    setSelectedFilePath(nextPath)
  }

  function removeSelectedFile() {
    if (!selectedFile) return
    const remaining = draft.attachmentFiles.filter(
      (file) => file.path !== selectedFile.path
    )
    setDraft((current) => ({
      ...current,
      attachmentFiles: remaining,
    }))
    setSelectedFilePath(remaining[0]?.path || "")
  }

  async function handleSave() {
    if (!workspaceId) return
    let description: CanonicalContentBlock
    try {
      description = ensureSingleDescriptionBlock(draft.descriptionBlocks)
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Descrição de habilidade é inválida"
      )
      return
    }

    const attachmentFiles = draft.attachmentFiles.map((file) => ({
      path: normalizeFilePath(file.path),
      contentBlocks: file.contentBlocks,
    }))

    if (!draft.name.trim()) {
      toast.error("É necessário um nome de habilidade")
      return
    }
    if (mode === "marketplace" && !draft.slug.trim()) {
      toast.error("É necessário um tiro de habilidade")
      return
    }
    if (attachmentFiles.some((file) => !file.path)) {
      toast.error("Cada apego precisa de um caminho válido")
      return
    }

    setSaving(true)
    try {
      if (mode === "marketplace") {
        const result = await api.publishMarketplaceSkill({
          skillId: draft.skillId,
          slug: draft.slug.trim(),
          name: draft.name.trim(),
          description,
          iconFileId: draft.iconFileId,
          tags: parseTags(draft.tagsText),
          version: draft.version.trim() || "1.0.0",
          changelog: draft.changelog.trim(),
          defaultConversationTypeMask: draft.defaultConversationTypeMask,
          attachmentFiles,
        })
        toast.success(
          draft.skillId
            ? "Avaliação das competências do mercado"
            : "Publicação de competências no mercado"
        )
        onOpenChange(false)
        await onSaved(result.skill.id)
        return
      }

      if (mode === "workspace") {
        const result = await api.createWorkspaceSkill(workspaceId, {
          name: draft.name.trim(),
          description,
          iconFileId: draft.iconFileId || undefined,
          tags: parseTags(draft.tagsText),
          attachmentFiles,
          accessTarget: buildAccessTargetFromScopeDraft(
            scopeDraft,
            workspaceId
          ),
        })
        toast.success("Criação de competências no espaço de trabalho")
        onOpenChange(false)
        await onSaved(result.skill.id)
        return
      }

      const installedSkill = initialSkill as InstalledSkill | null
      if (!installedSkill?.id) {
        toast.error("Falta de contexto de habilidades instaladas")
        return
      }
      await api.updateInstalledSkill(workspaceId, installedSkill.id, {
        name: draft.name.trim(),
        description,
        iconFileId: draft.iconFileId,
        tags: parseTags(draft.tagsText),
        attachmentFiles,
      })
      toast.success("Competências instaladas atualizadas")
      onOpenChange(false)
      await onSaved(installedSkill.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Salvar falhou")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-hidden p-0 sm:max-w-[min(96vw,1320px)]">
        <DialogHeader className="border-b border-border px-6 py-5">
          <DialogTitle>
            {mode === "marketplace"
              ? "Editor de mercado de habilidades"
              : mode === "installed"
                ? "Edição de habilidade"
                : "Novas habilidades no espaço de trabalho"}
          </DialogTitle>
          <DialogDescription>
            {mode === "marketplace"
              ? "Publicar uma habilidade de plataforma com um bloco de descrição canônica e anexos baseados em caminho."
              : mode === "installed"
                ? "Editar a habilidade instalada. A fonte do mercado permanece ligada para que você ainda possa atualizar mais tarde."
                : "Criar uma habilidade de espaço de trabalho em branco, escolher a primeira concessão de acesso e adicionar anexos quando necessário."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 gap-0 lg:grid-cols-[280px_1fr]">
          <div className="border-b border-border bg-muted/20 lg:border-r lg:border-b-0">
            <div className="flex items-center justify-between gap-2 px-5 py-4">
              <div>
                <div className="text-sm font-medium text-foreground">
                  Anexos
                </div>
                <div className="text-xs text-muted-foreground">
                  {draft.attachmentFiles.length} caminho
                  {draft.attachmentFiles.length === 1 ? "" : "s"} nesta
                  habilidade
                </div>
              </div>
              <Badge variant="outline">
                {draft.descriptionBlocks.length} Bloco de descrição
              </Badge>
            </div>

            <div className="max-h-[42vh] overflow-y-auto px-3 pb-3 lg:max-h-[68vh]">
              {treeEntries.length === 0 ? (
                <div className="rounded-[24px] border border-dashed border-border bg-background/60 px-4 py-6 text-sm text-muted-foreground">
                  Ainda não há apegos.
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {treeEntries.map((entry) =>
                    entry.kind === "folder" ? (
                      <div
                        key={`folder-${entry.path}`}
                        className="flex items-center gap-2 rounded-2xl px-3 py-2 text-sm text-muted-foreground"
                        style={{ paddingLeft: `${entry.depth * 16 + 12}px` }}
                      >
                        <FolderClosed className="size-4" />
                        <span>{entry.label}</span>
                      </div>
                    ) : (
                      <button
                        key={entry.path}
                        type="button"
                        onClick={() => setSelectedFilePath(entry.path)}
                        className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
                          selectedFile?.path === entry.path
                            ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                            : "text-muted-foreground hover:bg-background/70 hover:text-foreground"
                        }`}
                        style={{ paddingLeft: `${entry.depth * 16 + 12}px` }}
                      >
                        <FileText className="size-4" />
                        <span className="min-w-0 flex-1 truncate">
                          {entry.label}
                        </span>
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-border px-4 py-4">
              <FieldGroup>
                <Field>
                  <FieldLabel>Novo caminho de ligação</FieldLabel>
                  <Input
                    value={newFilePath}
                    onChange={(event) => setNewFilePath(event.target.value)}
                    placeholder="Referências/new-note.md"
                  />
                </Field>
                <Button type="button" variant="outline" onClick={addFile}>
                  <FilePlus2 data-icon="inline-start" />
                  Adicionar anexo
                </Button>
              </FieldGroup>
            </div>
          </div>

          <div className="min-h-0 overflow-y-auto">
            <div className="flex flex-col gap-6 p-6">
              <Card>
                <CardHeader>
                  <CardTitle>Principais competências</CardTitle>
                  <CardDescription>
                    Mantenha os nomes e metadados legíveis nas vistas do mercado
                    e do espaço de trabalho.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <FieldGroup>
                    {mode === "marketplace" ? (
                      <Field>
                        <FieldLabel>Cachorro</FieldLabel>
                        <Input
                          value={draft.slug}
                          onChange={(event) =>
                            setDraft((current) => ({
                              ...current,
                              slug: event.target.value,
                            }))
                          }
                          placeholder="meeting-brief"
                        />
                      </Field>
                    ) : null}

                    <Field>
                      <FieldLabel>Nome</FieldLabel>
                      <Input
                        value={draft.name}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            name: event.target.value,
                          }))
                        }
                        placeholder="Breve reunião"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Tags</FieldLabel>
                      <Input
                        value={draft.tagsText}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            tagsText: event.target.value,
                          }))
                        }
                        placeholder="reuniões, resumo, escrita"
                      />
                    </Field>

                    <SkillIconField
                      previewUrl={draft.iconPreviewUrl}
                      uploading={iconUploading}
                      onUpload={handleIconUpload}
                      onClear={clearIcon}
                    />
                  </FieldGroup>
                </CardContent>
              </Card>

              {mode === "marketplace" ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Tipos de conversação</CardTitle>
                    <CardDescription>
                      Defina os tipos de conversa em que uma cópia instalada
                      desta habilidade pode aparecer por padrão. Cada instalação
                      pode restringir esses tipos.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-5">
                    <div className="flex flex-wrap gap-2">
                      {skillConversationTypePresets.map((preset) => (
                        <Button
                          key={preset.label}
                          type="button"
                          variant={
                            draft.defaultConversationTypeMask === preset.value
                              ? "default"
                              : "outline"
                          }
                          size="sm"
                          onClick={() =>
                            applyConversationTypePreset(preset.value)
                          }
                        >
                          {preset.label}
                        </Button>
                      ))}
                    </div>

                    <FieldGroup>
                      {skillConversationTypeOptions.map((option) => (
                        <Field key={option.key} orientation="horizontal">
                          <FieldContent>
                            <div className="flex items-start gap-3">
                              <Checkbox
                                checked={selectedConversationTypeKeys.includes(
                                  option.key
                                )}
                                onCheckedChange={() =>
                                  toggleConversationTypeKey(option.key)
                                }
                              />
                              <div className="space-y-1">
                                <FieldLabel>{option.label}</FieldLabel>
                                <FieldDescription>
                                  {option.description}
                                </FieldDescription>
                              </div>
                            </div>
                          </FieldContent>
                        </Field>
                      ))}
                    </FieldGroup>

                    <div className="rounded-2xl border border-border bg-muted/20 p-4">
                      <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                        Previsão da máscara por padrão
                      </div>
                      <div className="mt-2 text-sm font-medium text-foreground">
                        {draft.defaultConversationTypeMask}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              <Card>
                <CardHeader>
                  <CardTitle>Descrição</CardTitle>
                  <CardDescription>
                    Este é o corpo fixo de habilidades. É armazenado como um
                    único bloco de conteúdo canônico.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <CanonicalContentEditor
                    workspaceId={workspaceId}
                    value={draft.descriptionBlocks}
                    onChange={(nextBlocks) =>
                      setDraft((current) => ({
                        ...current,
                        descriptionBlocks: nextBlocks,
                      }))
                    }
                    label="Descrição das competências"
                    description="Mantenha aqui exactamente um bloco e use anexos para material de referência mais longo."
                    showCount
                  />
                </CardContent>
              </Card>

              {mode === "workspace" ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Acesso inicial</CardTitle>
                    <CardDescription>
                      Escolha a primeira concessão de acesso. Pode gerenciar
                      mais regras de acesso após a habilidade ser criada.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-5">
                    <ScopeFields
                      value={scopeDraft}
                      onChange={setScopeDraft}
                      actors={actors}
                      conversations={conversations}
                      members={members}
                    />

                    <div className="rounded-2xl border border-border bg-muted/10 px-4 py-3 text-sm text-muted-foreground">
                      <div className="font-medium text-foreground">
                        Objetivo inicial de acesso
                      </div>
                      <div className="mt-1">
                        {resolveScopeTarget(
                          scopeDraft,
                          actors,
                          conversations,
                          members
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {mode === "marketplace" ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Libertação de metadados</CardTitle>
                    <CardDescription>
                      A publicação de uma nova versão atualiza o último
                      lançamento de mercado para esta habilidade.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <FieldGroup>
                      <Field>
                        <FieldLabel>Versão</FieldLabel>
                        <Input
                          value={draft.version}
                          onChange={(event) =>
                            setDraft((current) => ({
                              ...current,
                              version: event.target.value,
                            }))
                          }
                          placeholder="1.0.0"
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Registro de mudanças</FieldLabel>
                        <Textarea
                          value={draft.changelog}
                          onChange={(event) =>
                            setDraft((current) => ({
                              ...current,
                              changelog: event.target.value,
                            }))
                          }
                          rows={3}
                          placeholder="O que mudou neste lançamento?"
                        />
                      </Field>
                    </FieldGroup>
                  </CardContent>
                </Card>
              ) : null}

              <Card>
                <CardHeader>
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <CardTitle>Anexo selecionado</CardTitle>
                      <CardDescription>
                        Os anexos são editados como caminho mais blocos de
                        conteúdo canônico.
                      </CardDescription>
                    </div>
                    {selectedFile ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={removeSelectedFile}
                        >
                          <Trash2 data-icon="inline-start" />
                          Remover
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-5">
                  {selectedFile ? (
                    <>
                      <FieldGroup>
                        <Field>
                          <FieldLabel>Caminho de ligação</FieldLabel>
                          <Input
                            value={selectedFile.path}
                            onChange={(event) =>
                              renameSelectedFile(event.target.value)
                            }
                          />
                          <FieldDescription>
                            Use caminhos aninhados, como
                            `references/checklist.md`, para organizar a
                            habilidade.
                          </FieldDescription>
                        </Field>
                      </FieldGroup>

                      <CanonicalContentEditor
                        workspaceId={workspaceId}
                        value={selectedFile.contentBlocks}
                        onChange={(nextBlocks) =>
                          commitFile(selectedFile.path, (file) => ({
                            ...file,
                            contentBlocks: nextBlocks,
                          }))
                        }
                        label={selectedFile.path}
                        description="Compõe este arquivo com blocos de texto ordenados e referências de arquivo opcionais."
                        showCount
                      />
                    </>
                  ) : (
                    <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-10 text-sm text-muted-foreground">
                      Adicione um anexo à esquerda para começar a editar.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>

        <DialogFooter className="border-t border-border px-6 py-5">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? (
              <Loader2 className="animate-spin" data-icon="inline-start" />
            ) : (
              <Save data-icon="inline-start" />
            )}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function InstallSkillDialog({
  open,
  skill,
  actors,
  conversations,
  members,
  workspaceId,
  onOpenChange,
  onInstalled,
}: {
  open: boolean
  skill: SkillMarketplaceEntry | null
  actors: ActorOption[]
  conversations: ConversationOption[]
  members: MemberOption[]
  workspaceId: string | null
  onOpenChange: (open: boolean) => void
  onInstalled: (skillId: string) => Promise<void> | void
}) {
  const [scopeDraft, setScopeDraft] = useState<ScopeDraft>(createScopeDraft())
  const [installing, setInstalling] = useState(false)

  useEffect(() => {
    if (open) {
      setScopeDraft(createScopeDraft())
    }
  }, [open])

  async function handleInstall() {
    if (!workspaceId || !skill) return
    setInstalling(true)
    try {
      const result = await api.installSkill(workspaceId, {
        marketSkillId: skill.id,
        accessTarget: buildAccessTargetFromScopeDraft(scopeDraft, workspaceId),
      })
      toast.success("Habilidade instalada")
      onOpenChange(false)
      await onInstalled(result.skill.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Instalação falhou")
    } finally {
      setInstalling(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Instalação de habilidade</DialogTitle>
          <DialogDescription>
            Instale esta habilidade no espaço de trabalho e escolha a primeira
            concessão de acesso.
          </DialogDescription>
        </DialogHeader>

        {skill ? (
          <div className="flex flex-col gap-6">
            <Card className="bg-muted/20">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-2xl bg-background text-foreground shadow-sm">
                    <Sparkles />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">
                      {skill.name}
                    </CardTitle>
                    <CardDescription className="mt-1">
                      {skillDescriptionText(skill.description) ||
                        "Nenhuma descrição fornecida."}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
            </Card>

            <ScopeFields
              value={scopeDraft}
              onChange={setScopeDraft}
              actors={actors}
              conversations={conversations}
              members={members}
            />

            <div className="rounded-2xl border border-border bg-muted/10 px-4 py-3 text-sm text-muted-foreground">
              <div className="font-medium text-foreground">
                Objetivo inicial de acesso
              </div>
              <div className="mt-1">
                {resolveScopeTarget(scopeDraft, actors, conversations, members)}
              </div>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => void handleInstall()}
            disabled={installing || !skill}
          >
            {installing ? (
              <Loader2 className="animate-spin" data-icon="inline-start" />
            ) : (
              <UploadCloud data-icon="inline-start" />
            )}
            Instalar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function InstalledSkillConfigurationPage({
  skillId,
}: {
  skillId: string
}) {
  const router = useRouter()
  const { workspaceId } = useWorkspace()
  const [skill, setSkill] = useState<InstalledSkill | null>(null)
  const [loading, setLoading] = useState(true)
  const [installedDetailTab, setInstalledDetailTab] = useState<
    "content" | "access"
  >("content")
  const [enabledDraft, setEnabledDraft] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [upgradingSkill, setUpgradingSkill] = useState(false)
  const [removingSkill, setRemovingSkill] = useState(false)
  const [selectedAttachmentPath, setSelectedAttachmentPath] = useState("")

  const refreshSkill = useCallback(async () => {
    if (!workspaceId || !skillId) {
      setSkill(null)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const response = await api.getInstalledSkill(workspaceId, skillId)
      setSkill(response.skill)
    } catch (error) {
      setSkill(null)
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu carregar a habilidade instalada"
      )
    } finally {
      setLoading(false)
    }
  }, [skillId, workspaceId])

  useEffect(() => {
    void refreshSkill()
  }, [refreshSkill])

  useEffect(() => {
    setEnabledDraft(skill?.isEnabled ?? true)
  }, [skill])

  useEffect(() => {
    setInstalledDetailTab("content")
  }, [skillId])

  useEffect(() => {
    setSelectedAttachmentPath(skill?.attachmentFiles?.[0]?.path || "")
  }, [skill])

  async function handleSettingsSave() {
    if (!workspaceId || !skill) return
    setSavingSettings(true)
    try {
      await api.updateInstalledSkill(workspaceId, skill.id, {
        isEnabled: enabledDraft,
      })
      await refreshSkill()
      toast.success("Configurações de competências atualizadas")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falhou em atualizar as configurações de habilidades"
      )
    } finally {
      setSavingSettings(false)
    }
  }

  async function handleUpgrade() {
    if (!workspaceId || !skill) return
    setUpgradingSkill(true)
    try {
      await api.upgradeInstalledSkill(workspaceId, skill.id)
      await refreshSkill()
      toast.success("Competências atualizadas para a última versão de mercado")
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "A atualização falhou"
      )
    } finally {
      setUpgradingSkill(false)
    }
  }

  async function handleUninstall() {
    if (!workspaceId || !skill) return
    setRemovingSkill(true)
    try {
      await api.uninstallInstalledSkill(workspaceId, skill.id)
      toast.success("Habilidade desinstalada")
      router.push("/dashboard/skills")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu desinstalar a habilidade"
      )
    } finally {
      setRemovingSkill(false)
    }
  }

  const installedAttachments =
    skill?.attachmentFiles?.map((file) => ({
      path: file.path,
      contentBlocks: file.contentBlocks,
    })) || []
  const selectedAttachment =
    findSkillFile(installedAttachments, selectedAttachmentPath) ||
    installedAttachments[0] ||
    null
  const installedAttachmentTree = useMemo(
    () => buildFileTreeEntries(installedAttachments),
    [installedAttachments]
  )

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.push("/dashboard/skills")}
        >
          <ArrowLeft data-icon="inline-start" />
          Voltar
        </Button>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border bg-muted/20 pb-0">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle>
                {skill?.displayName || "Configuração de competências"}
              </CardTitle>
              <div className="mt-2 space-y-1">
                <CardDescription>
                  {skillDescriptionText(skill?.description) ||
                    "Nenhuma descrição fornecida."}
                </CardDescription>
                {skill ? (
                  <div className="text-sm text-muted-foreground">
                    {skillVersionText(skill)}
                  </div>
                ) : null}
              </div>
            </div>

            {skill ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() =>
                    router.push(`/dashboard/skills/installed/${skill.id}/edit`)
                  }
                >
                  <FileText data-icon="inline-start" />
                  Edição
                </Button>
                {skill.sourceSkillId ? (
                  <Button
                    variant="outline"
                    onClick={() => void handleUpgrade()}
                    disabled={!skill.upgradeAvailable || upgradingSkill}
                  >
                    {upgradingSkill ? (
                      <Loader2
                        className="animate-spin"
                        data-icon="inline-start"
                      />
                    ) : (
                      <UploadCloud data-icon="inline-start" />
                    )}
                    Avaliar
                  </Button>
                ) : null}
                <Button
                  variant="destructive"
                  onClick={() => void handleUninstall()}
                  disabled={removingSkill}
                >
                  {removingSkill ? (
                    <Loader2
                      className="animate-spin"
                      data-icon="inline-start"
                    />
                  ) : (
                    <Trash2 data-icon="inline-start" />
                  )}
                  Desinstalação
                </Button>
              </div>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="px-6 pt-0 pb-6">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 animate-spin" />
              Habilidade de carregamento...
            </div>
          ) : !skill ? (
            <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-14 text-sm text-muted-foreground">
              Habilidade não encontrada.
            </div>
          ) : (
            <Tabs
              value={installedDetailTab}
              onValueChange={(nextValue) =>
                setInstalledDetailTab(nextValue as "content" | "access")
              }
              className="flex flex-col"
            >
              <TabsList>
                <TabsTrigger value="content">Conteúdo</TabsTrigger>
                <TabsTrigger value="access">Acesso</TabsTrigger>
              </TabsList>

              <TabsContent value="content" className="mt-0 flex flex-col gap-6">
                <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
                  <div className="rounded-[24px] border border-border bg-muted/10 p-4">
                    <div className="mb-4">
                      <div className="text-base font-medium text-foreground">
                        Arquivos
                      </div>
                      <div className="mt-1 text-sm text-muted-foreground">
                        {skill.attachmentFiles?.length || 0} caminho
                        {skill.attachmentFiles?.length === 1 ? "" : "s"}
                      </div>
                    </div>
                    <div>
                      {installedAttachmentTree.length === 0 ? (
                        <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-10 text-sm text-muted-foreground">
                          Não há apego nesta habilidade.
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          {installedAttachmentTree.map((entry) =>
                            entry.kind === "folder" ? (
                              <div
                                key={`installed-folder-${entry.path}`}
                                className="flex items-center gap-2 rounded-2xl px-3 py-2 text-sm text-muted-foreground"
                                style={{
                                  paddingLeft: `${entry.depth * 16 + 12}px`,
                                }}
                              >
                                <FolderClosed className="size-4" />
                                <span>{entry.label}</span>
                              </div>
                            ) : (
                              <button
                                key={entry.path}
                                type="button"
                                onClick={() =>
                                  setSelectedAttachmentPath(entry.path)
                                }
                                className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
                                  selectedAttachment?.path === entry.path
                                    ? "bg-muted text-foreground"
                                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                                }`}
                                style={{
                                  paddingLeft: `${entry.depth * 16 + 12}px`,
                                }}
                              >
                                <FileText className="size-4" />
                                <span className="min-w-0 flex-1 truncate">
                                  {entry.label}
                                </span>
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-[24px] border border-border bg-background p-5">
                    {selectedAttachment ? (
                      <div className="flex flex-col gap-5">
                        <div>
                          <div className="text-lg font-semibold text-foreground">
                            {skillFileName(selectedAttachment.path)}
                          </div>
                          <div className="mt-1 text-sm text-muted-foreground">
                            Prévia
                          </div>
                        </div>
                        <CanonicalContentRenderer
                          blocks={selectedAttachment.contentBlocks}
                        />
                      </div>
                    ) : (
                      <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-14 text-sm text-muted-foreground">
                        Nenhum anexo selecionado.
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="access" className="mt-0 flex flex-col gap-6">
                <div className="rounded-[24px] border border-border bg-muted/10 p-5">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="max-w-2xl">
                      <div className="text-sm font-medium text-foreground">
                        Ativado
                      </div>
                      <div className="mt-1 text-sm text-muted-foreground">
                        As habilidades com deficiência permanecem instaladas,
                        mas são escondidas da resolução do tempo de execução.
                      </div>
                    </div>
                    <Switch
                      checked={enabledDraft}
                      onCheckedChange={setEnabledDraft}
                    />
                  </div>

                  <div className="mt-5">
                    <Button
                      onClick={() => void handleSettingsSave()}
                      disabled={savingSettings}
                    >
                      {savingSettings ? (
                        <Loader2
                          className="animate-spin"
                          data-icon="inline-start"
                        />
                      ) : (
                        <ShieldCheck data-icon="inline-start" />
                      )}
                      Salvar configurações
                    </Button>
                  </div>
                </div>

                <WorkspaceResourceAccessStep
                  installation={skill}
                  grantAdapter={skillGrantAdapter}
                  resourceLabel="skill"
                  description="O espaço de trabalho mantém a propriedade do conteúdo das habilidades instaladas."
                  addAccessLabel="Add Access"
                  emptyMessage="Install the skill first. Once it is installed, you can grant use access here."
                  dialogTitle="Add skill access"
                  dialogDescription="Choose who can use this skill. The installed skill content stays owned by the workspace."
                  noAccessMessage="No use access has been granted for this skill yet."
                />
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function InstalledSkillEditorPage({ skillId }: { skillId: string }) {
  const router = useRouter()
  const { workspaceId } = useWorkspace()
  const [skill, setSkill] = useState<InstalledSkill | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editorTab, setEditorTab] = useState<"metadata" | "content">("metadata")
  const [draft, setDraft] = useState<EditorDraft>(() => ({
    ...createInstalledDraft(null),
    attachmentFiles: [],
  }))
  const [iconUploading, setIconUploading] = useState(false)
  const [selectedPath, setSelectedPath] = useState("")
  const [selectedPathDraft, setSelectedPathDraft] = useState("")
  const [newPath, setNewPath] = useState("content/new-note.md")

  const refreshSkill = useCallback(async () => {
    if (!workspaceId || !skillId) {
      setSkill(null)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const response = await api.getInstalledSkill(workspaceId, skillId)
      const nextSkill = response.skill
      const attachmentFiles = ensureRequiredSkillPath(
        nextSkill.attachmentFiles?.map((file) => ({
          path: file.path,
          contentBlocks: file.contentBlocks,
        })) || []
      )
      setSkill(nextSkill)
      setDraft({
        slug: "",
        name: nextSkill.displayName || "",
        descriptionBlocks: nextSkill.description
          ? [nextSkill.description]
          : createEmptyDescriptionBlocks(),
        iconFileId: undefined,
        iconPreviewUrl: nextSkill.iconUrl || undefined,
        tagsText: nextSkill.tags.join(", ") || "",
        version: nextSkill.sourceVersion || "",
        changelog: "",
        defaultConversationTypeMask:
          nextSkill.sourceDefaultConversationTypeMask ||
          CONVERSATION_TYPE_MASK_PRESETS.ALL,
        attachmentFiles,
      })
      const firstPath =
        attachmentFiles.find((file) => isRequiredSkillPath(file.path))?.path ||
        attachmentFiles[0]?.path ||
        ""
      setSelectedPath(firstPath)
      setSelectedPathDraft(firstPath)
    } catch (error) {
      setSkill(null)
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu carregar a habilidade instalada"
      )
    } finally {
      setLoading(false)
    }
  }, [skillId, workspaceId])

  useEffect(() => {
    void refreshSkill()
  }, [refreshSkill])

  useEffect(() => {
    setEditorTab("metadata")
  }, [skillId])

  const selectedFile =
    findSkillFile(draft.attachmentFiles, selectedPath) ||
    draft.attachmentFiles[0] ||
    null

  const treeEntries = useMemo(
    () => buildFileTreeEntries(draft.attachmentFiles),
    [draft.attachmentFiles]
  )

  useEffect(() => {
    setSelectedPathDraft(selectedFile?.path || "")
  }, [selectedFile?.path])

  const commitFile = useCallback(
    (filePath: string, updater: (file: SkillFileDraft) => SkillFileDraft) => {
      setDraft((current) => ({
        ...current,
        attachmentFiles: current.attachmentFiles.map((file) =>
          file.path === filePath ? updater(file) : file
        ),
      }))
    },
    []
  )

  async function handleIconUpload(file: File) {
    setIconUploading(true)
    try {
      const nextIcon = await uploadSkillIcon(workspaceId, file)
      setDraft((current) => ({
        ...current,
        ...nextIcon,
      }))
      toast.success("Icon de habilidade carregado")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "A carga do ícone de habilidade falhou"
      )
    } finally {
      setIconUploading(false)
    }
  }

  function clearIcon() {
    setDraft((current) => ({
      ...current,
      iconFileId: null,
      iconPreviewUrl: undefined,
    }))
  }

  function addPath() {
    const nextPath = normalizeFilePath(newPath)
    if (!nextPath) {
      toast.error("Informe um caminho primeiro")
      return
    }
    if (draft.attachmentFiles.some((file) => file.path === nextPath)) {
      toast.error("Esse caminho já existe.")
      return
    }

    setDraft((current) => ({
      ...current,
      attachmentFiles: [
        ...current.attachmentFiles,
        createEmptySkillFile(nextPath),
      ],
    }))
    setSelectedPath(nextPath)
    setSelectedPathDraft(nextPath)
    setNewPath("content/new-note.md")
    setEditorTab("content")
  }

  function applySelectedPathRename(nextPathInput: string) {
    if (!selectedFile) return
    if (isRequiredSkillPath(selectedFile.path)) {
      setSelectedPathDraft(selectedFile.path)
      return
    }
    const nextPath = normalizeFilePath(nextPathInput)
    if (!nextPath) {
      setSelectedPathDraft(selectedFile.path)
      return
    }
    if (
      nextPath !== selectedFile.path &&
      draft.attachmentFiles.some((file) => file.path === nextPath)
    ) {
      toast.error("Esse caminho já está em uso .")
      setSelectedPathDraft(selectedFile.path)
      return
    }

    setDraft((current) => ({
      ...current,
      attachmentFiles: current.attachmentFiles.map((file) =>
        file.path === selectedFile.path ? { ...file, path: nextPath } : file
      ),
    }))
    setSelectedPath(nextPath)
    setSelectedPathDraft(nextPath)
  }

  function removeSelectedPath() {
    if (!selectedFile) return
    if (isRequiredSkillPath(selectedFile.path)) {
      toast.error(
        `${REQUIRED_SKILL_PATH} é obrigatório e não pode ser removido`
      )
      return
    }
    const remaining = draft.attachmentFiles.filter(
      (file) => file.path !== selectedFile.path
    )
    setDraft((current) => ({
      ...current,
      attachmentFiles: remaining,
    }))
    const nextSelectedPath = remaining[0]?.path || ""
    setSelectedPath(nextSelectedPath)
    setSelectedPathDraft(nextSelectedPath)
  }

  async function handleSave() {
    if (!workspaceId || !skill) return

    let description: CanonicalContentBlock
    try {
      description = ensureSingleDescriptionBlock(draft.descriptionBlocks)
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Descrição de habilidade é inválida"
      )
      return
    }

    const attachmentFiles = draft.attachmentFiles.map((file) => ({
      path: normalizeFilePath(file.path),
      contentBlocks: file.contentBlocks,
    }))

    if (!draft.name.trim()) {
      toast.error("É necessário um nome de habilidade")
      return
    }
    if (attachmentFiles.some((file) => !file.path)) {
      toast.error("Cada caminho precisa de um valor válido")
      return
    }

    setSaving(true)
    try {
      await api.updateInstalledSkill(workspaceId, skill.id, {
        name: draft.name.trim(),
        description,
        iconFileId: draft.iconFileId,
        tags: parseTags(draft.tagsText),
        attachmentFiles,
      })
      await refreshSkill()
      toast.success("Competências actualizadas")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Salvar falhou")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.push(`/dashboard/skills/installed/${skillId}`)}
        >
          <ArrowLeft data-icon="inline-start" />
          Voltar
        </Button>
      </div>

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {loading
              ? "Edição de habilidade"
              : skill?.displayName || "Edição de habilidade"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {loading
              ? "Carregar metadados de habilidades..."
              : skillDescriptionText(skill?.description) ||
                "Nenhuma descrição fornecida."}
          </p>
          {!loading && skill ? (
            <div className="mt-2 text-sm text-muted-foreground">
              {skillVersionText(skill)}
            </div>
          ) : null}
        </div>

        {!loading && skill ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                router.push(`/dashboard/skills/installed/${skill.id}`)
              }
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? (
                <Loader2 className="animate-spin" data-icon="inline-start" />
              ) : (
                <Save data-icon="inline-start" />
              )}
              Salvar
            </Button>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="rounded-[28px] border border-border bg-card px-6 py-16 text-sm text-muted-foreground">
          <div className="flex items-center justify-center">
            <Loader2 className="mr-2 animate-spin" />
            Habilidade de carregamento...
          </div>
        </div>
      ) : !skill ? (
        <div className="rounded-[28px] border border-dashed border-border bg-card px-6 py-16 text-sm text-muted-foreground">
          Habilidade não encontrada.
        </div>
      ) : (
        <Tabs
          value={editorTab}
          onValueChange={(nextValue) =>
            setEditorTab(nextValue as "metadata" | "content")
          }
          className="flex flex-col"
        >
          <TabsList>
            <TabsTrigger value="metadata">Metadados</TabsTrigger>
            <TabsTrigger value="content">Conteúdo</TabsTrigger>
          </TabsList>

          <TabsContent value="metadata" className="mt-6">
            <div className="grid gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <div className="rounded-[28px] border border-border bg-card p-6">
                <div className="mb-5">
                  <div className="text-base font-medium text-foreground">
                    Metadados
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    Atualize o nome, as etiquetas e o ícone mostrados nas
                    páginas de habilidades.
                  </div>
                </div>

                <FieldGroup>
                  <Field>
                    <FieldLabel>Nome</FieldLabel>
                    <Input
                      value={draft.name}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                      placeholder="Breve reunião"
                    />
                  </Field>

                  <Field>
                    <FieldLabel>Tags</FieldLabel>
                    <Input
                      value={draft.tagsText}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          tagsText: event.target.value,
                        }))
                      }
                      placeholder="reuniões, resumo, escrita"
                    />
                  </Field>

                  <SkillIconField
                    previewUrl={draft.iconPreviewUrl}
                    uploading={iconUploading}
                    onUpload={handleIconUpload}
                    onClear={clearIcon}
                  />
                </FieldGroup>
              </div>

              <div className="rounded-[28px] border border-border bg-card p-6">
                <div className="mb-5">
                  <div className="text-base font-medium text-foreground">
                    Descrição
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    Mantenha exatamente um bloco de conteúdo canônico para o
                    resumo das habilidades.
                  </div>
                </div>

                <CanonicalContentEditor
                  workspaceId={workspaceId}
                  value={draft.descriptionBlocks}
                  onChange={(nextBlocks) =>
                    setDraft((current) => ({
                      ...current,
                      descriptionBlocks: nextBlocks,
                    }))
                  }
                  label="Descrição das competências"
                  description="Este resumo é exibido no cabeçalho de habilidades e nas visualizações de lista."
                  showCount
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="content" className="mt-6">
            <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
              <div className="rounded-[28px] border border-border bg-card p-5">
                <div className="mb-5">
                  <div className="text-base font-medium text-foreground">
                    Caminhos
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    {draft.attachmentFiles.length} caminho
                    {draft.attachmentFiles.length === 1 ? "" : "s"} nesta
                    habilidade
                  </div>
                </div>

                <FieldGroup>
                  <Field>
                    <FieldLabel>Novo caminho</FieldLabel>
                    <Input
                      value={newPath}
                      onChange={(event) => setNewPath(event.target.value)}
                      placeholder="conteúdo/new-note.md"
                    />
                  </Field>
                  <Button type="button" variant="outline" onClick={addPath}>
                    <FilePlus2 data-icon="inline-start" />
                    Adicionar caminho
                  </Button>
                </FieldGroup>

                <div className="mt-5">
                  {treeEntries.length === 0 ? (
                    <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-4 py-8 text-sm text-muted-foreground">
                      Ainda não há caminhos.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {treeEntries.map((entry) =>
                        entry.kind === "folder" ? (
                          <div
                            key={`editor-folder-${entry.path}`}
                            className="flex items-center gap-2 rounded-2xl px-3 py-2 text-sm text-muted-foreground"
                            style={{
                              paddingLeft: `${entry.depth * 16 + 12}px`,
                            }}
                          >
                            <FolderClosed className="size-4" />
                            <span>{entry.label}</span>
                          </div>
                        ) : (
                          <button
                            key={entry.path}
                            type="button"
                            onClick={() => setSelectedPath(entry.path)}
                            className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
                              selectedFile?.path === entry.path
                                ? "bg-muted text-foreground"
                                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                            }`}
                            style={{
                              paddingLeft: `${entry.depth * 16 + 12}px`,
                            }}
                          >
                            <FileText className="size-4" />
                            <span className="min-w-0 flex-1 truncate">
                              {entry.label}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-[28px] border border-border bg-card p-6">
                {selectedFile ? (
                  <div className="flex flex-col gap-6">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <Field>
                          <FieldLabel>Caminho</FieldLabel>
                          <Input
                            value={selectedPathDraft}
                            onChange={(event) =>
                              setSelectedPathDraft(event.target.value)
                            }
                            onBlur={(event) =>
                              applySelectedPathRename(event.target.value)
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault()
                                applySelectedPathRename(selectedPathDraft)
                              }
                            }}
                            disabled={isRequiredSkillPath(selectedFile.path)}
                          />
                          <FieldDescription>
                            {isRequiredSkillPath(selectedFile.path)
                              ? `${REQUIRED_SKILL_PATH} é obrigatório e tem um caminho fixo.`
                              : "Renomeie o caminho usando um valor como `references/checklist.md`."}
                          </FieldDescription>
                        </Field>
                      </div>

                      <Button
                        type="button"
                        variant="destructive"
                        onClick={removeSelectedPath}
                        disabled={isRequiredSkillPath(selectedFile.path)}
                      >
                        <Trash2 data-icon="inline-start" />
                        Remover caminho
                      </Button>
                    </div>

                    <CanonicalContentEditor
                      workspaceId={workspaceId}
                      value={selectedFile.contentBlocks}
                      onChange={(nextBlocks) =>
                        commitFile(selectedFile.path, (file) => ({
                          ...file,
                          contentBlocks: nextBlocks,
                        }))
                      }
                      label={skillFileName(selectedFile.path)}
                      description="Edite os blocos armazenados neste caminho."
                      showCount
                    />
                  </div>
                ) : (
                  <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-14 text-sm text-muted-foreground">
                    Criar um caminho à esquerda para começar a editar conteúdo.
                  </div>
                )}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}

export function WorkspaceSkillCreationPage() {
  const router = useRouter()
  const { workspaceId } = useWorkspace()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [iconUploading, setIconUploading] = useState(false)
  const [step, setStep] = useState<"metadata" | "content">("metadata")
  const [actors, setActors] = useState<ActorOption[]>([])
  const [conversations, setConversations] = useState<ConversationOption[]>([])
  const [members, setMembers] = useState<MemberOption[]>([])
  const [draft, setDraft] = useState<EditorDraft>(() => createWorkspaceDraft())
  const [scopeDraft, setScopeDraft] = useState<ScopeDraft>(createScopeDraft())
  const [selectedPath, setSelectedPath] = useState(REQUIRED_SKILL_PATH)
  const [selectedPathDraft, setSelectedPathDraft] =
    useState(REQUIRED_SKILL_PATH)
  const [newPath, setNewPath] = useState("content/new-note.md")

  const selectedFile =
    findSkillFile(draft.attachmentFiles, selectedPath) ||
    draft.attachmentFiles[0] ||
    null

  const treeEntries = useMemo(
    () => buildFileTreeEntries(draft.attachmentFiles),
    [draft.attachmentFiles]
  )

  useEffect(() => {
    if (!workspaceId) {
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)

    Promise.all([
      api.getActors(workspaceId),
      api.loadConversationCatalog(workspaceId),
      api.getWorkspaceMembers(workspaceId),
    ])
      .then(([actorsResponse, conversationsResponse, membersResponse]) => {
        if (cancelled) return
        setActors(actorsResponse.map(normalizeActorOption))
        setConversations(conversationsResponse.map(normalizeConversationOption))
        setMembers(
          Array.isArray(membersResponse)
            ? membersResponse.map(normalizeMemberOption)
            : []
        )
      })
      .catch((error) => {
        if (cancelled) return
        toast.error(
          error instanceof Error
            ? error.message
            : "Não conseguiu carregar o editor de habilidades"
        )
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [workspaceId])

  useEffect(() => {
    setSelectedPathDraft(selectedFile?.path || "")
  }, [selectedFile?.path])

  const commitFile = useCallback(
    (filePath: string, updater: (file: SkillFileDraft) => SkillFileDraft) => {
      setDraft((current) => ({
        ...current,
        attachmentFiles: current.attachmentFiles.map((file) =>
          file.path === filePath ? updater(file) : file
        ),
      }))
    },
    []
  )

  async function handleIconUpload(file: File) {
    setIconUploading(true)
    try {
      const nextIcon = await uploadSkillIcon(workspaceId, file)
      setDraft((current) => ({
        ...current,
        ...nextIcon,
      }))
      toast.success("Icon de habilidade carregado")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "A carga do ícone de habilidade falhou"
      )
    } finally {
      setIconUploading(false)
    }
  }

  function clearIcon() {
    setDraft((current) => ({
      ...current,
      iconFileId: null,
      iconPreviewUrl: undefined,
    }))
  }

  function addPath() {
    const nextPath = normalizeFilePath(newPath)
    if (!nextPath) {
      toast.error("Informe um caminho primeiro")
      return
    }
    if (draft.attachmentFiles.some((file) => file.path === nextPath)) {
      toast.error("Esse caminho já existe.")
      return
    }

    setDraft((current) => ({
      ...current,
      attachmentFiles: [
        ...current.attachmentFiles,
        createEmptySkillFile(nextPath),
      ],
    }))
    setSelectedPath(nextPath)
    setSelectedPathDraft(nextPath)
  }

  function applySelectedPathRename(nextPathInput: string) {
    if (!selectedFile) return
    if (isRequiredSkillPath(selectedFile.path)) {
      setSelectedPathDraft(selectedFile.path)
      return
    }
    const nextPath = normalizeFilePath(nextPathInput)
    if (!nextPath) {
      setSelectedPathDraft(selectedFile.path)
      return
    }
    if (
      nextPath !== selectedFile.path &&
      draft.attachmentFiles.some((file) => file.path === nextPath)
    ) {
      toast.error("Esse caminho já está em uso .")
      setSelectedPathDraft(selectedFile.path)
      return
    }

    setDraft((current) => ({
      ...current,
      attachmentFiles: current.attachmentFiles.map((file) =>
        file.path === selectedFile.path ? { ...file, path: nextPath } : file
      ),
    }))
    setSelectedPath(nextPath)
    setSelectedPathDraft(nextPath)
  }

  function removeSelectedPath() {
    if (!selectedFile) return
    if (isRequiredSkillPath(selectedFile.path)) {
      toast.error(
        `${REQUIRED_SKILL_PATH} é obrigatório e não pode ser removido`
      )
      return
    }
    const remaining = draft.attachmentFiles.filter(
      (file) => file.path !== selectedFile.path
    )
    setDraft((current) => ({
      ...current,
      attachmentFiles: remaining,
    }))
    const nextSelectedPath =
      remaining.find((file) => isRequiredSkillPath(file.path))?.path ||
      remaining[0]?.path ||
      ""
    setSelectedPath(nextSelectedPath)
    setSelectedPathDraft(nextSelectedPath)
  }

  async function handleCreate() {
    if (!workspaceId) return

    let description: CanonicalContentBlock
    try {
      description = ensureSingleDescriptionBlock(draft.descriptionBlocks)
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Descrição de habilidade é inválida"
      )
      return
    }

    const attachmentFiles = draft.attachmentFiles.map((file) => ({
      path: normalizeFilePath(file.path),
      contentBlocks: file.contentBlocks,
    }))

    if (!draft.name.trim()) {
      toast.error("É necessário um nome de habilidade")
      return
    }

    setSaving(true)
    try {
      const result = await api.createWorkspaceSkill(workspaceId, {
        name: draft.name.trim(),
        description,
        iconFileId: draft.iconFileId || undefined,
        tags: parseTags(draft.tagsText),
        attachmentFiles,
        accessTarget: buildAccessTargetFromScopeDraft(scopeDraft, workspaceId),
      })
      toast.success("Criação de competências no espaço de trabalho")
      router.push(`/dashboard/skills/installed/${result.skill.id}`)
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu criar habilidade"
      )
    } finally {
      setSaving(false)
    }
  }

  const steps = [
    {
      key: "metadata" as const,
      number: 1,
      title: "Informações básicas",
      description: "Nome, resumo e acesso inicial",
    },
    {
      key: "content" as const,
      number: 2,
      title: "Conteúdo",
      description: "Editar SKILL.md e quaisquer caminhos extras",
    },
  ]

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.push("/dashboard/skills")}
        >
          <ArrowLeft data-icon="inline-start" />
          Voltar
        </Button>
      </div>

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Novas habilidades
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Crie uma habilidade de espaço de trabalho em dois passos.{" "}
            {REQUIRED_SKILL_PATH} é sempre incluído e deve ser editado como o
            arquivo de conteúdo principal.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push("/dashboard/skills")}
          >
            Cancelar
          </Button>
          {step === "content" ? (
            <Button
              type="button"
              onClick={() => void handleCreate()}
              disabled={saving || loading}
            >
              {saving ? (
                <Loader2 className="animate-spin" data-icon="inline-start" />
              ) : (
                <Save data-icon="inline-start" />
              )}
              Criar habilidade
            </Button>
          ) : null}
        </div>
      </div>

      <div className="rounded-[28px] border border-border bg-card p-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          {steps.map((item, index) => {
            const isActive = step === item.key
            const isDone = item.number < (step === "content" ? 2 : 1)
            return (
              <div
                key={item.key}
                className="flex min-w-0 flex-1 items-center gap-4"
              >
                <button
                  type="button"
                  onClick={() => setStep(item.key)}
                  className={`flex min-w-0 flex-1 items-center gap-3 rounded-[22px] border px-4 py-3 text-left transition-colors ${
                    isActive
                      ? "border-foreground/15 bg-muted text-foreground"
                      : isDone
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-100"
                        : "border-border bg-background text-muted-foreground"
                  }`}
                >
                  <div
                    className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                      isActive
                        ? "bg-foreground text-background"
                        : isDone
                          ? "bg-emerald-600 text-white"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {item.number}
                  </div>
                  <div className="min-w-0">
                    <div className="font-medium">{item.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.description}
                    </div>
                  </div>
                </button>
                {index < steps.length - 1 ? (
                  <div className="hidden h-px flex-1 bg-border md:block" />
                ) : null}
              </div>
            )
          })}
        </div>
      </div>

      {loading ? (
        <div className="rounded-[28px] border border-border bg-card px-6 py-16 text-sm text-muted-foreground">
          <div className="flex items-center justify-center">
            <Loader2 className="mr-2 animate-spin" />
            Configuração de habilidades de carregamento...
          </div>
        </div>
      ) : step === "metadata" ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="rounded-[28px] border border-border bg-card p-6">
            <div className="mb-5">
              <div className="text-base font-medium text-foreground">
                Informações básicas
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                Defina o título da habilidade e lista metadados. Habilidades de
                espaço de trabalho não expõem uma bala personalizada.
              </div>
            </div>

            <FieldGroup>
              <Field>
                <FieldLabel>Nome</FieldLabel>
                <Input
                  value={draft.name}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Breve reunião"
                />
              </Field>

              <Field>
                <FieldLabel>Tags</FieldLabel>
                <Input
                  value={draft.tagsText}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      tagsText: event.target.value,
                    }))
                  }
                  placeholder="reuniões, resumo, escrita"
                />
              </Field>

              <SkillIconField
                previewUrl={draft.iconPreviewUrl}
                uploading={iconUploading}
                onUpload={handleIconUpload}
                onClear={clearIcon}
              />
            </FieldGroup>
          </div>

          <div className="rounded-[28px] border border-border bg-card p-6">
            <div className="mb-5">
              <div className="text-base font-medium text-foreground">
                Descrição
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                Este resumo aparece no cabeçalho das competências e na lista das
                competências.
              </div>
            </div>

            <CanonicalContentEditor
              workspaceId={workspaceId}
              value={draft.descriptionBlocks}
              onChange={(nextBlocks) =>
                setDraft((current) => ({
                  ...current,
                  descriptionBlocks: nextBlocks,
                }))
              }
              label="Descrição das competências"
              description="Mantenha exactamente um bloco de conteúdo canônico aqui."
              showCount
            />

            <div className="mt-6 border-t border-border pt-6">
              <div className="mb-5">
                <div className="text-base font-medium text-foreground">
                  Acesso inicial
                </div>
                <div className="mt-1 text-sm text-muted-foreground">
                  Escolha quem pode usar essa habilidade logo após a criação.
                </div>
              </div>

              <ScopeFields
                value={scopeDraft}
                onChange={setScopeDraft}
                actors={actors}
                conversations={conversations}
                members={members}
              />

              <div className="mt-5 rounded-2xl border border-border bg-muted/10 px-4 py-3 text-sm text-muted-foreground">
                <div className="font-medium text-foreground">
                  Objetivo inicial de acesso
                </div>
                <div className="mt-1">
                  {resolveScopeTarget(
                    scopeDraft,
                    actors,
                    conversations,
                    members
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end xl:col-span-2">
            <Button type="button" onClick={() => setStep("content")}>
              Continuar com o conteúdo
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div className="rounded-[28px] border border-border bg-card p-5">
            <div className="mb-5">
              <div className="text-base font-medium text-foreground">
                Caminhos
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                {draft.attachmentFiles.length} caminho
                {draft.attachmentFiles.length === 1 ? "" : "s"} nesta habilidade
              </div>
            </div>

            <FieldGroup>
              <Field>
                <FieldLabel>Novo caminho</FieldLabel>
                <Input
                  value={newPath}
                  onChange={(event) => setNewPath(event.target.value)}
                  placeholder="conteúdo/new-note.md"
                />
              </Field>
              <Button type="button" variant="outline" onClick={addPath}>
                <FilePlus2 data-icon="inline-start" />
                Adicionar caminho
              </Button>
            </FieldGroup>

            <div className="mt-5">
              <div className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-100">
                {REQUIRED_SKILL_PATH} É necessário e não pode ser retirado.
              </div>

              <div className="flex flex-col gap-1">
                {treeEntries.map((entry) =>
                  entry.kind === "folder" ? (
                    <div
                      key={`new-skill-folder-${entry.path}`}
                      className="flex items-center gap-2 rounded-2xl px-3 py-2 text-sm text-muted-foreground"
                      style={{ paddingLeft: `${entry.depth * 16 + 12}px` }}
                    >
                      <FolderClosed className="size-4" />
                      <span>{entry.label}</span>
                    </div>
                  ) : (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => setSelectedPath(entry.path)}
                      className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
                        selectedFile?.path === entry.path
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                      style={{ paddingLeft: `${entry.depth * 16 + 12}px` }}
                    >
                      <FileText className="size-4" />
                      <span className="min-w-0 flex-1 truncate">
                        {entry.label}
                      </span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          <div className="rounded-[28px] border border-border bg-card p-6">
            {selectedFile ? (
              <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <Field>
                      <FieldLabel>Caminho</FieldLabel>
                      <Input
                        value={selectedPathDraft}
                        onChange={(event) =>
                          setSelectedPathDraft(event.target.value)
                        }
                        onBlur={(event) =>
                          applySelectedPathRename(event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault()
                            applySelectedPathRename(selectedPathDraft)
                          }
                        }}
                        disabled={isRequiredSkillPath(selectedFile.path)}
                      />
                      <FieldDescription>
                        {isRequiredSkillPath(selectedFile.path)
                          ? `${REQUIRED_SKILL_PATH} é obrigatório e tem um caminho fixo.`
                          : "Renomeie o caminho usando um valor como `references/checklist.md`."}
                      </FieldDescription>
                    </Field>
                  </div>

                  <Button
                    type="button"
                    variant="destructive"
                    onClick={removeSelectedPath}
                    disabled={isRequiredSkillPath(selectedFile.path)}
                  >
                    <Trash2 data-icon="inline-start" />
                    Remover caminho
                  </Button>
                </div>

                <CanonicalContentEditor
                  workspaceId={workspaceId}
                  value={selectedFile.contentBlocks}
                  onChange={(nextBlocks) =>
                    commitFile(selectedFile.path, (file) => ({
                      ...file,
                      contentBlocks: nextBlocks,
                    }))
                  }
                  label={skillFileName(selectedFile.path)}
                  description="Edite os blocos armazenados neste caminho."
                  showCount
                />

                <div className="flex justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep("metadata")}
                  >
                    Voltar às informações básicas
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void handleCreate()}
                    disabled={saving}
                  >
                    {saving ? (
                      <Loader2
                        className="animate-spin"
                        data-icon="inline-start"
                      />
                    ) : (
                      <Save data-icon="inline-start" />
                    )}
                    Criar habilidade
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-14 text-sm text-muted-foreground">
                Criar um caminho à esquerda para começar a editar conteúdo.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function MarketplaceSkillPreviewPage({ skillId }: { skillId: string }) {
  const router = useRouter()
  const { workspaceId } = useWorkspace()
  const [skill, setSkill] = useState<SkillMarketplaceEntry | null>(null)
  const [actors, setActors] = useState<ActorOption[]>([])
  const [conversations, setConversations] = useState<ConversationOption[]>([])
  const [members, setMembers] = useState<MemberOption[]>([])
  const [loading, setLoading] = useState(true)
  const [installDialogOpen, setInstallDialogOpen] = useState(false)
  const [selectedAttachmentPath, setSelectedAttachmentPath] = useState("")

  const refreshSkill = useCallback(async () => {
    if (!workspaceId || !skillId) {
      setSkill(null)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [
        skillResponse,
        actorsResponse,
        conversationsResponse,
        membersResponse,
      ] = await Promise.all([
        api.getSkillMarketplaceItem(skillId, workspaceId),
        api.getActors(workspaceId),
        api.loadConversationCatalog(workspaceId),
        api.getWorkspaceMembers(workspaceId),
      ])

      const nextActors = actorsResponse.map(normalizeActorOption)
      const nextConversations = conversationsResponse.map(
        normalizeConversationOption
      )
      const nextMembers = Array.isArray(membersResponse)
        ? membersResponse.map(normalizeMemberOption)
        : []
      setSkill(skillResponse.skill)
      setActors(nextActors)
      setConversations(nextConversations)
      setMembers(nextMembers)
    } catch (error) {
      setSkill(null)
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu carregar habilidades de mercado"
      )
    } finally {
      setLoading(false)
    }
  }, [skillId, workspaceId])

  useEffect(() => {
    void refreshSkill()
  }, [refreshSkill])

  useEffect(() => {
    setSelectedAttachmentPath(
      skill?.latestVersion?.attachmentFiles?.[0]?.path || ""
    )
  }, [skill])

  const marketplaceAttachments =
    skill?.latestVersion?.attachmentFiles?.map((file) => ({
      path: file.path,
      contentBlocks: file.contentBlocks,
    })) || []
  const selectedAttachment =
    findSkillFile(marketplaceAttachments, selectedAttachmentPath) ||
    marketplaceAttachments[0] ||
    null
  const marketplaceAttachmentTree = useMemo(
    () => buildFileTreeEntries(marketplaceAttachments),
    [marketplaceAttachments]
  )

  async function handleInstalled(installedSkillId: string) {
    router.push(`/dashboard/skills/installed/${installedSkillId}`)
  }

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.push("/dashboard/skills")}
        >
          <ArrowLeft data-icon="inline-start" />
          Voltar
        </Button>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border bg-muted/20">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle>{skill?.name || "Previsão de competências"}</CardTitle>
              <CardDescription>
                {skill
                  ? "Verifique esta habilidade oficial antes de instalá-la no espaço de trabalho."
                  : "Selecione uma habilidade da lista para preveja-la."}
              </CardDescription>
            </div>

            {skill ? (
              <div className="flex flex-wrap gap-2">
                {skill.workspaceInstallation?.installed &&
                skill.workspaceInstallation.installedSkillId ? (
                  <Button
                    onClick={() =>
                      router.push(
                        `/dashboard/skills/installed/${skill.workspaceInstallation?.installedSkillId}`
                      )
                    }
                  >
                    <FileText data-icon="inline-start" />
                    Habilidade instalada aberta
                  </Button>
                ) : (
                  <Button onClick={() => setInstallDialogOpen(true)}>
                    <UploadCloud data-icon="inline-start" />
                    Instalar
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="p-6">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 animate-spin" />
              Previsão de habilidades de carregamento...
            </div>
          ) : !skill ? (
            <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-14 text-sm text-muted-foreground">
              Habilidade não encontrada.
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              <div className="grid gap-4 xl:grid-cols-[0.92fr_1.08fr]">
                <div className="flex flex-col gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Visão geral</CardTitle>
                      <CardDescription>
                        Metadados do mercado para descoberta e instalação.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline">Oficial</Badge>
                        <Badge variant="outline">{skill.slug}</Badge>
                        {skill.latestVersion?.version ? (
                          <Badge variant="secondary">
                            v{skill.latestVersion.version}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {skillDescriptionText(skill.description) ||
                          "Nenhuma descrição fornecida."}
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-2xl border border-border bg-muted/10 p-4">
                          <div className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
                            Editora
                          </div>
                          <div className="mt-2 text-sm font-medium text-foreground">
                            {skill.authorName || "Administrador de plataforma"}
                          </div>
                          <div className="mt-1 text-sm text-muted-foreground">
                            Atualizado {formatDate(skill.updatedAt)}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-border bg-muted/10 p-4">
                          <div className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
                            Anexos
                          </div>
                          <div className="mt-2 text-sm font-medium text-foreground">
                            {skill.latestVersion?.attachmentFiles?.length || 0}{" "}
                            caminho
                            {skill.latestVersion?.attachmentFiles?.length === 1
                              ? ""
                              : "s"}
                          </div>
                          <div className="mt-1 text-sm text-muted-foreground">
                            {skill.latestVersion?.version
                              ? `Versão ${skill.latestVersion.version}`
                              : "Última versão"}
                          </div>
                        </div>
                      </div>
                      <div className="rounded-2xl border border-border bg-muted/10 p-4 text-sm text-muted-foreground">
                        Instale esta habilidade para criar uma versão gerenciada
                        no espaço de trabalho com sua própria descrição, anexos
                        e regras de acesso.
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Anexos</CardTitle>
                      <CardDescription>
                        Anexos incluídos na última versão publicada.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {marketplaceAttachmentTree.length === 0 ? (
                        <div className="rounded-[24px] border border-dashed border-border bg-muted/10 px-5 py-10 text-sm text-muted-foreground">
                          Não há anexos neste comunicado.
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          {marketplaceAttachmentTree.map((entry) =>
                            entry.kind === "folder" ? (
                              <div
                                key={`market-folder-${entry.path}`}
                                className="flex items-center gap-2 rounded-2xl px-3 py-2 text-sm text-muted-foreground"
                                style={{
                                  paddingLeft: `${entry.depth * 16 + 12}px`,
                                }}
                              >
                                <FolderClosed className="size-4" />
                                <span>{entry.label}</span>
                              </div>
                            ) : (
                              <button
                                key={entry.path}
                                type="button"
                                onClick={() =>
                                  setSelectedAttachmentPath(entry.path)
                                }
                                className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm transition-colors ${
                                  selectedAttachment?.path === entry.path
                                    ? "bg-muted text-foreground"
                                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                                }`}
                                style={{
                                  paddingLeft: `${entry.depth * 16 + 12}px`,
                                }}
                              >
                                <FileText className="size-4" />
                                <span className="min-w-0 flex-1 truncate">
                                  {entry.label}
                                </span>
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Descrição</CardTitle>
                    <CardDescription>
                      O corpo de competências fixas publicado na última versão.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <CanonicalContentRenderer blocks={[skill.description]} />
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Previsão do anexo</CardTitle>
                  <CardDescription>
                    {selectedAttachment?.path ||
                      "Selecione um anexo para visualizá-lo."}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <CanonicalContentRenderer
                    blocks={
                      selectedAttachment?.contentBlocks ||
                      textBlocks("No attachment selected.")
                    }
                  />
                </CardContent>
              </Card>
            </div>
          )}
        </CardContent>
      </Card>
      <InstallSkillDialog
        open={
          installDialogOpen ? !skill?.workspaceInstallation?.installed : false
        }
        skill={skill}
        actors={actors}
        conversations={conversations}
        members={members}
        workspaceId={workspaceId}
        onOpenChange={setInstallDialogOpen}
        onInstalled={handleInstalled}
      />
    </div>
  )
}

function MarketplaceImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (skill: SkillMarketplaceEntry) => Promise<void> | void
}) {
  const [sourceType, setSourceType] = useState<SkillSourceType>("github")
  const [githubRepoUrl, setGitHubRepoUrl] = useState("")
  const [githubPath, setGitHubPath] = useState(".")
  const [githubRef, setGitHubRef] = useState("")
  const [clawhubOwnerId, setClawhubOwnerId] = useState("")
  const [clawhubSlug, setClawhubSlug] = useState("")
  const [clawhubVersion, setClawhubVersion] = useState("")
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit() {
    if (sourceType === "github" && !githubRepoUrl.trim()) {
      toast.error("É necessário o URL do repositório")
      return
    }
    if (sourceType === "clawhub" && !clawhubSlug.trim()) {
      toast.error("ClawHub é necessário")
      return
    }

    try {
      setSubmitting(true)
      const result =
        sourceType === "github"
          ? await api.importMarketplaceSkill({
              sourceType: "github",
              repoUrl: githubRepoUrl.trim(),
              path: githubPath.trim() || ".",
              ref: githubRef.trim() || undefined,
            })
          : await api.importMarketplaceSkill({
              sourceType: "clawhub",
              ownerId: clawhubOwnerId.trim() || undefined,
              slug: clawhubSlug.trim(),
              version: clawhubVersion.trim() || undefined,
            })

      toast.success(
        sourceType === "github"
          ? "Habilidade GitHub espelhada"
          : "Habilidade ClawHub espelhada"
      )
      onOpenChange(false)
      await onImported(result.skill)
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu importar habilidades"
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar habilidades espelhadas</DialogTitle>
          <DialogDescription>
            Os administradores da plataforma podem espelhar uma habilidade no
            mercado a partir de um caminho de repositório do GitHub ou de um
            arquivo de lançamento do ClawHub.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={sourceType}
          onValueChange={(value) => setSourceType(value as SkillSourceType)}
          className="space-y-4"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="github">GitHub</TabsTrigger>
            <TabsTrigger value="clawhub">ClawHub</TabsTrigger>
          </TabsList>

          <TabsContent value="github" className="space-y-4">
            <FieldGroup>
              <Field>
                <FieldLabel>URL do repositório</FieldLabel>
                <FieldContent>
                  <Input
                    value={githubRepoUrl}
                    onChange={(event) => setGitHubRepoUrl(event.target.value)}
                    placeholder="https://github.com/owner/repo"
                    autoComplete="off"
                  />
                  <FieldDescription>
                    Use a URL raiz do repositório. O importador irá refletir
                    apenas o caminho abaixo, e esse caminho deve conter
                    `SKILL.md`.
                  </FieldDescription>
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel>Caminho</FieldLabel>
                <FieldContent>
                  <Input
                    value={githubPath}
                    onChange={(event) => setGitHubPath(event.target.value)}
                    placeholder="."
                    autoComplete="off"
                  />
                  <FieldDescription>
                    `.` importações a partir da raiz do repositório. Use um
                    subdirectório quando o repo contém muitos arquivos não
                    relacionados.
                  </FieldDescription>
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel>Refereiro</FieldLabel>
                <FieldContent>
                  <Input
                    value={githubRef}
                    onChange={(event) => setGitHubRef(event.target.value)}
                    placeholder="principal"
                    autoComplete="off"
                  />
                  <FieldDescription>
                    Facultativo ramo, tag, ou commit. Deixe vazio para usar o
                    ramo padrão do repositório.
                  </FieldDescription>
                </FieldContent>
              </Field>
            </FieldGroup>
          </TabsContent>

          <TabsContent value="clawhub" className="space-y-4">
            <FieldGroup>
              <Field>
                <FieldLabel>
                  Identificação do proprietário (opcional)
                </FieldLabel>
                <FieldContent>
                  <Input
                    value={clawhubOwnerId}
                    onChange={(event) => setClawhubOwnerId(event.target.value)}
                    placeholder="N.e.r.r.fztb1dtgk3pwgas0j7ed823j8d"
                    autoComplete="off"
                  />
                  <FieldDescription>
                    Fica com ele quando tiver a identificação do proprietário e
                    quiser verificação extra de arquivo.
                  </FieldDescription>
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel>Cachorro</FieldLabel>
                <FieldContent>
                  <Input
                    value={clawhubSlug}
                    onChange={(event) => setClawhubSlug(event.target.value)}
                    placeholder="ai-video-cultural-travel-video"
                    autoComplete="off"
                  />
                  <FieldDescription>
                    Skill slug usado pela API oficial de download do ClawHub.
                  </FieldDescription>
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel>Versão</FieldLabel>
                <FieldContent>
                  <Input
                    value={clawhubVersion}
                    onChange={(event) => setClawhubVersion(event.target.value)}
                    placeholder="1.0.0"
                    autoComplete="off"
                  />
                  <FieldDescription>
                    A versão publicada é opcional. Deixe vazia para espelhar o
                    último arquivo devolvido pelo ClawHub.
                  </FieldDescription>
                </FieldContent>
              </Field>
            </FieldGroup>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={submitting}>
            {submitting ? (
              <Loader2 className="animate-spin" data-icon="inline-start" />
            ) : (
              <UploadCloud data-icon="inline-start" />
            )}
            Espelho de importação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function SkillsPage() {
  const router = useRouter()
  const { workspaceId, workspaceName } = useWorkspace()
  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)
  const [marketplace, setMarketplace] = useState<SkillMarketplaceEntry[]>([])
  const [installed, setInstalled] = useState<InstalledSkill[]>([])
  const [loadingPage, setLoadingPage] = useState(false)
  const [canManagePlatformSkills, setCanManagePlatformSkills] = useState(false)
  const [importDialogOpen, setImportDialogOpen] = useState(false)

  const skillRows = useMemo(() => {
    const marketplaceIds = new Set(marketplace.map((skill) => skill.id))

    const customRows: SkillListRow[] = [...installed]
      .filter((skill) => !skill.sourceSkillId)
      .sort((left, right) => compareDatesDesc(left.updatedAt, right.updatedAt))
      .map((skill) => ({
        id: getSkillRowId(skill),
        kind: "custom",
        name: skill.displayName,
        descriptionText: skillDescriptionText(skill.description),
        tags: skill.tags,
        installedSkillId: skill.id,
        version: skill.sourceVersion,
        updatedAt: skill.updatedAt,
      }))

    const officialInstalledRows: SkillListRow[] = [...marketplace]
      .filter(
        (skill) =>
          skill.workspaceInstallation?.installed &&
          skill.workspaceInstallation.installedSkillId
      )
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((skill) => ({
        id: `official-installed:${skill.id}`,
        kind: "official-installed",
        name: skill.name,
        sourceSlug: skill.slug,
        descriptionText: skillDescriptionText(skill.description),
        tags: skill.tags,
        installedSkillId: skill.workspaceInstallation?.installedSkillId,
        marketplaceSkillId: skill.id,
        version: skill.latestVersion?.version,
        updatedAt: skill.updatedAt,
      }))

    const orphanOfficialRows: SkillListRow[] = [...installed]
      .filter(
        (skill) =>
          skill.sourceSkillId && !marketplaceIds.has(skill.sourceSkillId)
      )
      .sort((left, right) => compareDatesDesc(left.updatedAt, right.updatedAt))
      .map((skill) => ({
        id: `official-installed:${skill.sourceSkillId}`,
        kind: "official-installed",
        name: skill.displayName,
        descriptionText: skillDescriptionText(skill.description),
        tags: skill.tags,
        installedSkillId: skill.id,
        marketplaceSkillId: skill.sourceSkillId,
        version: skill.sourceVersion,
        updatedAt: skill.updatedAt,
      }))

    const officialAvailableRows: SkillListRow[] = [...marketplace]
      .filter((skill) => !skill.workspaceInstallation?.installed)
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((skill) => ({
        id: `official-available:${skill.id}`,
        kind: "official-available",
        name: skill.name,
        sourceSlug: skill.slug,
        descriptionText: skillDescriptionText(skill.description),
        tags: skill.tags,
        marketplaceSkillId: skill.id,
        version: skill.latestVersion?.version,
        updatedAt: skill.updatedAt,
      }))

    const rows = [
      ...customRows,
      ...officialInstalledRows,
      ...orphanOfficialRows,
      ...officialAvailableRows,
    ]
    const query = deferredSearch.trim().toLowerCase()
    if (!query) return rows
    return rows.filter((row) => matchesSkillRowQuery(row, query))
  }, [deferredSearch, installed, marketplace])

  const refreshIndex = useCallback(async () => {
    if (!workspaceId) return
    setLoadingPage(true)
    try {
      const [marketplaceResponse, installedResponse] = await Promise.all([
        api.getSkillMarketplace({ workspaceId }),
        api.getInstalledSkills(workspaceId),
      ])

      const nextMarketplace = Array.isArray(marketplaceResponse?.skills)
        ? marketplaceResponse.skills
        : []
      const nextInstalled = Array.isArray(installedResponse?.skills)
        ? installedResponse.skills
        : []

      setMarketplace(nextMarketplace)
      setInstalled(nextInstalled)
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falhou em carregar habilidades"
      )
    } finally {
      setLoadingPage(false)
    }
  }, [workspaceId])

  useEffect(() => {
    void refreshIndex()
  }, [refreshIndex])

  useEffect(() => {
    let cancelled = false

    api
      .getPlatformNavigation()
      .then((response) => {
        if (cancelled) return
        setCanManagePlatformSkills(Boolean(response?.canAccessPlatformSkills))
      })
      .catch(() => {
        if (!cancelled) {
          setCanManagePlatformSkills(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  function openSkillRow(row: SkillListRow) {
    if (row.installedSkillId) {
      router.push(`/dashboard/skills/installed/${row.installedSkillId}`)
      return
    }
    if (row.marketplaceSkillId) {
      router.push(`/dashboard/skills/marketplace/${row.marketplaceSkillId}`)
    }
  }

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Habilidades
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Explore as competências no espaço de trabalho e as competências
            oficiais numa lista.
            {workspaceName
              ? ` Espaço de trabalho atual: ${workspaceName} .`
              : ""}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:min-w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Habilidades de pesquisa"
              className="pl-10"
            />
          </div>

          <Button onClick={() => router.push("/dashboard/skills/new")}>
            <Plus data-icon="inline-start" />
            Novas habilidades
          </Button>
          {canManagePlatformSkills ? (
            <Button variant="outline" onClick={() => setImportDialogOpen(true)}>
              <UploadCloud data-icon="inline-start" />
              Espelho de importação
            </Button>
          ) : null}
          <Button
            variant="outline"
            onClick={() => void refreshIndex()}
            disabled={loadingPage}
          >
            {loadingPage ? (
              <Loader2 className="animate-spin" data-icon="inline-start" />
            ) : (
              <ArrowUpRight data-icon="inline-start" />
            )}
            Atualizar
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-[28px] border border-border bg-card">
        <div>
          {loadingPage ? (
            <div className="flex items-center justify-center px-6 py-12 text-sm text-muted-foreground">
              <Loader2 className="mr-2 animate-spin" />
              Habilidades de carregamento...
            </div>
          ) : skillRows.length === 0 ? (
            <div className="px-6 py-12 text-sm text-muted-foreground">
              Nenhuma habilidade correspondia a esta visão.
            </div>
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[52%] whitespace-normal">
                    Competências
                  </TableHead>
                  <TableHead className="w-[18%] whitespace-normal">
                    Fonte
                  </TableHead>
                  <TableHead className="w-[14%] whitespace-normal">
                    Status
                  </TableHead>
                  <TableHead className="w-[16%] whitespace-normal">
                    Atualizado
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {skillRows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => openSkillRow(row)}
                  >
                    <TableCell className="align-top whitespace-normal">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                          {row.kind === "custom" ? (
                            <ScrollText />
                          ) : (
                            <Sparkles />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="truncate font-medium text-foreground">
                              {row.name}
                            </div>
                            {row.version ? (
                              <Badge variant="outline">v{row.version}</Badge>
                            ) : null}
                          </div>
                          <div className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                            {row.descriptionText ||
                              "Nenhuma descrição fornecida."}
                          </div>
                          {row.sourceSlug ? (
                            <div className="mt-2 text-xs text-muted-foreground">
                              {row.sourceSlug}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="break-words whitespace-normal text-muted-foreground">
                      {rowSourceLabel(row)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={rowStatusVariant(row)}
                        className={rowStatusBadgeClassName(row)}
                      >
                        {rowStatusLabel(row)}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {formatDate(row.updatedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      <MarketplaceImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImported={async (skill) => {
          await refreshIndex()
          router.push(`/dashboard/skills/marketplace/${skill.id}`)
        }}
      />
    </div>
  )
}
