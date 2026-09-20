/**
 * AI TOOL: search_students_in_authorized_scope
 * Pesquisa alunos estritamente dentro do escopo relacional autorizado.
 * Alunos/Competidores não possuem permissão de busca global.
 * Professores e Instrutores têm a busca restrita aos alunos de suas turmas.
 */

import { and, ilike, inArray, or, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import type { CanonicalContext } from '../../../canonical-context-service.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeSearchQuery, sanitizeStudent } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface SearchStudentsParams {
  query?: string;
  turmaId?: string;
  limit?: number;
  offset?: number;
}

export const searchStudentsInAuthorizedScopeTool: ToolContract<SearchStudentsParams> = {
  name: 'search_students_in_authorized_scope',
  description:
    'Pesquisa alunos por nome, turma ou faixa dentro do escopo autorizado do usuário (professores vêem apenas seus alunos; administradores vêem todos).',
  category: 'student',
  resource: 'student',
  action: 'search',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Texto de busca para filtrar por nome do aluno.',
      },
      turmaId: {
        type: 'string',
        description: 'ID da turma para filtrar apenas alunos matriculados nela.',
      },
      limit: {
        type: 'integer',
        description: 'Limite de registros retornados (máximo 50, padrão 10).',
        default: 10,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento da paginação (padrão 0).',
        default: 0,
      },
    },
  },

  resolveTarget(params) {
    return {
      isPublic: false,
      turmaId: params.turmaId ? String(params.turmaId).trim() : undefined,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const { limit, offset } = clampPagination(p.limit, p.offset);
      const cleanQuery = sanitizeSearchQuery(p.query);
      const cleanTurmaId = p.turmaId ? String(p.turmaId).trim() : '';

      // 1. Definição do Escopo Obrigatório
      const conditions = [];

      // Se não for admin, restringe aos alunos autorizados
      if (!ctx.permissions.isAdmin) {
        if (!ctx.scope.alunoIds || ctx.scope.alunoIds.length === 0) {
          return {
            data: {
              students: [],
              total: 0,
              message: 'Nenhum aluno vinculado ao escopo do usuário.',
            },
            pagination: {
              total: 0,
              limit,
              offset,
              hasMore: false,
            },
          };
        }

        // Filtro estrito no banco Neon
        conditions.push(inArray(schema.alunos.id, ctx.scope.alunoIds));
      }

      // 2. Filtro de Texto (Nome)
      if (cleanQuery) {
        conditions.push(ilike(schema.alunos.nome, `%${cleanQuery}%`));
      }

      // 3. Filtro de Turma
      if (cleanTurmaId) {
        conditions.push(
          or(
            sql`${schema.alunos.rawStudent}->>'turma' ILIKE ${'%' + cleanTurmaId + '%'}`,
            sql`${schema.alunos.rawStudent}->>'turmaId' = ${cleanTurmaId}`,
            sql`${schema.alunos.rawStudent}->'turmaIds' ? ${cleanTurmaId}`
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Executa consulta com paginação e total
      const [records, countResult] = await Promise.all([
        db
          .select()
          .from(schema.alunos)
          .where(whereClause)
          .limit(limit)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)` })
          .from(schema.alunos)
          .where(whereClause),
      ]);

      const total = Number(countResult[0]?.count || 0);
      const sanitizedList = records.map((r) => {
        const isSelf = Boolean(ctx.identity.alunoId && ctx.identity.alunoId === String(r.id));
        return sanitizeStudent(r, isSelf);
      });

      return {
        data: {
          students: sanitizedList,
          total,
          returnedCount: sanitizedList.length,
        },
        pagination: {
          total,
          limit,
          offset,
          hasMore: offset + sanitizedList.length < total,
        },
      };
    });
  },
};
