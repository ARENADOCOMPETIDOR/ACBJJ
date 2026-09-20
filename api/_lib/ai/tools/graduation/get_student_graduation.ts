/**
 * AI TOOL: get_student_graduation
 * Consulta a graduação (faixa, graus e histórico) de um aluno específico pelo seu ID canônico no escopo autorizado.
 */

import { desc, eq } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeGraduationRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetStudentGraduationParams {
  alunoId: string;
}

export const getStudentGraduationTool: ToolContract<GetStudentGraduationParams> = {
  name: 'get_student_graduation',
  description: 'Consulta a graduação (faixa e graus) e histórico de graduações de um aluno específico no escopo autorizado.',
  category: 'graduation',
  resource: 'graduation',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {
      alunoId: {
        type: 'string',
        description: 'ID canônico do aluno. Obrigatório.',
      },
    },
    required: ['alunoId'],
  },

  validateParams(params) {
    if (!params || !params.alunoId || typeof params.alunoId !== 'string' || !params.alunoId.trim()) {
      return { valid: false, error: 'O parâmetro "alunoId" é obrigatório.' };
    }
    return { valid: true };
  },

  resolveTarget(params) {
    return {
      alunoId: String(params.alunoId).trim(),
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p) => {
      const targetAlunoId = String(p.alunoId).trim();

      const [alunoResult, ledgerList] = await Promise.all([
        db
          .select()
          .from(schema.alunos)
          .where(eq(schema.alunos.id, targetAlunoId))
          .limit(1),
        db
          .select()
          .from(schema.xpLedger)
          .where(eq(schema.xpLedger.alunoId, targetAlunoId))
          .orderBy(desc(schema.xpLedger.createdAt))
          .limit(20),
      ]);

      if (alunoResult.length === 0 && ledgerList.length === 0) {
        return {
          data: {
            found: false,
            message: `Registro de graduação para o aluno #${targetAlunoId} não foi localizado.`,
          },
        };
      }

      const alunoRecord = alunoResult[0] as any;
      const raw = (alunoRecord?.rawStudent as any) || {};
      const faixaAtual = alunoRecord?.faixa || raw.faixa || 'Branca';
      const grausAtual = Number(alunoRecord?.graus ?? raw.graus ?? 0);

      const rawHistorico = Array.isArray(raw.historicoGraduacoes)
        ? raw.historicoGraduacoes
        : Array.isArray(raw.graduacoes)
        ? raw.graduacoes
        : [];

      const ledgerGrads = ledgerList
        .filter((l) => l.categoria === 'graduacao' || l.referenciaTipo === 'graduacao')
        .map((l) => ({
          faixa: (l.metadata as any)?.faixa || l.descricao,
          graus: (l.metadata as any)?.graus || 0,
          data: l.createdAt,
          promovidoPor: l.autorNome || null,
        }));

      const mergedHistorico = rawHistorico.length > 0 ? rawHistorico : ledgerGrads;

      const sanitized = sanitizeGraduationRecord({
        alunoId: targetAlunoId,
        alunoNome: alunoRecord?.nome || '',
        faixaAtual,
        grausAtual,
        dataUltimaPromocao: raw.dataUltimaPromocao || (mergedHistorico[0] as any)?.data || null,
        promovidoPor: raw.promovidoPor || (mergedHistorico[0] as any)?.promovidoPor || null,
        historico: mergedHistorico,
        totalAulasCumpridas: Array.isArray(raw.checkins) ? raw.checkins.length : 0,
      });

      return {
        data: {
          found: true,
          graduation: sanitized,
        },
      };
    });
  },
};
