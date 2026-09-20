/**
 * AI TOOL: get_championship_schedule
 * Consulta o cronograma oficial de lutas e áreas de um campeonato.
 */

import { eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetChampionshipScheduleParams {
  championshipId: string;
  areaLuta?: string;
  limit?: number;
  offset?: number;
}

export const getChampionshipScheduleTool: ToolContract<GetChampionshipScheduleParams> = {
  name: 'get_championship_schedule',
  description: 'Consulta o cronograma oficial de lutas, ordens e áreas de combate de um campeonato.',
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
      areaLuta: {
        type: 'string',
        description: 'Área/tatame específico para filtrar o cronograma (ex: "Área 1", "Tatame 2"). Opcional.',
      },
      limit: {
        type: 'integer',
        description: 'Quantidade de lutas retornadas (padrão 20, máximo 50).',
        default: 20,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento da paginação (padrão 0).',
        default: 0,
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
      campeonatoId: String(params.championshipId).trim(),
      isPublic: true,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p) => {
      const targetId = String(p.championshipId).trim();
      const { limit, offset } = clampPagination(p.limit || 20, p.offset);

      const records = await db
        .select()
        .from(schema.campeonatos)
        .where(eq(schema.campeonatos.id, targetId))
        .limit(1);

      if (records.length === 0) {
        return {
          data: {
            championshipId: targetId,
            found: false,
            message: `Campeonato #${targetId} não foi encontrado.`,
            schedule: [],
          },
        };
      }

      const camp = records[0];
      const raw = (camp.rawCampeonato as any) || {};
      const allMatches: any[] = Array.isArray(raw.lutas)
        ? raw.lutas
        : Array.isArray(raw.cronograma)
        ? raw.cronograma
        : Array.isArray(raw.chaves)
        ? raw.chaves
        : [];

      let filtered = allMatches;
      if (p.areaLuta && typeof p.areaLuta === 'string' && p.areaLuta.trim()) {
        const areaFilter = p.areaLuta.trim().toLowerCase();
        filtered = filtered.filter((m) =>
          String(m.areaLuta || m.tatame || m.area || '').toLowerCase().includes(areaFilter)
        );
      }

      const paginated = filtered.slice(offset, offset + limit);

      const sanitized = paginated.map((luta, idx) => ({
        id: String(luta.id || `luta-${offset + idx + 1}`),
        numeroLuta: luta.numeroLuta || luta.numero || offset + idx + 1,
        areaLuta: luta.areaLuta || luta.tatame || luta.area || 'Área Principal',
        fase: luta.fase || luta.etapa || 'Eliminatória',
        categoria: luta.categoria || '',
        atleta1Nome: luta.atleta1Nome || luta.atleta1 || 'A definir',
        atleta2Nome: luta.atleta2Nome || luta.atleta2 || 'A definir',
        status: luta.status || 'Agendada',
        horarioEstimado: luta.horario || luta.horarioEstimado || null,
      }));

      return {
        data: {
          championshipId: targetId,
          championshipName: camp.nome,
          totalReturned: sanitized.length,
          totalScheduled: filtered.length,
          schedule: sanitized,
        },
        pagination: {
          total: filtered.length,
          limit,
          offset,
          hasMore: offset + limit < filtered.length,
        },
      };
    });
  },
};
