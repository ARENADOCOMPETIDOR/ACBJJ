/**
 * AI TOOL: get_championship
 * Consulta os detalhes de um campeonato específico (datas, local, regras, categorias e inscrições).
 */

import { eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeChampionship } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetChampionshipParams {
  championshipId: string;
}

export const getChampionshipTool: ToolContract<GetChampionshipParams> = {
  name: 'get_championship',
  description: 'Consulta os detalhes de um campeonato específico pelo seu ID (datas, local, categorias e status).',
  category: 'championship',
  resource: 'championship',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      championshipId: {
        type: 'string',
        description: 'ID do campeonato a ser consultado. Obrigatório.',
      },
    },
    required: ['championshipId'],
  },

  validateParams(params) {
    if (!params || !params.championshipId || typeof params.championshipId !== 'string' || !params.championshipId.trim()) {
      return { valid: false, error: 'O parâmetro "championshipId" é obrigatório.' };
    }
    return { valid: true };
  },

  resolveTarget(params) {
    return {
      championshipId: String(params.championshipId).trim(),
      isPublic: true,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p) => {
      const targetId = String(p.championshipId).trim();

      const list = await db
        .select()
        .from(schema.campeonatos)
        .where(eq(schema.campeonatos.id, targetId))
        .limit(1);

      if (list.length === 0) {
        return {
          data: {
            found: false,
            message: `Campeonato #${targetId} não foi localizado.`,
          },
        };
      }

      return {
        data: {
          found: true,
          championship: sanitizeChampionship(list[0]),
        },
      };
    });
  },
};
