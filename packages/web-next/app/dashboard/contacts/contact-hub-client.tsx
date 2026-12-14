"use client"

import { startTransition, useEffect, useMemo, useState } from "react"
import {
  buildMobileScanUrl,
  CONTACT_DIRECT_STATE,
  CONTACT_HUB_KIND,
  CONTACT_TARGET_TYPE,
  DIRECT_CONVERSATION_OPEN_STATUS,
  IDENTITY_SEARCH_MATCH_STATE,
  RELATIONSHIP_APPROVAL_MODE,
} from "@synapse/shared"
import QRCode from "qrcode"
import { useRouter } from "next/navigation"
import { Bot, Cpu, Inbox, MessageCircle, RefreshCcw, Users } from "lucide-react"

import { useWorkspace } from "../workspace-provider"
import type {
  ActorAccessRequestListResponse,
  ContactHubDetailResponse,
  ContactHubEntryView,
  ContactHubResponse,
  FriendRequestListResponse,
  IdentitySearchResponse,
  RemoteAgentAccessRequestListResponse,
  RelationshipProfileView,
} from "@/lib/api"
import { api } from "@/lib/api"
import { resolveFileUrl } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"

import { createLogger } from "@/lib/client-logger"

const clientLog = createLogger("web.dashboard.contacts.contact-hub-client")

type ConversationSummaryLike = {
  id: string
  title: string
  avatarUrl?: string
  lastMessage?: {
    content: string
  }
  presentation?: {
    title?: string
    avatarUrl?: string
  }
}

function ContactAvatar({ entry }: { entry: ContactHubEntryView }) {
  return (
    <Avatar className="size-10 rounded-2xl">
      <AvatarImage
        src={resolveFileUrl(entry.avatarUrl) || undefined}
        alt={entry.title}
      />
      <AvatarFallback className="rounded-2xl">
        {entry.targetType === CONTACT_TARGET_TYPE.ACTOR ? (
          <Cpu className="size-4" />
        ) : entry.targetType === CONTACT_TARGET_TYPE.REMOTE_AGENT ? (
          <Bot className="size-4" />
        ) : (
          entry.title.slice(0, 1).toUpperCase()
        )}
      </AvatarFallback>
    </Avatar>
  )
}

function GroupAvatar({
  conversation,
}: {
  conversation: ConversationSummaryLike
}) {
  const title = conversation.presentation?.title || conversation.title
  const avatarUrl =
    conversation.presentation?.avatarUrl || conversation.avatarUrl
  return (
    <Avatar className="size-10 rounded-2xl">
      <AvatarImage src={resolveFileUrl(avatarUrl) || undefined} alt={title} />
      <AvatarFallback className="rounded-2xl">
        <Users className="size-4" />
      </AvatarFallback>
    </Avatar>
  )
}

function filterEntry(entry: ContactHubEntryView, query: string) {
  if (!query) return true
  return [
    entry.title,
    entry.subtitle,
    entry.workspace.name,
    entry.relationLabel,
  ]
    .join(" ")
    .toLowerCase()
    .includes(query)
}

function filterConversation(
  conversation: ConversationSummaryLike,
  query: string
) {
  if (!query) return true
  return [
    conversation.title,
    conversation.presentation?.title,
    conversation.lastMessage?.content,
  ]
    .join(" ")
    .toLowerCase()
    .includes(query)
}

function toggleApprovalMode(current: RelationshipProfileView["approvalMode"]) {
  return current === RELATIONSHIP_APPROVAL_MODE.AUTO
    ? RELATIONSHIP_APPROVAL_MODE.MANUAL
    : RELATIONSHIP_APPROVAL_MODE.AUTO
}

function getIdentityMatchStateLabel(
  state: IdentitySearchResponse["matches"][number]["state"]
) {
  switch (state) {
    case IDENTITY_SEARCH_MATCH_STATE.SAME_WORKSPACE_MEMBER:
      return "Membro do mesmo espaço de trabalho"
    case IDENTITY_SEARCH_MATCH_STATE.FRIEND:
      return "Já é um contato"
    case IDENTITY_SEARCH_MATCH_STATE.AVAILABLE:
      return "Disponível para mensagem direta"
    case IDENTITY_SEARCH_MATCH_STATE.APPROVAL_REQUIRED:
      return "Aprovação necessária"
    case IDENTITY_SEARCH_MATCH_STATE.PENDING_APPROVAL:
      return "Aguardando aprovação"
    case IDENTITY_SEARCH_MATCH_STATE.EXISTING:
      return "Já conectado"
    case IDENTITY_SEARCH_MATCH_STATE.PENDING_REQUEST:
      return "Solicitação de contato pendente"
    default:
      return "Pode enviar uma solicitação de conexão"
  }
}

function isPendingIdentityMatchState(
  state: IdentitySearchResponse["matches"][number]["state"]
) {
  return (
    state === IDENTITY_SEARCH_MATCH_STATE.PENDING_REQUEST ||
    state === IDENTITY_SEARCH_MATCH_STATE.PENDING_APPROVAL
  )
}

function canOpenIdentityMatch(
  state: IdentitySearchResponse["matches"][number]["state"]
) {
  return (
    state === IDENTITY_SEARCH_MATCH_STATE.SAME_WORKSPACE_MEMBER ||
    state === IDENTITY_SEARCH_MATCH_STATE.FRIEND ||
    state === IDENTITY_SEARCH_MATCH_STATE.AVAILABLE ||
    state === IDENTITY_SEARCH_MATCH_STATE.EXISTING
  )
}

function statusBadge(entry: ContactHubEntryView) {
  switch (entry.directState.status) {
    case CONTACT_DIRECT_STATE.EXISTING:
      return <Badge variant="secondary">DM existente</Badge>
    case CONTACT_DIRECT_STATE.PENDING_APPROVAL:
      return <Badge variant="outline">Aprovação pendente</Badge>
    case CONTACT_DIRECT_STATE.APPROVAL_REQUIRED:
      return <Badge variant="outline">Aprovação necessária</Badge>
    default:
      return <Badge variant="outline">{entry.relationLabel}</Badge>
  }
}

export function ContactHubClient() {
  const router = useRouter()
  const { workspaceId } = useWorkspace()
  const [hub, setHub] = useState<ContactHubResponse | null>(null)
  const [detail, setDetail] = useState<ContactHubDetailResponse | null>(null)
  const [selectedEntry, setSelectedEntry] =
    useState<ContactHubEntryView | null>(null)
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [myProfile, setMyProfile] = useState<RelationshipProfileView | null>(
    null
  )
  const [friendIdProfile, setFriendIdProfile] =
    useState<RelationshipProfileView | null>(null)
  const [friendIdDraft, setFriendIdDraft] = useState("")
  const [friendIdQuery, setFriendIdQuery] = useState("")
  const [friendIdResults, setFriendIdResults] =
    useState<IdentitySearchResponse | null>(null)
  const [friendRequests, setFriendRequests] =
    useState<FriendRequestListResponse | null>(null)
  const [actorAccessRequests, setActorAccessRequests] =
    useState<ActorAccessRequestListResponse | null>(null)
  const [remoteAgentAccessRequests, setRemoteAgentAccessRequests] =
    useState<RemoteAgentAccessRequestListResponse | null>(null)
  const [selectedActorProfile, setSelectedActorProfile] =
    useState<RelationshipProfileView | null>(null)
  const [selectedRemoteAgentProfile, setSelectedRemoteAgentProfile] =
    useState<RelationshipProfileView | null>(null)
  const [myQrImage, setMyQrImage] = useState<string | null>(null)
  const [actorQrImage, setActorQrImage] = useState<string | null>(null)
  const [remoteAgentQrImage, setRemoteAgentQrImage] = useState<string | null>(
    null
  )
  const [submittingRequestId, setSubmittingRequestId] = useState<string | null>(
    null
  )
  const [submittingSearchProfileId, setSubmittingSearchProfileId] = useState<
    string | null
  >(null)
  const [savingFriendId, setSavingFriendId] = useState(false)
  const [searchingFriendId, setSearchingFriendId] = useState(false)

  async function loadHub(nextSelected?: ContactHubEntryView | null) {
    if (!workspaceId) return
    setRefreshing(true)
    try {
      const [
        hubResponse,
        profileResponse,
        friendRequestResponse,
        actorAccessResponse,
        remoteAgentAccessResponse,
      ] = await Promise.all([
        api.getContactHub(workspaceId),
        api.getMyRelationshipProfile(workspaceId),
        api.getFriendRequests(workspaceId),
        api.getActorAccessRequests(workspaceId),
        api.getRemoteAgentAccessRequests(workspaceId),
      ])
      setHub(hubResponse)
      setMyProfile(profileResponse)
      setFriendIdProfile(profileResponse)
      setFriendIdDraft(profileResponse.identityId)
      setFriendRequests(friendRequestResponse)
      setActorAccessRequests(actorAccessResponse)
      setRemoteAgentAccessRequests(remoteAgentAccessResponse)

      const selected =
        nextSelected ||
        selectedEntry ||
        hubResponse.workspaceActors[0] ||
        hubResponse.workspaceRemoteAgents[0] ||
        hubResponse.workspaceMembers[0] ||
        hubResponse.friends[0] ||
        null

      setSelectedEntry(selected)
      if (selected) {
        const nextDetail = await api.getContactHubDetail(
          workspaceId,
          selected.kind,
          selected.id
        )
        setDetail(nextDetail)
      } else {
        setDetail(null)
      }
    } catch (error) {
      clientLog.error("Failed to load contact hub:", error)
      toast.error(
        error instanceof Error ? error.message : "Falha ao carregar contatos"
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  async function handleSaveFriendId() {
    if (!workspaceId || !friendIdProfile) return
    setSavingFriendId(true)
    try {
      const nextProfile = await api.updateMyRelationshipProfile(workspaceId, {
        approvalMode: friendIdProfile.approvalMode,
        identityId: friendIdDraft,
        identitySearchEnabled: friendIdProfile.identitySearchEnabled,
      })
      setFriendIdProfile(nextProfile)
      setMyProfile(nextProfile)
      setFriendIdDraft(nextProfile.identityId)
      toast.success(
        `ID de identidade atualizado para ${nextProfile.identityId}.`
      )
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falha ao atualizar ID de identidade"
      )
    } finally {
      setSavingFriendId(false)
    }
  }

  async function handleToggleFriendIdSearch() {
    if (!workspaceId || !friendIdProfile) return
    setSavingFriendId(true)
    try {
      const nextProfile = await api.updateMyRelationshipProfile(workspaceId, {
        approvalMode: friendIdProfile.approvalMode,
        identityId: friendIdProfile.identityId,
        identitySearchEnabled: !friendIdProfile.identitySearchEnabled,
      })
      setFriendIdProfile(nextProfile)
      setMyProfile(nextProfile)
      setFriendIdDraft(nextProfile.identityId)
      toast.success(
        nextProfile.identitySearchEnabled
          ? "Pesquisa de identidade agora está habilitada."
          : "Pesquisa de identidade agora está desabilitada."
      )
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falha ao atualizar visibilidade de pesquisa"
      )
    } finally {
      setSavingFriendId(false)
    }
  }

  async function handleSearchFriendId() {
    if (!workspaceId) return
    setSearchingFriendId(true)
    try {
      const result = await api.searchIdentity(workspaceId, friendIdQuery)
      setFriendIdResults(result)
      if (result.outcome === "self") {
        toast.message("Isso é sua identidade atual do espaço de trabalho.")
      } else if (result.outcome === "invalid") {
        toast.error(
          "Os IDs de identidade devem ter entre 4 e 32 caracteres usando letras, números, ponto, sublinhado ou hífen."
        )
      } else if (result.outcome === "not_found") {
        toast.message(
          "Nenhuma identidade pesquisável correspondente a esse ID foi encontrada."
        )
      } else if (result.outcome === "found" && result.matches.length > 1) {
        toast.message(
          "Esta conta pode ser adicionada como múltiplas identidades do espaço de trabalho. Escolha a correta."
        )
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falha na pesquisa de identidade"
      )
    } finally {
      setSearchingFriendId(false)
    }
  }

  async function handleFriendIdMatchAction(
    match: NonNullable<IdentitySearchResponse["matches"]>[number]
  ) {
    if (!workspaceId) return

    if (match.contact) {
      const opened = await api.openDirectConversation(workspaceId, {
        contactKind: match.contact.kind,
        contactId: match.contact.id,
      })
      if (opened.conversationId) {
        startTransition(() => {
          router.push(`/dashboard/chat?conversation=${opened.conversationId}`)
        })
      }
      return
    }

    if (match.state !== IDENTITY_SEARCH_MATCH_STATE.REQUESTABLE) return

    setSubmittingSearchProfileId(match.profileId)
    try {
      const result = await api.requestRelationshipByIdentityProfile(
        workspaceId,
        match.profileId
      )
      toast.message(
        result.outcome === "friend_request_created"
          ? "Solicitação de relacionamento criada."
          : result.outcome === "friend_request_pending"
            ? "A solicitação de relacionamento já está pendente."
            : result.outcome === "friend_active"
              ? "Você já está conectado."
              : result.outcome === "remote_agent_access_request_created"
                ? "Solicitação de acesso ao agente remoto criada."
                : result.outcome === "remote_agent_access_pending"
                  ? "A solicitação de acesso ao agente remoto já está pendente."
                  : result.outcome === "remote_agent_access_granted"
                    ? "Acesso ao agente remoto concedido."
                    : "Solicitação enviada."
      )
      await loadHub(selectedEntry)
      if (friendIdQuery.trim()) {
        const refreshed = await api.searchIdentity(workspaceId, friendIdQuery)
        setFriendIdResults(refreshed)
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Falha na criação do relacionamento"
      )
    } finally {
      setSubmittingSearchProfileId(null)
    }
  }

  useEffect(() => {
    void loadHub(null)
  }, [workspaceId])

  useEffect(() => {
    if (!myProfile?.qrToken) {
      setMyQrImage(null)
      return
    }
    void QRCode.toDataURL(
      buildMobileScanUrl({
        origin: window.location.origin,
        kind: "relationship",
        token: myProfile.qrToken,
      }),
      {
        width: 220,
        margin: 1,
      }
    ).then(setMyQrImage)
  }, [myProfile?.qrToken])

  useEffect(() => {
    if (
      !workspaceId ||
      selectedEntry?.kind !== "workspace-actor" ||
      !selectedEntry.actorId
    ) {
      setSelectedActorProfile(null)
      setActorQrImage(null)
      return
    }

    let active = true
    void api
      .getActorRelationshipProfile(workspaceId, selectedEntry.actorId)
      .then(async (profile) => {
        if (!active) return
        setSelectedActorProfile(profile)
        if (profile.qrToken) {
          const image = await QRCode.toDataURL(
            buildMobileScanUrl({
              origin: window.location.origin,
              kind: "relationship",
              token: profile.qrToken,
            }),
            { width: 220, margin: 1 }
          )
          if (active) {
            setActorQrImage(image)
          }
        }
      })
      .catch(() => {
        if (!active) return
        setSelectedActorProfile(null)
        setActorQrImage(null)
      })

    return () => {
      active = false
    }
  }, [selectedEntry?.actorId, selectedEntry?.kind, workspaceId])

  useEffect(() => {
    if (
      !workspaceId ||
      selectedEntry?.kind !== "workspace-remote-agent" ||
      !selectedEntry.remoteAgentId
    ) {
      setSelectedRemoteAgentProfile(null)
      setRemoteAgentQrImage(null)
      return
    }

    let active = true
    void api
      .getRemoteAgentRelationshipProfile(
        workspaceId,
        selectedEntry.remoteAgentId
      )
      .then(async (profile) => {
        if (!active) return
        setSelectedRemoteAgentProfile(profile)
        if (profile.qrToken) {
          const image = await QRCode.toDataURL(
            buildMobileScanUrl({
              origin: window.location.origin,
              kind: "relationship",
              token: profile.qrToken,
            }),
            { width: 220, margin: 1 }
          )
          if (active) {
            setRemoteAgentQrImage(image)
          }
        }
      })
      .catch(() => {
        if (!active) return
        setSelectedRemoteAgentProfile(null)
        setRemoteAgentQrImage(null)
      })

    return () => {
      active = false
    }
  }, [selectedEntry?.kind, selectedEntry?.remoteAgentId, workspaceId])

  async function handleSelectEntry(entry: ContactHubEntryView) {
    if (!workspaceId) return
    setSelectedEntry(entry)
    try {
      const nextDetail = await api.getContactHubDetail(
        workspaceId,
        entry.kind,
        entry.id
      )
      setDetail(nextDetail)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Falha ao carregar o contato"
      )
    }
  }

  async function handleOpenDirect(entry: ContactHubEntryView) {
    if (!workspaceId) return
    if (
      entry.directState.status === CONTACT_DIRECT_STATE.EXISTING &&
      entry.directState.conversationId
    ) {
      startTransition(() => {
        router.push(
          `/dashboard/chat?conversation=${entry.directState.conversationId}`
        )
      })
      return
    }

    const result = await api.openDirectConversation(workspaceId, {
      contactKind: entry.kind,
      contactId: entry.id,
    })
    if (result.status === DIRECT_CONVERSATION_OPEN_STATUS.PENDING_APPROVAL) {
      toast.message(
        "Solicitação enviada. Aguarde a aprovação antes de iniciar uma DM."
      )
      await loadHub(entry)
      return
    }
    if (result.conversationId) {
      startTransition(() => {
        router.push(`/dashboard/chat?conversation=${result.conversationId}`)
      })
    }
  }

  async function handleResolveFriend(
    requestId: string,
    decision: "approve" | "reject"
  ) {
    if (!workspaceId) return
    setSubmittingRequestId(requestId)
    try {
      if (decision === "approve") {
        await api.approveFriendRequest(workspaceId, requestId)
      } else {
        await api.rejectFriendRequest(workspaceId, requestId)
      }
      await loadHub(selectedEntry)
    } finally {
      setSubmittingRequestId(null)
    }
  }

  async function handleResolveActor(
    requestId: string,
    decision: "approve" | "reject"
  ) {
    if (!workspaceId) return
    setSubmittingRequestId(requestId)
    try {
      if (decision === "approve") {
        await api.approveActorAccessRequest(workspaceId, requestId)
      } else {
        await api.rejectActorAccessRequest(workspaceId, requestId)
      }
      await loadHub(selectedEntry)
    } finally {
      setSubmittingRequestId(null)
    }
  }

  async function handleResolveRemoteAgent(
    requestId: string,
    decision: "approve" | "reject"
  ) {
    if (!workspaceId) return
    setSubmittingRequestId(requestId)
    try {
      if (decision === "approve") {
        await api.approveRemoteAgentAccessRequest(workspaceId, requestId)
      } else {
        await api.rejectRemoteAgentAccessRequest(workspaceId, requestId)
      }
      await loadHub(selectedEntry)
    } finally {
      setSubmittingRequestId(null)
    }
  }

  async function handleToggleMyApprovalMode() {
    if (!workspaceId || !myProfile) return
    const nextMode = toggleApprovalMode(myProfile.approvalMode)
    const nextProfile = await api.updateMyRelationshipProfile(workspaceId, {
      approvalMode: nextMode,
    })
    setMyProfile(nextProfile)
    setFriendIdProfile(nextProfile)
    toast.success(
      `O modo de aprovação da minha conta foi alterado para ${nextMode}.`
    )
  }

  async function handleToggleActorApprovalMode() {
    if (!workspaceId || !selectedEntry?.actorId || !selectedActorProfile) return
    const nextMode = toggleApprovalMode(selectedActorProfile.approvalMode)
    const nextProfile = await api.updateActorRelationshipProfile(
      workspaceId,
      selectedEntry.actorId,
      {
        approvalMode: nextMode,
      }
    )
    setSelectedActorProfile(nextProfile)
    toast.success(
      `O modo de aprovação do agente foi alterado para ${nextMode}.`
    )
  }

  async function handleToggleActorPublicShare() {
    if (!workspaceId || !selectedEntry?.actorId || !selectedActorProfile) return
    const nextPublicShared = !selectedActorProfile.isPublicShared
    const nextProfile = await api.updateActorRelationshipProfile(
      workspaceId,
      selectedEntry.actorId,
      {
        approvalMode: selectedActorProfile.approvalMode,
        isPublicShared: nextPublicShared,
      }
    )
    setSelectedActorProfile(nextProfile)
    toast.success(
      nextPublicShared
        ? "Compartilhamento público do agente ativado."
        : "Compartilhamento público do agente desativado."
    )
  }

  async function handleToggleRemoteAgentApprovalMode() {
    if (
      !workspaceId ||
      !selectedEntry?.remoteAgentId ||
      !selectedRemoteAgentProfile
    )
      return
    const nextMode = toggleApprovalMode(selectedRemoteAgentProfile.approvalMode)
    const nextProfile = await api.updateRemoteAgentRelationshipProfile(
      workspaceId,
      selectedEntry.remoteAgentId,
      {
        approvalMode: nextMode,
      }
    )
    setSelectedRemoteAgentProfile(nextProfile)
    toast.success(
      `O modo de aprovação do agente remoto foi alterado para ${nextMode}.`
    )
  }

  async function handleToggleRemoteAgentPublicShare() {
    if (
      !workspaceId ||
      !selectedEntry?.remoteAgentId ||
      !selectedRemoteAgentProfile
    )
      return
    const nextPublicShared = !selectedRemoteAgentProfile.isPublicShared
    const nextProfile = await api.updateRemoteAgentRelationshipProfile(
      workspaceId,
      selectedEntry.remoteAgentId,
      {
        approvalMode: selectedRemoteAgentProfile.approvalMode,
        isPublicShared: nextPublicShared,
      }
    )
    setSelectedRemoteAgentProfile(nextProfile)
    toast.success(
      nextPublicShared
        ? "Compartilhamento público do agente remoto ativado."
        : "Compartilhamento público do agente remoto desativado."
    )
  }

  const normalizedQuery = search.trim().toLowerCase()
  const visibleGroups = useMemo(
    () =>
      ((hub?.groups as ConversationSummaryLike[] | undefined) || []).filter(
        (item) => filterConversation(item, normalizedQuery)
      ),
    [hub?.groups, normalizedQuery]
  )
  const visibleActors = useMemo(
    () =>
      (hub?.workspaceActors || []).filter((entry) =>
        filterEntry(entry, normalizedQuery)
      ),
    [hub?.workspaceActors, normalizedQuery]
  )
  const visibleRemoteAgents = useMemo(
    () =>
      (hub?.workspaceRemoteAgents || []).filter((entry) =>
        filterEntry(entry, normalizedQuery)
      ),
    [hub?.workspaceRemoteAgents, normalizedQuery]
  )
  const visibleMembers = useMemo(
    () =>
      (hub?.workspaceMembers || []).filter((entry) =>
        filterEntry(entry, normalizedQuery)
      ),
    [hub?.workspaceMembers, normalizedQuery]
  )
  const visibleFriends = useMemo(
    () =>
      (hub?.friends || []).filter((entry) =>
        filterEntry(entry, normalizedQuery)
      ),
    [hub?.friends, normalizedQuery]
  )

  return (
    <div className="grid min-h-0 grid-cols-[24rem_minmax(0,1fr)] gap-6">
      <div className="flex min-h-0 flex-col gap-4">
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center justify-between gap-3">
              <span>Contatos</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadHub(selectedEntry)}
              >
                <RefreshCcw className="mr-2 size-4" />
                Atualizar
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Pesquisar grupos, agentes, membros, amigos e agentes remotos"
                className="rounded-2xl"
              />
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 rounded-2xl" />
                <Skeleton className="h-16 rounded-2xl" />
                <Skeleton className="h-16 rounded-2xl" />
              </div>
            ) : (
              <div className="space-y-5">
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-foreground">
                      Solicitações pendentes
                    </h3>
                    <Badge variant="secondary">
                      {hub?.requestSummary.totalPendingCount || 0}
                    </Badge>
                  </div>
                  <div className="space-y-3">
                    {(friendRequests?.incoming || [])
                      .slice(0, 2)
                      .map((request) => (
                        <div
                          key={request.id}
                          className="rounded-2xl border border-border bg-muted/20 px-4 py-3"
                        >
                          <div className="text-sm font-medium text-foreground">
                            {request.requester?.name || "Usuário desconhecido"}
                          </div>
                          <div className="mt-1 text-sm text-muted-foreground">
                            {request.targetType === CONTACT_TARGET_TYPE.ACTOR
                              ? `Agente solicitado ${request.targetActor?.displayName || "Unknown actor"}`
                              : `Amizade solicitada de ${request.requester?.workspace.name || "another workspace"}`}
                          </div>
                          <div className="mt-3 flex gap-2">
                            <Button
                              size="sm"
                              className="flex-1 rounded-full"
                              disabled={submittingRequestId === request.id}
                              onClick={() =>
                                void handleResolveFriend(request.id, "approve")
                              }
                            >
                              {submittingRequestId === request.id
                                ? "Working..."
                                : "Aprovar"}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 rounded-full"
                              disabled={submittingRequestId === request.id}
                              onClick={() =>
                                void handleResolveFriend(request.id, "reject")
                              }
                            >
                              Recusar
                            </Button>
                          </div>
                        </div>
                      ))}
                    {(actorAccessRequests?.incoming || [])
                      .slice(0, 2)
                      .map((request) => (
                        <div
                          key={request.id}
                          className="rounded-2xl border border-border bg-muted/20 px-4 py-3"
                        >
                          <div className="text-sm font-medium text-foreground">
                            {request.actor?.displayName ||
                              "Agente desconhecido"}
                          </div>
                          <div className="mt-1 text-sm text-muted-foreground">
                            {request.requester?.name || "Um usuário"} deseja
                            iniciar um DM.
                          </div>
                          <div className="mt-3 flex gap-2">
                            <Button
                              size="sm"
                              className="flex-1 rounded-full"
                              disabled={submittingRequestId === request.id}
                              onClick={() =>
                                void handleResolveActor(request.id, "approve")
                              }
                            >
                              {submittingRequestId === request.id
                                ? "Working..."
                                : "Aprovar"}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 rounded-full"
                              disabled={submittingRequestId === request.id}
                              onClick={() =>
                                void handleResolveActor(request.id, "reject")
                              }
                            >
                              Recusar
                            </Button>
                          </div>
                        </div>
                      ))}
                    {(remoteAgentAccessRequests?.incoming || [])
                      .slice(0, 2)
                      .map((request) => (
                        <div
                          key={request.id}
                          className="rounded-2xl border border-border bg-muted/20 px-4 py-3"
                        >
                          <div className="text-sm font-medium text-foreground">
                            {request.remoteAgent?.displayName ||
                              "Agente remoto desconhecido"}
                          </div>
                          <div className="mt-1 text-sm text-muted-foreground">
                            {request.requester?.name || "Um usuário"} deseja
                            iniciar um DM.
                          </div>
                          <div className="mt-3 flex gap-2">
                            <Button
                              size="sm"
                              className="flex-1 rounded-full"
                              disabled={submittingRequestId === request.id}
                              onClick={() =>
                                void handleResolveRemoteAgent(
                                  request.id,
                                  "approve"
                                )
                              }
                            >
                              {submittingRequestId === request.id
                                ? "Working..."
                                : "Aprovar"}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 rounded-full"
                              disabled={submittingRequestId === request.id}
                              onClick={() =>
                                void handleResolveRemoteAgent(
                                  request.id,
                                  "reject"
                                )
                              }
                            >
                              Recusar
                            </Button>
                          </div>
                        </div>
                      ))}
                    {(friendRequests?.incoming || []).length === 0 &&
                    (actorAccessRequests?.incoming || []).length === 0 &&
                    (remoteAgentAccessRequests?.incoming || []).length === 0 ? (
                      <div className="rounded-2xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
                        Nenhuma solicitação pendente no momento.
                      </div>
                    ) : null}
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Meu ID de Identidade
                  </h3>
                  <div className="rounded-2xl border border-border bg-muted/20 px-4 py-4">
                    <div className="space-y-1">
                      <div className="text-sm text-muted-foreground">
                        Único para sua identidade atual no espaço de trabalho. A
                        busca está desativada por padrão.
                      </div>
                    </div>
                    <div className="mt-3 space-y-3">
                      <Input
                        value={friendIdDraft}
                        onChange={(event) =>
                          setFriendIdDraft(event.target.value)
                        }
                        autoCapitalize="none"
                        autoCorrect="off"
                        placeholder="Definir seu ID de Identidade"
                        className="rounded-2xl"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="outline"
                          className="rounded-2xl"
                          onClick={() => void handleSaveFriendId()}
                          disabled={savingFriendId || !friendIdDraft.trim()}
                        >
                          {savingFriendId ? "Saving..." : "Salvar ID"}
                        </Button>
                        <Button
                          variant="outline"
                          className="rounded-2xl"
                          onClick={() => void handleToggleFriendIdSearch()}
                          disabled={savingFriendId || !friendIdProfile}
                        >
                          {friendIdProfile?.identitySearchEnabled
                            ? "Desativar busca"
                            : "Ativar busca"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Adicionar por ID de Identidade
                  </h3>
                  <div className="rounded-2xl border border-border bg-muted/20 px-4 py-4">
                    <div className="text-sm text-muted-foreground">
                      Pesquisar uma identidade de espaço de trabalho e adicionar
                      o membro, agente ou agente remoto correspondente.
                    </div>
                    <div className="mt-3 space-y-3">
                      <Input
                        value={friendIdQuery}
                        onChange={(event) =>
                          setFriendIdQuery(event.target.value)
                        }
                        autoCapitalize="none"
                        autoCorrect="off"
                        placeholder="Digite um ID de Identidade"
                        className="rounded-2xl"
                      />
                      <Button
                        variant="outline"
                        className="w-full rounded-2xl"
                        onClick={() => void handleSearchFriendId()}
                        disabled={searchingFriendId}
                      >
                        {searchingFriendId
                          ? "Searching..."
                          : "Pesquisar identidade"}
                      </Button>
                      {friendIdResults?.matches?.length ? (
                        <div className="space-y-3">
                          {friendIdResults.matches.map((match) => (
                            <div
                              key={match.profileId}
                              className="rounded-2xl border border-border/70 bg-background px-3 py-3"
                            >
                              <div className="text-sm font-medium text-foreground">
                                {match.title}
                              </div>
                              <div className="mt-1 text-sm text-muted-foreground">
                                {match.subtitle}
                              </div>
                              <div className="mt-2 text-xs text-muted-foreground">
                                {getIdentityMatchStateLabel(match.state)}
                              </div>
                              <Button
                                variant="outline"
                                className="mt-3 w-full rounded-2xl"
                                onClick={() =>
                                  void handleFriendIdMatchAction(match)
                                }
                                disabled={
                                  isPendingIdentityMatchState(match.state) ||
                                  submittingSearchProfileId === match.profileId
                                }
                              >
                                {canOpenIdentityMatch(match.state)
                                  ? "Abrir DM"
                                  : isPendingIdentityMatchState(match.state)
                                    ? "Pendente"
                                    : submittingSearchProfileId ===
                                        match.profileId
                                      ? "Submitting..."
                                      : "Solicitação"}
                              </Button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Grupos
                  </h3>
                  <div className="space-y-2">
                    {visibleGroups.map((conversation) => (
                      <button
                        key={conversation.id}
                        type="button"
                        onClick={() =>
                          router.push(
                            `/dashboard/chat?conversation=${conversation.id}`
                          )
                        }
                        className="flex w-full items-center gap-3 rounded-2xl border border-border/70 px-3 py-3 text-left transition-colors hover:bg-accent/40"
                      >
                        <GroupAvatar conversation={conversation} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">
                            {conversation.presentation?.title ||
                              conversation.title}
                          </div>
                          <div className="truncate text-sm text-muted-foreground">
                            {conversation.lastMessage?.content ||
                              "Abrir conversa de grupo"}
                          </div>
                        </div>
                        <Badge variant="outline">Grupo</Badge>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Agentes
                  </h3>
                  <div className="space-y-2">
                    {visibleActors.map((entry) => (
                      <button
                        key={`${entry.kind}:${entry.id}`}
                        type="button"
                        onClick={() => void handleSelectEntry(entry)}
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-colors ${
                          selectedEntry?.kind === entry.kind &&
                          selectedEntry?.id === entry.id
                            ? "border-primary bg-accent"
                            : "border-border/70 hover:bg-accent/40"
                        }`}
                      >
                        <ContactAvatar entry={entry} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">
                            {entry.title}
                          </div>
                          <div className="truncate text-sm text-muted-foreground">
                            {entry.subtitle || entry.workspace.name}
                          </div>
                        </div>
                        {statusBadge(entry)}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Agentes remotos
                  </h3>
                  <div className="space-y-2">
                    {visibleRemoteAgents.map((entry) => (
                      <button
                        key={`${entry.kind}:${entry.id}`}
                        type="button"
                        onClick={() => void handleSelectEntry(entry)}
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-colors ${
                          selectedEntry?.kind === entry.kind &&
                          selectedEntry?.id === entry.id
                            ? "border-primary bg-accent"
                            : "border-border/70 hover:bg-accent/40"
                        }`}
                      >
                        <ContactAvatar entry={entry} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">
                            {entry.title}
                          </div>
                          <div className="truncate text-sm text-muted-foreground">
                            {entry.subtitle || entry.workspace.name}
                          </div>
                        </div>
                        {statusBadge(entry)}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Membros do espaço de trabalho
                  </h3>
                  <div className="space-y-2">
                    {visibleMembers.map((entry) => (
                      <button
                        key={`${entry.kind}:${entry.id}`}
                        type="button"
                        onClick={() => void handleSelectEntry(entry)}
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-colors ${
                          selectedEntry?.kind === entry.kind &&
                          selectedEntry?.id === entry.id
                            ? "border-primary bg-accent"
                            : "border-border/70 hover:bg-accent/40"
                        }`}
                      >
                        <ContactAvatar entry={entry} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">
                            {entry.title}
                          </div>
                          <div className="truncate text-sm text-muted-foreground">
                            {entry.subtitle}
                          </div>
                        </div>
                        {statusBadge(entry)}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Amigos
                  </h3>
                  <div className="space-y-2">
                    {visibleFriends.map((entry) => (
                      <button
                        key={`${entry.kind}:${entry.id}`}
                        type="button"
                        onClick={() => void handleSelectEntry(entry)}
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-colors ${
                          selectedEntry?.kind === entry.kind &&
                          selectedEntry?.id === entry.id
                            ? "border-primary bg-accent"
                            : "border-border/70 hover:bg-accent/40"
                        }`}
                      >
                        <ContactAvatar entry={entry} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">
                            {entry.title}
                          </div>
                          <div className="truncate text-sm text-muted-foreground">
                            {entry.subtitle}
                          </div>
                        </div>
                        {statusBadge(entry)}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="min-h-0">
        {selectedEntry && detail ? (
          <div className="grid gap-4">
            <Card>
              <CardContent className="flex items-start gap-4 pt-6">
                <ContactAvatar entry={selectedEntry} />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-xl font-semibold text-foreground">
                      {selectedEntry.title}
                    </h2>
                    {statusBadge(selectedEntry)}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {selectedEntry.subtitle || selectedEntry.workspace.name}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => void handleOpenDirect(selectedEntry)}
                    >
                      <MessageCircle className="mr-2 size-4" />
                      {selectedEntry.directState.status ===
                      CONTACT_DIRECT_STATE.EXISTING
                        ? "Abrir DM existente"
                        : selectedEntry.directState.status ===
                            CONTACT_DIRECT_STATE.APPROVAL_REQUIRED
                          ? "Solicitar acesso e iniciar DM"
                          : "Iniciar DM"}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
              <Card>
                <CardHeader>
                  <CardTitle>Grupos compartilhados</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(detail.groups as ConversationSummaryLike[]).length > 0 ? (
                    (detail.groups as ConversationSummaryLike[]).map(
                      (conversation) => (
                        <button
                          key={conversation.id}
                          type="button"
                          onClick={() =>
                            router.push(
                              `/dashboard/chat?conversation=${conversation.id}`
                            )
                          }
                          className="flex w-full items-center gap-3 rounded-2xl border border-border/70 px-3 py-3 text-left transition-colors hover:bg-accent/40"
                        >
                          <GroupAvatar conversation={conversation} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium text-foreground">
                              {conversation.presentation?.title ||
                                conversation.title}
                            </div>
                            <div className="truncate text-sm text-muted-foreground">
                              {conversation.lastMessage?.content ||
                                "Abrir conversa de grupo"}
                            </div>
                          </div>
                          <Badge variant="outline">Grupo</Badge>
                        </button>
                      )
                    )
                  ) : (
                    <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                      Ainda não há grupos compartilhados.
                    </div>
                  )}
                </CardContent>
              </Card>

              <div className="grid gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Meu QR</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {myQrImage ? (
                      <img
                        src={myQrImage}
                        alt="Meu QR de relacionamento"
                        className="w-full rounded-2xl border border-border bg-white p-4"
                      />
                    ) : (
                      <Skeleton className="aspect-square rounded-2xl" />
                    )}
                    <p className="text-sm text-muted-foreground">
                      Modo de aprovação:{" "}
                      {myProfile?.approvalMode ||
                        RELATIONSHIP_APPROVAL_MODE.MANUAL}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full rounded-full"
                      onClick={() => void handleToggleMyApprovalMode()}
                    >
                      Alternar para{" "}
                      {toggleApprovalMode(
                        myProfile?.approvalMode ||
                          RELATIONSHIP_APPROVAL_MODE.MANUAL
                      )}
                    </Button>
                  </CardContent>
                </Card>

                {selectedEntry.kind === CONTACT_HUB_KIND.WORKSPACE_ACTOR &&
                selectedActorProfile ? (
                  <Card>
                    <CardHeader>
                      <CardTitle>QR do Agente</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {actorQrImage ? (
                        <img
                          src={actorQrImage}
                          alt="QR de relacionamento do Agente"
                          className="w-full rounded-2xl border border-border bg-white p-4"
                        />
                      ) : (
                        <Skeleton className="aspect-square rounded-2xl" />
                      )}
                      <p className="text-sm text-muted-foreground">
                        Modo de aprovação: {selectedActorProfile.approvalMode} ·
                        Aprovação de contato{" "}
                        {selectedActorProfile.requiresContactApproval
                          ? "obrigatório"
                          : "aberto"}{" "}
                        · compartilhamento público{" "}
                        {selectedActorProfile.isPublicShared
                          ? "ligado"
                          : "desligado"}
                      </p>
                      <div className="grid gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full rounded-full"
                          onClick={() => void handleToggleActorApprovalMode()}
                        >
                          Alternar aprovação para{" "}
                          {toggleApprovalMode(
                            selectedActorProfile.approvalMode
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full rounded-full"
                          onClick={() => void handleToggleActorPublicShare()}
                        >
                          Ativar compartilhamento público{" "}
                          {selectedActorProfile.isPublicShared
                            ? "desligado"
                            : "ligado"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ) : null}

                {selectedEntry.kind ===
                  CONTACT_HUB_KIND.WORKSPACE_REMOTE_AGENT &&
                selectedRemoteAgentProfile ? (
                  <Card>
                    <CardHeader>
                      <CardTitle>QR do Agente Remoto</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {remoteAgentQrImage ? (
                        <img
                          src={remoteAgentQrImage}
                          alt="QR de relacionamento do Agente Remoto"
                          className="w-full rounded-2xl border border-border bg-white p-4"
                        />
                      ) : (
                        <Skeleton className="aspect-square rounded-2xl" />
                      )}
                      <p className="text-sm text-muted-foreground">
                        Modo de aprovação:{" "}
                        {selectedRemoteAgentProfile.approvalMode} · Aprovação de
                        contato{" "}
                        {selectedRemoteAgentProfile.requiresContactApproval
                          ? "obrigatório"
                          : "aberto"}{" "}
                        · compartilhamento público{" "}
                        {selectedRemoteAgentProfile.isPublicShared
                          ? "ligado"
                          : "desligado"}
                      </p>
                      <div className="grid gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full rounded-full"
                          onClick={() =>
                            void handleToggleRemoteAgentApprovalMode()
                          }
                        >
                          Alternar aprovação para{" "}
                          {toggleApprovalMode(
                            selectedRemoteAgentProfile.approvalMode
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full rounded-full"
                          onClick={() =>
                            void handleToggleRemoteAgentPublicShare()
                          }
                        >
                          Ativar compartilhamento público{" "}
                          {selectedRemoteAgentProfile.isPublicShared
                            ? "desligado"
                            : "ligado"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <Card className="h-full">
            <CardContent className="flex h-full min-h-[28rem] items-center justify-center text-center text-sm text-muted-foreground">
              Selecione um contato para ver detalhes, grupos compartilhados e a
              ação de conversa direta.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
