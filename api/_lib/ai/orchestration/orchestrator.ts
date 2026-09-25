/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 4: ORCHESTRATOR (MOTOR DE ORQUESTRAÇÃO AVANÇADA)
 *
 * Gerencia a execução completa do diálogo:
 * 1. Classifica intenção (Tipo A: Conceitual, Tipo B: Factual/Dados, Tipo C: Híbrida)
 * 2. Resolve e injeta Conhecimento Oficial relevante
 * 3. Orquestra o ciclo de Function Calling do Gemini com limite estrito de ciclos e proteção contra loops
 * 4. Executa cada Tool estritamente via Authorization Engine e ToolRegistry
 * 5. Provê fallback local inteligente determinístico caso o Gemini esteja indisponível
 */

import { GoogleGenAI } from '@google/genai';
import { resolveOfficialKnowledge } from '../knowledge/resolver.js';
import { toolRegistry } from '../tools/registry.js';
import type { CanonicalContext } from '../../canonical-context-service.js';
import { classifyUserIntent, type IntentClassificationResult } from './intent-classifier.js';

export interface OrchestratorInput {
  message: string;
  history?: Array<{
    role: 'user' | 'model' | 'assistant';
    content: string;
  }>;
  context: CanonicalContext;
  geminiApiKey?: string;
}

export interface OrchestratorOutput {
  reply: string;
  classification: IntentClassificationResult;
  toolsUsed: Array<{
    name: string;
    params: any;
    success: boolean;
  }>;
  executionMode: 'gemini' | 'deterministic_fallback';
  knowledgeApplied: boolean;
}

const MAX_ORCHESTRATION_TURNS = 4;

export class SupportCenterOrchestrator {
  /**
   * Ponto central de entrada da orquestração
   */
  public async handleRequest(input: OrchestratorInput): Promise<OrchestratorOutput> {
    const { message, history = [], context, geminiApiKey } = input;

    // 1. Classificação de Intenção com Suporte a Histórico Multiturno (Continuity)
    const classification = classifyUserIntent(message, context, history);

    // 2. Se for ação bloqueada de segurança (ex: approve_checkin via IA)
    if (classification.isBlockedAction) {
      return {
        reply: `⚠️ **Ação Não Permitida na Central de IA**\n\n${classification.blockedReason || 'Esta operação não pode ser executada pela Central de IA por motivos de segurança.'}\n\nPara homologar ou alterar presenças, acesse o painel correspondente com perfil autorizado.`,
        classification,
        toolsUsed: [],
        executionMode: 'deterministic_fallback',
        knowledgeApplied: true,
      };
    }

    // 3. Resolução de Conhecimento Oficial
    const knowledgeResolution = resolveOfficialKnowledge(message);

    // 4. Se não houver chave da API do Gemini ou for modo offline, executar fallback determinístico com alerta explícito
    if (!geminiApiKey || geminiApiKey.trim() === '') {
      console.error('[Orchestrator] GEMINI_API_KEY ausente ou vazia no ambiente! O atendimento está operando em modo determinístico degradado.');
      return this.executeDeterministicFallback(
        message,
        context,
        classification,
        knowledgeResolution,
        history
      );
    }

    // 5. Execução via Gemini com Multi-Tool Chaining
    try {
      return await this.executeGeminiFlow(
        message,
        history,
        context,
        classification,
        knowledgeResolution,
        geminiApiKey
      );
    } catch (err: any) {
      console.error('[Orchestrator] Falha na execução via Gemini, acionando fallback determinístico:', {
        message: err?.message,
        status: err?.status,
        name: err?.name,
        stack: err?.stack,
      });
      return this.executeDeterministicFallback(
        message,
        context,
        classification,
        knowledgeResolution,
        history
      );
    }
  }

  /**
   * Executa a chamada generateContent com estratégia resiliente de fallback entre modelos oficiais:
   * 1. process.env.GEMINI_MODEL (se configurado)
   * 2. gemini-flash-latest (modelo flash primário oficial)
   * 3. gemini-3.1-flash-lite (modelo leve de altíssima disponibilidade)
   * 4. gemini-3.8-flash (modelo flash de última geração)
   *
   * Garante que instabilidades temporárias (503), limitações de quota (429) ou modelos descontinuados (404)
   * em um modelo específico não derrubem a execução da IA.
   */
  private async callGeminiWithFallback(ai: GoogleGenAI, contents: any[], config: any): Promise<any> {
    const candidateModels = [
      process.env.GEMINI_MODEL,
      'gemini-2.5-flash',
      'gemini-flash-latest',
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
    ].filter(Boolean) as string[];

    let lastError: any = null;

    for (const model of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config,
        });
        return response;
      } catch (err: any) {
        lastError = err;
        console.warn(`[Orchestrator] Falha temporária com modelo "${model}" (${err?.status || err?.message}). Tentando próximo candidato...`);
      }
    }

    throw lastError || new Error('Nenhum modelo Gemini disponível respondeu à requisição.');
  }

  /**
   * Fluxo de Execução com Gemini SDK + Multi-Turn Tool Chaining
   */
  private async executeGeminiFlow(
    message: string,
    history: Array<{ role: string; content: string }>,
    context: CanonicalContext,
    classification: IntentClassificationResult,
    knowledgeResolution: any,
    apiKey: string
  ): Promise<OrchestratorOutput> {
    const ai = new GoogleGenAI({ apiKey });

    // Obter definições das ferramentas autorizadas para o usuário atual
    // Se for pergunta Tipo A (pura conceitual) e não requer tools, podemos omitir tools para economizar chamadas
    const authorizedDeclarations =
      classification.questionType === 'TIPO_A_CONCEITUAL' && !classification.requiresTools
        ? []
        : toolRegistry.getGeminiFunctionDeclarations(context);

    // Injeção do Sistema: Papel, Perfil Canônico, Conhecimento Oficial e Diretrizes
    const systemPrompt = this.buildSystemPrompt(context, classification, knowledgeResolution);

    const toolsUsed: Array<{ name: string; params: any; success: boolean }> = [];
    const calledToolSignatures = new Set<string>();

    // Inicializa o histórico para o Gemini
    const contents: any[] = [];

    // Adiciona histórico prévio sanitizado
    for (const h of history.slice(-6)) {
      contents.push({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.content }],
      });
    }

    // Adiciona a mensagem atual
    contents.push({
      role: 'user',
      parts: [{ text: message }],
    });

    let currentTurn = 0;
    let finalReply = '';

    while (currentTurn < MAX_ORCHESTRATION_TURNS) {
      currentTurn++;

      const config: any = {
        systemInstruction: systemPrompt,
        temperature: 0.2,
      };

      if (authorizedDeclarations.length > 0) {
        config.tools = [{ functionDeclarations: authorizedDeclarations }];
      }

      const response = await this.callGeminiWithFallback(ai, contents, config);

      const functionCalls = response.functionCalls || [];

      // Se o Gemini não chamou ferramentas, temos a resposta final
      if (functionCalls.length === 0) {
        finalReply = response.text || '';
        break;
      }

      // Adiciona o turno do modelo com as chamadas de ferramentas aos conteúdos
      contents.push(response.candidates?.[0]?.content || {
        role: 'model',
        parts: functionCalls.map((fc) => ({ functionCall: fc })),
      });

      // Executa as chamadas de ferramentas e acumula os resultados
      const functionResponses: any[] = [];

      for (const fc of functionCalls) {
        const toolName = fc.name;
        const toolArgs = (fc.args as Record<string, any>) || {};

        // Verificação de Loop: se a mesma Tool com os mesmos argumentos já foi chamada
        const signature = `${toolName}:${JSON.stringify(toolArgs)}`;
        if (calledToolSignatures.has(signature)) {
          console.warn(`[Orchestrator] Loop detectado na ferramenta ${toolName}. Interrompendo chamadas repetidas.`);
          functionResponses.push({
            name: toolName,
            response: {
              error: 'Essa ferramenta já foi consultada com estes mesmos parâmetros neste turno. Utilize as informações já fornecidas para responder.',
            },
          });
          continue;
        }
        calledToolSignatures.add(signature);

        // Execução segura passando por ToolRegistry + Authorization Engine
        const toolResult = await toolRegistry.execute(toolName, toolArgs, context);

        toolsUsed.push({
          name: toolName,
          params: toolArgs,
          success: toolResult.success,
        });

        functionResponses.push({
          name: toolName,
          response: toolResult.success ? toolResult.data : { error: toolResult.error },
        });
      }

      // Adiciona as respostas das ferramentas de volta ao diálogo
      contents.push({
        role: 'user',
        parts: functionResponses.map((fr) => ({
          functionResponse: fr,
        })),
      });

      // Se não há mais ferramentas autorizadas ou atingiu o limite, na próxima iteração gerará o texto final
    }

    // Se saiu do loop sem texto final (ex: atingiu o limite de turnos)
    if (!finalReply) {
      const completionResponse = await this.callGeminiWithFallback(ai, contents, {
        systemInstruction: systemPrompt + '\n\nATENÇÃO: Resuma agora com clareza as informações coletadas para o usuário.',
        temperature: 0.2,
      });
      finalReply = completionResponse.text || 'Operação concluída com sucesso com base nas informações apuradas.';
    }

    return {
      reply: finalReply,
      classification,
      toolsUsed,
      executionMode: 'gemini',
      knowledgeApplied: knowledgeResolution.hasMatch,
    };
  }

  /**
   * Execução Determinística Local (Fallback de Alta Confiabilidade)
   * Usado quando a chave do Gemini não está presente ou em caso de indisponibilidade de rede.
   */
  public async executeDeterministicFallback(
    message: string,
    context: CanonicalContext,
    classification: IntentClassificationResult,
    knowledgeResolution: any,
    history: any[] = []
  ): Promise<OrchestratorOutput> {
    const toolsUsed: Array<{ name: string; params: any; success: boolean }> = [];
    let reply = '';

    // CASO 1: Ação Bloqueada por Segurança
    if (classification.isBlockedAction) {
      return {
        reply: `⚠️ **Ação Não Permitida:** ${classification.blockedReason}`,
        classification,
        toolsUsed,
        executionMode: 'deterministic_fallback',
        knowledgeApplied: false,
      };
    }

    // CASO 2: Ação Mutável Explícita (ex: create_ticket)
    if (classification.isMutableActionRequested && classification.mutableActionTarget === 'create_ticket') {
      const toolResult = await toolRegistry.execute(
        'create_ticket',
        {
          descricao: message,
          modulo: classification.primaryTopic === 'general' ? 'Geral' : classification.primaryTopic,
          prioridade: 'Normal',
          aiDiagnosis: `Solicitação registrada via Central de Atendimento pelo usuário ${context.displayName} (${context.role}).`,
        },
        context
      );

      toolsUsed.push({
        name: 'create_ticket',
        params: { descricao: message },
        success: toolResult.success,
      });

      if (toolResult.success && toolResult.data?.ticket) {
        const t = toolResult.data.ticket;
        reply =
          `✅ **Chamado Aberto com Sucesso!**\n\n` +
          `Recebemos a sua solicitação e nossa coordenação já foi notificada.\n\n` +
          `- **Protocolo:** \`${t.protocolo}\`\n` +
          `- **Status:** ${t.status || 'Aberto'}\n` +
          `- **Módulo:** ${t.modulo}\n` +
          `- **Prioridade:** ${t.prioridade}\n` +
          `- **Data de Abertura:** ${new Date(t.createdAt).toLocaleString('pt-BR')}\n\n` +
          `Você pode acompanhar o andamento a qualquer momento através do menu de Suporte ou perguntando por este protocolo aqui no chat.`;
      } else {
        reply = `❌ Não foi possível registrar o chamado no momento: ${toolResult.error?.message || 'Erro inesperado'}. Por favor, tente novamente ou procure a Secretaria da academia.`;
      }

      return {
        reply,
        classification,
        toolsUsed,
        executionMode: 'deterministic_fallback',
        knowledgeApplied: false,
      };
    }

    // CASO 3: Desambiguação / Capacidade de Consulta de Entidade (ex: "Consegue ver sobre um competidor específico?")
    if (classification.intent === 'ENTITY_LOOKUP' && classification.needsDisambiguationOrTarget) {
      if (context.role === 'aluno' || context.role === 'competidor') {
        reply =
          `Olá, **${context.displayName}**!\n\n` +
          `Como aluno/competidor, por diretrizes de segurança e privacidade (LGPD), você pode consultar apenas os seus próprios dados de treino, frequência, graduação e campeonatos.\n\n` +
          `Para consultar seus dados pessoais, você pode perguntar, por exemplo:\n` +
          `- *"Quantas presenças eu tenho este mês?"*\n` +
          `- *"Qual é a minha faixa e graus atuais?"*\n` +
          `- *"Quais são minhas próximas lutas?"*`;
      } else if (context.permissions.isAdmin) {
        reply =
          `Olá, **${context.displayName}**!\n\n` +
          `Sim, consigo consultar os dados cadastrais, frequência e histórico completo de qualquer aluno ou competidor da academia.\n\n` +
          `Por favor, me informe o **nome** do competidor que você deseja consultar.`;
      } else {
        // Professor ou Instrutor
        reply =
          `Olá, **${context.displayName}**!\n\n` +
          `Sim, consigo consultar os dados dos competidores vinculados às suas turmas sob sua responsabilidade.\n\n` +
          `Por favor, me informe o **nome** do aluno que você deseja consultar.`;
      }

      return {
        reply,
        classification,
        toolsUsed,
        executionMode: 'deterministic_fallback',
        knowledgeApplied: false,
      };
    }

    // CASO 3.5: Consulta ou Busca Direta de Competidor/Aluno (ENTITY_LOOKUP ou DATA_LOOKUP com entityQuery)
    // Ex: "REINALDO JUNIOR", "Lucas Silva", "E a frequência dele?"
    if (classification.targetEntity === 'aluno' && classification.entityQuery) {
      if (context.role === 'aluno' || context.role === 'competidor') {
        reply =
          `Olá, **${context.displayName}**!\n\n` +
          `Como aluno/competidor, por diretrizes de segurança e privacidade (LGPD), você pode consultar apenas seus próprios registros no sistema.\n\n` +
          `Para consultar seus próprios treinos e frequência, pergunte por exemplo: *"quantas presenças eu tenho?"* ou *"qual é a minha faixa?"*.`;

        return {
          reply,
          classification,
          toolsUsed,
          executionMode: 'deterministic_fallback',
          knowledgeApplied: false,
        };
      }

      const query = classification.entityQuery.trim();
      const searchResult = await toolRegistry.execute(
        'search_students_in_authorized_scope',
        { query },
        context
      );

      toolsUsed.push({
        name: 'search_students_in_authorized_scope',
        params: { query },
        success: searchResult.success,
      });

      if (searchResult.success && searchResult.data) {
        const students = searchResult.data.students || [];

        if (students.length === 0) {
          reply =
            `Olá, **${context.displayName}**!\n\n` +
            `Não encontrei nenhum competidor com o nome **"${query}"** dentro do seu escopo autorizado.\n\n` +
            `Por favor, verifique a ortografia do nome ou informe dados adicionais (como a turma) para refinar a busca.`;
        } else if (students.length === 1) {
          const st = students[0];
          let studentDetails =
            `🥋 **Ficha do Competidor Localizado:**\n\n` +
            `- **Nome:** ${st.nome}\n` +
            `- **Faixa:** ${st.faixa || 'Branca'} (${st.graus || 0}º grau)\n` +
            `- **Turma:** ${st.turma || 'Geral'}\n` +
            `- **Status:** ${st.status || 'Ativo'}`;

          // Se a intenção pede attendance ou se a mensagem solicitou presença/frequência
          if (
            classification.primaryTopic === 'attendance' ||
            message.toLowerCase().includes('frequen') ||
            message.toLowerCase().includes('presen') ||
            message.toLowerCase().includes('treino') ||
            message.toLowerCase().includes('falta')
          ) {
            const attResult = await toolRegistry.execute(
              'get_student_attendance',
              { alunoId: String(st.id) },
              context
            );

            toolsUsed.push({
              name: 'get_student_attendance',
              params: { alunoId: String(st.id) },
              success: attResult.success,
            });

            if (attResult.success && attResult.data) {
              const att = attResult.data;
              studentDetails +=
                `\n\n### 📊 Frequência e Presenças:\n` +
                `- **Total de Presenças Confirmadas:** ${att.totalConfirmed ?? 0}\n` +
                `- **Check-ins Pendentes:** ${att.totalPending ?? 0}\n` +
                (att.recentRecords && att.recentRecords.length > 0
                  ? `- **Últimos Treinos:**\n` +
                    att.recentRecords
                      .slice(0, 3)
                      .map((r: any) => `  • ${r.data} (${r.tipo}): ${r.status}`)
                      .join('\n')
                  : '');
            }
          } else if (
            classification.primaryTopic === 'graduation' ||
            message.toLowerCase().includes('gradua') ||
            message.toLowerCase().includes('faixa') ||
            message.toLowerCase().includes('grau')
          ) {
            const gradResult = await toolRegistry.execute(
              'get_student_graduation',
              { alunoId: String(st.id) },
              context
            );

            toolsUsed.push({
              name: 'get_student_graduation',
              params: { alunoId: String(st.id) },
              success: gradResult.success,
            });

            if (gradResult.success && gradResult.data?.graduation) {
              const g = gradResult.data.graduation;
              studentDetails +=
                `\n\n### 🥋 Histórico de Graduação:\n` +
                `- **Faixa:** ${g.faixaAtual} (${g.grausAtual} graus)\n` +
                `- **Total de Aulas Cumpridas:** ${g.totalAulasCumpridas ?? 0}\n` +
                (g.dataUltimaPromocao ? `- **Última Promoção:** ${g.dataUltimaPromocao}\n` : '');
            }
          }

          reply =
            `Olá, **${context.displayName}**!\n\n` +
            `${studentDetails}\n\n` +
            `*Você pode me fazer perguntas de acompanhamento sobre a frequência, graduação ou histórico deste competidor.*`;
        } else {
          // Mais de 1 aluno encontrado (desambiguação necessária)
          const listStr = students
            .slice(0, 5)
            .map((s: any) => `- **${s.nome}** (Faixa: ${s.faixa || 'Branca'}, Turma: ${s.turma || 'Geral'})`)
            .join('\n');

          reply =
            `Olá, **${context.displayName}**!\n\n` +
            `Encontrei mais de um competidor com o nome **"${query}"** no seu escopo autorizado:\n\n` +
            `${listStr}\n\n` +
            `Por favor, me informe a **turma** ou outro identificador para confirmar qual deles você deseja consultar.`;
        }
      } else {
        reply = `❌ Ocorreu um erro ao consultar o competidor: ${searchResult.error?.message || 'Falha ao processar a busca'}.`;
      }

      return {
        reply,
        classification,
        toolsUsed,
        executionMode: 'deterministic_fallback',
        knowledgeApplied: false,
      };
    }

    // CASO 4: Consulta Analítica / Estatísticas de Treino (AGGREGATION)
    // Ex: "Quem é o aluno com menos treinos?", "Quais alunos treinam menos?", "Quem tem mais faltas?"
    if (classification.intent === 'AGGREGATION') {
      if (context.role === 'aluno' || context.role === 'competidor') {
        reply =
          `Olá, **${context.displayName}**!\n\n` +
          `Como aluno/competidor, por diretrizes de privacidade e proteção de dados (LGPD), você não possui permissão para consultar dados ou rankings comparativos de frequência de outros alunos.\n\n` +
          `Você pode consultar seus próprios treinos a qualquer momento perguntando *"quantas presenças eu tenho?"*.`;

        return {
          reply,
          classification,
          toolsUsed,
          executionMode: 'deterministic_fallback',
          knowledgeApplied: false,
        };
      }

      // Executa a Tool Analítica
      const aggParams = classification.aggregationParams || {
        metric: 'treinos',
        order: 'asc',
        period: 'total',
        limit: 10,
      };

      const toolResult = await toolRegistry.execute('get_authorized_student_training_stats', aggParams, context);

      toolsUsed.push({
        name: 'get_authorized_student_training_stats',
        params: aggParams,
        success: toolResult.success,
      });

      if (toolResult.success && toolResult.data) {
        const d = toolResult.data;
        const ranking = d.ranking || [];
        const metricName =
          d.metric === 'faltas'
            ? 'Faltas'
            : d.metric === 'frequencia'
            ? 'Frequência (Treinos)'
            : 'Treinos Confirmados';
        const orderDesc = d.order === 'asc' ? 'Menor' : 'Maior';
        const periodDesc = d.period === 'mes_atual' ? 'Mês Atual' : 'Histórico Total';

        if (ranking.length === 0) {
          reply =
            `Olá, **${context.displayName}**!\n\n` +
            `Consultei as estatísticas de ${metricName.toLowerCase()} no seu escopo autorizado, porém não foram encontrados alunos com registros para os critérios solicitados.\n\n` +
            `*Escopo: ${d.scopeDescription}*`;
        } else {
          const listItems = ranking
            .map((item: any) => {
              const empateTag = item.isEmpate ? ' *(empate)*' : '';
              const unit = d.metric === 'faltas' ? 'falta(s)' : 'treino(s) confirmado(s)';
              return `**${item.posicao}º**${empateTag} **${item.nome}** — **${item.valorMetrica} ${unit}** (Faixa: ${item.faixa} | Turma: ${item.turma})`;
            })
            .join('\n');

          reply =
            `Olá, **${context.displayName}**!\n\n` +
            `📊 **Estatísticas de ${metricName} — Ordenação: ${orderDesc} para ${d.order === 'asc' ? 'Maior' : 'Menor'} (${periodDesc})**\n\n` +
            `${listItems}\n\n` +
            `---\n` +
            `ℹ️ *Registros oficiais baseados em check-ins homologados no sistema.*\n` +
            `*Escopo analisado: ${d.scopeDescription}*`;
        }
      } else {
        reply = `❌ Ocorreu um erro ao consultar as estatísticas de treinos: ${toolResult.error?.message || 'Falha ao processar a consulta'}.`;
      }

      return {
        reply,
        classification,
        toolsUsed,
        executionMode: 'deterministic_fallback',
        knowledgeApplied: false,
      };
    }

    // CASO 5: Consulta de Alunos de uma Turma
    if (classification.targetEntity === 'turma' && classification.entityQuery) {
      if (context.role === 'aluno' || context.role === 'competidor') {
        reply =
          `Olá, **${context.displayName}**!\n\n` +
          `Como aluno/competidor, você pode consultar suas próprias turmas e horários. Para ver a lista completa de colegas matriculados, por favor consulte a coordenação da sua unidade.`;

        return {
          reply,
          classification,
          toolsUsed,
          executionMode: 'deterministic_fallback',
          knowledgeApplied: false,
        };
      }

      const toolResult = await toolRegistry.execute(
        'search_students_in_authorized_scope',
        { turma: classification.entityQuery, limit: 30 },
        context
      );

      toolsUsed.push({
        name: 'search_students_in_authorized_scope',
        params: { turma: classification.entityQuery },
        success: toolResult.success,
      });

      if (toolResult.success && toolResult.data?.students) {
        const students = toolResult.data.students;
        if (students.length === 0) {
          reply =
            `Olá, **${context.displayName}**!\n\n` +
            `Não encontrei alunos matriculados na turma **"${classification.entityQuery}"** no seu escopo autorizado.`;
        } else {
          const list = students
            .map((s: any) => `- **${s.nome}** (Faixa: ${s.faixa || 'Branca'} | Status: ${s.status})`)
            .join('\n');

          reply =
            `Olá, **${context.displayName}**!\n\n` +
            `🥋 **Alunos da Turma "${classification.entityQuery}" (${students.length} aluno(s) encontrado(s)):**\n\n` +
            `${list}`;
        }
      } else {
        reply = `Não foi possível carregar os alunos da turma no momento.`;
      }

      return {
        reply,
        classification,
        toolsUsed,
        executionMode: 'deterministic_fallback',
        knowledgeApplied: false,
      };
    }

    // CASO 6: Perguntas que requerem dados reais do usuário (Tipo B ou C)
    let liveDataSummary = '';

    if (classification.requiresTools) {
      for (const toolName of classification.recommendedTools) {
        // Pula create_ticket se não foi explicitamente pedido
        if (toolName === 'create_ticket') continue;

        const toolResult = await toolRegistry.execute(toolName, {}, context);
        toolsUsed.push({
          name: toolName,
          params: {},
          success: toolResult.success,
        });

        if (toolResult.success && toolResult.data) {
          const d = toolResult.data;

          if (toolName === 'get_my_attendance') {
            liveDataSummary +=
              `\n\n### 🥋 Seus Dados de Presença (Oficial):\n` +
              `- **Presenças Confirmadas:** ${d.totalConfirmed ?? 0}\n` +
              `- **Check-ins Pendentes:** ${d.totalPending ?? 0}\n` +
              (d.message ? `- *Obs:* ${d.message}\n` : '');
          } else if (toolName === 'get_my_graduation') {
            const g = d.graduation;
            if (g) {
              liveDataSummary +=
                `\n\n### 🥋 Seus Dados de Graduação (Oficial):\n` +
                `- **Faixa Atual:** ${g.faixaAtual}\n` +
                `- **Graus:** ${g.grausAtual}\n` +
                `- **Aulas Cumpridas no Histórico:** ${g.totalAulasCumpridas ?? 0}\n` +
                (g.dataUltimaPromocao ? `- **Última Promoção:** ${g.dataUltimaPromocao}\n` : '');
            }
          } else if (toolName === 'get_my_championships') {
            const list = d.inscriptions || [];
            liveDataSummary +=
              `\n\n### 🏆 Suas Inscrições em Campeonatos:\n` +
              (list.length > 0
                ? list.map((i: any) => `- **${i.campeonatoNome}:** Categoria ${i.categoria || 'Geral'} | Status: ${i.status}`).join('\n')
                : `- Nenhuma inscrição ativa no momento.\n`);
          } else if (toolName === 'get_my_classes') {
            const classes = d.classes || [];
            liveDataSummary +=
              `\n\n### 📅 Suas Turmas e Horários:\n` +
              (classes.length > 0
                ? classes.map((c: any) => `- **${c.nome}:** ${c.diasSemana?.join(', ') || 'Dias a definir'} das ${c.horarioInicio || '--'} às ${c.horarioFim || '--'}`).join('\n')
                : `- Nenhuma turma vinculada no momento.\n`);
          } else if (toolName === 'get_my_tickets') {
            const tickets = d.tickets || [];
            liveDataSummary +=
              `\n\n### 🎫 Seus Chamados e Protocolos:\n` +
              (tickets.length > 0
                ? tickets.map((t: any) => `- Protocolo \`${t.protocolo}\` (${t.status}) - ${t.descricao?.slice(0, 50)}...`).join('\n')
                : `- Você não possui chamados abertos no momento.\n`);
          } else if (toolName === 'get_my_financial_status') {
            const st = d.financialStatus;
            if (st) {
              liveDataSummary +=
                `\n\n### 💳 Sua Situação Financeira:\n` +
                `- **Status Geral:** ${st.isRegular ? '✅ Em Dia' : '⚠️ Pendente / Regularização necessária'}\n` +
                `- **Mensalidades Pendentes:** ${st.pendingInvoicesCount ?? 0}\n`;
            }
          }
        }
      }
    }

    // CASO 3: Construção da resposta combinando Conhecimento Oficial + Dados Reais
    if (knowledgeResolution.hasMatch) {
      const mainEntry = knowledgeResolution.entries[0];
      const matchedFaq = mainEntry.faq?.find((f: any) =>
        message.toLowerCase().includes(f.question.toLowerCase().slice(0, 15))
      );

      const rulesList = mainEntry.rules
        .map(
          (r: any) =>
            `• **${r.name}:** ${r.description}` +
            (r.details && r.details.length > 0 ? `\n  - ${r.details.join('\n  - ')}` : '')
        )
        .join('\n\n');

      const conceptualText =
        `${mainEntry.summary}\n\n` +
        `**Regras Canônicas Oficiais:**\n${rulesList}` +
        (matchedFaq ? `\n\n**Dúvida Frequente (${matchedFaq.question}):**\n${matchedFaq.answer}` : '');

      reply = `Olá, **${context.displayName}**!\n\n${conceptualText}${liveDataSummary}`;
    } else if (liveDataSummary) {
      reply = `Olá, **${context.displayName}**!\n\nConsultei seus registros oficiais no sistema:${liveDataSummary}`;
    } else {
      reply =
        `Olá, **${context.displayName}**! Sou o assistente oficial do **Arena do Competidor (ACBJJ)**.\n\n` +
        `Posso te orientar sobre regras do dojo, registro de presença, como justificar faltas, cálculo do ranking oficial e pontuação de XP, graduação de faixas e graus, campeonatos, suas turmas e chamados.\n\n` +
        `Como posso te ajudar hoje?`;
    }

    return {
      reply,
      classification,
      toolsUsed,
      executionMode: 'deterministic_fallback',
      knowledgeApplied: knowledgeResolution.hasMatch,
    };
  }

  /**
   * Construtor do Prompt de Sistema enriquecido com CanonicalContext e Conhecimento Oficial
   */
  private buildSystemPrompt(
    context: CanonicalContext,
    classification: IntentClassificationResult,
    knowledgeResolution: any
  ): string {
    const knowledgeBlock = knowledgeResolution.hasMatch
      ? `\n\n=== CONHECIMENTO OFICIAL AUDITADO DO SISTEMA (USE COMO FONTE DE VERDADE ABSOLUTA) ===\n${knowledgeResolution.formattedKnowledgeText}\n====================================================================\n`
      : '';

    return (
      `Você é o Assistente Oficial e Especialista da Central de Atendimento do ARENA DO COMPETIDOR (ACBJJ).\n` +
      `Sua missão é atender com presteza, clareza e precisão máxima atletas, professores e administradores.\n\n` +
      `### CONTEXTO DO USUÁRIO AUTENTICADO:\n` +
      `- **Nome:** ${context.displayName}\n` +
      `- **Perfil Canônico:** ${context.role}\n` +
      `- **Aluno ID:** ${context.identity.alunoId ?? 'Não associado'}\n` +
      `- **User ID:** ${context.userId}\n` +
      `- **Permissões:** Admin=${context.permissions.isAdmin}, Professor=${context.permissions.isProfessor}, Instrutor=${context.permissions.isInstrutor}\n\n` +
      `### CLASSIFICAÇÃO DA PERGUNTA:\n` +
      `- **Tipo:** ${classification.questionType}\n` +
      `- **Intenção (Etapa 4):** ${classification.intent}\n` +
      `- **Tópico Principal:** ${classification.primaryTopic}\n` +
      (classification.targetEntity ? `- **Entidade Alvo:** ${classification.targetEntity}\n` : '') +
      (classification.entityQuery ? `- **Busca de Entidade:** ${classification.entityQuery}\n` : '') +
      (classification.needsDisambiguationOrTarget ? `- **Requer Identificador de Alvo:** Sim (perguntar nome/dados)\n` : '') +
      `\n` +
      `### DIRETRIZES FUNDAMENTAIS:\n` +
      `1. **NUNCA INVENTE REGRAS:** Baseie-se exclusivamente nas regras oficiais fornecidas abaixo e nos dados retornados pelas ferramentas.\n` +
      `2. **SEPARAÇÃO DE FATOS E REGRAS:** Em perguntas do Tipo C (híbridas), explique a regra oficial do sistema e depois correlacione com os números reais do usuário obtidos via ferramentas.\n` +
      `3. **SIGILO LGPD:** Nunca revele senhas, CPFs ou dados financeiros de outros atletas. Alunos só podem consultar seus próprios dados.\n` +
      `4. **AÇÕES MUTÁVEIS:** Não abra chamados a menos que o usuário tenha pedido expressamente ("abra um chamado/ticket/protocolo").\n` +
      `5. **SEM APROVAÇÃO DE CHECK-IN:** A IA não homologa presenças. Oriente o usuário a procurar o Professor ou Administrador da turma.\n` +
      `6. **CONSULTA DE COMPETIDOR ESPECÍFICO:** Se o usuário perguntar se você consegue consultar um competidor específico (sem dar o nome):\n` +
      `   - Se for Administrador ou Professor: confirme que sim e solicite o nome do competidor.\n` +
      `   - Se for Aluno: explique cordialmente que por diretrizes de privacidade (LGPD) ele pode consultar apenas seus próprios treinos e ficha.\n` +
      `7. **ESTATÍSTICAS DE TREINO E RANKING (AGGREGATION):** Quando perguntado "quem tem menos treinos", "quem treina menos", "quem tem mais presenças", "quem tem mais faltas":\n` +
      `   - Se for Aluno: explique que não tem autorização para consultar dados de terceiros e convide a ver os próprios treinos.\n` +
      `   - Se for Professor ou Admin: execute a ferramenta 'get_authorized_student_training_stats' com metric ('treinos'|'faltas'|'frequencia') e order ('asc' para menor/menos, 'desc' para maior/mais). Apresente a lista com posições, nomes, faixas, turmas e aponte empates.\n` +
      `8. **ALUNOS DE TURMAS:** Quando solicitado alunos de uma turma específica, utilize 'get_class_students' ou 'search_students_in_authorized_scope' com o filtro de turma.\n` +
      `9. **CONTINUIDADE CONVERSACIONAL (MULTI-TURNO):**\n` +
      `   - Se no turno anterior você solicitou o nome de um competidor/aluno ou turma, e o usuário responder fornecendo esse nome (ex: "REINALDO JUNIOR"), trate isso como a resposta direta à sua solicitação e execute a busca imediatamente via 'search_students_in_authorized_scope'.\n` +
      `   - Se o usuário usar pronomes anafóricos como "ele", "ela", "dele", "dela", "desse aluno", "sua frequência", utilize o competidor mencionado no histórico recente para responder.\n` +
      `   - Se o usuário especificar um período ("este mês", "total") logo após uma pergunta de ranking, mantenha a métrica e ordenação anteriores e filtre pelo período informado.\n` +
      knowledgeBlock
    );
  }
}

export const supportCenterOrchestrator = new SupportCenterOrchestrator();
