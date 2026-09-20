/**
 * AI TOOL: get_class_students
 * Consulta a lista de alunos matriculados em uma turma específica.
 * Acesso restrito a professores/instrutores responsáveis pela turma e administradores.
 */

import { or, sql } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { clampPagination, sanitizeStudent } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetClassStudentsParams {
  turmaId: string;
  limit?: number;
  offset?: number;
}

export const getClassStudentsTool: ToolContract<GetClassStudentsParams> = {
  name: 'get_class_students',
  description: 'Lista os alunos matriculados em uma turma específica autorizada.',
  category: 'class',
  resource: 'class',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      turmaId: {
        type: 'string',
        description: 'ID da turma cujos alunos matriculados serão consultados.',
      },
      limit: {
        type: 'integer',
        description: 'Quantidade máxima de alunos retornados (padrão 20, máximo 50).',
        default: 20,
      },
      offset: {
        type: 'integer',
        description: 'Deslocamento da paginação (padrão 0).',
        default: 0,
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
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const targetTurmaId = String(p.turmaId).trim();
      const { limit, offset } = clampPagination(p.limit || 20, p.offset);

      // Alunos vinculados à turma (armazenados em turma, turmaIds ou rawStudent)
      const condition = or(
        sql`${schema.alunos.rawStudent}->>'turma' ILIKE ${'%' + targetTurmaId + '%'}`,
        sql`${schema.alunos.rawStudent}->>'turmaId' = ${targetTurmaId}`,
        sql`${schema.alunos.rawStudent}->'turmaIds' ? ${targetTurmaId}`
      );

      const [records, countResult] = await Promise.all([
        db
          .select()
          .from(schema.alunos)
          .where(condition)
          .limit(limit)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)` })
          .from(schema.alunos)
          .where(condition),
      ]);

      const total = Number(countResult[0]?.count || 0);
      const sanitized = records.map((r) => {
        const isSelf = Boolean(ctx.identity.alunoId && ctx.identity.alunoId === String(r.id));
        return sanitizeStudent(r, isSelf);
      });

      return {
        data: {
          turmaId: targetTurmaId,
          totalStudents: total,
          returnedCount: sanitized.length,
          students: sanitized,
        },
        pagination: {
          total,
          limit,
          offset,
          hasMore: offset + sanitized.length < total,
        },
      };
    });
  },
};
