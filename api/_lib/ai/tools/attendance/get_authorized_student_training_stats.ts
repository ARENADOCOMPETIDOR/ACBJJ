/**
 * AI TOOL: get_authorized_student_training_stats
 * Tool analítica e READ-ONLY para estatísticas de treino, frequência e faltas de alunos
 * dentro do escopo relacional estritamente autorizado (Etapa 4 - Central de Atendimento com IA).
 *
 * Permissões:
 * - Administrador: análise global de todos os alunos ou filtrada por turma.
 * - Professor / Instrutor: análise restrita aos alunos de suas turmas atribuídas.
 * - Aluno / Competidor: negado por padrão pelo Authorization Engine (attendance.search).
 */

import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetAuthorizedStudentTrainingStatsParams {
  metric?: 'treinos' | 'presencas' | 'faltas' | 'frequencia';
  order?: 'asc' | 'desc';
  period?: 'total' | 'mes_atual';
  turmaId?: string;
  limit?: number;
  offset?: number;
}

export interface StudentStatsItem {
  posicao: number;
  alunoId: string;
  nome: string;
  faixa: string;
  turma: string;
  valorMetrica: number;
  totalTreinos: number;
  treinosMesAtual: number;
  totalFaltas: number;
  isEmpate: boolean;
}

export const getAuthorizedStudentTrainingStatsTool: ToolContract<GetAuthorizedStudentTrainingStatsParams> = {
  name: 'get_authorized_student_training_stats',
  description:
    'Retorna estatísticas analíticas de treinos confirmados, frequência ou faltas de alunos no escopo autorizado, ordenados de forma ascendente ou descendente (ex: quem tem menos treinos, quem tem mais presenças, quem tem mais faltas).',
  category: 'attendance',
  resource: 'attendance',
  action: 'search',
  parameters: {
    type: 'object',
    properties: {
      metric: {
        type: 'string',
        enum: ['treinos', 'presencas', 'faltas', 'frequencia'],
        description: 'Métrica a ser analisada: treinos (presenças confirmadas), faltas (ausências) ou frequência.',
        default: 'treinos',
      },
      order: {
        type: 'string',
        enum: ['asc', 'desc'],
        description: 'Direção da ordenação: "asc" para menos treinos/frequência mais baixa, "desc" para mais treinos/frequência mais alta.',
        default: 'desc',
      },
      period: {
        type: 'string',
        enum: ['total', 'mes_atual'],
        description: 'Período a ser considerado: "total" para histórico acumulado ou "mes_atual" para o mês corrente.',
        default: 'total',
      },
      turmaId: {
        type: 'string',
        description: 'Opcional: ID da turma para restringir a análise aos alunos dela matriculados.',
      },
      limit: {
        type: 'integer',
        description: 'Quantidade máxima de resultados a retornar (padrão 10, máximo 50).',
        default: 10,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento de paginação (padrão 0).',
        default: 0,
      },
    },
  },

  resolveTarget(params) {
    return {
      isPublic: false,
      turmaId: params.turmaId ? String(params.turmaId).trim() : undefined,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const metric = (p.metric || 'treinos').toLowerCase() as 'treinos' | 'presencas' | 'faltas' | 'frequencia';
      const order = (p.order || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
      const period = (p.period || 'total').toLowerCase() === 'mes_atual' ? 'mes_atual' : 'total';
      const { limit, offset } = clampPagination(p.limit || 10, p.offset || 0);
      const cleanTurmaId = p.turmaId ? String(p.turmaId).trim() : '';

      // 1. Definição do Escopo de Alunos
      const studentConditions = [];

      // Filtra alunos inativos por padrão
      studentConditions.push(
        or(
          sql`${schema.alunos.status} IS NULL`,
          sql`LOWER(${schema.alunos.status}) NOT IN ('inativo', 'desativado', 'bloqueado', 'rejeitado')`
        )
      );

      // Restrição de perfil: se não for Administrador, restringe aos alunos autorizados
      if (!ctx.permissions.isAdmin) {
        if (!ctx.scope.alunoIds || ctx.scope.alunoIds.length === 0) {
          return {
            data: {
              metric,
              order,
              period,
              scopeDescription: 'Nenhum aluno vinculado às atribuições do usuário.',
              totalAlunosNoEscopo: 0,
              ranking: [],
            },
            pagination: {
              total: 0,
              limit,
              offset,
              hasMore: false,
            },
          };
        }

        studentConditions.push(inArray(schema.alunos.id, ctx.scope.alunoIds.map((id) => String(id))));
      }

      // Filtro opcional de turma
      if (cleanTurmaId) {
        studentConditions.push(
          or(
            sql`${schema.alunos.rawStudent}->>'turma' ILIKE ${'%' + cleanTurmaId + '%'}`,
            sql`${schema.alunos.rawStudent}->>'turmaId' = ${cleanTurmaId}`,
            sql`${schema.alunos.rawStudent}->'turmaIds' ? ${cleanTurmaId}`
          )
        );
      }

      const whereStudent = and(...studentConditions);

      // Busca os alunos do escopo
      const studentsList = await db.select().from(schema.alunos).where(whereStudent);

      if (studentsList.length === 0) {
        return {
          data: {
            metric,
            order,
            period,
            scopeDescription: ctx.permissions.isAdmin
              ? 'Nenhum aluno ativo cadastrado no sistema.'
              : 'Nenhum aluno ativo vinculado ao seu escopo de turmas.',
            totalAlunosNoEscopo: 0,
            ranking: [],
          },
          pagination: {
            total: 0,
            limit,
            offset,
            hasMore: false,
          },
        };
      }

      const alunoIds = studentsList.map((s) => String(s.id));

      // 2. Prefixo do Mês Atual (Horário de Brasília)
      const now = new Date();
      const currentMonthPrefix = now.toISOString().slice(0, 7); // ex: "2026-03"

      // 3. Consulta em lote de Check-ins Confirmados dos alunos no escopo
      const checkinRecords = await db
        .select({
          alunoId: schema.checkins.alunoId,
          dataHora: schema.checkins.dataHora,
          status: schema.checkins.status,
        })
        .from(schema.checkins)
        .where(
          and(
            inArray(schema.checkins.alunoId, alunoIds),
            sql`LOWER(${schema.checkins.status}) IN ('confirmado', 'confirmada', 'aprovado')`
          )
        );

      // Agrupa check-ins por alunoId e calcula datas únicas
      const checkinsMap: Record<string, { total: number; mesAtual: number; datasSet: Set<string> }> = {};
      for (const id of alunoIds) {
        checkinsMap[id] = { total: 0, mesAtual: 0, datasSet: new Set<string>() };
      }

      for (const c of checkinRecords) {
        if (!c.alunoId || !checkinsMap[c.alunoId]) continue;
        const dateStr = (c.dataHora || '').split('T')[0].split(' ')[0].trim();
        if (dateStr) {
          checkinsMap[c.alunoId].datasSet.add(dateStr);
        }
      }

      // 4. Consulta em lote de Faltas (justificativas) dos alunos no escopo
      const faltasRecords = await db
        .select({
          alunoId: schema.justificativasFaltas.alunoId,
          dataFalta: schema.justificativasFaltas.dataFalta,
          status: schema.justificativasFaltas.status,
        })
        .from(schema.justificativasFaltas)
        .where(inArray(schema.justificativasFaltas.alunoId, alunoIds));

      const faltasMap: Record<string, { total: number; mesAtual: number }> = {};
      for (const id of alunoIds) {
        faltasMap[id] = { total: 0, mesAtual: 0 };
      }

      for (const f of faltasRecords) {
        if (!f.alunoId || !faltasMap[f.alunoId]) continue;
        faltasMap[f.alunoId].total++;
        const dateStr = (f.dataFalta || '').trim();
        if (dateStr.startsWith(currentMonthPrefix)) {
          faltasMap[f.alunoId].mesAtual++;
        }
      }

      // 5. Consolidação e Cálculo de Métricas por Aluno
      const analyzedStudents: Array<{
        alunoId: string;
        nome: string;
        faixa: string;
        turma: string;
        totalTreinos: number;
        treinosMesAtual: number;
        totalFaltas: number;
        valorMetrica: number;
      }> = [];

      for (const student of studentsList) {
        const id = String(student.id);
        const raw = (student.rawStudent as any) || {};

        // Merge com dados pré-existentes em rawStudent caso existam datas consolidadas
        const datesSet = checkinsMap[id]?.datasSet || new Set<string>();
        if (Array.isArray(raw.checkins)) {
          for (const d of raw.checkins) {
            if (typeof d === 'string' && d.trim()) {
              datesSet.add(d.split('T')[0].split(' ')[0].trim());
            }
          }
        }

        let totalTreinosCalculados = datesSet.size;
        let treinosMesCalculados = Array.from(datesSet).filter((d) => d.startsWith(currentMonthPrefix)).length;

        // Se houver totalAulas legado no cadastro e for maior
        if (typeof raw.totalAulas === 'number' && raw.totalAulas > totalTreinosCalculados) {
          totalTreinosCalculados = raw.totalAulas;
        }

        const faltas = faltasMap[id] || { total: 0, mesAtual: 0 };

        let valorMetrica = 0;
        if (metric === 'faltas') {
          valorMetrica = period === 'mes_atual' ? faltas.mesAtual : faltas.total;
        } else {
          // 'treinos' | 'presencas' | 'frequencia'
          valorMetrica = period === 'mes_atual' ? treinosMesCalculados : totalTreinosCalculados;
        }

        const turmaNome =
          student.academias ||
          raw.turma ||
          (raw.turmaNomes && raw.turmaNomes[0]) ||
          'Geral';

        analyzedStudents.push({
          alunoId: id,
          nome: student.nome || 'Aluno Sem Nome',
          faixa: student.faixa || raw.faixa || 'Faixa Branca',
          turma: turmaNome,
          totalTreinos: totalTreinosCalculados,
          treinosMesAtual: treinosMesCalculados,
          totalFaltas: faltas.total,
          valorMetrica,
        });
      }

      // 6. Ordenação Rigorosa
      analyzedStudents.sort((a, b) => {
        if (order === 'asc') {
          // Menor para maior (ex: quem tem menos treinos)
          if (a.valorMetrica !== b.valorMetrica) {
            return a.valorMetrica - b.valorMetrica;
          }
        } else {
          // Maior para menor (ex: quem tem mais treinos/faltas)
          if (a.valorMetrica !== b.valorMetrica) {
            return b.valorMetrica - a.valorMetrica;
          }
        }
        // Desempate determinístico por ordem alfabética do nome
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });

      // 7. Paginação e Atribuição de Posição (com suporte a Empate)
      const totalAlunos = analyzedStudents.length;
      const paginatedSlice = analyzedStudents.slice(offset, offset + limit);

      let currentPos = offset + 1;
      const ranking: StudentStatsItem[] = [];

      for (let i = 0; i < paginatedSlice.length; i++) {
        const item = paginatedSlice[i];
        let isEmpate = false;

        if (i > 0) {
          const prev = paginatedSlice[i - 1];
          if (prev.valorMetrica === item.valorMetrica) {
            isEmpate = true;
          } else {
            currentPos = offset + i + 1;
          }
        }

        ranking.push({
          posicao: currentPos,
          alunoId: item.alunoId,
          nome: item.nome,
          faixa: item.faixa,
          turma: item.turma,
          valorMetrica: item.valorMetrica,
          totalTreinos: item.totalTreinos,
          treinosMesAtual: item.treinosMesAtual,
          totalFaltas: item.totalFaltas,
          isEmpate,
        });
      }

      const scopeDescription = ctx.permissions.isAdmin
        ? `Todos os alunos do sistema (${totalAlunos} alunos analisados)`
        : `Alunos das turmas sob responsabilidade do ${ctx.role} (${totalAlunos} alunos analisados)`;

      return {
        data: {
          metric,
          order,
          period,
          scopeDescription,
          totalAlunosNoEscopo: totalAlunos,
          ranking,
        },
        pagination: {
          total: totalAlunos,
          limit,
          offset,
          hasMore: offset + ranking.length < totalAlunos,
        },
      };
    });
  },
};
