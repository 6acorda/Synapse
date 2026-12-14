import type { Metadata } from "next"
import { Manrope, Space_Grotesk } from "next/font/google"

import "./globals.css"

import { ThemeProvider } from "@/components/theme-provider"
import { QueryProvider } from "@/components/query-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AuthStoreProvider } from "@/stores/auth-store"

function resolveMetadataBase() {
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    "http://localhost:3000",
  ]

  for (const candidate of candidates) {
    if (!candidate) {
      continue
    }

    try {
      return new URL(candidate)
    } catch {
      continue
    }
  }

  return new URL("http://localhost:3000")
}

const sans = Manrope({
  subsets: ["latin"],
  variable: "--font-sans",
})

const display = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
})

const metadataBase = resolveMetadataBase()

export const metadata: Metadata = {
  metadataBase,
  title: {
    default: "Synapse",
    template: "%s | Synapse",
  },
  description:
    "Transforme a IA em uma organização de funcionários digitais com cargos, memória, permissões e relações de colaboração.",
  icons: {
    icon: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Synapse",
    description:
      "Ambiente de execução de organizações de funcionários digitais na nuvem.",
    images: ["/synapse.png"],
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${sans.variable} ${display.variable} font-sans antialiased`}
    >
      <body className="min-h-screen bg-background text-foreground">
        <AuthStoreProvider>
          <QueryProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
            >
              <TooltipProvider>
                {children}
                <Toaster />
              </TooltipProvider>
            </ThemeProvider>
          </QueryProvider>
        </AuthStoreProvider>
      </body>
    </html>
  )
}
