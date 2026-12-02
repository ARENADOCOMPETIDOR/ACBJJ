import { and, desc, eq } from 'drizzle-orm';
import {
  db,
  pool,
  isDatabaseUrlConfigured,
  ensureProvaTentativasSchema,
  ensureProvasEnviadasSchema,
} from './db.js';
import * as schema from './schema.js';
import { isStrictAdmin } from './auth.js';
import {
  isStaffOnlyExamServer,
  normalizeExamLifecycle,
} from './exam-schedule-service.js';
import {
  authorizeTeacherStudentAttemptAccess,
  dbRowToAttempt,
  reconcileAttemptOnResume,
  ServerExamAttempt,
  TeacherAttemptCallerInput,
} from './exam-attempt-service.js';
import {
  ConsolidatedExamReport,
  consolidateExamResults,
  isStudentOperationalEligibleForExams,
  isStudentTargetedByExam,
} from '../../src/utils/examResultsConsolidation.js';

export function buildAuthorizedExamResultsReport(params: {
  caller: TeacherAttemptCallerInput | null | undefined;
  exam: any;
  students: any[];
  users?: any[];
  turmas?: any[];
  turmaProfessoresRows?: any[];
  usuarioTurmasRows?: Array<{ usuarioId: string; turmaId: string }>;
  attempts?: ServerExamAttempt[];
  nowMs?: number;
}):
  | {
      ok: true;
      report: ConsolidatedExamReport;
      serverTimeMs: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    } {
  const {
    caller,
    exam,
    students = [],
    users = [],
    turmas = [],
    turmaProfessoresRows = [],
    usuarioTurmasRows = [],
    attempts = [],
    nowMs = Date.now(),
  } = params;

  const baseAuth = authorizeTeacherStudentAttemptAccess({
    caller,
    exam: { ...exam, professorId: null, professor: null },
    student: undefined,
    turmas,
    turmaProfessoresRows,
    usuarioTurmaIds: [],
  });

  if (!caller || (!caller.tipo && !caller.uid && !caller.id && !caller.userNumericId)) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
      error: 'Autenticação obrigatória para acessar resultados consolidados das provas.',
    };
  }

  const role = String(caller.tipo || '').trim().toLowerCase();
  if (role === 'aluno') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Alunos não possuem acesso à central consolidada de resultados.',
    };
  }
  if (role === 'instrutor') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Instrutores não possuem acesso aos resultados consolidados das provas teóricas.',
    };
  }

  if (isStaffOnlyExamServer(exam)) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_STAFF_EXAM',
      error: 'Esta central consulta apenas provas teóricas de alunos.',
    };
  }

  const callerIsStrictAdmin =
    Boolean(caller.isStrictAdmin) ||
    role === 'admin' ||
    Boolean(caller.admin) ||
    isStrictAdmin(caller);

  if (role !== 'professor' && !callerIsStrictAdmin) {
    if ('error' in baseAuth) {
      return {
        ok: false,
        status: 403,
        code: baseAuth.code,
        error: baseAuth.error,
      };
    }
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Perfil sem permissão para acessar resultados de provas.',
    };
  }

  const usuarioTurmasMap = new Map<string, string[]>();
  for (const row of usuarioTurmasRows || []) {
    if (!row?.usuarioId || !row?.turmaId) continue;
    const key = String(row.usuarioId).trim();
    const tid = String(row.turmaId).trim();
    if (!key || !tid) continue;
    const existing = usuarioTurmasMap.get(key) || [];
    if (!existing.includes(tid)) existing.push(tid);
    usuarioTurmasMap.set(key, existing);
  }

  // Also index usuarioTurmas by numeric user.id <-> user.uid so student.userId lookups always hit
  const usersByNumericId = new Map<string, any>();
  const usersByUid = new Map<string, any>();
  for (const u of users || []) {
    if (!u) continue;
    if (u.id !== undefined && u.id !== null) usersByNumericId.set(String(u.id).trim(), u);
    if (u.uid) usersByUid.set(String(u.uid).trim(), u);
  }

  const resolveStudentTurmaIds = (student: any): string[] => {
    const userRef = student?.userId ?? student?.usuarioId ?? null;
    const linkedUser =
      (userRef !== null && userRef !== undefined
        ? usersByNumericId.get(String(userRef).trim()) || usersByUid.get(String(userRef).trim())
        : undefined) || null;
    const set = new Set<string>();
    [userRef, linkedUser?.id, linkedUser?.uid].forEach((k) => {
      if (k !== undefined && k !== null) {
        const list = usuarioTurmasMap.get(String(k).trim());
        if (list) list.forEach((tid) => set.add(tid));
      }
    });
    return Array.from(set);
  };

  let scopedStudents = students;

  if (!callerIsStrictAdmin) {
    const callerIds = new Set(
      [caller.id, caller.userNumericId, caller.uid, caller.userUid]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        .map((v) => String(v).trim().toLowerCase())
    );
    const examProfId =
      exam?.professorId !== undefined && exam?.professorId !== null
        ? String(exam.professorId).trim().toLowerCase()
        : '';
    const isExamOwner = Boolean(examProfId && callerIds.has(examProfId));

    // Check if caller is assigned to any student targeted by this exam
    const eligibleTargetStudents = (students || []).filter((s) => {
      const userRef = s?.userId ?? s?.usuarioId ?? null;
      const linkedUser =
        (userRef !== null && userRef !== undefined
          ? usersByNumericId.get(String(userRef).trim()) || usersByUid.get(String(userRef).trim())
          : undefined) || null;
      if (!isStudentOperationalEligibleForExams(s, linkedUser)) return false;
      const uTurmas = resolveStudentTurmaIds(s);
      return isStudentTargetedByExam(exam, s, turmas, uTurmas);
    });

    const examWithoutOwnerShortcut = { ...exam, professorId: null, professor: null };
    const teacherLinkedStudents = eligibleTargetStudents.filter((s) => {
      const uTurmas = resolveStudentTurmaIds(s);
      const check = authorizeTeacherStudentAttemptAccess({
        caller,
        exam: examWithoutOwnerShortcut,
        student: s,
        turmas,
        turmaProfessoresRows,
        usuarioTurmaIds: uTurmas,
      });
      return check.allowed;
    });

    // If exam targets a specific turma/student and caller is linked to that turma via turma_professores/turmas,
    // check class-level link even if the class currently has 0 enrolled students.
    let hasTargetTurmaAssignment = false;
    const targetTurmaId = exam?.turmaId
      ? String(exam.turmaId).trim().toLowerCase()
      : String(exam?.alunoId || '').startsWith('turma:')
      ? String(exam.alunoId).slice(6).trim().toLowerCase()
      : '';
    if (targetTurmaId) {
      hasTargetTurmaAssignment =
        (turmaProfessoresRows || []).some(
          (tp) =>
            String(tp.turmaId || '').trim().toLowerCase() === targetTurmaId &&
            callerIds.has(String(tp.professorId || '').trim().toLowerCase())
        ) ||
        (turmas || []).some(
          (t) =>
            String(t.id || '').trim().toLowerCase() === targetTurmaId &&
            (callerIds.has(String(t.professorId || '').trim().toLowerCase()) ||
              callerIds.has(String(t.instrutorId || '').trim().toLowerCase()))
        );
    }

    if (!isExamOwner && !hasTargetTurmaAssignment && teacherLinkedStudents.length === 0) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        error: 'Você não possui vínculo docente com esta avaliação ou seus alunos.',
      };
    }

    // Even if teacher is exam owner, on student-scoped report show only students canonically linked to that teacher
    // (or specific target if teacher directly sent an individual exam).
    const isIndividualExamByOwner =
      isExamOwner &&
      String(exam?.publicoAlvoTipo || '').trim() === 'aluno_especifico';
    scopedStudents = isIndividualExamByOwner ? eligibleTargetStudents : teacherLinkedStudents;
  }

  const report = consolidateExamResults({
    exam,
    students: scopedStudents,
    users,
    turmas,
    usuarioTurmasMap,
    attempts,
    nowMs,
  });

  return {
    ok: true,
    report,
    serverTimeMs: nowMs,
  };
}

export async function getConsolidatedExamResultsReportFromDb(
  examId: string,
  callerUser: TeacherAttemptCallerInput | null | undefined
): Promise<
  | {
      ok: true;
      report: ConsolidatedExamReport;
      serverTimeMs: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    }
> {
  if (isDatabaseUrlConfigured && pool) {
    await Promise.all([
      ensureProvasEnviadasSchema(pool),
      ensureProvaTentativasSchema(pool),
    ]);
  }

  const examIdStr = String(examId || '').trim();
  if (!examIdStr) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EXAM_ID',
      error: 'ID da prova é obrigatório.',
    };
  }

  const nowMs = Date.now();
  const [examRows, attemptRows, studentRows, userRows, turmaRows, turmaProfRows, usuarioTurmaRows] =
    await Promise.all([
      db.select().from(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, examIdStr)).limit(1),
      db
        .select()
        .from(schema.provaTentativas)
        .where(
          and(
            eq(schema.provaTentativas.examId, examIdStr),
            eq(schema.provaTentativas.participantType, 'aluno')
          )
        )
        .orderBy(desc(schema.provaTentativas.attemptNumber), desc(schema.provaTentativas.updatedAt)),
      db.select().from(schema.alunos),
      db.select().from(schema.users),
      db.select().from(schema.turmas),
      db.select().from(schema.turmaProfessores),
      db.select().from(schema.usuarioTurmas),
    ]);

  if (!examRows || examRows.length === 0) {
    return {
      ok: false,
      status: 404,
      code: 'EXAM_NOT_FOUND',
      error: 'Prova teórica não encontrada.',
    };
  }

  const rawExamRecord = examRows[0];
  const exam = normalizeExamLifecycle(
    (rawExamRecord.rawProva as any) || rawExamRecord,
    rawExamRecord,
    nowMs
  ).exam;

  // Reconcile any open overdue sequential attempt so report accurately reflects expired questions
  const reconciledAttempts: ServerExamAttempt[] = [];
  for (const row of attemptRows) {
    const parsed = dbRowToAttempt(row);
    if (parsed.status === 'em_andamento') {
      const { attempt: updatedAttempt } = reconcileAttemptOnResume(parsed, exam, nowMs);
      reconciledAttempts.push(updatedAttempt);
    } else {
      reconciledAttempts.push(parsed);
    }
  }

  const mappedStudents = studentRows.map((s) => {
    const raw = (s.rawStudent && typeof s.rawStudent === 'object' ? s.rawStudent : {}) as any;
    return {
      ...raw,
      id: s.id,
      userId: s.userId,
      nome: s.nome || raw.nome || '',
      faixa: s.faixa || raw.faixa || 'Branca',
      grau: raw.grau ?? (s.graus !== null && s.graus !== undefined ? `${s.graus}º Grau` : '0º Grau'),
      turma: raw.turma ?? '',
      professorResponsavel: s.professorResponsavel || raw.professorResponsavel || '',
      ativo: raw.ativo !== undefined ? raw.ativo : s.status !== 'inativo',
    };
  });

  const mappedUsers = userRows.map((u) => {
    const raw = (u.rawUser && typeof u.rawUser === 'object' ? u.rawUser : {}) as any;
    return {
      ...raw,
      id: u.id,
      uid: u.uid,
      nome: raw.nome || u.name || '',
      name: u.name || raw.nome || '',
      email: u.email || raw.email || '',
      tipo: u.tipo || raw.tipo || 'aluno',
      aprovado: raw.aprovado !== undefined ? Boolean(raw.aprovado) : u.status !== 'pendente' && u.status !== 'rejeitado',
      ativo: raw.ativo !== undefined ? Boolean(raw.ativo) : u.status !== 'inativo',
    };
  });

  const mappedTurmas = turmaRows.map((t) => ({
    ...((t.rawTurma as any) || {}),
    id: t.id,
    nome: t.nome,
    professor: t.professor,
    professorId: t.professorId,
    instrutorId: t.instrutorId,
    instrutorNome: t.instrutorNome,
  }));

  return buildAuthorizedExamResultsReport({
    caller: callerUser,
    exam,
    students: mappedStudents,
    users: mappedUsers,
    turmas: mappedTurmas,
    turmaProfessoresRows: turmaProfRows,
    usuarioTurmasRows: usuarioTurmaRows.map((ut) => ({
      usuarioId: String(ut.usuarioId),
      turmaId: String(ut.turmaId),
    })),
    attempts: reconciledAttempts,
    nowMs,
  });
}
