import assert from "node:assert/strict"
import { test } from "node:test"
import { ADMIN_MCP_TOOL } from "@synapse/shared"
import { registerAdminMcpRoutes } from "../../api/src/modules/admin-mcp/controller.js"
import { createKeyManager } from "../../api/src/modules/admin-mcp/key-manager.js"
import type { AdminMcpKeyRecord } from "../../api/src/modules/admin-mcp/repo.types.js"

test("management controllers require a session+superadmin, reveal a key once, wrap contracts and revoke exchange access", async () => {
  const owner = "11111111-1111-4111-8111-111111111111"
  let authenticated = true,
    administrator = true
  const rows = new Map<string, AdminMcpKeyRecord & { tokenHash: string }>()
  const manager = createKeyManager({
    signingSecret: "test-only-secret",
    isAdministrator: async () => administrator,
    list: async (userId) =>
      [...rows.values()].filter((r) => r.userId === userId),
    find: async (input) =>
      [...rows.values()].find((r) =>
        "id" in input ? r.id === input.id : r.tokenHash === input.hash
      ),
    insert: async (input) => {
      const r = {
        ...input,
        ...input.policy,
        email: "admin@example.invalid",
        createdAt: new Date(),
        revokedAt: null,
      }
      rows.set(r.id, r)
      return r
    },
    revoke: async (id, userId) => {
      const r = rows.get(id)
      if (!r || r.userId !== userId) return false
      r.revokedAt = new Date()
      return true
    },
    audit: () => undefined,
  })
  type Route = { options: any; handler: any }
  const routes = new Map<string, Route>()
  const app: any = {}
  for (const method of ["GET", "POST", "PUT", "DELETE", "PATCH"])
    app[method.toLowerCase()] = (path: string, options: any, handler: any) => {
      routes.set(`${method} ${path}`, { options, handler })
    }
  registerAdminMcpRoutes(app, {
    publicUrl: "https://mcp.example.com/mcp",
    keys: manager,
    isAdministrator: async () => administrator,
    authMiddleware: async (request: any, reply: any) => {
      if (!authenticated)
        return reply.code(401).send({ error: "UNAUTHENTICATED" })
      request.user = { userId: owner }
    },
  })
  async function call(
    method: string,
    path: string,
    body?: unknown,
    token?: string,
    params: unknown = {}
  ) {
    const route = routes.get(`${method} ${path}`)!
    const reply: any = {
      statusCode: 200,
      sent: false,
      payload: undefined,
      headers: {},
      code(status: number) {
        this.statusCode = status
        return this
      },
      status(status: number) {
        this.statusCode = status
        return this
      },
      header(name: string, value: string) {
        this.headers[name] = value
        return this
      },
      send(payload?: unknown) {
        this.payload = payload
        this.sent = true
        return this
      },
    }
    const request: any = {
      body,
      params,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }
    for (const hook of route.options.preHandler ?? []) {
      await hook(request, reply)
      if (reply.sent) return reply
    }
    await route.handler(request, reply)
    return reply
  }
  const path = "/api/v1/platform/admin-mcp/keys"
  authenticated = false
  assert.equal((await call("GET", path)).statusCode, 401)
  authenticated = true
  administrator = false
  assert.equal((await call("GET", path)).statusCode, 403)
  administrator = true
  const settings = await call("GET", "/api/v1/platform/admin-mcp/settings")
  assert.equal(settings.payload.data.url, "https://mcp.example.com/mcp")
  assert.equal((await call("POST", path, {})).statusCode, 400)
  const created = await call("POST", path, {
    name: "Codex",
    tools: [ADMIN_MCP_TOOL.AGENTS_LIST],
    workspaceIds: [owner],
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  })
  assert.equal(created.statusCode, 201)
  assert.equal(created.headers["cache-control"], "no-store")
  const { key, apiKey } = created.payload.data
  assert.match(apiKey, /^smcp_/)
  const list = await call("GET", path)
  assert.equal(list.payload.data.length, 1)
  assert(!JSON.stringify(list.payload).includes(apiKey))
  assert(!JSON.stringify(list.payload).includes("tokenHash"))
  const exchangePath = "/api/v1/admin-mcp/exchange"
  assert.equal(
    (await call("POST", exchangePath, undefined, "invalid")).statusCode,
    401
  )
  const exchanged = await call("POST", exchangePath, undefined, apiKey)
  assert.notEqual(exchanged.payload.data.synapseToken, apiKey)
  const revoked = await call("DELETE", path + "/:keyId", undefined, undefined, {
    keyId: key.id,
  })
  assert.equal(revoked.statusCode, 204)
  assert.equal(revoked.payload, undefined)
  assert.equal(
    (await call("POST", exchangePath, undefined, apiKey)).statusCode,
    401
  )
})
