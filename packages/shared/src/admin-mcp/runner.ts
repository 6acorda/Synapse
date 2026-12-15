import { z } from "zod"
import { ADMIN_MCP_TOOL } from "../constants/admin-mcp.js"

export const runnerTools = [
  {
    name: ADMIN_MCP_TOOL.RUNNER_STATUS,
    readOnly: true,
    description:
      "Consultar o runner de desenvolvimento (endpoint privado do runner).",
    schema: z.strictObject({}),
  },
  {
    name: ADMIN_MCP_TOOL.RUNNER_EXEC,
    readOnly: false,
    description:
      "Iniciar tarefa de shell no runner: Git, testes, Docker Compose ou opencode run. Retorna jobId; consultar runner_job_get. O ambiente é compartilhado: usar diretório/branch próprio por tarefa. Não publicar em produção sem autorização.",
    schema: z.strictObject({
      directory: z.string().max(500).default("."),
      command: z.string().min(1).max(16000),
      timeoutSeconds: z.number().int().min(1).max(1800).default(300),
    }),
  },
  {
    name: ADMIN_MCP_TOOL.RUNNER_JOB_GET,
    readOnly: true,
    description:
      "Consultar estado e saída limitada de uma tarefa criada pela mesma chave.",
    schema: z.strictObject({ jobId: z.uuid() }),
  },
  {
    name: ADMIN_MCP_TOOL.RUNNER_JOB_CANCEL,
    readOnly: false,
    description:
      "Cancelar uma tarefa de shell criada pela mesma chave. Containers já iniciados com docker compose up -d precisam de parada explícita.",
    schema: z.strictObject({ jobId: z.uuid() }),
  },
] as const
