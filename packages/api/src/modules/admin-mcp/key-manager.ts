import { randomUUID } from "node:crypto"
import type { AdminMcpKeyCreateInput } from "@synapse/shared/schemas"
import {
  generateApiKey,
  hashApiKey,
  issueDelegation,
  verifyDelegation,
} from "./core.js"
import type { AdminMcpKeyRecord, AdminMcpPolicy } from "./repo.types.js"

export interface KeyManagerDependencies {
  isAdministrator(userId: string): Promise<boolean>
  list(userId: string): Promise<AdminMcpKeyRecord[]>
  find(
    input: { id: string } | { hash: string }
  ): Promise<AdminMcpKeyRecord | undefined>
  insert(input: {
    id: string
    userId: string
    name: string
    prefix: string
    tokenHash: string
    policy: AdminMcpPolicy
    expiresAt: Date
  }): Promise<AdminMcpKeyRecord>
  revoke(id: string, userId: string): Promise<boolean>
  audit(event: { event: string; keyId: string; userId: string }): void
  signingSecret: string
  now?: () => number
}
export function createKeyManager(deps: KeyManagerDependencies) {
  const now = deps.now ?? Date.now
  async function requireAdministrator(userId: string) {
    if (!(await deps.isAdministrator(userId)))
      throw new Error("MCP_ADMIN_FORBIDDEN")
  }
  async function live(record: AdminMcpKeyRecord | undefined) {
    if (!record || record.revokedAt || record.expiresAt.getTime() <= now())
      return
    if (!(await deps.isAdministrator(record.userId))) return
    return record
  }
  return {
    async list(userId: string) {
      await requireAdministrator(userId)
      return deps.list(userId)
    },
    async create(userId: string, input: AdminMcpKeyCreateInput) {
      await requireAdministrator(userId)
      const expiresAt = new Date(input.expiresAt)
      if (
        !Number.isFinite(expiresAt.getTime()) ||
        expiresAt.getTime() <= now() ||
        expiresAt.getTime() > now() + 366 * 86400000
      )
        throw new Error("INVALID_EXPIRATION")
      const apiKey = generateApiKey()
      const record = await deps.insert({
        id: randomUUID(),
        userId,
        name: input.name,
        prefix: apiKey.slice(0, 13),
        tokenHash: hashApiKey(apiKey),
        policy: {
          tools: [...new Set(input.tools)],
          workspaceIds: input.workspaceIds,
        },
        expiresAt,
      })
      deps.audit({ event: "admin_mcp_key_created", keyId: record.id, userId })
      return { record, apiKey }
    },
    async revoke(userId: string, id: string) {
      await requireAdministrator(userId)
      const revoked = await deps.revoke(id, userId)
      if (revoked)
        deps.audit({ event: "admin_mcp_key_revoked", keyId: id, userId })
      return revoked
    },
    async exchange(token: string) {
      if (!/^smcp_[A-Za-z0-9_-]{43}$/.test(token)) return
      const record = await live(await deps.find({ hash: hashApiKey(token) }))
      return record
        ? {
            record,
            synapseToken: issueDelegation(record.id, deps.signingSecret, now()),
          }
        : undefined
    },
    async delegation(token: string) {
      const id = verifyDelegation(token, deps.signingSecret, now())
      return id ? live(await deps.find({ id })) : undefined
    },
  }
}
