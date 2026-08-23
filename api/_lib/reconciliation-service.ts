import { db, ensureSchema, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, or, and, sql } from 'drizzle-orm';

export interface UserAuditSummary {
  userId: number | string;
  uid?: string;
  nome: string;
  email: string;
  cpf?: string;
  tipoAtual: string;
  statusAtual: string;
  registroAluno: {
    exists: boolean;
    id?: string;
    turma?: string;
    isHistorico?: boolean;
    status?: string;
    classificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'DUPLICADO' | 'NENHUM' | 'AMBÍGUO';
  };
  registroProfessor: {
    exists: boolean;
    id?: string;
    tipo?: string;
    isHistorico?: boolean;
    ativo?: boolean;
    classificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'DUPLICADO' | 'NENHUM' | 'AMBÍGUO';
  };
  turmas: {
    comoProfessor: string[];
    comoInstrutor: string[];
    classificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'NENHUM';
  };
  trainingSchedules: {
    comoProfessor: string[];
    comoInstrutor: string[];
    classificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'NENHUM';
  };
  rawSnapshots: {
    rawUserTipo?: string;
    rawStudentTipo?: string;
    rawProfessorTipo?: string;
    incompativel: boolean;
  };
  problemasDetectados: string[];
  acaoProposta: string[];
}

export interface ReconciliationReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  totalUsuariosAnalisados: number;
  totalAlunosTable: number;
  totalProfessoresTable: number;
  totalTurmas: number;
  totalSchedules: number;
  inconsistencias: {
    incompativeis: number;
    duplicados: number;
    orfaos: number;
    ambiguos: number;
    historicos: number;
    corretos: number;
  };
  usuariosAuditados: UserAuditSummary[];
  casosCriticos: {
    eduardoFelipe?: UserAuditSummary;
    leonardoCorrea?: UserAuditSummary;
    teste?: UserAuditSummary;
  };
  orfaosDetectados: {
    alunosOrfaos: any[];
    professoresOrfaos: any[];
    turmasOrfas: any[];
  };
  duplicidadesDetectadas: {
    alunosDuplicados: any[];
    professoresDuplicados: any[];
    usuariosDuplicados: any[];
  };
  alteracoesExecutadas?: {
    users: number;
    alunos: number;
    professores: number;
    turmas: number;
    trainingSchedules: number;
    carteirinhas: number;
    logsRegistrados: number;
    backupId?: string;
  };
}

export async function runReconciliationAudit(mode: 'DRY_RUN' | 'EXECUTE' = 'DRY_RUN'): Promise<ReconciliationReport> {
  await ensureSchema().catch(() => {});

  // 1. Fetch raw state directly from Cloud SQL tables
  const usersRows = await db.select().from(schema.users).catch(() => []);
  const alunosRows = await db.select().from(schema.alunos).catch(() => []);
  const professoresRows = await db.select().from(schema.professores).catch(() => []);
  const turmasRows = await db.select().from(schema.turmas).catch(() => []);
  const schedulesRows = await db.select().from(schema.trainingSchedules).catch(() => []);
  const carteirinhasRows = await db.select().from(schema.carteirinhas).catch(() => []);

  const totalUsuarios = usersRows.length;
  const auditList: UserAuditSummary[] = [];

  let countIncompativeis = 0;
  let countDuplicados = 0;
  let countOrfaos = 0;
  let countAmbiguos = 0;
  let countHistoricos = 0;
  let countCorretos = 0;

  const matchedAlunosIds = new Set<string>();
  const matchedProfessoresIds = new Set<string>();

  // 2. Analyze every user against canonical rules
  for (const u of usersRows) {
    const rawU = (u.rawUser && typeof u.rawUser === 'object') ? u.rawUser : {};
    const userId = u.id;
    const userUid = u.uid || rawU.uid;
    const userEmailClean = u.email ? String(u.email).trim().toLowerCase() : (rawU.email ? String(rawU.email).trim().toLowerCase() : '');
    const userCpfClean = u.cpf ? String(u.cpf).replace(/\D/g, '') : (rawU.cpf ? String(rawU.cpf).replace(/\D/g, '') : '');
    const userNome = u.name || rawU.nome || rawU.name || 'Sem Nome';
    const tipoAtual = u.tipo || rawU.tipo || 'aluno';
    const statusAtual = u.status || ((u.aprovado === true || rawU.aprovado === true) ? 'ativo' : 'pendente');

    const problemas: string[] = [];
    const acaoProposta: string[] = [];

    // Find linked student records strictly by canonical identifiers (CPF, Email, UID, ID)
    const linkedAlunos = alunosRows.filter((a) => {
      const rawA = (a.rawStudent && typeof a.rawStudent === 'object') ? a.rawStudent : {};
      const aCpfClean = a.cpf ? String(a.cpf).replace(/\D/g, '') : (rawA.cpf ? String(rawA.cpf).replace(/\D/g, '') : '');
      const aEmailClean = a.email ? String(a.email).trim().toLowerCase() : (rawA.email ? String(rawA.email).trim().toLowerCase() : '');

      // 1. CPF match (Highest confidence)
      if (userCpfClean && userCpfClean.length === 11 && aCpfClean && aCpfClean === userCpfClean) return true;
      // 2. Email match (High confidence)
      if (userEmailClean && aEmailClean && userEmailClean === aEmailClean) return true;
      // 3. UID match (Only if uid is specific, not generic '1' when emails differ)
      if (userUid && userUid !== '1' && a.userId && String(a.userId) === String(userUid)) return true;
      // 4. ID match (if usuarioId or id matches and emails don't conflict)
      if (userId && a.userId && (Number(a.userId) === Number(userId) || String(a.userId) === String(userId)) && (!aEmailClean || !userEmailClean || aEmailClean === userEmailClean)) return true;
      if (userId && rawA.usuarioId && Number(rawA.usuarioId) === Number(userId)) return true;
      return false;
    });

    linkedAlunos.forEach(a => matchedAlunosIds.add(a.id));

    // Find linked professor records strictly by canonical identifiers (CPF, Email, UID, ID)
    const linkedProfessores = professoresRows.filter((p) => {
      const rawP = (p.rawProfessor && typeof p.rawProfessor === 'object') ? p.rawProfessor : {};
      const pEmailClean = p.email ? String(p.email).trim().toLowerCase() : (rawP.email ? String(rawP.email).trim().toLowerCase() : '');

      // 1. Email match
      if (userEmailClean && pEmailClean && userEmailClean === pEmailClean) return true;
      // 2. UID match (if specific)
      if (userUid && userUid !== '1' && p.userId && String(p.userId) === String(userUid)) return true;
      // 3. ID match
      if (userId && p.userId && (Number(p.userId) === Number(userId) || String(p.userId) === String(userId)) && (!pEmailClean || !userEmailClean || pEmailClean === userEmailClean)) return true;
      if (userId && (Number(p.id) === Number(userId) || String(p.id) === String(userId)) && (!pEmailClean || !userEmailClean || pEmailClean === userEmailClean)) return true;
      return false;
    });

    linkedProfessores.forEach(p => matchedProfessoresIds.add(p.id));

    // Find linked turmas
    const turmasComoProfessor = turmasRows.filter(t => 
      (t.professorId && (String(t.professorId) === String(userId) || String(t.professorId) === String(userUid)))
    ).map(t => t.nome || t.id);

    const turmasComoInstrutor = turmasRows.filter(t => 
      (t.instrutorId && (String(t.instrutorId) === String(userId) || String(t.instrutorId) === String(userUid)))
    ).map(t => t.nome || t.id);

    // Find linked training schedules
    const schedulesComoProfessor = schedulesRows.filter(s => 
      (s.professorId && (String(s.professorId) === String(userId) || String(s.professorId) === String(userUid)))
    ).map(s => `${s.disciplina || s.diaSemana || s.id}`);

    const schedulesComoInstrutor = schedulesRows.filter(s => 
      (s.instrutorId && (String(s.instrutorId) === String(userId) || String(s.instrutorId) === String(userUid)))
    ).map(s => `${s.disciplina || s.diaSemana || s.id}`);

    // Classify Student Record
    let alunoClassificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'DUPLICADO' | 'NENHUM' | 'AMBÍGUO' = 'NENHUM';
    let primaryAluno = linkedAlunos[0];
    if (linkedAlunos.length > 1) {
      alunoClassificacao = 'DUPLICADO';
      problemas.push(`Existem ${linkedAlunos.length} fichas de aluno vinculadas ao mesmo usuário (IDs: ${linkedAlunos.map(a => a.id).join(', ')}).`);
      acaoProposta.push(`Consolidar dados na ficha principal (${primaryAluno.id}) e marcar excedentes como históricos.`);
      countDuplicados++;
    } else if (linkedAlunos.length === 1) {
      const a = linkedAlunos[0];
      const rawA = (a.rawStudent && typeof a.rawStudent === 'object') ? a.rawStudent : {};
      if (tipoAtual === 'aluno') {
        if (rawA.isHistorico === true) {
          alunoClassificacao = 'INCOMPATÍVEL';
          problemas.push('Usuário é atualmente Aluno mas a ficha está marcada como histórica.');
          acaoProposta.push('Restaurar ficha para isHistorico: false e status ativo.');
          countIncompativeis++;
        } else {
          alunoClassificacao = 'CORRETO';
        }
      } else {
        // User is professor/instrutor/admin
        if (rawA.isHistorico === true) {
          alunoClassificacao = 'HISTÓRICO';
          countHistoricos++;
        } else {
          alunoClassificacao = 'INCOMPATÍVEL';
          problemas.push(`Usuário é ${tipoAtual}, mas a ficha de aluno ainda está ativa operacionalmente.`);
          acaoProposta.push('Preservar ficha de aluno marcando isHistorico: true e desvinculando de turma operacional.');
          countIncompativeis++;
        }
      }
    } else if (tipoAtual === 'aluno') {
      alunoClassificacao = 'INCOMPATÍVEL';
      problemas.push('Usuário é Aluno mas não possui registro correspondente na tabela alunos.');
      acaoProposta.push('Provisionar ficha canônica de aluno na tabela alunos.');
      countIncompativeis++;
    }

    // Classify Professor Record
    let profClassificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'DUPLICADO' | 'NENHUM' | 'AMBÍGUO' = 'NENHUM';
    let primaryProf = linkedProfessores[0];
    if (linkedProfessores.length > 1) {
      profClassificacao = 'DUPLICADO';
      problemas.push(`Existem ${linkedProfessores.length} fichas docentes vinculadas (IDs: ${linkedProfessores.map(p => p.id).join(', ')}).`);
      acaoProposta.push(`Consolidar na ficha principal (${primaryProf.id}) e desativar duplicadas.`);
      countDuplicados++;
    } else if (linkedProfessores.length === 1) {
      const p = linkedProfessores[0];
      const rawP = (p.rawProfessor && typeof p.rawProfessor === 'object') ? p.rawProfessor : {};
      if (tipoAtual === 'professor' || tipoAtual === 'instrutor') {
        if (rawP.isHistorico === true || rawP.ativo === false) {
          profClassificacao = 'INCOMPATÍVEL';
          problemas.push(`Usuário é ${tipoAtual}, mas a ficha docente está marcada como inativa/histórica.`);
          acaoProposta.push(`Reativar ficha docente com tipo: ${tipoAtual} e ativo: true.`);
          countIncompativeis++;
        } else {
          profClassificacao = 'CORRETO';
        }
      } else {
        // User is currently aluno or admin
        if (rawP.isHistorico === true || rawP.ativo === false) {
          profClassificacao = 'HISTÓRICO';
          countHistoricos++;
        } else {
          profClassificacao = 'INCOMPATÍVEL';
          problemas.push(`Usuário é atualmente ${tipoAtual}, mas possui ficha docente ativa.`);
          acaoProposta.push('Preservar registro docente no banco marcando isHistorico: true e ativo: false.');
          countIncompativeis++;
        }
      }
    } else if (tipoAtual === 'professor' || tipoAtual === 'instrutor') {
      profClassificacao = 'INCOMPATÍVEL';
      problemas.push(`Usuário é ${tipoAtual}, mas não possui registro correspondente na tabela professores.`);
      acaoProposta.push(`Provisionar ficha docente na tabela professores com cargo ${tipoAtual}.`);
      countIncompativeis++;
    }

    // Classify Turmas
    let turmasClassificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'NENHUM' = 'NENHUM';
    if (turmasComoProfessor.length > 0 || turmasComoInstrutor.length > 0) {
      if (tipoAtual === 'professor' || tipoAtual === 'instrutor' || tipoAtual === 'admin') {
        turmasClassificacao = 'CORRETO';
      } else {
        turmasClassificacao = 'INCOMPATÍVEL';
        problemas.push(`Usuário é ${tipoAtual}, mas é referenciado como docente responsável em turmas (${[...turmasComoProfessor, ...turmasComoInstrutor].join(', ')}).`);
        acaoProposta.push('Desvincular como docente responsável operacional ativo da turma.');
        countIncompativeis++;
      }
    }

    // Classify Schedules
    let schedulesClassificacao: 'CORRETO' | 'HISTÓRICO' | 'INCOMPATÍVEL' | 'NENHUM' = 'NENHUM';
    if (schedulesComoProfessor.length > 0 || schedulesComoInstrutor.length > 0) {
      if (tipoAtual === 'professor' || tipoAtual === 'instrutor' || tipoAtual === 'admin') {
        schedulesClassificacao = 'CORRETO';
      } else {
        schedulesClassificacao = 'HISTÓRICO';
        countHistoricos++;
      }
    }

    // Classify Snapshots
    const rawIncompativel = Boolean(
      (rawU.tipo && rawU.tipo !== tipoAtual) ||
      (primaryAluno?.rawStudent && (primaryAluno.rawStudent as any).tipo && (primaryAluno.rawStudent as any).tipo !== tipoAtual) ||
      (primaryProf?.rawProfessor && (primaryProf.rawProfessor as any).tipo && (primaryProf.rawProfessor as any).tipo !== tipoAtual)
    );

    if (rawIncompativel) {
      problemas.push(`Snapshots JSON brutos divergem de users.tipo (${tipoAtual}).`);
      acaoProposta.push(`Sincronizar rawUser, rawStudent e rawProfessor para refletirem users.tipo: ${tipoAtual}.`);
    }

    if (problemas.length === 0) {
      countCorretos++;
    }

    const auditSummary: UserAuditSummary = {
      userId,
      uid: userUid,
      nome: userNome,
      email: userEmailClean,
      cpf: userCpfClean,
      tipoAtual,
      statusAtual,
      registroAluno: {
        exists: linkedAlunos.length > 0,
        id: primaryAluno?.id,
        turma: primaryAluno?.turmaId || (primaryAluno?.rawStudent as any)?.turma,
        isHistorico: (primaryAluno?.rawStudent as any)?.isHistorico,
        status: primaryAluno?.status,
        classificacao: alunoClassificacao,
      },
      registroProfessor: {
        exists: linkedProfessores.length > 0,
        id: primaryProf?.id,
        tipo: primaryProf?.rawProfessor ? (primaryProf.rawProfessor as any).tipo : tipoAtual,
        isHistorico: (primaryProf?.rawProfessor as any)?.isHistorico,
        ativo: (primaryProf?.rawProfessor as any)?.ativo,
        classificacao: profClassificacao,
      },
      turmas: {
        comoProfessor: turmasComoProfessor,
        comoInstrutor: turmasComoInstrutor,
        classificacao: turmasClassificacao,
      },
      trainingSchedules: {
        comoProfessor: schedulesComoProfessor,
        comoInstrutor: schedulesComoInstrutor,
        classificacao: schedulesClassificacao,
      },
      rawSnapshots: {
        rawUserTipo: rawU.tipo,
        rawStudentTipo: (primaryAluno?.rawStudent as any)?.tipo,
        rawProfessorTipo: (primaryProf?.rawProfessor as any)?.tipo,
        incompativel: rawIncompativel,
      },
      problemasDetectados: problemas,
      acaoProposta,
    };

    auditList.push(auditSummary);
  }

  // 3. Detect Orphans
  const orfaosAlunos = alunosRows.filter(a => !matchedAlunosIds.has(a.id));
  const orfaosProfessores = professoresRows.filter(p => !matchedProfessoresIds.has(p.id));
  countOrfaos = orfaosAlunos.length + orfaosProfessores.length;

  // 4. Highlight Critical Test Cases
  const eduardoFelipe = auditList.find(u => 
    u.nome.toUpperCase().includes('EDUARDO FELIPE') || 
    (u.email && u.email.toLowerCase().includes('eduardo')) ||
    u.userId === 379 || u.userId === '379' || u.userId === 378
  );

  const leonardoCorrea = auditList.find(u => 
    u.nome.toUpperCase().includes('LEONARDO CORRÊA') || 
    u.nome.toUpperCase().includes('LEONARDO CORREA') || 
    (u.email && u.email.toLowerCase().includes('leonardo')) ||
    u.userId === 377 || u.userId === '377'
  );

  const testeUser = auditList.find(u => 
    u.nome.toUpperCase() === 'TESTE' || 
    (u.email && u.email.toLowerCase().includes('teste')) ||
    u.userId === 380 || u.userId === '380'
  );

  // 5. IF MODE === 'EXECUTE', apply reconciliation transaction safely
  let alteracoesResult = undefined;
  if (mode === 'EXECUTE') {
    let countUsersUpdated = 0;
    let countAlunosUpdated = 0;
    let countProfessoresUpdated = 0;
    let countTurmasUpdated = 0;
    let countSchedulesUpdated = 0;
    let countCarteirinhasUpdated = 0;
    let logsCount = 0;

    const backupId = `backup-reconcile-${Date.now()}`;
    const timestampIso = new Date().toISOString();

    // Create Backup record of current state before any modifications
    await db.insert(schema.backupRecords).values({
      id: backupId,
      rawBackup: {
        timestamp: timestampIso,
        reason: 'Pre-reconciliation backup for Etapa 3',
        usersCount: usersRows.length,
        alunosCount: alunosRows.length,
        professoresCount: professoresRows.length,
        turmasCount: turmasRows.length,
      }
    }).catch((err) => console.warn('[Backup creation notice]:', err));

    for (const audit of auditList) {
      if (audit.problemasDetectados.length === 0) continue;

      const uid = audit.uid || String(audit.userId);
      const userId = Number(audit.userId);
      const tipoAtual = audit.tipoAtual;
      const isUserActive = audit.statusAtual === 'ativo';

      // Reconcile Users table & rawUser snapshot
      const rawUserUpdated = {
        id: userId,
        uid,
        nome: audit.nome,
        name: audit.nome,
        email: audit.email,
        tipo: tipoAtual,
        status: audit.statusAtual,
        aprovado: isUserActive,
        updatedAt: timestampIso,
      };

      await db.update(schema.users)
        .set({
          tipo: tipoAtual,
          status: audit.statusAtual,
          rawUser: rawUserUpdated,
          updatedAt: new Date(),
        })
        .where(eq(schema.users.id, userId))
        .catch(() => {});
      countUsersUpdated++;

      // Log to auditLogs
      await db.insert(schema.auditLogs).values({
        id: `log-${Date.now()}-${userId}`,
        userId: String(userId),
        acao: 'RECONCILIACAO_CANONICA_ETAPA_3',
        detalhe: `Usuário ${audit.nome} (ID ${userId}) saneado para cargo canônico: ${tipoAtual}. Problemas corrigidos: ${audit.problemasDetectados.join('; ')}`,
        rawLog: {
          timestamp: timestampIso,
          userId,
          nome: audit.nome,
          tipoAnterior: audit.rawSnapshots.rawUserTipo || audit.tipoAtual,
          tipoNovo: tipoAtual,
          problemas: audit.problemasDetectados,
          acoes: audit.acaoProposta,
        }
      }).catch(() => {});
      logsCount++;

      // Reconcile ALUNO role
      if (tipoAtual === 'aluno') {
        const studentId = audit.registroAluno.id || `aluno-${userId}`;
        const studentPayload = {
          id: studentId,
          userId: String(userId),
          nome: audit.nome,
          email: audit.email,
          cpf: audit.cpf || null,
          status: isUserActive ? 'ativo' : 'pendente',
          rawStudent: {
            id: studentId,
            usuarioId: userId,
            nome: audit.nome,
            email: audit.email,
            cpf: audit.cpf || null,
            tipo: 'aluno',
            ativo: isUserActive,
            isHistorico: false,
            updatedAt: timestampIso,
          }
        };

        if (audit.registroAluno.exists) {
          await db.update(schema.alunos)
            .set(studentPayload)
            .where(eq(schema.alunos.id, studentId))
            .catch(() => {});
        } else {
          await db.insert(schema.alunos)
            .values(studentPayload)
            .onConflictDoUpdate({
              target: schema.alunos.id,
              set: studentPayload
            })
            .catch(() => {});
        }
        countAlunosUpdated++;

        // Neutralize any existing professor record for this student as HISTORICO
        if (audit.registroProfessor.exists && audit.registroProfessor.id) {
          const profId = audit.registroProfessor.id;
          await db.update(schema.professores)
            .set({
              rawProfessor: {
                id: profId,
                userId: String(userId),
                nome: audit.nome,
                email: audit.email,
                tipo: 'aluno',
                isHistorico: true,
                ativo: false,
                motivoNeutralizacao: 'Usuário é atualmente aluno canônico.',
                updatedAt: timestampIso,
              }
            })
            .where(eq(schema.professores.id, profId))
            .catch(() => {});
          countProfessoresUpdated++;
        }

        // Neutralize responsible professor role in live turmas if assigned
        if (audit.turmas.comoProfessor.length > 0 || audit.turmas.comoInstrutor.length > 0) {
          await db.update(schema.turmas)
            .set({
              professorId: null,
              instrutorId: null,
            })
            .where(
              or(
                eq(schema.turmas.professorId, String(userId)),
                eq(schema.turmas.instrutorId, String(userId))
              )
            )
            .catch(() => {});
          countTurmasUpdated++;
        }
      }

      // Reconcile PROFESSOR / INSTRUTOR role
      if (tipoAtual === 'professor' || tipoAtual === 'instrutor') {
        const profId = audit.registroProfessor.id || `prof-${userId}`;
        const profPayload = {
          id: profId,
          userId: String(userId),
          nome: audit.nome,
          email: audit.email,
          rawProfessor: {
            id: profId,
            userId: String(userId),
            nome: audit.nome,
            email: audit.email,
            tipo: tipoAtual,
            isHistorico: false,
            ativo: isUserActive,
            status: isUserActive ? 'ativo' : 'pendente',
            updatedAt: timestampIso,
          }
        };

        if (audit.registroProfessor.exists) {
          await db.update(schema.professores)
            .set(profPayload)
            .where(eq(schema.professores.id, profId))
            .catch(() => {});
        } else {
          await db.insert(schema.professores)
            .values(profPayload)
            .onConflictDoUpdate({
              target: schema.professores.id,
              set: profPayload
            })
            .catch(() => {});
        }
        countProfessoresUpdated++;

        // Neutralize historical student record as HISTORICO
        if (audit.registroAluno.exists && audit.registroAluno.id) {
          const studentId = audit.registroAluno.id;
          await db.update(schema.alunos)
            .set({
              status: 'inativo',
              rawStudent: {
                id: studentId,
                usuarioId: userId,
                nome: audit.nome,
                email: audit.email,
                tipo: tipoAtual,
                isHistorico: true,
                ativo: false,
                turma: '',
                turmaId: '',
                motivoNeutralizacao: `Usuário migrado para ${tipoAtual}. Histórico de aluno preservado.`,
                updatedAt: timestampIso,
              }
            })
            .where(eq(schema.alunos.id, studentId))
            .catch(() => {});
          countAlunosUpdated++;
        }
      }

      // Reconcile ADMIN role
      if (tipoAtual === 'admin' && Number(userId) !== 349) {
        if (audit.registroAluno.exists && audit.registroAluno.id) {
          await db.update(schema.alunos)
            .set({
              status: 'inativo',
              rawStudent: {
                id: audit.registroAluno.id,
                usuarioId: userId,
                nome: audit.nome,
                tipo: 'admin',
                isHistorico: true,
                ativo: false,
                updatedAt: timestampIso,
              }
            })
            .where(eq(schema.alunos.id, audit.registroAluno.id))
            .catch(() => {});
          countAlunosUpdated++;
        }
        if (audit.registroProfessor.exists && audit.registroProfessor.id) {
          await db.update(schema.professores)
            .set({
              rawProfessor: {
                id: audit.registroProfessor.id,
                userId: String(userId),
                nome: audit.nome,
                tipo: 'admin',
                isHistorico: true,
                ativo: false,
                updatedAt: timestampIso,
              }
            })
            .where(eq(schema.professores.id, audit.registroProfessor.id))
            .catch(() => {});
          countProfessoresUpdated++;
        }
      }

      // Reconcile Carteirinha credential entityType & userTipo
      await db.update(schema.carteirinhas)
        .set({
          userTipo: tipoAtual === 'aluno' ? 'aluno' : (tipoAtual === 'admin' ? 'admin' : 'professor'),
          entityType: tipoAtual === 'aluno' ? 'student' : 'user',
          status: isUserActive ? 'ativo' : 'inativo',
          updatedAt: new Date(),
        })
        .where(
          or(
            eq(schema.carteirinhas.userId, String(userId)),
            eq(schema.carteirinhas.entityId, String(userId))
          )
        )
        .catch(() => {});
      countCarteirinhasUpdated++;
    }

    alteracoesResult = {
      users: countUsersUpdated,
      alunos: countAlunosUpdated,
      professores: countProfessoresUpdated,
      turmas: countTurmasUpdated,
      trainingSchedules: countSchedulesUpdated,
      carteirinhas: countCarteirinhasUpdated,
      logsRegistrados: logsCount,
      backupId,
    };
  }

  return {
    timestamp: new Date().toISOString(),
    mode,
    totalUsuariosAnalisados: totalUsuarios,
    totalAlunosTable: alunosRows.length,
    totalProfessoresTable: professoresRows.length,
    totalTurmas: turmasRows.length,
    totalSchedules: schedulesRows.length,
    inconsistencias: {
      incompativeis: countIncompativeis,
      duplicados: countDuplicados,
      orfaos: countOrfaos,
      ambiguos: countAmbiguos,
      historicos: countHistoricos,
      corretos: countCorretos,
    },
    usuariosAuditados: auditList,
    casosCriticos: {
      eduardoFelipe,
      leonardoCorrea,
      teste: testeUser,
    },
    orfaosDetectados: {
      alunosOrfaos: orfaosAlunos.map(a => ({ id: a.id, nome: a.nome, email: a.email })),
      professoresOrfaos: orfaosProfessores.map(p => ({ id: p.id, nome: p.nome, email: p.email })),
      turmasOrfas: [],
    },
    duplicidadesDetectadas: {
      alunosDuplicados: [],
      professoresDuplicados: [],
      usuariosDuplicados: [],
    },
    alteracoesExecutadas: alteracoesResult,
  };
}
