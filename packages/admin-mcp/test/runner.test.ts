import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { ADMIN_MCP_AUTH_MODE, ADMIN_MCP_TOOL } from "@synapse/shared"
import { runnerTools } from "@synapse/shared/admin-mcp/runner"
import { ConfigSchema, type Principal } from "../src/config.js"
import { RunnerJobs } from "../src/runner/jobs.js"
import { runnerFactory } from "../src/runner/server.js"

const workspaceId = "11111111-1111-4111-8111-111111111111"
async function finished(jobs: RunnerJobs, owner: string, id: string) {
  for (let n = 0; n < 150; n++) {
    const j = jobs.get(owner, id)
    if (j.state !== "running") return j
    await delay(20)
  }
  throw new Error("Job did not finish")
}
test("runner executes in its workspace, filters credentials from child env and redacts joined output", async () => {
  const root = await mkdtemp(join(tmpdir(), "synapse-runner-test-"))
  const jobs = new RunnerJobs(root, {
    PATH: process.env.PATH,
    ADMIN_SECRET: "must-not-inherit",
    NINEROUTER_API_KEY: "split-secret-value",
  })
  try {
    const job = await jobs.start("key-a", {
      directory: ".",
      timeoutSeconds: 3,
      command:
        "printf '%s\\n' \"$PWD\"; printf '%s' \"${ADMIN_SECRET-unset}\"; printf 'split-secret-'; sleep 0.05; printf 'value'",
    })
    const result = await finished(jobs, "key-a", job.jobId)
    assert.equal(result.state, "completed")
    assert(result.stdout.includes(root))
    assert(result.stdout.includes("unset"))
    assert(result.stdout.includes("[REDACTED]"))
    assert(!result.stdout.includes("split-secret-value"))
    assert.throws(() => jobs.get("key-b", job.jobId), /JOB_NOT_FOUND/)
    assert.throws(() => jobs.cancel("key-b", job.jobId), /JOB_NOT_FOUND/)
  } finally {
    jobs.close()
    await rm(root, { recursive: true, force: true })
  }
})
test("runner rejects directory traversal and symlink escapes before spawning", async () => {
  const root = await mkdtemp(join(tmpdir(), "synapse-runner-test-"))
  const jobs = new RunnerJobs(root)
  try {
    await symlink(tmpdir(), join(root, "escape"))
    for (const directory of ["..", tmpdir(), "escape"])
      await assert.rejects(
        jobs.start("key", { directory, command: "true", timeoutSeconds: 1 }),
        /DIRECTORY_FORBIDDEN/
      )
    assert.equal(jobs.status().retainedJobs, 0)
  } finally {
    jobs.close()
    await rm(root, { recursive: true, force: true })
  }
})
test("runner caps concurrency and supports timeout/cancellation without losing job identity", async () => {
  const root = await mkdtemp(join(tmpdir(), "synapse-runner-test-"))
  const jobs = new RunnerJobs(root, process.env, 1)
  try {
    const first = await jobs.start("key", {
      directory: ".",
      command: "sleep 30",
      timeoutSeconds: 1,
    })
    await assert.rejects(
      jobs.start("key", { directory: ".", command: "true", timeoutSeconds: 1 }),
      /RUNNER_BUSY/
    )
    assert.equal((await finished(jobs, "key", first.jobId)).state, "timed_out")
    while (jobs.status().runningJobs) await delay(20)
    const second = await jobs.start("key", {
      directory: ".",
      command: "sleep 30",
      timeoutSeconds: 30,
    })
    assert.equal(jobs.cancel("key", second.jobId).state, "cancelled")
    while (jobs.status().runningJobs) await delay(20)
    const large = await jobs.start("key", {
      directory: ".",
      command: "python3 -c 'print(\"x\"*70000)'",
      timeoutSeconds: 3,
    })
    const result = await finished(jobs, "key", large.jobId)
    assert(result.truncated)
    assert(result.stdout.length <= 32768)
  } finally {
    jobs.close()
    await rm(root, { recursive: true, force: true })
  }
})
test("runner MCP enforces key scopes, workspace and execution switch through the SDK", async () => {
  const root = await mkdtemp(join(tmpdir(), "synapse-runner-test-"))
  const jobs = new RunnerJobs(root)
  const config = ConfigSchema.parse({
    authMode: ADMIN_MCP_AUTH_MODE.SYNAPSE,
    apiUrl: "http://api:3001",
    resourceUrl: "http://synapse-dev-runner:3100/mcp",
    writesEnabled: false,
  })
  const principal: Principal = {
    id: "test",
    synapseToken: "test-only-session",
    expiresAt: "2099-01-01T00:00:00.000Z",
    workspaceIds: [workspaceId],
    tools: runnerTools.map((t) => t.name),
  }
  const server = runnerFactory(jobs, workspaceId)(
    config,
    principal,
    () => undefined
  )
  const client = new Client({ name: "test", version: "1" })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  await client.connect(b)
  try {
    assert(
      (await client.listTools()).tools.every((t) => t.annotations?.readOnlyHint)
    )
    const denied = await client.callTool({
      name: ADMIN_MCP_TOOL.RUNNER_EXEC,
      arguments: { command: "touch unexpected" },
    })
    assert.equal(denied.isError, true)
    config.writesEnabled = true
    principal.tools = [
      ADMIN_MCP_TOOL.RUNNER_EXEC,
      ADMIN_MCP_TOOL.RUNNER_JOB_GET,
    ]
    const result = await client.callTool({
      name: ADMIN_MCP_TOOL.RUNNER_EXEC,
      arguments: { command: "printf success" },
    })
    assert.notEqual(result.isError, true)
    const id = JSON.parse((result.content as any)[0].text).jobId
    assert.equal((await finished(jobs, principal.id, id)).stdout, "success")
    principal.workspaceIds = ["22222222-2222-4222-8222-222222222222"]
    assert.equal((await client.listTools()).tools.length, 0)
    assert.equal(
      (
        await client.callTool({
          name: ADMIN_MCP_TOOL.RUNNER_JOB_GET,
          arguments: { jobId: id },
        })
      ).isError,
      true
    )
  } finally {
    await client.close()
    await server.close()
    jobs.close()
    await rm(root, { recursive: true, force: true })
  }
})
