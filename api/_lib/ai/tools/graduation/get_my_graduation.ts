/**
 * AI TOOL: get_my_graduation
 * Consulta o histórico, faixa atual, graus e tempo de carência do próprio usuário.
 * Acesso exclusivo aos próprios dados através do CanonicalContext.
 */

import { desc, eq, or } from 'drizzle-orm';
import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeGraduationRecord } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface GetMyGraduationParams {}

export const getMyGraduationTool: ToolContract<GetMyGraduationParams> = {
  name: 'get_my_graduation',
  description: 'Consulta a graduação atual (faixa e graus), histórico de promoções e tempo de carência do próprio usuário autenticado.',
  category: 'graduation',
  resource: 'graduation',
  action: 'read',
  parameters: {
    type: 'object',
    properties: {},
  },

  resolveTarget(_params, context) {
    return {
      isSelf: true,
      alunoId: context.identity.alunoId,
      userId: context.userId,
      userUid: context.uid,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (_p, ctx) => {
      const alunoId = ctx.identity.alunoId;

      let alunoRecord: any = null;
      if (alunoId) {
        const al = await db
          .select()
          .from(schema.alunos)
          .where(eq(schema.alunos.id, alunoId))
          .limit(1);
        if (al.length > 0) alunoRecord = al[0];
      }

      // Busca promoções registradas no xpLedger
      let ledgerList: any[] = [];
      if (alunoId || ctx.userId) {
        const conditions = [];
        if (alunoId) conditions.push(eq(schema.xpLedger.alunoId, alunoId));
        if (ctx.userId) conditions.push(eq(schema.xpLedger.alunoId, String(ctx.userId)));

        ledgerList = await db
          .select()
          .from(schema.xpLedger)
          .where(or(...conditions))
          .orderBy(desc(schema.xpLedger.createdAt))
          .limit(20);
      }

      const raw = (alunoRecord?.rawStudent as any) || {};
      const faixaAtual = alunoRecord?.faixa || raw.faixa || 'Branca';
      const grausAtual = Number(alunoRecord?.graus ?? raw.graus ?? 0);

      // Histórico vindo de rawStudent ou de eventos no Ledger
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
        alunoId: alunoId || String(ctx.userId || ''),
        alunoNome: ctx.displayName || alunoRecord?.nome || '',
        faixaAtual,
        grausAtual,
        dataUltimaPromocao: raw.dataUltimaPromocao || (mergedHistorico[0] as any)?.data || null,
        promovidoPor: raw.promovidoPor || (mergedHistorico[0] as any)?.promovidoPor || null,
        historico: mergedHistorico,
        totalAulasCumpridas: Array.isArray(raw.checkins) ? raw.checkins.length : 0,
      });

      return {
        data: {
          graduation: sanitized,
        },
      };
    });
  },
};
