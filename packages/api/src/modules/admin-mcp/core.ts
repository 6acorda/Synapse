import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"
import { z } from "zod"
import { ADMIN_MCP_TOOL } from "@synapse/shared"
import { catalog, resourceKinds } from "@synapse/shared/admin-mcp"
import type { AdminMcpPolicy } from "./repo.types.js"

export const DELEGATION_PREFIX = "synapse_mcp_session."
export function hashApiKey(value: string) {
  return createHash("sha256").update(value).digest("hex")
}
export function generateApiKey() {
  return `smcp_${randomBytes(32).toString("base64url")}`
}
function signature(payload: string, secret: string) {
  return createHmac("sha256", secret)
    .update(`synapse-admin-mcp-delegation-v1:${payload}`)
    .digest()
}
export function issueDelegation(id: string, secret: string, now = Date.now()) {
  const payload = Buffer.from(
    JSON.stringify({ keyId: id, exp: Math.floor(now / 1000) + 60 })
  ).toString("base64url")
  return (
    DELEGATION_PREFIX +
    payload +
    "." +
    signature(payload, secret).toString("base64url")
  )
}
export function verifyDelegation(
  value: string,
  secret: string,
  now = Date.now()
): string | undefined {
  if (!value.startsWith(DELEGATION_PREFIX) || value.length > 2048) return
  try {
    const [payload, encoded, extra] = value
      .slice(DELEGATION_PREFIX.length)
      .split(".")
    if (!payload || !encoded || extra !== undefined) return
    const sig = Buffer.from(encoded, "base64url")
    const expected = signature(payload, secret)
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected))
      return
    const data = z
      .strictObject({ keyId: z.uuid(), exp: z.number().int() })
      .parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")))
    return data.exp > Math.floor(now / 1000) ? data.keyId : undefined
  } catch {
    return
  }
}
export function authorizeKeyRoute(
  policy: AdminMcpPolicy,
  request: { method: string; url: string; body: unknown; tool: unknown }
) {
  const tool = catalog.find(
    (t) =>
      t.name === request.tool &&
      policy.tools.includes(t.name as (typeof policy.tools)[number])
  )
  if (!tool) return
  const url = new URL(request.url, "http://synapse.internal")
  const names: string[] = []
  const expression = tool.path
    .replace(/\/$/, "")
    .replace(/:([A-Za-z]+)/g, (_, name: string) => {
      names.push(name)
      return "([^/]+)"
    })
  const match = url.pathname.match(new RegExp(`^${expression}/?$`))
  let input: Record<string, unknown>
  let preflight = false
  if (match && request.method === tool.method) {
    let params: Record<string, string>
    try {
      params = Object.fromEntries(
        names.map((name, i) => [name, decodeURIComponent(match[i + 1])])
      )
    } catch {
      return
    }
    const parsed = tool.schema.safeParse({
      ...params,
      ...(request.body === undefined ? {} : { body: request.body }),
      ...(url.search ? { query: Object.fromEntries(url.searchParams) } : {}),
    })
    if (!parsed.success) return
    input = parsed.data
  } else {
    // Existing REST client checks the kind before a resource update/delete.
    const expected = resourceKinds[tool.name.split("_")[0]]
    const check = url.pathname.match(
      /^\/api\/v1\/workspaces\/([^/]+)\/workspace-resources\/([^/]+)$/
    )
    if (
      !expected ||
      !["PUT", "DELETE"].includes(tool.method) ||
      request.method !== "GET" ||
      !check
    )
      return
    if (
      !z.uuid().safeParse(check[1]).success ||
      !z.uuid().safeParse(check[2]).success
    )
      return
    input = { workspaceId: check[1], resourceId: check[2] }
    preflight = true
  }
  const workspaceId = input.workspaceId as string | undefined
  if (
    workspaceId &&
    policy.workspaceIds !== "*" &&
    !policy.workspaceIds.includes(workspaceId)
  )
    return
  if (
    tool.name === ADMIN_MCP_TOOL.WORKSPACES_CREATE &&
    policy.workspaceIds !== "*"
  )
    return
  return {
    tool,
    workspaceId,
    resourceId: input.resourceId as string | undefined,
    expectedKind: resourceKinds[tool.name.split("_")[0]],
    preflight,
  }
}
