import { db, ensureSchema, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, or, and, inArray, sql } from 'drizzle-orm';
import { evaluateStudentGoalsProgress } from './metas-service.js';

export interface CancelledClassReconciliationItem {
  id: string;
  type: 'checkin' | 'presenca' | 'xp_ledger' | 'justificativa' | 'notificacao' | 'student_presence_raw';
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
  totalPresencasRemovidas?: number;
  totalAlunosSaneados: number;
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
      totalAlunosSaneados: 0,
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
  const allCancels: any[] = await db
    .select()
    .from(schema.aulasCanceladas)
    .catch(() => []);

  const activeCancels = allCancels.filter((c: any) => (c.status || 'cancelada').toLowerCase() !== 'revertida');
  const getCancelRange = (c: any) => {
    const raw = c.rawAulaCancelada && typeof c.rawAulaCancelada === 'object' ? c.rawAulaCancelada : {};
    const start = String(c.data || raw.data || '');
    const end = String(raw.dataFim || raw.data_fim || c.data || raw.data || '');
    return { start, end };
  };

  // Recessos and cancelled periods are inclusive. Keep every requested day inside a range.
  const requestedDates = options.dates && options.dates.length > 0
    ? Array.from(new Set(options.dates.map((d) => String(d).trim()).filter(Boolean))).sort()
    : null;
  const targetCancels = requestedDates
    ? activeCancels.filter((c: any) => {
        const range = getCancelRange(c);
        return requestedDates.some((date) => date >= range.start && date <= range.end);
      })
    : activeCancels;

  const targetDates: string[] = requestedDates
    ? requestedDates.filter((date) => targetCancels.some((c: any) => {
        const range = getCancelRange(c);
        return date >= range.start && date <= range.end;
      }))
    : Array.from(new Set<string>(targetCancels.flatMap((c: any) => {
        const range = getCancelRange(c);
        const dates: string[] = [];
        if (!range.start || !range.end || range.end < range.start) return dates;
        for (let day = new Date(`${range.start}T12:00:00Z`); day <= new Date(`${range.end}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + 1)) {
          dates.push(day.toISOString().slice(0, 10));
        }
        return dates;
      }))).sort();

  if (targetCancels.length === 0 || targetDates.length === 0) {
    return {
      timestamp,
      mode,
      targetDates,
      totalAulasCanceladasAnalisadas: 0,
      totalCheckinsRemovidos: 0,
      totalAlunosSaneados: 0,
      totalXpRemovido: 0,
      totalJustificativasRemovidas: 0,
      totalNotificacoesRemovidas: 0,
      itensParaRemocao: [],
      sucesso: true,
      mensagem: 'Nenhuma aula cancelada ativa encontrada para as datas especificadas.',
    };
  }

  // 2. Fetch related data
  const allAlunos: any[] = await db.select().from(schema.alunos).catch(() => []);
  const allTurmas: any[] = await db.select().from(schema.turmas).catch(() => []);
  const allSchedules: any[] = await db.select().from(schema.trainingSchedules).catch(() => []);
  const allUsuarioTurmas: any[] = await db.select().from(schema.usuarioTurmas).catch(() => []);

  const studentMap = new Map<string, any>();
  for (const a of allAlunos) {
    studentMap.set(String(a.id), a);
  }

  // Build a map of each affected date to every cancelled class/period covering that day.
  const cancelsByDate = new Map<string, any[]>();
  for (const c of targetCancels) {
    const range = getCancelRange(c);
    for (const targetDate of targetDates) {
      if (targetDate < range.start || targetDate > range.end) continue;
      const list = cancelsByDate.get(targetDate) || [];
      list.push(c);
      cancelsByDate.set(targetDate, list);
    }
  }

  const itemsToRemove: CancelledClassReconciliationItem[] = [];
  const checkinIdsToRemove: string[] = [];
  const presencaIdsToRemove: string[] = [];
  const xpIdsToRemove: number[] = [];
  const justIdsToRemove: string[] = [];
  const notifIdsToRemove: string[] = [];
  const studentsToSanitize = new Map<string, { aluno: any; datesToRemove: Set<string>; reasons: string[] }>();

  // Helper to normalize strings for comparison
  const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  // 3. Inspect check-ins table for the target dates
  for (const targetDate of targetDates) {
    const dayCancels = cancelsByDate.get(targetDate) || [];
    if (dayCancels.length === 0) continue;

    // Fetch physical attendance records for this date as well as logical check-ins.
    const presencasRows: any[] = await db
      .select()
      .from(schema.presencas)
      .where(eq(schema.presencas.data, targetDate))
      .catch(() => []);

    for (const pres of presencasRows) {
      const rawPres = (pres.rawPresenca as any) || {};
      const relatedStudent = studentMap.get(String(pres.alunoId || rawPres.alunoId || ''));
      const turmaId = String(rawPres.turmaId || '').trim();
      const turmaNome = String(pres.turma || rawPres.turma || rawPres.turmaNome || '').trim();
      let matchedCancel: any = null;

      for (const cr of dayCancels) {
        const crId = String(cr.turmaId || '').trim();
        const crNome = String(cr.turmaNome || '').trim();
        const globalRecess =
          (crId === '*' || norm(crNome) === 'todas as turmas') &&
          (String(cr.motivo || '').toLowerCase().includes('recesso geral') || String(cr.id || '').startsWith('recesso-geral'));
        if (globalRecess) {
          matchedCancel = cr;
          break;
        }
        if ((turmaId && crId && turmaId === crId) || (turmaNome && crNome && norm(turmaNome) === norm(crNome))) {
          matchedCancel = cr;
          break;
        }
        if (relatedStudent) {
          const rawStudent = relatedStudent.rawStudent || {};
          const refs = [
            rawStudent.turma,
            ...(Array.isArray(rawStudent.turmas) ? rawStudent.turmas : []),
            ...(Array.isArray(rawStudent.turmaIds) ? rawStudent.turmaIds : []),
            rawStudent.turmaId,
          ].map((value: any) => String(value || '').trim()).filter(Boolean);
          if (refs.some((value: string) => (crId && value === crId) || (crNome && norm(value) === norm(crNome)))) {
            matchedCancel = cr;
            break;
          }
        }
      }

      if (matchedCancel) {
        const id = String(pres.id);
        presencaIdsToRemove.push(id);
        itemsToRemove.push({
          id,
          type: 'presenca',
          entityId: String(pres.alunoId || pres.userId || rawPres.userId || ''),
          entityNome: pres.nome || rawPres.nome || '',
          date: targetDate,
          turmaInfo: matchedCancel.turmaNome || matchedCancel.turmaId,
          motivo: `Registro físico de presença removido por pertencer a um período sem aula: ${matchedCancel.motivo}`,
          details: pres,
        });
      }
    }

    // Fetch checkins for this date
    const checkinsRows: any[] = await db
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
        const crMotivo = String(cr.motivo || '').toLowerCase();
        const isGlobalRecesso =
          (crId === '*' || norm(crNome) === 'todas as turmas') &&
          (crMotivo.includes('recesso geral') || String(cr.id || '').startsWith('recesso-geral'));
        if (isGlobalRecesso) {
          isMatch = true;
          matchedCancel = cr;
          break;
        }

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
            ...(Array.isArray(rawSt.turmaIds) ? rawSt.turmaIds : []),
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
    const justsRows: any[] = await db
      .select()
      .from(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.dataFalta, targetDate))
      .catch(() => []);

    for (const j of justsRows) {
      const aluno = studentMap.get(String(j.alunoId));
      const alunoNome = aluno?.nome || `Aluno ID ${j.alunoId}`;

      let isInvalidJustificativa = false;
      let reasonMatch = dayCancels[0]?.motivo || 'Aula Cancelada';

      for (const cr of dayCancels) {
        const crId = String(cr.turmaId || '').trim();
        const crNome = String(cr.turmaNome || '').trim();
        const crMotivo = String(cr.motivo || '').toLowerCase();
        const isGlobalRecesso =
          (crId === '*' || norm(crNome) === 'todas as turmas') &&
          (crMotivo.includes('recesso geral') || String(cr.id || '').startsWith('recesso-geral'));
        if (isGlobalRecesso) {
          isInvalidJustificativa = true;
          reasonMatch = cr.motivo || 'Recesso geral da academia';
          break;
        }

        if (aluno) {
          const rawSt = aluno.rawStudent || {};
          const alunoTurmas = [
            rawSt.turma,
            ...(Array.isArray(rawSt.turmas) ? rawSt.turmas : []),
            ...(Array.isArray(rawSt.turmaIds) ? rawSt.turmaIds : []),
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

    // 4b. Inspect student records in schema.alunos (rawStudent.checkins, checkinsConfirmados, justificativasFaltas)
    for (const aluno of allAlunos) {
      const rawSt = aluno.rawStudent || {};
      const alunoCheckins: string[] = Array.isArray(rawSt.checkins) ? rawSt.checkins : [];
      const alunoCheckinsConf: any[] = Array.isArray(rawSt.checkinsConfirmados) ? rawSt.checkinsConfirmados : [];
      const alunoJusts: any[] = Array.isArray(rawSt.justificativasFaltas) ? rawSt.justificativasFaltas : [];

      const hasDateInCheckins = alunoCheckins.includes(targetDate);
      const hasDateInConf = alunoCheckinsConf.some((c: any) => {
        const d = typeof c === 'string' ? c : (c?.data || c?.dataHora || '');
        return String(d).startsWith(targetDate);
      });
      const hasDateInJusts = alunoJusts.some((j: any) => {
        const d = typeof j === 'string' ? j : (j?.data || j?.dataFalta || '');
        return String(d).startsWith(targetDate);
      });

      if (!hasDateInCheckins && !hasDateInConf && !hasDateInJusts) continue;

      // Match enrolled turmas with cancelled classes on targetDate
      const alunoTurmas = [
        rawSt.turma,
        ...(Array.isArray(rawSt.turmas) ? rawSt.turmas : []),
        ...(Array.isArray(rawSt.turmaIds) ? rawSt.turmaIds : []),
        rawSt.turmaId,
      ].map((t) => String(t || '').trim()).filter(Boolean);

      const stUserTurmas = allUsuarioTurmas
        .filter((ut: any) => String(ut.userId) === String(aluno.userId) || String(ut.usuarioId) === String(aluno.usuarioId))
        .map((ut: any) => String(ut.turmaId || ut.turmaNome || '').trim());

      const combinedTurmaRefs = Array.from(new Set([...alunoTurmas, ...stUserTurmas]));

      let matchedCancel: any = null;
      for (const cr of dayCancels) {
        const crId = String(cr.turmaId || '').trim();
        const crNome = String(cr.turmaNome || '').trim();
        const globalRecess =
          (crId === '*' || norm(crNome) === 'todas as turmas') &&
          (String(cr.motivo || '').toLowerCase().includes('recesso geral') || String(cr.id || '').startsWith('recesso-geral'));

        const isMatch = globalRecess || combinedTurmaRefs.some((t) => {
          return (crId && t === crId) || (crNome && norm(t) === norm(crNome));
        });

        if (isMatch) {
          matchedCancel = cr;
          break;
        }
      }

      // If aluno has presence on this date and is linked to the cancelled class
      if (matchedCancel) {
        let entry = studentsToSanitize.get(String(aluno.id));
        if (!entry) {
          entry = { aluno, datesToRemove: new Set<string>(), reasons: [] };
          studentsToSanitize.set(String(aluno.id), entry);
        }
        entry.datesToRemove.add(targetDate);
        entry.reasons.push(`${targetDate} (${matchedCancel.turmaNome || matchedCancel.turmaId}): ${matchedCancel.motivo}`);

        itemsToRemove.push({
          id: `aluno_${aluno.id}_presence_${targetDate}`,
          type: 'student_presence_raw',
          entityId: String(aluno.id),
          entityNome: aluno.nome,
          date: targetDate,
          turmaInfo: matchedCancel.turmaNome || matchedCancel.turmaId,
          motivo: `Presença persistida no cadastro do aluno (rawStudent) vinculada a aula cancelada: ${matchedCancel.motivo}`,
          details: {
            alunoId: aluno.id,
            targetDate,
            cancelamentoId: matchedCancel.id,
            turma: matchedCancel.turmaNome || matchedCancel.turmaId,
          },
        });
      }
    }
  }

  // 5. Inspect XP Ledger rows linked to the identified check-ins, justificativas, or cancelled class occurrences
  const allXpRows: any[] = await db.select().from(schema.xpLedger).catch(() => []);
  const affectedStudentIdSet = new Set<string>([
    ...itemsToRemove.map((it) => String(it.entityId)),
    ...Array.from(studentsToSanitize.keys()),
  ]);

  for (const xp of allXpRows) {
    const xpRefId = String(xp.referenciaId || '').trim();
    const xpAlunoId = String(xp.alunoId || '').trim();
    const xpDesc = String(xp.descricao || '');
    const xpIdempotency = String((xp as any).idempotencyKey || '');

    let isXpMatch = false;
    let matchReason = '';

    // A. Direct link to checkin scheduled for removal
    if (xpRefId && checkinIdsToRemove.includes(xpRefId)) {
      isXpMatch = true;
      matchReason = `Vinculado a check-in removido (${xpRefId})`;
    }

    // B. Direct link to justificativa scheduled for removal
    if (!isXpMatch && xpRefId && justIdsToRemove.includes(xpRefId)) {
      isXpMatch = true;
      matchReason = `Vinculado a justificativa de aula cancelada (${xpRefId})`;
    }

    // C. Idempotency key referencing a removed justification
    if (!isXpMatch && xpIdempotency) {
      for (const jId of justIdsToRemove) {
        if (xpIdempotency.includes(jId)) {
          isXpMatch = true;
          matchReason = `Idempotency key vinculada à justificativa ${jId}`;
          break;
        }
      }
    }

    // D. Affected student receiving XP for presence or justified absence on target cancelled dates
    if (!isXpMatch && affectedStudentIdSet.has(xpAlunoId)) {
      for (const targetDate of targetDates) {
        const dBr = targetDate.split('-').reverse().join('/'); // DD/MM/YYYY
        const dBrShort = dBr.slice(0, 5); // DD/MM
        if (
          (xpDesc.includes(targetDate) || xpDesc.includes(dBr) || xpDesc.includes(dBrShort)) &&
          (xp.tipoEvento === 'FALTA_JUSTIFICADA_APROVADA' || xp.tipoEvento === 'CHECKIN_CONFIRMADO')
        ) {
          isXpMatch = true;
          matchReason = `XP de presença/justificativa concedido indevidamente em data de aula cancelada (${targetDate}): ${xpDesc}`;
          break;
        }
      }
    }

    if (isXpMatch && !xpIdsToRemove.includes(xp.id)) {
      xpIdsToRemove.push(xp.id);
      const aluno = studentMap.get(xpAlunoId);
      itemsToRemove.push({
        id: String(xp.id),
        type: 'xp_ledger',
        entityId: xpAlunoId,
        entityNome: aluno?.nome || `Aluno ID ${xpAlunoId}`,
        date: String(xp.createdAt || '').slice(0, 10),
        motivo: `${matchReason} [${xp.deltaXp > 0 ? '+' : ''}${xp.deltaXp} XP]`,
        details: {
          xpLedgerId: xp.id,
          deltaXp: xp.deltaXp,
          tipoEvento: xp.tipoEvento,
          referenciaId: xp.referenciaId,
          descricao: xp.descricao,
        },
      });
    }
  }

  // 6. Inspect absence notifications for the target dates
  for (const targetDate of targetDates) {
    const dBr = targetDate.split('-').reverse().join('/');
    const notifs: any[] = await db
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

      // Delete physical presences that fall within the cancelled/recess interval.
      if (presencaIdsToRemove.length > 0) {
        await tx.delete(schema.presencas).where(inArray(schema.presencas.id, presencaIdsToRemove));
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

      // Sanitize students' rawStudent (checkins, checkinsConfirmados, justificativasFaltas)
      for (const [alunoId, { aluno, datesToRemove }] of studentsToSanitize.entries()) {
        const rawSt = { ...(aluno.rawStudent || {}) };
        let modified = false;

        if (Array.isArray(rawSt.checkins)) {
          const prevLen = rawSt.checkins.length;
          rawSt.checkins = rawSt.checkins.filter((d: string) => !datesToRemove.has(d));
          if (rawSt.checkins.length !== prevLen) modified = true;
        }

        if (Array.isArray(rawSt.checkinsConfirmados)) {
          const prevLen = rawSt.checkinsConfirmados.length;
          rawSt.checkinsConfirmados = rawSt.checkinsConfirmados.filter((c: any) => {
            const d = typeof c === 'string' ? c : (c?.data || c?.dataHora || '');
            const datePart = String(d).split('T')[0];
            return !datesToRemove.has(datePart);
          });
          if (rawSt.checkinsConfirmados.length !== prevLen) modified = true;
        }

        if (Array.isArray(rawSt.justificativasFaltas)) {
          const prevLen = rawSt.justificativasFaltas.length;
          rawSt.justificativasFaltas = rawSt.justificativasFaltas.filter((j: any) => {
            const d = typeof j === 'string' ? j : (j?.data || j?.dataFalta || '');
            const datePart = String(d).split('T')[0];
            return !datesToRemove.has(datePart);
          });
          if (rawSt.justificativasFaltas.length !== prevLen) modified = true;
        }

        if (modified) {
          await tx
            .update(schema.alunos)
            .set({ rawStudent: rawSt })
            .where(eq(schema.alunos.id, alunoId));
        }
      }

      // Create Audit Log
      const auditId = `audit-reconcil-cancels-${Date.now()}`;
      await tx.insert(schema.auditLogs).values({
        id: auditId,
        userId: options.autorId || '349',
        acao: 'RECONCILIACAO_AULAS_CANCELADAS',
        detalhe: `Reconciliação executada para datas [${targetDates.join(', ')}]. Removidos: ${checkinIdsToRemove.length} checkins, ${xpIdsToRemove.length} registros XP, ${justIdsToRemove.length} justificativas, ${studentsToSanitize.size} cadastros de alunos saneados, ${notifIdsToRemove.length} notificações.`,
        rawLog: {
          timestamp,
          targetDates,
          autorNome: options.autorNome || 'Master Admin',
          autorId: options.autorId || '349',
          totalCheckinsRemovidos: checkinIdsToRemove.length,
          totalAlunosSaneados: studentsToSanitize.size,
          totalXpRemovido: xpIdsToRemove.length,
          totalJustificativasRemovidas: justIdsToRemove.length,
          totalNotificacoesRemovidas: notifIdsToRemove.length,
          checkinIds: checkinIdsToRemove,
          xpIds: xpIdsToRemove,
          justificativaIds: justIdsToRemove,
          saneadosAlunoIds: Array.from(studentsToSanitize.keys()),
          notificacaoIds: notifIdsToRemove,
        },
      });
    });

    // Post-transaction: Recompute goals progress for affected students
    for (const alunoId of affectedStudentIdSet) {
      await evaluateStudentGoalsProgress(alunoId, {
        forceSyncCurrentCycle: false,
        authorId: options.autorId || '349',
        authorNome: options.autorNome || 'Sistema de Reconciliação',
      }).catch((e) => console.warn(`[Reconcil Goals Sync Error] Aluno ${alunoId}:`, e));
    }
  }

  return {
    timestamp,
    mode,
    targetDates,
    totalAulasCanceladasAnalisadas: targetCancels.length,
    totalCheckinsRemovidos: checkinIdsToRemove.length,
    totalPresencasRemovidas: presencaIdsToRemove.length,
    totalAlunosSaneados: studentsToSanitize.size,
    totalXpRemovido: xpIdsToRemove.length,
    totalJustificativasRemovidas: justIdsToRemove.length,
    totalNotificacoesRemovidas: notifIdsToRemove.length,
    itensParaRemocao: itemsToRemove,
    sucesso: true,
    mensagem:
      mode === 'DRY_RUN'
        ? `[DRY RUN] Identificados ${itemsToRemove.length} registros indevidos vinculados a aulas canceladas nas datas [${targetDates.join(', ')}] (${studentsToSanitize.size} cadastros de alunos afetados, ${xpIdsToRemove.length} registros XP). Nenhuma alteração foi persistida.`
        : `[EXECUTE] Reconciliação concluída com sucesso. Foram saneados ${studentsToSanitize.size} cadastros de alunos, removidos ${checkinIdsToRemove.length} check-ins indevidos, ${xpIdsToRemove.length} registros de XP, ${justIdsToRemove.length} justificativas e ${notifIdsToRemove.length} notificações para as datas [${targetDates.join(', ')}]. Metas sincronizadas.`,
  };
}
