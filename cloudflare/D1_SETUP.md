# Arena do Competidor — Cloudflare D1

## Componentes

- D1 database: `acbjj-production`
- Worker: `acbjj-d1-api`
- Binding: `DB`

## Publicação do Worker

Na raiz do projeto, publique com Wrangler:

```bash
npx wrangler deploy --config wrangler.toml
npx wrangler secret put ACBJJ_D1_API_TOKEN --config wrangler.toml
```

Use um segredo forte e aleatório. Não coloque o segredo no código, navegador ou variável pública.

## Variáveis privadas do servidor

Depois de publicar o Worker e obter sua URL, configure no ambiente servidor do Arena:

- `ACBJJ_D1_API_URL=https://<worker-url>`
- `ACBJJ_D1_API_TOKEN=<mesmo segredo configurado no Worker>`
- `ACBJJ_DATABASE_DRIVER=d1`

**Não ative `ACBJJ_DATABASE_DRIVER=d1` ainda.** O Neon continua como fonte de produção até a importação, limpeza controlada, testes de login, gravações e validação de rotas. Mantenha `NEON_DATABASE_URL` durante toda a migração.

## Bloqueios conhecidos antes da virada

O D1 não aceita transações SQL interativas (`BEGIN/COMMIT/ROLLBACK`) através de Worker. Rotinas atuais que usam transações interativas ou bloqueios advisory do PostgreSQL precisam ser convertidas para lotes atômicos do D1 antes da troca de produção. O Worker retorna erros explícitos nesses comandos; ele não finge atomicidade.

Enquanto essas conversões não forem feitas, os seguintes fluxos retornam um erro controlado no modo D1, sem alterar dados:

- Exclusão de contas/alunos: `DELETE /users/:uid`, `DELETE /usuarios/:uid`, `DELETE /students/:id` e `DELETE /alunos/:id`.
- Solicitação de resgate de recompensa: `POST /gamificacao/recompensas/resgatar` e `POST /recompensas/resgatar`.
- Mudança de status ou estorno de resgate: `PATCH|POST /gamificacao/resgates/:id/status` e `POST /gamificacao/resgates/:id/estorno` (inclui a rota de estorno sem parâmetro).

A sincronização de vínculos aluno/turma já usa lote atômico D1 e divide operações em blocos pequenos.

O endpoint privado aceita apenas consultas da aplicação (`SELECT`, `WITH`, `INSERT`, `UPDATE`, `DELETE`, `REPLACE`), uma instrução por chamada. DDL e comandos administrativos não são expostos pela API.
