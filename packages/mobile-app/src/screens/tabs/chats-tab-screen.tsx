import { useRouter } from "expo-router"
import { useMemo } from "react"
import { RefreshControl, StyleSheet, View } from "react-native"

import { ConversationListView } from "@/components/conversation-list"
import { MobileHeaderActions } from "@/components/mobile-header-actions"
import {
  Button,
  EmptyState,
  LoadingBlock,
  MobilePageHeader,
  ScreenView,
  SectionBlock,
} from "@/components/ui"
import { useScanLauncher } from "@/hooks/use-scan-launcher"
import { useChat } from "@/providers/chat-provider"
import { useWorkspace } from "@/providers/workspace-provider"

export default function ChatsTabScreen() {
  const router = useRouter()
  const { openScan, permissionSheet } = useScanLauncher("relationship")
  const { workspaceId, workspaceName } = useWorkspace()
  const {
    conversations,
    error,
    refreshInbox,
    status,
    totalUnreadCount,
    workspaceMemberId,
  } = useChat()
  const loading = status === "loading"
  const refreshing = false
  const unreadCount = totalUnreadCount
  const headerTitle = unreadCount > 0 ? `Mensagem (${unreadCount})` : "Mensagem"
  const emptyDescription = useMemo(() => {
    if (!workspaceId) {
      return "Por favor, entre em um espaço de trabalho válido primeiro."
    }
    return workspaceName
      ? `Não há nenhuma conversa em ${workspaceName} ainda.`
      : "Não há nenhuma conversa ainda."
  }, [workspaceId, workspaceName])

  return (
    <ScreenView>
      <View style={styles.pageShell}>
        <View style={styles.headerGutter}>
          <MobilePageHeader
            title={headerTitle}
            action={
              <MobileHeaderActions
                onSearch={() => router.push("/search")}
                onStartGroup={() => router.push("/contacts/group/new")}
                onAddFriend={() => router.push("/contacts/add")}
                onScan={() => void openScan()}
              />
            }
          />
        </View>

        {loading ? (
          <View style={styles.stateWrap}>
            <SectionBlock>
              <LoadingBlock label="Carregando conversas..." />
            </SectionBlock>
          </View>
        ) : error ? (
          <View style={styles.stateWrap}>
            <SectionBlock>
              <EmptyState
                icon="alert-circle"
                title="Falha ao carregar conversas"
                description={error}
                action={
                  <View style={styles.retryAction}>
                    <Button
                      label="Tentar novamente"
                      icon="refresh-cw"
                      onPress={() => void refreshInbox()}
                    />
                  </View>
                }
              />
            </SectionBlock>
          </View>
        ) : (
          <View style={styles.listShell}>
            <ConversationListView
              conversations={conversations}
              workspaceMemberId={workspaceMemberId}
              onPressConversation={(conversation) =>
                router.push(`/chat/${conversation.conversationId}`)
              }
              contentContainerStyle={{
                paddingHorizontal: 18,
                paddingBottom: 128,
              }}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => void refreshInbox()}
                />
              }
              ListEmptyComponent={
                <SectionBlock>
                  <EmptyState
                    icon="message-square"
                    title="Nenhuma conversa ainda"
                    description={emptyDescription}
                  />
                </SectionBlock>
              }
            />
          </View>
        )}
      </View>
      {permissionSheet}
    </ScreenView>
  )
}

const styles = StyleSheet.create({
  pageShell: {
    flex: 1,
  },
  headerGutter: {
    paddingHorizontal: 18,
  },
  listShell: {
    flex: 1,
  },
  stateWrap: {
    paddingHorizontal: 18,
  },
  retryAction: {
    marginTop: 10,
    width: "100%",
  },
})
