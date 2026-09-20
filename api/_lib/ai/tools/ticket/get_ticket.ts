/**
 * AI TOOL: get_ticket
 * Consulta os detalhes e histórico de respostas de um chamado/ticket específico por ID ou Protocolo.
 */

import { and, eq, or, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeTicket } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetTicketParams {
  ticketId?: string;
  protocolo?: string;
}

export const getTicketTool: ToolContract<GetTicketParams> = {
  name: 'get_ticket',
  description: 'Consulta o status, histórico e respostas de um chamado ou protocolo de suporte específico.',
  category: 'ticket',
  resource: 'ticket',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      ticketId: {
        type: 'string',
        description: 'ID interno do ticket a ser consultado (opcional se protocolo for informado).',
      },
      protocolo: {
        type: 'string',
        description: 'Número de protocolo oficial do chamado (ex: "PROTO-1718900000000-1234"). Opcional se ticketId for informado.',
      },
    },
  },

  validateParams(params) {
    if (!params || (!params.ticketId && !params.protocolo)) {
      return { valid: false, error: 'É obrigatório informar o "ticketId" ou o "protocolo" do chamado.' };
    }
    return { valid: true };
  },

  resolveTarget(params) {
    return {
      ticketId: params.ticketId ? String(params.ticketId).trim() : undefined,
      protocol: params.protocolo ? String(params.protocolo).trim() : undefined,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const identifierConditions = [];

      if (p.ticketId && typeof p.ticketId === 'string' && p.ticketId.trim()) {
        identifierConditions.push(eq(schema.notificacoes.id, p.ticketId.trim()));
      }
      if (p.protocolo && typeof p.protocolo === 'string' && p.protocolo.trim()) {
        const cleanProt = p.protocolo.trim();
        identifierConditions.push(
          or(
            sql`${schema.notificacoes.rawNotificacao}->>'protocol' = ${cleanProt}`,
            sql`${schema.notificacoes.rawNotificacao}->>'protocolo' = ${cleanProt}`
          )
        );
      }

      if (identifierConditions.length === 0) {
        return {
          data: {
            found: false,
            message: 'Chamado / protocolo não foi localizado.',
          },
        };
      }

      const idClause = or(...identifierConditions);

      let finalWhere = idClause;
      if (!ctx.permissions.isAdmin) {
        const ownerConditions = [];
        if (ctx.userId) {
          const strUserId = String(ctx.userId);
          ownerConditions.push(eq(schema.notificacoes.autorId, strUserId));
          ownerConditions.push(eq(schema.notificacoes.createdById, strUserId));
          ownerConditions.push(sql`${schema.notificacoes.rawNotificacao}->>'solicitanteId' = ${strUserId}`);
        }
        if (ctx.uid) {
          ownerConditions.push(sql`${schema.notificacoes.rawNotificacao}->>'solicitanteUid' = ${ctx.uid}`);
        }

        if (ownerConditions.length === 0) {
          return {
            data: {
              found: false,
              message: 'Chamado / protocolo não foi localizado.',
            },
          };
        }

        finalWhere = and(idClause, or(...ownerConditions));
      }

      const list = await db
        .select()
        .from(schema.notificacoes)
        .where(finalWhere)
        .limit(1);

      if (list.length === 0) {
        return {
          data: {
            found: false,
            message: 'Chamado / protocolo não foi localizado.',
          },
        };
      }

      const ticket = list[0];

      return {
        data: {
          found: true,
          ticket: sanitizeTicket(ticket),
        },
      };
    });
  },
};
