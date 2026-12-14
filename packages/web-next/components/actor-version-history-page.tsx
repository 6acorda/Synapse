"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import {
  extractText,
  textBlocks,
  type Actor,
  type ActorVersion,
} from "@synapse/shared"
import { ArrowLeft, Bot, Loader2, PencilLine } from "lucide-react"
import { toast } from "sonner"

import { useWorkspace } from "@/app/dashboard/workspace-provider"
import {
  actorSummary,
  formatDate,
  titleCase,
} from "@/components/actor-editor-model"
import { CanonicalContentRenderer } from "@/components/canonical-content-renderer"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { api } from "@/lib/api"
import { resolveFileUrl } from "@/lib/utils"

import { createLogger } from "@/lib/client-logger"

const clientLog = createLogger("web.components.actor-version-history-page")

function buildHistoryHref(actorId: string, version: number) {
  return `/dashboard/actors/${actorId}/history?version=${version}`
}

function VersionListItem({
  version,
  active,
  currentVersion,
  onSelect,
}: {
  version: ActorVersion
  active: boolean
  currentVersion: number
  onSelect: () => void
}) {
  const summary = version.delta?.summary?.length
    ? extractText(version.delta.summary).replace(/\s+/g, " ").trim()
    : "Initial actor definition."

  return (
    <button
      onClick={onSelect}
      className={`w-full rounded-3xl border px-4 py-3 text-left transition-colors ${
        active
          ? "border-primary bg-accent"
          : "border-transparent hover:bg-accent/60"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-sm font-medium text-foreground">
              v{version.version}
            </div>
            {version.version === currentVersion ? (
              <Badge variant="secondary">corrente</Badge>
            ) : null}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {formatDate(version.createdAt)}
          </div>
          <div className="mt-2 line-clamp-2 text-sm text-muted-foreground">
            {summary || "Sem resumo."}
          </div>
        </div>
      </div>
    </button>
  )
}

export function ActorVersionHistoryPage({ actorId }: { actorId: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { workspaceId } = useWorkspace()

  const [actor, setActor] = useState<Actor | null>(null)
  const [versions, setVersions] = useState<ActorVersion[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!workspaceId) return
    const currentWorkspaceId = workspaceId
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const [actorResponse, versionResponse] = await Promise.all([
          api.getActor(currentWorkspaceId, actorId),
          api.getActorVersions(currentWorkspaceId, actorId),
        ])
        if (cancelled) return
        setActor(actorResponse as Actor)
        setVersions(
          Array.isArray(versionResponse)
            ? (versionResponse as ActorVersion[])
            : []
        )
      } catch (error) {
        clientLog.error("Failed to load actor history:", error)
        if (!cancelled) {
          toast.error(
            error instanceof Error
              ? error.message
              : "Não conseguiu carregar histórico de atores"
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [actorId, workspaceId])

  const selectedVersion = useMemo(() => {
    if (versions.length === 0) return null
    const requested = Number(searchParams.get("version"))
    return (
      versions.find((version) => version.version === requested) || versions[0]
    )
  }, [searchParams, versions])

  const selectedFieldChanges = useMemo(
    () =>
      selectedVersion?.delta?.changes?.filter(
        (change) => change.kind === "field"
      ) || [],
    [selectedVersion]
  )

  const selectedDocChanges = useMemo(
    () =>
      selectedVersion?.delta?.changes?.filter(
        (change) => change.kind === "doc"
      ) || [],
    [selectedVersion]
  )

  useEffect(() => {
    if (!selectedVersion || searchParams.get("version")) return
    router.replace(buildHistoryHref(actorId, selectedVersion.version))
  }, [actorId, router, searchParams, selectedVersion])

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />A história dos atores...
        </div>
      </div>
    )
  }

  if (!actor) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Card className="max-w-lg">
          <CardHeader>
            <CardTitle>Ator não encontrado</CardTitle>
            <CardDescription>
              Este ator não está disponível no espaço de trabalho atual.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/dashboard/contacts">
                <ArrowLeft data-icon="inline-start" />
                Voltamos aos contactos
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <div className="flex min-h-0 w-[360px] shrink-0 flex-col border-r border-border bg-muted/20">
        <div className="border-b border-border px-4 py-4">
          <div className="flex items-start gap-3 rounded-[28px] border border-border bg-background p-4">
            <Avatar className="size-14 rounded-3xl">
              <AvatarImage
                src={resolveFileUrl(actor.avatarUrl) || undefined}
                alt={actor.displayName}
              />
              <AvatarFallback className="rounded-3xl bg-primary/10 text-primary">
                <Bot className="size-6" />
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold text-foreground">
                {actor.displayName}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                {actor.definition.title || titleCase(actor.definition.role)}
              </div>
              <div className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                {actorSummary(actor)}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/dashboard/actors/${actor.id}/edit`}>
                <PencilLine data-icon="inline-start" />
                Edição de ator
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/contacts">
                <ArrowLeft data-icon="inline-start" />
                Voltar
              </Link>
            </Button>
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1 p-3">
          <div className="flex flex-col gap-2">
            <div className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Versões
            </div>
            {versions.length > 0 ? (
              versions.map((version) => (
                <VersionListItem
                  key={version.id}
                  version={version}
                  active={selectedVersion?.id === version.id}
                  currentVersion={actor.currentVersion}
                  onSelect={() =>
                    router.replace(buildHistoryHref(actor.id, version.version))
                  }
                />
              ))
            ) : (
              <p className="px-1 text-sm text-muted-foreground">
                Ainda não há histórico de versões.
              </p>
            )}
          </div>
        </ScrollArea>
      </div>

      <div className="min-w-0 flex-1 bg-background">
        <div className="flex h-full flex-col">
          <div className="border-b border-border px-6 py-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold text-foreground">
                    {selectedVersion
                      ? `Versão ${selectedVersion.version}`
                      : "História da versão"}
                  </h1>
                  {selectedVersion ? (
                    <Badge variant="outline">
                      {formatDate(selectedVersion.createdAt)}
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {selectedVersion
                    ? "Impressão à direita é a definição exata de ator armazenada para essa versão."
                    : "Selecione uma versão da esquerda para inspecionar as alterações gravadas."}
                </p>
              </div>
            </div>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col gap-4 p-6">
              {selectedVersion ? (
                <>
                  <Card>
                    <CardHeader>
                      <CardTitle>Resumo da alteração</CardTitle>
                      <CardDescription>
                        Compact/provider pode utilizar este resumo e delta para
                        decidir como representar a evolução dos atores.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-5">
                      <CanonicalContentRenderer
                        blocks={
                          selectedVersion.delta?.summary ||
                          textBlocks("Initial actor definition.")
                        }
                        emptyText="No summary was recorded for this version."
                      />

                      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                        <div className="rounded-[28px] border border-border bg-muted/20 p-5">
                          <div className="text-sm font-medium text-foreground">
                            Mudanças nos campos
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {selectedFieldChanges.length ? (
                              selectedFieldChanges.map((change) => (
                                <Badge key={change.field} variant="outline">
                                  {change.field}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                Nenhuma alteração estruturada de campo.
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="rounded-[28px] border border-border bg-muted/20 p-5">
                          <div className="text-sm font-medium text-foreground">
                            Documentação alterada
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {selectedDocChanges.length ? (
                              selectedDocChanges.map((doc) => (
                                <Badge
                                  key={`${selectedVersion.id}:${doc.docId}`}
                                  variant="outline"
                                >
                                  {doc.title} · {doc.changeType}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                Nenhuma diferença documental registrada.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {selectedDocChanges.length ? (
                    <Card>
                      <CardHeader>
                        <CardTitle>Edições de nível doc</CardTitle>
                        <CardDescription>
                          Cada documento alterado mantém um resumo compacto e
                          diferença de nível de campo.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-4">
                        {selectedDocChanges.map((doc) => (
                          <div
                            key={`${selectedVersion.id}:${doc.docId}`}
                            className="rounded-[28px] border border-border p-5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="font-medium text-foreground">
                                {doc.title}
                              </div>
                              <Badge variant="outline">{doc.changeType}</Badge>
                              <Badge variant="outline">
                                {doc.visibility.replace(/_/g, " ")}
                              </Badge>
                            </div>
                            <div className="mt-4">
                              <CanonicalContentRenderer
                                blocks={doc.summary}
                                emptyText="No summary for this doc change."
                              />
                            </div>
                            <div className="mt-5 rounded-3xl border border-border bg-muted/20 p-4">
                              <div className="mb-3 text-sm font-medium text-foreground">
                                Mudanças de campo
                              </div>
                              {doc.fieldChanges?.length ? (
                                <div className="flex flex-col gap-3">
                                  {doc.fieldChanges.map((change, index) => (
                                    <div
                                      key={`${doc.docId}:${change.field}:${index}`}
                                      className="rounded-2xl border border-border/60 bg-background/80 p-3"
                                    >
                                      <div className="text-sm font-medium text-foreground">
                                        {change.field}
                                      </div>
                                      {typeof change.before !== "undefined" ||
                                      typeof change.after !== "undefined" ? (
                                        <div className="mt-1 text-sm text-muted-foreground">
                                          {`${String(change.before ?? "empty")} -> ${String(change.after ?? "empty")}`}
                                        </div>
                                      ) : null}
                                      {change.beforeSummaryText ||
                                      change.afterSummaryText ? (
                                        <div className="mt-2 text-sm text-muted-foreground">
                                          {[
                                            change.beforeSummaryText
                                              ? `Before: ${change.beforeSummaryText}`
                                              : null,
                                            change.afterSummaryText
                                              ? `After: ${change.afterSummaryText}`
                                              : null,
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        </div>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-sm text-muted-foreground">
                                  Nenhum detalhe de nível de campo registrado
                                  para esta alteração do documento.
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  ) : null}

                  <Card>
                    <CardHeader>
                      <CardTitle>Impressão</CardTitle>
                      <CardDescription>
                        A definição de ator armazenada para esta versão exata.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                        <div className="rounded-[28px] border border-border bg-muted/20 p-5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="secondary">
                              {titleCase(selectedVersion.snapshot.role)}
                            </Badge>
                            {selectedVersion.snapshot.canRepresentUser ? (
                              <Badge variant="outline">
                                Pode representar usuário
                              </Badge>
                            ) : null}
                          </div>
                          <div className="mt-4 space-y-3 text-sm">
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-muted-foreground">
                                Nome
                              </span>
                              <span className="font-medium text-foreground">
                                {selectedVersion.snapshot.displayName}
                              </span>
                            </div>
                            <Separator />
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-muted-foreground">
                                Título
                              </span>
                              <span className="font-medium text-foreground">
                                {selectedVersion.snapshot.title ||
                                  "Não definido"}
                              </span>
                            </div>
                            <Separator />
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-muted-foreground">
                                Especialidades
                              </span>
                              <span className="font-medium text-foreground">
                                {selectedVersion.snapshot.specialties.length ||
                                  "Sem especialidades estruturadas"}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-[28px] border border-border bg-muted/20 p-5">
                          <div className="text-sm font-medium text-foreground">
                            Documentários narrativos
                          </div>
                          <div className="mt-3 text-sm text-muted-foreground">
                            {selectedVersion.snapshot.docs.length} secções
                            armazenadas neste instantâneo.
                          </div>
                        </div>
                      </div>

                      {selectedVersion.snapshot.docs.length > 0 ? (
                        selectedVersion.snapshot.docs
                          .slice()
                          .sort((left, right) => right.priority - left.priority)
                          .map((doc) => (
                            <div
                              key={`${selectedVersion.id}:${doc.id}`}
                              className="rounded-[28px] border border-border p-5"
                            >
                              <div className="mb-4 flex flex-wrap items-center gap-2">
                                <div className="font-medium text-foreground">
                                  {doc.title}
                                </div>
                                <Badge variant="outline">
                                  {doc.visibility.replace(/_/g, " ")}
                                </Badge>
                              </div>
                              <CanonicalContentRenderer
                                blocks={doc.content}
                                emptyText="No content in this section."
                              />
                            </div>
                          ))
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Nenhum documento foi armazenado nesta versão.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </>
              ) : (
                <Card>
                  <CardHeader>
                    <CardTitle>Nenhuma versão selecionada</CardTitle>
                    <CardDescription>
                      Selecione uma versão da esquerda para inspecioná-la.
                    </CardDescription>
                  </CardHeader>
                </Card>
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  )
}
