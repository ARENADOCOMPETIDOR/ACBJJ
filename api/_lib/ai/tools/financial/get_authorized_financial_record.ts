/**
 * AI TOOL: get_authorized_financial_record
 * Consulta faturas e mensalidades de um aluno específico no escopo autorizado.
 * Alunos só podem consultar suas próprias faturas.
 * Professores e instrutores não possuem acesso a dados financeiros de alunos.
 * Administradores e Financeiro possuem acesso completo.
 */

import { desc, eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeFinancialRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetAuthorizedFinancialRecordParams {
  alunoId: string;
  limit?: number;
  offset?: number;
}

export const getAuthorizedFinancialRecordTool: ToolContract<GetAuthorizedFinancialRecordParams> = {
  name: 'get_authorized_financial_record',
  description: 'Consulta o histórico e status de mensalidades de um aluno específico pelo seu ID canônico no escopo autorizado.',
  category: 'financial',
  resource: 'financial',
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
        description: 'Limite de faturas retornadas (padrão 10, máximo 50).',
        default: 10,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento da paginação (padrão 0).',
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
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const targetAlunoId = String(p.alunoId).trim();
      const { limit, offset } = clampPagination(p.limit, p.offset);

      const records = await db
        .select()
        .from(schema.mensalidadesAlunos)
        .where(eq(schema.mensalidadesAlunos.alunoId, targetAlunoId))
        .orderBy(desc(schema.mensalidadesAlunos.dataVencimento))
        .limit(limit)
        .offset(offset);

      const isPrivileged = ctx.permissions.isAdmin || ctx.role === 'financeiro';
      const sanitized = records.map((r) => sanitizeFinancialRecord(r, isPrivileged));

      return {
        data: {
          alunoId: targetAlunoId,
          total: sanitized.length,
          invoices: sanitized,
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
