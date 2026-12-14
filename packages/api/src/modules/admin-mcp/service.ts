import type { FastifyRequest } from "fastify"
import { config } from "../../config/index.js"
import { createLogger } from "../../infrastructure/logger/index.js"
import { isPlatformSuperAdmin } from "../platform/admin-service.js"
import { getWorkspaceResourceInventoryDetail } from "../workspace-resources/service.js"
import * as repo from "./repo.js"
import { authorizeKeyRoute } from "./core.js"
import { createKeyManager } from "./key-manager.js"

const log = createLogger("audit")
const manager = createKeyManager({
  isAdministrator: isPlatformSuperAdmin,
  list: repo.listKeys,
  find: repo.findKey,
  insert: repo.insertKey,
  revoke: repo.revokeKey,
  signingSecret: config.auth.secret,
  audit: (event) => log.info(event, "Administrative MCP key lifecycle"),
})
export const listAdminMcpKeys = manager.list
export const createAdminMcpKey = manager.create
export const revokeAdminMcpKey = manager.revoke
export const exchangeAdminMcpKey = manager.exchange

export async function authenticateAdminMcpDelegation(
  request: FastifyRequest,
  token: string
) {
  // No cache: recheck revocation, expiry, live user and platform access on every REST call.
  const record = await manager.delegation(token)
  if (!record) return null
  const scope = authorizeKeyRoute(record, {
    method: request.method,
    url: request.url,
    body: request.body,
    tool: request.headers["x-synapse-mcp-tool"],
  })
  if (!scope) return null
  if (scope.expectedKind && scope.resourceId && scope.workspaceId) {
    try {
      const resource = await getWorkspaceResourceInventoryDetail({
        resourceId: scope.resourceId,
        workspaceId: scope.workspaceId,
        userId: record.userId,
      })
      if (resource.kind !== scope.expectedKind) return null
    } catch {
      return null
    }
  }
  return {
    user: { id: record.userId, email: record.email },
    session: { id: `mcp:${record.id}` },
    adminMcpWorkspaceIds: record.workspaceIds,
  }
}
