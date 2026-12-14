import { ApiError } from "@/lib/api"

type AuthActionLabel = "Entrar" | "Criar conta" | "Autorizar"

/**
 * Map an auth failure to one of three user-facing messages. We deliberately do
 * NOT distinguish "email not registered" from "wrong password" (that leaks which
 * addresses have accounts, and better-auth collapses them by design). The three
 * buckets:
 *   - 429            -> rate limited
 *   - 401 / bad creds -> incorrect email or password
 *   - everything else (network, 5xx, unknown) -> generic retry
 */
export function getAuthErrorMessage(
  error: unknown,
  actionLabel: AuthActionLabel = "Autorizar"
): string {
  const status = error instanceof ApiError ? error.status : undefined
  const code = error instanceof ApiError ? error.code : undefined

  if (status === 429) {
    return "Muitas tentativas. Tente novamente mais tarde."
  }
  if (status === 401 || code === "INVALID_EMAIL_OR_PASSWORD") {
    return "E-mail ou senha incorretos."
  }
  return `Não foi possível ${actionLabel.toLowerCase()}. Tente novamente.`
}

/**
 * Map an OAuth callback error code (Better Auth's `?error=<code>`, relayed from
 * /auth/callback) to a friendly message. These are provider/flow failures, not
 * credential failures, so they get their own mapping. Always returns a message;
 * callers decide whether to show it based on whether a code was present.
 */
export function getOAuthErrorMessage(
  code: string | null | undefined,
  actionLabel: AuthActionLabel = "Autorizar"
): string {
  if (code === "access_denied") return "Autorização cancelada."
  return `Não foi possível ${actionLabel.toLowerCase()}. Tente novamente.`
}
