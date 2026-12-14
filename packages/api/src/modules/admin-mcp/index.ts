import type { FastifyInstance } from "fastify"
import { registerAdminMcpRoutes } from "./controller.js"
import { authMiddleware } from "../../infrastructure/middleware/auth.js"
import { config } from "../../config/index.js"
import { isPlatformSuperAdmin } from "../platform/admin-service.js"
import {
  listAdminMcpKeys,
  createAdminMcpKey,
  revokeAdminMcpKey,
  exchangeAdminMcpKey,
} from "./service.js"
export default async function adminMcpModule(app: FastifyInstance) {
  registerAdminMcpRoutes(app, {
    authMiddleware,
    publicUrl: config.adminMcp.publicUrl,
    isAdministrator: isPlatformSuperAdmin,
    keys: {
      list: listAdminMcpKeys,
      create: createAdminMcpKey,
      revoke: revokeAdminMcpKey,
      exchange: exchangeAdminMcpKey,
    },
  })
}
