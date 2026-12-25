# REGRAS PERMANENTES DO PROJETO ACBJJ (Arena do Competidor)

## 1. SEPARAÇÃO E ISOLAMENTO: ALUNOS x PROFESSORES/INSTRUTORES
O sistema utiliza uma tabela `checkins` compartilhada (`tipo_checkin = 'aluno' | 'professor' | 'instrutor'`) e DOIS módulos completamente distintos que devem permanecer 100% isolados:
1. **Presença de ALUNOS/COMPETIDORES**:
   - Mapeada em `checkinsPendentes`/`checkinsConfirmados`, tabela `alunos`.
   - Aprovada por `handleAprovarCheckin(alunoId, dataStr)` em `App.tsx`.
   - Exibida em `CompetitoresCheckinDashboard.tsx`.
2. **Presença de PROFESSORES/INSTRUTORES**:
   - Mapeada em `professorCheckins`, tabela `users` com tipo 'professor'/'instrutor'.
   - Aprovada por `handleAprovarProfessorCheckin(id, adminNome, adminId)` em `App.tsx`.
   - Exibida em `ProfessoresCheckinPane.tsx`.

## 2. NUNCA CONFIAR APENAS EM CAMPOS DE CHECKIN
- NUNCA confiar apenas no campo `cargo` ou `tipoCheckin` de um registro de checkin para decidir se alguém é professor/instrutor.
- SEMPRE cruzar com o tipo real do usuário na tabela `users`.
- Se o usuário não existir na tabela `users`, ou existir com `tipo = 'aluno'`, o registro deve ser REJEITADO/OCULTADO do painel de professores — nunca aceito por padrão nem gravado como registro fantasma.

## 3. IDENTIFICADORES FORTES EM ROTAS DE SAVE (NUNCA USAR NOME PARA PULAR DUPLICIDADE)
- Em qualquer rota de `save` (`POST /students/save`, `POST /users/save`, etc.) que faça checagem de duplicidade (CPF, e-mail, UID):
- NUNCA usar comparação de `nome` para decidir que dois registros são "a mesma pessoa" e pular a checagem de duplicidade.
- A unicidade deve ser validada estritamente por ID numérico, UID, CPF e E-mail.
- Tratamento de erro: capturar violações de constraints únicas do Cloudflare D1/SQLite (por exemplo `SQLITE_CONSTRAINT_UNIQUE`) e retornar status 409 com código e mensagem amigável específica em vez de erro 500 genérico.

## 4. TERMINAL FÍSICO (CATRACA/PORTARIA)
- Em `TerminalPresencaStandalone.tsx`, a detecção de aluno vs professor/instrutor deve cruzar múltiplas fontes (`entityType` do crachá E tipo do usuário no banco).
- Em caso de ambiguidade ou de usuário não encontrado, REJEITAR o check-in com erro visível na interface (`CADASTRO NÃO LOCALIZADO` / `PERFIL INVÁLIDO`) — nunca "chutar" um tipo por padrão nem gravar registro fantasma.

## 5. SEPARAÇÃO NO MÓDULO PROFESSOR YURI CRUZ
- O módulo do PROFESSOR YURI CRUZ (que acumula papel de admin + professor) deve ter as confirmações de presença de ALUNOS dele dentro de `ProfessorUriCruzPane.tsx` (`onAprovarCheckin` de aluno), e as confirmações de presença DELE MESMO como professor dentro de `ProfessoresCheckinPane.tsx` — os dois fluxos nunca devem se misturar.

## 6. VERIFICAÇÃO TWA / DIGITAL ASSET LINKS (APK Android)
- O arquivo `public/.well-known/assetlinks.json` deve existir e ser servido publicamente como JSON puro sem autenticação e sem passar por SPA fallback.
- `public/manifest.json` DEVE manter `"display": "standalone"`.
- O rewrite de SPA em `vercel.json` DEVE manter a exclusão de arquivos com ponto `/((?!api/|assets/|.*\\..*).*)`.
- NUNCA remover ou renomear `public/.well-known/`. Se o `package_name` ou fingerprints do APK mudarem no PWABuilder/Keystore, atualizar o arquivo `public/.well-known/assetlinks.json` no mesmo commit.

## 7. SALVAMENTO COESO E CONFIRMAÇÃO DE EDICÕES (NUNCA ATUALIZAR ESTADO LOCAL ANTES DO BACKEND)
- NUNCA atualizar o estado local (setUsuarios/setAlunos) como se uma edição tivesse sido salva antes de o backend confirmar (response.ok && success !== false).
- SEMPRE exibir ao usuário o erro real retornado pelo backend.
- Toda edição que altere turmaIds/turmas DEVE sincronizar a tabela usuario_turmas chamando syncUsuarioTurmasServer.

## 8. MÚLTIPLOS PROFESSORES/INSTRUTORES POR TURMA (TABELA TURMA_PROFESSORES)
- A lista completa de professores/instrutores de uma turma vive em `turma_professores` (N:N), sincronizada por `syncTurmaProfessoresServer`.
- Os campos singulares `professor`/`professorId` em `turmas` representam apenas o responsável principal e NUNCA devem ser tratados como a lista completa.

## 9. RECONCILIAÇÃO DE REGISTROS ÓRFÃOS/FANTASMAS EM VALIDAÇÃO DE CPF DUPLICADO
- Antes de retornar DUPLICATE_CPF em `/users/save`, SEMPRE checar se o registro conflitante é um órfão/fantasma via `orphan-scan-service.ts` / `contaminated-students-service.ts` antes de bloquear o cadastro legítimo.
- SEMPRE registrar em `auditLogs` todo bloqueio de CPF duplicado, com os IDs de ambos os registros envolvidos.

## 10. JUSTIFICATIVAS DE AUSÊNCIA: PERSISTÊNCIA INTEGRAL EM TABELA DEDICADA E RESOLUÇÃO DE CONFLITOS DE PRESENÇA
- Toda justificativa DEVE ser gravada na tabela dedicada `justificativas_faltas` (`POST /api/cloudsql/justificativas/save`) no momento exato em que for CRIADA (`handleJustificarFalta`), e não apenas ao ser analisada/aprovada/rejeitada/excluída.
- NUNCA atualizar o estado local antes da confirmação do servidor (evitar split-brain entre blob e tabela dedicada).
- Resolução de conflitos de presença x ausência na mesma data:
  - Na criação (`handleJustificarFalta`): se o aluno já possui presença confirmada na data, bloquear a criação de justificativa pendente com alerta claro.
  - Na aprovação (`handleAprovarJustificativa`): verificar se existe registro conflitante em `checkinsConfirmados` para o mesmo aluno e data. Se existir, remover do estado e excluir do backend (`DELETE /api/cloudsql/checkins/:id`), garantindo que o abono da justificativa seja a única fonte da presença para aquele dia.
- Entidades com tabela dedicada própria no banco de dados devem ter persistência direta na tabela em TODOS os pontos do seu ciclo de vida (criar, atualizar, analisar, excluir), nunca apenas em ações finais.

## 11. VÍNCULO DE IDENTIDADE ESTRITAMENTE POR ID (NUNCA POR NOME) E IMUTABILIDADE DE IDS EM EDIÇÕES
- A identidade de qualquer pessoa no sistema (aluno, professor, instrutor, usuário) é definida exclusivamente pelo seu ID interno (`id`). Nome, CPF e e-mail podem ser editados ao longo do tempo; o ID NUNCA muda depois de criado.
- Nenhuma rota de edição de cadastro (`/users/save`, `/students/save` ou qualquer outra) pode, sob nenhuma hipótese, gerar um novo ID para uma pessoa que já existe. Toda edição é estritamente um UPDATE preservando o `id` da pessoa.
- Toda entidade ou registro vinculado a uma pessoa (documentos, certificados, justificativas de ausência, graduações, contratos, medalhas, check-ins) DEVE gravar o `alunoId` e/ou `userId` no momento da criação, e usar prioritariamente esse ID para filtragem e exibição.
- Nomes armazenados em registros vinculados servem estritamente como cópia de conveniência visual (`alunoNome`), nunca como critério exclusivo de correspondência.
- Ao salvar documentos e certificados, o backend e frontend devem assegurar que `alunoId` seja preenchido com o ID canônico do aluno. Registros legados sem `alunoId` devem ser curados retroativamente no banco.

## 12. UNICIDADE DE MÉTRICA E FONTE DE DADOS EM PAINÉIS DE RANKING
- Toda tela ou aba com múltiplos elementos visuais baseados em ranking (tabela principal, pódio dos 3 primeiros, Top 5/Destaques, cards de incentivo e mensagens dinâmicas) DEVE derivar 100% dos seus elementos da MESMA lista ranqueada baseada no critério e filtros ativos (`rankingCriterio`, filtros de faixa e mês).
- NUNCA permitir que um elemento visual (ex.: cards do Top 5, pódio ou mensagens de posição) utilize métricas de frequência histórica geral quando a aba ativa for "Mês Atual" (`frequencia_mes`) ou quando um filtro específico de mês estiver selecionado na "Frequência Geral" (`frequencia_total`).
- A posição relativa de um atleta nos cards de incentivo e no Top 5 deve ser extraída da mesma ordenação oficial que define a tabela principal.

## 13. NUNCA REINTRODUZIR FOTOS EM BASE64 NO PAYLOAD DE ESTADO GLOBAL (FAST ORIGIN TRANSFER)
- O sistema resolveu o problema de consumo excessivo de "Fast Origin Transfer" na Vercel causado por fotos de perfil em base64 embutidas no payload de `GET /api/data`. A arquitetura atual é definitiva e NÃO DEVE ser revertida nem contornada em nenhuma implementação futura.
- Está terminantemente PROIBIDO:
  - Incluir qualquer imagem em base64 ou `data:` URI dentro do objeto de estado global retornado por `api/_lib/cloudsql-state.ts` / `GET /api/data` (`usuarios`, `alunos`, `professores`, `carteirinhasMap`, `checkinsPendentes`, `checkinsConfirmados` ou qualquer array/objeto novo no estado).
  - Fazer qualquer componente do frontend ler `fotoPerfil` do estado global esperando receber a imagem em si — o campo `fotoPerfil` no estado global é SEMPRE uma URL relativa (ex.: `/api/avatar/user/{uid}?v={timestamp}`, `/api/avatar/student/{id}?v={timestamp}`) ou `null`/`temFoto: boolean`, nunca o conteúdo da imagem.
  - Criar rotas ou funções que devolvam imagens embutidas em vez de referências aos endpoints de avatar.
- Sempre que uma funcionalidade precisar exibir foto de perfil:
  1. Usar tag `<img>` apontando para o endpoint de avatar correspondente (`/api/avatar/user/:uid`, `/api/avatar/student/:id`, ou `/api/avatar/:id`), nunca renderizar a partir de base64 vindo do estado global.
  2. Se for necessário buscar a imagem no backend (geração de PDF, exportação, e-mail), buscar sob demanda através de `api/_lib/avatar-service.ts`, nunca duplicando a lógica de resolução de foto.
  3. Ao salvar nova foto (`ModalEditarFotoPerfil` ou qualquer fluxo de upload), SEMPRE atualizar o parâmetro de versão (`?v=timestamp`) da URL do avatar para invalidar o cache de CDN/navegador corretamente — nunca reaproveitar a mesma URL sem versionamento após trocar a imagem.
  4. Manter os cabeçalhos de cache de longa duração (`Cache-Control: public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800`) e suporte a `ETag`/`If-None-Match` (retornando HTTP 304 com 0 bytes quando a imagem não mudou) em qualquer endpoint de avatar novo ou alterado.
- Exceção documentada: `src/utils/carteirinhaPrintDocument.ts` (gerador de HTML para "Ver Carteirinha"/"Imprimir") pode precisar embutir a imagem por ser renderizado fora do ciclo normal do React — qualquer tratamento especial feito ali deve continuar estritamente isolado nesse arquivo e NUNCA servir de justificativa para reintroduzir base64 em `cloudsql-state.ts` ou no estado global.
- Se uma tarefa parecer exigir voltar a embutir imagens no estado global, a solução correta é ajustar o endpoint de avatar ou a forma como o consumidor o requisita — NUNCA reverter para base64 no payload principal.

## 14. RESTAURAÇÃO E MONITORAMENTO DO MOTOR GEMINI NA CENTRAL DE ATENDIMENTO IA
- A Central de Atendimento IA (`AiCentralModal.tsx` → `api/ai-chat.ts` → `SupportCenterOrchestrator`) opera com o motor Gemini para processamento de linguagem natural e encadeamento inteligente de ferramentas (multi-tool chaining).
- **Tratamento de Exceções e Auditoria de Falhas**:
  - NUNCA mascarar silenciosamente falhas de execução do Gemini com `console.warn` genérico ou fallbacks não auditados.
  - SEMPRE registrar em `api/ai-chat.ts` e `orchestrator.ts` logs estruturados com `console.error` contendo `message`, `status`, `name` e `stack` sempre que a chamada ao Gemini falhar ou se a chave de API estiver ausente.
- **Transparência e Diagnóstico para Administrador**:
  - O backend SEMPRE retorna o atributo `source` (`'gemini'`, `'gemini_with_tools'`, `'master_engine'`, `'master_engine_with_tools'`) e a lista de `toolsExecuted`.
  - O frontend (`AiCentralModal.tsx`) DEVE SEMPRE renderizar um indicador/badge de diagnóstico abaixo das respostas da IA exclusivamente para o perfil Administrador, evidenciando se a resposta foi originada pelo modelo Gemini ou pelo fallback determinístico.
- **Configuração de Ambiente**:
  - `GEMINI_API_KEY` deve estar obrigatoriamente configurada nas Environment Variables da Vercel para todos os ambientes (Production, Preview, Development) com chave ativa e projeto com quotas vigentes.
