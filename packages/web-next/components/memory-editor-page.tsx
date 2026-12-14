"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, FolderOpen, Save, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { useWorkspace } from "@/app/dashboard/workspace-provider"
import {
  buildMemoryFolders,
  buildMemoryFolderPathLabel,
  buildMemoryOwnerStateFromPreset,
  buildMemoryPayload,
  createDraftState,
  createEditorStateFromMemory,
  describeFolderVisibility,
  getFolderIdForOwner,
  hasMeaningfulBlocks,
  normalizeActorOption,
  normalizeGroupOption,
  projectMemory,
  serializeEditorState,
  type EditorState,
  type MemoryFolderNode,
  type Memory,
  type MemorySpaceType,
} from "@/components/memory-browser-model"
import { MemoryPathPickerDialog } from "@/components/memory-path-picker-dialog"
import { CanonicalContentEditor } from "@/components/canonical-content-editor"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api"
import { useAuthStore } from "@/stores/auth-store"

import { createLogger } from "@/lib/client-logger"

const clientLog = createLogger("web.components.memory-editor-page")

function isMemorySpaceType(value: string | null): value is MemorySpaceType {
  return (
    value === "workspace_shared" ||
    value === "conversation_shared" ||
    value === "actor_private" ||
    value === "participant_private" ||
    value === "user_private"
  )
}

export default function MemoryEditorPage({ memoryId }: { memoryId?: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { workspaceId, workspaceName, currentWorkspaceMemberId } =
    useWorkspace()
  const { user } = useAuthStore()
  const effectiveCurrentWorkspaceMemberId = currentWorkspaceMemberId || ""
  const currentWorkspaceMemberLabel = user?.name || user?.email || "Perfil"

  const returnTo = searchParams.get("returnTo") || "/dashboard/memories"

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [baselineSignature, setBaselineSignature] = useState("")
  const [actors, setActors] = useState<any[]>([])
  const [groups, setGroups] = useState<any[]>([])
  const [memory, setMemory] = useState<Memory | null>(null)
  const [activeTab, setActiveTab] = useState<
    "content" | "location" | "attributes"
  >("content")
  const [pathPickerOpen, setPathPickerOpen] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    void loadPage()
  }, [memoryId, workspaceId])

  async function loadPage() {
    if (!workspaceId) return
    setLoading(true)
    try {
      const [actorData, conversationData, memoryData] = await Promise.all([
        api.getActors(workspaceId),
        api.loadConversationCatalog(workspaceId),
        memoryId ? api.getMemory(workspaceId, memoryId) : Promise.resolve(null),
      ])

      const actorItems = (Array.isArray(actorData) ? actorData : []).map(
        normalizeActorOption
      )
      const groupItems = conversationData.map(normalizeGroupOption)
      setActors(actorItems)
      setGroups(groupItems)

      if (memoryId) {
        const nextMemory = projectMemory(
          (memoryData?.memory || memoryData) as any
        )
        const nextEditor = createEditorStateFromMemory(nextMemory)
        setMemory(nextMemory)
        setEditor(nextEditor)
        setBaselineSignature(serializeEditorState(nextEditor))
      } else {
        const spaceTypeParam =
          searchParams.get("spaceType") || searchParams.get("ownerScope")
        const nextEditor = createDraftState(
          {
            spaceType: isMemorySpaceType(spaceTypeParam)
              ? spaceTypeParam
              : "workspace_shared",
            actorId:
              searchParams.get("actorId") ||
              searchParams.get("ownerActorId") ||
              undefined,
            conversationId:
              searchParams.get("conversationId") ||
              searchParams.get("ownerConversationId") ||
              undefined,
            workspaceMemberId:
              searchParams.get("workspaceMemberId") ||
              searchParams.get("ownerWorkspaceMemberId") ||
              effectiveCurrentWorkspaceMemberId ||
              undefined,
          },
          effectiveCurrentWorkspaceMemberId
        )
        setMemory(null)
        setEditor(nextEditor)
        setBaselineSignature(serializeEditorState(nextEditor))
      }
    } catch (error) {
      clientLog.error("Failed to load memory editor:", error)
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu carregar memória"
      )
    } finally {
      setLoading(false)
    }
  }

  const dirty = useMemo(
    () => serializeEditorState(editor) !== baselineSignature,
    [baselineSignature, editor]
  )

  const folders = useMemo(
    () =>
      workspaceId && workspaceName
        ? buildMemoryFolders({
            workspaceId,
            workspaceName,
            currentWorkspaceMemberId: effectiveCurrentWorkspaceMemberId,
            currentWorkspaceMemberLabel,
            memories: memory ? [memory] : [],
            actors,
            groups,
          })
        : [],
    [
      actors,
      effectiveCurrentWorkspaceMemberId,
      currentWorkspaceMemberLabel,
      groups,
      memory,
      workspaceId,
      workspaceName,
    ]
  )

  const folderMap = useMemo(
    () => new Map(folders.map((folder) => [folder.id, folder])),
    [folders]
  )

  const selectedFolderId = useMemo(() => {
    if (!editor || !workspaceId) return ""
    return getFolderIdForOwner({
      workspaceId,
      currentWorkspaceMemberId: effectiveCurrentWorkspaceMemberId,
      spaceType: editor.spaceType,
      actorId: editor.actorId || undefined,
      conversationId: editor.conversationId || undefined,
      workspaceMemberId: editor.workspaceMemberId || undefined,
    })
  }, [effectiveCurrentWorkspaceMemberId, editor, workspaceId])

  const selectedFolder = useMemo(
    () => folderMap.get(selectedFolderId) || null,
    [folderMap, selectedFolderId]
  )

  const selectedFolderLabel = useMemo(
    () =>
      selectedFolderId
        ? buildMemoryFolderPathLabel(selectedFolderId, folderMap)
        : "",
    [folderMap, selectedFolderId]
  )

  function updateEditor(updater: (current: EditorState) => EditorState) {
    setEditor((current) => (current ? updater(current) : current))
  }

  function selectFolder(folder: MemoryFolderNode) {
    const preset = folder.createPreset
    if (!preset) return

    updateEditor((current) => ({
      ...current,
      ...buildMemoryOwnerStateFromPreset(
        preset,
        effectiveCurrentWorkspaceMemberId
      ),
    }))
  }

  function leavePage() {
    if (
      dirty &&
      !window.confirm("Descarregar mudanças de memória não guardadas?")
    ) {
      return
    }
    router.push(returnTo)
  }

  async function saveMemory() {
    if (!workspaceId || !editor) return
    if (
      !hasMeaningfulBlocks(editor.contentBlocks) &&
      !editor.textDigest.trim()
    ) {
      toast.error(
        "Adicionar pelo menos um bloco não vazio ou um texto antes de guardar."
      )
      return
    }

    setSaving(true)
    try {
      const payload = buildMemoryPayload(editor)
      const result =
        editor.mode === "create"
          ? await api.createMemory(workspaceId, payload)
          : await api.updateMemory(workspaceId, editor.id!, payload)
      const savedMemory = (result?.memory || result) as Memory

      if (editor.mode === "create") {
        toast.success("Memória criada")
        router.push(
          `/dashboard/memories/${savedMemory.id}?returnTo=${encodeURIComponent(returnTo)}`
        )
        return
      }

      const nextEditor = createEditorStateFromMemory(savedMemory)
      setMemory(savedMemory)
      setEditor(nextEditor)
      setBaselineSignature(serializeEditorState(nextEditor))
      toast.success("Memória atualizada")
    } catch (error) {
      clientLog.error("Failed to save memory:", error)
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu salvar a memória"
      )
    } finally {
      setSaving(false)
    }
  }

  async function deleteMemory() {
    if (!workspaceId || !editor?.id) return
    if (!window.confirm("Eliminar esta memória?")) return

    try {
      await api.deleteMemory(workspaceId, editor.id)
      toast.success("Memória apagada")
      router.push(returnTo)
    } catch (error) {
      clientLog.error("Failed to delete memory:", error)
      toast.error(
        error instanceof Error
          ? error.message
          : "Não conseguiu excluir a memória"
      )
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={leavePage}>
            <ArrowLeft data-icon="inline-start" />
            Voltar
          </Button>
          <div className="flex flex-col gap-1">
            <div className="text-xl font-semibold text-foreground">
              {memoryId ? "Edição Memória" : "Nova Memória"}
            </div>
            <div className="text-sm text-muted-foreground">
              Edite o conteúdo ou mude-o para outro caminho para mudar quem pode
              lê-lo.
            </div>
          </div>
        </div>

        {editor ? (
          <div className="flex items-center gap-2">
            {memoryId ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={deleteMemory}
                disabled={saving}
              >
                <Trash2 data-icon="inline-start" />
                Excluir
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              onClick={saveMemory}
              disabled={saving}
            >
              <Save data-icon="inline-start" />
              {saving ? "Saving..." : "Salvar"}
            </Button>
          </div>
        ) : null}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="px-3 pt-2 pb-6 sm:px-4 sm:pt-3 lg:px-6">
          {loading || !editor ? (
            <Card className="rounded-[28px]">
              <CardContent className="px-6 py-10 text-sm text-muted-foreground">
                A carregar o editor de memória...
              </CardContent>
            </Card>
          ) : (
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as typeof activeTab)}
              className="flex flex-col gap-4"
            >
              <TabsList className="w-full justify-start">
                <TabsTrigger value="content">Conteúdo</TabsTrigger>
                <TabsTrigger value="location">Visibilidade</TabsTrigger>
                <TabsTrigger value="attributes">Atributos</TabsTrigger>
              </TabsList>

              <TabsContent value="content" className="mt-0">
                <Card className="rounded-[28px]">
                  <CardContent>
                    <CanonicalContentEditor
                      workspaceId={workspaceId || null}
                      value={editor.contentBlocks}
                      onChange={(blocks) =>
                        updateEditor((current) => ({
                          ...current,
                          contentBlocks: blocks,
                        }))
                      }
                      label="Editar o conteúdo da memória"
                      description={null}
                      showCount={false}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="location" className="mt-0">
                <Card className="rounded-[28px]">
                  <CardHeader>
                    <CardTitle>Caminho e visibilidade</CardTitle>
                    <CardDescription>
                      Uma memória herda a visibilidade do seu caminho.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-6">
                    <Field>
                      <FieldLabel>Percurso de visibilidade</FieldLabel>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-auto w-full justify-between gap-4 px-4 py-4"
                        onClick={() => setPathPickerOpen(true)}
                      >
                        <div className="min-w-0 text-left">
                          <div className="truncate text-sm font-medium text-foreground">
                            {selectedFolderLabel || "Selecionar um caminho"}
                          </div>
                          <div className="mt-1 truncate text-sm text-muted-foreground">
                            {selectedFolder
                              ? describeFolderVisibility(selectedFolder)
                              : "Selecionar um caminho para definir a visibilidade."}
                          </div>
                        </div>
                        <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
                      </Button>
                      <FieldDescription>
                        Escolha o caminho primeiro. O caminho selecionado é o
                        alcance visível.
                      </FieldDescription>
                    </Field>

                    <Field>
                      <FieldLabel>Caminho selecionado</FieldLabel>
                      <Input
                        value={selectedFolderLabel || "Select a path"}
                        disabled
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Quem sabe ler?</FieldLabel>
                      <Input
                        value={
                          selectedFolder
                            ? describeFolderVisibility(selectedFolder)
                            : "Select a path to define visibility"
                        }
                        disabled
                      />
                      <FieldDescription>
                        Os gerentes do caminho de destino podem editar, mover ou
                        excluir memórias armazenadas lá.
                      </FieldDescription>
                    </Field>
                  </CardContent>
                </Card>

                <MemoryPathPickerDialog
                  open={pathPickerOpen}
                  onOpenChange={setPathPickerOpen}
                  folders={folders}
                  value={selectedFolderId}
                  title="Escolha o caminho de visibilidade"
                  description="O caminho escolhido torna-se a faixa de visibilidade da memória."
                  confirmLabel="Usar este caminho"
                  onConfirm={(folder) => {
                    selectFolder(folder)
                  }}
                />
              </TabsContent>

              <TabsContent value="attributes" className="mt-0">
                <Card className="rounded-[28px]">
                  <CardHeader>
                    <CardTitle>Atributos</CardTitle>
                    <CardDescription>
                      Estes valores afetam o recall e o ciclo de vida da
                      memória.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-6">
                    <Field>
                      <FieldLabel>Digestão de texto</FieldLabel>
                      <Input
                        value={editor.textDigest}
                        onChange={(event) =>
                          updateEditor((current) => ({
                            ...current,
                            textDigest: event.target.value,
                          }))
                        }
                        placeholder="Resumo curto para visualizações de listas"
                      />
                    </Field>

                    <FieldGroup className="md:grid md:grid-cols-2">
                      <Field>
                        <FieldLabel>Categoria</FieldLabel>
                        <Select
                          value={editor.category}
                          onValueChange={(value) =>
                            updateEditor((current) => ({
                              ...current,
                              category: value as typeof current.category,
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="fact">Facto</SelectItem>
                              <SelectItem value="preference">
                                Preferência
                              </SelectItem>
                              <SelectItem value="decision">Decisão</SelectItem>
                              <SelectItem value="relationship">
                                Relação
                              </SelectItem>
                              <SelectItem value="procedure">
                                Procedimento
                              </SelectItem>
                              <SelectItem value="artifact">
                                Artefacto
                              </SelectItem>
                              <SelectItem value="summary">Resumo</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>

                      <Field>
                        <FieldLabel>Estado</FieldLabel>
                        <Select
                          value={editor.state}
                          onValueChange={(value) =>
                            updateEditor((current) => ({
                              ...current,
                              state: value as typeof current.state,
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="active">Ativo</SelectItem>
                              <SelectItem value="superseded">
                                Superados
                              </SelectItem>
                              <SelectItem value="archived">
                                Arquivado
                              </SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    </FieldGroup>

                    <FieldGroup className="md:grid md:grid-cols-2">
                      <Field>
                        <FieldLabel>Importância</FieldLabel>
                        <Input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={String(editor.importance)}
                          onChange={(event) =>
                            updateEditor((current) => ({
                              ...current,
                              importance: Number(event.target.value || 0),
                            }))
                          }
                        />
                      </Field>

                      <Field>
                        <FieldLabel>Confiança</FieldLabel>
                        <Input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={String(editor.confidence)}
                          onChange={(event) =>
                            updateEditor((current) => ({
                              ...current,
                              confidence: Number(event.target.value || 0),
                            }))
                          }
                        />
                      </Field>
                    </FieldGroup>

                    <Field>
                      <FieldLabel>Tags</FieldLabel>
                      <Input
                        value={editor.tags}
                        onChange={(event) =>
                          updateEditor((current) => ({
                            ...current,
                            tags: event.target.value,
                          }))
                        }
                        placeholder="Camaradas, segregadas, etiquetas"
                      />
                    </Field>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
