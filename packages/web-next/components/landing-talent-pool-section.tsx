import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { LandingReveal } from "@/components/landing-motion"
import { cn } from "@/lib/utils"

type TalentCard = {
  name: string
  role: string
  initials: string
  summary: string
  tone: string
}

const firstRowTalents: TalentCard[] = [
  {
    name: "Mira",
    role: "Investigador",
    initials: "MI",
    summary: "Desmonte perguntas vagas em conclusões de pesquisa fundamentadas",
    tone: "bg-sky-100 text-sky-950",
  },
  {
    name: "Orian",
    role: "Coordenador de coordenação",
    initials: "OR",
    summary: "Divida objetivos em dono, nós e bloqueadores",
    tone: "bg-amber-100 text-amber-950",
  },
  {
    name: "Lyra",
    role: "Redator principal",
    initials: "LY",
    summary: "Rascunhe rapidamente textos externos adaptados ao seu tom",
    tone: "bg-cyan-100 text-cyan-950",
  },
  {
    name: "Kite",
    role: "Analista de dados",
    initials: "KI",
    summary: "Traduza flutuações de métricas em juízos executáveis",
    tone: "bg-orange-100 text-orange-950",
  },
  {
    name: "Nora",
    role: "Pesquisador de usuários",
    initials: "NO",
    summary:
      "Lembre-se continuamente de seus amostras de usuário e preferências de entrevista",
    tone: "bg-primary/10 text-primary",
  },
  {
    name: "Soren",
    role: "Revisor de riscos",
    initials: "SO",
    summary: "Complete riscos e lembretes de limites seguindo seus padrões",
    tone: "bg-emerald-100 text-emerald-950",
  },
  {
    name: "Ivy",
    role: "PMO do projeto",
    initials: "IV",
    summary: "Acompanhe o estado, prazos e responsáveis de cada thread",
    tone: "bg-violet-100 text-violet-950",
  },
] as const

const secondRowTalents: TalentCard[] = [
  {
    name: "Aria",
    role: "Editor de marca",
    initials: "AR",
    summary: "Aprenda a voz da sua marca e as expressões proibidas",
    tone: "bg-rose-100 text-rose-950",
  },
  {
    name: "Flint",
    role: "Planejador de crescimento",
    initials: "FL",
    summary:
      "Divida os objetivos de crescimento em experimentos e ações concretas",
    tone: "bg-amber-100 text-amber-950",
  },
  {
    name: "Vega",
    role: "Analista de produto",
    initials: "VE",
    summary:
      "Identifique pontos virais do produto a partir de sinais comportamentais",
    tone: "bg-sky-100 text-sky-950",
  },
  {
    name: "Elsa",
    role: "Treinador de atendimento ao cliente",
    initials: "EL",
    summary: "Consolide perguntas frequentes em roteiros unificados e SOPs",
    tone: "bg-cyan-100 text-cyan-950",
  },
  {
    name: "Rowan",
    role: "Assistente de recrutamento",
    initials: "RO",
    summary:
      "Filtrar candidatos, agendar reuniões e acompanhar com base nas suas preferências",
    tone: "bg-orange-100 text-orange-950",
  },
  {
    name: "Quinn",
    role: "Pesquisador comercial",
    initials: "QU",
    summary: "Complete rapidamente o contexto do cliente, mercado e parceiros",
    tone: "bg-emerald-100 text-emerald-950",
  },
  {
    name: "Cora",
    role: "Comandante operacional",
    initials: "CO",
    summary:
      "Faça que colaborações complexas avancem continuamente em uma única linha",
    tone: "bg-primary/10 text-primary",
  },
] as const

const thirdRowTalents: TalentCard[] = [
  {
    name: "Nova",
    role: "Oficial de inteligência de mercado",
    initials: "NV",
    summary:
      "Acompanhe continuamente mudanças no setor e ações de concorrentes",
    tone: "bg-sky-100 text-sky-950",
  },
  {
    name: "Theo",
    role: "Consultor financeiro",
    initials: "TH",
    summary: "Divida números em orçamento, riscos e juízos de eficiência",
    tone: "bg-amber-100 text-amber-950",
  },
  {
    name: "June",
    role: "Editor de mídias sociais",
    initials: "JU",
    summary: "Produza continuamente conteúdo curto alinhado ao seu estilo",
    tone: "bg-cyan-100 text-cyan-950",
  },
  {
    name: "Sasha",
    role: "Gerente de sucesso do usuário",
    initials: "SA",
    summary:
      "Acompanhe continuamente os resultados de entrega conforme os objetivos do usuário",
    tone: "bg-orange-100 text-orange-950",
  },
  {
    name: "Finn",
    role: "Pesquisador de vendas",
    initials: "FI",
    summary:
      "Primeiro complete o contexto do cliente para ajudar a preparar a comunicação",
    tone: "bg-primary/10 text-primary",
  },
  {
    name: "Lumi",
    role: "Diretor criativo",
    initials: "LU",
    summary: "Consolide suas preferências estéticas em juízos criativos",
    tone: "bg-emerald-100 text-emerald-950",
  },
  {
    name: "Eden",
    role: "Assistente do CEO",
    initials: "ED",
    summary: "Acompanhe prioridades, reuniões e tarefas-chave",
    tone: "bg-violet-100 text-violet-950",
  },
] as const

function TalentPoolCard({ card }: { card: TalentCard }) {
  return (
    <article className="w-[var(--talent-card-width)] shrink-0 rounded-[28px] border border-white/78 bg-white/90 p-4 shadow-[0_28px_80px_-54px_rgba(15,23,42,0.42)] backdrop-blur-sm">
      <div className="flex items-center gap-3">
        <Avatar className="size-10 ring-2 ring-white">
          <AvatarFallback className={cn("text-sm font-semibold", card.tone)}>
            {card.initials}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold text-slate-950">
            {card.name}
          </div>
          <div className="truncate text-sm text-slate-500">{card.role}</div>
        </div>
      </div>

      <p className="mt-3 text-sm leading-6 text-slate-700">{card.summary}</p>
    </article>
  )
}

function TalentRow({
  cards,
  shifted = false,
}: {
  cards: readonly TalentCard[]
  shifted?: boolean
}) {
  return (
    <div className="overflow-hidden">
      <div className="relative left-1/2 w-max -translate-x-1/2">
        <div
          className={cn(
            "flex gap-[var(--talent-gap)]",
            shifted &&
              "[transform:translateX(calc((var(--talent-card-width)+var(--talent-gap))/2))]"
          )}
        >
          {cards.map((card) => (
            <TalentPoolCard key={`${card.name}-${card.role}`} card={card} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function LandingTalentPoolSection() {
  return (
    <section
      id="capabilities"
      data-landing-snap-section="true"
      className="landing-snap-section relative border-y border-border/50 bg-[linear-gradient(180deg,rgba(247,250,255,0.9),rgba(255,255,255,0.96))] py-18"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.12),transparent_30%),radial-gradient(circle_at_bottom_right,rgba(45,212,191,0.12),transparent_34%)]" />

      <div className="relative mx-auto max-w-7xl px-6 lg:px-8">
        <LandingReveal className="mx-auto max-w-3xl text-center">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Monte equipes por função, não empilhando uma fila de Bots
          </h2>
          <p className="mt-4 text-base leading-7 text-slate-600 sm:text-lg">
            Papeis como pesquisa, escrita, operações, atendimento e recrutamento
            podem começar imediatamente, crescendo continuamente com sua
            memória, permissões e fluxos
          </p>
        </LandingReveal>
      </div>

      <div className="relative left-1/2 mt-12 w-screen -translate-x-1/2 overflow-hidden [--talent-card-width:15rem] [--talent-gap:1rem] sm:[--talent-card-width:16.75rem] sm:[--talent-gap:1.25rem]">
        <div className="space-y-4 sm:space-y-5">
          <LandingReveal y={24} x={-36} delay={0.06}>
            <TalentRow cards={firstRowTalents} />
          </LandingReveal>
          <LandingReveal y={24} x={36} delay={0.14}>
            <TalentRow cards={secondRowTalents} shifted />
          </LandingReveal>
          <LandingReveal y={24} x={-36} delay={0.22}>
            <TalentRow cards={thirdRowTalents} />
          </LandingReveal>
        </div>
      </div>
    </section>
  )
}
