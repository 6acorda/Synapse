"use client"

import {
  AppWindow,
  Database,
  FileText,
  LockKeyhole,
  PlugZap,
  Search,
  ShieldCheck,
} from "lucide-react"

import {
  MobileReveal,
  MobileSection,
  MobileSectionHeader,
} from "./mobile-landing-primitives"

const highlights = [
  {
    icon: ShieldCheck,
    title: "Mantido oficialmente",
    text: "Capacidades nativas podem ser usadas diretamente",
  },
  {
    icon: PlugZap,
    title: "Instalar no espaço de trabalho",
    text: "Distribuir por função ou conversa",
  },
  {
    icon: LockKeyhole,
    title: "Permissão unificada",
    text: "Quem instala, quem usa: gerenciar em um único lugar",
  },
] as const

const plugins = [
  {
    name: "Zhipu Toolkit",
    summary: "Busca na web, leitura de documentos e OCR",
    accent: "bg-sky-100 text-sky-900",
    meta: "Mantido oficialmente",
    icon: Search,
  },
  {
    name: "Browser Operator",
    summary: "Permitir que os agentes operem um navegador real",
    accent: "bg-emerald-100 text-emerald-900",
    meta: "Mantido oficialmente",
    icon: AppWindow,
  },
  {
    name: "Docs Connector",
    summary: "Acesso a documentos, bases de conhecimento e anexos",
    accent: "bg-amber-100 text-amber-900",
    meta: "Frequentes no espaço de trabalho",
    icon: FileText,
  },
  {
    name: "SQL Access",
    summary: "Leitura controlada de dados estruturados",
    accent: "bg-violet-100 text-violet-900",
    meta: "Acesso controlado",
    icon: Database,
  },
] as const

export function MobileLandingPlugins() {
  return (
    <MobileSection
      id="plugins"
      className="bg-[linear-gradient(180deg,rgba(247,250,255,0.45),rgba(255,255,255,0.96))]"
    >
      <MobileSectionHeader
        title="Os plugins entram no espaço de trabalho primeiro, depois são entregues aos agentes"
        subtitle="Pesquisa, instalação, atribuição e autorização resolvidas por um único backend"
      />

      <div className="mx-auto mt-7 grid max-w-md grid-cols-3 gap-2">
        {highlights.map((item, idx) => (
          <MobileReveal
            key={item.title}
            y={14}
            delay={0.08 + idx * 0.06}
            className="rounded-2xl border border-white/72 bg-white/85 p-2.5 text-center shadow-[0_12px_24px_-22px_rgba(15,23,42,0.4)] backdrop-blur"
          >
            <div className="mx-auto flex size-8 items-center justify-center rounded-xl bg-slate-950 text-white">
              <item.icon className="size-[14px]" />
            </div>
            <div className="mt-2 text-[12px] font-semibold text-slate-950">
              {item.title}
            </div>
            <p className="mt-0.5 text-[10.5px] leading-[1.4] text-slate-500">
              {item.text}
            </p>
          </MobileReveal>
        ))}
      </div>

      <MobileReveal y={20} delay={0.22} className="mx-auto mt-6 max-w-md">
        <div className="rounded-[26px] border border-white/72 bg-white/92 p-3.5 shadow-[0_24px_50px_-32px_rgba(15,23,42,0.42)] backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="text-[12.5px] font-semibold text-slate-950">
              Mercado oficial de plugins
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-500">
              4 tipos · Lançamentos contínuos
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {plugins.map((plugin, idx) => (
              <MobileReveal
                key={plugin.name}
                y={12}
                delay={0.08 + idx * 0.05}
                className="rounded-2xl border border-slate-200 bg-slate-50/85 p-2.5"
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`flex size-8 items-center justify-center rounded-xl ${plugin.accent}`}
                  >
                    <plugin.icon className="size-[14px]" />
                  </div>
                  <span className="rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] leading-none text-slate-500">
                    {plugin.meta}
                  </span>
                </div>
                <div className="mt-2 text-[12.5px] font-semibold text-slate-950">
                  {plugin.name}
                </div>
                <p className="mt-1 text-[10.5px] leading-[1.45] text-slate-600">
                  {plugin.summary}
                </p>
              </MobileReveal>
            ))}
          </div>
        </div>
      </MobileReveal>
    </MobileSection>
  )
}
