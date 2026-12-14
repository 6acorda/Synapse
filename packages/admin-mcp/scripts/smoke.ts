import { readFileSync, writeFileSync } from "node:fs"
import { isAbsolute } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { z } from "zod"

// Read-only: use an explicitly scoped MCP principal. Never print tokens or payloads.
const client = new Client({
  name: "synapse-admin-inventory",
  version: "0.28.0",
})
try {
  const url = z.url().parse(process.env.ADMIN_MCP_URL)
  const workspaceId = z.uuid().parse(process.env.ADMIN_MCP_WORKSPACE_ID)
  const token = readFileSync(process.env.ADMIN_MCP_TOKEN_FILE!, "utf8").trim()
  const snapshot: Record<string, unknown> = {
    capturedAt: new Date().toISOString(),
    workspaceId,
  }
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    })
  )
  const available = new Set((await client.listTools()).tools.map((t) => t.name))
  let failed = false
  async function call(name: string, args: Record<string, unknown> = {}) {
    if (!available.has(name)) {
      failed = true
      snapshot[name] = { blocked: "tool_not_granted" }
      return undefined
    }
    const result = await client.callTool({ name, arguments: args })
    if (result.isError) {
      failed = true
      snapshot[name] = { blocked: true }
      return undefined
    }
    const content = result.content as Array<{ type: string; text?: string }>
    const data = JSON.parse(content.find((c) => c.type === "text")!.text!)
    snapshot[name] = data
    process.stdout.write(`${name}: ok\n`)
    return data
  }
  await call("health_get")
  await call("workspaces_list")
  for (const name of [
    "workspaces_get",
    "agents_list",
    "agents_tree",
    "resources_list",
    "model_groups_list",
    "users_list",
    "workspace_access_list",
    "invites_list",
    "memories_list",
    "skills_list",
    "plugins_list",
    "conversations_list",
    "runners_list",
    "remote_agents_list",
  ])
    await call(name, { workspaceId })
  // Store detailed agent configuration, permissions, models and version dependencies.
  const agents = snapshot.agents_list
  const details: unknown[] = []
  if (Array.isArray(agents))
    for (const actor of agents) {
      const id = z.uuid().parse(actor.id)
      details.push({
        actor: await call("agents_get", { workspaceId, actorId: id }),
        versions: await call("agents_versions", { workspaceId, actorId: id }),
        models: await call("agent_models_get", { workspaceId, actorId: id }),
        grants: await call("permissions_list", { workspaceId, resourceId: id }),
      })
    }
  snapshot.agentDetails = details
  snapshot.complete = !failed
  const output = process.env.ADMIN_MCP_INVENTORY_PATH
  if (output) {
    if (!isAbsolute(output)) throw new Error()
    writeFileSync(output, JSON.stringify(snapshot, null, 2) + "\n", {
      mode: 0o600,
      flag: "wx",
    })
    process.stdout.write("Inventário salvo com acesso restrito.\n")
  }
  if (failed) {
    process.stderr.write(
      "Validação incompleta: existem ferramentas bloqueadas ou endpoints com falha.\n"
    )
    process.exitCode = 1
  }
} catch {
  process.stderr.write(
    "Validação não concluída. Verifique URL, rede, arquivo de token, workspace, autenticação e grants; nenhum segredo foi exibido.\n"
  )
  process.exitCode = 1
} finally {
  await client.close().catch(() => undefined)
}
