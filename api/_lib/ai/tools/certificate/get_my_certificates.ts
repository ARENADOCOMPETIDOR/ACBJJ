/**
 * AI TOOL: get_my_certificates
 * Consulta os certificados de graduação emitidos para o próprio usuário autenticado.
 * Acesso exclusivo aos próprios certificados via CanonicalContext.
 */

import { desc, eq, or } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeCertificate } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyCertificatesParams {
  limit?: number;
  offset?: number;
}

export const getMyCertificatesTool: ToolContract<GetMyCertificatesParams> = {
  name: 'get_my_certificates',
  description: 'Consulta os certificados de graduação emitidos para o próprio usuário autenticado.',
  category: 'certificate',
  resource: 'certificate',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      limit: {
        type: 'integer',
        description: 'Limite de certificados retornados (padrão 10, máximo 50).',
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
        conditions.push(eq(schema.certificados.alunoId, ctx.identity.alunoId));
      }
      if (ctx.userId) {
        conditions.push(eq(schema.certificados.alunoId, String(ctx.userId)));
      }

      if (conditions.length === 0) {
        return {
          data: {
            certificates: [],
            total: 0,
            message: 'Nenhum identificador de aluno associado para consulta de certificados.',
          },
        };
      }

      const records = await db
        .select()
        .from(schema.certificados)
        .where(or(...conditions))
        .orderBy(desc(schema.certificados.dataEmissao))
        .limit(limit)
        .offset(offset);

      const sanitized = records.map(sanitizeCertificate);

      return {
        data: {
          total: sanitized.length,
          certificates: sanitized,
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
