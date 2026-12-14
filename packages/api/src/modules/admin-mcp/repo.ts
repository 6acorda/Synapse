import type { ColumnType } from "kysely"
import { AdminMcpKeyPolicySchema } from "@synapse/shared/schemas"
import { db } from "../../infrastructure/database/kysely.js"
import type { AdminMcpKeyRecord, AdminMcpPolicy } from "./repo.types.js"

// This additive extension is separate from the upstream schema/hash/codegen cohort.
interface KeyTable {
  id: string
  userId: string
  name: string
  prefix: string
  tokenHash: string
  policy: ColumnType<unknown, string, string>
  createdAt: ColumnType<Date, Date | undefined, never>
  expiresAt: Date
  revokedAt: Date | null
}
const keys = db.withTables<{ adminMcpKeys: KeyTable }>()
const selection = [
  "k.id",
  "k.userId",
  "u.email",
  "k.name",
  "k.prefix",
  "k.policy",
  "k.createdAt",
  "k.expiresAt",
  "k.revokedAt",
] as const
function mapKeyRow(
  row: { policy: unknown } & Omit<AdminMcpKeyRecord, keyof AdminMcpPolicy>
): AdminMcpKeyRecord {
  const policy = AdminMcpKeyPolicySchema.parse(row.policy)
  return {
    id: row.id,
    userId: row.userId,
    email: row.email,
    name: row.name,
    prefix: row.prefix,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    ...policy,
  }
}
function visibleKeys() {
  return keys
    .selectFrom("adminMcpKeys as k")
    .innerJoin("users as u", "u.id", "k.userId")
    .select(selection)
    .where("u.deletedAt", "is", null)
}
export async function listKeys(userId: string): Promise<AdminMcpKeyRecord[]> {
  return (
    await visibleKeys()
      .where("k.userId", "=", userId)
      .orderBy("k.createdAt", "desc")
      .execute()
  ).map(mapKeyRow)
}
export async function findKey(
  input: { id: string } | { hash: string }
): Promise<AdminMcpKeyRecord | undefined> {
  const query = visibleKeys()
  const row =
    "id" in input
      ? await query.where("k.id", "=", input.id).executeTakeFirst()
      : await query.where("k.tokenHash", "=", input.hash).executeTakeFirst()
  return row ? mapKeyRow(row) : undefined
}
export async function insertKey(input: {
  id: string
  userId: string
  name: string
  prefix: string
  tokenHash: string
  policy: AdminMcpPolicy
  expiresAt: Date
}) {
  await keys
    .insertInto("adminMcpKeys")
    .values({ ...input, policy: JSON.stringify(input.policy), revokedAt: null })
    .execute()
  return (await findKey({ id: input.id }))!
}
export async function revokeKey(id: string, userId: string): Promise<boolean> {
  const result = await keys
    .updateTable("adminMcpKeys")
    .set({ revokedAt: new Date() })
    .where("id", "=", id)
    .where("userId", "=", userId)
    .where("revokedAt", "is", null)
    .executeTakeFirst()
  return result.numUpdatedRows > 0n
}
