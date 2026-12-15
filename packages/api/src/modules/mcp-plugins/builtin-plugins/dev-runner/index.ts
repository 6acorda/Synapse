import type { BuiltinOrgSeed } from "../types.js"

const i18n = (en: string, ptBR: string) => ({ en, "pt-BR": ptBR })
export const devRunnerSeed: BuiltinOrgSeed = {
  slug: "sixacorda",
  displayName: "6acorda",
  description: "Ferramentas de desenvolvimento da equipe 6acorda.",
  plugins: [
    {
      slug: "dev-runner",
      displayName: "6acorda Dev Runner",
      displayNameI18n: i18n(
        "6acorda Dev Runner",
        "Runner de desenvolvimento 6acorda"
      ),
      description:
        "Executar tarefas Git, testes, Docker Compose e OpenCode em um runner privado.",
      descriptionI18n: i18n(
        "Run Git, tests, Docker Compose and OpenCode in a private development runner.",
        "Executar tarefas Git, testes, Docker Compose e OpenCode em um runner privado."
      ),
      defaultLocale: "en",
      transport: "http",
      entryPoint: JSON.stringify({
        url: "${env:DEV_RUNNER_MCP_URL}",
        headers: { Authorization: "Bearer ${config:apiKey}" },
      }),
      defaultReuseScope: "conversation",
      supportedReuseScopes: [
        "turn",
        "session",
        "conversation",
        "actor",
        "workspace",
      ],
      requiresHandshake: false,
      categorySlugs: ["integrations-and-automation"],
      tags: ["6acorda", "git", "docker", "opencode", "development"],
      toolsManifest: [],
      configSchema: {
        type: "object",
        properties: { apiKey: { type: "string", sensitive: true } },
        required: ["apiKey"],
      },
      configFields: [
        {
          key: "apiKey",
          type: "secret",
          required: true,
          secret: true,
          titleI18n: i18n("Runner API key", "API key do runner"),
          descriptionI18n: i18n(
            "Create a Synapse administrative key granting runner_status, runner_exec, runner_job_get and runner_job_cancel for this workspace.",
            "Crie em MCP administrativo uma chave com as ferramentas runner_status, runner_exec, runner_job_get e runner_job_cancel e acesso a este workspace."
          ),
        },
      ],
      validationRules: [
        {
          field: "apiKey",
          rule: "required",
          message: "Informe a chave do runner.",
        },
        {
          field: "apiKey",
          rule: "prefix",
          value: "smcp_",
          message: "Use uma chave criada no Synapse.",
        },
      ],
      setupSteps: [
        {
          id: "credentials",
          title: "Conectar runner",
          description: "Informe uma chave com permissões exclusivas do runner.",
          scope: "plugin",
          fields: ["apiKey"],
        },
      ],
      installFlow: {
        steps: [
          {
            id: "credentials",
            kind: "form",
            titleI18n: i18n("Connect runner", "Conectar runner"),
            descriptionI18n: i18n(
              "The runner must be deployed and authorized for your workspace.",
              "O runner deve estar implantado e autorizado para seu workspace."
            ),
            scope: "plugin",
            fields: ["apiKey"],
          },
          {
            id: "review",
            kind: "confirm",
            titleI18n: i18n("Review and install", "Revisar e instalar"),
            scope: "plugin",
            fields: [],
          },
        ],
      },
      authorization: {
        requiredPermissions: ["network:outbound"],
        reason:
          "Acessar o MCP privado do runner. Execução de comandos é limitada pelos grants da instalação, pela chave e pelo container dedicado.",
      },
    },
  ],
}
