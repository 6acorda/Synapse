import {
  serializeInstant,
  serializeOptionalInstant,
} from "../../infrastructure/datetime.js"
import type { AdminMcpKeyRecord } from "./repo.types.js"
export function presentAdminMcpKey(key: AdminMcpKeyRecord) {
  return {
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    tools: key.tools,
    workspaceIds: key.workspaceIds,
    createdAt: serializeInstant(key.createdAt),
    expiresAt: serializeInstant(key.expiresAt),
    revokedAt: serializeOptionalInstant(key.revokedAt),
  }
}
export function presentAdminMcpExchange(
  record: AdminMcpKeyRecord,
  synapseToken: string
) {
  return {
    id: record.id,
    tools: record.tools,
    workspaceIds: record.workspaceIds,
    expiresAt: serializeInstant(record.expiresAt),
    synapseToken,
  }
}
