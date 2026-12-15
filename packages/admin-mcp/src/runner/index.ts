import { mkdir } from "node:fs/promises"
import { z } from "zod"
import { ADMIN_MCP_AUTH_MODE } from "@synapse/shared"
import { ConfigSchema } from "../config.js"
import { createHttpServer } from "../http.js"
import { audit } from "../tools.js"
import { RunnerJobs } from "./jobs.js"
import { runnerFactory } from "./server.js"

try {
  const workspaceId = z.uuid().parse(process.env.SYNAPSE_RUNNER_WORKSPACE_ID)
  const root = process.env.SYNAPSE_RUNNER_WORKSPACE_ROOT ?? "/workspace"
  await mkdir(root, { recursive: true })
  const writes =
    z
      .enum(["true", "false"])
      .parse(process.env.SYNAPSE_RUNNER_EXECUTION_ENABLED ?? "false") === "true"
  const config = ConfigSchema.parse({
    authMode: ADMIN_MCP_AUTH_MODE.SYNAPSE,
    apiUrl:
      process.env.ADMIN_MCP_API_URL ?? "http://synapse-admin-mcp-api:3001",
    resourceUrl: "http://synapse-dev-runner:3100/mcp",
    host: "0.0.0.0",
    port: 3100,
    writesEnabled: writes,
  })
  const jobs = new RunnerJobs(root)
  const server = createHttpServer(
    config,
    audit,
    runnerFactory(jobs, workspaceId)
  )
  server.on("error", () => {
    process.stderr.write('{"domain":"dev-runner","event":"listen_failed"}\n')
    process.exitCode = 1
  })
  server.listen(config.port, config.host)
  const stop = () => {
    jobs.close()
    server.close(() => {
      process.exitCode = 0
    })
    setTimeout(() => server.closeAllConnections(), 5000).unref()
  }
  process.once("SIGTERM", stop)
  process.once("SIGINT", stop)
} catch {
  process.stderr.write(
    '{"domain":"dev-runner","event":"configuration_invalid"}\n'
  )
  process.exitCode = 1
}
