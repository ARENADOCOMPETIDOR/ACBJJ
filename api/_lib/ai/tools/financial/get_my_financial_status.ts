/**
 * AI TOOL: get_my_financial_status
 * Consulta o status das mensalidades, vencimentos e pendências do próprio aluno autenticado.
 * Acesso estritamente aos próprios registros financeiros.
 */

import { desc, eq, or, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeFinancialRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyFinancialStatusParams {
  limit?: number;
  offset?: number;
}

export const getMyFinancialStatusTool: ToolContract<GetMyFinancialStatusParams> = {
  name: 'get_my_financial_status',
  description: 'Consulta o status financeiro do próprio aluno autenticado (mensalidades em aberto, datas de vencimento e pagamentos recentes).',
  category: 'financial',
  resource: 'financial',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      limit: {
        type: 'integer',
        description: 'Limite de faturas retornadas (padrão 10, máximo 50).',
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
        conditions.push(eq(schema.mensalidadesAlunos.alunoId, ctx.identity.alunoId));
      }
      if (ctx.userId) {
        conditions.push(eq(schema.mensalidadesAlunos.alunoId, String(ctx.userId)));
      }
      if (ctx.uid) {
        conditions.push(eq(schema.mensalidadesAlunos.alunoId, ctx.uid));
      }

      if (conditions.length === 0) {
        return {
          data: {
            total: 0,
            pendingCount: 0,
            paidCount: 0,
            records: [],
            message: 'Nenhum identificador de aluno associado para consulta financeira.',
          },
        };
      }

      const whereClause = or(...conditions);

      const [records, summary] = await Promise.all([
        db
          .select()
          .from(schema.mensalidadesAlunos)
          .where(whereClause)
          .orderBy(desc(schema.mensalidadesAlunos.dataVencimento))
          .limit(limit)
          .offset(offset),
        db
          .select({
            total: sql<number>`count(*)`,
            pendingCount: sql<number>`count(*) filter (where lower(${schema.mensalidadesAlunos.status}) in ('pendente', 'em aberto', 'atrasada', 'atrasado'))`,
            paidCount: sql<number>`count(*) filter (where lower(${schema.mensalidadesAlunos.status}) in ('pago', 'paga', 'liquidado', 'liquidada'))`,
          })
          .from(schema.mensalidadesAlunos)
          .where(whereClause),
      ]);

      const counts = summary[0] || { total: 0, pendingCount: 0, paidCount: 0 };
      const sanitized = records.map((r) => sanitizeFinancialRecord(r, true));

      return {
        data: {
          totalInvoices: Number(counts.total || 0),
          pendingCount: Number(counts.pendingCount || 0),
          paidCount: Number(counts.paidCount || 0),
          invoices: sanitized,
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
