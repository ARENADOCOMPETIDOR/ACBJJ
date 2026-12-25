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

Não configure credenciais PostgreSQL na aplicação. Desenvolvimento e produção usam exclusivamente Cloudflare D1. A única exceção é o banco descartável do GitHub Actions durante os testes automatizados, por meio de `ACBJJ_TEST_DATABASE_URL`; ele não é acessível pela aplicação publicada e não aponta para o antigo banco.

## Verificação operacional

- `GET /api/health`: confirma a disponibilidade do backend, a conexão com o banco e o schema.
- `GET /api/cloudsql/d1-test-connection`: confirma a comunicação autenticada com o Worker D1.
- `GET /api/cloudsql/test-connection`: confere a conexão e a integridade básica do schema D1.

Essas verificações devem retornar HTTP 200, `schemaAvailable: true` e nenhuma tabela/coluna obrigatória ausente.

## Desenvolvimento e testes

A integração Neon foi removida da aplicação. O driver PostgreSQL só é ativado quando `NODE_ENV=test`, para o banco temporário do GitHub Actions; todos os ambientes de execução da aplicação usam D1 sem fallback. A ferramenta de importação foi removida após a migração.
