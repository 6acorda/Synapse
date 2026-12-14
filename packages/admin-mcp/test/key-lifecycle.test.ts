import { test } from "node:test"
import assert from "node:assert/strict"
import { ADMIN_MCP_TOOL } from "@synapse/shared"
import { createKeyManager } from "../../api/src/modules/admin-mcp/key-manager.js"
import type { AdminMcpKeyRecord } from "../../api/src/modules/admin-mcp/repo.types.js"

const userId = "11111111-1111-4111-8111-111111111111"
const otherUserId = "22222222-2222-4222-8222-222222222222"
test("key lifecycle stores only a hash and revocation/expiry/admin removal invalidate even issued delegations", async () => {
  let administrator = true,
    now = Date.now()
  const rows = new Map<string, AdminMcpKeyRecord & { tokenHash: string }>()
  const events: unknown[] = []
  const manager = createKeyManager({
    signingSecret: "test-only-secret",
    now: () => now,
    isAdministrator: async () => administrator,
    list: async (owner) => [...rows.values()].filter((r) => r.userId === owner),
    find: async (input) =>
      [...rows.values()].find((r) =>
        "id" in input ? r.id === input.id : r.tokenHash === input.hash
      ),
    insert: async (input) => {
      const row = {
        ...input,
        ...input.policy,
        email: "admin@example.invalid",
        revokedAt: null,
        createdAt: new Date(now),
      }
      rows.set(row.id, row)
      return row
    },
    revoke: async (id, owner) => {
      const row = rows.get(id)
      if (!row || row.userId !== owner) return false
      row.revokedAt = new Date(now)
      return true
    },
    audit: (event) => events.push(event),
  })
  const input = {
    name: "Codex",
    tools: [ADMIN_MCP_TOOL.AGENTS_LIST],
    workspaceIds: [userId],
    expiresAt: new Date(now + 3600000).toISOString(),
  }
  const first = await manager.create(userId, input)
  assert(!JSON.stringify([...rows.values()]).includes(first.apiKey))
  assert(!JSON.stringify(events).includes(first.apiKey))
  const exchanged = await manager.exchange(first.apiKey)
  assert(exchanged)
  assert(await manager.delegation(exchanged.synapseToken))
  assert.equal(await manager.revoke(otherUserId, first.record.id), false)
  assert(await manager.exchange(first.apiKey))
  assert(await manager.revoke(userId, first.record.id))
  assert.equal(await manager.exchange(first.apiKey), undefined)
  assert.equal(await manager.delegation(exchanged.synapseToken), undefined)
  const second = await manager.create(userId, input)
  const active = await manager.exchange(second.apiKey)
  assert(active)
  administrator = false
  assert.equal(await manager.delegation(active.synapseToken), undefined)
  await assert.rejects(manager.create(userId, input), /MCP_ADMIN_FORBIDDEN/)
  administrator = true
  now += 3600001
  assert.equal(await manager.exchange(second.apiKey), undefined)
  await assert.rejects(
    manager.create(userId, {
      ...input,
      expiresAt: new Date(now - 1000).toISOString(),
    }),
    /INVALID_EXPIRATION/
  )
})
