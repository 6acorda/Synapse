import { sql } from "kysely"
import { db } from "../kysely.js"

/** Additive extension: leaves schema.sql and its production bootstrap hash intact. */
export async function ensureAdminMcpKeyStorage() {
  await db.transaction().execute(async (trx) => {
    await sql`SELECT pg_advisory_xact_lock(922337203685477001)`.execute(trx)
    await sql`
    CREATE TABLE IF NOT EXISTS admin_mcp_keys (
      id UUID PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      policy JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      CHECK (expires_at > created_at)
    )
  `.execute(trx)
    await sql`CREATE INDEX IF NOT EXISTS admin_mcp_keys_owner_idx ON admin_mcp_keys(user_id)`.execute(
      trx
    )
  })
}
