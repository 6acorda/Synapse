import { test } from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { createServer } from "node:http"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose"
import { ConfigSchema, type Config } from "../src/config.js"
import { authenticator } from "../src/auth.js"
import { createMcp, type AuditEvent } from "../src/tools.js"
import { createHttpServer } from "../src/http.js"
import { catalog } from "../src/catalog.js"
import { redact } from "../src/rest.js"
import { dispatch } from "./http-harness.js"
import { teamProposal, modelCandidates } from "../src/team.js"

const workspaceId = "11111111-1111-4111-8111-111111111111"
const otherWorkspaceId = "22222222-2222-4222-8222-222222222222"
const resourceId = "33333333-3333-4333-8333-333333333333"
const clientToken = "test-only-client-token-never-valid-in-production"
const upstreamToken = "test-only-upstream-session-token"
function config(extra: Partial<Config> = {}): Config {
  return ConfigSchema.parse({
    apiUrl: "http://127.0.0.1:3001",
    resourceUrl: "http://127.0.0.1:3100/mcp",
    principals: [
      {
        id: "test",
        tokenSha256: createHash("sha256").update(clientToken).digest("hex"),
        synapseToken: upstreamToken,
        expiresAt: "2099-01-01T00:00:00.000Z",
        tools: catalog.map((t) => t.name),
        workspaceIds: [workspaceId],
      },
    ],
    ...extra,
  })
}
async function memoryClient(c: Config, events: AuditEvent[] = []) {
  const server = createMcp(c, c.principals[0], (e) => events.push(e))
  const client = new Client({ name: "test", version: "1" })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  await client.connect(b)
  return {
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}
test("configuration fails closed and rejects credential-bearing URLs and duplicate identities", () => {
  assert.throws(() => ConfigSchema.parse({}))
  assert.throws(() => config({ apiUrl: "https://user:password@example.com" }))
  assert.throws(() => config({ resourceUrl: "http://public.example.com/mcp" }))
  const c = config()
  assert.throws(() =>
    config({ principals: [c.principals[0], c.principals[0]] })
  )
  assert.throws(() =>
    config({ principals: [{ ...c.principals[0], tools: ["invented_tool"] }] })
  )
})
test("static authentication rejects missing, wrong and expired tokens", async () => {
  const c = config()
  const auth = authenticator(c)
  assert.equal(await auth(), undefined)
  assert.equal(await auth("Bearer invalid"), undefined)
  assert.equal((await auth(`Bearer ${clientToken}`))?.id, "test")
  c.principals[0].expiresAt = "2000-01-01T00:00:00.000Z"
  assert.equal(await auth(`Bearer ${clientToken}`), undefined)
})
test("OAuth verifies signature, issuer, audience, expiration, subject and intersects tool scopes", async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256")
  const publicJwk = await exportJWK(publicKey)
  const c = config({
    oauth: {
      issuer: "https://issuer.example.com",
      jwksUrl: "https://issuer.example.com/jwks",
    },
  })
  c.principals[0].oauthSubject = "user-123"
  const auth = authenticator(c, createLocalJWKSet({ keys: [publicJwk] }))
  const sign = (
    aud = c.resourceUrl,
    subject = "user-123",
    issuer = c.oauth!.issuer,
    exp = "2m"
  ) =>
    new SignJWT({ scope: "synapse:agents_list" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(issuer)
      .setAudience(aud)
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(privateKey)
  assert.deepEqual((await auth(`Bearer ${await sign()}`))?.tools, [
    "agents_list",
  ])
  for (const token of [
    await sign("https://wrong.example.com"),
    await sign(c.resourceUrl, "other"),
    await sign(c.resourceUrl, "user-123", "https://wrong.example.com"),
    await sign(c.resourceUrl, "user-123", c.oauth!.issuer, "-1s"),
  ])
    assert.equal(await auth(`Bearer ${token}`), undefined)
  const forged = (await sign()).slice(0, -20) + "a".repeat(20)
  assert.equal(await auth(`Bearer ${forged}`), undefined)
})
test("default tool discovery is read-only and every advertised input schema is convertible", async () => {
  const c = config()
  const m = await memoryClient(c)
  try {
    const list = await m.client.listTools()
    assert(list.tools.length > 15)
    assert(list.tools.every((t) => t.annotations?.readOnlyHint))
    const all = await memoryClient({
      ...c,
      writesEnabled: true,
      deletesEnabled: true,
      principals: [{ ...c.principals[0], workspaceIds: "*" }],
    })
    try {
      assert.equal((await all.client.listTools()).tools.length, catalog.length)
    } finally {
      await all.close()
    }
    const result = await m.client.callTool({
      name: "agents_delete",
      arguments: { workspaceId, resourceId },
    })
    assert.equal(result.isError, true)
    assert(JSON.stringify(result).includes("TOOL_FORBIDDEN"))
  } finally {
    await m.close()
  }
})
test("tool and workspace boundaries, invalid payloads and path injection fail before REST", async () => {
  const events: AuditEvent[] = []
  const m = await memoryClient(config(), events)
  try {
    for (const args of [
      { workspaceId: otherWorkspaceId },
      { workspaceId: "../auth/me" },
      { workspaceId, arbitraryUrl: "https://evil.example" },
    ]) {
      const result = await m.client.callTool({
        name: "agents_list",
        arguments: args,
      })
      assert.equal(result.isError, true)
    }
    assert.equal(events.length, 3)
    assert(events.every((e) => !JSON.stringify(e).includes("arbitraryUrl")))
  } finally {
    await m.close()
  }
})
test("redaction recursively removes API keys, tokens and known secret echoes", () => {
  assert.deepEqual(
    redact(
      {
        apiKey: "a",
        config: [{ access_token: "b", text: `echo ${upstreamToken}` }],
      },
      [upstreamToken]
    ),
    {
      apiKey: "[REDACTED]",
      config: [{ access_token: "[REDACTED]", text: "echo [REDACTED]" }],
    }
  )
})
test("tool allowlists and workspace creation cannot be bypassed by calling hidden tools", async () => {
  const c = config({ writesEnabled: true, deletesEnabled: true })
  c.principals[0].tools = ["health_get", "workspaces_create"]
  const m = await memoryClient(c)
  try {
    assert.deepEqual(
      (await m.client.listTools()).tools.map((t) => t.name),
      ["health_get"]
    )
    for (const [name, args] of [
      ["agents_list", { workspaceId }],
      ["workspaces_create", { body: { name: "Forbidden" } }],
    ] as const) {
      const result = await m.client.callTool({ name, arguments: args })
      assert.equal(result.isError, true)
      assert(JSON.stringify(result).includes("TOOL_FORBIDDEN"))
    }
  } finally {
    await m.close()
  }
})
test("OAuth protected-resource discovery and unauthorized challenge agree on canonical audience", async () => {
  const c = config({
    oauth: {
      issuer: "https://issuer.example.com",
      jwksUrl: "https://issuer.example.com/jwks",
    },
  })
  const http = createHttpServer(c, () => undefined)
  const denied = await dispatch(http, c.resourceUrl)
  assert.equal(denied.status, 401)
  assert.equal(
    denied.headers.get("www-authenticate"),
    'Bearer resource_metadata="http://127.0.0.1:3100/.well-known/oauth-protected-resource/mcp"'
  )
  const metadata = await dispatch(
    http,
    "http://127.0.0.1:3100/.well-known/oauth-protected-resource/mcp"
  )
  const body = await metadata.json()
  assert.equal(body.resource, c.resourceUrl)
  assert.deepEqual(body.authorization_servers, [c.oauth!.issuer])
  assert(body.scopes_supported.includes("synapse:agents_list"))
  http.close()
})
test("eight replacement agents have valid shared contracts, Portuguese instructions and no implicit grants or model ranking", () => {
  const proposal = teamProposal()
  assert.equal(proposal.length, 8)
  assert.equal(modelCandidates.length, 3)
  const keys = new Set(proposal.map((p) => p.key))
  assert.equal(keys.size, 8)
  for (const p of proposal) {
    if (p.parentKey) assert(keys.has(p.parentKey))
    assert.equal(p.body.kind, "actor")
    if (p.body.kind !== "actor") throw new Error()
    assert.equal(p.body.canRepresentUser, false)
    assert.deepEqual(p.body.grants, [])
    assert(
      p.body.docs?.some((d) =>
        JSON.stringify(d.content).includes("PRD → TechSpec")
      )
    )
  }
})
test("HTTP SDK transport and REST adapter enforce authorization and safe failures end to end", async () => {
  const upstream: {
    path: string
    method: string
    auth?: string
    body: string
  }[] = []
  let upstreamStatus = 200
  let kind = "actor"
  const api = createServer(async (req, res) => {
    let body = ""
    for await (const chunk of req) body += chunk
    upstream.push({
      path: req.url!,
      method: req.method!,
      auth: req.headers.authorization,
      body,
    })
    res.setHeader("content-type", "application/json")
    res.statusCode = upstreamStatus
    if (upstreamStatus !== 200)
      return res.end(JSON.stringify({ error: upstreamToken }))
    if (req.method === "DELETE") {
      res.statusCode = 204
      return res.end()
    }
    if (req.url === "/api/v1/workspaces")
      return res.end(
        JSON.stringify({
          data: [{ id: workspaceId }, { id: otherWorkspaceId }],
        })
      )
    if (req.url?.endsWith(`/workspace-resources/${resourceId}`))
      return res.end(JSON.stringify({ data: { resource: { kind } } }))
    return res.end(
      JSON.stringify({ data: { ok: true, apiKey: "must-not-return" } })
    )
  })
  const c = config({
    apiUrl: "http://127.0.0.1:3001",
    writesEnabled: true,
    deletesEnabled: true,
  })
  const events: AuditEvent[] = []
  const http = createHttpServer(c, (e) => events.push(e))
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (
    url: string | URL | Request,
    init?: RequestInit
  ) => {
    const target = url instanceof Request ? url.url : String(url)
    return dispatch(new URL(target).port === "3001" ? api : http, target, init)
  }) as typeof fetch
  const client = new Client({ name: "http-test", version: "1" })
  try {
    assert.equal((await fetch(c.resourceUrl)).status, 401)
    assert.equal(
      (
        await fetch(c.resourceUrl, {
          headers: {
            authorization: `Bearer ${clientToken}`,
            origin: "https://evil.example",
          },
        })
      ).status,
      403
    )
    assert.equal(
      (await fetch(c.resourceUrl, { headers: { host: "evil.example" } }))
        .status,
      421
    )
    assert.equal(
      (await fetch(c.resourceUrl.replace("/mcp", "/healthz"))).status,
      200
    )
    await client.connect(
      new StreamableHTTPClientTransport(new URL(c.resourceUrl), {
        requestInit: { headers: { authorization: `Bearer ${clientToken}` } },
      })
    )
    assert(
      (await client.listTools()).tools.some((t) => t.name === "agents_create")
    )
    const list = await client.callTool({
      name: "workspaces_list",
      arguments: {},
    })
    assert.equal(JSON.parse((list.content as any)[0].text).length, 1)
    const result = await client.callTool({
      name: "agents_list",
      arguments: { workspaceId },
    })
    assert(!JSON.stringify(result).includes("must-not-return"))
    assert.equal(upstream.at(-1)?.auth, `Bearer ${upstreamToken}`)
    assert(!upstream.at(-1)?.auth?.includes(clientToken))
    const create = await client.callTool({
      name: "agents_create",
      arguments: {
        workspaceId,
        body: { kind: "actor", displayName: "QA", role: "reviewer" },
      },
    })
    assert.notEqual(create.isError, true)
    assert(upstream.at(-1)?.path.endsWith("workspace-resources"))
    kind = "plugin_installation"
    const denied = await client.callTool({
      name: "agents_delete",
      arguments: { workspaceId, resourceId },
    })
    assert(JSON.stringify(denied).includes("RESOURCE_KIND_MISMATCH"))
    kind = "actor"
    assert.notEqual(
      (
        await client.callTool({
          name: "agents_delete",
          arguments: { workspaceId, resourceId },
        })
      ).isError,
      true
    )
    upstreamStatus = 403
    const forbidden = await client.callTool({
      name: "agents_list",
      arguments: { workspaceId },
    })
    assert.equal(forbidden.isError, true)
    assert(JSON.stringify(forbidden).includes("403"))
    assert(!JSON.stringify(forbidden).includes(upstreamToken))
    assert(!JSON.stringify(events).includes(upstreamToken))
    assert(!JSON.stringify(events).includes(clientToken))
    assert(!JSON.stringify(events).includes('"body"'))
  } finally {
    await client.close()
    globalThis.fetch = originalFetch
    http.close()
    api.close()
  }
})
