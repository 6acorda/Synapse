import {
  AlarmClockCheck,
  ArrowRight,
  BellRing,
  MessageSquareText,
  ServerCog,
  Workflow,
} from "lucide-react"

import {
  LandingReveal,
  LandingStagger,
  LandingStaggerItem,
} from "@/components/landing-motion"
import { cn } from "@/lib/utils"

const eventHighlights = [
  {
    icon: BellRing,
    title: "Disparo multi-fonte",
    description:
      "Pessoas, serviços, mensagens e sinais do sistema podem se tornar a entrada para o trabalho.",
  },
  {
    icon: Workflow,
    title: "Acionamento automático",
    description:
      "Após um evento entrar, grupos de chat, papéis e recursos serão automaticamente posicionados.",
  },
  {
    icon: AlarmClockCheck,
    title: "Vigília contínua",
    description:
      "Tarefas agendadas, Webhooks e mudanças de estado do sistema podem rodar indefinidamente e acionar a equipe.",
  },
] as const

const eventSources = [
  {
    icon: ServerCog,
    title: "Impulsão personalizada do servidor",
    meta: "Envie eventos anômalos diretamente para o ambiente de execução atual.",
    badge: "Acionado",
    active: true,
  },
  {
    icon: MessageSquareText,
    title: "Conexão IM Feishu",
    meta: "Mensagens do grupo, menções @ e comandos de robô podem ser integrados.",
    badge: "Em espera",
    active: false,
  },
  {
    icon: AlarmClockCheck,
    title: "Disparo agendado",
    meta: "Inspeções, relatórios diários e tarefas periódicas podem iniciar automaticamente no horário certo.",
    badge: "Configurado",
    active: false,
  },
] as const

const workflowSteps = [
  {
    title: "Criar grupo de incidente",
    meta: "O sistema levantou automaticamente o grupo de crise.",
    state: "done",
  },
  {
    title: "Incluir SRE de turnos",
    meta: "O papel de turno entrou automaticamente.",
    state: "done",
  },
  {
    title: "Chamar serviço de logs interno",
    meta: "Consulte logs de erro através da integração local.",
    state: "active",
  },
  {
    title: "Incluir função de diagnóstico",
    meta: "Complete os papéis de diagnóstico de banco de dados e serviços conforme as regras.",
    state: "pending",
  },
  {
    title: "Atualizar memória compartilhada",
    meta: "Escreva conclusões e bloqueadores na memória compartilhada.",
    state: "pending",
  },
] as const

export function LandingEventDrivenSection() {
  return (
    <section
      id="events"
      data-landing-snap-section="true"
      className="landing-snap-section relative w-full bg-[linear-gradient(180deg,rgba(246,250,255,0.82),rgba(255,255,255,0.94))] py-18"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-full bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.12),transparent_30%),radial-gradient(circle_at_bottom_right,rgba(45,212,191,0.1),transparent_34%)]" />

      <div className="relative mx-auto max-w-7xl px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:items-center lg:gap-14">
          <LandingReveal className="max-w-xl" x={-24}>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              O trabalho nem sempre começa com você, eventos podem acionar a
              equipe diretamente.
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-600 sm:text-lg">
              Tarefas agendadas, Webhooks, mensagens IM e sinais do sistema
              podem entrar no mesmo ambiente de execução automaticamente,
              criando grupos, incluindo pessoas e conectando recursos.
            </p>

            <LandingStagger className="mt-8 space-y-4" delay={0.08}>
              {eventHighlights.map((item) => (
                <LandingStaggerItem key={item.title} className="flex gap-4">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white shadow-lg shadow-slate-950/10">
                    <item.icon className="size-[18px]" />
                  </div>
                  <div>
                    <div className="text-[15px] font-semibold text-slate-950">
                      {item.title}
                    </div>
                    <p className="mt-1.5 text-sm leading-6 text-slate-600">
                      {item.description}
                    </p>
                  </div>
                </LandingStaggerItem>
              ))}
            </LandingStagger>
          </LandingReveal>

          <LandingReveal
            className="relative"
            delay={0.08}
            x={28}
            y={24}
            scale={0.985}
          >
            <div className="absolute top-10 -left-8 size-36 rounded-full bg-sky-200/34 blur-3xl" />
            <div className="absolute -right-4 bottom-8 size-40 rounded-full bg-emerald-200/30 blur-3xl" />

            <div className="relative">
              <div className="grid gap-4 xl:grid-cols-[0.9fr_auto_1.1fr] xl:items-start">
                <LandingStagger
                  className="space-y-3"
                  delay={0.16}
                  stagger={0.08}
                >
                  {eventSources.map((source) => (
                    <LandingStaggerItem
                      key={source.title}
                      className={cn(
                        "rounded-[24px] border border-slate-200 bg-slate-50/88 p-4 shadow-[0_18px_36px_-32px_rgba(15,23,42,0.28)]",
                        source.active && "border-sky-200 bg-sky-50/72"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex size-10 items-center justify-center rounded-2xl bg-white text-slate-950 shadow-[0_12px_28px_-20px_rgba(15,23,42,0.18)] ring-1 ring-slate-200/70">
                          <source.icon className="size-[18px]" />
                        </div>
                        <div
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] leading-none",
                            source.active
                              ? "border-sky-200 bg-sky-100 text-sky-700"
                              : "border-slate-200 bg-white text-slate-500"
                          )}
                        >
                          {source.badge}
                        </div>
                      </div>
                      <div className="mt-3 text-sm font-semibold text-slate-950">
                        {source.title}
                      </div>
                      <div className="mt-1.5 text-[13px] leading-5 text-slate-600">
                        {source.meta}
                      </div>
                    </LandingStaggerItem>
                  ))}
                </LandingStagger>

                <LandingReveal
                  className="hidden h-full items-center justify-center xl:flex"
                  delay={0.34}
                  x={12}
                  y={0}
                >
                  <div className="flex size-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-[0_12px_24px_-18px_rgba(15,23,42,0.22)]">
                    <ArrowRight className="size-4" />
                  </div>
                </LandingReveal>

                <LandingReveal
                  className="rounded-[28px] border border-slate-200 bg-[linear-gradient(180deg,rgba(248,251,255,0.96),rgba(240,247,255,0.88))] p-4 shadow-[0_24px_48px_-38px_rgba(15,23,42,0.32)]"
                  delay={0.28}
                  x={22}
                  y={0}
                  scale={0.99}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-950">
                        Fluxo de trabalho automático
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        Atualmente disparado por impulsão do servidor
                      </div>
                    </div>
                    <div className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] leading-none text-emerald-700">
                      Rodando
                    </div>
                  </div>

                  <div className="mt-4 rounded-[22px] border border-slate-200 bg-white/88 p-4">
                    <div className="flex items-center gap-2 text-[12px] font-medium text-slate-500">
                      <ServerCog className="size-4 text-slate-700" />
                      PROD API / CPU com anomalias contínuas
                    </div>

                    <LandingStagger
                      className="mt-3 space-y-3"
                      delay={0.12}
                      stagger={0.07}
                    >
                      {workflowSteps.map((step) => (
                        <LandingStaggerItem
                          key={step.title}
                          className="flex gap-3"
                        >
                          <div className="pt-1">
                            <div
                              className={cn(
                                "size-2.5 rounded-full bg-slate-200",
                                step.state === "done" && "bg-slate-950",
                                step.state === "active" &&
                                  "bg-emerald-500 ring-4 ring-emerald-100"
                              )}
                            />
                          </div>
                          <div>
                            <div className="text-[13px] font-semibold text-slate-950">
                              {step.title}
                            </div>
                            <div className="mt-1 text-[12px] leading-5 text-slate-500">
                              {step.meta}
                            </div>
                          </div>
                        </LandingStaggerItem>
                      ))}
                    </LandingStagger>
                  </div>
                </LandingReveal>
              </div>
            </div>
          </LandingReveal>
        </div>
      </div>
    </section>
  )
}
