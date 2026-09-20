/**
 * AI TOOL: get_my_classes
 * Consulta as turmas associadas ao usuário autenticado.
 * Para Alunos: turmas em que está matriculado.
 * Para Professores/Instrutores: turmas sob sua responsabilidade técnica.
 * Para Administradores: turmas ativas da plataforma.
 */

import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeClass } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyClassesParams {}

export const getMyClassesTool: ToolContract<GetMyClassesParams> = {
  name: 'get_my_classes',
  description: 'Consulta as turmas às quais o usuário autenticado está vinculado (como aluno matriculado ou como professor/instrutor).',
  category: 'class',
  resource: 'class',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {},
  },

  resolveTarget(_params, context) {
    return {
      isSelf: true,
      userId: context.userId,
      userUid: context.uid,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (_p, ctx) => {
      let turmasList: any[] = [];

      if (ctx.permissions.isAdmin) {
        turmasList = await db
          .select()
          .from(schema.turmas)
          .where(eq(schema.turmas.status, 'ativa'))
          .limit(50);
      } else if (ctx.scope.turmaIds && ctx.scope.turmaIds.length > 0) {
        turmasList = await db
          .select()
          .from(schema.turmas)
          .where(
            and(
              inArray(schema.turmas.id, ctx.scope.turmaIds),
              eq(schema.turmas.status, 'ativa')
            )
          );
      }

      const sanitized = turmasList.map(sanitizeClass);

      return {
        data: {
          total: sanitized.length,
          classes: sanitized,
          enrolledOrAssignedCount: ctx.scope.turmaIds.length,
        },
      };
    });
  },
};
