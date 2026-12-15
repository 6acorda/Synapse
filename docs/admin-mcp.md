# MCP administrativo do Synapse / 6acorda

Para clonar/editar projetos e executar ambientes, consulte [dev-runner.md](dev-runner.md). O runner é um plugin MCP privado separado: suas quatro permissões aparecem na criação de chaves, mas suas ferramentas são oferecidas somente pelo endpoint interno do runner. O endpoint administrativo mantém suas 62 ferramentas REST.

Implementação local, sem deployment ou alteração de dados em produção. A implantação real e o inventário continuam pendentes de acesso e autorização. O fork usa um único `docker-compose.dokploy.yml`: sem overlay, arquivo de credenciais no servidor ou túnel SSH obrigatório.

## Como habilitar no Dokploy

1. Disponibilizar o código revisado no fork usado pelo Dokploy (nenhum push/deploy foi feito automaticamente). Manter o Compose Path em `docker-compose.dokploy.yml`.
2. Configurar o DNS de `mcp-harness.6acorda.com.br` para o servidor.
3. No Environment do deployment, definir:

```dotenv
ADMIN_MCP_PUBLIC_ENABLED=true
ADMIN_MCP_DOMAIN=mcp-harness.6acorda.com.br
ADMIN_MCP_TRAEFIK_NETWORK=dokploy-network
ADMIN_MCP_CERT_RESOLVER=letsencrypt
ADMIN_MCP_WRITES_ENABLED=false
ADMIN_MCP_DELETES_ENABLED=false
```

Os valores de rede e resolver devem corresponder ao Traefik real do Dokploy. O YAML já inclui rede externa, labels, TLS, build, healthcheck e porta interna 3100. Não adicionar outro domínio automático para o mesmo MCP na UI, para evitar routers concorrentes. Não há publicação de porta no host. Sem `ADMIN_MCP_PUBLIC_ENABLED=true`, o Traefik não expõe o serviço.

4. Após autorização de produção, fazer deployment de **api, web e admin-mcp**, pois esta versão acrescenta endpoints de gestão de chaves e interface. Preserve o mesmo projeto Compose, `.env`, volumes e serviços existentes. A nova tabela de credenciais é criada de forma aditiva pela API; não há `db:rebuild` nem modificação do hash do schema original.
5. Entrar no Synapse como super administrador e abrir **Acesso → MCP administrativo**, ou `/platform/admin-mcp`. Criar uma API key com nome, validade, ferramentas e UUIDs de workspaces. A seleção inicial é somente leitura. A chave completa aparece uma única vez: copiar para o gerenciador de segredos do cliente.
6. Conectar o cliente à URL `https://mcp-harness.6acorda.com.br/mcp` com a chave criada. Sem autenticação a URL deve retornar 401. Validar ferramentas de leitura e o inventário antes de habilitar alterações.

Para permitir escrita, configurar `ADMIN_MCP_WRITES_ENABLED=true` e criar uma chave que conceda as ferramentas necessárias. Exclusões exigem também `ADMIN_MCP_DELETES_ENABLED=true`. A autorização da API permanece obrigatória. Não conceder exclusão dos agentes atuais antes da aprovação específica do proprietário.

Este documento é um procedimento revisável, não uma publicação já executada.

## Gestão de API keys dentro do Synapse

A tela permite criar, listar metadados e revogar as próprias chaves. Para alterar permissões ou validade, criar uma substituta e revogar a anterior. Somente super administradores podem criar/usar chaves administrativas nesta primeira versão. A chave representa o usuário que a criou; não é uma credencial superadmin global compartilhada com a equipe.

O banco guarda apenas SHA-256 de uma chave aleatória de 32 bytes, prefixo, nome, policy, dono e validade. A chave completa não é recuperável. Nenhuma sessão do navegador, senha ou chave de LLM é armazenada nessa tabela. Chaves não aparecem em listagens, auditoria ou logs.

Fluxo de autenticação:

- O cliente apresenta a API key ao MCP.
- O MCP valida a chave via `POST /api/v1/admin-mcp/exchange`, sem acesso ao banco.
- A API confere hash, validade, revogação, usuário ativo e privilégio atual. Emite uma credencial REST distinta, assinada, com duração de 60 segundos.
- Nas chamadas REST, a API consulta novamente o registro da chave e confere ferramenta, método, rota, workspace e tipo de recurso, além das ACLs normais dos controllers/serviços. A API key do cliente não é encaminhada como sessão REST.
- Revogação, expiração ou perda do privilégio administrativo bloqueiam novas chamadas, inclusive credenciais delegadas já emitidas. Operações já em processamento podem terminar.

As credenciais MCP não podem emitir novas chaves, revogar chaves ou alcançar endpoints fora do catálogo. O endpoint de listagem de workspaces também filtra os workspaces permitidos no backend. Exclusão/edição de agente não pode ser usada para excluir/editar um plugin pela rota comum de recursos.

Endpoints app-facing de gestão (autenticação de sessão + superadmin):

| Método | Endpoint                                 | Função                                      |
| ------ | ---------------------------------------- | ------------------------------------------- |
| GET    | `/api/v1/platform/admin-mcp/settings`    | URL e catálogo das ferramentas              |
| GET    | `/api/v1/platform/admin-mcp/keys`        | Metadados das próprias chaves               |
| POST   | `/api/v1/platform/admin-mcp/keys`        | Criar e exibir a chave uma vez              |
| DELETE | `/api/v1/platform/admin-mcp/keys/:keyId` | Revogar; resposta 204                       |
| POST   | `/api/v1/admin-mcp/exchange`             | Validar API key e emitir delegação restrita |

## Variáveis

| Variável                                                                                      | Uso                                                                                                |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `ADMIN_MCP_PUBLIC_ENABLED`                                                                    | Publicar o router Traefik; padrão false.                                                           |
| `ADMIN_MCP_DOMAIN`                                                                            | Domínio; padrão `mcp-harness.6acorda.com.br`.                                                      |
| `ADMIN_MCP_TRAEFIK_NETWORK`                                                                   | Rede externa do Traefik; padrão `dokploy-network`.                                                 |
| `ADMIN_MCP_CERT_RESOLVER`                                                                     | Resolver TLS; padrão `letsencrypt`.                                                                |
| `ADMIN_MCP_WRITES_ENABLED`                                                                    | Permitir ferramentas de escrita concedidas na chave; padrão false.                                 |
| `ADMIN_MCP_DELETES_ENABLED`                                                                   | Permitir exclusões concedidas na chave; padrão false.                                              |
| `ADMIN_MCP_AUTH_MODE`                                                                         | Compose define `synapse`: chaves geridas na aplicação.                                             |
| `ADMIN_MCP_API_URL`                                                                           | Compose define `http://synapse-admin-mcp-api:3001`, alias exclusivo na rede interna; somente REST. |
| `ADMIN_MCP_RESOURCE_URL`                                                                      | Compose deriva a URL canônica do domínio.                                                          |
| `ADMIN_MCP_PUBLIC_URL`                                                                        | Compose informa à API a URL exibida na tela.                                                       |
| `SYNAPSE_ADMIN_MCP_TOKEN`                                                                     | Somente no cliente: a API key criada no Synapse.                                                   |
| `ADMIN_MCP_URL`, `ADMIN_MCP_TOKEN_FILE`, `ADMIN_MCP_WORKSPACE_ID`, `ADMIN_MCP_INVENTORY_PATH` | Script read-only de validação/inventário.                                                          |

Não inserir API keys no YAML, `.env.example`, Dockerfile ou Git. O deployment não precisa de nenhuma chave MCP: elas são criadas no Synapse. O exemplo `packages/admin-mcp/examples/config.example.json` é uma alternativa legada de configuração estática por arquivo; não é usado pelo Compose Dokploy atual. Esse modo mantém a autenticação Bearer/OAuth por principals já implementada para setups privados. OAuth com um issuer externo continua exigindo issuer/JWKS, audience, scopes e cliente PKCE compatível; o modo nativo atual usa API key, sem anunciar um fluxo OAuth que ainda não existe.

## Configuração dos clientes

ChatGPT Desktop com host MCP local e Codex CLI podem usar a configuração compartilhada em `~/.codex/config.toml`:

```toml
[mcp_servers.synapse_admin]
url = "https://mcp-harness.6acorda.com.br/mcp"
bearer_token_env_var = "SYNAPSE_ADMIN_MCP_TOKEN"
startup_timeout_sec = 20
tool_timeout_sec = 45
```

Disponibilizar a variável ao processo do cliente pelo gerenciador de segredos. No Desktop: Settings → MCP servers, reiniciar a conexão; `/mcp` mostra o estado. No Codex, `codex mcp list` mostra a configuração.

Claude Code, `.mcp.json` com referência à variável (nunca o valor literal):

```json
{
  "mcpServers": {
    "synapse-admin": {
      "type": "http",
      "url": "https://mcp-harness.6acorda.com.br/mcp",
      "headers": { "Authorization": "Bearer ${SYNAPSE_ADMIN_MCP_TOKEN}" }
    }
  }
}
```

Clientes cloud que exigem OAuth precisam do issuer/integração OAuth adicional; não basta fornecer uma URL ou usar o login do Synapse como issuer. Nenhum arquivo dos seus clientes foi alterado automaticamente.

Referências oficiais: [Dokploy Compose](https://docs.dokploy.com/docs/core/docker-compose), [Traefik no Dokploy](https://docs.dokploy.com/docs/core/docker-compose/example), [MCP Desktop/Codex](https://developers.openai.com/codex/mcp), [OAuth MCP](https://developers.openai.com/plugins/build/auth), [Claude Code](https://code.claude.com/docs/en/mcp).

## Arquitetura e análise

A análise cobriu os módulos de auth, platform, workspace, organization, workspace-resources, model-groups, memory, skills, mcp-plugins, chat e remote-agents; os contratos de shared; o bootstrap DB; Dockerfiles; e navegação/administração web.

O SDK oficial TypeScript 1.29.0 fornece Streamable HTTP stateless com respostas JSON. Os schemas e o catálogo são compartilhados em `@synapse/shared/admin-mcp`; o sidecar não acessa DB. Criação/edição/exclusão de agentes usa workspace-resources e os serviços existentes; organization mantém leitura/árvore/versões. Identidade e personalidade usam os documentos canônicos existentes, e hierarquia usa parentId. Model Groups, memórias e grants continuam nos módulos existentes. Reverse-MCP de remote-agents não foi alterado.

A API acrescenta uma extensão aditiva `admin_mcp_keys` sob lock de migração. `schema.sql`, seu hash e as tabelas existentes permanecem intactos. O repo usa Kysely/camelCase e decodifica policy JSON com Zod; serviço, presenter, controller e contratos compartilhados mantêm seus limites. A extensão tem tipagem explícita no repo, sem editar o arquivo gerado do banco. Nenhum segredo de LLM é necessário para gerenciar a chave MCP.

Auditoria da API usa o logger pino existente com scope `audit`. O sidecar escreve JSON em stderr: requestId, principal, ferramenta, workspace, alvo, resultado, duração e status, sem argumentos, resultados, credenciais ou erros REST originais. Logs Docker têm rotação. Configurações/operações sensíveis não são registradas como corpos. Retenção central de auditoria depende do deployment.

Limites do sidecar: corpo 1 MiB, resposta REST 4 MiB, timeout REST 20 s, 32 operações simultâneas, 120 requests/min por principal e 600/min global. Host/Origin são verificados. `/healthz` verifica somente o processo; `health_get` consulta a API. O serviço roda sem root, sem Docker socket, sem capabilities, com filesystem read-only. GET/DELETE no transporte MCP retornam 405; chamadas de ferramentas, inclusive exclusões administrativas, usam POST.

## Validação e inventário

O Dockerfile preserva tanto o `node_modules` da raiz quanto os de cada workspace do runtime. O lockfile instala `tldts@6` e `tldts-core@6` dentro de `packages/shared/node_modules`; copiar somente as dependências da raiz causa `ERR_MODULE_NOT_FOUND` ao importar shared. A imagem final executa uma checagem de importação dos contratos e do servidor HTTP, sem credenciais ou abertura de porta, para impedir que uma imagem com dependências ausentes seja produzida. A correção foi verificada com instalação limpa: o layout antigo reproduziu o erro de `tldts`, e o layout corrigido carregou todos esses módulos. O build Docker real continua pendente neste ambiente por falta de acesso ao socket Docker.

```bash
npm run build -w @synapse/shared
npm run build -w @synapse/admin-mcp
npm test -w @synapse/admin-mcp
npm run build -w packages/web-next
```

Verificação local: build do MCP e dos contratos compartilhados aprovado, 17 testes aprovados, build de produção do frontend aprovado, Compose validado com roteamento habilitado/desabilitado, guards de arquitetura/logging/datetime aprovados. A checagem completa da API não foi concluída: faltam dependências de backend neste ambiente e a instalação foi interrompida pelo bloqueio de uma dependência Git (`libsignal`, transitiva de `baileys`). O build da imagem Docker, a migração em PostgreSQL real e o smoke autenticado de produção continuam pendentes. Nenhuma publicação foi executada.

Os testes cobrem tokens, assinatura/issuer/audience/scopes OAuth estático, configuração nativa sem segredos de deployment, schemas, defaults somente leitura, limites por ferramenta/workspace, delegações curtas, redaction, revogação, perda de privilégio, expiração e exclusões cruzadas entre tipos de recurso. Um cliente SDK real conversa com handlers HTTP em memória e uma API simulada, sem precisar abrir portas. Isso não equivale a validação do Dokploy ou dos endpoints reais.

Após deployment autorizado e criação de uma chave de leitura:

```bash
export ADMIN_MCP_URL=https://mcp-harness.6acorda.com.br/mcp
export ADMIN_MCP_WORKSPACE_ID=UUID_REAL_DO_WORKSPACE
export ADMIN_MCP_TOKEN_FILE=/caminho/privado/token-mcp
export ADMIN_MCP_INVENTORY_PATH=/caminho/privado/admin-mcp.inventory.json
npm run smoke -w @synapse/admin-mcp
```

O script consulta agentes/definições/versões/grants/modelos/árvore, recursos, membros, memórias, skills/plugins, conversas e runners/agentes remotos. Retorna falha se houver endpoints indisponíveis ou permissões insuficientes. Não altera agentes. O inventário é sensível mesmo com credenciais removidas e é criado com modo 0600. A visibilidade depende das ACLs: não tratar dependências invisíveis como inexistentes. Mensagens podem ser consultadas separadamente com paginação pela ferramenta correspondente.

## Equipe especializada proposta

`packages/admin-mcp/src/team.ts` produz oito corpos validados pelos schemas compartilhados, com documentos em português e critérios de qualidade individuais. A proposta não chama a API. Atribuições são limites de função, não grants automaticamente concedidos:

| Agente                | Entrega / responsabilidade                                    | Permissões propostas                                                                          |
| --------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Coordenador de IA     | Coordenação do fluxo, dependências, responsáveis e evidências | Leitura autorizada + memória de decisões; sem administrar usuários/segredos/deploy            |
| Product Owner         | PRD, jornadas, prioridade, critérios observáveis              | Documentos/memórias de produto; sem infraestrutura/modelos/permissões                         |
| Arquiteto de Software | TechSpec, ADRs, contratos e Tasks                             | Leitura de código + documentos/tarefas; sem migração/produção                                 |
| Backend Engineer      | Implementação backend, ACL e testes                           | Branch backend + testes isolados; sem credenciais/deploy de produção                          |
| Frontend Engineer     | Interface, acessibilidade e integração                        | Branch frontend + build/testes; sem segredos/administração                                    |
| DevOps Engineer       | CI, imagem, saúde, observabilidade e rollback                 | Configuração em branch e leitura operacional; produção bloqueada até concessão e aprovação    |
| QA Engineer           | Testes independentes e relatórios verificáveis                | Cenários/testes isolados e relatórios; sem mutação de produção                                |
| Security Engineer     | Threat model, revisão de grants, auth e segredos              | Leitura administrativa autorizada e testes isolados; sem autoconcessão/exploração em produção |

Hierarquia proposta: Coordenador → PO, Arquiteto, DevOps, QA e Security; Arquiteto → Backend e Frontend. Todos colaboram pelo fluxo PRD → TechSpec → Tasks → Implementação → Testes → Code Review → Deploy. Revisão deve ser feita por responsável diferente do implementador. Publicar só com autorização do proprietário.

As instruções exigem leitura dos documentos atuais de `sixacorda/docs` e submódulos e referências ao commit utilizado. Não se presume que esses repositórios estejam montados nos runners: verificar acesso antes. O MCP administrativo não executa git/SSH; configure acesso de leitura aos repositórios nas capacidades existentes dos agentes/runners, após revisão dos grants. Não colar credenciais de GitHub nas memórias. Memórias duráveis devem usar owner/scope compartilhados apropriados, com decisões e referências, não cópias indiscriminadas de código ou conversas privadas.

Procedimento de substituição:

1. Gerar inventário real e revisar permissões, conversas, versões, vínculos com pacotes e recursos. Identificar referências por ID e integrações dependentes. Sem esse inventário não é seguro afirmar que agentes genéricos estão sem uso.
2. Revisar a proposta gerada de `teamProposal()`. Criar substitutos somente após autorização para alterações em produção, inicialmente sem grants amplos. Criar pais antes de filhos e resolver `parentKey` em `parentId` real. IDs da proposta são novos apenas para documentos; IDs de agentes vêm da API.
3. Validar os três modelos `cx/gpt-5.6-terra`, `cx/gpt-5.6-luna`, `cx/gpt-5.6-sol` com o mesmo conjunto de tarefas reais: produção de JSON e contratos, tool calling, leitura longa, código backend/frontend, raciocínio de autorização, português, latência, erros e custo. Repetir amostras com mesmas condições, registrar versão/configuração/resultado e verificar limites efetivos do 9router. Não associar um modelo a um cargo antes de evidência. Acessar `/models` prova disponibilidade, não qualidade ou suporte a tools.
4. Conceder apenas as capacidades/skills/plugins necessários usando grants reais do Synapse e validar chamadas permitidas e negadas. ParentId e instruções não substituem controle de acesso. Não habilitar um token administrativo do MCP nos oito agentes indiscriminadamente.
5. Pilotar em conversas aprovadas, mantendo agentes antigos. Conferir memória compartilhada, leitura de documentos, colaboração e handoffs, testes e revisão independente.
6. Apresentar resultados, impacto em conversas/referências e plano de migração ao proprietário. Só depois da validação e da aprovação específica considerar remoção dos antigos. Não editar/remover os atuais por inferência de que são genéricos.

## Ferramentas

O catálogo completo permanece em [admin-mcp-tools.md](./admin-mcp-tools.md). `tools/list` mostra somente as ferramentas concedidas e habilitadas. As mesmas permissões são conferidas na API, inclusive se alguém tentar usar a delegação diretamente no REST.

## Rollback

Após eventual deployment, desligar `ADMIN_MCP_PUBLIC_ENABLED` e parar apenas `admin-mcp` no Dokploy. Revogar as chaves na tela e remover as conexões dos clientes. Um rollback do backend/frontend para o commit anterior pode deixar a tabela de credenciais, sem apagar dados ou volumes; o código antigo não a utiliza. Não executar `compose down -v`, `db:rebuild` ou remoção de usuários. Rollback de imagem não reverte alterações administrativas futuras feitas por ferramentas: guardar as configurações anteriores e planejar a operação inversa. Os agentes atuais permanecem como fallback até aprovação de substituição.

## Arquivos principais

- `docker-compose.dokploy.yml` e `.env.example`: serviço, rede, labels Traefik e flags no próprio YAML.
- `infrastructure/Dockerfile.admin-mcp`: imagem/healthcheck.
- `packages/admin-mcp/src/*`, `test/*`, `scripts/smoke.ts`: transporte, autenticação, REST, auditoria, proposta de agentes e validação.
- `packages/shared/src/admin-mcp/catalog.ts`, `constants/admin-mcp.ts`, `schemas/admin-mcp.ts`: contratos e permissões comuns.
- `packages/api/src/modules/admin-mcp/*`: gestão, persistência, apresentação, escopos e delegações.
- `packages/api/src/infrastructure/database/extensions/admin-mcp.ts`: instalação aditiva da tabela de hashes.
- `packages/api/src/modules/auth/service.ts`, `infrastructure/middleware/auth.ts`, `modules/workspace/controller.ts`, `index.ts`: autenticação restrita e registro dos endpoints.
- `packages/web-next/app/platform/admin-mcp/page.tsx`, `components/app-sidebar.tsx`, `lib/api.ts`: tela, navegação e cliente REST.
- Manifestos/lockfile, `.gitignore`, `.dockerignore` e cópia do manifesto MCP nos Dockerfiles existentes: integração do workspace e proteção de arquivos sensíveis.

O antigo overlay Traefik foi removido: sua configuração foi incorporada ao YAML do Dokploy.
