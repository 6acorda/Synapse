import { randomUUID } from "node:crypto"
import { realpath } from "node:fs/promises"
import { resolve, relative, isAbsolute } from "node:path"
import { spawn, type ChildProcess } from "node:child_process"
import { SafeError, redact } from "../rest.js"

type State = "running" | "completed" | "failed" | "cancelled" | "timed_out"
type Job = {
  id: string
  owner: string
  state: State
  stdout: string
  stderr: string
  truncated: boolean
  exitCode: number | null
  child?: ChildProcess
  timer?: ReturnType<typeof setTimeout>
  killTimer?: ReturnType<typeof setTimeout>
}
const CHILD_ENV = [
  "PATH",
  "HOME",
  "LANG",
  "TERM",
  "TMPDIR",
  "DOCKER_HOST",
  "DOCKER_TLS_VERIFY",
  "DOCKER_CERT_PATH",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
  "OPENCODE_CONFIG",
  "NINEROUTER_BASE_URL",
  "NINEROUTER_API_KEY",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
]

export class RunnerJobs {
  private jobs = new Map<string, Job>()
  constructor(
    readonly root: string,
    private environment: NodeJS.ProcessEnv = process.env,
    private maxConcurrent = 2
  ) {}
  async directory(path: string) {
    const root = await realpath(this.root)
    let target: string
    try {
      target = await realpath(resolve(root, path))
    } catch {
      throw new SafeError("DIRECTORY_NOT_FOUND")
    }
    const rel = relative(root, target)
    if (rel === ".." || rel.startsWith("../") || isAbsolute(rel))
      throw new SafeError("DIRECTORY_FORBIDDEN")
    return target
  }
  async start(
    owner: string,
    input: { directory: string; command: string; timeoutSeconds: number }
  ) {
    const cwd = await this.directory(input.directory)
    if (
      [...this.jobs.values()].filter((j) => j.child).length >=
      this.maxConcurrent
    )
      throw new SafeError("RUNNER_BUSY")
    if (this.jobs.size >= 100) {
      const old = [...this.jobs.values()].find((j) => !j.child)
      if (old) this.jobs.delete(old.id)
    }
    const env = Object.fromEntries(
      CHILD_ENV.flatMap((k) =>
        this.environment[k] === undefined ? [] : [[k, this.environment[k]!]]
      )
    )
    env.GIT_TERMINAL_PROMPT = "0"
    const job: Job = {
      id: randomUUID(),
      owner,
      state: "running",
      stdout: "",
      stderr: "",
      truncated: false,
      exitCode: null,
    }
    const child = spawn("/bin/bash", ["-c", input.command], {
      cwd,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    })
    job.child = child
    this.jobs.set(job.id, job)
    const append = (key: "stdout" | "stderr", chunk: Buffer) => {
      // Retain a bounded stream; redact the joined text when reading so a
      // credential split across multiple stdout chunks is still removed.
      const safe = chunk.toString("utf8")
      const capacity = 32768 - job[key].length
      if (safe.length > capacity) job.truncated = true
      job[key] += safe.slice(0, Math.max(0, capacity))
    }
    child.stdout?.on("data", (chunk) => append("stdout", chunk))
    child.stderr?.on("data", (chunk) => append("stderr", chunk))
    child.once("error", () => {
      job.state = "failed"
      job.stderr = "PROCESS_START_FAILED"
      clearTimeout(job.timer)
    })
    child.once("close", (code) => {
      if (job.state === "running")
        job.state = code === 0 ? "completed" : "failed"
      job.exitCode = code
      clearTimeout(job.timer)
      if (job.state === "cancelled" || job.state === "timed_out") {
        if (child.pid) {
          try {
            process.kill(-child.pid, "SIGKILL")
          } catch {}
        }
      }
      clearTimeout(job.killTimer)
      job.child = undefined
    })
    job.timer = setTimeout(
      () => this.stop(job, "timed_out"),
      input.timeoutSeconds * 1000
    )
    job.timer.unref()
    return { jobId: job.id, state: job.state }
  }
  private stop(job: Job, state: State) {
    if (job.state !== "running") return
    job.state = state
    clearTimeout(job.timer)
    const pid = job.child?.pid
    if (pid) {
      try {
        process.kill(-pid, "SIGTERM")
      } catch {}
      job.killTimer = setTimeout(() => {
        try {
          process.kill(-pid, "SIGKILL")
        } catch {}
      }, 3000)
      job.killTimer.unref()
    }
  }
  private owned(owner: string, id: string) {
    const job = this.jobs.get(id)
    if (!job || job.owner !== owner) throw new SafeError("JOB_NOT_FOUND")
    return job
  }
  get(owner: string, id: string) {
    const j = this.owned(owner, id)
    const secrets = Object.entries(this.environment)
      .filter(([k]) => /KEY|TOKEN|PASSWORD|SECRET/.test(k))
      .map(([, v]) => v!)
      .filter(Boolean)
    const safeOutput = (value: string) => {
      let safe = String(redact(value, secrets))
      // Do not expose a known credential prefix while stdout is still arriving,
      // or when output was truncated in the middle of a credential.
      for (const secret of secrets) {
        for (let n = Math.min(secret.length - 1, safe.length); n > 0; n--) {
          if (safe.endsWith(secret.slice(0, n))) {
            safe = safe.slice(0, -n) + "[REDACTED]"
            break
          }
        }
      }
      return safe
    }
    return {
      jobId: j.id,
      state: j.state,
      exitCode: j.exitCode,
      stdout: safeOutput(j.stdout),
      stderr: safeOutput(j.stderr),
      truncated: j.truncated,
    }
  }
  cancel(owner: string, id: string) {
    const j = this.owned(owner, id)
    this.stop(j, "cancelled")
    return this.get(owner, id)
  }
  status() {
    return {
      runningJobs: [...this.jobs.values()].filter((j) => j.child).length,
      maxConcurrent: this.maxConcurrent,
      retainedJobs: this.jobs.size,
    }
  }
  close() {
    for (const j of this.jobs.values()) this.stop(j, "cancelled")
  }
}
