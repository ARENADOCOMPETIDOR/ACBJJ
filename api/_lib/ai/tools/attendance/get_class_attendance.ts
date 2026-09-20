/**
 * AI TOOL: get_class_attendance
 * Consulta a lista de presenças e check-ins de uma turma específica.
 * Acesso restrito a professores/instrutores da turma e administradores.
 */

import { and, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeAttendanceRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetClassAttendanceParams {
  turmaId: string;
  data?: string;
  limit?: number;
  offset?: number;
}

export const getClassAttendanceTool: ToolContract<GetClassAttendanceParams> = {
  name: 'get_class_attendance',
  description: 'Consulta os registros de presença e check-in de uma turma específica autorizada (opcionalmente filtrado por data YYYY-MM-DD).',
  category: 'attendance',
  resource: 'attendance',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      turmaId: {
        type: 'string',
        description: 'ID da turma cujos check-ins serão consultados.',
      },
      data: {
        type: 'string',
        description: 'Data no formato YYYY-MM-DD para filtrar presenças de um dia específico (opcional).',
      },
      limit: {
        type: 'integer',
        description: 'Limite de registros retornados (padrão 20, máximo 50).',
        default: 20,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento da paginação (padrão 0).',
        default: 0,
      },
    },
    required: ['turmaId'],
  },

  validateParams(params) {
    if (!params || !params.turmaId || typeof params.turmaId !== 'string' || !params.turmaId.trim()) {
      return { valid: false, error: 'O parâmetro "turmaId" é obrigatório.' };
    }
    return { valid: true };
  },

  resolveTarget(params) {
    return {
      turmaId: String(params.turmaId).trim(),
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p) => {
      const targetTurmaId = String(p.turmaId).trim();
      const { limit, offset } = clampPagination(p.limit || 20, p.offset);

      const conditions = [
        eq(schema.checkins.turmaId, targetTurmaId),
      ];

      if (p.data && typeof p.data === 'string' && p.data.trim()) {
        const cleanDate = p.data.trim();
        conditions.push(sql`${schema.checkins.dataHora} ILIKE ${cleanDate + '%'}`);
      }

      const whereClause = and(...conditions);

      const [records, countResult] = await Promise.all([
        db
          .select()
          .from(schema.checkins)
          .where(whereClause)
          .orderBy(desc(schema.checkins.createdAt))
          .limit(limit)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)` })
          .from(schema.checkins)
          .where(whereClause),
      ]);

      const total = Number(countResult[0]?.count || 0);
      const sanitized = records.map(sanitizeAttendanceRecord);

      return {
        data: {
          turmaId: targetTurmaId,
          totalRecords: total,
          returnedCount: sanitized.length,
          attendances: sanitized,
        },
        pagination: {
          total,
          limit,
          offset,
          hasMore: offset + sanitized.length < total,
        },
      };
    });
  },
};
