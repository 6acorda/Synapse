"use client"

import { useState } from "react"
import Link from "next/link"
import { Loader2, Plus, ServerCog } from "lucide-react"
import { useQuery, useMutation } from "@tanstack/react-query"

import { useWorkspace } from "@/app/dashboard/workspace-provider"
import { api } from "@/lib/api"
import { qk } from "@/lib/query-keys"
import { Button } from "@/components/ui/button"
import type { RuntimePairingTicketView } from "@synapse/shared"

export default function DevicesIndexPage() {
  const { workspaceId } = useWorkspace()
  const [pairingTicket, setPairingTicket] =
    useState<RuntimePairingTicketView | null>(null)

  const devicesQuery = useQuery({
    queryKey: workspaceId ? qk.devices(workspaceId) : ["devices", "disabled"],
    queryFn: () => api.listDevices(workspaceId!),
    enabled: !!workspaceId,
  })
  const devices = devicesQuery.data ?? null

  const pairingMutation = useMutation({
    mutationFn: () =>
      api.startDevicePairingSession(workspaceId!, {
        mode: "local_qr",
        title: "Dispositivo Local",
      }),
    onSuccess: (ticket) => setPairingTicket(ticket),
  })

  function startPairing() {
    if (!workspaceId || pairingMutation.isPending) return
    pairingMutation.mutate()
  }

  const error =
    (devicesQuery.error as Error | null)?.message ??
    (pairingMutation.error as Error | null)?.message ??
    null
  const pairingInProgress = pairingMutation.isPending

  return (
    <div className="space-y-6 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Dispositivos</h1>
          <p className="text-sm text-muted-foreground">
            Dispositivos locais e na nuvem pareados com este espaço de trabalho.
            v3.0 skeleton — full UX lands across PR #7 / PR #11 / PR #12.
          </p>
        </div>
        <Button onClick={startPairing} disabled={pairingInProgress}>
          {pairingInProgress ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          <span>Parear novo dispositivo</span>
        </Button>
      </header>

      {error ? (
        <div className="rounded border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {pairingTicket ? (
        <div className="rounded border p-4">
          <h2 className="font-semibold">Bilhete de pareamento</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Já tem o runtime do dispositivo instalado? Execute:
          </p>
          <pre className="mt-2 overflow-x-auto rounded bg-muted p-3 text-sm">
            synapse-device pair --code={pairingTicket.pairingCode} --title=
            &quot;My Device&quot;
          </pre>
          {pairingTicket.oneClickCommands ? (
            <div className="mt-4 space-y-2">
              <p className="text-sm text-muted-foreground">
                Ou instale com um clique (instala o Node, sem pré-requisitos) —
                Linux / macOS:
              </p>
              <pre className="overflow-x-auto rounded bg-muted p-3 text-xs">
                {pairingTicket.oneClickCommands.unix}
              </pre>
              <p className="text-sm text-muted-foreground">Windows:</p>
              <pre className="overflow-x-auto rounded bg-muted p-3 text-xs">
                {pairingTicket.oneClickCommands.windows}
              </pre>
            </div>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">
            Expira em {pairingTicket.expiresAt}
          </p>
        </div>
      ) : null}

      {devices === null ? (
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" /> Carregando dispositivos…
        </div>
      ) : devices.length === 0 ? (
        <div className="rounded border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nenhum dispositivo pareado ainda. Clique em &quot;Parear novo
          dispositivo&quot; para começar.
        </div>
      ) : (
        <ul className="divide-y rounded border">
          {devices.map((device) => (
            <li key={device.id}>
              <Link
                href={`/dashboard/devices/${device.id}`}
                className="flex items-center justify-between gap-4 p-4 transition hover:bg-muted/40"
              >
                <div className="flex items-center gap-3">
                  <ServerCog className="size-5 text-muted-foreground" />
                  <div>
                    <div className="font-medium">{device.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {device.deviceType} ·{" "}
                      {device.platform ?? "plataforma desconhecida"}
                    </div>
                  </div>
                </div>
                <span className="text-xs text-muted-foreground">
                  {device.trustStatus}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
