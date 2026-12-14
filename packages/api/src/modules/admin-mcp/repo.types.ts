import type { z } from "zod"
import type { AdminMcpKeyPolicySchema } from "@synapse/shared/schemas"
export type AdminMcpPolicy = z.infer<typeof AdminMcpKeyPolicySchema>
export type AdminMcpKeyRecord = AdminMcpPolicy & {
  id: string
  userId: string
  email: string
  name: string
  prefix: string
  createdAt: Date
  expiresAt: Date
  revokedAt: Date | null
}
