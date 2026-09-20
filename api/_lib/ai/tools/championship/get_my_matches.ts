/**
 * AI TOOL: get_my_matches
 * Consulta as lutas agendadas, chaves e resultados do atleta autenticado.
 */

import { eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyMatchesParams {
  campeonatoId?: string;
  limit?: number;
  offset?: number;
}

export const getMyMatchesTool: ToolContract<GetMyMatchesParams> = {
  name: 'get_my_matches',
  description: 'Consulta o chaveamento, próximas lutas e histórico de combates do atleta autenticado.',
  category: 'championship',
  resource: 'championship',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      campeonatoId: {
        type: 'string',
        description: 'ID do campeonato para filtrar lutas específicas (opcional).',
      },
      limit: {
        type: 'integer',
        description: 'Limite de lutas retornadas (padrão 10, máximo 50).',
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
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const { limit, offset } = clampPagination(p.limit, p.offset);
      const athleteId = ctx.identity.alunoId || String(ctx.userId || '');
      const athleteName = (ctx.displayName || '').toLowerCase().trim();

      if (!athleteId && !athleteName) {
        return {
          data: {
            matches: [],
            total: 0,
            message: 'Nenhum identificador de atleta associado ao usuário.',
          },
        };
      }

      // Busca campeonatos para inspecionar lutas
      let campeonatosList: any[] = [];
      if (p.campeonatoId && typeof p.campeonatoId === 'string' && p.campeonatoId.trim()) {
        campeonatosList = await db
          .select()
          .from(schema.campeonatos)
          .where(eq(schema.campeonatos.id, p.campeonatoId.trim()))
          .limit(1);
      } else {
        campeonatosList = await db
          .select()
          .from(schema.campeonatos)
          .limit(20);
      }

      const allFoundMatches: any[] = [];

      for (const camp of campeonatosList) {
        const raw = (camp.rawCampeonato as any) || {};
        const matches: any[] = Array.isArray(raw.lutas)
          ? raw.lutas
          : Array.isArray(raw.chaves)
          ? raw.chaves
          : Array.isArray(raw.cronograma)
          ? raw.cronograma
          : [];

        for (const m of matches) {
          const mAtleta1Id = String(m.atleta1Id || m.atletaId1 || '');
          const mAtleta2Id = String(m.atleta2Id || m.atletaId2 || '');
          const mAtleta1Nome = String(m.atleta1Nome || m.atleta1 || '').toLowerCase();
          const mAtleta2Nome = String(m.atleta2Nome || m.atleta2 || '').toLowerCase();

          const isMatchForUser =
            (athleteId && (mAtleta1Id === athleteId || mAtleta2Id === athleteId)) ||
            (athleteName && athleteName.length > 2 && (mAtleta1Nome.includes(athleteName) || mAtleta2Nome.includes(athleteName)));

          if (isMatchForUser) {
            allFoundMatches.push({
              id: String(m.id || `m-${allFoundMatches.length + 1}`),
              campeonatoId: camp.id,
              campeonatoNome: camp.nome,
              areaLuta: m.areaLuta || m.tatame || m.area || 'Área 1',
              numeroLuta: m.numeroLuta || m.numero || 1,
              fase: m.fase || m.etapa || 'Eliminatória',
              status: m.status || 'Agendada',
              atleta1Nome: m.atleta1Nome || m.atleta1 || 'Atleta 1',
              atleta2Nome: m.atleta2Nome || m.atleta2 || 'Atleta 2',
              vencedorNome: m.vencedorNome || m.vencedor || null,
              metodoVitoria: m.metodoVitoria || m.metodo || null,
              placar: m.placar || null,
              horario: m.horario || null,
            });
          }
        }
      }

      const paginated = allFoundMatches.slice(offset, offset + limit);

      return {
        data: {
          total: allFoundMatches.length,
          matches: paginated,
        },
        pagination: {
          total: allFoundMatches.length,
          limit,
          offset,
          hasMore: offset + limit < allFoundMatches.length,
        },
      };
    });
  },
};
