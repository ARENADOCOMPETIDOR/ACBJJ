# Arena do Competidor — Cloudflare D1

## Recursos provisionados

- D1 database: `acbjj-production`
- Database ID: `645a1cfd-f3a4-4ae4-befd-36db5a10b538`
- Worker: `acbjj-d1-api`
- Binding: `DB`
- Worker URL: `https://acbjj-d1-api.arenadocompetidor.workers.dev`

O Worker já está publicado e habilitado em `workers.dev`. O endpoint exige autenticação Bearer e não aceita requisições sem o segredo privado.

## Segredo do Worker e variáveis privadas do app

1. No painel Cloudflare, abra Workers & Pages → `acbjj-d1-api` → Settings → Variables and Secrets.
2. Crie o Secret `ACBJJ_D1_API_TOKEN` com um segredo aleatório forte, de pelo menos 32 caracteres (recomendado 64). Não o coloque no código, no navegador, em variáveis públicas ou em mensagens.
3. No ambiente privado do servidor da aplicação no Google AI Studio, defina:
   - `ACBJJ_D1_API_URL=https://acbjj-d1-api.arenadocompetidor.workers.dev`
   - `ACBJJ_D1_API_TOKEN=` o mesmo valor configurado no Worker.
4. Não envie o segredo no chat. Mantenha o valor igual nos dois ambientes.

## Driver de banco: manter Neon por enquanto

**Não configure `ACBJJ_DATABASE_DRIVER=d1` nesta etapa.** O Neon continua sendo o banco ativo da aplicação até a importação de dados, auditoria dos registros, testes de login e validação das rotas. Mantenha `NEON_DATABASE_URL` sem alterações.

Depois que as variáveis privadas estiverem configuradas, o endpoint autenticado pode ser testado sem trocar o driver de produção. A troca para D1 será uma etapa separada, somente após a migração e os testes.

## Operações D1 já preparadas no código

- Schema SQLite/Drizzle separado do schema PostgreSQL, mantendo o PostgreSQL como padrão.
- Endpoint privado de consulta, lote e health check.
- Rota de diagnóstico `/api/d1-test-connection`: valida o segredo no Worker, executa `SELECT 1` e uma consulta SQL real de contagem de usuários/alunos sem exibir dados pessoais ou alterar o driver ativo.
- Prevenção de seed automático em D1 vazio.
- Escritas comuns do ledger de XP e resgates com controle de concorrência e lote D1 atômico.
- Transições de resgate com débito/estorno e ajuste de estoque em lote atômico.
- Exclusão de conta/aluno com remoção de registros relacionados e auditoria em um único lote, mantendo proteção da conta administradora.
- Sincronização de vínculos aluno/turma via lote D1.

## Testes e proteção de dados

A branch de migração está isolada em `migrate/cloudflare-d1-backend`, na PR de rascunho #1. O workflow verifica TypeScript, build e testes de contrato. A PR permanece em rascunho e não foi mesclada.

O banco D1 foi provisionado e a estrutura foi verificada. As tabelas de usuários, alunos, professores e configurações continuam vazias; nenhum cadastro do Neon foi copiado ou excluído. A verificação de chaves estrangeiras no D1 retornou sem inconsistências.

## Preparação e execução da migração Neon → D1

O importador está em `scripts/migrate-neon-to-d1.ts`, com o comando `npm run migrate:neon-to-d1`.

**Prévia (somente leitura):**
```bash
npm run migrate:neon-to-d1
```
A prévia verifica autenticação do Worker, saúde do D1, 72 tabelas de origem, todas as colunas, contagens, vínculos, tamanho de cada instrução e o estado das tabelas que precisam iniciar vazias. Não grava nenhuma linha.

**Importação (somente depois de aprovar a prévia e testar `/api/d1-test-connection`):**
```bash
npm run migrate:neon-to-d1 -- --apply
```

Se uma importação for interrompida, a retomada idempotente usa:
```bash
npm run migrate:neon-to-d1 -- --apply --resume
```
A retomada só é aceita quando as contagens de destino não excedem as da origem. O processo usa um snapshot PostgreSQL `REPEATABLE READ READ ONLY`, importa em lotes menores que o limite do Worker e não executa `DELETE`, `UPDATE` ou DDL no Neon.

### Política de dados

- Preserva IDs, UIDs, vínculos, perfis atuais e credenciais existentes em `users.raw_user` e `alunos.raw_student`; remove apenas as chaves redundantes do ciclo antigo desses dois JSONs. Senhas, faixa, graus, histórico de graduação e notificações são mantidos.
- Mantém o conteúdo/configuração das provas e as 30 questões, mas remove respostas, notas, pontuação, flags antifraude e vínculo/nota individual antigos.
- Não importa histórico do ciclo anterior: presença, check-ins, justificativas, XP, medalhas, conquistas, metas, tentativas/avaliações, ciclos antigos, sessões e tokens de redefinição ficam fora do D1.
- Limpa somente caches JSON redundantes de presença, metas, conquistas, provas e alertas que já estão vazios na origem. Configurações de operação, layout do Terminal e demais preferências são mantidas.
- Corrige vínculos legados de carteirinhas: quando `user_id` contém um ID de aluno, converte para o UID do usuário relacionado; se não houver usuário válido, preserva o vínculo antigo exatamente como está. O FK de `carteirinhas.user_id` no Neon está marcado `NOT VALID`, por isso o D1 não força validação retroativa desse campo.
- Em quatro snapshots antigos de auditoria, remove somente cópias Base64 de foto acima de 500 KB que excedem o limite por linha do D1. As fotos atuais de usuários permanecem nas tabelas de perfil; os eventos e demais campos de auditoria são mantidos.
- Preserva os metadados de `backup_records`, mas não importa snapshots embutidos de presença, justificativas, notificações e alunos afetados que poderiam reintroduzir dados do ciclo antigo.
- Antes de gravar, reprova qualquer instrução que exceda o payload seguro de 400 KB. Depois da importação, compara contagens, quantidade de credenciais com senha, questões preservadas e tabelas históricas vazias.

**Não configure `ACBJJ_DATABASE_DRIVER=d1` e não faça o corte de produção nesta fase.** Só depois da importação conferida, teste de login com contas reais e validação das rotas será planejada a troca do banco ativo. Neon permanece intacto como rollback.

## Observação sobre compatibilidade

O Worker bloqueia transações SQL interativas, locks advisory e DDL. As rotinas migradas usam lotes D1 atômicos. Se alguma rota remanescente tentar executar SQL específico de PostgreSQL não traduzido pelo Worker, ela retornará erro explícito; isso deve ser detectado nos testes de rotas antes da troca de produção.
