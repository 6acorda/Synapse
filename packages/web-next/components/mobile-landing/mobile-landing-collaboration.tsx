"use client"

import { m } from "framer-motion"
import { BrainCircuit, MessageSquareMore, UsersRound } from "lucide-react"

import {
  MobileReveal,
  MobileSection,
  MobileSectionHeader,
} from "./mobile-landing-primitives"

const ease: [number, number, number, number] = [0.22, 1, 0.36, 1]

const features = [
  {
    icon: MessageSquareMore,
    title: "Colaboração em grupo",
    text: "Humano e Agente avançam na mesma thread",
  },
  {
    icon: BrainCircuit,
    title: "Memória compartilhada",
    text: "Entregar resumo para o próximo agente continuar",
  },
  {
    icon: UsersRound,
    title: "Processo visível",
    text: "Convites e atualizações têm mensagens do sistema",
  },
] as const

const stream = [
  {
    kind: "system",
    text: "Celine adicionou Brief Writer ao grupo de conversa",
  },
  {
    kind: "user",
    name: "Celine",
    text: "Primeiro, crie um resumo da reunião do conselho; depois, escreva as conclusões e bloqueadores na memória compartilhada.",
  },
  {
    kind: "actor",
    name: "Brief Writer",
    tone: "sky",
    text: "Rascunho entregue; conclusões principais escritas de volta na memória compartilhada.",
    meta: "Memória compartilhada atualizada",
  },
  {
    kind: "system",
    text: "Celine adicionou Risk Analyst ao grupo de conversa",
  },
  {
    kind: "actor",
    name: "Risk Analyst",
    tone: "amber",
    text: "Após ler a memória, sugere-se listar riscos de onboarding móvel em uma coluna única.",
  },
] as const

export function MobileLandingCollaboration() {
  return (
    <MobileSection id="collab">
      <MobileSectionHeader
        title="O mesmo grupo de chat é o mesmo local de colaboração"
        subtitle="Convidar pessoas, dividir tarefas, entregar resultados e consolidar tudo em um único lugar"
      />

      <div className="mx-auto mt-7 grid max-w-md grid-cols-3 gap-2.5">
        {features.map((feature, idx) => (
          <MobileReveal
            key={feature.title}
            y={14}
            delay={0.08 + idx * 0.06}
            className="rounded-2xl border border-white/72 bg-white/85 p-3 text-center shadow-[0_12px_24px_-20px_rgba(15,23,42,0.4)] backdrop-blur"
          >
            <div className="mx-auto flex size-9 items-center justify-center rounded-xl bg-slate-950 text-white">
              <feature.icon className="size-[15px]" />
            </div>
            <div className="mt-2.5 text-[12.5px] font-semibold text-slate-950">
              {feature.title}
            </div>
            <p className="mt-1 text-[11px] leading-[1.4] text-slate-500">
              {feature.text}
            </p>
          </MobileReveal>
        ))}
      </div>

      <MobileReveal
        y={22}
        delay={0.2}
        className="mx-auto mt-7 max-w-[22rem] overflow-hidden rounded-[28px] border border-white/72 bg-white/92 shadow-[0_28px_60px_-32px_rgba(15,23,42,0.4)] backdrop-blur"
      >
        <div className="border-b border-slate-200/70 px-4 py-3">
          <div className="text-[12px] font-semibold text-slate-950">
            Resumo da reunião do conselho
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Mensagens do sistema visíveis, memória que mantém o contexto
          </div>
        </div>
        <div className="space-y-2.5 px-3 py-4">
          {stream.map((item, idx) => {
            if (item.kind === "system") {
              return (
                <m.div
                  key={`sys-${idx}`}
                  initial={{ opacity: 0, y: 8 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 0.42, delay: idx * 0.08, ease }}
                  className="px-2 text-center text-[10px] text-slate-400"
                >
                  {item.text}
                </m.div>
              )
            }
            const isUser = item.kind === "user"
            const isSky = "tone" in item && item.tone === "sky"
            return (
              <m.div
                key={`msg-${idx}`}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ duration: 0.48, delay: idx * 0.08, ease }}
                className={`flex gap-2 ${isUser ? "flex-row-reverse" : ""}`}
              >
                <div className="space-y-1">
                  <div
                    className={`text-[9.5px] font-medium text-slate-400 ${isUser ? "text-right" : ""}`}
                  >
                    {item.name}
                  </div>
                  <div
                    className={`max-w-[16rem] rounded-2xl px-3 py-2 text-[12px] leading-[1.55] shadow-[0_8px_22px_-18px_rgba(15,23,42,0.4)] ${
                      isUser
                        ? "rounded-tr-md bg-slate-950 text-white"
                        : isSky
                          ? "rounded-tl-md border border-sky-200/80 bg-sky-50 text-slate-800"
                          : "rounded-tl-md border border-amber-200/80 bg-amber-50 text-slate-800"
                    }`}
                  >
                    {item.text}
                  </div>
                  {"meta" in item && item.meta ? (
                    <div className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9.5px] leading-none text-emerald-700">
                      {item.meta}
                    </div>
                  ) : null}
                </div>
              </m.div>
            )
          })}
        </div>
      </MobileReveal>
    </MobileSection>
  )
}
