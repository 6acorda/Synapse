import { readFileSync } from "node:fs"
import { z } from "zod"
import {
  ADMIN_MCP_AUTH_MODE,
  ADMIN_MCP_AUTH_MODES,
  ADMIN_MCP_TOOLS,
} from "@synapse/shared"

export const PrincipalSchema = z
  .strictObject({
    id: z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/),
    tokenSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    oauthSubject: z.string().min(1).optional(),
    expiresAt: z.iso.datetime(),
    synapseToken: z.string().min(16),
    tools: z.array(z.enum(ADMIN_MCP_TOOLS)).min(1),
    workspaceIds: z.union([z.literal("*"), z.array(z.uuid()).min(1)]),
  })
  .refine(
    (p) => p.tokenSha256 || p.oauthSubject,
    "Configure static token hash or OAuth subject"
  )
export type Principal = z.infer<typeof PrincipalSchema>
const httpsUrl = z.url().refine((s) => {
  const u = new URL(s)
  return u.protocol === "https:" && !u.username && !u.password && !u.hash
}, "HTTPS without embedded credentials required")
export const ConfigSchema = z
  .strictObject({
    authMode: z.enum(ADMIN_MCP_AUTH_MODES).default(ADMIN_MCP_AUTH_MODE.STATIC),
    apiUrl: z.url().refine((s) => {
      const u = new URL(s)
      return (
        ["http:", "https:"].includes(u.protocol) &&
        !u.username &&
        !u.password &&
        u.pathname === "/" &&
        !u.search &&
        !u.hash
      )
    }, "API URL must be an origin without credentials or path"),
    resourceUrl: z.url().refine((s) => {
      const u = new URL(s)
      return (
        !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        u.pathname === "/mcp" &&
        (u.protocol === "https:" ||
          (u.protocol === "http:" &&
            ["127.0.0.1", "localhost", "synapse-dev-runner"].includes(
              u.hostname
            )))
      )
    }, "Resource must be HTTPS /mcp (HTTP only for loopback or internal synapse-dev-runner)"),
    host: z.string().default("127.0.0.1"),
    port: z.coerce.number().int().min(0).max(65535).default(3100),
    writesEnabled: z.boolean().default(false),
    deletesEnabled: z.boolean().default(false),
    allowedOrigins: z
      .array(
        httpsUrl.refine((s) => {
          const u = new URL(s)
          return u.pathname === "/" && !u.search && s === u.origin
        }, "Expected an origin without path or trailing slash")
      )
      .default([]),
    oauth: z.strictObject({ issuer: httpsUrl, jwksUrl: httpsUrl }).optional(),
    principals: z.array(PrincipalSchema).default([]),
  })
  .superRefine((c, ctx) => {
    if (c.authMode === ADMIN_MCP_AUTH_MODE.STATIC && !c.principals.length)
      ctx.addIssue({
        code: "custom",
        message: "Static authentication requires principals",
      })
    for (const key of ["id", "tokenSha256", "oauthSubject"] as const) {
      const values = c.principals.map((p) => p[key]).filter(Boolean)
      if (new Set(values).size !== values.length)
        ctx.addIssue({ code: "custom", message: `Duplicate principal ${key}` })
    }
  })
export type Config = z.infer<typeof ConfigSchema>
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  if (env.ADMIN_MCP_AUTH_MODE === ADMIN_MCP_AUTH_MODE.SYNAPSE) {
    const flag = z.enum(["true", "false"]).transform((v) => v === "true")
    return ConfigSchema.parse({
      authMode: ADMIN_MCP_AUTH_MODE.SYNAPSE,
      apiUrl: env.ADMIN_MCP_API_URL ?? "http://api:3001",
      resourceUrl: env.ADMIN_MCP_RESOURCE_URL,
      host: env.ADMIN_MCP_HOST ?? "0.0.0.0",
      port: 3100,
      writesEnabled: flag.parse(env.ADMIN_MCP_WRITES_ENABLED ?? "false"),
      deletesEnabled: flag.parse(env.ADMIN_MCP_DELETES_ENABLED ?? "false"),
    })
  }
  // Static mode remains available for existing private/file-based setups.
  return ConfigSchema.parse(
    JSON.parse(
      readFileSync(
        env.ADMIN_MCP_CONFIG_FILE ?? "/run/secrets/admin-mcp.json",
        "utf8"
      )
    )
  )
}
