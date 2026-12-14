import type { Config, Principal } from "./config.js"

export class SafeError extends Error {
  constructor(
    public code: string,
    public status?: number
  ) {
    super(code)
  }
}
const secretKey =
  /(?:password|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|cookie|machine[_-]?key|bootstrap[_-]?token|credential|^token$)/i
export function redact(value: unknown, secrets: string[] = []): unknown {
  if (Array.isArray(value)) return value.map((v) => redact(v, secrets))
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        secretKey.test(k) ? "[REDACTED]" : redact(v, secrets),
      ])
    )
  if (typeof value === "string")
    return secrets
      .filter(Boolean)
      .reduce((s, secret) => s.replaceAll(secret, "[REDACTED]"), value)
  return value
}
export class RestClient {
  constructor(
    private config: Config,
    private principal: Principal,
    private toolName?: string
  ) {}
  async request(
    method: string,
    path: string,
    body?: unknown,
    query?: Record<string, unknown>
  ): Promise<unknown> {
    // Paths only come from the fixed catalog. No arbitrary URLs/headers/proxy tool.
    if (!path.startsWith("/api/v1/")) throw new SafeError("INVALID_PATH")
    const url = new URL(path, this.config.apiUrl)
    for (const [k, v] of Object.entries(query ?? {}))
      if (v !== undefined && v !== null)
        url.searchParams.set(k, Array.isArray(v) ? v.join(",") : String(v))
    let response: Response
    try {
      response = await fetch(url, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        headers: {
          authorization: `Bearer ${this.principal.synapseToken}`,
          ...(this.toolName ? { "x-synapse-mcp-tool": this.toolName } : {}),
          accept: "application/json",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new SafeError("SYNAPSE_UNREACHABLE")
    }
    if (!response.ok) {
      await response.body?.cancel()
      // Upstream error bodies can contain submitted secrets. Never return/log them.
      throw new SafeError("SYNAPSE_HTTP_ERROR", response.status)
    }
    if (response.status === 204) return { success: true }
    const reader = response.body?.getReader()
    if (!reader) throw new SafeError("SYNAPSE_INVALID_RESPONSE")
    let size = 0
    const chunks: Uint8Array[] = []
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 4 * 1024 * 1024) {
        await reader.cancel()
        throw new SafeError("SYNAPSE_RESPONSE_TOO_LARGE")
      }
      chunks.push(value)
    }
    try {
      const json = JSON.parse(Buffer.concat(chunks).toString("utf8"))
      if (path === "/api/v1/health") return json
      if (!json || typeof json !== "object" || !("data" in json))
        throw new Error()
      return json.data
    } catch {
      throw new SafeError("SYNAPSE_INVALID_RESPONSE")
    }
  }
}
