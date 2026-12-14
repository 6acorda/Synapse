import { IncomingMessage, ServerResponse, type Server } from "node:http"
import { Socket } from "node:net"
import { Duplex } from "node:stream"

/** Exercise real Node request handlers without binding sockets (restricted CI). */
export async function dispatch(
  server: Server,
  url: string | URL,
  init: RequestInit = {}
): Promise<Response> {
  const u = new URL(url)
  const req = new IncomingMessage(new Socket())
  req.method = init.method ?? "GET"
  req.url = u.pathname + u.search
  req.httpVersion = "1.1"
  req.httpVersionMajor = 1
  req.httpVersionMinor = 1
  const headers = new Headers(init.headers)
  if (!headers.has("host")) headers.set("host", u.host)
  if (init.body)
    headers.set("content-length", String(Buffer.byteLength(String(init.body))))
  req.headers = Object.fromEntries(headers)
  req.rawHeaders = [...headers.entries()].flat()
  const chunks: Buffer[] = []
  const socket = new Duplex({
    read() {},
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk))
      callback()
    },
  })
  const res = new ServerResponse(req)
  res.assignSocket(socket as Socket)
  const finished = new Promise<void>((resolve, reject) => {
    res.once("finish", resolve)
    res.once("error", reject)
  })
  req.push(init.body ? Buffer.from(String(init.body)) : null)
  if (init.body) req.push(null)
  server.emit("request", req, res)
  await finished
  res.emit("close")
  socket.destroy()
  const raw = Buffer.concat(chunks).toString("utf8")
  const boundary = raw.indexOf("\r\n\r\n")
  const head = raw.slice(0, boundary).split("\r\n")
  const status = Number(head.shift()!.split(" ")[1])
  const responseHeaders = new Headers()
  for (const h of head) {
    const colon = h.indexOf(":")
    responseHeaders.append(h.slice(0, colon), h.slice(colon + 1).trim())
  }
  let body = raw.slice(boundary + 4)
  if (responseHeaders.get("transfer-encoding") === "chunked") {
    let decoded = ""
    while (body) {
      const line = body.indexOf("\r\n")
      const size = Number.parseInt(body.slice(0, line), 16)
      if (!size) break
      decoded += body.slice(line + 2, line + 2 + size)
      body = body.slice(line + size + 4)
    }
    body = decoded
  }
  return new Response([204, 304].includes(status) ? null : body, {
    status,
    headers: responseHeaders,
  })
}
