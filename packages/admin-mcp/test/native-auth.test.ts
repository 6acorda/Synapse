import { test } from "node:test"
import assert from "node:assert/strict"
import {
  ADMIN_MCP_AUTH_MODE,
  ADMIN_MCP_TOOL,
  ADMIN_MCP_TOOLS,
} from "@synapse/shared"
import { dateToIsoInstant } from "@synapse/shared/datetime"
import { catalog } from "../src/catalog.js"
import { runnerTools } from "@synapse/shared/admin-mcp/runner"
import { loadConfig, ConfigSchema } from "../src/config.js"
import { authenticator } from "../src/auth.js"
import { RestClient } from "../src/rest.js"
import {
  authorizeKeyRoute,
  generateApiKey,
  hashApiKey,
  issueDelegation,
  verifyDelegation,
} from "../../api/src/modules/admin-mcp/core.js"

const workspaceId = "11111111-1111-4111-8111-111111111111"
const keyId = "22222222-2222-4222-8222-222222222222"
test("shared permission registry matches every catalog tool", () => {
  assert.deepEqual(
    [...ADMIN_MCP_TOOLS].sort(),
    [...catalog, ...runnerTools].map((t) => t.name).sort()
  )
})
test("native Dokploy configuration needs no secret mount or login session", () => {
  const c = loadConfig({
    ADMIN_MCP_AUTH_MODE: ADMIN_MCP_AUTH_MODE.SYNAPSE,
    ADMIN_MCP_RESOURCE_URL: "https://mcp.example.com/mcp",
  })
  assert.equal(c.authMode, ADMIN_MCP_AUTH_MODE.SYNAPSE)
  assert.deepEqual(c.principals, [])
  assert.equal(c.writesEnabled, false)
  assert.throws(() =>
    loadConfig({ ADMIN_MCP_AUTH_MODE: ADMIN_MCP_AUTH_MODE.SYNAPSE })
  )
  assert.throws(() =>
    loadConfig({
      ADMIN_MCP_AUTH_MODE: ADMIN_MCP_AUTH_MODE.SYNAPSE,
      ADMIN_MCP_RESOURCE_URL: "https://mcp.example.com/mcp",
      ADMIN_MCP_WRITES_ENABLED: "yes",
    })
  )
})
test("MCP API keys are random and delegation is distinct, signed and short-lived", () => {
  const a = generateApiKey(),
    b = generateApiKey()
  assert.match(a, /^smcp_[A-Za-z0-9_-]{43}$/)
  assert.notEqual(a, b)
  assert.equal(hashApiKey(a).length, 64)
  assert(!hashApiKey(a).includes(a))
  const now = Date.now(),
    secret = "test-only-signing-secret"
  const delegated = issueDelegation(keyId, secret, now)
  assert(!delegated.includes(a))
  assert.equal(verifyDelegation(delegated, secret, now), keyId)
  assert.equal(verifyDelegation(delegated, "wrong-key", now), undefined)
  assert.equal(verifyDelegation(delegated, secret, now + 61000), undefined)
  assert.equal(verifyDelegation(delegated + ".extra", secret, now), undefined)
})
test("REST delegation cannot escape tools, workspaces, resource kinds or key management", () => {
  const policy = {
    workspaceIds: [workspaceId],
    tools: [ADMIN_MCP_TOOL.AGENTS_CREATE, ADMIN_MCP_TOOL.AGENTS_DELETE],
  }
  const create = {
    method: "POST",
    url: `/api/v1/workspaces/${workspaceId}/workspace-resources`,
    tool: ADMIN_MCP_TOOL.AGENTS_CREATE,
    body: { kind: "actor", displayName: "QA", role: "reviewer" },
  }
  assert(authorizeKeyRoute(policy, create))
  assert.equal(
    authorizeKeyRoute(policy, {
      ...create,
      body: { kind: "plugin_installation", pluginId: keyId },
    }),
    undefined
  )
  assert.equal(
    authorizeKeyRoute(policy, {
      ...create,
      url: `/api/v1/workspaces/${keyId}/workspace-resources`,
    }),
    undefined
  )
  assert.equal(
    authorizeKeyRoute(policy, {
      ...create,
      url: "/api/v1/platform/admin-mcp/keys",
    }),
    undefined
  )
  assert.equal(
    authorizeKeyRoute(policy, {
      ...create,
      tool: ADMIN_MCP_TOOL.PERMISSIONS_REPLACE,
    }),
    undefined
  )
  const deleting = authorizeKeyRoute(policy, {
    method: "DELETE",
    url: create.url + `/${keyId}`,
    tool: ADMIN_MCP_TOOL.AGENTS_DELETE,
    body: undefined,
  })
  assert.equal(deleting?.expectedKind, "actor")
  const preflight = authorizeKeyRoute(policy, {
    method: "GET",
    url: create.url + `/${keyId}`,
    tool: ADMIN_MCP_TOOL.AGENTS_DELETE,
    body: undefined,
  })
  assert.equal(preflight?.preflight, true)
  assert.equal(
    authorizeKeyRoute(policy, {
      method: "GET",
      url: `/api/v1/workspaces/${workspaceId}/actors/${keyId}`,
      tool: ADMIN_MCP_TOOL.AGENTS_DELETE,
      body: undefined,
    }),
    undefined
  )
})
test("native auth exchanges API key on every request, handles revocation and forwards only delegated credential", async () => {
  const c = ConfigSchema.parse({
    authMode: ADMIN_MCP_AUTH_MODE.SYNAPSE,
    apiUrl: "http://api:3001",
    resourceUrl: "https://mcp.example.com/mcp",
  })
  const rawKey = generateApiKey()
  const delegated = issueDelegation(keyId, "test-only-signing-secret")
  const original = globalThis.fetch
  let revoked = false,
    exchanges = 0
  const calls: { url: string; auth: string | null; tool: string | null }[] = []
  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit
  ) => {
    const headers = new Headers(init?.headers)
    const url = String(input)
    calls.push({
      url,
      auth: headers.get("authorization"),
      tool: headers.get("x-synapse-mcp-tool"),
    })
    if (url.endsWith("/exchange")) {
      exchanges++
      return new Response(
        JSON.stringify({
          data: {
            id: keyId,
            expiresAt: dateToIsoInstant(new Date(Date.now() + 60000)),
            tools: [ADMIN_MCP_TOOL.AGENTS_LIST],
            workspaceIds: [workspaceId],
            synapseToken: delegated,
          },
        }),
        { status: revoked ? 401 : 200 }
      )
    }
    return new Response(JSON.stringify({ data: [] }))
  }) as typeof fetch
  try {
    const authenticate = authenticator(c)
    const principal = await authenticate(`Bearer ${rawKey}`)
    assert(principal)
    await new RestClient(c, principal, ADMIN_MCP_TOOL.AGENTS_LIST).request(
      "GET",
      `/api/v1/workspaces/${workspaceId}/actors/`
    )
    assert.equal(calls.at(-1)?.auth, `Bearer ${delegated}`)
    assert.notEqual(calls.at(-1)?.auth, `Bearer ${rawKey}`)
    assert.equal(calls.at(-1)?.tool, ADMIN_MCP_TOOL.AGENTS_LIST)
    revoked = true
    assert.equal(await authenticate(`Bearer ${rawKey}`), undefined)
    assert.equal(exchanges, 2)
    assert.equal(await authenticate("Bearer malformed"), undefined)
  } finally {
    globalThis.fetch = original
  }
})
