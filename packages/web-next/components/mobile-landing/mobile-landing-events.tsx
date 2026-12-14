"use client"

import { m } from "framer-motion"
import {
  AlarmClockCheck,
  ArrowDown,
  BellRing,
  MessageSquareText,
  ServerCog,
  Workflow,
} from "lucide-react"

import { cn } from "@/lib/utils"
import {
  MobileReveal,
  MobileSection,
  MobileSectionHeader,
} from "./mobile-landing-primitives"

const sources = [
  {
    icon: ServerCog,
    title: "Push do servidor",
    text: "Eventos anormais são enviados diretamente para o tempo de execução",
    status: "Acionado",
    active: true,
  },
  {
    icon: MessageSquareText,
    title: "Feishu",
    text: "Mensagens de grupo, menções @ e comandos de robô",
    status: "Em espera",
    active: false,
  },
  {
    icon: AlarmClockCheck,
    title: "Disparo agendado",
    text: "Inspeções, relatórios diários, tarefas periódicas",
    status: "Configurado",
    active: false,
  },
] as const

const steps = [
  { title: "Criar grupo de incidente", state: "done" },
  { title: "Incluir SRE de turnos", state: "done" },
  { title: "Chamar serviço de logs interno", state: "active" },
  { title: "Incluir função de diagnóstico", state: "pending" },
  { title: "Atualizar memória compartilhada", state: "pending" },
] as const

const ease: [number, number, number, number] = [0.22, 1, 0.36, 1]

export function MobileLandingEvents() {
  return (
    <MobileSection id="events">
      <MobileSectionHeader
        title="O trabalho não precisa começar com você falando"
        subtitle="Webhooks, IM, agendamentos e sinais do sistema podem acionar a equipe diretamente"
      />

      <div className="mx-auto mt-7 max-w-md space-y-2.5">
        {[BellRing, Workflow, AlarmClockCheck].map((Icon, idx) => (
          <MobileReveal
            key={idx}
            y={14}
            delay={0.08 + idx * 0.05}
            className="flex items-center gap-3 rounded-2xl border border-white/72 bg-white/82 px-3 py-2.5 backdrop-blur"
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-white">
              <Icon className="size-[14px]" />
            </div>
            <div className="text-[12.5px] leading-5 text-slate-700">
              {idx === 0
                ? "Pessoas, serviços, mensagens e sinais do sistema podem se tornar pontos de entrada"
                : null}
              {idx === 1
                ? "Após o evento chegar, grupos, papéis e recursos são automaticamente configurados"
                : null}
              {idx === 2
                ? "Agendamentos, Webhooks e mudanças de estado podem vigiar continuamente"
                : null}
            </div>
          </MobileReveal>
        ))}
      </div>

      <MobileReveal
        y={22}
        delay={0.2}
        className="mx-auto mt-7 max-w-md space-y-2.5"
      >
        {sources.map((source, idx) => (
          <m.div
            key={source.title}
            initial={{ opacity: 0, x: -10, y: 12 }}
            whileInView={{ opacity: 1, x: 0, y: 0 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.5, delay: idx * 0.08, ease }}
            className={cn(
              "flex items-start gap-3 rounded-2xl border p-3 shadow-[0_14px_28px_-24px_rgba(15,23,42,0.32)]",
              source.active
                ? "border-sky-200 bg-sky-50/72"
                : "border-slate-200 bg-slate-50/85"
            )}
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-950 ring-1 ring-slate-200/70">
              <source.icon className="size-[15px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12.5px] font-semibold text-slate-950">
                  {source.title}
                </div>
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] leading-none",
                    source.active
                      ? "border-sky-200 bg-sky-100 text-sky-700"
                      : "border-slate-200 bg-white text-slate-500"
                  )}
                >
                  {source.status}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-5 text-slate-600">
                {source.text}
              </p>
            </div>
          </m.div>
        ))}
      </MobileReveal>

      <MobileReveal y={14} delay={0.34} className="my-3 flex justify-center">
        <m.div
          animate={{ y: [0, 4, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
          className="flex size-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-[0_8px_18px_-12px_rgba(15,23,42,0.22)]"
        >
          <ArrowDown className="size-4" />
        </m.div>
      </MobileReveal>

      <MobileReveal
        y={20}
        delay={0.42}
        className="mx-auto max-w-md rounded-[26px] border border-slate-200 bg-[linear-gradient(180deg,rgba(248,251,255,0.96),rgba(240,247,255,0.88))] p-4 shadow-[0_22px_44px_-32px_rgba(15,23,42,0.32)]"
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13px] font-semibold text-slate-950">
              Fluxo de trabalho automático
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Atualmente disparado por impulsão do servidor
            </div>
          </div>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] leading-none text-emerald-700">
            Rodando
          </span>
        </div>
        <div className="mt-3 rounded-[20px] border border-slate-200 bg-white/88 p-3">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
            <ServerCog className="size-3.5 text-slate-700" />
            PROD API / CPU com anomalias contínuas
          </div>
          <div className="mt-3 space-y-2.5">
            {steps.map((step, idx) => (
              <m.div
                key={step.title}
                initial={{ opacity: 0, x: -8 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, amount: 0.5 }}
                transition={{ duration: 0.42, delay: idx * 0.08, ease }}
                className="flex items-center gap-2.5"
              >
                <div
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    step.state === "done" && "bg-slate-950",
                    step.state === "active" &&
                      "bg-emerald-500 ring-4 ring-emerald-100",
                    step.state === "pending" && "bg-slate-200"
                  )}
                />
                <span className="text-[12px] font-medium text-slate-950">
                  {step.title}
                </span>
              </m.div>
            ))}
          </div>
        </div>
      </MobileReveal>
    </MobileSection>
  )
}
