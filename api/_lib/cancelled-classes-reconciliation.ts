import { db, ensureSchema, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, or, and, inArray, sql } from 'drizzle-orm';

export interface CancelledClassReconciliationItem {
  id: string;
  type: 'checkin' | 'xp_ledger' | 'justificativa' | 'notificacao';
  entityId: string; // alunoId or userId
  entityNome?: string;
  date: string;
  turmaInfo?: string;
  motivo: string;
  details?: any;
}

export interface CancelledClassReconciliationReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  targetDates: string[];
  totalAulasCanceladasAnalisadas: number;
  totalCheckinsRemovidos: number;
  totalXpRemovido: number;
  totalJustificativasRemovidas: number;
  totalNotificacoesRemovidas: number;
  itensParaRemocao: CancelledClassReconciliationItem[];
  sucesso: boolean;
  mensagem: string;
}

export async function runCancelledClassesReconciliation(
  options: {
    dates?: string[];
    mode?: 'DRY_RUN' | 'EXECUTE';
    autorNome?: string;
    autorId?: string;
  } = {}
): Promise<CancelledClassReconciliationReport> {
  const mode = options.mode || 'DRY_RUN';
  const timestamp = new Date().toISOString();

  if (!isDatabaseUrlConfigured) {
    return {
      timestamp,
      mode,
      targetDates: options.dates || [],
      totalAulasCanceladasAnalisadas: 0,
      totalCheckinsRemovidos: 0,
      totalXpRemovido: 0,
      totalJustificativasRemovidas: 0,
      totalNotificacoesRemovidas: 0,
      itensParaRemocao: [],
      sucesso: false,
      mensagem: 'Database URL not configured.',
    };
  }

  await ensureSchema().catch(() => {});

  // 1. Fetch active cancelled classes
  const allCancels = await db
    .select()
    .from(schema.aulasCanceladas)
    .catch(() => []);

  const activeCancels = allCancels.filter((c: any) => (c.status || 'cancelada').toLowerCase() !== 'revertida');

  // Filter by requested dates if provided
  const targetCancels = options.dates && options.dates.length > 0
    ? activeCancels.filter((c: any) => options.dates!.includes(c.data))
    : activeCancels;

  const targetDates = Array.from(new Set(targetCancels.map((c: any) => c.data)));

  if (targetCancels.length === 0 || targetDates.length === 0) {
    return {
      timestamp,
      mode,
      targetDates,
      totalAulasCanceladasAnalisadas: 0,
      totalCheckinsRemovidos: 0,
      totalXpRemovido: 0,
      totalJustificativasRemovidas: 0,
      totalNotificacoesRemovidas: 0,
      itensParaRemocao: [],
      sucesso: true,
      mensagem: 'Nenhuma aula cancelada ativa encontrada para as datas especificadas.',
    };
  }

  // 2. Fetch related data
  const allAlunos = await db.select().from(schema.alunos).catch(() => []);
  const allTurmas = await db.select().from(schema.turmas).catch(() => []);
  const allSchedules = await db.select().from(schema.trainingSchedules).catch(() => []);

  const studentMap = new Map<string, any>();
  for (const a of allAlunos) {
    studentMap.set(String(a.id), a);
  }

  // Build a map of dates to cancelled class signatures
  const cancelsByDate = new Map<string, any[]>();
  for (const c of targetCancels) {
    const list = cancelsByDate.get(c.data) || [];
    list.push(c);
    cancelsByDate.set(c.data, list);
  }

  const itemsToRemove: CancelledClassReconciliationItem[] = [];
  const checkinIdsToRemove: string[] = [];
  const xpIdsToRemove: number[] = [];
  const justIdsToRemove: string[] = [];
  const notifIdsToRemove: string[] = [];

  // Helper to normalize strings for comparison
  const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  // 3. Inspect check-ins for the target dates
  for (const targetDate of targetDates) {
    const dayCancels = cancelsByDate.get(targetDate) || [];
    if (dayCancels.length === 0) continue;

    // Fetch checkins for this date
    const checkinsRows = await db
      .select()
      .from(schema.checkins)
      .where(
        or(
          sql`data_hora LIKE ${targetDate + '%'}`,
          sql`raw_checkin->>'data' = ${targetDate}`
        )
      )
      .catch(() => []);

    for (const ch of checkinsRows) {
      const aluno = studentMap.get(String(ch.alunoId));
      const alunoNome = aluno?.nome || ch.rawCheckin?.nome || ch.rawCheckin?.alunoNome || `Aluno ID ${ch.alunoId}`;
      const chTurmaId = String(ch.turmaId || ch.rawCheckin?.turmaId || '').trim();
      const chTurmaNome = String(ch.rawCheckin?.turma || ch.rawCheckin?.turmaNome || '').trim();

      // Check if this checkin matches any cancelled class on this date
      let isMatch = false;
      let matchedCancel: any = null;

      for (const cr of dayCancels) {
        const crId = String(cr.turmaId || '').trim();
        const crNome = String(cr.turmaNome || '').trim();

        if (chTurmaId && crId && chTurmaId === crId) {
          isMatch = true;
          matchedCancel = cr;
          break;
        }
        if (chTurmaNome && crNome && norm(chTurmaNome) === norm(crNome)) {
          isMatch = true;
          matchedCancel = cr;
          break;
        }

        // Also check if aluno's enrolled turmas match the cancelled class
        if (aluno) {
          const rawSt = aluno.rawStudent || {};
          const alunoTurmas = [
            rawSt.turma,
            ...(Array.isArray(rawSt.turmas) ? rawSt.turmas : []),
            rawSt.turmaId,
          ].map((t) => String(t || '').trim()).filter(Boolean);

          const studentHasTurma = alunoTurmas.some((t) => {
            return (crId && t === crId) || (crNome && norm(t) === norm(crNome));
          });

          if (studentHasTurma) {
            isMatch = true;
            matchedCancel = cr;
            break;
          }
        }
      }

      if (isMatch && matchedCancel) {
        checkinIdsToRemove.push(ch.id);
        itemsToRemove.push({
          id: ch.id,
          type: 'checkin',
          entityId: String(ch.alunoId),
          entityNome: alunoNome,
          date: targetDate,
          turmaInfo: matchedCancel.turmaNome || matchedCancel.turmaId,
          motivo: `Check-in indevido em dia com aula cancelada: ${matchedCancel.motivo}`,
          details: {
            checkinId: ch.id,
            dataHora: ch.dataHora,
            status: ch.status,
            cancelamentoId: matchedCancel.id,
          },
        });
      }
    }

    // 4. Inspect justificativas for this date
    const justsRows = await db
      .select()
      .from(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.dataFalta, targetDate))
      .catch(() => []);

    for (const j of justsRows) {
      const aluno = studentMap.get(String(j.alunoId));
      const alunoNome = aluno?.nome || `Aluno ID ${j.alunoId}`;

      // A justificativa on a date where all user's classes were cancelled is invalid
      // (or if user created it precisely because of the cancelled class/feriado)
      let isInvalidJustificativa = false;
      let reasonMatch = dayCancels[0]?.motivo || 'Aula Cancelada';

      for (const cr of dayCancels) {
        const crId = String(cr.turmaId || '').trim();
        const crNome = String(cr.turmaNome || '').trim();

        if (aluno) {
          const rawSt = aluno.rawStudent || {};
          const alunoTurmas = [
            rawSt.turma,
            ...(Array.isArray(rawSt.turmas) ? rawSt.turmas : []),
            rawSt.turmaId,
          ].map((t) => String(t || '').trim()).filter(Boolean);

          const studentHasTurma = alunoTurmas.some((t) => {
            return (crId && t === crId) || (crNome && norm(t) === norm(crNome));
          });

          if (studentHasTurma) {
            isInvalidJustificativa = true;
            reasonMatch = cr.motivo;
            break;
          }
        }
      }

      // Also if motivo mentions cancelamento/feriado/recesso/não teve aula
      const jMotivoNorm = norm(j.motivo || '');
      if (
        jMotivoNorm.includes('feriado') ||
        jMotivoNorm.includes('recesso') ||
        jMotivoNorm.includes('nao teve') ||
        jMotivoNorm.includes('cancelad')
      ) {
        isInvalidJustificativa = true;
      }

      if (isInvalidJustificativa) {
        justIdsToRemove.push(j.id);
        itemsToRemove.push({
          id: j.id,
          type: 'justificativa',
          entityId: String(j.alunoId),
          entityNome: alunoNome,
          date: targetDate,
          turmaInfo: dayCancels[0]?.turmaNome || 'Turma Cancelada',
          motivo: `Justificativa desnecessária/indevida criada para aula cancelada: ${j.motivo || reasonMatch}`,
          details: {
            justificativaId: j.id,
            dataFalta: j.dataFalta,
            motivo: j.motivo,
            status: j.status,
          },
        });
      }
    }
  }

  // 5. Inspect XP Ledger rows linked to the identified check-ins
  if (checkinIdsToRemove.length > 0) {
    const xpRows = await db
      .select()
      .from(schema.xpLedger)
      .where(inArray(schema.xpLedger.referenciaId, checkinIdsToRemove))
      .catch(() => []);

    for (const xp of xpRows) {
      xpIdsToRemove.push(xp.id);
      const aluno = studentMap.get(String(xp.alunoId));
      itemsToRemove.push({
        id: String(xp.id),
        type: 'xp_ledger',
        entityId: String(xp.alunoId),
        entityNome: aluno?.nome || `Aluno ID ${xp.alunoId}`,
        date: String(xp.createdAt || '').slice(0, 10),
        motivo: `Remoção de ${xp.deltaXp} XP associado a check-in em aula cancelada (${xp.referenciaId})`,
        details: {
          xpLedgerId: xp.id,
          deltaXp: xp.deltaXp,
          referenciaId: xp.referenciaId,
          descricao: xp.descricao,
        },
      });
    }
  }

  // 6. Inspect absence notifications for the target dates
  for (const targetDate of targetDates) {
    const dBr = targetDate.split('-').reverse().join('/');
    const notifs = await db
      .select()
      .from(schema.notificacoes)
      .where(
        and(
          or(eq(schema.notificacoes.data, targetDate), sql`texto LIKE ${'%' + dBr + '%'}`),
          or(
            sql`categoria LIKE '%ausencia%'`,
            sql`categoria LIKE '%falta%'`,
            sql`texto LIKE '%falta%'`,
            sql`texto LIKE '%ausência%'`
          )
        )
      )
      .catch(() => []);

    for (const n of notifs) {
      notifIdsToRemove.push(n.id);
      itemsToRemove.push({
        id: n.id,
        type: 'notificacao',
        entityId: n.para || '',
        date: targetDate,
        motivo: `Notificação indevida de ausência em dia com aula cancelada (${targetDate}): ${n.texto}`,
        details: n,
      });
    }
  }

  // 7. Execution phase if mode === 'EXECUTE'
  if (mode === 'EXECUTE' && itemsToRemove.length > 0) {
    await db.transaction(async (tx) => {
      // Delete XP ledger entries
      if (xpIdsToRemove.length > 0) {
        await tx.delete(schema.xpLedger).where(inArray(schema.xpLedger.id, xpIdsToRemove));
      }

      // Delete Checkins
      if (checkinIdsToRemove.length > 0) {
        await tx.delete(schema.checkins).where(inArray(schema.checkins.id, checkinIdsToRemove));
      }

      // Delete Justificativas
      if (justIdsToRemove.length > 0) {
        await tx
          .delete(schema.justificativasFaltas)
          .where(inArray(schema.justificativasFaltas.id, justIdsToRemove));
      }

      // Delete Notifications
      if (notifIdsToRemove.length > 0) {
        await tx
          .delete(schema.notificacoes)
          .where(inArray(schema.notificacoes.id, notifIdsToRemove));
      }

      // Create Audit Log
      const auditId = `audit-reconcil-cancels-${Date.now()}`;
      await tx.insert(schema.auditLogs).values({
        id: auditId,
        userId: options.autorId || '349',
        acao: 'RECONCILIACAO_AULAS_CANCELADAS',
        detalhe: `Reconciliação executada para datas [${targetDates.join(', ')}]. Removidos: ${checkinIdsToRemove.length} checkins, ${xpIdsToRemove.length} registros XP, ${justIdsToRemove.length} justificativas, ${notifIdsToRemove.length} notificações.`,
        rawLog: {
          timestamp,
          targetDates,
          autorNome: options.autorNome || 'Master Admin',
          autorId: options.autorId || '349',
          totalCheckinsRemovidos: checkinIdsToRemove.length,
          totalXpRemovido: xpIdsToRemove.length,
          totalJustificativasRemovidas: justIdsToRemove.length,
          totalNotificacoesRemovidas: notifIdsToRemove.length,
          checkinIds: checkinIdsToRemove,
          xpIds: xpIdsToRemove,
          justificativaIds: justIdsToRemove,
          notificacaoIds: notifIdsToRemove,
        },
      });
    });
  }

  return {
    timestamp,
    mode,
    targetDates,
    totalAulasCanceladasAnalisadas: targetCancels.length,
    totalCheckinsRemovidos: checkinIdsToRemove.length,
    totalXpRemovido: xpIdsToRemove.length,
    totalJustificativasRemovidas: justIdsToRemove.length,
    totalNotificacoesRemovidas: notifIdsToRemove.length,
    itensParaRemocao: itemsToRemove,
    sucesso: true,
    mensagem:
      mode === 'DRY_RUN'
        ? `[DRY RUN] Identificados ${itemsToRemove.length} registros indevidos vinculados a aulas canceladas nas datas [${targetDates.join(', ')}]. Nenhuma alteração foi persistida.`
        : `[EXECUTE] Reconciliação concluída com sucesso. Foram removidos ${checkinIdsToRemove.length} check-ins indevidos, ${xpIdsToRemove.length} registros de XP, ${justIdsToRemove.length} justificativas e ${notifIdsToRemove.length} notificações para as datas [${targetDates.join(', ')}].`,
  };
}
