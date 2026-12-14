"use client"

import { useEffect, useState, type FormEvent } from "react"
import { api } from "@/lib/api"
import { useWorkspace } from "@/app/dashboard/workspace-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  AdminMcpKeyCreateInputSchema,
  type AdminMcpKeyView,
  type AdminMcpSettingsView,
} from "@synapse/shared/schemas"
import type { AdminMcpToolName } from "@synapse/shared"
import { dateToIsoInstant, parseIsoInstant } from "@synapse/shared/datetime"

function defaultExpiry() {
  const date = new Date(Date.now() + 30 * 86400000)
  return dateToIsoInstant(
    new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  ).slice(0, 16)
}
export default function AdminMcpPage() {
  const { workspaceId } = useWorkspace()
  const [settings, setSettings] = useState<AdminMcpSettingsView | null>(null)
  const [keys, setKeys] = useState<AdminMcpKeyView[]>([])
  const [name, setName] = useState("Codex")
  const [workspaceIds, setWorkspaceIds] = useState("")
  const [expiresAt, setExpiresAt] = useState(defaultExpiry)
  const [tools, setTools] = useState<AdminMcpToolName[]>([])
  const [issued, setIssued] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    if (workspaceId) setWorkspaceIds((current) => current || workspaceId)
  }, [workspaceId])
  useEffect(() => {
    let cancelled = false
    Promise.all([api.getAdminMcpSettings(), api.getAdminMcpKeys()])
      .then(([configuration, list]) => {
        if (cancelled) return
        setSettings(configuration)
        setKeys(list)
        setTools(
          configuration.tools.filter((t) => t.readOnly).map((t) => t.name)
        )
      })
      .catch(() => {
        if (!cancelled)
          setError(
            "Não foi possível carregar o MCP. Esta área exige acesso de super administrador."
          )
      })
    return () => {
      cancelled = true
    }
  }, [])
  async function create(event: FormEvent) {
    event.preventDefault()
    setError("")
    setPending(true)
    setIssued(null)
    try {
      const input = AdminMcpKeyCreateInputSchema.parse({
        name,
        tools,
        workspaceIds:
          workspaceIds.trim() === "*"
            ? "*"
            : workspaceIds.split(",").map((v) => v.trim()),
        expiresAt: dateToIsoInstant(new Date(expiresAt)),
      })
      const result = await api.createAdminMcpKey(input)
      setIssued(result.apiKey)
      setKeys((current) => [result.key, ...current])
    } catch {
      setError(
        "Não foi possível criar a chave. Confira o nome, os UUIDs, as ferramentas e uma validade futura de até um ano."
      )
    } finally {
      setPending(false)
    }
  }
  async function revoke(id: string) {
    setPending(true)
    setError("")
    try {
      await api.revokeAdminMcpKey(id)
      setKeys(await api.getAdminMcpKeys())
      setIssued(null)
    } catch {
      setError("Não foi possível revogar a chave. Tente novamente.")
    } finally {
      setPending(false)
    }
  }
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">MCP administrativo</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Conecte Codex, ChatGPT Desktop ou Claude ao Synapse. Cada chave atua
          com as suas permissões, limitadas aos workspaces e ferramentas
          escolhidos.
        </p>
        {settings && (
          <p className="mt-3 text-sm break-all">
            URL de conexão: <code>{settings.url}</code>
          </p>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {issued && (
        <section
          aria-label="Nova chave"
          className="space-y-3 rounded-lg border p-4"
        >
          <h2 className="font-semibold">Copie sua chave agora</h2>
          <p className="text-sm text-muted-foreground">
            Ela é exibida somente nesta criação. Para trocar a chave, crie outra
            e revogue a antiga.
          </p>
          <Label htmlFor="mcp-issued">API key</Label>
          <Input
            id="mcp-issued"
            value={issued}
            readOnly
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(issued)
                } catch {
                  setError("Copie a chave manualmente pelo campo acima.")
                }
              }}
            >
              Copiar chave
            </Button>
            <Button
              variant="outline"
              type="button"
              onClick={() => setIssued(null)}
            >
              Fechar
            </Button>
          </div>
        </section>
      )}
      {!settings && !error && <p role="status">Carregando configuração…</p>}
      {settings && (
        <form onSubmit={create} className="space-y-4 rounded-lg border p-4">
          <h2 className="font-semibold">Criar chave</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mcp-name">Nome</Label>
              <Input
                id="mcp-name"
                value={name}
                maxLength={80}
                required
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mcp-expiry">Válida até</Label>
              <Input
                id="mcp-expiry"
                type="datetime-local"
                value={expiresAt}
                required
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mcp-workspaces">Workspaces permitidos</Label>
            <Input
              id="mcp-workspaces"
              value={workspaceIds}
              required
              onChange={(e) => setWorkspaceIds(e.target.value)}
              aria-describedby="mcp-scope-help"
            />
            <p id="mcp-scope-help" className="text-sm text-muted-foreground">
              UUIDs separados por vírgula. Use * somente para conceder acesso
              global explícito.
            </p>
          </div>
          <fieldset className="space-y-3">
            <legend className="font-medium">Ferramentas permitidas</legend>
            <p className="text-sm text-muted-foreground">
              A seleção inicial permite apenas leitura. Escrita e exclusão
              também dependem da habilitação dessas operações no servidor.
            </p>
            <div className="grid max-h-80 gap-2 overflow-auto sm:grid-cols-2">
              {settings.tools.map((tool) => (
                <label
                  key={tool.name}
                  className="flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm"
                >
                  <input
                    className="mt-1"
                    type="checkbox"
                    checked={tools.includes(tool.name)}
                    onChange={(e) =>
                      setTools((current) =>
                        e.target.checked
                          ? [...current, tool.name]
                          : current.filter((t) => t !== tool.name)
                      )
                    }
                  />
                  <span>
                    <span className="font-medium">{tool.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {tool.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Button disabled={pending || !tools.length} type="submit">
            {pending ? "Processando…" : "Criar API key"}
          </Button>
        </form>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Suas chaves</h2>
        {settings && !keys.length && (
          <p className="text-sm text-muted-foreground">
            Você ainda não criou nenhuma chave.
          </p>
        )}
        {keys.map((key) => (
          <article
            key={key.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
          >
            <div>
              <h3 className="font-medium">{key.name}</h3>
              <p className="text-sm text-muted-foreground">
                {key.prefix}… · {key.tools.length} ferramentas · validade:{" "}
                {new Date(key.expiresAt).toLocaleString("pt-BR")}
              </p>
              <p className="text-sm">
                {key.revokedAt
                  ? "Revogada"
                  : parseIsoInstant(key.expiresAt).getTime() <= Date.now()
                    ? "Expirada"
                    : "Ativa"}
              </p>
            </div>
            {!key.revokedAt && (
              <Button
                variant="destructive"
                type="button"
                disabled={pending}
                onClick={() => revoke(key.id)}
              >
                Revogar chave
              </Button>
            )}
          </article>
        ))}
      </section>
    </main>
  )
}
