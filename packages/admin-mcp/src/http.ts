import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"
import { randomUUID } from "node:crypto"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import type { Config } from "./config.js"
import { authenticator } from "./auth.js"
import { createMcp, audit, type Audit } from "./tools.js"
import { catalog } from "./catalog.js"

function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  })
  res.end(JSON.stringify(data))
}
async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) throw new Error("BODY_TOO_LARGE")
    chunks.push(Buffer.from(chunk))
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"))
}
export function createHttpServer(
  config: Config,
  log: Audit = audit,
  factory: (
    config: Config,
    principal: import("./config.js").Principal,
    log: Audit
  ) => ReturnType<typeof createMcp> = createMcp
) {
  const authenticate = authenticator(config)
  const resource = new URL(config.resourceUrl)
  const limits = new Map<string, { since: number; count: number }>()
  let active = 0
  let globalWindow = Date.now()
  let globalCount = 0
  const http = createServer(
    { maxHeaderSize: 20 * 1024, requestTimeout: 30000, headersTimeout: 10000 },
    async (req, res) => {
      const requestId = randomUUID()
      try {
        if (Date.now() - globalWindow >= 60000) {
          globalWindow = Date.now()
          globalCount = 0
        }
        if (++globalCount > 600) {
          res.setHeader("retry-after", "60")
          return json(res, 429, { error: "RATE_LIMITED" })
        }
        if (req.url === "/healthz" && req.method === "GET")
          return json(res, 200, { status: "ok" })
        // Do not trust X-Forwarded-Host. Traefik must preserve the configured Host.
        if (req.headers.host !== resource.host)
          return json(res, 421, { error: "INVALID_HOST" })
        const origin = req.headers.origin
        if (
          origin &&
          origin !== resource.origin &&
          !config.allowedOrigins.includes(origin)
        )
          return json(res, 403, { error: "ORIGIN_FORBIDDEN" })
        if (origin) {
          res.setHeader("access-control-allow-origin", origin)
          res.setHeader("vary", "Origin")
          res.setHeader(
            "access-control-expose-headers",
            "WWW-Authenticate, MCP-Protocol-Version"
          )
        }
        if (req.method === "OPTIONS") {
          res.setHeader(
            "access-control-allow-methods",
            "POST, GET, DELETE, OPTIONS"
          )
          res.setHeader(
            "access-control-allow-headers",
            "Authorization, Content-Type, MCP-Protocol-Version, MCP-Session-Id"
          )
          return json(res, 204, undefined)
        }
        if (
          [
            "/.well-known/oauth-protected-resource",
            "/.well-known/oauth-protected-resource/mcp",
          ].includes(req.url ?? "") &&
          req.method === "GET" &&
          config.oauth
        ) {
          return json(res, 200, {
            resource: config.resourceUrl,
            authorization_servers: [config.oauth.issuer],
            scopes_supported: catalog.map((t) => `synapse:${t.name}`),
            bearer_methods_supported: ["header"],
          })
        }
        if (req.url !== "/mcp") return json(res, 404, { error: "NOT_FOUND" })
        const principal = await authenticate(req.headers.authorization)
        if (!principal) {
          log({ event: "auth_denied", requestId, outcome: "unauthenticated" })
          res.setHeader(
            "www-authenticate",
            config.oauth
              ? `Bearer resource_metadata="${resource.origin}/.well-known/oauth-protected-resource/mcp"`
              : 'Bearer realm="synapse-admin"'
          )
          return json(res, 401, { error: "UNAUTHENTICATED" })
        }
        const limit = limits.get(principal.id) ?? {
          since: Date.now(),
          count: 0,
        }
        if (Date.now() - limit.since >= 60000) {
          limit.since = Date.now()
          limit.count = 0
        }
        limits.set(principal.id, limit)
        if (++limit.count > 120 || active >= 32) {
          res.setHeader("retry-after", "60")
          return json(res, 429, { error: "RATE_LIMITED" })
        }
        if (req.method !== "POST") {
          res.setHeader("allow", "POST")
          return json(res, 405, { error: "STATELESS_TRANSPORT" })
        }
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "JSON_REQUIRED" })
        let body: unknown
        try {
          body = await readBody(req)
        } catch {
          return json(res, 400, { error: "INVALID_JSON_OR_SIZE" })
        }
        const mcp = factory(config, principal, log)
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        })
        active++
        res.once("close", () => {
          active--
          void mcp.close().catch(() => undefined)
        })
        await mcp.connect(transport)
        await transport.handleRequest(req, res, body)
      } catch {
        log({ event: "request_failed", requestId, outcome: "internal_error" })
        if (!res.headersSent)
          json(res, 500, { error: "INTERNAL_ERROR", requestId })
        else res.end()
      }
    }
  )
  http.keepAliveTimeout = 5000
  return http
}
