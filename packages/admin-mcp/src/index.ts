import { loadConfig } from "./config.js"
import { createHttpServer } from "./http.js"

try {
  const config = loadConfig()
  const server = createHttpServer(config)
  server.listen(config.port, config.host)
  server.on("error", () => {
    process.stderr.write('{"domain":"admin-mcp","event":"listen_failed"}\n')
    process.exitCode = 1
  })
  const shutdown = () => {
    server.close(() => {
      process.exitCode = 0
    })
    setTimeout(() => {
      server.closeAllConnections()
    }, 25000).unref()
  }
  process.once("SIGTERM", shutdown)
  process.once("SIGINT", shutdown)
} catch {
  // Zod issues and file errors may include credentials/paths: do not print them.
  process.stderr.write(
    '{"domain":"admin-mcp","event":"configuration_invalid"}\n'
  )
  process.exitCode = 1
}
