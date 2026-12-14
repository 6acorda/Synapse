import Feather from "@expo/vector-icons/Feather"
import { useLocalSearchParams } from "expo-router"
import { useEffect, useState } from "react"
import { StyleSheet, Text, View } from "react-native"

import {
  Button,
  Card,
  EmptyState,
  LoadingBlock,
  ScreenScroll,
  SectionHeader,
} from "@/components/ui"
import { getAuthClient } from "@/lib/auth-client"
import { getAuthErrorMessage } from "@/lib/auth-errors"
import { assertAuthConfigured } from "@/lib/config"
import { useSession } from "@/providers/session-provider"
import { theme } from "@/theme/tokens"

function getErrorMessage(error: unknown) {
  return getAuthErrorMessage(
    error,
    "Não foi possível ler o pedido de login via QR code."
  )
}

type DeviceStatus = "claiming" | "pending" | "approved" | "denied" | "error"

export default function QrLoginScreen() {
  // The QR encodes Better Auth's verification_uri_complete; the scanner passes
  // the extracted user_code (legacy `token` param name kept for compatibility).
  const params = useLocalSearchParams<{ user_code?: string; token?: string }>()
  const userCode = params.user_code ?? params.token
  const { user } = useSession()
  const [status, setStatus] = useState<DeviceStatus>("claiming")
  const [error, setError] = useState<string | null>(null)
  const [action, setAction] = useState<"approve" | "deny" | null>(null)

  useEffect(() => {
    if (!userCode) {
      setError("Falta o código de verificação para login no dispositivo.")
      setStatus("error")
      return
    }
    let cancelled = false

    // GET /device claims the pending code for THIS (authenticated) session so a
    // subsequent approve is bound to the right user.
    async function claim() {
      try {
        assertAuthConfigured()
        const { error: claimError } = await getAuthClient().device({
          query: { user_code: userCode as string },
        })
        if (cancelled) return
        if (claimError) {
          setError(getErrorMessage(claimError))
          setStatus("error")
          return
        }
        setStatus("pending")
      } catch (nextError) {
        if (!cancelled) {
          setError(getErrorMessage(nextError))
          setStatus("error")
        }
      }
    }

    void claim()
    return () => {
      cancelled = true
    }
  }, [userCode])

  async function handleApprove() {
    if (!userCode) return
    setAction("approve")
    setError(null)
    try {
      assertAuthConfigured()
      const { error: approveError } = await getAuthClient().device.approve({
        userCode,
      })
      if (approveError) {
        setError(getErrorMessage(approveError))
      } else {
        setStatus("approved")
      }
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    } finally {
      setAction(null)
    }
  }

  async function handleReject() {
    if (!userCode) return
    setAction("deny")
    setError(null)
    try {
      assertAuthConfigured()
      const { error: denyError } = await getAuthClient().device.deny({
        userCode,
      })
      if (denyError) {
        setError(getErrorMessage(denyError))
      } else {
        setStatus("denied")
      }
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    } finally {
      setAction(null)
    }
  }

  return (
    <ScreenScroll bottomPadding={32}>
      <SectionHeader
        eyebrow="Verificação"
        title="Confirmar login Web"
        subtitle="Confirme se este pedido de login do desktop foi iniciado por você mesmo. Verifique se o código está consistente com a tela do computador."
      />

      {status === "claiming" ? (
        <Card>
          <LoadingBlock label="Lendo o pedido de login..." />
        </Card>
      ) : status === "error" ? (
        <EmptyState
          icon="shield-off"
          title="Não foi possível confirmar este login"
          description={
            error ||
            "O pedido de login do dispositivo não existe ou já expirou."
          }
        />
      ) : (
        <Card style={styles.confirmCard}>
          <View style={styles.headline}>
            <View style={styles.headlineIcon}>
              <Feather
                name={
                  status === "approved"
                    ? "check-circle"
                    : status === "denied"
                      ? "x-circle"
                      : "monitor"
                }
                size={22}
                color={theme.colors.primary}
              />
            </View>
            <View style={styles.headlineText}>
              <Text style={styles.title}>
                {status === "pending"
                  ? "O desktop está aguardando sua confirmação"
                  : status === "approved"
                    ? "Este login Web foi aprovado"
                    : "Este login Web foi recusado"}
              </Text>
              <Text style={styles.subtitle}>
                {status === "pending"
                  ? "Verifique se o código abaixo é consistente com o exibido no computador, e então confirme o login."
                  : "Se for você mesmo que está operando, agora pode voltar ao computador para continuar usando."}
              </Text>
            </View>
          </View>

          <View style={styles.metaGrid}>
            <MetaRow label="Código de verificação" value={userCode ?? "-"} />
            <MetaRow
              label="Conta atual"
              value={user?.name || user?.email || "Conta atual"}
            />
            <MetaRow
              label="Status"
              value={
                status === "pending"
                  ? "Pendente para confirmação"
                  : status === "approved"
                    ? "Aprovado"
                    : "Rejeitado"
              }
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {status === "pending" ? (
            <View style={styles.actions}>
              <Button
                label={action === "approve" ? "Aprovando..." : "Aprovar login"}
                icon="shield"
                onPress={() => void handleApprove()}
                disabled={action !== null}
              />
              <Button
                label={
                  action === "deny" ? "Rejeitando..." : "Rejeitar este login"
                }
                variant="ghost"
                icon="x"
                onPress={() => void handleReject()}
                disabled={action !== null}
              />
            </View>
          ) : null}
        </Card>
      )}
    </ScreenScroll>
  )
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaValue}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  confirmCard: {
    gap: 18,
  },
  headline: {
    flexDirection: "row",
    gap: 14,
  },
  headlineIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  headlineText: {
    flex: 1,
    gap: 6,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textMuted,
  },
  metaGrid: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceMuted,
    overflow: "hidden",
  },
  metaRow: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  metaLabel: {
    fontSize: 13,
    color: theme.colors.textSoft,
  },
  metaValue: {
    flex: 1,
    textAlign: "right",
    fontSize: 13,
    color: theme.colors.text,
    fontWeight: "600",
  },
  actions: {
    gap: 10,
  },
  error: {
    fontSize: 13,
    color: theme.colors.danger,
  },
})
