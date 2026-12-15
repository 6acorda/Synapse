import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify"
import { z } from "zod"
import { catalog } from "@synapse/shared/admin-mcp"
import { runnerTools } from "@synapse/shared/admin-mcp/runner"
import {
  AdminMcpKeyCreateInputSchema,
  AdminMcpKeyCreatedViewSchema,
  AdminMcpKeyListViewSchema,
  AdminMcpExchangeViewSchema,
  AdminMcpSettingsViewSchema,
} from "@synapse/shared/schemas"
import { appRoute } from "../../infrastructure/http/route.js"
import type { createKeyManager } from "./key-manager.js"
import { presentAdminMcpExchange, presentAdminMcpKey } from "./presenter.js"

export interface AdminMcpControllerDependencies {
  authMiddleware(request: FastifyRequest, reply: FastifyReply): Promise<unknown>
  isAdministrator(userId: string): Promise<boolean>
  keys: Pick<
    ReturnType<typeof createKeyManager>,
    "list" | "create" | "revoke" | "exchange"
  >
  publicUrl: string
}
export function registerAdminMcpRoutes(
  app: FastifyInstance,
  deps: AdminMcpControllerDependencies
) {
  async function administrator(request: FastifyRequest, reply: FastifyReply) {
    if (!(await deps.isAdministrator((request as any).user.userId)))
      return reply.code(403).send({ error: "MCP_ADMIN_FORBIDDEN" })
  }
  const options = { preHandler: [deps.authMiddleware, administrator] }
  appRoute(
    app,
    "GET",
    "/api/v1/platform/admin-mcp/settings",
    { schema: AdminMcpSettingsViewSchema, options },
    async () => ({
      url: deps.publicUrl,
      tools: [...catalog, ...runnerTools].map((t) => ({
        name: t.name,
        description: t.description,
        readOnly: t.readOnly,
      })),
    })
  )
  appRoute(
    app,
    "GET",
    "/api/v1/platform/admin-mcp/keys",
    { schema: AdminMcpKeyListViewSchema, options },
    async (request) =>
      (await deps.keys.list((request as any).user.userId)).map(
        presentAdminMcpKey
      )
  )
  appRoute(
    app,
    "POST",
    "/api/v1/platform/admin-mcp/keys",
    {
      schema: AdminMcpKeyCreatedViewSchema,
      options: {
        ...options,
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const parsed = AdminMcpKeyCreateInputSchema.safeParse(request.body)
      if (!parsed.success) {
        reply.code(400).send({ error: "INVALID_INPUT" })
        return
      }
      try {
        const { record, apiKey } = await deps.keys.create(
          (request as any).user.userId,
          parsed.data
        )
        reply.code(201)
        return { key: presentAdminMcpKey(record), apiKey }
      } catch (error) {
        if (error instanceof Error && error.message === "INVALID_EXPIRATION") {
          reply.code(400).send({ error: "INVALID_EXPIRATION" })
          return
        }
        throw error
      }
    }
  )
  appRoute(
    app,
    "DELETE",
    "/api/v1/platform/admin-mcp/keys/:keyId",
    { schema: z.undefined(), options },
    async (request, reply) => {
      const { keyId } = z.object({ keyId: z.uuid() }).parse(request.params)
      await deps.keys.revoke((request as any).user.userId, keyId)
      reply.code(204).send()
      return undefined
    }
  )
  appRoute(
    app,
    "POST",
    "/api/v1/admin-mcp/exchange",
    {
      schema: AdminMcpExchangeViewSchema,
      options: { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const header = request.headers.authorization
      const token = header?.startsWith("Bearer ") ? header.slice(7) : ""
      const exchange = await deps.keys.exchange(token)
      if (!exchange) {
        reply.code(401).send({ error: "UNAUTHENTICATED" })
        return
      }
      return presentAdminMcpExchange(exchange.record, exchange.synapseToken)
    }
  )
}
