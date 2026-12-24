import { eq, and, or, inArray, desc, sql, ilike, isNull, isNotNull } from 'drizzle-orm';
import { db, isDatabaseUrlConfigured, isD1Driver } from './db.js';
import { processRedemptionRequestD1, transitionRedemptionStatusD1, registerLedgerEntryD1 } from './gamification-d1-service.js';
import * as schema from './schema.js';

export type TipoEventoGamificacao =
  | 'CHECKIN_CONFIRMADO'
  | 'FALTA_JUSTIFICADA_APROVADA'
  | 'MEDALHA_OURO'
  | 'MEDALHA_PRATA'
  | 'MEDALHA_BRONZE'
  | 'GRADUACAO_FAIXA'
  | 'PROMOCAO_GRAU'
  | 'STREAK_SEMANAL_BONUS'
  | 'META_CONCLUIDA'
  | 'CONQUISTA_DESBLOQUEADA'
  | 'RESGATE_RECOMPENSA'
  | 'ESTORNO_RESGATE'
  | 'ESTORNO_CHECKIN'
  | 'ESTORNO_FALTA_JUSTIFICADA'
  | 'ESTORNO_MEDALHA'
  | 'ESTORNO_GRADUACAO'
  | 'ESTORNO_META'
  | 'ESTORNO_CONQUISTA'
  | 'PENALIDADE_FALTA'
  | 'ESTORNO_PENALIDADE_FALTA'
  | 'AJUSTE_ADMINISTRATIVO';

export type NaturezaTransacao =
  | 'CREDITO_PROGRESSAO'
  | 'DEBITO_PROGRESSAO'
  | 'ESTORNO_PROGRESSAO'
  | 'DEBITO_RECOMPENSA'
  | 'ESTORNO_RECOMPENSA'
  | 'AJUSTE_ADMINISTRATIVO';

export type CategoriaEvento =
  | 'frequencia'
  | 'competicao'
  | 'graduacao'
  | 'meta'
  | 'conquista'
  | 'resgate'
  | 'ajuste';

export type StatusResgate =
  | 'solicitado'
  | 'em_analise'
  | 'aprovado'
  | 'recusado'
  | 'entregue'
  | 'cancelado'
  | 'estornado';

export interface LevelDefinition {
  nivel: number;
  titulo: string;
  minXP: number;
  maxXP: number;
  icone: string;
  badgeCor: string;
}

export const LEVELS_CONFIG: LevelDefinition[] = [
  { nivel: 1, titulo: 'Faixa Branca Iniciante', minXP: 0, maxXP: 249, icone: '🥋', badgeCor: 'text-neutral-300' },
  { nivel: 2, titulo: 'Guerreiro Dedicado', minXP: 250, maxXP: 599, icone: '⚡', badgeCor: 'text-blue-400' },
  { nivel: 3, titulo: 'Samurai do Tatame', minXP: 600, maxXP: 1199, icone: '🗡️', badgeCor: 'text-purple-400' },
  { nivel: 4, titulo: 'Guardião da Arte Suave', minXP: 1200, maxXP: 1999, icone: '🛡️', badgeCor: 'text-emerald-400' },
  { nivel: 5, titulo: 'Competidor Destemido', minXP: 2000, maxXP: 3199, icone: '🏆', badgeCor: 'text-amber-400' },
  { nivel: 6, titulo: 'Mestre Estrategista', minXP: 3200, maxXP: 4799, icone: '🥋⭐', badgeCor: 'text-orange-400' },
  { nivel: 7, titulo: 'Campeão de Elite', minXP: 4800, maxXP: 6999, icone: '👑', badgeCor: 'text-red-400' },
  { nivel: 8, titulo: 'Lenda ACBJJ', minXP: 7000, maxXP: 999999, icone: '🌟', badgeCor: 'text-yellow-400' },
];

export interface RegisterLedgerParams {
  alunoId: string;
  tipoEvento: TipoEventoGamificacao;
  categoria: CategoriaEvento;
  deltaXp: number;
  natureza: NaturezaTransacao;
  idempotencyKey: string;
  referenciaTipo?: string;
  referenciaId?: string;
  transacaoOrigemId?: number;
  descricao: string;
  autorId?: string;
  autorNome?: string;
  motivo?: string;
  metadata?: Record<string, any>;
}

export interface AlunoGamificationBalances {
  alunoId: string;
  xpProgressaoValido: number;
  xpGasto: number;
  xpReservado: number;
  xpDisponivel: number;
  nivel: number;
  tituloNivel: string;
  iconeNivel: string;
  badgeCorNivel: string;
  proximoNivel: number | null;
  xpParaProximoNivel: number;
  progressoNivelPct: number;
  totalTransacoes: number;
}

/**
 * Registra um evento no livro-razão (xp_ledger) com proteção estrita de idempotência.
 */
export async function registerLedgerEntry(params: RegisterLedgerParams, dbClient: any = db) {
  if (!isDatabaseUrlConfigured) {
    return {
      success: true,
      isNew: true,
      code: 'OFFLINE_MODE',
      message: 'Ledger operando em modo offline / fallback',
      entry: {
        id: -1,
        ...params,
        createdAt: new Date(),
      },
    };
  }

  if (isD1Driver()) {
    if (dbClient !== db) {
      throw new Error('D1_LEDGER_CLIENT_UNSUPPORTED: lançamentos com transação externa devem usar o lote atômico do D1.');
    }
    return registerLedgerEntryD1(params);
  }

  try {
    // 1. Verificar se a chave de idempotência já foi processada
    const existing = await dbClient
      .select()
      .from(schema.xpLedger)
      .where(eq(schema.xpLedger.idempotencyKey, params.idempotencyKey))
      .limit(1);

    if (existing.length > 0) {
      return {
        success: false,
        isNew: false,
        duplicate: true,
        code: 'EVENTO_JA_PROCESSADO',
        message: `Evento já registrado no ledger (ID ${existing[0].id})`,
        entry: existing[0],
      };
    }

    // 2. Inserir atomicamente o registro contábil com normalização estrita de sinal
    let finalDeltaXp = Number(params.deltaXp);
    if (params.natureza === 'CREDITO_PROGRESSAO') {
      finalDeltaXp = Math.abs(finalDeltaXp);
    } else if (params.natureza === 'ESTORNO_PROGRESSAO') {
      finalDeltaXp = -Math.abs(finalDeltaXp);
    } else if (params.natureza === 'DEBITO_RECOMPENSA') {
      finalDeltaXp = -Math.abs(finalDeltaXp);
    } else if (params.natureza === 'ESTORNO_RECOMPENSA') {
      finalDeltaXp = Math.abs(finalDeltaXp);
    }

    const [inserted] = await dbClient
      .insert(schema.xpLedger)
      .values({
        alunoId: String(params.alunoId),
        tipoEvento: params.tipoEvento,
        categoria: params.categoria,
        deltaXp: finalDeltaXp,
        natureza: params.natureza,
        idempotencyKey: params.idempotencyKey,
        referenciaTipo: params.referenciaTipo || null,
        referenciaId: params.referenciaId ? String(params.referenciaId) : null,
        transacaoOrigemId: params.transacaoOrigemId ? Number(params.transacaoOrigemId) : null,
        descricao: params.descricao,
        autorId: params.autorId ? String(params.autorId) : null,
        autorNome: params.autorNome ? String(params.autorNome) : null,
        motivo: params.motivo ? String(params.motivo) : null,
        metadata: params.metadata || null,
        createdAt: new Date(),
      })
      .returning();

    return {
      success: true,
      isNew: true,
      duplicate: false,
      code: 'REGISTRADO',
      entry: inserted,
      message: 'Lançamento contábil de XP registrado com sucesso',
    };
  } catch (err: any) {
    // Código de violação de unicidade do PostgreSQL (23505)
    if (err?.code === '23505') {
      const existing = await dbClient
        .select()
        .from(schema.xpLedger)
        .where(eq(schema.xpLedger.idempotencyKey, params.idempotencyKey))
        .limit(1);

      return {
        success: false,
        isNew: false,
        duplicate: true,
        code: 'EVENTO_JA_PROCESSADO',
        message: 'Evento já registrado no ledger por transação concorrente',
        entry: existing[0] || null,
      };
    }

    console.error('[GamificationLedger] Erro ao registrar entrada no ledger:', err);
    throw err;
  }
}

/**
 * Registra o estorno de um evento do ledger de forma idempotente e segura.
 */
export async function registerLedgerReversal(params: {
  alunoId: string;
  tipoEventoEstorno: TipoEventoGamificacao;
  idempotencyKey: string;
  transacaoOrigemId?: number;
  referenciaTipo?: string;
  referenciaId?: string;
  deltaXp: number;
  natureza: NaturezaTransacao;
  categoria: CategoriaEvento;
  descricao: string;
  autorId?: string;
  autorNome?: string;
  motivo?: string;
}, dbClient: any = db) {
  if (!isDatabaseUrlConfigured) {
    return {
      success: true,
      isNew: true,
      code: 'OFFLINE_MODE',
      message: 'Estorno operando em modo offline / fallback',
    };
  }

  // Verificar se o estorno já foi emitido
  const existingReversal = await dbClient
    .select()
    .from(schema.xpLedger)
    .where(eq(schema.xpLedger.idempotencyKey, params.idempotencyKey))
    .limit(1);

  if (existingReversal.length > 0) {
    return {
      success: false,
      isNew: false,
      code: 'ESTORNO_JA_REALIZADO',
      message: 'Este estorno já foi realizado anteriormente no ledger',
      entry: existingReversal[0],
    };
  }

  return registerLedgerEntry({
    alunoId: params.alunoId,
    tipoEvento: params.tipoEventoEstorno,
    categoria: params.categoria,
    deltaXp: params.deltaXp,
    natureza: params.natureza,
    idempotencyKey: params.idempotencyKey,
    referenciaTipo: params.referenciaTipo,
    referenciaId: params.referenciaId,
    transacaoOrigemId: params.transacaoOrigemId,
    descricao: params.descricao,
    autorId: params.autorId,
    autorNome: params.autorNome,
    motivo: params.motivo,
  }, dbClient);
}

/**
 * Calcula com precisão os 4 saldos oficiais de XP do aluno:
 * 1. XP de Progressão Válido (acumulado histórico para graduação/ranking, nunca reduzido por resgates)
 * 2. XP Gasto (consumido em recompensas aprovadas/entregues)
 * 3. XP Reservado (bloqueado em resgates pendentes/em análise)
 * 4. XP Disponível = MAX(0, xpProgressaoValido - xpGasto - xpReservado)
 */
export async function calculateAlunoBalances(alunoId: string, dbClient: any = db): Promise<AlunoGamificationBalances> {
  const defaultBalances: AlunoGamificationBalances = {
    alunoId,
    xpProgressaoValido: 0,
    xpGasto: 0,
    xpReservado: 0,
    xpDisponivel: 0,
    nivel: 1,
    tituloNivel: LEVELS_CONFIG[0].titulo,
    iconeNivel: LEVELS_CONFIG[0].icone,
    badgeCorNivel: LEVELS_CONFIG[0].badgeCor,
    proximoNivel: 2,
    xpParaProximoNivel: 250,
    progressoNivelPct: 0,
    totalTransacoes: 0,
  };

  if (!isDatabaseUrlConfigured || !alunoId) {
    return defaultBalances;
  }

  try {
    const aidStr = String(alunoId).trim();

    // 1. Buscar todos os resgates do aluno para classificar reservas e débitos finalizados
    const allResgates = await dbClient
      .select()
      .from(schema.resgatesRecompensas)
      .where(eq(schema.resgatesRecompensas.alunoId, aidStr));

    const resgateStatusMap = new Map<string, string>();
    let xpReservado = 0;

    for (const r of allResgates) {
      const status = String(r.status || 'solicitado').toLowerCase();
      resgateStatusMap.set(String(r.id), status);
      const raw = (r.rawResgate as any) || {};
      const deb = r.xpDebitado || raw.xpRequerido || 0;

      // Resgates pendentes: computados estritamente como XP Reservado (NÃO como XP Gasto)
      if (status === 'solicitado' || status === 'em_analise' || status === 'aprovado') {
        xpReservado += Math.max(0, deb);
      }
    }

    // 2. Buscar todas as transações do ledger para o aluno
    const transactions = await dbClient
      .select()
      .from(schema.xpLedger)
      .where(eq(schema.xpLedger.alunoId, aidStr))
      .orderBy(schema.xpLedger.createdAt);

    let xpProgressaoValido = 0;
    let xpGasto = 0;

    for (const tx of transactions) {
      const delta = tx.deltaXp || 0;
      const nat = tx.natureza;

      const tipo = String(tx.tipoEvento || '').toUpperCase();

      if (tipo === 'PENALIDADE_FALTA' || nat === 'DEBITO_PROGRESSAO') {
        xpProgressaoValido -= Math.abs(delta || 100);
      } else if (tipo === 'ESTORNO_PENALIDADE_FALTA') {
        xpProgressaoValido += Math.abs(delta || 100);
      } else if (nat === 'CREDITO_PROGRESSAO') {
        xpProgressaoValido += Math.abs(delta);
      } else if (
        nat === 'ESTORNO_PROGRESSAO' ||
        nat === ('ESTORNO' as any) ||
        (typeof nat === 'string' && nat.startsWith('ESTORNO') && nat !== 'ESTORNO_RECOMPENSA')
      ) {
        xpProgressaoValido -= Math.abs(delta);
      } else if (nat === 'DEBITO_RECOMPENSA') {
        // Se este débito estiver associado a um resgate pendente,
        // ele já está contabilizado em xpReservado! NÃO somar em xpGasto para evitar dupla subtração.
        const resgId = tx.referenciaTipo === 'resgate' && tx.referenciaId ? String(tx.referenciaId) : null;
        const resgStatus = resgId ? resgateStatusMap.get(resgId) : null;

        if (resgStatus === 'solicitado' || resgStatus === 'em_analise' || resgStatus === 'aprovado') {
          // Pendente: faz parte do xpReservado, portanto gasto efetivo é 0
        } else if (resgStatus === 'cancelado' || resgStatus === 'recusado') {
          // Cancelado ou Recusado: nem reservado nem gasto
        } else if (resgStatus === 'estornado') {
          // Estornado: débito computado e neutralizado pelo ESTORNO_RECOMPENSA correspondente
          xpGasto += Math.abs(delta);
        } else {
          // Entregue ou débito manual avulso: gasto efetivo consumido
          xpGasto += Math.abs(delta);
        }
      } else if (nat === 'ESTORNO_RECOMPENSA') {
        const resgId = tx.referenciaTipo === 'resgate' && tx.referenciaId ? String(tx.referenciaId) : null;
        const resgStatus = resgId ? resgateStatusMap.get(resgId) : null;
        if (resgStatus === 'cancelado' || resgStatus === 'recusado') {
          // Cancelamento ou recusa de resgate pendente: como o débito original não somou em xpGasto,
          // o estorno correspondente também não desconta de outros gastos legítimos
        } else {
          xpGasto = Math.max(0, xpGasto - Math.abs(delta));
        }
      } else if (nat === 'AJUSTE_ADMINISTRATIVO') {
        // Por padrão, ajustes administrativos com delta positivo somam à progressão
        // a menos que metadata explicite 'afetaProgressao: false'
        const meta = (tx.metadata as any) || {};
        if (meta.afetaProgressao !== false) {
          xpProgressaoValido += delta;
        }
      }
    }

    // O XP de progressão pode ficar negativo devido a penalidades por faltas oficializadas (-100 XP por falta)
    xpGasto = Math.max(0, xpGasto);
    xpReservado = Math.max(0, xpReservado);
    const xpDisponivel = Math.max(0, xpProgressaoValido - xpGasto - xpReservado);

    // 3. Determinar o nível correspondente com base no XP de Progressão Válido
    let currentLevel = LEVELS_CONFIG[0];
    if (xpProgressaoValido >= 0) {
      for (const lvl of LEVELS_CONFIG) {
        if (xpProgressaoValido >= lvl.minXP) {
          currentLevel = lvl;
        } else {
          break;
        }
      }
    }

    const nextLevel = LEVELS_CONFIG.find((lvl) => lvl.nivel === currentLevel.nivel + 1) || null;
    let xpParaProximoNivel = 0;
    let progressoNivelPct = 0;

    if (nextLevel) {
      xpParaProximoNivel = nextLevel.minXP - xpProgressaoValido;
      const span = nextLevel.minXP - currentLevel.minXP;
      const currentProgress = xpProgressaoValido - currentLevel.minXP;
      progressoNivelPct = currentProgress <= 0 ? 0 : (span > 0 ? Math.min(100, Math.max(0, Math.round((currentProgress / span) * 100))) : 100);
    } else {
      progressoNivelPct = 100;
    }

    return {
      alunoId: aidStr,
      xpProgressaoValido,
      xpGasto,
      xpReservado,
      xpDisponivel,
      nivel: currentLevel.nivel,
      tituloNivel: currentLevel.titulo,
      iconeNivel: currentLevel.icone,
      badgeCorNivel: currentLevel.badgeCor,
      proximoNivel: nextLevel ? nextLevel.nivel : null,
      xpParaProximoNivel,
      progressoNivelPct,
      totalTransacoes: transactions.length,
    };
  } catch (err) {
    console.error('[GamificationLedger] Erro ao calcular saldos:', err);
    return defaultBalances;
  }
}

export type ProcessRedemptionResult =
  | {
      success: true;
      code: string;
      resgateId: string;
      resgate: any;
      balances: AlunoGamificationBalances;
      message: string;
    }
  | {
      success: false;
      code: string;
      error: string;
      details?: any;
    };

export type TransitionRedemptionResult =
  | {
      success: true;
      code: string;
      resgateId: string;
      status: StatusResgate;
      statusAnterior?: StatusResgate;
      novoStatus?: StatusResgate;
      balances: AlunoGamificationBalances;
      message: string;
    }
  | {
      success: false;
      code: string;
      error: string;
      details?: any;
    };

/**
 * Realiza uma solicitação de resgate de recompensa com consistência transacional e idempotência.
 */
export async function processRedemptionRequest(params: {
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
}): Promise<ProcessRedemptionResult> {
  if (!isDatabaseUrlConfigured) {
    return {
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      error: 'Banco de dados não configurado para processar resgate transacional',
    };
  }
  if (isD1Driver()) {
    return await processRedemptionRequestD1(params, calculateAlunoBalances) as ProcessRedemptionResult;
  }

  const { alunoId, recompensaId } = params;
  if (!alunoId || !recompensaId) {
    return {
      success: false,
      code: 'PARAMETROS_INVALIDOS',
      error: 'alunoId e recompensaId são obrigatórios',
    };
  }

  const rawId = String(recompensaId).trim();
  const normalizedId = rawId.replace(/^rew_/, 'rew-');
  const altId = rawId.startsWith('rew-') ? rawId.replace(/^rew-/, 'rew_') : rawId.replace(/^rew_/, 'rew-');
  const aidStr = String(alunoId).trim();

  // Verificação antecipada de idempotência caso a chave já tenha sido utilizada
  if (params.idempotencyKey) {
    try {
      const existingTx = await db
        .select()
        .from(schema.xpLedger)
        .where(eq(schema.xpLedger.idempotencyKey, params.idempotencyKey))
        .limit(1);

      if (existingTx.length > 0) {
        const resgateId = existingTx[0].referenciaId;
        if (resgateId) {
          const existingResgate = await db
            .select()
            .from(schema.resgatesRecompensas)
            .where(eq(schema.resgatesRecompensas.id, resgateId))
            .limit(1);

          if (existingResgate.length > 0) {
            const balances = await calculateAlunoBalances(aidStr);
            return {
              success: true,
              code: 'RESGATE_JA_PROCESSADO',
              resgateId,
              resgate: (existingResgate[0].rawResgate as any) || existingResgate[0],
              balances,
              message: 'Resgate já processado anteriormente (resposta idempotente)',
            };
          }
        }
      }
    } catch (idemErr) {
      console.warn('[GamificationLedger] Aviso ao verificar idempotência de resgate:', idemErr);
    }
  }

  try {
    return await db.transaction(async (tx) => {
      // 1. Lock do aluno para evitar concorrência/double-spending em resgates simultâneos
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'gamificacao_aluno_' + aidStr}))`);

      // 2. Carregar e bloquear a linha da recompensa (FOR UPDATE)
      const rewardRows = await tx
        .select()
        .from(schema.gratificacoesRecompensas)
        .where(
          or(
            eq(schema.gratificacoesRecompensas.id, rawId),
            eq(schema.gratificacoesRecompensas.id, normalizedId),
            eq(schema.gratificacoesRecompensas.id, altId)
          )
        )
        .limit(1)
        .for('update');

      let reward = rewardRows[0];

      if (!reward) {
        if (params.custoXp !== undefined) {
          // Recompensa dinâmica ou para ambiente de testes
          reward = {
            id: rawId,
            titulo: params.recompensaTitulo || rawId,
            descricao: 'Recompensa dinâmica',
            xpRequerido: Number(params.custoXp) || 0,
            nivelRequerido: 1,
            categoria: 'reconhecimento',
            icone: '🎁',
            ativo: true,
            regraTipo: 'AND',
            estoqueDisponivel: null,
            estoqueReservado: 0,
            estoqueTotal: null,
            limiteEstoque: null,
          } as any;
        } else {
          return {
            success: false,
            code: 'RECOMPENSA_NAO_ENCONTRADA',
            error: 'Recompensa não encontrada no catálogo oficial',
          };
        }
      }

      if (reward.ativo === false) {
        return {
          success: false,
          code: 'RECOMPENSA_INATIVA',
          error: 'Esta recompensa não está mais disponível para resgate',
        };
      }

      // 3. Verificar estoque atômico
      const estoqueDisp =
        reward.estoqueDisponivel !== null && reward.estoqueDisponivel !== undefined
          ? reward.estoqueDisponivel
          : reward.limiteEstoque !== null && reward.limiteEstoque !== undefined
          ? reward.limiteEstoque
          : null;

      if (estoqueDisp !== null && estoqueDisp <= 0) {
        return {
          success: false,
          code: 'ESTOQUE_ESGOTADO',
          error: 'Estoque desta recompensa esgotado no momento',
        };
      }

      // 4. Calcular saldos atuais do aluno no ledger dentro da transação isolada
      const balances = await calculateAlunoBalances(aidStr, tx);
      const xpRequerido = reward.xpRequerido || 0;
      const nivelRequerido = reward.nivelRequerido || 1;
      const regraTipo = reward.regraTipo || 'AND';

      // 5. Validar requisitos de nível e XP conforme regraTipo ('AND' vs 'OR')
      const meetsNivel = balances.nivel >= nivelRequerido;
      const meetsXP = balances.xpDisponivel >= xpRequerido;

      if (regraTipo === 'AND') {
        if (!meetsNivel) {
          return {
            success: false,
            code: 'NIVEL_INSUFICIENTE',
            error: `Nível insuficiente. Nível requerido: ${nivelRequerido} (Seu nível: ${balances.nivel})`,
          };
        }
        if (!meetsXP) {
          return {
            success: false,
            code: 'XP_INSUFICIENTE',
            error: `XP disponível insuficiente. Requerido: ${xpRequerido} XP (Disponível: ${balances.xpDisponivel} XP)`,
          };
        }
      } else {
        // Regra 'OR': basta cumprir um dos critérios
        if (!meetsNivel && !meetsXP) {
          return {
            success: false,
            code: 'REQUISITOS_NAO_ATENDIDOS',
            error: `É necessário ter Nível ${nivelRequerido} OU ${xpRequerido} XP disponíveis`,
          };
        }
      }

      // 6. Gerar ID canônico e registrar o resgate
      const resgateId = `resg-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      const idempotencyKey = params.idempotencyKey || `resg:debito:${resgateId}`;
      const nowIso = new Date().toISOString();

      const rawResgate = {
        id: resgateId,
        recompensaId: reward.id,
        recompensaTitulo: reward.titulo,
        alunoId: aidStr,
        alunoNome: params.alunoNome || reward.titulo,
        alunoCpf: params.alunoCpf || '',
        dataSolicitacao: nowIso,
        status: 'solicitado' as StatusResgate,
        observacoes: params.observacoes || '',
        xpDebitado: xpRequerido,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // 7. Criar entrada contábil de débito no ledger
      const ledgerResult = await registerLedgerEntry({
        alunoId: aidStr,
        tipoEvento: 'RESGATE_RECOMPENSA',
        categoria: 'resgate',
        deltaXp: -Math.abs(xpRequerido),
        natureza: 'DEBITO_RECOMPENSA',
        idempotencyKey,
        referenciaTipo: 'resgate',
        referenciaId: resgateId,
        descricao: `Resgate da recompensa "${reward.titulo}"`,
        autorId: params.autorId,
        autorNome: params.autorNome,
        motivo: params.observacoes,
        metadata: {
          recompensaId: reward.id,
          recompensaTitulo: reward.titulo,
          valorEstimado: reward.valorEstimado,
        },
      }, tx);

      const transacaoLedgerId = ledgerResult.entry?.id || null;

      // 8. Inserir registro na tabela de resgates
      await tx.insert(schema.resgatesRecompensas).values({
        id: resgateId,
        recompensaId: reward.id,
        recompensaTitulo: reward.titulo,
        alunoId: aidStr,
        alunoNome: params.alunoNome || '',
        alunoCpf: params.alunoCpf || '',
        dataSolicitacao: nowIso,
        status: 'solicitado',
        observacoes: params.observacoes || null,
        xpDebitado: xpRequerido,
        transacaoLedgerId: transacaoLedgerId ? Number(transacaoLedgerId) : null,
        rawResgate,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // 9. Atualizar estoque reservado e disponível na recompensa
      if (estoqueDisp !== null) {
        const novoReservado = (reward.estoqueReservado || 0) + 1;
        const novoDisponivel = Math.max(0, estoqueDisp - 1);
        await tx
          .update(schema.gratificacoesRecompensas)
          .set({
            estoqueReservado: novoReservado,
            estoqueDisponivel: novoDisponivel,
            updatedAt: new Date(),
          })
          .where(eq(schema.gratificacoesRecompensas.id, reward.id));
      }

      // 10. Recalcular saldos atualizados após a transação
      const updatedBalances = await calculateAlunoBalances(aidStr, tx);

      return {
        success: true,
        code: 'RESGATE_SOLICITADO',
        resgateId,
        resgate: rawResgate,
        balances: updatedBalances,
        message: `Resgate da recompensa "${reward.titulo}" solicitado com sucesso!`,
      };
    });
  } catch (err: any) {
    console.error('[GamificationLedger] Erro no processRedemptionRequest:', err);
    return {
      success: false,
      code: 'ERRO_INTERNO',
      error: 'Erro ao processar resgate de recompensa',
      details: err?.message || String(err),
    };
  }
}

/**
 * Transição de status do resgate de recompensa com segurança transacional e estorno contábil.
 */
export async function transitionRedemptionStatus(
  paramsOrId: string | {
    resgateId: string;
    novoStatus: StatusResgate;
    autorId?: string;
    autorNome?: string;
    motivo?: string;
  },
  posNovoStatus?: StatusResgate,
  posAutorId?: string,
  posAutorNome?: string,
  posMotivo?: string
): Promise<TransitionRedemptionResult> {
  if (!isDatabaseUrlConfigured) {
    return {
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      error: 'Banco de dados não configurado',
    };
  }
  if (isD1Driver()) {
    const params = typeof paramsOrId === 'string'
      ? { resgateId: paramsOrId, novoStatus: posNovoStatus as StatusResgate, autorId: posAutorId, autorNome: posAutorNome, motivo: posMotivo }
      : paramsOrId;
    return await transitionRedemptionStatusD1(params, calculateAlunoBalances) as TransitionRedemptionResult;
  }

  const params = typeof paramsOrId === 'string'
    ? {
        resgateId: paramsOrId,
        novoStatus: posNovoStatus as StatusResgate,
        autorId: posAutorId,
        autorNome: posAutorNome,
        motivo: posMotivo,
      }
    : paramsOrId;

  const { resgateId, novoStatus, autorId, autorNome, motivo } = params;

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.resgatesRecompensas)
        .where(eq(schema.resgatesRecompensas.id, resgateId))
        .limit(1)
        .for('update');

      if (!existing) {
        return {
          success: false,
          code: 'RESGATE_NAO_ENCONTRADO',
          error: 'Resgate não encontrado',
        };
      }

      const currentStatus = (existing.status || 'solicitado') as StatusResgate;

      // Idempotência: se o resgate já se encontra no status desejado, retornar sucesso sem refazer efeitos
      if (currentStatus === novoStatus) {
        const currentBalances = await calculateAlunoBalances(existing.alunoId, tx);
        return {
          success: true,
          code: 'STATUS_JA_DEFINIDO',
          resgateId,
          status: currentStatus,
          balances: currentBalances,
          message: `Resgate já se encontra com status "${novoStatus}"`,
        };
      }

      // Máquina de estados: validar transição
      const validTransitions: Record<StatusResgate, StatusResgate[]> = {
        solicitado: ['em_analise', 'aprovado', 'recusado', 'entregue', 'cancelado', 'estornado'],
        em_analise: ['aprovado', 'recusado', 'entregue', 'cancelado', 'estornado'],
        aprovado: ['entregue', 'recusado', 'cancelado', 'estornado'],
        entregue: ['estornado'],
        recusado: [],
        cancelado: [],
        estornado: [],
      };

      if (!validTransitions[currentStatus]?.includes(novoStatus)) {
        return {
          success: false,
          code: 'TRANSICAO_INVALIDA',
          error: `Transição inválida de status "${currentStatus}" para "${novoStatus}"`,
        };
      }

      const isCancelOrEstorno =
        novoStatus === 'cancelado' || novoStatus === 'recusado' || novoStatus === 'estornado';
      const raw = (existing.rawResgate as any) || {};
      const xpDebitado = existing.xpDebitado || raw.xpDebitado || 0;
      const nowIso = new Date().toISOString();

      // Lock do aluno para garantir coerência contábil
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'gamificacao_aluno_' + String(existing.alunoId).trim()}))`);

      // Se for cancelamento ou estorno, devolver XP ao aluno no ledger e liberar estoque
      if (isCancelOrEstorno && xpDebitado > 0) {
        const idempotencyKey = `resg:estorno:${resgateId}`;
        await registerLedgerReversal({
          alunoId: existing.alunoId,
          tipoEventoEstorno: 'ESTORNO_RESGATE',
          categoria: 'resgate',
          deltaXp: Math.abs(xpDebitado),
          natureza: 'ESTORNO_RECOMPENSA',
          idempotencyKey,
          referenciaTipo: 'resgate',
          referenciaId: resgateId,
          transacaoOrigemId: existing.transacaoLedgerId || undefined,
          descricao: `Estorno do resgate "${existing.recompensaTitulo || resgateId}"`,
          autorId,
          autorNome,
          motivo: motivo || 'Cancelamento/estorno administrativo do resgate',
        }, tx);

        // Liberar estoque na recompensa
        if (existing.recompensaId) {
          const rewardRows = await tx
            .select()
            .from(schema.gratificacoesRecompensas)
            .where(
              or(
                eq(schema.gratificacoesRecompensas.id, existing.recompensaId),
                eq(schema.gratificacoesRecompensas.id, existing.recompensaId.replace(/^rew_/, 'rew-')),
                eq(schema.gratificacoesRecompensas.id, existing.recompensaId.replace(/^rew-/, 'rew_'))
              )
            )
            .limit(1)
            .for('update');

          const reward = rewardRows[0];
          if (reward) {
            const wasPending = currentStatus === 'solicitado' || currentStatus === 'em_analise' || currentStatus === 'aprovado';
            const novoReservado = wasPending ? Math.max(0, (reward.estoqueReservado || 1) - 1) : (reward.estoqueReservado || 0);
            const novoDisp =
              reward.estoqueDisponivel !== null && reward.estoqueDisponivel !== undefined
                ? reward.estoqueDisponivel + 1
                : null;
            const novoTotal =
              currentStatus === 'entregue' && reward.estoqueTotal !== null && reward.estoqueTotal !== undefined
                ? reward.estoqueTotal + 1
                : reward.estoqueTotal;

            await tx
              .update(schema.gratificacoesRecompensas)
              .set({
                estoqueReservado: novoReservado,
                estoqueDisponivel: novoDisp,
                ...(novoTotal !== null && novoTotal !== undefined ? { estoqueTotal: novoTotal } : {}),
                updatedAt: new Date(),
              })
              .where(eq(schema.gratificacoesRecompensas.id, reward.id));
          }
        }
      } else if (novoStatus === 'entregue' && currentStatus !== 'entregue') {
        // Ao entregar, reduzir estoque reservado e estoque total
        if (existing.recompensaId) {
          const rewardRows = await tx
            .select()
            .from(schema.gratificacoesRecompensas)
            .where(
              or(
                eq(schema.gratificacoesRecompensas.id, existing.recompensaId),
                eq(schema.gratificacoesRecompensas.id, existing.recompensaId.replace(/^rew_/, 'rew-')),
                eq(schema.gratificacoesRecompensas.id, existing.recompensaId.replace(/^rew-/, 'rew_'))
              )
            )
            .limit(1)
            .for('update');

          const reward = rewardRows[0];
          if (reward) {
            const novoReservado = Math.max(0, (reward.estoqueReservado || 1) - 1);
            const novoTotal =
              reward.estoqueTotal !== null && reward.estoqueTotal !== undefined
                ? Math.max(0, reward.estoqueTotal - 1)
                : null;

            await tx
              .update(schema.gratificacoesRecompensas)
              .set({
                estoqueReservado: novoReservado,
                ...(novoTotal !== null ? { estoqueTotal: novoTotal } : {}),
                updatedAt: new Date(),
              })
              .where(eq(schema.gratificacoesRecompensas.id, reward.id));
          }
        }
      }

      const updatedRaw = {
        ...raw,
        status: novoStatus,
        dataAtendimento: novoStatus === 'entregue' ? nowIso : raw.dataAtendimento,
        atendidoPor: autorNome || raw.atendidoPor,
        motivo: motivo || raw.motivo,
        updatedAt: nowIso,
      };

      await tx
        .update(schema.resgatesRecompensas)
        .set({
          status: novoStatus,
          dataAtendimento: novoStatus === 'entregue' ? nowIso : existing.dataAtendimento,
          atendidoPor: autorNome || existing.atendidoPor,
          motivo: motivo || existing.motivo,
          rawResgate: updatedRaw,
          updatedAt: new Date(),
        })
        .where(eq(schema.resgatesRecompensas.id, resgateId));

      const updatedBalances = await calculateAlunoBalances(existing.alunoId, tx);

      return {
        success: true,
        code: 'STATUS_ATUALIZADO',
        resgateId,
        status: novoStatus,
        balances: updatedBalances,
        message: `Status do resgate atualizado para "${novoStatus}" com sucesso`,
      };
    });
  } catch (err: any) {
    console.error('[GamificationLedger] Erro ao transicionar status de resgate:', err);
    return {
      success: false,
      code: 'ERRO_INTERNO',
      error: 'Erro ao atualizar status do resgate',
      details: err?.message || String(err),
    };
  }
}

/**
 * Reconciliação histórica e auditoria idempotente de todos os dados de gamificação.
 * Analisa:
 * - Checkins confirmados (+50 XP) — preserva 2 treinos no mesmo dia se confirmados!
 * - Faltas justificadas aprovadas (+50 XP)
 * - Medalhas históricas (Ouro +300, Prata +200, Bronze +150)
 * - Conquistas desbloqueadas (XP de cada conquista)
 * - Metas concluídas (XP da meta)
 * - Resgates de recompensas (débitos e estornos)
 */
export async function reconcileGamificationLedger(options?: {
  alunoId?: string;
  dryRun?: boolean;
  authorId?: string;
  authorNome?: string;
}) {
  const isDryRun = options?.dryRun !== false; // Padrão seguro: dryRun = true se não especificado explicitamente
  const targetAlunoId = options?.alunoId ? String(options.alunoId).trim() : null;

  const report = {
    dryRun: isDryRun,
    targetAlunoId,
    timestamp: new Date().toISOString(),
    analisados: {
      checkins: 0,
      justificativas: 0,
      medalhas: 0,
      streaks: 0,
      conquistas: 0,
      metas: 0,
      resgates: 0,
    },
    classificacao: {
      coerentes: 0,
      inconsistentesCorrigiveis: 0,
      ambiguos: 0,
    },
    detalhesInconsistencias: [] as Array<{
      tipo: string;
      id: string;
      alunoId: string;
      motivo: string;
      deltaXp: number;
      idempotencyKey: string;
      acao: string;
    }>,
    acoesExecutadas: {
      lancamentosInseridos: 0,
      falhas: 0,
    },
  };

  if (!isDatabaseUrlConfigured) {
    return {
      success: false,
      error: 'Banco de dados Cloud SQL indisponível para reconciliação',
      report,
    };
  }

  try {
    // 1. Carregar mapeamento de alunos para validação forte de identidade e resolução canônica
    const allAlunos = await db.select().from(schema.alunos);
    const validAlunoIds = new Set(allAlunos.map((a) => String(a.id).trim()));
    const altToCanonicalMap = new Map<string, string>();
    for (const a of allAlunos) {
      const canonicalId = String(a.id).trim();
      if (a.userId && !validAlunoIds.has(String(a.userId).trim())) {
        altToCanonicalMap.set(String(a.userId).trim(), canonicalId);
      }
      const raw = ((a.rawStudent as any) || {}) as any;
      if (raw.usuarioId && !validAlunoIds.has(String(raw.usuarioId).trim())) {
        altToCanonicalMap.set(String(raw.usuarioId).trim(), canonicalId);
      }
      if (raw.userId && !validAlunoIds.has(String(raw.userId).trim())) {
        altToCanonicalMap.set(String(raw.userId).trim(), canonicalId);
      }
      if (raw.uid && !validAlunoIds.has(String(raw.uid).trim())) {
        altToCanonicalMap.set(String(raw.uid).trim(), canonicalId);
      }
    }

    const resolveCanonicalAlunoId = (rawId: string | number | null | undefined): string => {
      const s = String(rawId || '').trim();
      if (!s) return '';
      if (validAlunoIds.has(s)) return s;
      return altToCanonicalMap.get(s) || s;
    };

    // 2. Coletar e reconciliar Checkins confirmados (+50 XP)
    let checkinQuery = db
      .select()
      .from(schema.checkins)
      .where(
        or(
          eq(schema.checkins.status, 'confirmado'),
          eq(schema.checkins.status, 'CONFIRMADO'),
          eq(schema.checkins.status, 'aprovado'),
          eq(schema.checkins.status, 'APROVADO')
        )
      );

    const checkinRows = await checkinQuery;
    for (const c of checkinRows) {
      // Regra permanente: isolamento absoluto Aluno x Professor na tabela compartilhada de checkins
      if (c.tipoCheckin === 'professor' || c.tipoCheckin === 'instrutor') {
        continue;
      }

      const rawAid = String(c.alunoId || '').trim();
      const rawUid = String(c.userId || '').trim();
      const aid = validAlunoIds.has(rawAid)
        ? rawAid
        : (resolveCanonicalAlunoId(rawAid) || resolveCanonicalAlunoId(rawUid) || rawAid || rawUid);

      if (!aid) {
        report.classificacao.ambiguos++;
        continue;
      }
      if (targetAlunoId && aid !== targetAlunoId) {
        continue;
      }
      report.analisados.checkins++;

      // Verificar se é aluno válido no banco
      if (!validAlunoIds.has(aid)) {
        report.classificacao.ambiguos++;
        report.detalhesInconsistencias.push({
          tipo: 'checkin',
          id: String(c.id),
          alunoId: aid,
          motivo: 'Checkin associado a ID de aluno inexistente na tabela alunos',
          deltaXp: 50,
          idempotencyKey: `chk:${c.id}`,
          acao: 'IGNORADO_AMBIGUO',
        });
        continue;
      }

      const idempotencyKey = `chk:${c.id}`;
      const [existingLedger] = await db
        .select()
        .from(schema.xpLedger)
        .where(
          or(
            eq(schema.xpLedger.idempotencyKey, idempotencyKey),
            and(
              eq(schema.xpLedger.alunoId, aid),
              eq(schema.xpLedger.tipoEvento, 'CHECKIN_CONFIRMADO'),
              eq(schema.xpLedger.referenciaId, String(c.id))
            )
          )
        )
        .limit(1);

      if (existingLedger) {
        report.classificacao.coerentes++;
      } else {
        report.classificacao.inconsistentesCorrigiveis++;
        report.detalhesInconsistencias.push({
          tipo: 'checkin',
          id: String(c.id),
          alunoId: aid,
          motivo: 'Checkin confirmado sem lançamento correspondente no ledger',
          deltaXp: 50,
          idempotencyKey,
          acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
        });

        if (!isDryRun) {
          try {
            await registerLedgerEntry({
              alunoId: aid,
              tipoEvento: 'CHECKIN_CONFIRMADO',
              categoria: 'frequencia',
              deltaXp: 50,
              natureza: 'CREDITO_PROGRESSAO',
              idempotencyKey,
              referenciaTipo: 'checkin',
              referenciaId: String(c.id),
              descricao: `Treino confirmado em ${c.dataHora || 'data histórica'}`,
              autorId: options?.authorId,
              autorNome: options?.authorNome || 'Sistema (Reconciliação)',
            });
            report.acoesExecutadas.lancamentosInseridos++;
          } catch (insErr) {
            report.acoesExecutadas.falhas++;
          }
        }
      }
    }

    // 2.1 Reconciliar check-ins confirmados existentes nos cadastros de alunos (rawStudent.checkins)
    for (const a of allAlunos) {
      const aid = String(a.id).trim();
      if (!aid) continue;
      if (targetAlunoId && aid !== targetAlunoId) continue;

      const raw = ((a.rawStudent as any) || {}) as any;
      const checkinDates: string[] = Array.isArray(raw.checkins) ? raw.checkins : [];
      if (checkinDates.length === 0) continue;

      for (const dateStr of checkinDates) {
        if (!dateStr || typeof dateStr !== 'string') continue;
        const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr.split(' ')[0];
        const canonicalChkId = `chk-aluno-${aid}-${cleanDate}`;
        const canonicalIdempotencyKey = `chk:${canonicalChkId}`;

        // Checar se já existe lançamento no ledger para esse treino
        const [existingLedger] = await db
          .select()
          .from(schema.xpLedger)
          .where(
            or(
              eq(schema.xpLedger.idempotencyKey, canonicalIdempotencyKey),
              and(
                eq(schema.xpLedger.alunoId, aid),
                eq(schema.xpLedger.tipoEvento, 'CHECKIN_CONFIRMADO'),
                ilike(schema.xpLedger.descricao, `%${cleanDate}%`)
              )
            )
          )
          .limit(1);

        if (existingLedger) {
          report.classificacao.coerentes++;
        } else {
          report.analisados.checkins++;
          report.classificacao.inconsistentesCorrigiveis++;
          report.detalhesInconsistencias.push({
            tipo: 'checkin',
            id: canonicalChkId,
            alunoId: aid,
            motivo: `Check-in em ${cleanDate} no cadastro do aluno sem lançamento no ledger`,
            deltaXp: 50,
            idempotencyKey: canonicalIdempotencyKey,
            acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
          });

          if (!isDryRun) {
            try {
              // Assegurar registro canônico na tabela checkins
              await db
                .insert(schema.checkins)
                .values({
                  id: canonicalChkId,
                  alunoId: aid,
                  userId: raw.usuarioId ? String(raw.usuarioId) : a.userId,
                  dataHora: `${cleanDate}T12:00:00.000Z`,
                  status: 'confirmado',
                  tipoCheckin: 'aluno',
                  rawCheckin: {
                    id: canonicalChkId,
                    alunoId: aid,
                    data: cleanDate,
                    status: 'confirmado',
                    origem: 'reconciliacao_historica',
                  },
                })
                .onConflictDoNothing();

              await registerLedgerEntry({
                alunoId: aid,
                tipoEvento: 'CHECKIN_CONFIRMADO',
                categoria: 'frequencia',
                deltaXp: 50,
                natureza: 'CREDITO_PROGRESSAO',
                idempotencyKey: canonicalIdempotencyKey,
                referenciaTipo: 'checkin',
                referenciaId: canonicalChkId,
                descricao: `Presença confirmada no treino em ${cleanDate} (histórico)`,
                autorId: options?.authorId,
                autorNome: options?.authorNome || 'Sistema (Reconciliação)',
              });
              report.acoesExecutadas.lancamentosInseridos++;
            } catch (insErr) {
              report.acoesExecutadas.falhas++;
            }
          }
        }
      }
    }

    // 3. Coletar e reconciliar Faltas Justificadas aprovadas (+50 XP)
    const justificativas = await db
      .select()
      .from(schema.justificativasFaltas)
      .where(
        or(
          eq(schema.justificativasFaltas.status, 'aprovada'),
          eq(schema.justificativasFaltas.status, 'APROVADA')
        )
      );

    for (const j of justificativas) {
      const rawAid = String(j.alunoId || '').trim();
      const aid = validAlunoIds.has(rawAid) ? rawAid : (resolveCanonicalAlunoId(rawAid) || rawAid);
      if (!aid) {
        report.classificacao.ambiguos++;
        continue;
      }
      if (targetAlunoId && aid !== targetAlunoId) {
        continue;
      }
      report.analisados.justificativas++;

      const idempotencyKey = `just:${j.id}`;
      const [existingLedger] = await db
        .select()
        .from(schema.xpLedger)
        .where(
          or(
            eq(schema.xpLedger.idempotencyKey, idempotencyKey),
            and(
              eq(schema.xpLedger.alunoId, aid),
              eq(schema.xpLedger.tipoEvento, 'FALTA_JUSTIFICADA_APROVADA'),
              eq(schema.xpLedger.referenciaId, String(j.id))
            )
          )
        )
        .limit(1);

      if (existingLedger) {
        report.classificacao.coerentes++;
      } else {
        report.classificacao.inconsistentesCorrigiveis++;
        report.detalhesInconsistencias.push({
          tipo: 'justificativa',
          id: String(j.id),
          alunoId: aid,
          motivo: 'Falta justificada aprovada sem lançamento no ledger',
          deltaXp: 50,
          idempotencyKey,
          acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
        });

        if (!isDryRun) {
          try {
            await registerLedgerEntry({
              alunoId: aid,
              tipoEvento: 'FALTA_JUSTIFICADA_APROVADA',
              categoria: 'frequencia',
              deltaXp: 50,
              natureza: 'CREDITO_PROGRESSAO',
              idempotencyKey,
              referenciaTipo: 'justificativa',
              referenciaId: String(j.id),
              descricao: `Presença homologada por falta justificada aprovada em ${j.dataFalta || 'data registrada'}`,
              autorId: options?.authorId,
              autorNome: options?.authorNome || 'Sistema (Reconciliação)',
            });
            report.acoesExecutadas.lancamentosInseridos++;
          } catch (insErr) {
            report.acoesExecutadas.falhas++;
          }
        }
      }
    }

    // 3.1 Coletar e reconciliar Faltas Oficializadas / Rejeitadas (-100 XP)
    const faltasRejeitadas = await db
      .select()
      .from(schema.justificativasFaltas)
      .where(
        or(
          eq(schema.justificativasFaltas.status, 'rejeitada'),
          eq(schema.justificativasFaltas.status, 'REJEITADA')
        )
      );

    for (const f of faltasRejeitadas) {
      const rawAid = String(f.alunoId || '').trim();
      const aid = validAlunoIds.has(rawAid) ? rawAid : (resolveCanonicalAlunoId(rawAid) || rawAid);
      if (!aid) {
        report.classificacao.ambiguos++;
        continue;
      }
      if (targetAlunoId && aid !== targetAlunoId) {
        continue;
      }
      report.analisados.justificativas++;

      const cleanData = f.dataFalta ? String(f.dataFalta).trim() : String(f.id);
      const idempotencyKey = `penalidade_falta:${aid}:${cleanData}`;
      const [existingLedger] = await db
        .select()
        .from(schema.xpLedger)
        .where(
          or(
            eq(schema.xpLedger.idempotencyKey, idempotencyKey),
            and(
              eq(schema.xpLedger.alunoId, aid),
              eq(schema.xpLedger.tipoEvento, 'PENALIDADE_FALTA'),
              eq(schema.xpLedger.referenciaId, String(f.id))
            )
          )
        )
        .limit(1);

      if (existingLedger) {
        report.classificacao.coerentes++;
      } else {
        report.classificacao.inconsistentesCorrigiveis++;
        report.detalhesInconsistencias.push({
          tipo: 'penalidade_falta',
          id: String(f.id),
          alunoId: aid,
          motivo: 'Falta oficializada sem penalidade de -100 XP registrada no ledger',
          deltaXp: -100,
          idempotencyKey,
          acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
        });

        if (!isDryRun) {
          try {
            await registerPenalidadeFaltaLedger(
              aid,
              String(f.id),
              f.dataFalta || undefined,
              {
                autorId: options?.authorId,
                autorNome: options?.authorNome || 'Sistema (Reconciliação)',
                motivo: f.motivo || 'Falta oficializada sem justificativa',
              }
            );
            report.acoesExecutadas.lancamentosInseridos++;
          } catch (insErr) {
            report.acoesExecutadas.falhas++;
          }
        }
      }
    }

    // 4. Coletar e reconciliar Medalhas Históricas (+300 / +200 / +150 XP)
    const medalhas = await db.select().from(schema.historicoMedalhas);
    for (const m of medalhas) {
      const rawAid = String(m.alunoId || '').trim();
      const aid = validAlunoIds.has(rawAid) ? rawAid : (resolveCanonicalAlunoId(rawAid) || rawAid);
      if (!aid) {
        report.classificacao.ambiguos++;
        continue;
      }
      if (targetAlunoId && aid !== targetAlunoId) {
        continue;
      }

      // Medalhas revogadas não devem receber crédito no ledger
      if (m.status === 'revogada' || m.revogadoEm !== null) {
        continue;
      }

      report.analisados.medalhas++;

      const tipoStr = String(m.tipo || 'ouro').toLowerCase();
      const deltaXp =
        m.pontosXP ||
        (tipoStr === 'ouro' ? 300 : tipoStr === 'prata' ? 200 : 150);

      const tipoEvento: TipoEventoGamificacao =
        tipoStr === 'ouro'
          ? 'MEDALHA_OURO'
          : tipoStr === 'prata'
          ? 'MEDALHA_PRATA'
          : 'MEDALHA_BRONZE';

      const canonicalKey = `medalha:${aid}:${m.id}`;
      const altKey = `med:${m.id}`;
      const whereConditions = [
        eq(schema.xpLedger.idempotencyKey, canonicalKey),
        eq(schema.xpLedger.idempotencyKey, altKey),
      ];
      if (m.transacaoLedgerId) {
        whereConditions.push(eq(schema.xpLedger.id, m.transacaoLedgerId));
      }

      const [existingLedger] = await db
        .select()
        .from(schema.xpLedger)
        .where(or(...whereConditions))
        .limit(1);

      if (existingLedger) {
        report.classificacao.coerentes++;
      } else {
        report.classificacao.inconsistentesCorrigiveis++;
        report.detalhesInconsistencias.push({
          tipo: 'medalha',
          id: String(m.id),
          alunoId: aid,
          motivo: `Medalha de ${tipoStr} sem lançamento no ledger`,
          deltaXp,
          idempotencyKey: canonicalKey,
          acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
        });

        if (!isDryRun) {
          try {
            await registerLedgerEntry({
              alunoId: aid,
              tipoEvento,
              categoria: 'competicao',
              deltaXp,
              natureza: 'CREDITO_PROGRESSAO',
              idempotencyKey: canonicalKey,
              referenciaTipo: 'historico_medalha',
              referenciaId: String(m.id),
              descricao: `Medalha de ${tipoStr.toUpperCase()} conquistada em ${m.evento}`,
              autorId: options?.authorId,
              autorNome: m.concedidoPor || options?.authorNome || 'Sistema (Reconciliação)',
            });
            report.acoesExecutadas.lancamentosInseridos++;
          } catch (insErr) {
            report.acoesExecutadas.falhas++;
          }
        }
      }
    }

    // 4.5 Coletar e reconciliar Semanas Ativas de Treino (Streak Semanal: >= 2 treinos válidos na semana -> +25 XP)
    // União deduplicada de check-ins confirmados e faltas justificadas aprovadas
    for (const a of allAlunos) {
      const aid = String(a.id).trim();
      if (!aid) continue;
      if (targetAlunoId && aid !== targetAlunoId) continue;

      const candidateIds = new Set<string>([aid]);
      if (a.userId) candidateIds.add(String(a.userId).trim());
      const raw = ((a.rawStudent as any) || {}) as any;
      if (raw.usuarioId) candidateIds.add(String(raw.usuarioId).trim());
      if (raw.userId) candidateIds.add(String(raw.userId).trim());
      if (raw.uid) candidateIds.add(String(raw.uid).trim());
      const idsList = Array.from(candidateIds);

      // Check-ins confirmados
      const sCheckins = checkinRows.filter((c: any) => {
        const cAid = String(c.alunoId || '').trim();
        const cUid = String(c.userId || '').trim();
        if (cAid && validAlunoIds.has(cAid)) {
          return cAid === aid;
        }
        const mappedId = resolveCanonicalAlunoId(cAid) || resolveCanonicalAlunoId(cUid);
        return mappedId === aid;
      });

      // Justificativas aprovadas
      const sJusts = justificativas.filter((j: any) => {
        const jAid = String(j.alunoId || '').trim();
        if (jAid && validAlunoIds.has(jAid)) {
          return jAid === aid;
        }
        return resolveCanonicalAlunoId(jAid) === aid;
      });

      // Extrair datas únicas
      const uniqueDates = new Set<string>();
      for (const c of sCheckins) {
        const rawC = (c.rawCheckin as any) || {};
        const d = c.dataHora || rawC.dataHora || rawC.data || (c as any).data || '';
        if (d) {
          const cleanDate = (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) uniqueDates.add(cleanDate);
        }
      }
      for (const j of sJusts) {
        const rawJ = (j.rawJustificativa as any) || {};
        const d = j.dataFalta || rawJ.dataFalta || rawJ.data || '';
        if (d) {
          const cleanDate = (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) uniqueDates.add(cleanDate);
        }
      }
      if (Array.isArray(raw.checkins)) {
        for (const cd of raw.checkins) {
          if (typeof cd === 'string') {
            const cleanDate = (cd.includes('T') ? cd.split('T')[0] : cd.split(' ')[0]).trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) uniqueDates.add(cleanDate);
          }
        }
      }

      // Agrupar por semana ISO
      const weeksMap: Record<string, number> = {};
      for (const d of uniqueDates) {
        const w = getIsoWeekKey(d);
        weeksMap[w] = (weeksMap[w] || 0) + 1;
      }

      for (const [weekKey, count] of Object.entries(weeksMap)) {
        if (count >= 2) {
          report.analisados.streaks++;
          const idempotencyKey = `streak:${aid}:${weekKey}`;
          const [existingLedger] = await db
            .select()
            .from(schema.xpLedger)
            .where(
              or(
                eq(schema.xpLedger.idempotencyKey, idempotencyKey),
                and(
                  eq(schema.xpLedger.alunoId, aid),
                  eq(schema.xpLedger.tipoEvento, 'STREAK_SEMANAL_BONUS'),
                  eq(schema.xpLedger.referenciaId, weekKey)
                )
              )
            )
            .limit(1);

          if (existingLedger) {
            report.classificacao.coerentes++;
          } else {
            report.classificacao.inconsistentesCorrigiveis++;
            report.detalhesInconsistencias.push({
              tipo: 'streak',
              id: weekKey,
              alunoId: aid,
              motivo: `Semana ativa ${weekKey} com ${count} treinos sem bônus no ledger`,
              deltaXp: 25,
              idempotencyKey,
              acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
            });

            if (!isDryRun) {
              try {
                await registerLedgerEntry({
                  alunoId: aid,
                  tipoEvento: 'STREAK_SEMANAL_BONUS',
                  categoria: 'frequencia',
                  deltaXp: 25,
                  natureza: 'CREDITO_PROGRESSAO',
                  idempotencyKey,
                  referenciaTipo: 'streak',
                  referenciaId: weekKey,
                  descricao: `Bônus de semana ativa concluída (+${count} treinos em ${weekKey})`,
                  autorId: options?.authorId,
                  autorNome: options?.authorNome || 'Sistema (Reconciliação)',
                });
                report.acoesExecutadas.lancamentosInseridos++;
              } catch (insErr) {
                report.acoesExecutadas.falhas++;
              }
            }
          }
        }
      }
    }

    // 5. Coletar e reconciliar Conquistas Desbloqueadas (Fonte Oficial: conquistas_alunos)
    let achievements = await db.select().from(schema.conquistasAlunos);
    // Fallback para tabela legada se conquistas_alunos ainda não tiver registros
    if (achievements.length === 0) {
      try {
        const legacyAchs = await db.select().from(schema.studentAchievements);
        achievements = legacyAchs.map((leg) => {
          const raw = (leg.rawAchievement as any) || {};
          const achId = raw.id || leg.id.replace(`${leg.alunoId}_`, '');
          return {
            id: `achiv_${leg.alunoId}_${achId}`,
            alunoId: leg.alunoId,
            alunoNome: raw.alunoNome || null,
            conquistaId: achId,
            titulo: raw.titulo || achId,
            descricao: raw.descricao || null,
            categoria: raw.categoria || 'frequencia',
            icone: raw.icone || 'award',
            raridade: raw.raridade || 'comum',
            badgeCor: raw.badgeCor || 'blue',
            progressoAtual: Number(raw.progressoAtual) || 0,
            progressoTotal: Number(raw.progressoTotal) || 1,
            status: raw.status || (raw.desbloqueado ? 'desbloqueada' : 'bloqueada'),
            desbloqueado: Boolean(raw.desbloqueado),
            recompensaXp: Number(raw.pontosXP) || 100,
            pontosXp: Number(raw.pontosXP) || 100,
            dataDesbloqueio: raw.dataDesbloqueio || null,
            origem: raw.origem || 'automatica',
            automatica: raw.automatica !== false,
            transacaoLedgerId: raw.transacaoLedgerId || null,
            ultimoEstornoLedgerId: raw.ultimoEstornoLedgerId || null,
            revogada: Boolean(raw.revogada || raw.status === 'revogada'),
            motivoRevogacao: raw.motivoRevogacao || null,
            rawAchievement: raw,
            createdAt: new Date(),
            updatedAt: new Date(),
          } as any;
        });
      } catch (legErr) {
        console.warn('[Reconcile] Aviso ao carregar conquistas legadas:', legErr);
      }
    }

    for (const ach of achievements) {
      const rawAid = String(ach.alunoId || '').trim();
      const aid = validAlunoIds.has(rawAid) ? rawAid : (resolveCanonicalAlunoId(rawAid) || rawAid);
      if (!aid) {
        report.classificacao.ambiguos++;
        continue;
      }
      if (targetAlunoId && aid !== targetAlunoId) {
        continue;
      }

      // Só reconcilia créditos de conquistas desbloqueadas e não revogadas
      if (!ach.desbloqueado || ach.revogada || ach.status === 'revogada') {
        continue;
      }

      report.analisados.conquistas++;

      const achKey = ach.conquistaId || (ach.rawAchievement as any)?.id || ach.id;
      const pontosXP = Number(ach.pontosXp || (ach.rawAchievement as any)?.pontosXP) || 100;
      const canonicalKey = `conquista:${aid}:${achKey}`;
      const legacyKey = `achiv:${aid}:${achKey}`;

      // Verificar tanto a chave canônica quanto a chave legada
      const existingLedgerRows = await db
        .select()
        .from(schema.xpLedger)
        .where(
          or(
            eq(schema.xpLedger.idempotencyKey, canonicalKey),
            eq(schema.xpLedger.idempotencyKey, legacyKey)
          )
        )
        .limit(1);

      const existingLedger = existingLedgerRows[0];

      if (existingLedger) {
        report.classificacao.coerentes++;
        // Assegurar que o ID da transação está gravado
        if (!ach.transacaoLedgerId && !isDryRun) {
          try {
            await db
              .update(schema.conquistasAlunos)
              .set({ transacaoLedgerId: existingLedger.id })
              .where(eq(schema.conquistasAlunos.id, ach.id));
          } catch (_) {}
        }
      } else {
        report.classificacao.inconsistentesCorrigiveis++;
        report.detalhesInconsistencias.push({
          tipo: 'conquista',
          id: String(ach.id),
          alunoId: aid,
          motivo: `Conquista "${ach.titulo || achKey}" desbloqueada sem lançamento no ledger`,
          deltaXp: pontosXP,
          idempotencyKey: canonicalKey,
          acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
        });

        if (!isDryRun) {
          try {
            const lRes = await registerLedgerEntry({
              alunoId: aid,
              tipoEvento: 'CONQUISTA_DESBLOQUEADA',
              categoria: 'conquista',
              deltaXp: pontosXP,
              natureza: 'CREDITO_PROGRESSAO',
              idempotencyKey: canonicalKey,
              referenciaTipo: 'conquista',
              referenciaId: String(achKey),
              descricao: `Conquista desbloqueada: ${ach.titulo || achKey}`,
              autorId: options?.authorId,
              autorNome: options?.authorNome || 'Sistema (Reconciliação)',
            });

            if (lRes?.entry) {
              await db
                .update(schema.conquistasAlunos)
                .set({ transacaoLedgerId: lRes.entry.id })
                .where(eq(schema.conquistasAlunos.id, ach.id));
            }
            report.acoesExecutadas.lancamentosInseridos++;
          } catch (insErr) {
            report.acoesExecutadas.falhas++;
          }
        }
      }
    }

    // 6. Coletar e reconciliar Metas Concluídas (Fonte Oficial: metas_alunos)
    const goals = await db
      .select()
      .from(schema.metasAlunos);

    for (const g of goals) {
      const aid = String(g.alunoId || '').trim();
      if (!aid) {
        report.classificacao.ambiguos++;
        continue;
      }
      if (targetAlunoId && aid !== targetAlunoId) {
        continue;
      }
      report.analisados.metas++;

      if (g.status === 'concluida' && !g.arquivada) {
        const goalId = g.id;
        const pontosXP = Number(g.recompensaXp) || 100;
        const ciclo = g.cicloPeriodo || 'geral';
        const idempotencyKey = `goal:${aid}:${goalId}:${ciclo}`;
        const legacyKey = `goal:${goalId}:${g.dataConclusao || 'concluida'}`;

        const existingLedgerRows = await db
          .select()
          .from(schema.xpLedger)
          .where(
            or(
              eq(schema.xpLedger.idempotencyKey, idempotencyKey),
              eq(schema.xpLedger.idempotencyKey, legacyKey)
            )
          )
          .limit(1);

        const existingLedger = existingLedgerRows[0];

        if (existingLedger) {
          report.classificacao.coerentes++;
          // Garantir que a meta possui transacaoLedgerId vinculado
          if (!g.transacaoLedgerId && existingLedger.id) {
            if (!isDryRun) {
              await db.update(schema.metasAlunos)
                .set({ transacaoLedgerId: existingLedger.id })
                .where(eq(schema.metasAlunos.id, g.id));
            }
          }
        } else {
          report.classificacao.inconsistentesCorrigiveis++;
          report.detalhesInconsistencias.push({
            tipo: 'meta',
            id: String(g.id),
            alunoId: aid,
            motivo: `Meta concluída "${g.titulo || goalId}" (${ciclo}) sem lançamento no ledger`,
            deltaXp: pontosXP,
            idempotencyKey,
            acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
          });

          if (!isDryRun) {
            try {
              const res = await registerLedgerEntry({
                alunoId: aid,
                tipoEvento: 'META_CONCLUIDA',
                categoria: 'meta',
                deltaXp: pontosXP,
                natureza: 'CREDITO_PROGRESSAO',
                idempotencyKey,
                referenciaTipo: 'meta',
                referenciaId: `${goalId}:${ciclo}`,
                descricao: `Meta concluída: ${g.titulo || goalId} (${ciclo})`,
                autorId: options?.authorId,
                autorNome: options?.authorNome || 'Sistema (Reconciliação)',
              });

              await db.update(schema.metasAlunos)
                .set({ transacaoLedgerId: res.entry.id })
                .where(eq(schema.metasAlunos.id, g.id));

              report.acoesExecutadas.lancamentosInseridos++;
            } catch (insErr) {
              report.acoesExecutadas.falhas++;
            }
          }
        }
      }
    }

    // 7. Coletar e reconciliar Resgates existentes
    const resgates = await db.select().from(schema.resgatesRecompensas);
    for (const resg of resgates) {
      const aid = String(resg.alunoId || '').trim();
      if (!aid) {
        report.classificacao.ambiguos++;
        continue;
      }
      if (targetAlunoId && aid !== targetAlunoId) {
        continue;
      }
      report.analisados.resgates++;

      const xpDeb = resg.xpDebitado || (resg.rawResgate as any)?.xpDebitado || 0;
      if (xpDeb > 0) {
        const idempotencyKey = `resg:debito:${resg.id}`;
        const [existingLedger] = await db
          .select()
          .from(schema.xpLedger)
          .where(eq(schema.xpLedger.idempotencyKey, idempotencyKey))
          .limit(1);

        if (existingLedger) {
          report.classificacao.coerentes++;
        } else {
          report.classificacao.inconsistentesCorrigiveis++;
          report.detalhesInconsistencias.push({
            tipo: 'resgate',
            id: String(resg.id),
            alunoId: aid,
            motivo: `Resgate "${resg.recompensaTitulo}" sem lançamento de débito no ledger`,
            deltaXp: -xpDeb,
            idempotencyKey,
            acao: isDryRun ? 'SIMULADO_INSERCAO' : 'EXECUTAR_INSERCAO',
          });

          if (!isDryRun) {
            try {
              await registerLedgerEntry({
                alunoId: aid,
                tipoEvento: 'RESGATE_RECOMPENSA',
                categoria: 'resgate',
                deltaXp: -Math.abs(xpDeb),
                natureza: 'DEBITO_RECOMPENSA',
                idempotencyKey,
                referenciaTipo: 'resgate',
                referenciaId: String(resg.id),
                descricao: `Resgate da recompensa "${resg.recompensaTitulo}"`,
                autorId: options?.authorId,
                autorNome: options?.authorNome || 'Sistema (Reconciliação)',
              });
              report.acoesExecutadas.lancamentosInseridos++;
            } catch (insErr) {
              report.acoesExecutadas.falhas++;
            }
          }
        }
      }
    }

    return {
      success: true,
      report,
    };
  } catch (err: any) {
    console.error('[GamificationLedger] Erro durante reconciliação histórica:', err);
    return {
      success: false,
      error: 'Erro durante execução da reconciliação histórica',
      details: err?.message || String(err),
      report,
    };
  }
}

/**
 * Retorna o identificador ISO da semana (ex: "2026-W11") para controle de ciclo e streak.
 */
export function getIsoWeekKey(dateInput: Date | string = new Date()): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput.includes('T') ? dateInput : `${dateInput}T12:00:00Z`) : new Date(dateInput);
  const target = new Date(d.valueOf());
  const dayNr = (d.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay()) + 7) % 7);
  }
  const weekNumber = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  return `${target.getUTCFullYear()}-W${String(weekNumber).padStart(2, '0')}`;
}

/**
 * Avalia a semana ativa do aluno e concede o bônus semanal de +25 XP
 * se o aluno atingiu o requisito oficial de no mínimo 2 treinos confirmados válidos naquela semana.
 * Considera a união deduplicada de check-ins confirmados e faltas justificadas aprovadas.
 * Idempotente via chave: streak:${alunoId}:${weekKey}
 */
export async function evaluateAndAwardWeeklyStreakBonus(
  alunoId: string | number,
  eventDate?: string | Date,
  dbClient: any = db
): Promise<{ awarded: boolean; weekKey: string; count: number; ledgerResult?: any }> {
  const cleanAlunoId = String(alunoId).trim();
  const weekKey = getIsoWeekKey(eventDate || new Date());

  // Resolver aluno e IDs alternativos
  const [alunoRow] = await dbClient
    .select()
    .from(schema.alunos)
    .where(or(eq(schema.alunos.id, cleanAlunoId), eq(schema.alunos.userId, cleanAlunoId)))
    .limit(1);

  const canonicalAlunoId = alunoRow?.id ? String(alunoRow.id).trim() : cleanAlunoId;
  const idempotencyKey = `streak:${canonicalAlunoId}:${weekKey}`;

  // Verificar se o bônus já foi concedido para esta semana
  const [existing] = await dbClient
    .select()
    .from(schema.xpLedger)
    .where(
      or(
        eq(schema.xpLedger.idempotencyKey, idempotencyKey),
        eq(schema.xpLedger.idempotencyKey, `streak:${cleanAlunoId}:${weekKey}`),
        and(
          eq(schema.xpLedger.alunoId, canonicalAlunoId),
          eq(schema.xpLedger.tipoEvento, 'STREAK_SEMANAL_BONUS'),
          eq(schema.xpLedger.referenciaId, weekKey)
        )
      )
    )
    .limit(1);

  if (existing) {
    return { awarded: false, weekKey, count: 2, ledgerResult: existing };
  }

  const candidateIds = new Set<string>([cleanAlunoId, canonicalAlunoId]);
  if (alunoRow?.userId) candidateIds.add(String(alunoRow.userId).trim());
  const rawStudent = (alunoRow?.rawStudent as any) || {};
  if (rawStudent.usuarioId) candidateIds.add(String(rawStudent.usuarioId).trim());
  if (rawStudent.userId) candidateIds.add(String(rawStudent.userId).trim());
  if (rawStudent.uid) candidateIds.add(String(rawStudent.uid).trim());
  const idsList = Array.from(candidateIds);

  // Contar treinos confirmados válidos nesta semana (checkins + faltas justificadas aprovadas)
  const allCheckins = await dbClient
    .select()
    .from(schema.checkins)
    .where(
      and(
        inArray(schema.checkins.alunoId, idsList),
        sql`status IN ('confirmado', 'confirmada')`,
        or(eq(schema.checkins.tipoCheckin, 'aluno'), isNull(schema.checkins.tipoCheckin))
      )
    );

  const allJusts = await dbClient
    .select()
    .from(schema.justificativasFaltas)
    .where(
      and(
        inArray(schema.justificativasFaltas.alunoId, idsList),
        sql`LOWER(status) = 'aprovada'`
      )
    );

  const uniqueDatesInWeek = new Set<string>();

  for (const c of allCheckins) {
    const rawC = (c.rawCheckin as any) || {};
    const d = c.dataHora || rawC.dataHora || rawC.data || (c as any).data || '';
    if (d) {
      const cleanDate = (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) && getIsoWeekKey(cleanDate) === weekKey) {
        uniqueDatesInWeek.add(cleanDate);
      }
    }
  }

  for (const j of allJusts) {
    const rawJ = (j.rawJustificativa as any) || {};
    const d = j.dataFalta || rawJ.dataFalta || rawJ.data || '';
    if (d) {
      const cleanDate = (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) && getIsoWeekKey(cleanDate) === weekKey) {
        uniqueDatesInWeek.add(cleanDate);
      }
    }
  }

  if (Array.isArray(rawStudent.checkins)) {
    for (const cd of rawStudent.checkins) {
      if (typeof cd === 'string') {
        const cleanDate = (cd.includes('T') ? cd.split('T')[0] : cd.split(' ')[0]).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) && getIsoWeekKey(cleanDate) === weekKey) {
          uniqueDatesInWeek.add(cleanDate);
        }
      }
    }
  }

  const count = uniqueDatesInWeek.size;
  if (count >= 2) {
    const ledgerResult = await registerLedgerEntry({
      alunoId: canonicalAlunoId,
      tipoEvento: 'STREAK_SEMANAL_BONUS',
      categoria: 'frequencia',
      deltaXp: 25,
      natureza: 'CREDITO_PROGRESSAO',
      idempotencyKey,
      referenciaTipo: 'streak',
      referenciaId: weekKey,
      descricao: `Bônus de semana ativa concluída (+${count} treinos em ${weekKey})`,
    }, dbClient);

    return { awarded: true, weekKey, count, ledgerResult };
  }

  return { awarded: false, weekKey, count };
}

/**
 * Registra a graduação efetiva de faixa (+300 XP) no Ledger.
 * Idempotente por chave única: graduacao:${alunoId}:${faixa} ou graduacao:${id}
 */
export async function registerGraduacaoLedger(
  alunoId: string | number,
  faixa: string,
  options?: { id?: string; autorId?: string; autorNome?: string; data?: string },
  dbClient: any = db
) {
  const cleanAlunoId = String(alunoId).trim();
  const cleanFaixa = String(faixa || 'Faixa').trim();
  const normalizedFaixa = cleanFaixa.toLowerCase().replace(/\s+/g, '-');
  const idempotencyKey = options?.id ? `graduacao:${options.id}` : `graduacao:${cleanAlunoId}:${normalizedFaixa}`;

  return registerLedgerEntry({
    alunoId: cleanAlunoId,
    tipoEvento: 'GRADUACAO_FAIXA',
    categoria: 'graduacao',
    deltaXp: 300,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey,
    referenciaTipo: 'graduacao',
    referenciaId: options?.id || cleanFaixa,
    descricao: `Graduação oficial: ${cleanFaixa}`,
    autorId: options?.autorId,
    autorNome: options?.autorNome || 'Mestre/Professor',
    metadata: { faixa: cleanFaixa, data: options?.data || new Date().toISOString() },
  }, dbClient);
}

/**
 * Registra a promoção de grau (+150 XP) no Ledger.
 * Idempotente por chave única: promocao:${alunoId}:${faixa}-${graus} ou promocao:${id}
 */
export async function registerPromocaoLedger(
  alunoId: string | number,
  graus: number | string,
  faixa?: string,
  options?: { id?: string; autorId?: string; autorNome?: string },
  dbClient: any = db
) {
  const cleanAlunoId = String(alunoId).trim();
  const cleanFaixa = (faixa || '').trim().toLowerCase().replace(/\s+/g, '-');
  const idempotencyKey = options?.id
    ? `promocao:${options.id}`
    : `promocao:${cleanAlunoId}:${cleanFaixa ? cleanFaixa + '-' : ''}grau-${graus}`;

  return registerLedgerEntry({
    alunoId: cleanAlunoId,
    tipoEvento: 'PROMOCAO_GRAU',
    categoria: 'graduacao',
    deltaXp: 150,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey,
    referenciaTipo: 'promocao',
    referenciaId: options?.id || String(graus),
    descricao: `Promoção: ${graus}º Grau${faixa ? ` na ${faixa}` : ''}`,
    autorId: options?.autorId,
    autorNome: options?.autorNome || 'Professor',
    metadata: { graus, faixa },
  }, dbClient);
}

/**
 * Estorna uma graduação ou promoção desfeita/excluída no Ledger.
 */
export async function registerEstornoGraduacaoLedger(
  alunoId: string | number,
  refId: string,
  deltaXp: number = 300,
  motivo?: string,
  options?: { autorId?: string; autorNome?: string },
  dbClient: any = db
) {
  const cleanAlunoId = String(alunoId).trim();
  const idempotencyKey = `graduacao:estorno:${cleanAlunoId}:${refId}`;

  return registerLedgerReversal({
    alunoId: cleanAlunoId,
    tipoEventoEstorno: 'ESTORNO_GRADUACAO',
    categoria: 'graduacao',
    deltaXp: -Math.abs(deltaXp),
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey,
    referenciaTipo: 'graduacao',
    referenciaId: refId,
    descricao: `Estorno de graduação/promoção (${refId})`,
    motivo: motivo || 'Graduação/Promoção revertida pela administração',
    autorId: options?.autorId,
    autorNome: options?.autorNome || 'Admin',
  }, dbClient);
}

/**
 * Registra a penalidade contábil de -100 XP por falta oficializada de forma idempotente e segura.
 * Aplica-se a qualquer falta com status 'rejeitada' (prazo expirado, ignorada pelo aluno ou rejeitada por professor/admin).
 */
export async function registerPenalidadeFaltaLedger(
  alunoId: string | number,
  justificativaId: string,
  dataFalta?: string,
  options?: {
    autorId?: string;
    autorNome?: string;
    motivo?: string;
  },
  dbClient: any = db
) {
  const cleanAlunoId = String(alunoId).trim();
  const cleanJustId = String(justificativaId).trim();
  const cleanData = dataFalta ? String(dataFalta).trim() : cleanJustId;
  const idempotencyKey = `penalidade_falta:${cleanAlunoId}:${cleanData}`;

  return registerLedgerEntry({
    alunoId: cleanAlunoId,
    tipoEvento: 'PENALIDADE_FALTA',
    categoria: 'frequencia',
    deltaXp: -100,
    natureza: 'DEBITO_PROGRESSAO',
    idempotencyKey,
    referenciaTipo: 'justificativa',
    referenciaId: cleanJustId,
    descricao: `Penalidade por falta não justificada — Aula de ${dataFalta || 'data registrada'}`,
    autorId: options?.autorId,
    autorNome: options?.autorNome || 'Sistema Oficial',
    motivo: options?.motivo || 'Falta oficializada sem justificativa regulamentar',
    metadata: {
      afetaProgressao: true,
      tipoPenalidade: 'falta_oficializada',
      dataFalta,
      justificativaId: cleanJustId,
    },
  }, dbClient);
}

/**
 * Sincroniza em lote todas as faltas oficializadas (status = 'rejeitada') que ainda não possuem
 * débito de -100 XP registrado no ledger contábil.
 * Execução idempotente, segura e de alta performance.
 */
export async function syncUnpenalizedAbsencesToLedger(options?: {
  authorId?: string;
  authorNome?: string;
}): Promise<{
  analisados: number;
  penalidadesInseridas: number;
  jaEstavamCoerentes: number;
  falhas: number;
}> {
  if (!isDatabaseUrlConfigured) {
    return { analisados: 0, penalidadesInseridas: 0, jaEstavamCoerentes: 0, falhas: 0 };
  }

  try {
    // 1. Buscar todas as faltas rejeitadas/oficializadas
    const faltasRejeitadas = await db
      .select({
        id: schema.justificativasFaltas.id,
        alunoId: schema.justificativasFaltas.alunoId,
        dataFalta: schema.justificativasFaltas.dataFalta,
        motivo: schema.justificativasFaltas.motivo,
      })
      .from(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.status, 'rejeitada'));

    if (faltasRejeitadas.length === 0) {
      return { analisados: 0, penalidadesInseridas: 0, jaEstavamCoerentes: 0, falhas: 0 };
    }

    // 2. Mapear penalidades existentes no ledger
    const existingPenalties = await db
      .select({
        idempotencyKey: schema.xpLedger.idempotencyKey,
        referenciaId: schema.xpLedger.referenciaId,
      })
      .from(schema.xpLedger)
      .where(eq(schema.xpLedger.tipoEvento, 'PENALIDADE_FALTA'));

    const existingKeys = new Set<string>();
    const existingRefIds = new Set<string>();
    for (const p of existingPenalties) {
      if (p.idempotencyKey) existingKeys.add(p.idempotencyKey);
      if (p.referenciaId) existingRefIds.add(p.referenciaId);
    }

    let penalidadesInseridas = 0;
    let jaEstavamCoerentes = 0;
    let falhas = 0;

    for (const f of faltasRejeitadas) {
      const aid = String(f.alunoId || '').trim();
      if (!aid) continue;

      const cleanData = f.dataFalta ? String(f.dataFalta).trim() : String(f.id);
      const idempotencyKey = `penalidade_falta:${aid}:${cleanData}`;

      if (existingKeys.has(idempotencyKey) || (f.id && existingRefIds.has(String(f.id)))) {
        jaEstavamCoerentes++;
        continue;
      }

      try {
        await registerPenalidadeFaltaLedger(
          aid,
          String(f.id),
          f.dataFalta || undefined,
          {
            autorId: options?.authorId || 'system_auto_sync',
            autorNome: options?.authorNome || 'Sistema (Sincronização Automática)',
            motivo: f.motivo || 'Falta oficializada sem justificativa regulamentar',
          }
        );
        penalidadesInseridas++;
        existingKeys.add(idempotencyKey);
        if (f.id) existingRefIds.add(String(f.id));
      } catch (err) {
        falhas++;
        console.warn(`[Sync Absences Ledger] Falha ao penalizar falta ${f.id}:`, err);
      }
    }

    if (penalidadesInseridas > 0) {
      console.log(`[Sync Absences Ledger] Sincronizadas ${penalidadesInseridas} faltas pendentes com débito de -100 XP.`);
    }

    return {
      analisados: faltasRejeitadas.length,
      penalidadesInseridas,
      jaEstavamCoerentes,
      falhas,
    };
  } catch (err) {
    console.error('[Sync Absences Ledger] Erro crítico na sincronização:', err);
    return { analisados: 0, penalidadesInseridas: 0, jaEstavamCoerentes: 0, falhas: 1 };
  }
}


/**
 * Registra o estorno da penalidade de -100 XP quando uma falta é revertida pelo Administrador (crédito de +100 XP).
 */
export async function registerEstornoPenalidadeFaltaLedger(
  alunoId: string | number,
  justificativaId: string,
  dataFalta?: string,
  options?: {
    autorId?: string;
    autorNome?: string;
    motivo?: string;
    transacaoOrigemId?: number;
  },
  dbClient: any = db
) {
  const cleanAlunoId = String(alunoId).trim();
  const cleanJustId = String(justificativaId).trim();
  const cleanData = dataFalta ? String(dataFalta).trim() : cleanJustId;
  const idempotencyKey = `estorno_penalidade_falta:${cleanAlunoId}:${cleanData}`;

  return registerLedgerReversal({
    alunoId: cleanAlunoId,
    tipoEventoEstorno: 'ESTORNO_PENALIDADE_FALTA',
    categoria: 'frequencia',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey,
    referenciaTipo: 'justificativa',
    referenciaId: cleanJustId,
    transacaoOrigemId: options?.transacaoOrigemId,
    descricao: `Estorno de penalidade por reversão da falta — Aula de ${dataFalta || 'data registrada'}`,
    autorId: options?.autorId,
    autorNome: options?.autorNome || 'Administrador',
    motivo: options?.motivo || 'Falta revertida para presença pelo administrador',
  }, dbClient);
}

/**
 * Identifica se uma conta é de teste/demonstração para isolamento de dados operacionais
 */
export function isTestAccount(student: { id?: any; nome?: string; email?: string; isTeste?: boolean }): boolean {
  if (!student) return false;
  if (student.isTeste) return true;
  const idStr = String(student.id || '');
  if (idStr.startsWith('test-') || idStr.startsWith('teste-')) return true;
  const nomeStr = String(student.nome || '').toLowerCase();
  if (
    nomeStr.includes('aluno teste') ||
    nomeStr.includes('atleta a (alto xp') ||
    nomeStr.includes('atleta b (mais xp') ||
    nomeStr.includes('teste p3') ||
    nomeStr.includes('teste p4')
  ) {
    return true;
  }
  const emailStr = String(student.email || '').toLowerCase();
  if (
    emailStr.includes('@teste.com') ||
    emailStr.includes('@example.com') ||
    emailStr.includes('test_') ||
    emailStr.includes('_teste@')
  ) {
    return true;
  }
  return false;
}

function getSaoPauloCurrentMonthPrefix(): string {
  try {
    const spDateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
    if (spDateStr && /^\d{4}-\d{2}$/.test(spDateStr)) {
      return spDateStr;
    }
  } catch {}
  return new Date().toISOString().slice(0, 7);
}

function extractCheckinDateStr(c: any): string | null {
  if (c.data && typeof c.data === 'string') {
    return c.data.trim().split('T')[0];
  }
  if (c.dataHora && typeof c.dataHora === 'string') {
    return c.dataHora.trim().split('T')[0];
  }
  const rawData = (c.rawCheckin as any)?.data || (c.rawCheckin as any)?.dataHora;
  if (rawData && typeof rawData === 'string') {
    return rawData.trim().split('T')[0];
  }
  return null;
}

/**
 * Calcula o Ranking Oficial da academia ordenado estritamente por xpProgressaoValido do Ledger.
 * Desempate:
 * 1. xpProgressaoValido (DESC)
 * 2. pontosCompeticao (DESC)
 * 3. totalTreinos (DESC)
 */
export async function calculateOfficialRanking(
  clientOrOptions?: any,
  maybeOptions?: { includeTestAccounts?: boolean }
) {
  let dbClient: any = db;
  let options: { includeTestAccounts?: boolean } = {};

  if (clientOrOptions && typeof clientOrOptions.select === 'function') {
    dbClient = clientOrOptions;
    options = maybeOptions || {};
  } else if (clientOrOptions && typeof clientOrOptions === 'object') {
    options = clientOrOptions;
  }

  const students = await dbClient.select().from(schema.alunos);
  const medalhas = await dbClient.select().from(schema.historicoMedalhas);
  const checkins = await dbClient
    .select()
    .from(schema.checkins)
    .where(sql`lower(status) IN ('confirmado', 'confirmada', 'aprovado')`);

  let justificativasAprovadas: any[] = [];
  try {
    justificativasAprovadas = await dbClient
      .select()
      .from(schema.justificativasFaltas)
      .where(sql`lower(status) = 'aprovada'`);
  } catch (jErr) {
    console.warn('[Gamification] Justificativas load notice in leaderboard:', jErr);
  }

  // Mapeamento de identificadores de alunos para ID canônico sem colisão
  const validAlunoIds = new Set(students.map((st) => String(st.id).trim()));
  const altToCanonicalMap = new Map<string, string>();
  for (const st of students) {
    const aid = String(st.id).trim();
    if (!aid) continue;
    if (st.userId && !validAlunoIds.has(String(st.userId).trim())) {
      altToCanonicalMap.set(String(st.userId).trim(), aid);
    }
    const raw = (st.rawStudent as any) || {};
    if (raw.usuarioId && !validAlunoIds.has(String(raw.usuarioId).trim())) {
      altToCanonicalMap.set(String(raw.usuarioId).trim(), aid);
    }
    if (raw.uid && !validAlunoIds.has(String(raw.uid).trim())) {
      altToCanonicalMap.set(String(raw.uid).trim(), aid);
    }
  }

  const resolveCanonicalId = (rawId: string | number | null | undefined): string => {
    const s = String(rawId || '').trim();
    if (!s) return '';
    if (validAlunoIds.has(s)) return s;
    return altToCanonicalMap.get(s) || s;
  };

  const medalhasByAluno = new Map<string, { ouro: number; prata: number; bronze: number; pontos: number }>();
  for (const m of medalhas) {
    if (m.status === 'revogada') continue;
    const rawId = String(m.alunoId).trim();
    const aid = resolveCanonicalId(rawId);
    const curr = medalhasByAluno.get(aid) || { ouro: 0, prata: 0, bronze: 0, pontos: 0 };
    const t = String(m.tipo || '').toLowerCase();
    if (t === 'ouro') {
      curr.ouro++;
      curr.pontos += m.pontosXP || 300;
    } else if (t === 'prata') {
      curr.prata++;
      curr.pontos += m.pontosXP || 200;
    } else {
      curr.bronze++;
      curr.pontos += m.pontosXP || 150;
    }
    medalhasByAluno.set(aid, curr);
  }

  const currentMonthPrefix = getSaoPauloCurrentMonthPrefix();
  // Armazena conjunto de datas válidas de treino por aluno (checkins + justificativas aprovadas)
  const datasTreinosByAluno = new Map<string, Set<string>>();

  for (const c of checkins) {
    const rawAid = String(c.alunoId || '').trim();
    const rawUid = String(c.userId || '').trim();
    const aid = validAlunoIds.has(rawAid) ? rawAid : (resolveCanonicalId(rawAid) || resolveCanonicalId(rawUid) || rawAid || rawUid);
    if (!aid) continue;
    const cDate = extractCheckinDateStr(c);
    if (cDate) {
      if (!datasTreinosByAluno.has(aid)) {
        datasTreinosByAluno.set(aid, new Set());
      }
      datasTreinosByAluno.get(aid)!.add(cDate);
    }
  }

  for (const j of justificativasAprovadas) {
    const rawId = String(j.alunoId || (j.rawJustificativa as any)?.userId || '').trim();
    if (!rawId) continue;
    const aid = resolveCanonicalId(rawId);
    const rawJ = (j.rawJustificativa as any) || {};
    const jDate = j.dataFalta || rawJ.data || rawJ.dataFalta || '';
    if (jDate && typeof jDate === 'string') {
      if (!datasTreinosByAluno.has(aid)) {
        datasTreinosByAluno.set(aid, new Set());
      }
      datasTreinosByAluno.get(aid)!.add(jDate);
    }
  }

  const BATCH_SIZE = 8; // abaixo do limite do pool (max: 10) para deixar folga para outras rotas
  const rankedList: any[] = [];

  for (let i = 0; i < students.length; i += BATCH_SIZE) {
    const batch = students.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (st) => {
        if (!options.includeTestAccounts && isTestAccount(st)) {
          return null;
        }
        const aid = String(st.id);
        const raw = (st.rawStudent as any) || {};
        const balances = await calculateAlunoBalances(aid, dbClient);
        const med = medalhasByAluno.get(aid) || { ouro: 0, prata: 0, bronze: 0, pontos: 0 };

        // Fonte B (historico_medalhas) é a única fonte de verdade para competição & medalhas
        const gold = med.ouro;
        const silver = med.prata;
        const bronze = med.bronze;
        const pontosCompeticao = med.pontos;

        // Consolidar datas de treino (tabela checkins + faltas aprovadas + perfil)
        const datasSet = datasTreinosByAluno.get(aid) || new Set<string>();
        const rawCheckins = Array.isArray(raw.checkins) ? raw.checkins : [];
        for (const d of rawCheckins) {
          if (typeof d === 'string' && d.trim()) {
            datasSet.add(d.trim());
          }
        }

        const totalTreinos = datasSet.size;
        const treinosMesAtual = Array.from(datasSet).filter((d) => d.startsWith(currentMonthPrefix)).length;

        return {
          alunoId: aid,
          nome: st.nome || raw.nome || `Aluno ${aid}`,
          faixa: raw.faixa || 'Faixa Branca',
          graus: raw.graus || 0,
          fotoPerfil: raw.fotoPerfil || null,
          xpProgressaoValido: balances.xpProgressaoValido,
          xpDisponivel: balances.xpDisponivel,
          nivel: balances.nivel,
          tituloNivel: balances.tituloNivel,
          iconeNivel: balances.iconeNivel,
          progressoNivelPct: balances.progressoNivelPct,
          pontosCompeticao,
          totalMedalhas: gold + silver + bronze,
          medalhasOuro: gold,
          medalhasPrata: silver,
          medalhasBronze: bronze,
          totalTreinos,
          treinosMesAtual,
        };
      })
    );

    for (const item of batchResults) {
      if (item) rankedList.push(item);
    }
  }

  // Ordenação oficial: 1) xpProgressaoValido, 2) pontosCompeticao, 3) totalTreinos
  rankedList.sort((a, b) => {
    if (b.xpProgressaoValido !== a.xpProgressaoValido) {
      return b.xpProgressaoValido - a.xpProgressaoValido;
    }
    if (b.pontosCompeticao !== a.pontosCompeticao) {
      return b.pontosCompeticao - a.pontosCompeticao;
    }
    if (b.totalTreinos !== a.totalTreinos) {
      return b.totalTreinos - a.totalTreinos;
    }
    return (a.nome || '').localeCompare(b.nome || '');
  });

  return rankedList.map((item, index) => ({
    posicao: index + 1,
    ...item,
  }));
}

