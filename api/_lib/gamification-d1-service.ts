import { db } from './db.js';
import { d1Call } from './d1-client.js';
import * as schema from './schema.js';

type BalanceResult = {
  alunoId: string;
  xpDisponivel: number;
  nivel: number;
  [key: string]: any;
};
type BalanceCalculator = (alunoId: string) => Promise<BalanceResult>;

function makeOperationId(prefix: string, id: string): string {
  return prefix + '-' + Date.now().toString(36) + '-' + String(id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) + '-' + Math.random().toString(36).slice(2, 10);
}

async function ensureWalletLock(alunoId: string): Promise<number> {
  const now = new Date().toISOString();
  await d1Call('query', {
    sql: 'INSERT OR IGNORE INTO gamification_wallet_locks (aluno_id, version, last_operation_id, updated_at) VALUES (?, 0, NULL, ?)',
    params: [alunoId, now],
    method: 'run',
  });
  const result = await d1Call('query', {
    sql: 'SELECT version FROM gamification_wallet_locks WHERE aluno_id = ? LIMIT 1',
    params: [alunoId],
    method: 'all',
  });
  const version = Number(result.rowObjects?.[0]?.version);
  if (!Number.isFinite(version)) throw new Error('Não foi possível obter o controle de concorrência do aluno no D1.');
  return version;
}

function resultChanged(result: any): number {
  return Number(result?.meta?.changes ?? result?.meta?.rows_written ?? 0);
}

export async function processRedemptionRequestD1(
  params: {
    alunoId: string;
    recompensaId: string;
    alunoNome?: string;
    alunoCpf?: string;
    autorId?: string;
    autorNome?: string;
    observacoes?: string;
    idempotencyKey?: string;
    recompensaTitulo?: string;
    custoXp?: number;
  },
  calculateBalances: BalanceCalculator,
) {
  const aid = String(params.alunoId || '').trim();
  const rawId = String(params.recompensaId || '').trim();
  if (!aid || !rawId) {
    return { success: false, code: 'PARAMETROS_INVALIDOS', error: 'alunoId e recompensaId são obrigatórios' };
  }

  const normalizedId = rawId.replace(/^rew_/, 'rew-');
  const alternateId = rawId.startsWith('rew-') ? rawId.replace(/^rew-/, 'rew_') : rawId.replace(/^rew_/, 'rew-');
  const idempotencyKey = String(params.idempotencyKey || '').trim() || ('resg:debito:' + makeOperationId('resg', aid));

  try {
    const [existingLedger] = await db.select().from(schema.xpLedger)
      .where((await import('drizzle-orm')).eq(schema.xpLedger.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existingLedger?.referenciaId) {
      const [existingRedemption] = await db.select().from(schema.resgatesRecompensas)
        .where((await import('drizzle-orm')).eq(schema.resgatesRecompensas.id, String(existingLedger.referenciaId)))
        .limit(1);
      if (existingRedemption) {
        return {
          success: true,
          code: 'RESGATE_JA_PROCESSADO',
          resgateId: existingRedemption.id,
          resgate: existingRedemption.rawResgate || existingRedemption,
          balances: await calculateBalances(aid),
          message: 'Resgate já processado anteriormente (resposta idempotente)',
        };
      }
    }

    const { eq, or } = await import('drizzle-orm');
    const rewardRows = await db.select().from(schema.gratificacoesRecompensas)
      .where(or(
        eq(schema.gratificacoesRecompensas.id, rawId),
        eq(schema.gratificacoesRecompensas.id, normalizedId),
        eq(schema.gratificacoesRecompensas.id, alternateId),
      ))
      .limit(1);
    let reward: any = rewardRows[0];
    if (!reward && params.custoXp === undefined) {
      return { success: false, code: 'RECOMPENSA_NAO_ENCONTRADA', error: 'Recompensa não encontrada no catálogo oficial' };
    }
    if (!reward) {
      reward = {
        id: rawId,
        titulo: params.recompensaTitulo || rawId,
        descricao: 'Recompensa dinâmica',
        xpRequerido: Number(params.custoXp) || 0,
        nivelRequerido: 1,
        regraTipo: 'AND',
        estoqueDisponivel: null,
        estoqueReservado: 0,
        limiteEstoque: null,
        ativo: true,
      };
    }
    if (reward.ativo === false) {
      return { success: false, code: 'RECOMPENSA_INATIVA', error: 'Esta recompensa não está mais disponível para resgate' };
    }

    const inventory = reward.estoqueDisponivel !== null && reward.estoqueDisponivel !== undefined
      ? Number(reward.estoqueDisponivel)
      : reward.limiteEstoque !== null && reward.limiteEstoque !== undefined
        ? Number(reward.limiteEstoque)
        : null;
    if (inventory !== null && inventory <= 0) {
      return { success: false, code: 'ESTOQUE_ESGOTADO', error: 'Estoque desta recompensa esgotado no momento' };
    }

    const balances = await calculateBalances(aid);
    const xpRequired = Math.max(0, Number(reward.xpRequerido || params.custoXp || 0));
    const levelRequired = Math.max(1, Number(reward.nivelRequerido || 1));
    const ruleType = String(reward.regraTipo || 'AND').toUpperCase();
    const meetsLevel = Number(balances.nivel || 1) >= levelRequired;
    const meetsXp = Number(balances.xpDisponivel || 0) >= xpRequired;
    if (ruleType === 'AND') {
      if (!meetsLevel) return { success: false, code: 'NIVEL_INSUFICIENTE', error: 'Nível insuficiente. Nível requerido: ' + levelRequired + ' (Seu nível: ' + balances.nivel + ')' };
      if (!meetsXp) return { success: false, code: 'XP_INSUFICIENTE', error: 'XP disponível insuficiente. Requerido: ' + xpRequired + ' XP (Disponível: ' + balances.xpDisponivel + ' XP)' };
    } else if (!meetsLevel && !meetsXp) {
      return { success: false, code: 'REQUISITOS_NAO_ATENDIDOS', error: 'É necessário ter Nível ' + levelRequired + ' OU ' + xpRequired + ' XP disponíveis' };
    }

    const version = await ensureWalletLock(aid);
    const operationId = makeOperationId('redemption', aid);
    const now = new Date().toISOString();
    const redemptionId = makeOperationId('resg', aid);
    const rawRedemption = {
      id: redemptionId,
      recompensaId: reward.id,
      recompensaTitulo: reward.titulo,
      alunoId: aid,
      alunoNome: params.alunoNome || reward.titulo,
      alunoCpf: params.alunoCpf || '',
      dataSolicitacao: now,
      status: 'solicitado',
      observacoes: params.observacoes || '',
      xpDebitado: xpRequired,
      createdAt: now,
      updatedAt: now,
    };

    const queries: any[] = [
      {
        sql: 'UPDATE gamification_wallet_locks SET version = version + 1, last_operation_id = ?, updated_at = ? WHERE aluno_id = ? AND version = ?',
        params: [operationId, now, aid, version],
        method: 'run',
      },
      {
        sql: `INSERT INTO gamification_operations (operation_id, aluno_id, operation_type, created_at)
              SELECT ?, ?, 'redemption', ?
              WHERE EXISTS (SELECT 1 FROM gamification_wallet_locks WHERE aluno_id = ? AND last_operation_id = ?)
                AND NOT EXISTS (SELECT 1 FROM xp_ledger WHERE idempotency_key = ?)
                AND ( ? = 1 OR EXISTS (
                  SELECT 1 FROM gratificacoes_recompensas
                  WHERE id = ? AND COALESCE(ativo, 1) = 1
                    AND (COALESCE(estoque_disponivel, limite_estoque) IS NULL OR COALESCE(estoque_disponivel, limite_estoque) > 0)
                ))`,
        params: [operationId, aid, now, aid, operationId, idempotencyKey, reward.id === rawId && !rewardRows[0] ? 1 : 0, reward.id],
        method: 'run',
      },
      {
        sql: `INSERT INTO xp_ledger
          (aluno_id, tipo_evento, categoria, delta_xp, natureza, idempotency_key, referencia_tipo, referencia_id,
           descricao, autor_id, autor_nome, motivo, metadata, created_at)
          SELECT ?, 'RESGATE_RECOMPENSA', 'resgate', ?, 'DEBITO_RECOMPENSA', ?, 'resgate', ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM gamification_operations WHERE operation_id = ?)
          RETURNING id`,
        params: [
          aid, -Math.abs(xpRequired), idempotencyKey, redemptionId,
          'Resgate da recompensa "' + reward.titulo + '"',
          params.autorId || null, params.autorNome || null, params.observacoes || null,
          JSON.stringify({ recompensaId: reward.id, recompensaTitulo: reward.titulo, valorEstimado: reward.valorEstimado ?? null }),
          now, operationId,
        ],
        method: 'all',
      },
      {
        sql: `INSERT INTO resgates_recompensas
          (id, recompensa_id, recompensa_titulo, aluno_id, aluno_nome, aluno_cpf, data_solicitacao, status,
           observacoes, xp_debitado, transacao_ledger_id, raw_resgate, created_at, updated_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, 'solicitado', ?, ?, 
            (SELECT id FROM xp_ledger WHERE idempotency_key = ?), ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM gamification_operations WHERE operation_id = ?)
            AND EXISTS (SELECT 1 FROM xp_ledger WHERE idempotency_key = ?)`,
        params: [
          redemptionId, reward.id, reward.titulo, aid, params.alunoNome || '', params.alunoCpf || '',
          now, params.observacoes || null, xpRequired, idempotencyKey, JSON.stringify(rawRedemption), now, now,
          operationId, idempotencyKey,
        ],
        method: 'run',
      },
    ];
    if (rewardRows[0] && inventory !== null) {
      queries.push({
        sql: `UPDATE gratificacoes_recompensas
          SET estoque_reservado = COALESCE(estoque_reservado, 0) + 1,
              estoque_disponivel = MAX(0, COALESCE(estoque_disponivel, limite_estoque) - 1),
              updated_at = ?
          WHERE id = ?
            AND EXISTS (SELECT 1 FROM gamification_operations WHERE operation_id = ?)`,
        params: [now, reward.id, operationId],
        method: 'run',
      });
    }

    const batch = await d1Call('batch', { queries });
    const operationResult = batch.results?.[1];
    if (resultChanged(operationResult) !== 1) {
      const refreshed = await calculateBalances(aid);
      if (rewardRows[0] && inventory !== null && inventory <= 1) {
        return { success: false, code: 'ESTOQUE_ESGOTADO', error: 'Estoque desta recompensa esgotado no momento' };
      }
      if (refreshed.xpDisponivel < xpRequired) {
        return { success: false, code: 'XP_INSUFICIENTE', error: 'XP disponível insuficiente após atualização concorrente' };
      }
      return { success: false, code: 'RESGATE_CONCORRENTE', error: 'Outra operação de resgate foi processada simultaneamente. Atualize e tente novamente.' };
    }

    return {
      success: true,
      code: 'RESGATE_SOLICITADO',
      resgateId: redemptionId,
      resgate: rawRedemption,
      balances: await calculateBalances(aid),
      message: 'Resgate da recompensa "' + reward.titulo + '" solicitado com sucesso!',
    };
  } catch (error: any) {
    console.error('[GamificationLedger][D1] Erro no resgate:', error);
    return { success: false, code: 'ERRO_INTERNO', error: 'Erro ao processar resgate de recompensa', details: error?.message || String(error) };
  }
}

export async function transitionRedemptionStatusD1(
  params: { resgateId: string; novoStatus: string; autorId?: string; autorNome?: string; motivo?: string },
  calculateBalances: BalanceCalculator,
) {
  const redemptionId = String(params.resgateId || '').trim();
  const nextStatus = String(params.novoStatus || '').trim() as any;
  if (!redemptionId || !nextStatus) return { success: false, code: 'PARAMETROS_INVALIDOS', error: 'resgateId e novoStatus são obrigatórios' };

  const validTransitions: Record<string, string[]> = {
    solicitado: ['em_analise', 'aprovado', 'recusado', 'entregue', 'cancelado', 'estornado'],
    em_analise: ['aprovado', 'recusado', 'entregue', 'cancelado', 'estornado'],
    aprovado: ['entregue', 'recusado', 'cancelado', 'estornado'],
    entregue: ['estornado'],
    recusado: [],
    cancelado: [],
    estornado: [],
  };

  try {
    const { eq } = await import('drizzle-orm');
    const [existing] = await db.select().from(schema.resgatesRecompensas)
      .where(eq(schema.resgatesRecompensas.id, redemptionId)).limit(1);
    if (!existing) return { success: false, code: 'RESGATE_NAO_ENCONTRADO', error: 'Resgate não encontrado' };

    const currentStatus = String(existing.status || 'solicitado').toLowerCase();
    if (currentStatus === nextStatus) {
      return {
        success: true, code: 'STATUS_JA_DEFINIDO', resgateId: redemptionId,
        status: currentStatus, balances: await calculateBalances(String(existing.alunoId)),
        message: 'Resgate já se encontra com status "' + nextStatus + '"',
      };
    }
    if (!validTransitions[currentStatus]?.includes(nextStatus)) {
      return { success: false, code: 'TRANSICAO_INVALIDA', error: 'Transição inválida de status "' + currentStatus + '" para "' + nextStatus + '"' };
    }

    const aid = String(existing.alunoId).trim();
    const version = await ensureWalletLock(aid);
    const operationId = makeOperationId('transition', redemptionId);
    const now = new Date().toISOString();
    const raw = (existing.rawResgate as any) || {};
    const xpDebited = Number(existing.xpDebitado || raw.xpDebitado || 0);
    const isCancelOrReverse = ['cancelado', 'recusado', 'estornado'].includes(nextStatus);
    const rewardId = String(existing.recompensaId || '');
    let reward: any = null;
    if (rewardId) {
      const [foundReward] = await db.select().from(schema.gratificacoesRecompensas)
        .where(eq(schema.gratificacoesRecompensas.id, rewardId)).limit(1);
      reward = foundReward || null;
    }

    const updatedRaw = {
      ...raw,
      status: nextStatus,
      dataAtendimento: nextStatus === 'entregue' ? now : raw.dataAtendimento,
      atendidoPor: params.autorNome || raw.atendidoPor,
      motivo: params.motivo || raw.motivo,
      updatedAt: now,
    };
    const queries: any[] = [
      {
        sql: 'UPDATE gamification_wallet_locks SET version = version + 1, last_operation_id = ?, updated_at = ? WHERE aluno_id = ? AND version = ?',
        params: [operationId, now, aid, version],
        method: 'run',
      },
      {
        sql: `INSERT INTO gamification_operations (operation_id, aluno_id, operation_type, created_at)
              SELECT ?, ?, 'transition', ?
              WHERE EXISTS (SELECT 1 FROM gamification_wallet_locks WHERE aluno_id = ? AND last_operation_id = ?)
                AND EXISTS (SELECT 1 FROM resgates_recompensas WHERE id = ? AND status = ?)`,
        params: [operationId, aid, now, aid, operationId, redemptionId, currentStatus],
        method: 'run',
      },
    ];

    if (isCancelOrReverse && xpDebited > 0) {
      queries.push({
        sql: `INSERT INTO xp_ledger
          (aluno_id, tipo_evento, categoria, delta_xp, natureza, idempotency_key, referencia_tipo, referencia_id,
           transacao_origem_id, descricao, autor_id, autor_nome, motivo, metadata, created_at)
          SELECT ?, 'ESTORNO_RESGATE', 'resgate', ?, 'ESTORNO_RECOMPENSA', ?, 'resgate', ?, ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM gamification_operations WHERE operation_id = ?)
          ON CONFLICT(idempotency_key) DO NOTHING`,
        params: [
          aid, Math.abs(xpDebited), 'resg:estorno:' + redemptionId, redemptionId,
          existing.transacaoLedgerId || null,
          'Estorno do resgate "' + (existing.recompensaTitulo || redemptionId) + '"',
          params.autorId || null, params.autorNome || null,
          params.motivo || 'Cancelamento/estorno administrativo do resgate',
          JSON.stringify({ resgateId: redemptionId }), now, operationId,
        ],
        method: 'run',
      });
    }

    if (reward) {
      if (isCancelOrReverse) {
        const wasPending = ['solicitado', 'em_analise', 'aprovado'].includes(currentStatus);
        queries.push({
          sql: `UPDATE gratificacoes_recompensas
            SET estoque_reservado = CASE WHEN ? = 1 THEN MAX(0, COALESCE(estoque_reservado, 1) - 1) ELSE COALESCE(estoque_reservado, 0) END,
                estoque_disponivel = CASE WHEN ? = 1 AND estoque_disponivel IS NOT NULL THEN estoque_disponivel + 1 ELSE estoque_disponivel END,
                estoque_total = CASE WHEN ? = 1 AND estoque_total IS NOT NULL THEN estoque_total + 1 ELSE estoque_total END,
                updated_at = ?
            WHERE id = ? AND EXISTS (SELECT 1 FROM gamification_operations WHERE operation_id = ?)`,
          params: [wasPending ? 1 : 0, wasPending ? 1 : 0, currentStatus === 'entregue' ? 1 : 0, now, reward.id, operationId],
          method: 'run',
        });
      } else if (nextStatus === 'entregue' && currentStatus !== 'entregue') {
        queries.push({
          sql: `UPDATE gratificacoes_recompensas
            SET estoque_reservado = MAX(0, COALESCE(estoque_reservado, 1) - 1),
                estoque_total = CASE WHEN estoque_total IS NOT NULL THEN MAX(0, estoque_total - 1) ELSE NULL END,
                updated_at = ?
            WHERE id = ? AND EXISTS (SELECT 1 FROM gamification_operations WHERE operation_id = ?)`,
          params: [now, reward.id, operationId],
          method: 'run',
        });
      }
    }

    queries.push({
      sql: `UPDATE resgates_recompensas
        SET status = ?, data_atendimento = CASE WHEN ? = 'entregue' THEN ? ELSE data_atendimento END,
            atendido_por = COALESCE(?, atendido_por), motivo = COALESCE(?, motivo),
            raw_resgate = ?, updated_at = ?
        WHERE id = ? AND status = ?
          AND EXISTS (SELECT 1 FROM gamification_operations WHERE operation_id = ?)`,
      params: [
        nextStatus, nextStatus, now, params.autorNome || null, params.motivo || null,
        JSON.stringify(updatedRaw), now, redemptionId, currentStatus, operationId,
      ],
      method: 'run',
    });

    const batch = await d1Call('batch', { queries });
    if (resultChanged(batch.results?.[1]) !== 1) {
      return { success: false, code: 'TRANSICAO_CONCORRENTE', error: 'O resgate foi alterado simultaneamente. Atualize a tela e tente novamente.' };
    }

    return {
      success: true, code: 'STATUS_ATUALIZADO', resgateId: redemptionId, status: nextStatus,
      balances: await calculateBalances(aid),
      message: 'Status do resgate atualizado para "' + nextStatus + '" com sucesso',
    };
  } catch (error: any) {
    console.error('[GamificationLedger][D1] Erro na transição:', error);
    return { success: false, code: 'ERRO_INTERNO', error: 'Erro ao atualizar status do resgate', details: error?.message || String(error) };
  }
}
