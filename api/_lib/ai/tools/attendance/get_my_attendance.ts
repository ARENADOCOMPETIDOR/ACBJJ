/**
 * AI TOOL: get_my_attendance
 * Consulta o histórico e estatísticas de presença do usuário autenticado.
 * Apenas acessa os próprios registros de check-in / presença.
 */

import { and, desc, eq, or, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeAttendanceRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyAttendanceParams {
  limit?: number;
  offset?: number;
}

export const getMyAttendanceTool: ToolContract<GetMyAttendanceParams> = {
  name: 'get_my_attendance',
  description: 'Consulta o histórico, resumo e status de presenças e check-ins do próprio usuário autenticado.',
  category: 'attendance',
  resource: 'attendance',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      limit: {
        type: 'integer',
        description: 'Quantidade de registros recentes de presença a retornar (padrão 10, máximo 50).',
        default: 10,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento da paginação (padrão 0).',
        default: 0,
      },
    },
  },

  resolveTarget(_params, context) {
    return {
      isSelf: true,
      alunoId: context.identity.alunoId,
      userId: context.userId,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const { limit, offset } = clampPagination(p.limit, p.offset);

      let whereClause;
      const isStaff = ctx.permissions.isAdmin || ctx.permissions.isProfessor || ctx.permissions.isInstrutor;

      if (!isStaff || ctx.role === 'aluno' || ctx.role === 'competidor') {
        if (!ctx.identity.alunoId) {
          return {
            data: {
              totalConfirmed: 0,
              totalPending: 0,
              recentCheckins: [],
              message: 'Usuário não possui registro de aluno associado para consulta de presença.',
            },
          };
        }
        whereClause = eq(schema.checkins.alunoId, ctx.identity.alunoId);
      } else {
        const uidOrId = String(ctx.userId || '');
        if (!uidOrId) {
          return {
            data: {
              totalConfirmed: 0,
              totalPending: 0,
              recentCheckins: [],
              message: 'Usuário não identificado para consulta de presença.',
            },
          };
        }
        whereClause = and(
          eq(schema.checkins.userId, uidOrId),
          or(eq(schema.checkins.tipoCheckin, 'professor'), eq(schema.checkins.tipoCheckin, 'instrutor'))
        );
      }

      // Consulta os registros de checkin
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
          totalRecords: Number(counts.total || 0),
          confirmedAttendances: Number(counts.confirmed || 0),
          pendingAttendances: Number(counts.pending || 0),
          recentCheckins: sanitized,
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
