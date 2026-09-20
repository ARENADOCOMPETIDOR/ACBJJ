/**
 * AI TOOL: get_my_championships
 * Consulta os campeonatos e inscrições do próprio usuário autenticado.
 */

import { eq, or } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeChampionshipRegistration } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyChampionshipsParams {
  limit?: number;
  offset?: number;
}

export const getMyChampionshipsTool: ToolContract<GetMyChampionshipsParams> = {
  name: 'get_my_championships',
  description: 'Consulta os campeonatos e inscrições do atleta/usuário autenticado.',
  category: 'championship',
  resource: 'championship',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      limit: {
        type: 'integer',
        description: 'Limite de inscrições retornadas (padrão 10, máximo 50).',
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
      userUid: context.uid,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const { limit, offset } = clampPagination(p.limit, p.offset);

      const conditions = [];
      if (ctx.identity.alunoId) {
        conditions.push(eq(schema.campeonatoInscricoes.atletaId, ctx.identity.alunoId));
      }
      if (ctx.userId) {
        conditions.push(eq(schema.campeonatoInscricoes.atletaId, String(ctx.userId)));
      }

      if (conditions.length === 0) {
        return {
          data: {
            total: 0,
            registrations: [],
            message: 'Usuário não possui identificador de atleta associado.',
          },
        };
      }

      const records = await db
        .select()
        .from(schema.campeonatoInscricoes)
        .where(or(...conditions))
        .limit(limit)
        .offset(offset);

      const sanitized = records.map(sanitizeChampionshipRegistration);

      return {
        data: {
          total: sanitized.length,
          registrations: sanitized,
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
