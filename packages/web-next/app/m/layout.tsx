import type { Metadata, Viewport } from "next"

export const metadata: Metadata = {
  title: "Organize a IA em equipes",
  description:
    "Versão mobile do Synapse · Coloque colegas compartilháveis, memória, autorização, plugins, execução local e agentes remotos em um ambiente de execução de organização de funcionários digitais.",
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f3f9ff",
  viewportFit: "cover",
}

export default function MobileLandingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
