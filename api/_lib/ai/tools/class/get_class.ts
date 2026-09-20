/**
 * AI TOOL: get_class
 * Consulta detalhes operacionais de uma turma específica pelo seu ID.
 * Respeita escopo: Aluno só pode consultar se estiver matriculado;
 * Professor/Instrutor só pode consultar se estiver atribuída;
 * Administrador tem acesso global.
 */

import { eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeClass } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetClassParams {
  turmaId: string;
}

export const getClassTool: ToolContract<GetClassParams> = {
  name: 'get_class',
  description: 'Consulta os detalhes, horários, dias e professor responsável de uma turma específica pelo seu ID.',
  category: 'class',
  resource: 'class',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      turmaId: {
        type: 'string',
        description: 'ID da turma a ser consultada (ex: "turma_1" ou "1"). Obrigatório.',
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

      const list = await db
        .select()
        .from(schema.turmas)
        .where(eq(schema.turmas.id, targetTurmaId))
        .limit(1);

      if (list.length === 0) {
        return {
          data: {
            found: false,
            message: `Turma #${targetTurmaId} não foi localizada.`,
          },
        };
      }

      return {
        data: {
          found: true,
          classDetails: sanitizeClass(list[0]),
        },
      };
    });
  },
};
