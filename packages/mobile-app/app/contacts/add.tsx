import Feather from "@expo/vector-icons/Feather"
import { useRouter } from "expo-router"
import { useState } from "react"
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native"

import {
  Avatar,
  Button,
  EmptyState,
  LoadingBlock,
  ScreenScroll,
  SectionBlock,
} from "@/components/ui"
import { api } from "@/lib/api"
import { useWorkspace } from "@/providers/workspace-provider"
import { theme } from "@/theme/tokens"
import type { IdentitySearchMatchView } from "@/types/api"

function buildSearchDetailParams(match: IdentitySearchMatchView) {
  return {
    pathname: "/contacts/search/[profileId]" as const,
    params: {
      profileId: match.profileId,
      title: match.title,
      subtitle: match.subtitle || "",
      avatarUrl: match.avatarUrl || "",
      workspaceName: match.workspace.name,
      workspaceSlug: match.workspace.slug,
      state: match.state,
    },
  }
}

function resultStateLabel(match: IdentitySearchMatchView) {
  switch (match.state) {
    case "same_workspace_member":
      return "Usuário do mesmo workspace"
    case "friend":
      return "Já são amigos"
    case "pending_request":
      return "Solicitação de amizade pendente"
    default:
      return "Pode visualizar e solicitar amizade"
  }
}

export default function AddFriendScreen() {
  const router = useRouter()
  const { workspaceId } = useWorkspace()
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<IdentitySearchMatchView[]>([])
  const [searching, setSearching] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function handleSearch() {
    if (!workspaceId) return

    setSearching(true)
    setMessage(null)
    try {
      const result = await api.searchIdentity(workspaceId, query)

      if (result.outcome === "empty") {
        setResults([])
        setMessage("Insira o ID do amigo.")
        return
      }
      if (result.outcome === "invalid") {
        setResults([])
        setMessage(
          "O ID do amigo deve ter 4 a 32 caracteres, contendo apenas letras, números, pontos, sublinhados ou traços curtos."
        )
        return
      }
      if (result.outcome === "self") {
        setResults([])
        setMessage("Este é o seu próprio ID de amigo.")
        return
      }
      if (result.outcome === "not_found" || result.matches.length === 0) {
        setResults([])
        setMessage(
          "Nenhum resultado encontrado. O outro pode ter desativado a busca por ID."
        )
        return
      }

      setResults(result.matches)
      if (result.matches.length === 1) {
        const match = result.matches[0]!
        if (match.contact) {
          router.push({
            pathname: "/contacts/[contactType]/[contactId]",
            params: {
              contactType: match.contact.kind,
              contactId: match.contact.id,
            },
          })
          return
        }

        router.push(buildSearchDetailParams(match))
        return
      }

      setMessage(
        "Uma conta pode ser adicionada em vários workspaces; selecione o perfil específico."
      )
    } catch (error) {
      setResults([])
      setMessage(
        error instanceof Error ? error.message : "Falha ao buscar amigos."
      )
    } finally {
      setSearching(false)
    }
  }

  function handleSelectMatch(match: IdentitySearchMatchView) {
    if (match.contact) {
      router.push({
        pathname: "/contacts/[contactType]/[contactId]",
        params: {
          contactType: match.contact.kind,
          contactId: match.contact.id,
        },
      })
      return
    }

    router.push(buildSearchDetailParams(match))
  }

  return (
    <ScreenScroll topPadding={0} bottomPadding={56}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.headerButton}>
          <Feather name="chevron-left" size={20} color={theme.colors.text} />
        </Pressable>
        <Text numberOfLines={1} style={styles.headerTitle}>
          Adicionar amigos
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <SectionBlock>
        <Text style={styles.tipText}>
          Insira o ID do amigo. Após encontrar, será redirecionado para os
          detalhes do contato; se não houver resultados, uma mensagem aparecerá
          aqui.
        </Text>
        <View style={styles.searchShell}>
          <Feather name="search" size={16} color={theme.colors.textSoft} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Insira o ID do amigo"
            placeholderTextColor={theme.colors.textSoft}
            style={styles.searchInput}
            onSubmitEditing={() => void handleSearch()}
          />
        </View>
        <Button
          label={searching ? "Buscando..." : "Pesquisar ID de amigo"}
          icon="search"
          onPress={() => void handleSearch()}
          disabled={searching}
        />
      </SectionBlock>

      {searching ? (
        <SectionBlock>
          <LoadingBlock label="Buscando amigos..." />
        </SectionBlock>
      ) : message && results.length === 0 ? (
        <SectionBlock>
          <EmptyState
            icon="search"
            title="Resultados da pesquisa"
            description={message}
          />
        </SectionBlock>
      ) : results.length > 1 ? (
        <SectionBlock>
          <View style={styles.listShell}>
            {results.map((match) => (
              <Pressable
                key={match.profileId}
                onPress={() => handleSelectMatch(match)}
                style={({ pressed }) => [
                  styles.resultRow,
                  pressed && styles.resultRowPressed,
                ]}
              >
                <Avatar
                  name={match.title}
                  uri={match.avatarUrl}
                  size={46}
                  icon="user"
                />
                <View style={styles.resultBody}>
                  <Text style={styles.resultTitle}>{match.title}</Text>
                  <Text numberOfLines={2} style={styles.resultSubtitle}>
                    {match.subtitle}
                  </Text>
                  <Text style={styles.resultMeta}>
                    {resultStateLabel(match)}
                  </Text>
                </View>
                <Feather
                  name="chevron-right"
                  size={18}
                  color={theme.colors.textSoft}
                />
              </Pressable>
            ))}
          </View>
        </SectionBlock>
      ) : null}
    </ScreenScroll>
  )
}

const styles = StyleSheet.create({
  header: {
    marginHorizontal: -18,
    paddingHorizontal: 18,
    paddingBottom: 10,
    minHeight: 62,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
  },
  headerButton: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    fontSize: 22,
    fontWeight: "800",
    color: theme.colors.text,
  },
  headerSpacer: {
    width: 32,
  },
  tipText: {
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.textMuted,
  },
  searchShell: {
    marginTop: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: theme.colors.text,
  },
  listShell: {
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  resultRow: {
    marginHorizontal: -18,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  resultRowPressed: {
    backgroundColor: theme.colors.backgroundAlt,
  },
  resultBody: {
    flex: 1,
    gap: 4,
  },
  resultTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.text,
  },
  resultSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.textMuted,
  },
  resultMeta: {
    fontSize: 12,
    color: theme.colors.textSoft,
  },
})
