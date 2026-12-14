import { z } from "zod"
import { ADMIN_MCP_TOOLS } from "../constants/admin-mcp.js"
import { IsoInstantStringSchema } from "./datetime.js"

export const AdminMcpKeyPolicySchema = z.strictObject({
  tools: z.array(z.enum(ADMIN_MCP_TOOLS)).min(1).max(ADMIN_MCP_TOOLS.length),
  workspaceIds: z.union([z.literal("*"), z.array(z.uuid()).min(1).max(100)]),
})
export const AdminMcpKeyCreateInputSchema = AdminMcpKeyPolicySchema.extend({
  name: z.string().trim().min(1).max(80),
  expiresAt: z.iso.datetime(),
})
export type AdminMcpKeyCreateInput = z.infer<
  typeof AdminMcpKeyCreateInputSchema
>
export const AdminMcpKeyViewSchema = AdminMcpKeyPolicySchema.extend({
  id: z.uuid(),
  name: z.string(),
  prefix: z.string(),
  createdAt: IsoInstantStringSchema,
  expiresAt: IsoInstantStringSchema,
  revokedAt: IsoInstantStringSchema.optional(),
})
export type AdminMcpKeyView = z.infer<typeof AdminMcpKeyViewSchema>
export const AdminMcpKeyCreatedViewSchema = z.strictObject({
  key: AdminMcpKeyViewSchema,
  apiKey: z.string(),
})
export type AdminMcpKeyCreatedView = z.infer<
  typeof AdminMcpKeyCreatedViewSchema
>
export const AdminMcpKeyListViewSchema = z.array(AdminMcpKeyViewSchema)
export const AdminMcpExchangeViewSchema = AdminMcpKeyPolicySchema.extend({
  id: z.uuid(),
  expiresAt: IsoInstantStringSchema,
  synapseToken: z.string().min(16),
})
export const AdminMcpSettingsViewSchema = z.strictObject({
  url: z.url(),
  tools: z.array(
    z.strictObject({
      name: z.enum(ADMIN_MCP_TOOLS),
      description: z.string(),
      readOnly: z.boolean(),
    })
  ),
})
export type AdminMcpSettingsView = z.infer<typeof AdminMcpSettingsViewSchema>
