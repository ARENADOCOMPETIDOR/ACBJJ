/**
 * AI TOOL: get_student
 * Consulta a ficha de um aluno específico pelo seu ID canônico.
 * Respeita escopo relacional: Aluno só pode consultar a si próprio;
 * Professor só pode consultar alunos vinculados às suas turmas;
 * Administrador possui acesso global.
 */

import { eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import type { CanonicalContext } from '../../../canonical-context-service.js';
import { runToolPipeline } from '../base.js';
import { sanitizeStudent } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetStudentParams {
  alunoId: string;
}

export const getStudentTool: ToolContract<GetStudentParams> = {
  name: 'get_student',
  description: 'Consulta os dados e histórico técnico de um aluno pelo seu ID canônico no escopo autorizado.',
  category: 'student',
  resource: 'student',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      alunoId: {
        type: 'string',
        description: 'ID canônico do aluno (ex: "123" ou "aluno_456"). Obrigatório.',
      },
    },
    required: ['alunoId'],
  },

  validateParams(params) {
    if (!params || !params.alunoId || typeof params.alunoId !== 'string' || !params.alunoId.trim()) {
      return { valid: false, error: 'O parâmetro "alunoId" é obrigatório e deve ser uma string.' };
    }
    return { valid: true };
  },

  resolveTarget(params) {
    return {
      alunoId: String(params.alunoId).trim(),
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const targetId = String(p.alunoId).trim();

      const studentList = await db
        .select()
        .from(schema.alunos)
        .where(eq(schema.alunos.id, targetId))
        .limit(1);

      if (studentList.length === 0) {
        return {
          data: {
            found: false,
            message: `Aluno com ID #${targetId} não foi localizado no sistema.`,
          },
        };
      }

      const isPrivilegedStaff = ctx.permissions.isAdmin || ctx.permissions.isProfessor || ctx.permissions.isInstrutor;
      const isSelf = ctx.identity.alunoId === targetId;
      const sanitized = sanitizeStudent(studentList[0], isPrivilegedStaff || isSelf);

      return {
        data: {
          found: true,
          student: sanitized,
        },
      };
    });
  },
};
