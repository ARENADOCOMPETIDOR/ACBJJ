/**
 * AI TOOL: get_my_tickets
 * Consulta os tickets e chamados de suporte abertos pelo próprio usuário autenticado.
 */

import { and, desc, eq, or, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeTicket } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyTicketsParams {
  limit?: number;
  offset?: number;
  status?: string;
}

export const getMyTicketsTool: ToolContract<GetMyTicketsParams> = {
  name: 'get_my_tickets',
  description: 'Consulta a lista de chamados, protocolos e tickets de suporte abertos pelo usuário autenticado.',
  category: 'ticket',
  resource: 'ticket',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      limit: {
        type: 'integer',
        description: 'Limite de tickets retornados (padrão 10, máximo 50).',
        default: 10,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento da paginação (padrão 0).',
        default: 0,
      },
      status: {
        type: 'string',
        description: 'Filtro por status (ex: "Aberto", "Em Análise", "Respondido", "Fechado"). Opcional.',
      },
    },
  },

  resolveTarget(_params, context) {
    return {
      isSelf: true,
      userId: context.userId,
      userUid: context.uid,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const { limit, offset } = clampPagination(p.limit, p.offset);
      const userIdStr = String(ctx.userId || '');

      const userConditions = [];
      if (userIdStr) {
        userConditions.push(eq(schema.notificacoes.autorId, userIdStr));
        userConditions.push(eq(schema.notificacoes.createdById, userIdStr));
        userConditions.push(sql`${schema.notificacoes.rawNotificacao}->>'solicitanteId' = ${userIdStr}`);
      }
      if (ctx.uid) {
        userConditions.push(sql`${schema.notificacoes.rawNotificacao}->>'solicitanteUid' = ${ctx.uid}`);
      }

      const isTicketCondition = or(
        eq(schema.notificacoes.categoria, 'ticket'),
        sql`${schema.notificacoes.rawNotificacao}->>'protocol' IS NOT NULL`,
        sql`${schema.notificacoes.rawNotificacao}->>'protocolo' IS NOT NULL`
      );

      const conditions = [isTicketCondition];
      if (userConditions.length > 0) {
        conditions.push(or(...userConditions));
      }

      if (p.status && typeof p.status === 'string' && p.status.trim()) {
        const cleanStatus = p.status.trim().toLowerCase();
        conditions.push(
          or(
            sql`LOWER(${schema.notificacoes.status}) = ${cleanStatus}`,
            sql`LOWER(${schema.notificacoes.rawNotificacao}->>'status') = ${cleanStatus}`
          )
        );
      }

      const records = await db
        .select()
        .from(schema.notificacoes)
        .where(and(...conditions))
        .orderBy(desc(schema.notificacoes.data))
        .limit(limit)
        .offset(offset);

      const sanitized = records.map(sanitizeTicket);

      return {
        data: {
          total: sanitized.length,
          tickets: sanitized,
        },
        pagination: {
          total: sanitized.length,
          limit,
          offset,
          hasMore: false,
        },
      };
    });
  },
};
