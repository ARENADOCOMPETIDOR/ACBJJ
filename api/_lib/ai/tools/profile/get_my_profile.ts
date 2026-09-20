/**
 * AI TOOL: get_my_profile
 * Consulta o perfil do próprio usuário autenticado.
 * Acesso exclusivo aos próprios dados através do CanonicalContext.
 */

import { eq, or } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import type { CanonicalContext } from '../../../canonical-context-service.js';
import { runToolPipeline } from '../base.js';
import { sanitizeUserProfile, sanitizeStudent } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyProfileParams {}

export const getMyProfileTool: ToolContract<GetMyProfileParams> = {
  name: 'get_my_profile',
  description: 'Consulta o perfil cadastral, graduação, status e turmas do usuário autenticado no momento.',
  category: 'profile',
  resource: 'profile',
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
      alunoId: context.identity.alunoId,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (_p, ctx) => {
      // 1. Busca usuário na tabela users
      let userRecord: any = null;
      if (ctx.uid || ctx.userId) {
        const conditions = [];
        if (ctx.uid) conditions.push(eq(schema.users.uid, ctx.uid));
        if (ctx.userId) conditions.push(eq(schema.users.id, Number(ctx.userId)));

        const usersList = await db
          .select()
          .from(schema.users)
          .where(or(...conditions))
          .limit(1);

        if (usersList.length > 0) {
          userRecord = usersList[0];
        }
      }

      // 2. Se for aluno, busca dados complementares na tabela alunos
      let studentRecord: any = null;
      if (ctx.identity.alunoId) {
        const studentList = await db
          .select()
          .from(schema.alunos)
          .where(eq(schema.alunos.id, ctx.identity.alunoId))
          .limit(1);

        if (studentList.length > 0) {
          studentRecord = studentList[0];
        }
      }

      const sanitizedUser = sanitizeUserProfile(userRecord, true);
      const sanitizedStudent = sanitizeStudent(studentRecord, true);

      return {
        data: {
          profile: sanitizedUser,
          studentDetails: sanitizedStudent,
          canonicalScope: {
            role: ctx.role,
            displayName: ctx.displayName,
            turmas: ctx.scope.turmaNomes,
            alunoIdsCount: ctx.scope.alunoIds.length,
          },
        },
      };
    });
  },
};
