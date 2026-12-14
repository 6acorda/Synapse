"use client"

import { useEffect, useState } from "react"
import { type Actor, type ActorDoc } from "@synapse/shared"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { api } from "@/lib/api"
import {
  ACTOR_ROLE_OPTIONS,
  VISIBILITY_OPTIONS,
  buildInitialState,
  editableDocToActorDoc,
  isCustomDocKey,
  splitList,
  type ActorFormState,
  type ActorRole,
  type ActorDocVisibility,
  type EditableDoc,
  type UploadedFile,
} from "@/components/actor-editor-model"
import { ActorDocCreateDialog } from "@/components/actor-doc-create-dialog"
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
  FieldContent,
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { resolveFileUrl } from "@/lib/utils"

export function ActorEditorSheet({
  open,
  onOpenChange,
  actor,
  workspaceId,
  parentOptions,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  actor?: Actor | null
  workspaceId: string | null
  parentOptions: Actor[]
  onSaved: (actor: Actor) => void | Promise<void>
}) {
  const [form, setForm] = useState<ActorFormState>(() =>
    buildInitialState(actor)
  )
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [createDocDialogOpen, setCreateDocDialogOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm(buildInitialState(actor))
  }, [actor, open])

  function updateDoc(
    docId: string,
    updater: (doc: EditableDoc) => EditableDoc
  ) {
    setForm((current) => ({
      ...current,
      docs: current.docs.map((doc) => (doc.id === docId ? updater(doc) : doc)),
    }))
  }

  async function handleAvatarUpload(file: File) {
    if (!workspaceId) return
    setAvatarUploading(true)
    try {
      const uploaded = (await api.uploadFile(workspaceId, file)) as UploadedFile
      setForm((current) => ({
        ...current,
        avatarFileId: uploaded.id,
        avatarUrl: resolveFileUrl(uploaded.url || uploaded.fullUrl),
      }))
      toast.success("Avatar carregado")
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Avatar upload falhou"
      )
    } finally {
      setAvatarUploading(false)
    }
  }

  async function saveActor() {
    if (!workspaceId) return
    if (!form.displayName.trim()) {
      toast.error("É necessário o nome da tela")
      return
    }

    const docs = form.docs
      .map(editableDocToActorDoc)
      .filter((doc): doc is ActorDoc => !!doc)

    const payload = {
      displayName: form.displayName.trim(),
      role: form.role,
      title: form.title.trim(),
      avatarFileId: form.avatarFileId,
      parentId: form.parentId || undefined,
      canRepresentUser: form.canRepresentUser,
      docs,
      specialties: splitList(form.specialties),
    }

    setIsSaving(true)
    try {
      const saved = actor
        ? ((await api.updateActor(workspaceId, actor.id, payload)) as Actor)
        : ((await api.createActor(workspaceId, payload)) as Actor)

      toast.success(actor ? "Actor atualizado" : "Ator criado")
      await onSaved(saved)
      onOpenChange(false)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não conseguiu salvar o ator"
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full p-0 sm:max-w-4xl">
        <SheetHeader className="border-b border-border">
          <SheetTitle>
            {actor ? `Edição ${actor.displayName}` : "Criar ator"}
          </SheetTitle>
          <SheetDescription>
            Define o ator como uma pessoa com campos de autoridade estruturados
            e documentos narrativos editáveis.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="flex flex-col gap-6 p-6">
            <Card>
              <CardHeader>
                <CardTitle>Identidade central</CardTitle>
                <CardDescription>
                  Estes campos estruturados impulsionam roteamento, hierarquia e
                  comportamento consciente de permissão.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="actor-name">
                      Nome de exibição
                    </FieldLabel>
                    <Input
                      id="actor-name"
                      value={form.displayName}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          displayName: event.target.value,
                        }))
                      }
                      placeholder="Alice"
                    />
                  </Field>

                  <FieldGroup className="md:grid md:grid-cols-2 md:gap-4">
                    <Field>
                      <FieldLabel>Função</FieldLabel>
                      <Select
                        value={form.role}
                        onValueChange={(value) =>
                          setForm((current) => ({
                            ...current,
                            role: value as ActorRole,
                          }))
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Selecionar um papel" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {ACTOR_ROLE_OPTIONS.map((role) => (
                              <SelectItem key={role} value={role}>
                                {role.replace(/_/g, " ")}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="actor-title">Título</FieldLabel>
                      <Input
                        id="actor-title"
                        value={form.title}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            title: event.target.value,
                          }))
                        }
                        placeholder="Investigador principal"
                      />
                    </Field>
                  </FieldGroup>

                  <FieldGroup className="md:grid md:grid-cols-2 md:gap-4">
                    <Field>
                      <FieldLabel>Relatórios a</FieldLabel>
                      <Select
                        value={form.parentId || "none"}
                        onValueChange={(value) =>
                          setForm((current) => ({
                            ...current,
                            parentId: value === "none" ? null : value,
                          }))
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Sem responsável" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="none">
                              Sem responsável
                            </SelectItem>
                            {parentOptions
                              .filter((option) => option.id !== actor?.id)
                              .map((option) => (
                                <SelectItem key={option.id} value={option.id}>
                                  {option.displayName} ·{" "}
                                  {option.definition.title ||
                                    option.definition.role}
                                </SelectItem>
                              ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>

                    <Field
                      orientation="horizontal"
                      className="items-start rounded-2xl border border-border p-4"
                    >
                      <FieldContent>
                        <FieldLabel htmlFor="represent-user">
                          Pode representar usuário
                        </FieldLabel>
                        <FieldDescription>
                          O sistema de permissão ainda decide o que é realmente
                          permitido no tempo de execução.
                        </FieldDescription>
                      </FieldContent>
                      <Switch
                        id="represent-user"
                        checked={form.canRepresentUser}
                        onCheckedChange={(checked) =>
                          setForm((current) => ({
                            ...current,
                            canRepresentUser: checked,
                          }))
                        }
                      />
                    </Field>
                  </FieldGroup>

                  <Field>
                    <FieldLabel htmlFor="actor-avatar">
                      Arquivo Avatar
                    </FieldLabel>
                    <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-border p-4">
                      {form.avatarUrl ? (
                        <img
                          src={resolveFileUrl(form.avatarUrl)}
                          alt={form.displayName || "Avatar de ator"}
                          className="size-20 rounded-2xl object-cover"
                        />
                      ) : (
                        <div className="flex size-20 items-center justify-center rounded-2xl bg-muted text-xs text-muted-foreground">
                          Não há avatar.
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-3">
                        <Input
                          id="actor-avatar"
                          type="file"
                          accept="image/*"
                          onChange={(event) => {
                            const file = event.target.files?.[0]
                            if (file) {
                              void handleAvatarUpload(file)
                            }
                            event.target.value = ""
                          }}
                        />
                        {avatarUploading ? (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Loader2 className="size-4 animate-spin" />
                            Carregar avatar...
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </Field>
                </FieldGroup>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Especialidades</CardTitle>
                <CardDescription>
                  As especialidades estruturadas permanecem legíveis por
                  máquina.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Field>
                  <FieldLabel htmlFor="actor-specialties">
                    Especialidades
                  </FieldLabel>
                  <Textarea
                    id="actor-specialties"
                    value={form.specialties}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        specialties: event.target.value,
                      }))
                    }
                    placeholder="código.revisão, investigação, incidente.resposta"
                    rows={3}
                  />
                  <FieldDescription>
                    Comma ou linha nova separada.
                  </FieldDescription>
                </Field>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle>Documentos de perfil</CardTitle>
                  <CardDescription>
                    Somente os documentos existentes são listados aqui. Adicione
                    seções padrão ou personalizadas explicitamente quando
                    necessário.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateDocDialogOpen(true)}
                >
                  <Plus data-icon="inline-start" />
                  Adicionar doc
                </Button>
              </CardHeader>
              <CardContent>
                {form.docs.length > 0 ? (
                  <div className="flex flex-col gap-4">
                    {form.docs.map((doc) => (
                      <Card key={doc.id}>
                        <CardHeader>
                          <CardTitle className="text-sm">{doc.title}</CardTitle>
                          <CardDescription>{doc.description}</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                          <FieldGroup className="md:grid md:grid-cols-[minmax(0,1fr)_140px_120px] md:gap-4">
                            <Field>
                              <FieldLabel>Título da secção</FieldLabel>
                              <Input
                                value={doc.title}
                                onChange={(event) =>
                                  updateDoc(doc.id, (current) => ({
                                    ...current,
                                    title: event.target.value,
                                  }))
                                }
                              />
                            </Field>

                            <Field>
                              <FieldLabel>Visibilidade</FieldLabel>
                              <Select
                                value={doc.visibility}
                                onValueChange={(value) =>
                                  updateDoc(doc.id, (current) => ({
                                    ...current,
                                    visibility: value as ActorDocVisibility,
                                  }))
                                }
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {VISIBILITY_OPTIONS.map((option) => (
                                      <SelectItem
                                        key={option.value}
                                        value={option.value}
                                      >
                                        {option.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </Field>

                            <Field>
                              <FieldLabel>Prioridade</FieldLabel>
                              <Input
                                type="number"
                                value={String(doc.priority)}
                                onChange={(event) =>
                                  updateDoc(doc.id, (current) => ({
                                    ...current,
                                    priority: Number(event.target.value || 0),
                                  }))
                                }
                              />
                            </Field>
                          </FieldGroup>

                          <CanonicalContentEditor
                            workspaceId={workspaceId}
                            value={doc.content}
                            onChange={(blocks) =>
                              updateDoc(doc.id, (current) => ({
                                ...current,
                                content: blocks,
                              }))
                            }
                            placeholder="Escreva este ator da maneira que descreveria uma pessoa real."
                          />

                          {isCustomDocKey(doc.key) ? (
                            <div>
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() =>
                                  setForm((current) => ({
                                    ...current,
                                    docs: current.docs.filter(
                                      (item) => item.id !== doc.id
                                    ),
                                  }))
                                }
                              >
                                <Trash2 data-icon="inline-start" />
                                Remover a seção personalizada
                              </Button>
                            </div>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-3xl border border-dashed border-border p-6 text-sm text-muted-foreground">
                    Ainda não há documentos, adicione um documento padrão ou uma
                    seção personalizada para começar a definir este ator.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </ScrollArea>

        <SheetFooter className="border-t border-border">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void saveActor()}
            disabled={isSaving || avatarUploading}
          >
            {isSaving ? (
              <Loader2 className="animate-spin" data-icon="inline-start" />
            ) : null}
            {actor ? "Salva o ator" : "Criar ator"}
          </Button>
        </SheetFooter>
      </SheetContent>

      <ActorDocCreateDialog
        open={createDocDialogOpen}
        onOpenChange={setCreateDocDialogOpen}
        docs={form.docs}
        onCreate={(doc) =>
          setForm((current) => ({
            ...current,
            docs: [...current.docs, doc].sort((left, right) => {
              if (right.priority !== left.priority)
                return right.priority - left.priority
              return left.title.localeCompare(right.title)
            }),
          }))
        }
      />
    </Sheet>
  )
}
