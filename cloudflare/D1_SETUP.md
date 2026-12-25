# Arena do Competidor — Cloudflare D1 (produção)

## Banco oficial

- Banco: `acbjj-production`
- Database ID: `645a1cfd-f3a4-4ae4-befd-36db5a10b538`
- Worker: `acbjj-d1-api`
- Binding do Worker: `DB`
- URL: `https://acbjj-d1-api.arenadocompetidor.workers.dev`

A aplicação de produção utiliza exclusivamente Cloudflare D1. O backend força o driver D1 em ambiente de produção e não tenta fallback para PostgreSQL caso as variáveis de D1 estejam ausentes ou inválidas. Nesse cenário, a API falha de forma explícita em vez de tentar conectar-se a outro banco.

## Configuração privada

No Cloudflare, abra Workers & Pages → `acbjj-d1-api` → Settings → Variables and Secrets e mantenha o Secret `ACBJJ_D1_API_TOKEN` com pelo menos 32 caracteres aleatórios (recomendado 64).

Na hospedagem da aplicação, mantenha somente estas variáveis de banco para produção:

- `ACBJJ_DATABASE_DRIVER=d1`
- `ACBJJ_D1_API_URL=https://acbjj-d1-api.arenadocompetidor.workers.dev`
- `ACBJJ_D1_API_TOKEN` (Secret, igual ao segredo do Worker)

Não configure `NEON_DATABASE_URL`, `POSTGRES_URL` ou `DATABASE_URL` na produção. `DATABASE_URL` pode ser usada exclusivamente em ambiente local para testes/inspeção PostgreSQL; o backend de produção ignora esse caminho.

## Verificação operacional

- `GET /api/health`: confirma a disponibilidade do backend, a conexão com o banco e o schema.
- `GET /api/cloudsql/d1-test-connection`: confirma a comunicação autenticada com o Worker D1.
- `GET /api/cloudsql/test-connection`: confere a conexão e a integridade básica do schema D1.

Essas verificações devem retornar HTTP 200, `schemaAvailable: true` e nenhuma tabela/coluna obrigatória ausente.

## Desenvolvimento e testes

O suporte PostgreSQL permanece somente como compatibilidade local para a suíte de testes e ferramentas de desenvolvimento. Ele não é uma opção de banco de produção. A ferramenta de importação Neon → D1 foi removida do fluxo de execução após a migração concluída.
