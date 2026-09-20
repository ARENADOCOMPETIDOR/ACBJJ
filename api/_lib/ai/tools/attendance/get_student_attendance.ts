/**
 * AI TOOL: get_student_attendance
 * Consulta o histórico e resumo de presenças de um aluno específico no escopo autorizado.
 * Alunos não podem consultar outros alunos;
 * Professores e instrutores só podem consultar alunos sob suas turmas;
 * Administradores possuem acesso irrestrito.
 */

import { desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeAttendanceRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetStudentAttendanceParams {
  alunoId: string;
  limit?: number;
  offset?: number;
}

export const getStudentAttendanceTool: ToolContract<GetStudentAttendanceParams> = {
  name: 'get_student_attendance',
  description: 'Consulta o histórico e total de presenças de um aluno específico pelo seu ID canônico no escopo autorizado.',
  category: 'attendance',
  resource: 'attendance',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      alunoId: {
        type: 'string',
        description: 'ID canônico do aluno a ser consultado. Obrigatório.',
      },
      limit: {
        type: 'integer',
        description: 'Limite de registros retornados (padrão 15, máximo 50).',
        default: 15,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento de paginação (padrão 0).',
        default: 0,
      },
    },
    required: ['alunoId'],
  },

  validateParams(params) {
    if (!params || !params.alunoId || typeof params.alunoId !== 'string' || !params.alunoId.trim()) {
      return { valid: false, error: 'O parâmetro "alunoId" é obrigatório.' };
    }
    return { valid: true };
  },

  resolveTarget(params) {
    return {
      alunoId: String(params.alunoId).trim(),
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p) => {
      const targetAlunoId = String(p.alunoId).trim();
      const { limit, offset } = clampPagination(p.limit || 15, p.offset);

      const whereClause = eq(schema.checkins.alunoId, targetAlunoId);

      const [records, countResult] = await Promise.all([
        db
          .select()
          .from(schema.checkins)
          .where(whereClause)
          .orderBy(desc(schema.checkins.createdAt))
          .limit(limit)
          .offset(offset),
        db
          .select({
            total: sql<number>`count(*)`,
            confirmed: sql<number>`count(*) filter (where status in ('confirmado', 'confirmada'))`,
            pending: sql<number>`count(*) filter (where status in ('pendente'))`,
          })
          .from(schema.checkins)
          .where(whereClause),
      ]);

      const counts = countResult[0] || { total: 0, confirmed: 0, pending: 0 };
      const sanitized = records.map(sanitizeAttendanceRecord);

      return {
        data: {
          alunoId: targetAlunoId,
          totalRecords: Number(counts.total || 0),
          confirmedAttendances: Number(counts.confirmed || 0),
          pendingAttendances: Number(counts.pending || 0),
          checkins: sanitized,
        },
        pagination: {
          total: Number(counts.total || 0),
          limit,
          offset,
          hasMore: offset + sanitized.length < Number(counts.total || 0),
        },
      };
    });
  },
};
