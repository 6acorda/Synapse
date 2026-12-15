# Runner privado de desenvolvimento — 6acorda

Os agentes podem clonar, editar, testar e iniciar ambientes quando recebem ferramentas de execução. O MCP administrativo existente gerencia a API REST, sem terminal. Este executor acrescenta um plugin MCP privado, reutilizando instalações, grants e chaves do Synapse. Não substitui o device-runtime nem aparece como dispositivo pareado na lista de runners nativos.

O OpenCode é opcional: o agente pode usar Git e shell diretamente. Delegar a `opencode run` cria chamadas adicionais ao provedor. O ambiente é persistente e compartilhado pelo workspace, não um sandbox por conversa.

## Arquitetura e isolamento

- `synapse-dev-runner`: TypeScript, SDK MCP oficial, Streamable HTTP, Git, Bash, Python, Docker CLI/Compose e OpenCode.
- `synapse-runner-docker`: daemon rootless exclusivo dos ambientes de desenvolvimento. Nenhum socket Docker do host é montado.
- Ambos montam `/workspace` no mesmo caminho para permitir bind mounts dos projetos. Imagens, containers, repositórios e estado do OpenCode têm volumes próprios.
- A API alcança o MCP pela rede interna `runner-control`. O runner acessa seu daemon com TLS pela rede `runner-tools`; o daemon não participa da rede do banco. Não há portas publicadas nem rotas Traefik para esses serviços.

Rootless DinD ainda exige `privileged: true` no container externo e compartilha o kernel do servidor Dokploy. Não oferece isolamento de VM. O perfil fica desativado por padrão. Para código não confiável, use um host/VM dedicado antes de habilitá-lo. O shell pode acessar arquivos, rede e credenciais disponíveis no container; validar o diretório inicial não transforma Bash em uma prisão de arquivos. Os agentes autorizados compartilham esse ambiente.

## Habilitar no Dokploy

Revise o requisito de `privileged` e a capacidade do host antes do deploy. Os limites padrão são 2 GiB para o executor e 4 GiB para o daemon; não são reservas. Configure no ambiente do Compose:

```dotenv
COMPOSE_PROFILES=runner
SYNAPSE_RUNNER_ENABLED=true
SYNAPSE_RUNNER_EXECUTION_ENABLED=true
SYNAPSE_RUNNER_WORKSPACE_ID=<UUID real do workspace 6acorda>

# Somente para OpenCode; Git/shell/Docker não precisam dessas variáveis:
SYNAPSE_RUNNER_9ROUTER_URL=<URL OpenAI-compatible do 9router com o caminho da API>
SYNAPSE_RUNNER_9ROUTER_KEY=<credencial do provedor>
```

Se já usa outros perfis, acrescente `runner` à lista existente. Confirme no preview do Compose do Dokploy que os dois serviços foram incluídos. Não é necessário cadastrar domínio ou alterar o Cloudflare para este runner interno.

As opções de memória, CPU, versão do OpenCode e storage driver estão em `.env.example`. O driver padrão `vfs` evita depender de overlay/FUSE, com maior consumo de disco e menor desempenho. A imagem fixa OpenCode npm `1.19.6` com configuração V1; outras versões podem ter contratos diferentes.

Quando habilitada, a API executa no startup o seed idempotente do catálogo builtin, incluindo **6acorda Dev Runner**. Esse procedimento atualiza o catálogo pelos serviços existentes, sem criar contas ou agentes. Desabilitar a flag não remove instalações anteriores.

Após o deploy autorizado:

1. Em **MCP administrativo**, crie uma chave exclusiva com o UUID do workspace e somente as quatro permissões abaixo. Não reutilize uma chave de administração completa.
2. Instale **6acorda Dev Runner** pelo catálogo de plugins, informe a chave no campo secreto e conceda acesso aos agentes que devem executar tarefas. O endereço interno vem do deployment.
3. Faça os testes de aceitação abaixo. Credenciais GitHub não são criadas automaticamente.

| Ferramenta          | Comportamento                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `runner_status`     | Contadores, workspace e toolchain prevista. Não comprova disponibilidade do Docker ou do provedor.                                  |
| `runner_exec`       | Shell assíncrono com `jobId`, diretório inicial relativo a `/workspace` e timeout de 1 a 1800 segundos. Requer execução habilitada. |
| `runner_job_get`    | Estado, exit code e saída da tarefa da mesma chave.                                                                                 |
| `runner_job_cancel` | Cancela o grupo de processos da tarefa da mesma chave. Requer execução habilitada.                                                  |

Cada chamada revalida a chave pela API. Workspace, ferramenta e flag de execução são verificados antes de iniciar comandos. Os grants do Synapse controlam quais agentes invocam o plugin. Revogar a chave impede novas chamadas; processos já iniciados continuam até terminar, timeout ou parada do serviço.

## Testes de aceitação reais

Execute `runner_status`, depois `runner_exec` com:

```json
{
  "directory": ".",
  "command": "git --version && docker version && docker compose version && opencode --version",
  "timeoutSeconds": 60
}
```

Consulte `runner_job_get` até terminar e confirme exit code zero. Execute também `docker run --rm alpine:3.21 echo runner-ok` para validar TLS e containers; isso baixa uma imagem no daemon dedicado. Verifique que chave ausente/revogada, chave sem `runner_exec`, chave de outro workspace e execução desabilitada impedem comandos.

O healthcheck HTTP verifica o processo. Os comandos acima verificam a toolchain e o daemon reais. O 9router e repositórios privados exigem testes separados com suas credenciais, sem imprimi-las.

## Trabalhar com projetos

Configure credenciais Git de escopo mínimo fora do Git e das memórias. Repositórios e submódulos privados precisam de autorização correspondente. Comece com leitura; conceda escrita/push conforme a tarefa. Não monte credenciais de produção nem o diretório pessoal do host.

Após configurar acesso ao repositório, uma tarefa pode executar:

```bash
mkdir -p /workspace/projetos
git clone --recurse-submodules https://github.com/sixacorda/docs.git /workspace/projetos/docs
```

Use diretório, branch ou worktree próprios por tarefa. Leia os documentos/submódulos atuais e registre o commit de referência nas memórias do Synapse. Siga PRD → TechSpec → Tasks → Implementação → Testes → Code Review → Deploy. Acesso ao terminal não concede autorização para publicar em produção.

Para subir ambientes revisados, use um nome Compose exclusivo: `docker compose -p tarefa-123 up -d`. Bind mounts devem partir de `/workspace`. As portas são publicadas dentro do daemon dedicado: do executor, acesse `http://synapse-runner-docker:PORTA`, não `localhost`. Nenhuma preview fica pública automaticamente; isso exige configuração e autorização separadas.

O OpenCode lista os três modelos sem escolher um padrão ou presumir superioridade. Selecione explicitamente o modelo validado para a tarefa, por exemplo:

```bash
opencode run --model nine-router/cx/gpt-5.6-sol "Analise o projeto e apresente os testes necessários"
```

Os outros IDs são `nine-router/cx/gpt-5.6-terra` e `nine-router/cx/gpt-5.6-luna`. Valide acesso e capacidades no 9router. OpenCode recebe permissões de shell/edição dentro do container, sem confirmação interativa por comando.

## Auditoria, persistência e rollback

A auditoria registra chave, ferramenta, workspace, resultado e duração, sem comandos, argumentos ou saídas. Subprocessos recebem apenas variáveis permitidas, sem credenciais administrativas da API. A chave do 9router é repassada para o OpenCode. A saída remove segredos conhecidos, mas comandos ainda podem revelar arquivos ou transformar credenciais: não solicite impressão de segredos.

Há até duas tarefas com processos ativos e cem registros retidos, com saída limitada a 32768 caracteres por stream. Jobs e saídas ficam em memória, perdidos ao reiniciar; os volumes preservam projetos, estado do OpenCode e daemon. Não há limpeza automática de imagens/volumes.

Cancelar um job não encerra containers destacados por `docker compose up -d`. Para encerrar um ambiente revisado, use `docker compose -p tarefa-123 down` no diretório correto, sem `-v`. Não faça limpeza global no host.

Rollback: revogue a chave, desabilite `SYNAPSE_RUNNER_EXECUTION_ENABLED`, remova os grants/instalação conforme necessário e pare os dois serviços do runner no Dokploy. Remova `runner` dos perfis e defina `SYNAPSE_RUNNER_ENABLED=false` no próximo deploy. Preserve os volumes. Não há migração destrutiva nem reconstrução de banco.

## Validação local e pendências

Os testes verificam shell real, escopos MCP, workspace, diretórios/symlinks, concorrência, timeout, cancelamento e redaction. O Compose é validado estruturalmente. Este ambiente não permite acesso ao socket Docker: build da imagem, inicialização DinD/TLS, conexão do plugin e endpoints reais dependem dos testes de aceitação no Dokploy. Esta alteração não realiza deploy.
