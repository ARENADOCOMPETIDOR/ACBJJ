import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq } from 'drizzle-orm';

export interface ChildRecordSample {
  tabela: string;
  recordId: string;
  entityType: 'aluno' | 'professor';
  entityId: string;
  entityNome: string;
  recordDate: string;
  userCreationDate: string;
  detalhe: string;
}

export interface ConfirmedContaminatedEntity {
  tipo: 'aluno' | 'professor';
  id: string;
  nome: string;
  cpf: string | null;
  email: string | null;
  userId: string | null;
  userCreatedAt: string;
  dataCadastroOriginal: string | null;
  dataCadastroCorrigida: string;
  faixaOriginal: string | null;
  faixaCorrigida: string;
  fotoPerfilOriginalRemovida: boolean;
  contaminacoesPorTabela: Record<string, number>;
  totalRegistrosFilhosContaminados: number;
  motivos: string[];
  detalhesRegistrosIds: Record<string, string[]>;
}

export interface SuspectedSilentContaminatedEntity {
  tipo: 'aluno' | 'professor';
  id: string;
  nome: string;
  cpf: string | null;
  email: string | null;
  userId: string | null;
  userCreatedAt: string;
  faixaAtual: string | null;
  temFoto: boolean;
  motivoSuspeita: string;
  totalAtividadesProprias: number;
}

export interface ComprehensiveAuditReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  estatisticasGerais: {
    totalAlunosAnalisados: number;
    totalProfessoresAnalisados: number;
    totalCasosConfirmados: number;
    totalCasosSuspeitos: number;
    totalRegistrosFilhosContaminados: number;
    contaminacoesPorTabela: Record<string, number>;
  };
  amostraPorTabela: Record<string, ChildRecordSample[]>;
  casosConfirmados: ConfirmedContaminatedEntity[];
  casosSuspeitos: SuspectedSilentContaminatedEntity[];
  alteracoesExecutadas?: {
    entidadesAtualizadas: number;
    registrosFilhosRemovidosPorTabela: Record<string, number>;
    totalRegistrosFilhosRemovidos: number;
  };
}

/**
 * Extrai a data de criação segura do usuário (ISO YYYY-MM-DD)
 */
export function resolveUserCreationDate(user: any, userId?: string | null): { date: Date; dateIso: string } {
  if (user?.createdAt) {
    const d = new Date(user.createdAt);
    if (!isNaN(d.getTime())) {
      return { date: d, dateIso: d.toISOString().split('T')[0] };
    }
  }

  const uid = userId || user?.uid;
  if (uid && typeof uid === 'string' && uid.startsWith('usr-')) {
    const parts = uid.split('-');
    if (parts.length >= 2) {
      const ts = parseInt(parts[1], 10);
      if (!isNaN(ts) && ts > 1577836800000 && ts < 2524608000000) { // entre 2020 e 2050
        const d = new Date(ts);
        return { date: d, dateIso: d.toISOString().split('T')[0] };
      }
    }
  }

  const fallback = new Date();
  return { date: fallback, dateIso: fallback.toISOString().split('T')[0] };
}

function extractDateStr(val: any): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().split('T')[0];
  const str = String(val).trim();
  if (str.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  return null;
}

export async function runComprehensiveContaminationScan(mode: 'DRY_RUN' | 'EXECUTE' = 'DRY_RUN'): Promise<ComprehensiveAuditReport> {
  const report: ComprehensiveAuditReport = {
    timestamp: new Date().toISOString(),
    mode,
    estatisticasGerais: {
      totalAlunosAnalisados: 0,
      totalProfessoresAnalisados: 0,
      totalCasosConfirmados: 0,
      totalCasosSuspeitos: 0,
      totalRegistrosFilhosContaminados: 0,
      contaminacoesPorTabela: {},
    },
    amostraPorTabela: {},
    casosConfirmados: [],
    casosSuspeitos: [],
  };

  if (!isDatabaseUrlConfigured) {
    return report;
  }

  // 1. Carregar tabelas mestras
  const [
    allUsers,
    allAlunos,
    allProfessores,
    allCheckins,
    allJustificativas,
    allJustificativasProf,
    allCertificados,
    allProvas,
    allStudentDocs,
    allHealthRecords,
    allAntiEvasion,
    allTeacherAi,
    allStudentGoals,
    allStudentAchievements,
    allCrm,
    allEvaluations,
    allMensalidades,
    allPresencas,
    allResgates,
    allMetas,
    allCarteirinhas,
  ] = await Promise.all([
    db.select().from(schema.users).catch(() => []),
    db.select().from(schema.alunos).catch(() => []),
    db.select().from(schema.professores).catch(() => []),
    db.select().from(schema.checkins).catch(() => []),
    db.select().from(schema.justificativasFaltas).catch(() => []),
    db.select().from(schema.justificativasFaltasProfessor).catch(() => []),
    db.select().from(schema.certificados).catch(() => []),
    db.select().from(schema.provasEnviadas).catch(() => []),
    db.select().from(schema.studentDocuments).catch(() => []),
    db.select().from(schema.healthRecords).catch(() => []),
    db.select().from(schema.antiEvasionAlerts).catch(() => []),
    db.select().from(schema.teacherAiAnalyses).catch(() => []),
    db.select().from(schema.studentGoals).catch(() => []),
    db.select().from(schema.studentAchievements).catch(() => []),
    db.select().from(schema.crmInteractions).catch(() => []),
    db.select().from(schema.studentEvaluations).catch(() => []),
    db.select().from(schema.mensalidadesAlunos).catch(() => []),
    db.select().from(schema.presencas).catch(() => []),
    db.select().from(schema.resgatesRecompensas).catch(() => []),
    db.select().from(schema.metasAlunos).catch(() => []),
    db.select().from(schema.carteirinhas).catch(() => []),
  ]);

  report.estatisticasGerais.totalAlunosAnalisados = allAlunos.length;
  report.estatisticasGerais.totalProfessoresAnalisados = allProfessores.length;

  const userByUidMap = new Map<string, any>();
  const userByIdMap = new Map<number, any>();
  for (const u of allUsers) {
    if (u.uid) userByUidMap.set(u.uid, u);
    if (u.id) userByIdMap.set(u.id, u);
  }

  // Agrupamentos por alunoId
  const checkinsByAluno = new Map<string, any[]>();
  for (const c of allCheckins) {
    if (c.alunoId) {
      const arr = checkinsByAluno.get(c.alunoId) || [];
      arr.push(c);
      checkinsByAluno.set(c.alunoId, arr);
    }
  }

  const justByAluno = new Map<string, any[]>();
  for (const j of allJustificativas) {
    if (j.alunoId) {
      const arr = justByAluno.get(j.alunoId) || [];
      arr.push(j);
      justByAluno.set(j.alunoId, arr);
    }
  }

  const certByAluno = new Map<string, any[]>();
  for (const c of allCertificados) {
    if (c.alunoId) {
      const arr = certByAluno.get(c.alunoId) || [];
      arr.push(c);
      certByAluno.set(c.alunoId, arr);
    }
  }

  const provasByAluno = new Map<string, any[]>();
  for (const p of allProvas) {
    if (p.alunoId) {
      const arr = provasByAluno.get(p.alunoId) || [];
      arr.push(p);
      provasByAluno.set(p.alunoId, arr);
    }
  }

  const docsByAluno = new Map<string, any[]>();
  for (const d of allStudentDocs) {
    if (d.alunoId) {
      const arr = docsByAluno.get(d.alunoId) || [];
      arr.push(d);
      docsByAluno.set(d.alunoId, arr);
    }
  }

  const healthByAluno = new Map<string, any[]>();
  for (const h of allHealthRecords) {
    if (h.alunoId) {
      const arr = healthByAluno.get(h.alunoId) || [];
      arr.push(h);
      healthByAluno.set(h.alunoId, arr);
    }
  }

  const antiEvasionByAluno = new Map<string, any[]>();
  for (const a of allAntiEvasion) {
    if (a.alunoId) {
      const arr = antiEvasionByAluno.get(a.alunoId) || [];
      arr.push(a);
      antiEvasionByAluno.set(a.alunoId, arr);
    }
  }

  const teacherAiByAluno = new Map<string, any[]>();
  const teacherAiByProf = new Map<string, any[]>();
  for (const t of allTeacherAi) {
    if (t.alunoId) {
      const arr = teacherAiByAluno.get(t.alunoId) || [];
      arr.push(t);
      teacherAiByAluno.set(t.alunoId, arr);
    }
    if (t.professorId) {
      const arr = teacherAiByProf.get(t.professorId) || [];
      arr.push(t);
      teacherAiByProf.set(t.professorId, arr);
    }
  }

  const goalsByAluno = new Map<string, any[]>();
  for (const g of allStudentGoals) {
    if (g.alunoId) {
      const arr = goalsByAluno.get(g.alunoId) || [];
      arr.push(g);
      goalsByAluno.set(g.alunoId, arr);
    }
  }

  const achieveByAluno = new Map<string, any[]>();
  for (const a of allStudentAchievements) {
    if (a.alunoId) {
      const arr = achieveByAluno.get(a.alunoId) || [];
      arr.push(a);
      achieveByAluno.set(a.alunoId, arr);
    }
  }

  const crmByAluno = new Map<string, any[]>();
  for (const c of allCrm) {
    if (c.alunoId) {
      const arr = crmByAluno.get(c.alunoId) || [];
      arr.push(c);
      crmByAluno.set(c.alunoId, arr);
    }
  }

  const evalByAluno = new Map<string, any[]>();
  const evalByProf = new Map<string, any[]>();
  for (const e of allEvaluations) {
    if (e.alunoId) {
      const arr = evalByAluno.get(e.alunoId) || [];
      arr.push(e);
      evalByAluno.set(e.alunoId, arr);
    }
    if (e.professorId) {
      const arr = evalByProf.get(e.professorId) || [];
      arr.push(e);
      evalByProf.set(e.professorId, arr);
    }
  }

  const mensalByAluno = new Map<string, any[]>();
  for (const m of allMensalidades) {
    if (m.alunoId) {
      const arr = mensalByAluno.get(m.alunoId) || [];
      arr.push(m);
      mensalByAluno.set(m.alunoId, arr);
    }
  }

  const presencasByAluno = new Map<string, any[]>();
  for (const p of allPresencas) {
    if (p.alunoId) {
      const arr = presencasByAluno.get(p.alunoId) || [];
      arr.push(p);
      presencasByAluno.set(p.alunoId, arr);
    }
  }

  const resgatesByAluno = new Map<string, any[]>();
  for (const r of allResgates) {
    if (r.alunoId) {
      const arr = resgatesByAluno.get(r.alunoId) || [];
      arr.push(r);
      resgatesByAluno.set(r.alunoId, arr);
    }
  }

  const metasByAluno = new Map<string, any[]>();
  for (const m of allMetas) {
    if (m.alunoId) {
      const arr = metasByAluno.get(m.alunoId) || [];
      arr.push(m);
      metasByAluno.set(m.alunoId, arr);
    }
  }

  const justByProf = new Map<string, any[]>();
  for (const j of allJustificativasProf) {
    if (j.professorId) {
      const arr = justByProf.get(j.professorId) || [];
      arr.push(j);
      justByProf.set(j.professorId, arr);
    }
  }

  const carteirinhasByEntity = new Map<string, any[]>();
  for (const c of allCarteirinhas) {
    const key = `${c.entityType || 'user'}-${c.entityId || c.userId}`;
    const arr = carteirinhasByEntity.get(key) || [];
    arr.push(c);
    carteirinhasByEntity.set(key, arr);
  }

  const tableSampleMap: Record<string, ChildRecordSample[]> = {};
  const addSample = (sample: ChildRecordSample) => {
    if (!tableSampleMap[sample.tabela]) {
      tableSampleMap[sample.tabela] = [];
    }
    if (tableSampleMap[sample.tabela].length < 10) {
      tableSampleMap[sample.tabela].push(sample);
    }
    report.estatisticasGerais.contaminacoesPorTabela[sample.tabela] =
      (report.estatisticasGerais.contaminacoesPorTabela[sample.tabela] || 0) + 1;
    report.estatisticasGerais.totalRegistrosFilhosContaminados++;
  };

  // --- 2. AUDITORIA DE ALUNOS ---
  for (const aluno of allAlunos) {
    const rawStudent = typeof aluno.rawStudent === 'string' ? JSON.parse(aluno.rawStudent) : (aluno.rawStudent || {});
    const user = aluno.userId ? userByUidMap.get(aluno.userId) : null;
    const { dateIso: userCreationIso } = resolveUserCreationDate(user, aluno.userId);

    const oldDataCadastro = rawStudent.dataCadastro || null;
    const oldFaixa = aluno.faixa || rawStudent.faixa || rawStudent.graduacao || null;
    const hadPhoto = Boolean(aluno.fotoPerfil || rawStudent.fotoPerfil || rawStudent.foto);

    const contaminacoesPorTabela: Record<string, number> = {};
    const detalhesRegistrosIds: Record<string, string[]> = {};
    const motivos: string[] = [];

    // Helper para verificar registros filhos de uma tabela
    const checkTable = (
      tabela: string,
      records: any[],
      dateExtractor: (r: any) => string | null,
      customDetail?: (r: any) => string
    ) => {
      const ghostList = records.filter((r) => {
        const dStr = dateExtractor(r);
        return dStr && dStr < userCreationIso;
      });

      if (ghostList.length > 0) {
        contaminacoesPorTabela[tabela] = ghostList.length;
        detalhesRegistrosIds[tabela] = ghostList.map((r) => String(r.id));
        motivos.push(`${ghostList.length} registro(s) em ${tabela} anterior(es) ao cadastro (${userCreationIso})`);

        ghostList.forEach((r) => {
          addSample({
            tabela,
            recordId: String(r.id),
            entityType: 'aluno',
            entityId: aluno.id,
            entityNome: aluno.nome,
            recordDate: dateExtractor(r) || 'N/A',
            userCreationDate: userCreationIso,
            detalhe: customDetail ? customDetail(r) : `Data ${dateExtractor(r)} < ${userCreationIso}`,
          });
        });
      }
    };

    // 1. checkins
    checkTable('checkins', checkinsByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataHora) || extractDateStr(r.createdAt));

    // 2. justificativas_faltas
    const alunoJust = justByAluno.get(aluno.id) || [];
    const ghostJust = alunoJust.filter((j) => {
      const d = extractDateStr(j.dataFalta);
      const isBefore = d && d < userCreationIso;
      const isIgnored = j.motivo?.includes('[Falta Registrada - Ignorado pelo Aluno]');
      return isBefore || (isIgnored && d && d <= userCreationIso);
    });
    if (ghostJust.length > 0) {
      contaminacoesPorTabela['justificativas_faltas'] = ghostJust.length;
      detalhesRegistrosIds['justificativas_faltas'] = ghostJust.map((r) => String(r.id));
      motivos.push(`${ghostJust.length} justificativa(s) de falta fantasma(s)`);
      ghostJust.forEach((j) => {
        addSample({
          tabela: 'justificativas_faltas',
          recordId: String(j.id),
          entityType: 'aluno',
          entityId: aluno.id,
          entityNome: aluno.nome,
          recordDate: j.dataFalta || 'N/A',
          userCreationDate: userCreationIso,
          detalhe: `Motivo: ${j.motivo || 'N/A'}`,
        });
      });
    }

    // 3. presencas
    checkTable('presencas', presencasByAluno.get(aluno.id) || [], (r) => extractDateStr(r.data) || extractDateStr(r.createdAt));

    // 4. certificados
    checkTable('certificados', certByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataEmissao) || extractDateStr(r.createdAt));

    // 5. provas_enviadas
    checkTable('provas_enviadas', provasByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataEnvio) || extractDateStr(r.createdAt));

    // 6. student_documents
    checkTable('student_documents', docsByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataUpload) || extractDateStr(r.createdAt));

    // 7. health_records
    checkTable('health_records', healthByAluno.get(aluno.id) || [], (r) => extractDateStr(r.createdAt));

    // 8. anti_evasion_alerts
    checkTable('anti_evasion_alerts', antiEvasionByAluno.get(aluno.id) || [], (r) => extractDateStr(r.createdAt));

    // 9. teacher_ai_analyses
    checkTable('teacher_ai_analyses', teacherAiByAluno.get(aluno.id) || [], (r) => extractDateStr(r.createdAt));

    // 10. student_goals
    checkTable('student_goals', goalsByAluno.get(aluno.id) || [], (r) => extractDateStr(r.createdAt));

    // 11. student_achievements
    checkTable('student_achievements', achieveByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataConquista) || extractDateStr(r.createdAt));

    // 12. crm_interactions
    checkTable('crm_interactions', crmByAluno.get(aluno.id) || [], (r) => extractDateStr(r.createdAt));

    // 13. student_evaluations
    checkTable('student_evaluations', evalByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataAvaliacao) || extractDateStr(r.createdAt));

    // 14. mensalidades_alunos
    checkTable('mensalidades_alunos', mensalByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataVencimento) || extractDateStr(r.createdAt));

    // 15. resgates_recompensas
    checkTable('resgates_recompensas', resgatesByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataSolicitacao) || extractDateStr(r.createdAt));

    // 16. metas_alunos
    checkTable('metas_alunos', metasByAluno.get(aluno.id) || [], (r) => extractDateStr(r.dataInicio) || extractDateStr(r.createdAt));

    // 17. carteirinhas
    checkTable('carteirinhas', carteirinhasByEntity.get(`student-${aluno.id}`) || [], (r) => extractDateStr(r.createdAt));

    const totalFilhos = Object.values(contaminacoesPorTabela).reduce((sum, n) => sum + n, 0);

    if (totalFilhos > 0 || (oldDataCadastro && oldDataCadastro < userCreationIso)) {
      if (oldDataCadastro && oldDataCadastro < userCreationIso) {
        motivos.push(`dataCadastro (${oldDataCadastro}) anterior à criação do usuário (${userCreationIso})`);
      }

      report.casosConfirmados.push({
        tipo: 'aluno',
        id: aluno.id,
        nome: aluno.nome,
        cpf: aluno.cpf,
        email: aluno.email,
        userId: aluno.userId,
        userCreatedAt: userCreationIso,
        dataCadastroOriginal: oldDataCadastro,
        dataCadastroCorrigida: userCreationIso,
        faixaOriginal: oldFaixa,
        faixaCorrigida: 'Branca',
        fotoPerfilOriginalRemovida: hadPhoto,
        contaminacoesPorTabela,
        totalRegistrosFilhosContaminados: totalFilhos,
        motivos,
        detalhesRegistrosIds,
      });
    } else {
      // Checar contaminação silenciosa (sem rastro em tabela filha)
      const hasFaixaNonBranca = oldFaixa && oldFaixa.toLowerCase() !== 'branca';
      const hasTurmas = Boolean(aluno.academias || rawStudent.turma || rawStudent.turmaId || (rawStudent.turmas && rawStudent.turmas.length > 0));
      const totalAtividadesProprias =
        (checkinsByAluno.get(aluno.id)?.length || 0) +
        (presencasByAluno.get(aluno.id)?.length || 0);

      if ((hasFaixaNonBranca || hadPhoto) && totalAtividadesProprias === 0 && !hasTurmas) {
        report.casosSuspeitos.push({
          tipo: 'aluno',
          id: aluno.id,
          nome: aluno.nome,
          cpf: aluno.cpf,
          email: aluno.email,
          userId: aluno.userId,
          userCreatedAt: userCreationIso,
          faixaAtual: oldFaixa,
          temFoto: hadPhoto,
          motivoSuspeita: `Perfil preenchido (${oldFaixa ? `Faixa ${oldFaixa}` : ''}${hadPhoto ? ', com foto' : ''}) sem nenhuma atividade própria (0 check-ins/presenças e sem turma vinculada)`,
          totalAtividadesProprias: 0,
        });
      }
    }
  }

  // --- 3. AUDITORIA DE PROFESSORES / INSTRUTORES ---
  for (const prof of allProfessores) {
    const rawProf = typeof prof.rawProfessor === 'string' ? JSON.parse(prof.rawProfessor) : (prof.rawProfessor || {});
    const user = prof.userId ? userByUidMap.get(prof.userId) : null;
    const { dateIso: userCreationIso } = resolveUserCreationDate(user, prof.userId);

    const oldFaixa = prof.faixa || rawProf.faixa || null;
    const hadPhoto = Boolean(prof.fotoPerfil || rawProf.fotoPerfil || rawProf.foto);

    const contaminacoesPorTabela: Record<string, number> = {};
    const detalhesRegistrosIds: Record<string, string[]> = {};
    const motivos: string[] = [];

    // 1. justificativas_faltas_professor
    const profJust = justByProf.get(prof.id) || [];
    const ghostJust = profJust.filter((j) => {
      const d = extractDateStr(j.dataFalta) || extractDateStr(j.createdAt);
      return d && d < userCreationIso;
    });
    if (ghostJust.length > 0) {
      contaminacoesPorTabela['justificativas_faltas_professor'] = ghostJust.length;
      detalhesRegistrosIds['justificativas_faltas_professor'] = ghostJust.map((r) => String(r.id));
      motivos.push(`${ghostJust.length} falta(s) de professor anterior(es) ao cadastro`);
      ghostJust.forEach((j) => {
        addSample({
          tabela: 'justificativas_faltas_professor',
          recordId: String(j.id),
          entityType: 'professor',
          entityId: prof.id,
          entityNome: prof.nome,
          recordDate: j.dataFalta || 'N/A',
          userCreationDate: userCreationIso,
          detalhe: `Motivo: ${j.motivo || 'N/A'}`,
        });
      });
    }

    // 2. teacher_ai_analyses
    const profAi = teacherAiByProf.get(prof.id) || [];
    const ghostAi = profAi.filter((t) => {
      const d = extractDateStr(t.createdAt);
      return d && d < userCreationIso;
    });
    if (ghostAi.length > 0) {
      contaminacoesPorTabela['teacher_ai_analyses'] = ghostAi.length;
      detalhesRegistrosIds['teacher_ai_analyses'] = ghostAi.map((r) => String(r.id));
      motivos.push(`${ghostAi.length} análises de IA anteriores ao cadastro`);
    }

    // 3. student_evaluations
    const profEval = evalByProf.get(prof.id) || [];
    const ghostEval = profEval.filter((e) => {
      const d = extractDateStr(e.dataAvaliacao) || extractDateStr(e.createdAt);
      return d && d < userCreationIso;
    });
    if (ghostEval.length > 0) {
      contaminacoesPorTabela['student_evaluations'] = ghostEval.length;
      detalhesRegistrosIds['student_evaluations'] = ghostEval.map((r) => String(r.id));
      motivos.push(`${ghostEval.length} avaliações lançadas antes da criação do usuário`);
    }

    const totalFilhos = Object.values(contaminacoesPorTabela).reduce((sum, n) => sum + n, 0);

    if (totalFilhos > 0) {
      report.casosConfirmados.push({
        tipo: 'professor',
        id: prof.id,
        nome: prof.nome,
        cpf: null,
        email: prof.email,
        userId: prof.userId,
        userCreatedAt: userCreationIso,
        dataCadastroOriginal: null,
        dataCadastroCorrigida: userCreationIso,
        faixaOriginal: oldFaixa,
        faixaCorrigida: oldFaixa || 'Preta',
        fotoPerfilOriginalRemovida: hadPhoto,
        contaminacoesPorTabela,
        totalRegistrosFilhosContaminados: totalFilhos,
        motivos,
        detalhesRegistrosIds,
      });
    }
  }

  report.estatisticasGerais.totalCasosConfirmados = report.casosConfirmados.length;
  report.estatisticasGerais.totalCasosSuspeitos = report.casosSuspeitos.length;
  report.amostraPorTabela = tableSampleMap;

  // --- 4. SE MODO EXECUTE: APLICAR LIMPEZA REFORÇADA ---
  if (mode === 'EXECUTE' && report.casosConfirmados.length > 0) {
    let entidadesAtualizadas = 0;
    const registrosFilhosRemovidosPorTabela: Record<string, number> = {};
    let totalRegistrosFilhosRemovidos = 0;

    for (const item of report.casosConfirmados) {
      if (item.tipo === 'aluno') {
        const alRow = allAlunos.find((a) => a.id === item.id);
        const raw = alRow?.rawStudent ? (typeof alRow.rawStudent === 'string' ? JSON.parse(alRow.rawStudent) : alRow.rawStudent) : {};

        const updatedRaw = {
          ...raw,
          dataCadastro: item.userCreatedAt,
          dataInicioTreino: item.userCreatedAt,
          dataAprovacao: raw.dataAprovacao && raw.dataAprovacao >= item.userCreatedAt ? raw.dataAprovacao : item.userCreatedAt,
          faixa: 'Branca',
          graduacao: 'Branca',
          fotoPerfil: null,
          foto: null,
        };

        await db.update(schema.alunos)
          .set({
            faixa: 'Branca',
            fotoPerfil: null,
            rawStudent: updatedRaw,
            updatedAt: new Date(),
          })
          .where(eq(schema.alunos.id, item.id))
          .catch((err) => console.warn(`[Cleanup Aluno ${item.id} error]:`, err));

        entidadesAtualizadas++;
      } else if (item.tipo === 'professor') {
        entidadesAtualizadas++;
      }

      // Remover registros filhos por tabela
      for (const [tabName, ids] of Object.entries(item.detalhesRegistrosIds)) {
        for (const recId of ids) {
          try {
            switch (tabName) {
              case 'checkins':
                await db.delete(schema.checkins).where(eq(schema.checkins.id, recId));
                break;
              case 'justificativas_faltas':
                await db.delete(schema.justificativasFaltas).where(eq(schema.justificativasFaltas.id, recId));
                break;
              case 'justificativas_faltas_professor':
                await db.delete(schema.justificativasFaltasProfessor).where(eq(schema.justificativasFaltasProfessor.id, recId));
                break;
              case 'presencas':
                await db.delete(schema.presencas).where(eq(schema.presencas.id, recId));
                break;
              case 'certificados':
                await db.delete(schema.certificados).where(eq(schema.certificados.id, recId));
                break;
              case 'provas_enviadas':
                await db.delete(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, recId));
                break;
              case 'student_documents':
                await db.delete(schema.studentDocuments).where(eq(schema.studentDocuments.id, recId));
                break;
              case 'health_records':
                await db.delete(schema.healthRecords).where(eq(schema.healthRecords.id, recId));
                break;
              case 'anti_evasion_alerts':
                await db.delete(schema.antiEvasionAlerts).where(eq(schema.antiEvasionAlerts.id, recId));
                break;
              case 'teacher_ai_analyses':
                await db.delete(schema.teacherAiAnalyses).where(eq(schema.teacherAiAnalyses.id, recId));
                break;
              case 'student_goals':
                await db.delete(schema.studentGoals).where(eq(schema.studentGoals.id, recId));
                break;
              case 'student_achievements':
                await db.delete(schema.studentAchievements).where(eq(schema.studentAchievements.id, recId));
                break;
              case 'crm_interactions':
                await db.delete(schema.crmInteractions).where(eq(schema.crmInteractions.id, recId));
                break;
              case 'student_evaluations':
                await db.delete(schema.studentEvaluations).where(eq(schema.studentEvaluations.id, recId));
                break;
              case 'mensalidades_alunos':
                await db.delete(schema.mensalidadesAlunos).where(eq(schema.mensalidadesAlunos.id, recId));
                break;
              case 'resgates_recompensas':
                await db.delete(schema.resgatesRecompensas).where(eq(schema.resgatesRecompensas.id, recId));
                break;
              case 'metas_alunos':
                await db.delete(schema.metasAlunos).where(eq(schema.metasAlunos.id, recId));
                break;
              case 'carteirinhas':
                await db.delete(schema.carteirinhas).where(eq(schema.carteirinhas.id, recId));
                break;
            }
            registrosFilhosRemovidosPorTabela[tabName] = (registrosFilhosRemovidosPorTabela[tabName] || 0) + 1;
            totalRegistrosFilhosRemovidos++;
          } catch (delErr) {
            console.warn(`[Cleanup error deleting ${tabName} id ${recId}]:`, delErr);
          }
        }
      }

      // Log de auditoria
      await db.insert(schema.auditLogs).values({
        id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        userId: item.userId || null,
        acao: 'COMPREHENSIVE_CONTAMINATION_CLEANUP',
        detalhe: `Limpeza abrangente de contaminação (${item.tipo}): ${item.nome} (ID: ${item.id})`,
        rawLog: {
          tipo: item.tipo,
          nome: item.nome,
          id: item.id,
          userId: item.userId,
          userCreatedAt: item.userCreatedAt,
          contaminacoesPorTabela: item.contaminacoesPorTabela,
          motivos: item.motivos,
        } as any,
        createdAt: new Date(),
      }).catch(() => {});
    }

    report.alteracoesExecutadas = {
      entidadesAtualizadas,
      registrosFilhosRemovidosPorTabela,
      totalRegistrosFilhosRemovidos,
    };
  }

  return report;
}

export const runContaminatedStudentsScan = runComprehensiveContaminationScan;

export interface OrphanAuditReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  estatisticasGerais: {
    totalUsers: number;
    totalAlunos: number;
    totalProfessores: number;
    alunosOrfaosSemUser: number;
    professoresOrfaosSemUser: number;
    totalRegistrosFilhosOrfaos: number;
    orfaosPorTabela: Record<string, number>;
  };
  alunosOrfaos: Array<{ id: string; nome: string; userId: string | null; cpf: string | null; email: string | null }>;
  professoresOrfaos: Array<{ id: string; nome: string; userId: string | null; email: string | null }>;
  amostraOrfaosPorTabela: Record<string, Array<{ id: string; fkReferencia: string; detalhe: string }>>;
  detalhesOrfaosIds: Record<string, string[]>;
  alteracoesExecutadas?: {
    alunosOrfaosRemovidos: number;
    professoresOrfaosRemovidos: number;
    registrosFilhosOrfaosRemovidos: Record<string, number>;
    totalRegistrosRemovidos: number;
  };
}

export async function runOrphanIntegrityAudit(mode: 'DRY_RUN' | 'EXECUTE' = 'DRY_RUN'): Promise<OrphanAuditReport> {
  const report: OrphanAuditReport = {
    timestamp: new Date().toISOString(),
    mode,
    estatisticasGerais: {
      totalUsers: 0,
      totalAlunos: 0,
      totalProfessores: 0,
      alunosOrfaosSemUser: 0,
      professoresOrfaosSemUser: 0,
      totalRegistrosFilhosOrfaos: 0,
      orfaosPorTabela: {},
    },
    alunosOrfaos: [],
    professoresOrfaos: [],
    amostraOrfaosPorTabela: {},
    detalhesOrfaosIds: {},
  };

  if (!isDatabaseUrlConfigured) {
    return report;
  }

  // 1. Carregar todas as tabelas mestras e relacionamentos
  const [
    allUsers,
    allAlunos,
    allProfessores,
    allCheckins,
    allJustificativas,
    allJustificativasProf,
    allCertificados,
    allProvas,
    allStudentDocs,
    allHealthRecords,
    allAntiEvasion,
    allTeacherAi,
    allStudentGoals,
    allStudentAchievements,
    allCrm,
    allEvaluations,
    allMensalidades,
    allPresencas,
    allResgates,
    allMetas,
    allCarteirinhas,
    allUsuarioTurmas,
    allInscricoes,
  ] = await Promise.all([
    db.select().from(schema.users).catch(() => []),
    db.select().from(schema.alunos).catch(() => []),
    db.select().from(schema.professores).catch(() => []),
    db.select().from(schema.checkins).catch(() => []),
    db.select().from(schema.justificativasFaltas).catch(() => []),
    db.select().from(schema.justificativasFaltasProfessor).catch(() => []),
    db.select().from(schema.certificados).catch(() => []),
    db.select().from(schema.provasEnviadas).catch(() => []),
    db.select().from(schema.studentDocuments).catch(() => []),
    db.select().from(schema.healthRecords).catch(() => []),
    db.select().from(schema.antiEvasionAlerts).catch(() => []),
    db.select().from(schema.teacherAiAnalyses).catch(() => []),
    db.select().from(schema.studentGoals).catch(() => []),
    db.select().from(schema.studentAchievements).catch(() => []),
    db.select().from(schema.crmInteractions).catch(() => []),
    db.select().from(schema.studentEvaluations).catch(() => []),
    db.select().from(schema.mensalidadesAlunos).catch(() => []),
    db.select().from(schema.presencas).catch(() => []),
    db.select().from(schema.resgatesRecompensas).catch(() => []),
    db.select().from(schema.metasAlunos).catch(() => []),
    db.select().from(schema.carteirinhas).catch(() => []),
    db.select().from(schema.usuarioTurmas).catch(() => []),
    db.select().from(schema.campeonatoInscricoes).catch(() => []),
  ]);

  report.estatisticasGerais.totalUsers = allUsers.length;
  report.estatisticasGerais.totalAlunos = allAlunos.length;
  report.estatisticasGerais.totalProfessores = allProfessores.length;

  const validUserUids = new Set<string>();
  const validUserIds = new Set<string>();
  for (const u of allUsers) {
    if (u.uid) validUserUids.add(u.uid.trim());
    if (u.id) validUserIds.add(String(u.id).trim());
  }

  const validAlunoIds = new Set<string>();
  for (const a of allAlunos) {
    if (a.id) validAlunoIds.add(String(a.id).trim());
  }

  const validProfIds = new Set<string>();
  for (const p of allProfessores) {
    if (p.id) validProfIds.add(String(p.id).trim());
  }

  // Helper para verificar se um identificador aponta para um aluno ou usuário válido
  const isValidAlunoOrUser = (ref: any): boolean => {
    if (!ref) return false;
    const str = String(ref).trim();
    return validAlunoIds.has(str) || validUserUids.has(str) || validUserIds.has(str);
  };

  // Helper para verificar se um identificador aponta para um professor ou usuário válido
  const isValidProfOrUser = (ref: any): boolean => {
    if (!ref) return false;
    const str = String(ref).trim();
    return validProfIds.has(str) || validUserUids.has(str) || validUserIds.has(str);
  };

  // Helper para registrar órfãos encontrados
  const addOrphanChild = (tabela: string, id: string, fkReferencia: string, detalhe: string) => {
    if (!report.detalhesOrfaosIds[tabela]) {
      report.detalhesOrfaosIds[tabela] = [];
      report.amostraOrfaosPorTabela[tabela] = [];
    }
    report.detalhesOrfaosIds[tabela].push(id);
    if (report.amostraOrfaosPorTabela[tabela].length < 10) {
      report.amostraOrfaosPorTabela[tabela].push({ id, fkReferencia, detalhe });
    }
    report.estatisticasGerais.orfaosPorTabela[tabela] = (report.estatisticasGerais.orfaosPorTabela[tabela] || 0) + 1;
    report.estatisticasGerais.totalRegistrosFilhosOrfaos++;
  };

  // 2. Checar alunos órfãos (sem usuário correspondente em users)
  for (const a of allAlunos) {
    const hasValidUser = a.userId && (validUserUids.has(a.userId.trim()) || validUserIds.has(a.userId.trim()));
    if (!hasValidUser) {
      report.alunosOrfaos.push({
        id: a.id,
        nome: a.nome,
        userId: a.userId,
        cpf: a.cpf,
        email: a.email,
      });
    }
  }
  report.estatisticasGerais.alunosOrfaosSemUser = report.alunosOrfaos.length;

  // 3. Checar professores órfãos (sem usuário correspondente em users)
  for (const p of allProfessores) {
    const hasValidUser = p.userId && (validUserUids.has(p.userId.trim()) || validUserIds.has(p.userId.trim()));
    if (!hasValidUser) {
      report.professoresOrfaos.push({
        id: p.id,
        nome: p.nome,
        userId: p.userId,
        email: p.email,
      });
    }
  }
  report.estatisticasGerais.professoresOrfaosSemUser = report.professoresOrfaos.length;

  // 4. Checar registros órfãos nas 19 tabelas filhas
  // 4.1 checkins
  for (const c of allCheckins) {
    const valid = isValidAlunoOrUser(c.alunoId) || isValidAlunoOrUser(c.userId);
    if (!valid) {
      addOrphanChild('checkins', String(c.id), `alunoId:${c.alunoId}, userId:${c.userId}`, `Data: ${c.dataHora || 'N/A'}`);
    }
  }

  // 4.2 justificativas_faltas
  for (const j of allJustificativas) {
    if (!isValidAlunoOrUser(j.alunoId)) {
      addOrphanChild('justificativas_faltas', String(j.id), `alunoId:${j.alunoId}`, `Data: ${j.dataFalta || 'N/A'}`);
    }
  }

  // 4.3 justificativas_faltas_professor
  for (const jp of allJustificativasProf) {
    if (!isValidProfOrUser(jp.professorId)) {
      addOrphanChild('justificativas_faltas_professor', String(jp.id), `professorId:${jp.professorId}`, `Prof: ${jp.professorNome || 'N/A'}`);
    }
  }

  // 4.4 presencas
  for (const pr of allPresencas) {
    const raw = (pr.rawPresenca as any) || {};
    const valid = isValidAlunoOrUser(pr.userId) || isValidAlunoOrUser(pr.uid) || isValidAlunoOrUser(raw.alunoId);
    if (!valid) {
      addOrphanChild('presencas', String(pr.id), `userId:${pr.userId}, uid:${pr.uid}`, `Data: ${pr.data || 'N/A'}`);
    }
  }

  // 4.5 carteirinhas
  for (const cart of allCarteirinhas) {
    const valid = isValidAlunoOrUser(cart.entityId) || isValidProfOrUser(cart.entityId) || isValidAlunoOrUser(cart.userId);
    if (!valid) {
      addOrphanChild('carteirinhas', String(cart.id), `entityId:${cart.entityId}, userId:${cart.userId}`, `Nome: ${cart.userNome || 'N/A'}`);
    }
  }

  // 4.6 usuario_turmas
  for (const ut of allUsuarioTurmas) {
    if (!isValidAlunoOrUser(ut.usuarioId)) {
      addOrphanChild('usuario_turmas', String(ut.id), `usuarioId:${ut.usuarioId}`, `TurmaId: ${ut.turmaId}`);
    }
  }

  // 4.7 certificados
  for (const cert of allCertificados) {
    if (!isValidAlunoOrUser(cert.alunoId)) {
      addOrphanChild('certificados', String(cert.id), `alunoId:${cert.alunoId}`, `Aluno: ${cert.userNome || 'N/A'}`);
    }
  }

  // 4.8 provas_enviadas
  for (const pv of allProvas) {
    if (!isValidAlunoOrUser(pv.alunoId)) {
      addOrphanChild('provas_enviadas', String(pv.id), `alunoId:${pv.alunoId}`, `Aluno: ${pv.userNome || 'N/A'}`);
    }
  }

  // 4.9 student_documents
  for (const doc of allStudentDocs) {
    if (!isValidAlunoOrUser(doc.alunoId)) {
      addOrphanChild('student_documents', String(doc.id), `alunoId:${doc.alunoId}`, `Título: ${doc.titulo || 'N/A'}`);
    }
  }

  // 4.10 health_records
  for (const hr of allHealthRecords) {
    if (!isValidAlunoOrUser(hr.alunoId)) {
      addOrphanChild('health_records', String(hr.id), `alunoId:${hr.alunoId}`, `Tipo: ${hr.recordType || 'N/A'}`);
    }
  }

  // 4.11 anti_evasion_alerts
  for (const ae of allAntiEvasion) {
    if (!isValidAlunoOrUser(ae.alunoId)) {
      addOrphanChild('anti_evasion_alerts', String(ae.id), `alunoId:${ae.alunoId}`, `Nível: ${ae.riskLevel || 'N/A'}`);
    }
  }

  // 4.12 teacher_ai_analyses
  for (const tai of allTeacherAi) {
    const valid = (tai.alunoId ? isValidAlunoOrUser(tai.alunoId) : false) || (tai.professorId ? isValidProfOrUser(tai.professorId) : false);
    if (!valid) {
      addOrphanChild('teacher_ai_analyses', String(tai.id), `alunoId:${tai.alunoId}, profId:${tai.professorId}`, `Tipo: ${tai.analysisType || 'N/A'}`);
    }
  }

  // 4.13 student_goals
  for (const sg of allStudentGoals) {
    if (!isValidAlunoOrUser(sg.alunoId)) {
      addOrphanChild('student_goals', String(sg.id), `alunoId:${sg.alunoId}`, `Título: ${sg.title || 'N/A'}`);
    }
  }

  // 4.14 student_achievements
  for (const sa of allStudentAchievements) {
    if (!isValidAlunoOrUser(sa.alunoId)) {
      addOrphanChild('student_achievements', String(sa.id), `alunoId:${sa.alunoId}`, `Título: ${sa.title || 'N/A'}`);
    }
  }

  // 4.15 crm_interactions
  for (const crm of allCrm) {
    if (!isValidAlunoOrUser(crm.alunoId)) {
      addOrphanChild('crm_interactions', String(crm.id), `alunoId:${crm.alunoId}`, `Tipo: ${crm.interactionType || 'N/A'}`);
    }
  }

  // 4.16 student_evaluations
  for (const se of allEvaluations) {
    const valid = (se.alunoId ? isValidAlunoOrUser(se.alunoId) : false) || (se.professorId ? isValidProfOrUser(se.professorId) : false);
    if (!valid) {
      addOrphanChild('student_evaluations', String(se.id), `alunoId:${se.alunoId}, profId:${se.professorId}`, `Nota: ${se.scoreFinal || 'N/A'}`);
    }
  }

  // 4.17 mensalidades_alunos
  for (const ma of allMensalidades) {
    if (!isValidAlunoOrUser(ma.alunoId)) {
      addOrphanChild('mensalidades_alunos', String(ma.id), `alunoId:${ma.alunoId}`, `Valor: ${ma.valor || 'N/A'}`);
    }
  }

  // 4.18 resgates_recompensas
  for (const rr of allResgates) {
    if (!isValidAlunoOrUser(rr.alunoId)) {
      addOrphanChild('resgates_recompensas', String(rr.id), `alunoId:${rr.alunoId}`, `Item: ${rr.itemNome || 'N/A'}`);
    }
  }

  // 4.19 metas_alunos
  for (const mt of allMetas) {
    if (!isValidAlunoOrUser(mt.alunoId)) {
      addOrphanChild('metas_alunos', String(mt.id), `alunoId:${mt.alunoId}`, `Meta: ${mt.metaPresencasMes || 'N/A'}`);
    }
  }

  // 4.20 campeonato_inscricoes
  for (const ci of allInscricoes) {
    if (!isValidAlunoOrUser(ci.atletaId)) {
      addOrphanChild('campeonato_inscricoes', String(ci.id), `atletaId:${ci.atletaId}`, `Campeonato: ${ci.campeonatoId || 'N/A'}`);
    }
  }

  // 5. Se EXECUTE: remover órfãos identificados
  if (mode === 'EXECUTE' && (report.estatisticasGerais.alunosOrfaosSemUser > 0 || report.estatisticasGerais.professoresOrfaosSemUser > 0 || report.estatisticasGerais.totalRegistrosFilhosOrfaos > 0)) {
    let alunosOrfaosRemovidos = 0;
    let professoresOrfaosRemovidos = 0;
    const registrosFilhosOrfaosRemovidos: Record<string, number> = {};
    let totalRegistrosRemovidos = 0;

    for (const a of report.alunosOrfaos) {
      await db.delete(schema.alunos).where(eq(schema.alunos.id, a.id)).catch(() => {});
      alunosOrfaosRemovidos++;
      totalRegistrosRemovidos++;
    }

    for (const p of report.professoresOrfaos) {
      await db.delete(schema.professores).where(eq(schema.professores.id, p.id)).catch(() => {});
      professoresOrfaosRemovidos++;
      totalRegistrosRemovidos++;
    }

    for (const [tabName, ids] of Object.entries(report.detalhesOrfaosIds)) {
      for (const recId of ids) {
        try {
          switch (tabName) {
            case 'checkins': await db.delete(schema.checkins).where(eq(schema.checkins.id, recId)); break;
            case 'justificativas_faltas': await db.delete(schema.justificativasFaltas).where(eq(schema.justificativasFaltas.id, recId)); break;
            case 'justificativas_faltas_professor': await db.delete(schema.justificativasFaltasProfessor).where(eq(schema.justificativasFaltasProfessor.id, recId)); break;
            case 'presencas': await db.delete(schema.presencas).where(eq(schema.presencas.id, recId)); break;
            case 'carteirinhas': await db.delete(schema.carteirinhas).where(eq(schema.carteirinhas.id, recId)); break;
            case 'usuario_turmas': {
              const numId = parseInt(recId, 10);
              if (!isNaN(numId)) await db.delete(schema.usuarioTurmas).where(eq(schema.usuarioTurmas.id, numId));
              break;
            }
            case 'certificados': await db.delete(schema.certificados).where(eq(schema.certificados.id, recId)); break;
            case 'provas_enviadas': await db.delete(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, recId)); break;
            case 'student_documents': await db.delete(schema.studentDocuments).where(eq(schema.studentDocuments.id, recId)); break;
            case 'health_records': await db.delete(schema.healthRecords).where(eq(schema.healthRecords.id, recId)); break;
            case 'anti_evasion_alerts': await db.delete(schema.antiEvasionAlerts).where(eq(schema.antiEvasionAlerts.id, recId)); break;
            case 'teacher_ai_analyses': await db.delete(schema.teacherAiAnalyses).where(eq(schema.teacherAiAnalyses.id, recId)); break;
            case 'student_goals': await db.delete(schema.studentGoals).where(eq(schema.studentGoals.id, recId)); break;
            case 'student_achievements': await db.delete(schema.studentAchievements).where(eq(schema.studentAchievements.id, recId)); break;
            case 'crm_interactions': await db.delete(schema.crmInteractions).where(eq(schema.crmInteractions.id, recId)); break;
            case 'student_evaluations': await db.delete(schema.studentEvaluations).where(eq(schema.studentEvaluations.id, recId)); break;
            case 'mensalidades_alunos': await db.delete(schema.mensalidadesAlunos).where(eq(schema.mensalidadesAlunos.id, recId)); break;
            case 'resgates_recompensas': await db.delete(schema.resgatesRecompensas).where(eq(schema.resgatesRecompensas.id, recId)); break;
            case 'metas_alunos': await db.delete(schema.metasAlunos).where(eq(schema.metasAlunos.id, recId)); break;
            case 'campeonato_inscricoes': await db.delete(schema.campeonatoInscricoes).where(eq(schema.campeonatoInscricoes.id, recId)); break;
          }
          registrosFilhosOrfaosRemovidos[tabName] = (registrosFilhosOrfaosRemovidos[tabName] || 0) + 1;
          totalRegistrosRemovidos++;
        } catch (delErr) {
          console.warn(`[Cleanup error deleting orphan ${tabName} id ${recId}]:`, delErr);
        }
      }
    }

    report.alteracoesExecutadas = {
      alunosOrfaosRemovidos,
      professoresOrfaosRemovidos,
      registrosFilhosOrfaosRemovidos,
      totalRegistrosRemovidos,
    };
  }

  return report;
}


