import { createHash, timingSafeEqual } from "node:crypto"
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose"
import type { Config, Principal } from "./config.js"
import { ADMIN_MCP_AUTH_MODE } from "@synapse/shared"
import { AdminMcpExchangeViewSchema } from "@synapse/shared/schemas"
import { z } from "zod"

export function authenticator(config: Config, testKeys?: JWTVerifyGetKey) {
  const jwks =
    testKeys ??
    (config.oauth
      ? createRemoteJWKSet(new URL(config.oauth.jwksUrl), {
          timeoutDuration: 5000,
        })
      : undefined)
  return async (authorization?: string): Promise<Principal | undefined> => {
    if (!authorization?.startsWith("Bearer ") || authorization.length > 16384)
      return
    const token = authorization.slice(7)
    if (config.authMode === ADMIN_MCP_AUTH_MODE.SYNAPSE) {
      if (!/^smcp_[A-Za-z0-9_-]{43}$/.test(token)) return
      try {
        const response = await fetch(
          new URL("/api/v1/admin-mcp/exchange", config.apiUrl),
          {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(5000),
            headers: { authorization, accept: "application/json" },
          }
        )
        if (!response.ok) {
          await response.body?.cancel()
          return
        }
        const result = z
          .object({ data: AdminMcpExchangeViewSchema })
          .parse(await response.json()).data
        if (Date.parse(result.expiresAt) <= Date.now()) return
        return result
      } catch {
        return
      }
    }
    const hash = createHash("sha256").update(token).digest()
    const principal = config.principals.find(
      (p) =>
        p.tokenSha256 &&
        timingSafeEqual(hash, Buffer.from(p.tokenSha256, "hex"))
    )
    if (principal)
      return Date.parse(principal.expiresAt) > Date.now()
        ? principal
        : undefined
    if (!jwks || !config.oauth) return
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: config.oauth.issuer,
        audience: config.resourceUrl,
        algorithms: ["RS256", "ES256"],
        requiredClaims: ["sub", "exp", "iat"],
      })
      const mapped = config.principals.find(
        (p) =>
          p.oauthSubject === payload.sub && Date.parse(p.expiresAt) > Date.now()
      )
      if (!mapped) return
      const scopes =
        typeof payload.scope === "string" ? payload.scope.split(" ") : []
      return {
        ...mapped,
        tools: mapped.tools.filter((t) => scopes.includes(`synapse:${t}`)),
      }
    } catch {
      return
    }
  }
}
