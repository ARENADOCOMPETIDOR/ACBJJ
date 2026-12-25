import { db, isDatabaseUrlConfigured, isD1Driver } from './db.js';
import { ACADEMIC_CYCLE_START_DATE } from '../../src/utils/academicCycle.js';
import * as schema from './schema.js';
import { computeAbsenceDeadline } from './absence-countdown-service.js';
import { calculateStudentCutoffDate, SYSTEM_LAUNCH_DATE } from './ghost-absences-service.js';
import { registerPenalidadeFaltaLedger, syncUnpenalizedAbsencesToLedger } from './gamification-ledger-service.js';

export const MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA = '[Falta Oficializada Automaticamente - Prazo de Justificativa Expirado]';

/**
 * Throttle de reconciliação em memória para evitar varreduras duplicadas redundantes
 * em requisições concorrentes ou em sequência imediata.
 */
let lastAbsenceReconciliationMs = 0;
const RECONCILIATION_THROTTLE_MS = 20000; // 20 segundos

export interface SaoPauloDayInfo {
  dateStr: string; // YYYY-MM-DD
  dayOfWeek: number; // 0=Dom, 1=Seg, ..., 6=Sab
  dayName: string;
  year: number;
  month: number;
  day: number;
}

/**
 * Retorna dados de data no fuso de São Paulo (America/Sao_Paulo)
 */
export function getSaoPauloDateInfo(d: Date = new Date()): SaoPauloDayInfo {
  const formatterDate = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const formatterWeekday = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'long',
  });

  const parts = formatterDate.formatToParts(d);
  let day = '01';
  let month = '01';
  let year = '2026';
  for (const p of parts) {
    if (p.type === 'day') day = p.value;
    if (p.type === 'month') month = p.value;
    if (p.type === 'year') year = p.value;
  }

  const dayName = formatterWeekday.format(d);
  const dateStr = `${year}-${month}-${day}`;

  // Calcular índice do dia da semana a partir do meio-dia local para evitar oscilações
  const noonDate = new Date(`${dateStr}T12:00:00-03:00`);
  const dayOfWeek = isNaN(noonDate.getTime()) ? d.getDay() : noonDate.getDay();

  return {
    dateStr,
    dayOfWeek,
    dayName,
    year: Number(year),
    month: Number(month),
    day: Number(day),
  };
}

/**
 * Normaliza strings para comparação insensível a acentos, maiúsculas e espaços.
 */
function normalizeText(val?: any): string {
  if (!val) return '';
  return String(val)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanCpf(cpf?: any): string {
  if (!cpf) return '';
  return String(cpf).replace(/\D/g, '');
}

/**
 * Mapeia tokens de dias da semana para índices de 0 (Domingo) a 6 (Sábado)
 */
function getWeekdayIndexFromToken(token: string): number | null {
  const norm = normalizeText(token).replace(/-feira/g, '').replace(/feira/g, '').trim();
  if (norm.startsWith('dom')) return 0;
  if (norm.startsWith('seg') || norm.startsWith('2')) return 1;
  if (norm.startsWith('ter') || norm.startsWith('3')) return 2;
  if (norm.startsWith('qua') || norm.startsWith('4')) return 3;
  if (norm.startsWith('qui') || norm.startsWith('5')) return 4;
  if (norm.startsWith('sex') || norm.startsWith('6')) return 5;
  if (norm.startsWith('sab') || norm.startsWith('7')) return 6;
  return null;
}

/**
 * Faz o parse de dias da semana de uma turma ou aluno
 */
export function parseScheduleDayIndices(scheduleDays: any): Set<number> {
  const result = new Set<number>();
  if (!scheduleDays) return result;

  const rawStr = Array.isArray(scheduleDays) ? scheduleDays.join(', ') : String(scheduleDays);
  const normalizedOverall = normalizeText(rawStr);

  if (!normalizedOverall) return result;

  if (
    normalizedOverall === 'todos' ||
    normalizedOverall === 'todos os dias' ||
    normalizedOverall === 'diario' ||
    normalizedOverall === 'diaria' ||
    normalizedOverall === 'diariamente' ||
    normalizedOverall === 'integral'
  ) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  // Faixas comuns
  if (/(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sexta|sex|6[ªaºo]?)/i.test(normalizedOverall)) {
    [1, 2, 3, 4, 5].forEach((d) => result.add(d));
  }
  if (/(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sabado|sab|7[ªaºo]?)/i.test(normalizedOverall)) {
    [1, 2, 3, 4, 5, 6].forEach((d) => result.add(d));
  }
  if (/(terca|ter|3[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(quinta|qui|5[ªaºo]?)/i.test(normalizedOverall)) {
    [2, 3, 4].forEach((d) => result.add(d));
  }

  const chunks = normalizedOverall.split(/[,;/+|&]+|\s+e\s+/i);
  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    const subRangeMatch = trimmed.match(/^([^\s\-–—]+(?:-feira)?)\s*(?:[-–—]|(?:\b(?:a|à|ao|ate|até)\b))\s*([^\s\-–—]+(?:-feira)?)$/i);
    if (subRangeMatch) {
      const startIdx = getWeekdayIndexFromToken(subRangeMatch[1]);
      const endIdx = getWeekdayIndexFromToken(subRangeMatch[2]);
      if (startIdx !== null && endIdx !== null) {
        if (startIdx <= endIdx) {
          for (let i = startIdx; i <= endIdx; i++) result.add(i);
        } else {
          for (let i = startIdx; i <= 6; i++) result.add(i);
          for (let i = 0; i <= endIdx; i++) result.add(i);
        }
        continue;
      }
    }

    const singleIdx = getWeekdayIndexFromToken(trimmed);
    if (singleIdx !== null) {
      result.add(singleIdx);
    }
  }

  return result;
}

/**
 * Checa se uma ocorrência de aula está cancelada em uma data específica
 */
function isClassCancelled(
  turmaId: string | undefined,
  turmaNome: string | undefined,
  dateStr: string,
  horario: string | undefined,
  aulasCanceladasList: any[]
): boolean {
  if (!aulasCanceladasList || aulasCanceladasList.length === 0) return false;
  const tIdNorm = normalizeText(turmaId);
  const tNomeNorm = normalizeText(turmaNome);
  const targetData = String(dateStr).trim();

  return aulasCanceladasList.some((ac: any) => {
    if (!ac) return false;
    if ((ac.status || 'cancelada').toLowerCase() === 'revertida') return false;

    const dataInicio = String(ac.data || '').trim();
    const dataFim = String(ac.dataFim || ac.data || '').trim();
    if (!dataInicio || !dataFim || targetData < dataInicio || targetData > dataFim) return false;

    const acTurmaIdNorm = normalizeText(ac.turmaId);
    const acTurmaNomeNorm = normalizeText(ac.turmaNome);
    const isGlobalRecesso =
      (acTurmaIdNorm === '*' || acTurmaNomeNorm === 'todas as turmas') &&
      (String(ac.motivo || '').toLowerCase().includes('recesso geral') || String(ac.id || '').startsWith('recesso-geral'));

    const matchesTurma =
      isGlobalRecesso ||
      (tIdNorm && acTurmaIdNorm === tIdNorm) ||
      (tNomeNorm && acTurmaNomeNorm === tNomeNorm) ||
      (tIdNorm && acTurmaNomeNorm.includes(tIdNorm)) ||
      (tNomeNorm && (acTurmaNomeNorm.includes(tNomeNorm) || tNomeNorm.includes(acTurmaNomeNorm)));

    if (!matchesTurma) return false;

    if (ac.horario && horario) {
      const acH = String(ac.horario).substring(0, 5);
      const tgtH = String(horario).substring(0, 5);
      if (acH && tgtH && acH !== tgtH) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Reconciliação server-side de faltas expiradas (prazo de 24h sem justificativa).
 * 
 * Executa automaticamente para TODOS os alunos (mesmo os que nunca logam),
 * identificando aulas passadas cujo prazo encerrou e inserindo o registro oficial
 * de falta na tabela dedicada `justificativas_faltas`.
 * 
 * Idempotente: execuções repetidas não criam duplicidades.
 */
export async function runServerAbsenceReconciliation(
  state: Record<string, any>,
  options: { force?: boolean } = {}
): Promise<{
  newOfficializedCount: number;
  officialized: any[];
  durationMs: number;
}> {
  const startTime = Date.now();

  // D1 begins with an intentionally clean academic cycle. Avoid auto-generating
  // expired absences from the preceding cycle unless explicitly enabled later.
  if (isD1Driver() && process.env.ACBJJ_D1_ENABLE_AUTOMATIC_ABSENCE_RECONCILIATION !== 'true') {
    return {
      newOfficializedCount: 0,
      officialized: [],
      durationMs: Date.now() - startTime,
    };
  }

  // Throttling: se já rodou recentemente e não é forçado, encerra imediatamente (custo ~0ms)
  if (!options.force && startTime - lastAbsenceReconciliationMs < RECONCILIATION_THROTTLE_MS) {
    return {
      newOfficializedCount: 0,
      officialized: [],
      durationMs: Date.now() - startTime,
    };
  }

  lastAbsenceReconciliationMs = startTime;

  if (!isDatabaseUrlConfigured || !state || !Array.isArray(state.alunos) || state.alunos.length === 0) {
    return {
      newOfficializedCount: 0,
      officialized: [],
      durationMs: Date.now() - startTime,
    };
  }

  const spNow = getSaoPauloDateInfo();
  const [nowY, nowM, nowD] = spNow.dateStr.split('-').map(Number);
  const baseToday = new Date(nowY, nowM - 1, nowD, 12, 0, 0);

  // Janela retroativa de até 30 dias (de ontem até 30 dias atrás)
  // Apenas datas cujo prazo de 24h já expirou estritamente (D+2 00:00:00 Brasília)
  const candidateDates: Array<{ dateStr: string; dayOfWeek: number; dayName: string }> = [];
  for (let i = 1; i <= 30; i++) {
    const d = new Date(baseToday);
    d.setDate(baseToday.getDate() - i);
    const dSp = getSaoPauloDateInfo(d);
    if (dSp.dateStr < ACADEMIC_CYCLE_START_DATE) continue;
    const deadline = computeAbsenceDeadline(dSp.dateStr, startTime);
    if (deadline.isExpired) {
      candidateDates.push({
        dateStr: dSp.dateStr,
        dayOfWeek: dSp.dayOfWeek,
        dayName: dSp.dayName,
      });
    }
  }

  if (candidateDates.length === 0) {
    return {
      newOfficializedCount: 0,
      officialized: [],
      durationMs: Date.now() - startTime,
    };
  }

  // 1. Indexação O(1) de justificativas existentes (alunoId_data e userId_data)
  const existingJustSet = new Set<string>();
  const justList = Array.isArray(state.justificativasFaltas) ? state.justificativasFaltas : [];
  for (const j of justList) {
    if (!j) continue;
    const d = (j.data || j.dataFalta || '').trim();
    if (!d) continue;
    if (j.alunoId) existingJustSet.add(`${String(j.alunoId).trim()}_${d}`);
    if (j.userId) existingJustSet.add(`${String(j.userId).trim()}_${d}`);
  }

  // 2. Indexação O(1) de presenças confirmadas e pendentes (alunoId_data e userId_data)
  const existingCheckinSet = new Set<string>();
  const checkinsConfirmados = Array.isArray(state.checkinsConfirmados) ? state.checkinsConfirmados : [];
  const checkinsPendentes = Array.isArray(state.checkinsPendentes) ? state.checkinsPendentes : [];
  const rawCheckins = Array.isArray(state.checkins) ? state.checkins : [];

  for (const c of [...checkinsConfirmados, ...checkinsPendentes, ...rawCheckins]) {
    if (!c) continue;
    const d = (c.data || (c.dataHora || '').split('T')[0] || (c.data_hora || '').split('T')[0] || '').trim();
    if (!d) continue;
    if (c.alunoId) existingCheckinSet.add(`${String(c.alunoId).trim()}_${d}`);
    if (c.userId) existingCheckinSet.add(`${String(c.userId).trim()}_${d}`);
  }

  // 3. Indexação de Usuários por ID, UID, CPF e Email
  const usersMap = new Map<string, any>();
  if (Array.isArray(state.usuarios)) {
    for (const u of state.usuarios) {
      if (!u) continue;
      if (u.id != null) usersMap.set(String(u.id).trim(), u);
      if (u.uid) usersMap.set(String(u.uid).trim(), u);
      const cCpf = cleanCpf(u.cpf);
      if (cCpf.length === 11) usersMap.set(cCpf, u);
      if (u.email && !String(u.email).endsWith('@arena.com')) {
        usersMap.set(String(u.email).trim().toLowerCase(), u);
      }
    }
  }

  // 4. Indexação de Turmas
  const allTurmas = Array.isArray(state.turmas) ? state.turmas : [];
  const turmasById = new Map<string, any>();
  const turmasByNormName = new Map<string, any>();
  for (const t of allTurmas) {
    if (!t) continue;
    const tId = String(t.id).trim().toLowerCase();
    turmasById.set(tId, t);
    const nName = normalizeText(t.nome);
    if (nName) turmasByNormName.set(nName, t);
  }

  // 5. Indexação de usuarioTurmas (N:N)
  const usuarioTurmasMap = new Map<string, Set<string>>();
  if (Array.isArray(state.usuarioTurmas)) {
    for (const ut of state.usuarioTurmas) {
      if (!ut) continue;
      const uId = String(ut.usuarioId || '').trim();
      const tId = String(ut.turmaId || '').trim();
      if (uId && tId) {
        let set = usuarioTurmasMap.get(uId);
        if (!set) {
          set = new Set<string>();
          usuarioTurmasMap.set(uId, set);
        }
        set.add(tId.toLowerCase());
      }
    }
  }

  const allSchedules = Array.isArray(state.trainingSchedules) ? state.trainingSchedules : [];
  const aulasCanceladasList = Array.isArray(state.aulasCanceladas) ? state.aulasCanceladas : [];

  const toInsert: any[] = [];

  // 6. Varredura por cada aluno operacional
  for (const aluno of state.alunos) {
    if (!aluno || !aluno.id) continue;

    // Alunos inativos ou desaprovados não geram novas faltas
    if (aluno.aprovado === false || aluno.status === 'inativo') {
      continue;
    }

    const alunoIdStr = String(aluno.id).trim();
    const alunoUserIdStr = aluno.userId ? String(aluno.userId).trim() : null;
    const alunoUsuarioIdStr = aluno.usuarioId ? String(aluno.usuarioId).trim() : null;

    // Vincular com usuário canônico
    const linkedUser =
      (alunoUsuarioIdStr ? usersMap.get(alunoUsuarioIdStr) : null) ||
      (alunoUserIdStr ? usersMap.get(alunoUserIdStr) : null) ||
      usersMap.get(alunoIdStr) ||
      (aluno.cpf ? usersMap.get(cleanCpf(aluno.cpf)) : null) ||
      (aluno.email ? usersMap.get(String(aluno.email).trim().toLowerCase()) : null);

    // Data de corte oficial: maior entre 2026-08-31 e a data de criação/aprovação do aluno
    const effectiveCutoffDate = calculateStudentCutoffDate(aluno, linkedUser).dataCorteEfetiva;

    // Checkins gravados diretamente no registro do aluno
    const studentCheckinsSet = new Set<string>(
      Array.isArray(aluno.checkins) ? aluno.checkins.map((c: any) => String(c).trim()) : []
    );

    // Dias ignorados (neutralizados por exclusão definitiva)
    const ignoradosSet = new Set<string>(
      Array.isArray(aluno.diasIgnoradosFrequencia) ? aluno.diasIgnoradosFrequencia.map((d: any) => String(d).trim()) : []
    );

    // Dias configurados diretamente (ex: "Segunda, Quarta e Sexta")
    const rawStudent = typeof aluno.rawStudent === 'object' ? aluno.rawStudent : {};
    const directDaysStr =
      aluno.diasAula ||
      aluno.dias ||
      aluno.diaSemana ||
      aluno.diasTreino ||
      rawStudent?.diasAula ||
      rawStudent?.diasTreino ||
      linkedUser?.diasAula ||
      linkedUser?.diasTreino;

    const directDayIndices = directDaysStr ? parseScheduleDayIndices(directDaysStr) : null;

    // Turmas vinculadas ao aluno
    const assignedTurmaIds = new Set<string>();
    const assignedTurmaNames = new Set<string>();

    const collectTurmaItem = (val: any) => {
      if (!val) return;
      if (typeof val === 'string' || typeof val === 'number') {
        const str = String(val).trim();
        if (/^\d+$/.test(str)) assignedTurmaIds.add(str.toLowerCase());
        else assignedTurmaNames.add(normalizeText(str));
      } else if (Array.isArray(val)) {
        val.forEach(collectTurmaItem);
      } else if (typeof val === 'object') {
        if (val.id) assignedTurmaIds.add(String(val.id).trim().toLowerCase());
        if (val.turmaId) assignedTurmaIds.add(String(val.turmaId).trim().toLowerCase());
        if (val.nome) {
          const n = String(val.nome).trim();
          if (/^\d+$/.test(n)) assignedTurmaIds.add(n.toLowerCase());
          else assignedTurmaNames.add(normalizeText(n));
        }
      }
    };

    if (Array.isArray(aluno.turmaIds)) aluno.turmaIds.forEach(collectTurmaItem);
    if (Array.isArray(aluno.turmas)) aluno.turmas.forEach(collectTurmaItem);
    if (aluno.turmaId) collectTurmaItem(aluno.turmaId);
    if (aluno.turma) collectTurmaItem(aluno.turma);

    if (linkedUser) {
      if (Array.isArray(linkedUser.turmaIds)) linkedUser.turmaIds.forEach(collectTurmaItem);
      if (Array.isArray(linkedUser.turmas)) linkedUser.turmas.forEach(collectTurmaItem);
      if (linkedUser.turmaId) collectTurmaItem(linkedUser.turmaId);
      if (linkedUser.turma) collectTurmaItem(linkedUser.turma);
    }

    if (alunoUsuarioIdStr && usuarioTurmasMap.has(alunoUsuarioIdStr)) {
      usuarioTurmasMap.get(alunoUsuarioIdStr)!.forEach((tId) => assignedTurmaIds.add(tId));
    }
    if (alunoIdStr && usuarioTurmasMap.has(alunoIdStr)) {
      usuarioTurmasMap.get(alunoIdStr)!.forEach((tId) => assignedTurmaIds.add(tId));
    }

    // Resolver turmas completas do aluno
    const studentTurmasList: any[] = [];
    assignedTurmaIds.forEach((tId) => {
      const found = turmasById.get(tId);
      if (found) studentTurmasList.push(found);
    });
    assignedTurmaNames.forEach((tNorm) => {
      const found = turmasByNormName.get(tNorm);
      if (found && !studentTurmasList.some((st) => String(st.id) === String(found.id))) {
        studentTurmasList.push(found);
      }
    });

    // Schedules pertencentes às turmas do aluno
    const matchedSchedules = allSchedules.filter((sched: any) => {
      if (!sched || sched.status === 'cancelado') return false;
      const sTId = String(sched.turmaId || sched.id || '').trim().toLowerCase();
      const sTNomeNorm = normalizeText(sched.nomeTurma || sched.disciplina || sched.nome || '');
      if (sTId && assignedTurmaIds.has(sTId)) return true;
      if (sTNomeNorm && assignedTurmaNames.has(sTNomeNorm)) return true;
      return false;
    });

    // Avaliar cada data candidata para este aluno
    for (const cand of candidateDates) {
      const dateStr = cand.dateStr;

      // Não considerar datas antes da data oficial de início/aprovação do aluno
      if (dateStr < effectiveCutoffDate) {
        continue;
      }

      // Se o dia foi neutralizado manualmente (diasIgnoradosFrequencia), pula
      if (ignoradosSet.has(dateStr)) {
        continue;
      }

      // Se já tem justificativa (seja pendente, aprovada ou rejeitada), pula
      if (
        existingJustSet.has(`${alunoIdStr}_${dateStr}`) ||
        (alunoUserIdStr && existingJustSet.has(`${alunoUserIdStr}_${dateStr}`)) ||
        (alunoUsuarioIdStr && existingJustSet.has(`${alunoUsuarioIdStr}_${dateStr}`))
      ) {
        continue;
      }

      // Se já tem presença confirmada ou pendente, pula
      if (
        studentCheckinsSet.has(dateStr) ||
        existingCheckinSet.has(`${alunoIdStr}_${dateStr}`) ||
        (alunoUserIdStr && existingCheckinSet.has(`${alunoUserIdStr}_${dateStr}`)) ||
        (alunoUsuarioIdStr && existingCheckinSet.has(`${alunoUsuarioIdStr}_${dateStr}`))
      ) {
        continue;
      }

      // Verificar se o aluno tinha aula obrigatória neste dia
      let hadClass = false;
      let resolvedTurmaName = aluno.turma || 'Turma Cadastrada';
      let resolvedHorario = aluno.horario || 'Horário Oficial';
      let resolvedProf = aluno.professorResponsavelNome || '';
      let targetTurmaId = aluno.turmaId ? String(aluno.turmaId) : undefined;

      // 1. Direct days configurados
      if (directDayIndices && directDayIndices.size > 0) {
        if (directDayIndices.has(cand.dayOfWeek) || normalizeText(directDaysStr).includes(normalizeText(cand.dayName))) {
          const isCancelled = isClassCancelled(targetTurmaId, resolvedTurmaName, dateStr, resolvedHorario, aulasCanceladasList);
          if (!isCancelled) {
            hadClass = true;
          }
        }
      }

      // 2. Se não bateu direto, checar schedules das turmas do aluno
      if (!hadClass && matchedSchedules.length > 0) {
        for (const sched of matchedSchedules) {
          const sIndices = parseScheduleDayIndices(sched.diaSemana);
          if (sIndices.has(cand.dayOfWeek) || (sched.diaSemana && normalizeText(sched.diaSemana).includes(normalizeText(cand.dayName)))) {
            const sTurmaId = String(sched.turmaId || sched.id || '');
            const sTurmaNome = sched.nomeTurma || resolvedTurmaName;
            const sHorario = sched.horario || resolvedHorario;
            const isCancelled = isClassCancelled(sTurmaId, sTurmaNome, dateStr, sHorario, aulasCanceladasList);
            if (!isCancelled) {
              hadClass = true;
              resolvedTurmaName = sTurmaNome;
              resolvedHorario = sHorario;
              resolvedProf = sched.instrutorNome || sched.professorNome || resolvedProf;
              targetTurmaId = sTurmaId;
              break;
            }
          }
        }
      }

      // 3. Checar turmas do aluno diretamente
      if (!hadClass && studentTurmasList.length > 0) {
        for (const t of studentTurmasList) {
          if (!t || t.status === 'cancelado' || t.status === 'inativa') continue;
          const tIndices = parseScheduleDayIndices(t.diaSemana || t.dias);
          if (tIndices.has(cand.dayOfWeek) || (t.diaSemana && normalizeText(t.diaSemana).includes(normalizeText(cand.dayName)))) {
            const isCancelled = isClassCancelled(t.id, t.nome, dateStr, t.horario, aulasCanceladasList);
            if (!isCancelled) {
              hadClass = true;
              resolvedTurmaName = t.nome || resolvedTurmaName;
              resolvedHorario = t.horario || resolvedHorario;
              resolvedProf = t.instrutorNome || t.professorNome || resolvedProf;
              targetTurmaId = String(t.id);
              break;
            }
          }
        }
      }

      // Se teve aula, não compareceu e o prazo de justificativa expirou: OFICIALIZAR FALTA
      if (hadClass) {
        // ID determinístico para garantir idempotência estrita (alunoId + data)
        const newJustId = `just_auto_${alunoIdStr}_${dateStr.replace(/-/g, '')}`;

        const newJust = {
          id: newJustId,
          alunoId: alunoIdStr,
          userId: alunoUserIdStr || (alunoUsuarioIdStr ? alunoUsuarioIdStr : undefined),
          alunoNome: aluno.nome,
          turma: resolvedTurmaName,
          horario: resolvedHorario,
          professorNome: resolvedProf,
          data: dateStr,
          dataFalta: dateStr,
          dataEnvio: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
          motivo: MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA,
          resposta: MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA,
          analisadoPor: 'Sistema Oficial (Prazo Expirado)',
          dataAnalise: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
          status: 'rejeitada',
          automatica: true,
        };

        toInsert.push(newJust);

        // Atualizar Set em memória imediatamente para evitar qualquer duplicidade no mesmo loop
        existingJustSet.add(`${alunoIdStr}_${dateStr}`);
        if (alunoUserIdStr) existingJustSet.add(`${alunoUserIdStr}_${dateStr}`);
        if (alunoUsuarioIdStr) existingJustSet.add(`${alunoUsuarioIdStr}_${dateStr}`);
      }
    }
  }

  // 7. Persistência em lote na tabela dedicada do banco de dados (schema.justificativasFaltas)
  if (toInsert.length > 0) {
    for (const item of toInsert) {
      try {
        await db
          .insert(schema.justificativasFaltas)
          .values({
            id: item.id,
            alunoId: item.alunoId,
            dataFalta: item.dataFalta,
            motivo: item.motivo,
            status: 'rejeitada',
            rawJustificativa: item,
          })
          .onConflictDoNothing();

        // Gamification Ledger: debitar -100 XP por falta oficializada de forma idempotente
        if (item.alunoId && isDatabaseUrlConfigured) {
          registerPenalidadeFaltaLedger(
            item.alunoId,
            item.id,
            item.dataFalta,
            {
              autorId: 'system',
              autorNome: 'Sistema Oficial (Prazo Expirado)',
              motivo: MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA,
            }
          ).catch((penErr) => console.warn(`[Absence Reconciliation] Erro ao registrar penalidade de -100 XP para falta ${item.id}:`, penErr));
        }
      } catch (insertErr) {
        console.warn(`[Absence Reconciliation] Erro ao persistir falta auto-oficializada ${item.id}:`, insertErr);
      }
    }

    // Refletir no estado em memória para que a resposta atual já contenha os registros
    if (Array.isArray(state.justificativasFaltas)) {
      state.justificativasFaltas = [...toInsert, ...state.justificativasFaltas];
    } else {
      state.justificativasFaltas = toInsert;
    }

    console.log(
      `[Absence Reconciliation] Oficializadas automaticamente ${toInsert.length} faltas expiradas (24h) no servidor.`
    );
  }

  // 8. Garantir sincronização contínua de quaisquer faltas rejeitadas pendentes de débito no ledger
  if (isDatabaseUrlConfigured) {
    try {
      await syncUnpenalizedAbsencesToLedger({
        authorId: 'system_auto_sync',
        authorNome: 'Sistema Oficial (Reconciliação Automática)',
      });
    } catch (syncErr) {
      console.warn('[Absence Reconciliation] Aviso na sincronização complementar do ledger:', syncErr);
    }
  }

  const durationMs = Date.now() - startTime;
  return {
    newOfficializedCount: toInsert.length,
    officialized: toInsert,
    durationMs,
  };
}
