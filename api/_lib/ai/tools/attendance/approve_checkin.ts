/**
 * AI TOOL: approve_checkin
 * Aprova um check-in pendente de presença no sistema.
 * Ação mutável restrita a Professores, Instrutores e Administradores.
 *
 * REGRAS PERMANENTES:
 * - Respeita rigorosamente a separação entre check-ins de Alunos e de Professores/Instrutores.
 * - Professores/instrutores só podem aprovar check-ins de alunos vinculados às suas turmas.
 * - Registro de auditoria e identificador de quem aprovou são sempre preenchidos.
 */

import { eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeAttendanceRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface ApproveCheckinParams {
  checkinId: string;
}

export const approveCheckinTool: ToolContract<ApproveCheckinParams> = {
  name: 'approve_checkin',
  description: 'Aprova e confirma um check-in de presença pendente de um aluno dentro do escopo autorizado do professor ou administrador.',
  category: 'attendance',
  resource: 'attendance',
  action: 'execute',
  parameters: {
    type: 'object',
    properties: {
      checkinId: {
        type: 'string',
        description: 'ID do registro de check-in a ser aprovado. Obrigatório.',
      },
    },
    required: ['checkinId'],
  },

  validateParams(params) {
    if (!params || !params.checkinId || typeof params.checkinId !== 'string' || !params.checkinId.trim()) {
      return { valid: false, error: 'O parâmetro "checkinId" é obrigatório.' };
    }
    return { valid: true };
  },

  resolveTarget(params) {
    return {
      checkinId: String(params.checkinId).trim(),
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const targetId = String(p.checkinId).trim();

      // 1. Localiza o check-in no banco de dados
      const existing = await db
        .select()
        .from(schema.checkins)
        .where(eq(schema.checkins.id, targetId))
        .limit(1);

      if (existing.length === 0) {
        return {
          data: {
            approved: false,
            message: `Registro de check-in #${targetId} não foi encontrado.`,
          },
        };
      }

      const checkin = existing[0];
      const tipoCheckin = String(checkin.tipoCheckin || 'aluno').toLowerCase();

      // 2. Proteção de Regra Permanente: Isolamento Alunos x Professores
      if (tipoCheckin === 'professor' || tipoCheckin === 'instrutor') {
        if (!ctx.permissions.isAdmin) {
          return {
            data: {
              approved: false,
              message: 'Apenas administradores podem aprovar presenças de professores/instrutores.',
            },
          };
        }
      }

      // 3. Validação de Escopo para Professores (deve ser aluno da sua turma)
      if (!ctx.permissions.isAdmin && tipoCheckin === 'aluno') {
        const alunoId = checkin.alunoId ? String(checkin.alunoId) : '';
        const turmaId = checkin.turmaId ? String(checkin.turmaId) : '';

        const isAuthorizedStudent = alunoId && ctx.scope.alunoIds.includes(alunoId);
        const isAuthorizedTurma = turmaId && ctx.scope.turmaIds.includes(turmaId);

        if (!isAuthorizedStudent && !isAuthorizedTurma) {
          return {
            data: {
              approved: false,
              message: 'Acesso negado: Este check-in pertence a um aluno fora do escopo das suas turmas.',
            },
          };
        }
      }

      // 4. Executa a Atualização Atômica
      const rawObj = (checkin.rawCheckin as any) || {};
      const updated = await db
        .update(schema.checkins)
        .set({
          status: 'confirmado',
          rawCheckin: {
            ...rawObj,
            status: 'confirmado',
            approvedBy: ctx.displayName || ctx.userId,
            approvedById: ctx.userId,
            approvedAt: new Date().toISOString(),
          },
        })
        .where(eq(schema.checkins.id, targetId))
        .returning();

      const sanitized = sanitizeAttendanceRecord(updated[0] || checkin);

      return {
        data: {
          approved: true,
          checkinId: targetId,
          approvedBy: ctx.displayName || ctx.userId,
          record: sanitized,
        },
      };
    });
  },
};
