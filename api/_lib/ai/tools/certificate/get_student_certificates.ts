/**
 * AI TOOL: get_student_certificates
 * Consulta os certificados de um aluno específico pelo seu ID canônico no escopo autorizado.
 */

import { desc, eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeCertificate } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetStudentCertificatesParams {
  alunoId: string;
  limit?: number;
  offset?: number;
}

export const getStudentCertificatesTool: ToolContract<GetStudentCertificatesParams> = {
  name: 'get_student_certificates',
  description: 'Consulta os certificados emitidos para um aluno específico no escopo autorizado.',
  category: 'certificate',
  resource: 'certificate',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      alunoId: {
        type: 'string',
        description: 'ID canônico do aluno. Obrigatório.',
      },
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
      const { limit, offset } = clampPagination(p.limit, p.offset);

      const records = await db
        .select()
        .from(schema.certificados)
        .where(eq(schema.certificados.alunoId, targetAlunoId))
        .orderBy(desc(schema.certificados.dataEmissao))
        .limit(limit)
        .offset(offset);

      const sanitized = records.map(sanitizeCertificate);

      return {
        data: {
          alunoId: targetAlunoId,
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
