import Feather from "@expo/vector-icons/Feather"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useEffect, useState } from "react"
import {
  CONTACT_DIRECT_STATE,
  CONTACT_TARGET_TYPE,
  DIRECT_CONVERSATION_OPEN_STATUS,
} from "@shared"
import { Pressable, StyleSheet, Text, View } from "react-native"

import {
  Avatar,
  Button,
  EmptyState,
  LoadingBlock,
  Pill,
  ScreenScroll,
  SectionBlock,
  SectionTitleRow,
} from "@/components/ui"
import { api } from "@/lib/api"
import { useWorkspace } from "@/providers/workspace-provider"
import { theme } from "@/theme/tokens"
import type { ContactHubDetailResponse, ContactHubEntryView } from "@/types/api"

type ContactType = ContactHubEntryView["kind"]

function directButtonLabel(entry: ContactHubEntryView) {
  switch (entry.directState.status) {
    case CONTACT_DIRECT_STATE.EXISTING:
      return "Entrar em conversa privada existente"
    case CONTACT_DIRECT_STATE.PENDING_APPROVAL:
      return "Aguardando aprovação"
    case CONTACT_DIRECT_STATE.APPROVAL_REQUIRED:
      return "Solicitar acesso e iniciar conversa privada"
    default:
      return "Iniciar conversa privada"
  }
}

export default function ContactDetailScreen() {
  const router = useRouter()
  const { contactType, contactId } = useLocalSearchParams<{
    contactType: ContactType
    contactId: string
  }>()
  const { workspaceId } = useWorkspace()
  const [detail, setDetail] = useState<ContactHubDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)

  useEffect(() => {
    async function loadDetail() {
      if (!workspaceId || !contactType || !contactId) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const nextDetail = await api.getContactHubDetail(
          workspaceId,
          contactType,
          contactId
        )
        setDetail(nextDetail)
        setError(null)
      } catch (nextError) {
        setError(
          nextError instanceof Error
            ? nextError.message
            : "Falha ao carregar os detalhes do contato."
        )
      } finally {
        setLoading(false)
      }
    }

    void loadDetail()
  }, [contactId, contactType, workspaceId])

  async function handleOpenDirect() {
    if (!workspaceId || !detail?.contact || submitting) return

    if (
      detail.contact.directState.status === CONTACT_DIRECT_STATE.EXISTING &&
      detail.contact.directState.conversationId
    ) {
      router.push(`/chat/${detail.contact.directState.conversationId}`)
      return
    }

    setSubmitting(true)
    setActionMessage(null)
    try {
      const result = await api.openDirectConversation(workspaceId, {
        contactKind: detail.contact.kind,
        contactId: detail.contact.id,
      })

      if (result.status === DIRECT_CONVERSATION_OPEN_STATUS.PENDING_APPROVAL) {
        setActionMessage(
          "Solicitação enviada, precisa da aprovação do outro para iniciar a conversa."
        )
        return
      }

      if (result.conversationId) {
        router.replace(`/chat/${result.conversationId}`)
      }
    } catch (nextError) {
      setActionMessage(
        nextError instanceof Error
          ? nextError.message
          : "Falha ao iniciar conversa privada."
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ScreenScroll topPadding={0} bottomPadding={56}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.headerButton}>
          <Feather name="chevron-left" size={20} color={theme.colors.text} />
        </Pressable>
        <Text numberOfLines={1} style={styles.headerTitle}>
          Detalhes do contato
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <SectionBlock>
          <LoadingBlock label="Carregando detalhes do contato..." />
        </SectionBlock>
      ) : error ? (
        <SectionBlock>
          <EmptyState
            icon="alert-circle"
            title="Falha ao carregar os detalhes do contato"
            description={error}
          />
        </SectionBlock>
      ) : !detail?.contact ? (
        <SectionBlock>
          <EmptyState
            icon="users"
            title="Este contato não foi encontrado"
            description="Este contato pode não existir mais ou você não tem permissão de acesso."
          />
        </SectionBlock>
      ) : (
        <>
          <SectionBlock>
            <View style={styles.heroRow}>
              <Avatar
                name={detail.contact.title}
                uri={detail.contact.avatarUrl}
                size={68}
                icon={
                  detail.contact.targetType === CONTACT_TARGET_TYPE.ACTOR
                    ? "cpu"
                    : detail.contact.targetType ===
                        CONTACT_TARGET_TYPE.REMOTE_AGENT
                      ? "terminal"
                      : "user"
                }
              />
              <View style={styles.heroBody}>
                <Text style={styles.heroTitle}>{detail.contact.title}</Text>
                <Text style={styles.heroSubtitle}>
                  {detail.contact.subtitle || detail.contact.workspace.name}
                </Text>
              </View>
              <Pill label={detail.contact.relationLabel} />
            </View>
            <Button
              label={directButtonLabel(detail.contact)}
              icon="message-circle"
              onPress={() => void handleOpenDirect()}
              disabled={submitting}
            />
            {actionMessage ? (
              <Text style={styles.actionMessage}>{actionMessage}</Text>
            ) : null}
          </SectionBlock>

          <SectionBlock>
            <SectionTitleRow title="Relacionamento e escopo" />
            <View style={styles.metaCard}>
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Tipo</Text>
                <Text style={styles.metaValue}>
                  {detail.contact.targetType === CONTACT_TARGET_TYPE.ACTOR
                    ? "Agente"
                    : detail.contact.targetType ===
                        CONTACT_TARGET_TYPE.REMOTE_AGENT
                      ? "Agente remoto"
                      : "Membros"}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>
                  Espaço de trabalho de origem
                </Text>
                <Text style={styles.metaValue}>
                  {detail.contact.workspace.name}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Status de conversa privada</Text>
                <Text style={styles.metaValue}>
                  {detail.contact.directState.status ===
                  CONTACT_DIRECT_STATE.EXISTING
                    ? "Já existe uma conversa privada"
                    : detail.contact.directState.status ===
                        CONTACT_DIRECT_STATE.PENDING_APPROVAL
                      ? "Aguardando aprovação"
                      : detail.contact.directState.status ===
                          CONTACT_DIRECT_STATE.APPROVAL_REQUIRED
                        ? "Necessário solicitar"
                        : "Pode iniciar uma conversa"}
                </Text>
              </View>
            </View>
          </SectionBlock>

          <SectionBlock>
            <SectionTitleRow
              title="Grupo compartilhado"
              action={
                <Text style={styles.countText}>{detail.groups.length}</Text>
              }
            />
            {detail.groups.length > 0 ? (
              <View style={styles.listShell}>
                {detail.groups.map((conversation) => (
                  <Pressable
                    key={conversation.id}
                    onPress={() => router.push(`/chat/${conversation.id}`)}
                    style={({ pressed }) => [
                      styles.groupRow,
                      pressed && styles.groupRowPressed,
                    ]}
                  >
                    <Avatar
                      name={
                        conversation.presentation?.title || conversation.title
                      }
                      uri={
                        conversation.presentation?.avatarUrl ||
                        conversation.avatarUrl
                      }
                      icon="message-circle"
                      size={42}
                    />
                    <View style={styles.groupBody}>
                      <Text style={styles.rowTitle}>
                        {conversation.presentation?.title || conversation.title}
                      </Text>
                      <Text numberOfLines={1} style={styles.rowSubtitle}>
                        {conversation.lastMessage?.content?.trim() ||
                          "Abra o grupo para ver as mensagens"}
                      </Text>
                    </View>
                    <Pill label="Grupo" />
                  </Pressable>
                ))}
              </View>
            ) : (
              <EmptyState
                icon="message-circle"
                title="Nenhum grupo compartilhado disponível no momento"
                description="Você pode iniciar uma conversa privada diretamente ou criar um grupo primeiro."
              />
            )}
          </SectionBlock>
        </>
      )}
    </ScreenScroll>
  )
}

const styles = StyleSheet.create({
  header: {
    marginHorizontal: -18,
    paddingHorizontal: 18,
    minHeight: 62,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.text,
  },
  headerSpacer: {
    width: 38,
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  heroBody: {
    flex: 1,
    gap: 4,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.text,
  },
  heroSubtitle: {
    fontSize: 13,
    color: theme.colors.textMuted,
  },
  actionMessage: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.textMuted,
  },
  metaCard: {
    gap: 12,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  metaLabel: {
    fontSize: 13,
    color: theme.colors.textSoft,
  },
  metaValue: {
    flex: 1,
    textAlign: "right",
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.text,
  },
  countText: {
    fontSize: 12,
    color: theme.colors.textSoft,
  },
  listShell: {
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  groupRow: {
    marginHorizontal: -18,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  groupRowPressed: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  groupBody: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.text,
  },
  rowSubtitle: {
    fontSize: 13,
    color: theme.colors.textMuted,
  },
})
