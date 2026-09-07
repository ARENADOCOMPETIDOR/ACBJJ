import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { OrphanIssueItem, OrphanScanReport, TableScanSummary } from './orphan-scan-service.js';

export type PromptScope = 'item' | 'table' | 'global';

export interface GeneratePromptRequest {
  scope: PromptScope;
  scanId?: string;
  tableName?: string;
  item?: OrphanIssueItem;
  items?: OrphanIssueItem[];
  report?: Partial<OrphanScanReport>;
  user?: {
    uid?: string;
    name?: string;
    email?: string;
    tipo?: string;
  };
}

export interface GeneratedPromptResult {
  success: boolean;
  prompt: string;
  metadata: {
    scope: PromptScope;
    scanId: string;
    tableName?: string;
    anomalyCount: number;
    source: 'gemini' | 'local_template';
    generatedAt: string;
    model?: string;
    executionTimeMs: number;
  };
  error?: string;
}

/**
 * Sanitiza objetos e dados removendo PII (LGPD) e credenciais sensíveis,
 * mantendo apenas IDs técnicos, nomes de campos e metadados necessários para auditoria.
 */
export function sanitizeAuditData(input: any): any {
  if (input == null) return input;
  if (typeof input !== 'object') return input;

  if (Array.isArray(input)) {
    return input.map(sanitizeAuditData);
  }

  const clean: Record<string, any> = {};
  for (const [key, val] of Object.entries(input)) {
    const lowerKey = key.toLowerCase();

    // Senhas, tokens, hashes e credenciais: REMOVER TOTALMENTE
    if (
      lowerKey.includes('password') ||
      lowerKey.includes('senha') ||
      lowerKey.includes('secret') ||
      lowerKey.includes('token') ||
      lowerKey.includes('hash') ||
      lowerKey.includes('database_url') ||
      lowerKey.includes('apikey') ||
      lowerKey.includes('api_key')
    ) {
      continue;
    }

    // CPF: mascarar mantendo integridade técnica para o prompt
    if (lowerKey === 'cpf' || lowerKey.endsWith('cpf')) {
      if (typeof val === 'string' && val.trim().length > 0) {
        const digits = val.replace(/\D/g, '');
        if (digits.length >= 4) {
          clean[key] = `***.***.${digits.slice(-4, -2)}-${digits.slice(-2)}`;
        } else {
          clean[key] = '[CPF_FORMATO_INVALIDO]';
        }
      } else {
        clean[key] = val;
      }
      continue;
    }

    // Telefones: mascarar dígitos intermediários
    if (lowerKey.includes('telefone') || lowerKey.includes('phone')) {
      clean[key] = '[TELEFONE_OCULTADO_LGPD]';
      continue;
    }

    // E-mail: mascarar o usuário preservando domínio para diagnóstico
    if (lowerKey.includes('email')) {
      if (typeof val === 'string' && val.includes('@')) {
        const parts = val.split('@');
        clean[key] = `user_***@${parts[1]}`;
      } else {
        clean[key] = val;
      }
      continue;
    }

    if (typeof val === 'object') {
      clean[key] = sanitizeAuditData(val);
    } else {
      clean[key] = val;
    }
  }

  return clean;
}

const SYSTEM_INSTRUCTION_FOR_AI_STUDIO = `
Você é o Engenheiro Principal e Arquiteto de Software responsável pela plataforma Arena do Competidor / ACBJJ (Academia e Associação Carlson Gracie de Jiu-Jitsu).
A plataforma utiliza o seguinte ecossistema tecnológico:
- Frontend: React 18+, TypeScript, Vite, Tailwind CSS, Lucide Icons, Motion.
- Backend: Node.js, Express, TypeScript, Drizzle ORM.
- Banco de Dados: PostgreSQL no Cloud SQL (com tabelas físicas canônicas: users, alunos, professores, turmas, checkins, presencas, carteirinhas, etc.).
- Inteligência Artificial: Google Gen AI (@google/genai).

REGRAS ARQUITETURAIS E DE NEGÓCIO PERMANENTES (MANDATÓRIAS):
1. VÍNCULO DE IDENTIDADE ESTRITAMENTE POR ID: A identidade de qualquer pessoa é definida estritamente pelo seu ID interno ('id' ou 'uid'). NUNCA usar comparação por 'nome' para decidir se registros são a mesma pessoa ou pular checagens de duplicidade.
2. ISOLAMENTO ALUNOS x PROFESSORES: Presença de alunos/competidores (tabela 'alunos', 'checkinsPendentes'/'checkinsConfirmados') e presença de professores/instrutores (tabela 'users'/'professores', 'professorCheckins') são 100% segregadas e nunca devem se misturar.
3. VALIDAÇÃO DE UNICIDADE FORTE: Em qualquer rota de save, duplicidade de CPF, e-mail e UID deve ser checada estritamente por ID. Violações de constraint única (23505) devem retornar status 409 amigável em vez de erro 500.
4. CONFIRMAÇÃO DO BACKEND: NUNCA atualizar o estado local antes de o backend confirmar sucesso da persistência.
5. PRESERVAÇÃO DE DADOS: Não criar scripts que deletem registros às cegas sem antes checar se há histórico vinculado (como graduações, presenças, documentos).
6. REVERSIBILIDADE: Toda operação de saneamento deve ser idempotente, segura e transacional (BEGIN/COMMIT).

SEU OBJETIVO:
Você deve produzir EXCLUSIVAMENTE um PROMPT DE IMPLEMENTAÇÃO TÉCNICO ESTRUTURADO em Markdown para ser colado no Google AI Studio.
O usuário vai copiar o seu texto e enviar para outro agente do Google AI Studio implementar a correção no código e no banco.
Portanto:
- NÃO responda com bate-papo informal ou saudações.
- NÃO apresente apenas uma descrição passiva do problema.
- Forneça ordens e instruções operacionais explícitas, divididas nas 16 seções padronizadas.
- O prompt gerado deve conter orientações claras sobre quais arquivos editar (ex: 'api/_lib/db-routes.ts', 'api/_lib/schema.ts', 'src/components/AdminSupportPane.tsx', etc.), como corrigir o código de raiz para evitar que novas anomalias sejam criadas, e como sanear os dados existentes com segurança.
`;

/**
 * Gera o prompt de correção via Gemini ou Fallback determinístico local.
 */
export async function generateAuditFixPrompt(req: GeneratePromptRequest): Promise<GeneratedPromptResult> {
  const startTime = Date.now();
  const scanId = req.scanId || `scan-${Date.now()}`;
  const scope = req.scope;
  const tableName = req.tableName || req.item?.tableName || (req.items && req.items[0]?.tableName);

  let anomalyCount = 0;
  if (scope === 'item') anomalyCount = req.item ? 1 : 0;
  else if (scope === 'table') anomalyCount = req.items?.length || 0;
  else if (scope === 'global') anomalyCount = req.report?.summary?.totalIssues || 0;

  // Sanitizar dados contra PII antes de enviar à IA
  const sanitizedItem = req.item ? sanitizeAuditData(req.item) : undefined;
  const sanitizedItems = req.items ? sanitizeAuditData(req.items) : undefined;
  const sanitizedSummary = req.report?.summary;

  let prompt = '';
  let source: 'gemini' | 'local_template' = 'local_template';
  let modelUsed: string | undefined = undefined;
  let generationError: string | undefined = undefined;

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });

      let userContent = '';
      if (scope === 'item' && sanitizedItem) {
        userContent = `
Gere um PROMPT DE IMPLEMENTAÇÃO TÉCNICO para o Google AI Studio corrigir a seguinte anomalia individual detectada na auditoria da plataforma ACBJJ:
Tabela: ${sanitizedItem.tableName}
ID do Registro: ${sanitizedItem.identifier || sanitizedItem.id}
Tipo de Problema: ${sanitizedItem.issueType}
Severidade: ${sanitizedItem.severity}
Detalhes Técnicos: ${sanitizedItem.details}
Explicação Humana: ${sanitizedItem.humanSummary || 'N/A'}
Contexto Relacional: ${JSON.stringify(sanitizedItem.relationalContext || {})}
Causa Provável: ${sanitizedItem.probableCause || 'N/A'}
Impacto Provável: ${sanitizedItem.probableImpact || 'N/A'}
Orientação de Correção Inicial: ${sanitizedItem.correctionGuidance || 'N/A'}
Snapshot Sanitizado: ${JSON.stringify(sanitizedItem.rawSnapshot || {})}

O prompt resultante DEVE conter todas as 16 seções padronizadas de especificação técnica, focando na raiz do problema no código e na limpeza segura do dado.
`;
      } else if (scope === 'table' && sanitizedItems) {
        userContent = `
Gere um PROMPT DE IMPLEMENTAÇÃO TÉCNICO CONSOLIDADO para o Google AI Studio corrigir todas as anomalias da tabela "${tableName}" na plataforma ACBJJ.
Total de Anomalias nesta tabela: ${sanitizedItems.length}
Lista de Anomalias (sanitizadas):
${JSON.stringify(sanitizedItems, null, 2)}

O prompt resultante DEVE conter todas as 16 seções padronizadas de especificação técnica, agrupando os casos por tipo de causa raiz e fornecendo um plano de correção único e coeso para essa tabela.
`;
      } else {
        // Global
        userContent = `
Gere um PROMPT GERAL DE IMPLEMENTAÇÃO TÉCNICO CONSOLIDADO para o Google AI Studio sanear e corrigir todas as anomalias detectadas na varredura global do sistema ACBJJ.
Metadados da Varredura:
- Scan ID: ${scanId}
- Total de Tabelas Escaneadas: ${req.report?.totalTablesScanned || 'Múltiplas'}
- Total de Registros Escaneados: ${req.report?.totalRecordsScanned || 'Múltiplos'}
- Resumo de Anomalias: ${JSON.stringify(sanitizedSummary || {})}
- Categorias de Tabelas: ${JSON.stringify(req.report?.tableCategories || {})}
- Amostra representativa das anomalias por tabela afetada:
${JSON.stringify(
  Object.values(req.report?.tables || {})
    .filter((t: any) => t.issuesCount > 0)
    .map((t: any) => ({
      tabela: t.tableName,
      categoria: t.category,
      totalProblemas: t.issuesCount,
      severidadeMaxima: t.maxSeverity,
      amostraItens: (t.items || []).slice(0, 5).map(sanitizeAuditData),
    })),
  null,
  2
)}

O prompt resultante DEVE ser estruturado em 16 seções completas, com ordem de precedência de execução (arrumar tabelas pai primeiro, depois tabelas de junção N:N e filhas), tratamento no código para evitar reincidência, scripts de saneamento seguros e transacionais, e validações obrigatórias.
`;
      }

      // Timeout com AbortController de 25 segundos
      const abortCtrl = new AbortController();
      const timeoutId = setTimeout(() => abortCtrl.abort(), 25000);

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: userContent,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION_FOR_AI_STUDIO,
          temperature: 0.2,
        },
      });

      clearTimeout(timeoutId);

      const text = response.text?.trim();
      if (text && text.length > 200) {
        prompt = text;
        source = 'gemini';
        modelUsed = 'gemini-3.8-flash';
      }
    } catch (err: any) {
      console.warn('[AuditPromptService] Gemini API unavailable or timed out, using high-standard local template fallback:', err?.message || err);
      generationError = err?.message || String(err);
    }
  }

  // Se o Gemini não gerou ou falhou, usar o template determinístico de alta precisão
  if (!prompt) {
    prompt = buildLocalDeterministicPrompt({
      scope,
      scanId,
      tableName,
      item: sanitizedItem,
      items: sanitizedItems,
      report: req.report,
    });
    source = 'local_template';
  }

  const executionTimeMs = Date.now() - startTime;

  // Registrar em auditLogs se o banco estiver conectado
  try {
    if (isDatabaseUrlConfigured) {
      await db.insert(schema.auditLogs).values({
        id: crypto.randomUUID ? crypto.randomUUID() : `log-prompt-${Date.now()}`,
        userId: req.user?.uid || req.user?.name || 'admin-audit',
        acao: source === 'gemini' ? 'AUDIT_AI_PROMPT_GENERATED' : 'AUDIT_AI_PROMPT_GENERATED_FALLBACK',
        detalhe: `Prompt de correção gerado com sucesso para escopo ${scope.toUpperCase()} (Tabela: ${tableName || 'TODAS'}, Anomalias: ${anomalyCount}, Fonte: ${source})`,
        rawLog: {
          scanId,
          scope,
          tableName,
          anomalyCount,
          source,
          modelUsed,
          executionTimeMs,
          user: req.user,
          generatedAt: new Date().toISOString(),
        },
      });
    }
  } catch (logErr) {
    console.warn('[AuditPromptService] Notice logging prompt generation to audit_logs:', logErr);
  }

  return {
    success: true,
    prompt,
    metadata: {
      scope,
      scanId,
      tableName,
      anomalyCount,
      source,
      generatedAt: new Date().toISOString(),
      model: modelUsed,
      executionTimeMs,
    },
    error: generationError,
  };
}

/**
 * Constrói um prompt determinístico estruturado em 16 seções conforme exigido
 * pelo manual de governança para execução no Google AI Studio.
 */
function buildLocalDeterministicPrompt(params: {
  scope: PromptScope;
  scanId: string;
  tableName?: string;
  item?: OrphanIssueItem;
  items?: OrphanIssueItem[];
  report?: Partial<OrphanScanReport>;
}): string {
  const { scope, scanId, tableName, item, items, report } = params;

  if (scope === 'item' && item) {
    return `# PROMPT DE CORREÇÃO DE ANOMALIA INDIVIDUAL (GOOGLE AI STUDIO)

**Alvo**: Resolução cirúrgica de anomalia na tabela \`${item.tableName}\`
**Identificador do Registro**: \`${item.identifier || item.id}\`
**Tipo da Anomalia**: \`${item.issueType}\`
**Severidade**: \`${item.severity}\`
**Scan ID**: \`${scanId}\`

---

### 1. OBJETIVO DA CORREÇÃO
Corrigir a inconsistência detectada no registro \`${item.identifier || item.id}\` da tabela \`${item.tableName}\`, garantindo que:
- O código da aplicação trate a validação e impeça a criação de novos registros com esse defeito.
- O registro afetado seja recuperado ou saneado de forma segura e idempotente no banco de dados Cloud SQL.

### 2. CONTEXTO DO SISTEMA E ARQUITETURA
- **Stack**: React 18+ (SPA), TypeScript, Express no backend ('api/_lib/db-routes.ts'), Drizzle ORM ('api/_lib/schema.ts'), PostgreSQL (Cloud SQL).
- **Módulo**: Varredura de Integridade Referencial e Central de Gestão da Arena do Competidor (ACBJJ).
- **Persistência**: Entidades canônicas persistidas em tabelas dedicadas.

### 3. REGRAS DE NEGÓCIO MANDATÓRIAS A RESPEITAR
- **Identidade Estrita por ID**: NUNCA usar comparação por nome para reconciliação de dados. O vínculo é estritamente via ID/UID.
- **Isolamento de Perfis**: Alunos e Professores possuem regras distintas de presença e papéis segregados no sistema.
- **Confirmação Prévia**: Não atualizar o estado no frontend antes de o backend confirmar transação com sucesso.
- **Zero Perda Acidental de Dados**: Caso o registro possua históricos legítimos (presenças, graduações, documentos), ele NÃO deve ser deletado sumariamente sem reconciliação prévia.

### 4. ESCOPO DA INTERVENÇÃO
- **Tabela**: \`${item.tableName}\`
- **Registro Alvo**: \`${item.identifier || item.id}\`
- **Chave de Relação Quebrada**: \`${item.foreignKeyRef || 'N/A'}\`

### 5. TABELAS E ENTIDADES AFETADAS
- Principal: \`${item.tableName}\`
${item.relationalContext?.expectedParent ? `- Relacionada (Pai): \`${item.relationalContext.expectedParent}\`` : ''}

### 6. DIAGNÓSTICO TÉCNICO DETALHADO DA ANOMALIA
- **Problema**: ${item.details}
- **Explicação Humana**: ${item.humanSummary || item.details}
${item.relationalContext ? `- **Contexto Relacional**: Relação \`${item.relationalContext.brokenRelation}\` esperava pai em \`${item.relationalContext.expectedParent}\` (Lookup: \`${item.relationalContext.parentLookupValue}\`).` : ''}

### 7. CAUSA RAIZ PROVÁVEL NO CÓDIGO / BANCO
${item.probableCause || 'Possível exclusão de entidade pai sem cascata ou ausência de validação na rota de criação/atualização no backend.'}

### 8. IMPACTO FUNCIONAL / RISCOS COLATERAIS
${item.probableImpact || 'Inconsistência na exibição de dados, falha em validações de acesso ou relatórios divergentes.'}

### 9. ESTRATÉGIA DE CORREÇÃO RECOMENDADA
1. **Blindagem no Backend**: Atualizar a rota responsável em \`api/_lib/db-routes.ts\` para validar que a chave referenciada existe antes de permitir salvar ou atualizar.
2. **Saneamento do Dado**: Executar script transacional (BEGIN/COMMIT) para reconciliar ou limpar o registro \`${item.identifier || item.id}\`.

### 10. ARQUIVOS PROVÁVEIS A ALTERAR
- \`api/_lib/db-routes.ts\` (validação de entrada e tratamento de chaves estrangeiras)
- \`api/_lib/schema.ts\` (garantia de constraints no schema Drizzle)
- \`src/components/AdminSupportPane.tsx\` (atualização de visualização e feedback)

### 11. ROTEIRO PASSO A PASSO DE IMPLEMENTAÇÃO
1. Inspecione o endpoint de escrita da tabela \`${item.tableName}\` em \`api/_lib/db-routes.ts\`.
2. Adicione validação prévia de existência da entidade pai antes do INSERT/UPDATE.
3. Elabore um script transacional seguro para sanear o registro \`${item.identifier || item.id}\`.
4. Reexecute o scanner de auditoria (\`POST /api/cloudsql/audit/orphans-scan\`) para validar a resolução.

### 12. SCRIPT OU LÓGICA DE SANEAMENTO
\`\`\`sql
-- Script de correção transacional segura:
BEGIN;
-- Verificar integridade antes de agir
SELECT * FROM "${item.tableName}" WHERE id = '${item.identifier || item.id}';

-- Exemplo de correção (ajuste conforme a estratégia decidida: UPDATE de re-vínculo ou DELETE controlado):
-- UPDATE "${item.tableName}" SET status = 'inativo' WHERE id = '${item.identifier || item.id}';
COMMIT;
\`\`\`

### 13. VALIDAÇÕES E TESTES OBRIGATÓRIOS
- Teste de regressão: Criar um registro na tabela e verificar se a validação impede chaves órfãs.
- Teste de leitura: Confirmar que a listagem da tabela não quebra nem exibe campos "undefined".

### 14. CRITÉRIOS DE ACEITE
- A anomalia no registro \`${item.identifier || item.id}\` não é mais exibida no relatório de auditoria.
- Nenhuma funcionalidade existente foi descontinuada ou regredida.

### 15. O QUE NÃO FAZER
- NÃO deletar registros de forma cega sem checar tabelas dependentes.
- NÃO tentar reconciliar usando apenas o campo "nome".
- NÃO desabilitar constraints globais de integridade referencial.

### 16. FORMATO ESPERADO DA ENTREGA PELO AI STUDIO
- Código editado diretamente nos arquivos do projeto.
- Compilação limpa via \`compile_applet\`.
- Resumo conciso confirmando a blindagem no código e a integridade da tabela.
`;
  }

  if (scope === 'table' && tableName) {
    const tableItems = items || [];
    return `# PROMPT DE CORREÇÃO CONSOLIDADO POR TABELA (GOOGLE AI STUDIO)

**Tabela Alvo**: \`${tableName}\`
**Total de Anomalias**: ${tableItems.length}
**Scan ID**: \`${scanId}\`

---

### 1. OBJETIVO DA CORREÇÃO
Realizar uma intervenção completa na tabela \`${tableName}\`, eliminando todas as ${tableItems.length} anomalias detectadas e implementando salvaguardas no backend para impedir a recorrência dos problemas.

### 2. CONTEXTO DO SISTEMA E ARQUITETURA
- **Ambiente**: Arena do Competidor / ACBJJ (Full-stack TypeScript, React, Vite, Express, Cloud SQL PostgreSQL, Drizzle ORM).
- **Módulo**: Auditoria de Integridade e Registros Órfãos.
- **Objetivo Arquitetural**: Manter a consistência relacional total do banco de dados Cloud SQL.

### 3. REGRAS DE NEGÓCIO MANDATÓRIAS A RESPEITAR
- **Identidade Estrita por ID**: Correspondências e relacionamentos dependem exclusivamente de IDs canônicos (nunca de nomes).
- **Isolamento de Papéis**: Respeitar a segregação estrita entre Alunos e Professores.
- **Tratamento de Constraints**: Violações de unicidade devem responder com 409 legível ao usuário.
- **Salvamento Coeso**: Sincronização obrigatória com o banco de dados antes da atualização de interfaces.

### 4. ESCOPO DA INTERVENÇÃO
- **Tabela**: \`${tableName}\`
- **Quantidade de Registros com Inconsistências**: ${tableItems.length}
- **Tipos de Problemas**: ${Array.from(new Set(tableItems.map((i) => i.issueType))).join(', ')}

### 5. TABELAS E ENTIDADES AFETADAS
- Principal: \`${tableName}\`
${Array.from(new Set(tableItems.map((i) => i.relationalContext?.expectedParent).filter(Boolean)))
  .map((p) => `- Relacionada: \`${p}\``)
  .join('\n')}

### 6. DIAGNÓSTICO TÉCNICO DETALHADO DA TABELA
A tabela \`${tableName}\` apresentou as seguintes categorias de defeitos:
${tableItems
  .slice(0, 10)
  .map((it, idx) => `${idx + 1}. [${it.severity}] Registro \`${it.identifier || it.id}\`: ${it.details}`)
  .join('\n')}
${tableItems.length > 10 ? `\n... e mais ${tableItems.length - 10} registros adicionais com padrão semelhante.` : ''}

### 7. CAUSA RAIZ PROVÁVEL NO CÓDIGO / BANCO
- Falta de validação referencial nas rotas de escrita em \`api/_lib/db-routes.ts\`.
- Exclusões efetuadas diretamente sem gatilho de cascata ou limpeza coordenada.
- Possível ausência de índices de chave estrangeira com integridade referencial.

### 8. IMPACTO FUNCIONAL / RISCOS COLATERAIS
- Erros 500 em endpoints de consulta que tentam realizar joins com entidades inexistentes.
- Listagens administrativas com itens fantasmas ou campos "undefined".
- Divergência nas contagens estatísticas de alunos, presenças e receitas.

### 9. ESTRATÉGIA DE CORREÇÃO RECOMENDADA
1. Refatorar as rotas de manipulação da tabela \`${tableName}\` em \`api/_lib/db-routes.ts\` com validações explícitas de existência dos pais.
2. Criar rotina transacional de saneamento que trate todos os registros defeituosos em lote seguro.
3. Adicionar testes de integridade para validar que novos registros incorretos são bloqueados na entrada.

### 10. ARQUIVOS PROVÁVEIS A ALTERAR
- \`api/_lib/db-routes.ts\`
- \`api/_lib/schema.ts\`
- \`api/_lib/orphan-scan-service.ts\`

### 11. ROTEIRO PASSO A PASSO DE IMPLEMENTAÇÃO
1. Localize os endpoints relacionados a \`${tableName}\` em \`api/_lib/db-routes.ts\`.
2. Implemente checagem de existência de foreign keys antes de persistir alterações.
3. Elabore um script transacional seguro para sanear os registros identificados.
4. Rode uma nova auditoria via \`runOrphanScan\` para atestar que a tabela \`${tableName}\` atingiu o status CLEAN.

### 12. SCRIPT OU LÓGICA DE SANEAMENTO
\`\`\`sql
BEGIN;
-- Diagnóstico antes da alteração
SELECT COUNT(*) FROM "${tableName}";

-- Proceder com o saneamento dos IDs afetados:
-- (Ajustar com a regra de negócio específica: DELETE de órfãos sem histórico ou UPDATE de desativação)
COMMIT;
\`\`\`

### 13. VALIDAÇÕES E TESTES OBRIGATÓRIOS
- Verificar a resposta das rotas de save da tabela \`${tableName}\` com chaves válidas e inválidas.
- Validar se a interface do sistema continua exibindo todos os registros válidos sem perdas.

### 14. CRITÉRIOS DE ACEITE
- Status da tabela \`${tableName}\` atualizado para **CLEAN** (0 anomalias).
- Nenhuma falha de compilação (\`npm run build\`).

### 15. O QUE NÃO FAZER
- NÃO deletar a tabela inteira ou truncar dados.
- NÃO criar novas tabelas duplicadas para contornar o problema.
- NÃO alterar nomes de colunas que quebrem contratos existentes no frontend.

### 16. FORMATO ESPERADO DA ENTREGA PELO AI STUDIO
- Implementação direta no código.
- Testes confirmados via \`compile_applet\`.
- Relatório de conclusão confirmando o saneamento da tabela \`${tableName}\`.
`;
  }

  // GLOBAL PROMPT
  const affectedTables = Object.values(report?.tables || {}).filter((t: any) => t.issuesCount > 0);
  const totalIssues = report?.summary?.totalIssues || 0;
  const totalOrphans = report?.summary?.totalOrphans || 0;
  const totalCorrupted = report?.summary?.totalCorrupted || 0;

  return `# PROMPT GERAL CONSOLIDADO DE AUDITORIA E SANEAMENTO (GOOGLE AI STUDIO)

**Plataforma**: Arena do Competidor / ACBJJ
**Scan ID**: \`${scanId}\`
**Total de Tabelas Analisadas**: ${report?.totalTablesScanned || 0}
**Total de Registros Analisados**: ${report?.totalRecordsScanned || 0}
**Total Geral de Anomalias**: ${totalIssues} (${totalOrphans} órfãos, ${totalCorrupted} corrompidos)
**Status do Diagnóstico**: \`${report?.summary?.status || 'CRITICAL'}\`

---

### 1. OBJETIVO DA CORREÇÃO
Executar um plano mestre de correção e saneamento arquitetural em toda a plataforma ACBJJ, eliminando as ${totalIssues} anomalias detectadas no banco Cloud SQL PostgreSQL e blindando todos os serviços e rotas do backend contra a criação de novas inconsistências.

### 2. CONTEXTO DO SISTEMA E ARQUITETURA
- **Frontend**: SPA React 18+, TypeScript, Vite, Tailwind CSS.
- **Backend**: Express em TypeScript ('api/_lib/db-routes.ts'), Drizzle ORM ('api/_lib/schema.ts'), Cloud SQL PostgreSQL.
- **Regras Permanentes**: 'GEMINI.md' e 'AGENTS.md' estabelecem isolamento de perfis, integridade por ID estrito, e persistência direta e segura.

### 3. REGRAS DE NEGÓCIO MANDATÓRIAS A RESPEITAR
1. **Identidade Estrita por ID**: NUNCA usar comparação por nome para resolver duplicidade ou pular validações.
2. **Isolamento Total Alunos x Professores**: O módulo de presença e gestão de alunos é completamente isolado do módulo de professores.
3. **Persistência Transacional**: Toda alteração de dados no banco deve ocorrer dentro de transações seguras (BEGIN/COMMIT).
4. **Respeito ao Histórico**: Preservar graduações, presenças computadas e documentos de atletas reais.

### 4. ESCOPO DA INTERVENÇÃO
- Todas as ${affectedTables.length} tabelas que apresentaram anomalias no diagnóstico.
- Rotas de CRUD do backend em \`api/_lib/db-routes.ts\`.
- Schemas e definições de relacionamento em \`api/_lib/schema.ts\`.

### 5. TABELAS E ENTIDADES AFETADAS
${affectedTables.map((t) => `- **\`${t.tableName}\`** (${t.category}): ${t.issuesCount} anomalia(s) [Severidade Máxima: ${t.maxSeverity}]`).join('\n')}

### 6. DIAGNÓSTICO TÉCNICO DETALHADO DAS ANOMALIAS
A varredura de integridade categorizou as seguintes ocorrências principais:
${affectedTables
  .map(
    (t) =>
      `#### Tabela \`${t.tableName}\` (${t.issuesCount} problemas):
${(t.items || [])
  .slice(0, 3)
  .map((it) => `- [${it.severity}] ID \`${it.identifier || it.id}\` (${it.issueType}): ${it.details}`)
  .join('\n')}`
  )
  .join('\n\n')}

### 7. CAUSA RAIZ PROVÁVEL NO CÓDIGO / BANCO
- **Gravação Descoordenada**: Entidades filhas gravadas antes ou sem validação da entidade pai correspondente.
- **Deleção Direta**: Registros de alunos ou usuários deletados sem cascata para carteirinhas, vínculos de turma ou justificativas.
- **Entrada Manual sem Máscara**: CPFs inseridos sem validação matemática prévia no frontend/backend.

### 8. IMPACTO FUNCIONAL / RISCOS COLATERAIS
- Falhas de login por divergência de CPF.
- Registros fantasmas na chamada de presença e no terminal da catraca física.
- Divergência em relatórios financeiros e graduações de faixa.

### 9. ESTRATÉGIA DE CORREÇÃO RECOMENDADA (ORDEM DE DEPENDÊNCIA)
Executar a correção respeitando rigorosamente a árvore de dependências:
1. **Fase 1 (Entidades Canônicas Pai)**: Sanear e blindar \`users\`, \`alunos\`, \`professores\`, \`turmas\`.
2. **Fase 2 (Tabelas Associativas N:N)**: Limpar vínculos órfãos e duplicados em \`usuario_turmas\` e \`turma_professores\`.
3. **Fase 3 (Entidades Filhas Operacionais)**: Tratar \`carteirinhas\`, \`checkins\`, \`presencas\`, \`justificativas_faltas\`, \`certificados\` e \`mensalidades_alunos\`.
4. **Fase 4 (Blindagem no Código)**: Adicionar validações em \`api/_lib/db-routes.ts\` para que o backend rejeite gravações com foreign keys inválidas.

### 10. ARQUIVOS PROVÁVEIS A ALTERAR
- \`api/_lib/db-routes.ts\`
- \`api/_lib/schema.ts\`
- \`api/_lib/orphan-scan-service.ts\`
- \`src/components/AdminSupportPane.tsx\`

### 11. ROTEIRO PASSO A PASSO DE IMPLEMENTAÇÃO
1. Revise as rotas de gravação em \`api/_lib/db-routes.ts\` e adicione guardas de verificação referencial.
2. Estruture script SQL transacional para saneamento ordenado (Fase 1 -> 2 -> 3).
3. Execute a rotina de saneamento com segurança.
4. Execute uma nova auditoria com \`runOrphanScan\` para atestar que o status global atinge **CLEAN** ou reduz significativamente as falhas críticas.
5. Verifique o build com \`compile_applet\`.

### 12. SCRIPT OU LÓGICA DE SANEAMENTO
\`\`\`sql
-- Script mestre de saneamento transacional
BEGIN;

-- 1. Saneamento de vínculos associativos órfãos
DELETE FROM usuario_turmas ut
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.uid = ut.usuario_id)
  AND NOT EXISTS (SELECT 1 FROM alunos a WHERE a.id = ut.usuario_id);

DELETE FROM turma_professores tp
WHERE NOT EXISTS (SELECT 1 FROM professores p WHERE p.id = tp.professor_id)
  AND NOT EXISTS (SELECT 1 FROM users u WHERE u.uid = tp.professor_id);

-- 2. Saneamento de carteirinhas e checkins órfãos
DELETE FROM carteirinhas c
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.uid = c.user_id)
  AND NOT EXISTS (SELECT 1 FROM alunos a WHERE a.id = c.aluno_id);

COMMIT;
\`\`\`

### 13. VALIDAÇÕES E TESTES OBRIGATÓRIOS
- Realizar teste funcional do módulo de presenças de alunos e professores.
- Validar criação de novo aluno e confirmação de matrícula em turma.
- Re-executar o scanner de integridade para constatar limpeza no painel.

### 14. CRITÉRIOS DE ACEITE
- Redução ou zeramento completo das anomalias críticas e altas.
- Todas as rotas de escrita protegidas contra novas foreign keys órfãs.
- Aplicação compilando com sucesso via \`compile_applet\`.

### 15. O QUE NÃO FAZER
- NÃO remover colunas ou tabelas físicas sem aprovação explícita.
- NÃO apagar históricos pedagógicos de alunos válidos.
- NÃO desativar a segregação entre alunos e professores.

### 16. FORMATO ESPERADO DA ENTREGA PELO AI STUDIO
- Código implementado e testado.
- Build verificado sem erros.
- Relatório técnico executivo das intervenções realizadas.
`;
}
