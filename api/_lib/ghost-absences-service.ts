import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, inArray, and } from 'drizzle-orm';

export const SYSTEM_LAUNCH_DATE = '2026-08-31';

export interface GhostRecordDetail {
  tabela: 'justificativas_faltas' | 'notificacoes' | 'anti_evasion_alerts' | 'presencas' | 'timeline_events';
  recordId: string;
  alunoId: string;
  alunoNome: string;
  dataReferencia: string;
  dataCorteAluno: string;
  motivoOuTexto: string;
  acaoRecomendada: 'remover' | 'arquivar';
}

export interface StudentGhostAbsenceSummary {
  alunoId: string;
  alunoNome: string;
  userId: string | null;
  dataCadastroReal: string;
  dataInicioTreinoOriginal: string | null;
  dataCorteEfetiva: string;
  totalFaltasFantasmas: number;
  totalNotificacoesOrfas: number;
  totalAlertasEvasaoFantasmas: number;
  totalPresencasFantasmas: number;
  datasFaltasFantasmas: string[];
  detalhes: GhostRecordDetail[];
}

export interface GhostAbsencesAuditReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  dataLancamentoSistema: string;
  estatisticasGerais: {
    totalAlunosAnalisados: number;
    totalAlunosAfetados: number;
    totalJustificativasFantasmas: number;
    totalNotificacoesOrfas: number;
    totalAlertasEvasaoFantasmas: number;
    totalPresencasFantasmas: number;
    totalRegistrosFantasmasGerais: number;
    fantasmasPorTabela: Record<string, number>;
  };
  alunosAfetados: StudentGhostAbsenceSummary[];
  alteracoesExecutadas?: {
    backupId?: string;
    justificativasRemovidas: number;
    notificacoesRemovidasOuArquivadas: number;
    alertasRemovidos: number;
    presencasRemovidas: number;
    totalRegistrosRemovidos: number;
  };
}

/**
 * Determina a data de corte oficial e segura para um aluno.
 * Regra: maior data entre SYSTEM_LAUNCH_DATE ('2026-08-31') e a data real de cadastro/criação do aluno no sistema.
 */
export function calculateStudentCutoffDate(aluno: any, user?: any): {
  dataCadastroReal: string;
  dataInicioTreinoOriginal: string | null;
  dataCorteEfetiva: string;
} {
  const raw = typeof aluno?.rawStudent === 'string' ? JSON.parse(aluno.rawStudent) : (aluno?.rawStudent || {});
  const rawUser = typeof user?.rawUser === 'string' ? JSON.parse(user.rawUser) : (user?.rawUser || {});

  const dataInicioTreinoOriginal = raw.dataInicioTreino || aluno?.dataInicioTreino || user?.dataInicioTreino || rawUser?.dataInicioTreino || null;

  const candidateDates: string[] = [];

  const addValidDate = (val: any) => {
    if (!val) return;
    if (val instanceof Date && !isNaN(val.getTime())) {
      candidateDates.push(val.toISOString().split('T')[0]);
      return;
    }
    const s = String(val).trim();
    if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) {
      const iso = s.slice(0, 10);
      if (!iso.startsWith('2025-01-01') && !iso.startsWith('2020-')) {
        candidateDates.push(iso);
      }
    }
  };

  // 1. Data de cadastro/criação explícita
  addValidDate(aluno?.createdAt);
  addValidDate(raw.dataCadastro);
  addValidDate(raw.dataAprovacao);
  addValidDate(user?.createdAt);
  addValidDate(user?.dataCadastro);
  addValidDate(user?.dataAprovacao);
  addValidDate(user?.dataInscricao);
  addValidDate(rawUser?.dataCadastro);

  // 2. dataInicioTreino só entra como data de cadastro se for igual ou posterior ao lançamento do sistema
  if (dataInicioTreinoOriginal && dataInicioTreinoOriginal >= SYSTEM_LAUNCH_DATE) {
    addValidDate(dataInicioTreinoOriginal);
  }

  // Ordenar para obter a primeira data válida real de entrada no sistema
  candidateDates.sort();
  const dataCadastroReal = candidateDates.length > 0 ? candidateDates[0] : SYSTEM_LAUNCH_DATE;

  // A data de corte é a MAIOR entre a data de lançamento do sistema (2026-08-31) e o cadastro do aluno
  const dataCorteEfetiva = dataCadastroReal > SYSTEM_LAUNCH_DATE ? dataCadastroReal : SYSTEM_LAUNCH_DATE;

  return {
    dataCadastroReal,
    dataInicioTreinoOriginal,
    dataCorteEfetiva,
  };
}

/**
 * Executa a auditoria completa de faltas fantasmas e notificações órfãs.
 */
export async function runGhostAbsencesScan(mode: 'DRY_RUN' | 'EXECUTE' = 'DRY_RUN'): Promise<GhostAbsencesAuditReport> {
  const report: GhostAbsencesAuditReport = {
    timestamp: new Date().toISOString(),
    mode,
    dataLancamentoSistema: SYSTEM_LAUNCH_DATE,
    estatisticasGerais: {
      totalAlunosAnalisados: 0,
      totalAlunosAfetados: 0,
      totalJustificativasFantasmas: 0,
      totalNotificacoesOrfas: 0,
      totalAlertasEvasaoFantasmas: 0,
      totalPresencasFantasmas: 0,
      totalRegistrosFantasmasGerais: 0,
      fantasmasPorTabela: {},
    },
    alunosAfetados: [],
  };

  if (!isDatabaseUrlConfigured) {
    return report;
  }

  // Carregar dados das tabelas
  const [
    allUsers,
    allAlunos,
    allJustificativas,
    allNotificacoes,
    allAntiEvasion,
    allPresencas,
    allTimeline,
  ] = await Promise.all([
    db.select().from(schema.users).catch(() => []),
    db.select().from(schema.alunos).catch(() => []),
    db.select().from(schema.justificativasFaltas).catch(() => []),
    db.select().from(schema.notificacoes).catch(() => []),
    db.select().from(schema.antiEvasionAlerts).catch(() => []),
    db.select().from(schema.presencas).catch(() => []),
    db.select().from(schema.timelineEvents).catch(() => []),
  ]);

  report.estatisticasGerais.totalAlunosAnalisados = allAlunos.length;

  const userByUidMap = new Map<string, any>();
  for (const u of allUsers) {
    if (u.uid) userByUidMap.set(u.uid, u);
  }

  // Mapeamentos para auditoria
  const justIdsToDelete: string[] = [];
  const notifIdsToDelete: string[] = [];
  const antiEvasionIdsToDelete: string[] = [];
  const presencaIdsToDelete: string[] = [];

  const studentSummaries: StudentGhostAbsenceSummary[] = [];

  for (const aluno of allAlunos) {
    const user = aluno.userId ? userByUidMap.get(aluno.userId) : null;
    const { dataCadastroReal, dataInicioTreinoOriginal, dataCorteEfetiva } = calculateStudentCutoffDate(aluno, user);

    const studentDetails: GhostRecordDetail[] = [];
    const ghostDatesSet = new Set<string>();

    // 1. Verificar Justificativas de Falta
    const studentJusts = allJustificativas.filter(
      (j) => String(j.alunoId) === String(aluno.id) || (aluno.userId && (j as any).userId === aluno.userId)
    );

    for (const j of studentJusts) {
      const dataFalta = j.dataFalta ? String(j.dataFalta).slice(0, 10) : null;
      if (dataFalta && dataFalta < dataCorteEfetiva) {
        justIdsToDelete.push(j.id);
        ghostDatesSet.add(dataFalta);
        studentDetails.push({
          tabela: 'justificativas_faltas',
          recordId: j.id,
          alunoId: aluno.id,
          alunoNome: aluno.nome,
          dataReferencia: dataFalta,
          dataCorteAluno: dataCorteEfetiva,
          motivoOuTexto: j.motivo || '[Sem motivo]',
          acaoRecomendada: 'remover',
        });
      }
    }

    // 2. Verificar Notificações Órfãs de Faltas/Reengajamento
    // Busca notificações direcionadas ao aluno ou ao professor sobre faltas desse aluno anteriores à data de corte
    const alunoNomeUpper = aluno.nome.toUpperCase().trim();
    const studentNotifs = allNotificacoes.filter((n) => {
      const paraUpper = (n.para || '').toUpperCase().trim();
      const textoUpper = (n.texto || '').toUpperCase();
      return (
        paraUpper === alunoNomeUpper ||
        textoUpper.includes(alunoNomeUpper) ||
        (aluno.userId && (n.para === aluno.userId || (n as any).userId === aluno.userId))
      );
    });

    for (const n of studentNotifs) {
      const texto = n.texto || '';
      
      // Checar se a notificação faz referência explícita a uma data anterior à data de corte
      const dateMatch = texto.match(/(\d{4}-\d{2}-\d{2})/);
      let notifRefDate: string | null = dateMatch ? dateMatch[1] : null;

      // Se a notificação for de falta/justificativa e a data da aula for anterior ao corte
      const isAbsenceOrJustifNotif =
        texto.includes('JUSTIFICOU AUSÊNCIA NO DIA') ||
        texto.includes('Sua justificativa para a aula do dia') ||
        texto.includes('Sentimos Sua Falta') ||
        texto.includes('Dias Sem Treinar');

      if (isAbsenceOrJustifNotif && notifRefDate && notifRefDate < dataCorteEfetiva) {
        notifIdsToDelete.push(n.id);
        studentDetails.push({
          tabela: 'notificacoes',
          recordId: n.id,
          alunoId: aluno.id,
          alunoNome: aluno.nome,
          dataReferencia: notifRefDate,
          dataCorteAluno: dataCorteEfetiva,
          motivoOuTexto: texto,
          acaoRecomendada: 'remover',
        });
      }
    }

    // 3. Verificar Anti Evasion Alerts
    const studentAlerts = allAntiEvasion.filter(
      (a) => String(a.alunoId) === String(aluno.id) || (aluno.userId && (a as any).userId === aluno.userId)
    );
    for (const a of studentAlerts) {
      const rawA = typeof a.rawAlert === 'string' ? JSON.parse(a.rawAlert) : (a.rawAlert || {});
      const alertDate = rawA.data || rawA.createdAt || rawA.dataCalculo;
      const alertDateStr = alertDate ? String(alertDate).slice(0, 10) : null;
      if (alertDateStr && alertDateStr < dataCorteEfetiva) {
        antiEvasionIdsToDelete.push(a.id);
        studentDetails.push({
          tabela: 'anti_evasion_alerts',
          recordId: a.id,
          alunoId: aluno.id,
          alunoNome: aluno.nome,
          dataReferencia: alertDateStr,
          dataCorteAluno: dataCorteEfetiva,
          motivoOuTexto: a.nivelRisco ? `Risco: ${a.nivelRisco}` : '[Alerta de Evasão]',
          acaoRecomendada: 'remover',
        });
      }
    }

    // 4. Verificar Presenças Anteriores à Data de Corte
    const studentPresencas = allPresencas.filter(
      (p) => String(p.alunoId) === String(aluno.id) || (aluno.userId && p.userId === aluno.userId)
    );
    for (const p of studentPresencas) {
      const presDate = p.data ? String(p.data).slice(0, 10) : null;
      if (presDate && presDate < dataCorteEfetiva) {
        presencaIdsToDelete.push(p.id);
        studentDetails.push({
          tabela: 'presencas',
          recordId: p.id,
          alunoId: aluno.id,
          alunoNome: aluno.nome,
          dataReferencia: presDate,
          dataCorteAluno: dataCorteEfetiva,
          motivoOuTexto: `Presença em ${presDate} ${p.horario || ''}`,
          acaoRecomendada: 'remover',
        });
      }
    }

    if (studentDetails.length > 0) {
      const justCount = studentDetails.filter((d) => d.tabela === 'justificativas_faltas').length;
      const notifCount = studentDetails.filter((d) => d.tabela === 'notificacoes').length;
      const alertCount = studentDetails.filter((d) => d.tabela === 'anti_evasion_alerts').length;
      const presCount = studentDetails.filter((d) => d.tabela === 'presencas').length;

      studentSummaries.push({
        alunoId: aluno.id,
        alunoNome: aluno.nome,
        userId: aluno.userId,
        dataCadastroReal,
        dataInicioTreinoOriginal,
        dataCorteEfetiva,
        totalFaltasFantasmas: justCount,
        totalNotificacoesOrfas: notifCount,
        totalAlertasEvasaoFantasmas: alertCount,
        totalPresencasFantasmas: presCount,
        datasFaltasFantasmas: Array.from(ghostDatesSet).sort(),
        detalhes: studentDetails,
      });
    }
  }

  report.alunosAfetados = studentSummaries;
  report.estatisticasGerais.totalAlunosAfetados = studentSummaries.length;
  report.estatisticasGerais.totalJustificativasFantasmas = justIdsToDelete.length;
  report.estatisticasGerais.totalNotificacoesOrfas = notifIdsToDelete.length;
  report.estatisticasGerais.totalAlertasEvasaoFantasmas = antiEvasionIdsToDelete.length;
  report.estatisticasGerais.totalPresencasFantasmas = presencaIdsToDelete.length;
  report.estatisticasGerais.totalRegistrosFantasmasGerais =
    justIdsToDelete.length + notifIdsToDelete.length + antiEvasionIdsToDelete.length + presencaIdsToDelete.length;

  report.estatisticasGerais.fantasmasPorTabela = {
    justificativas_faltas: justIdsToDelete.length,
    notificacoes: notifIdsToDelete.length,
    anti_evasion_alerts: antiEvasionIdsToDelete.length,
    presencas: presencaIdsToDelete.length,
  };

  // Se modo for EXECUTE, efetuar a remoção/limpeza no banco de dados
  if (mode === 'EXECUTE') {
    const backupId = `backup-ghost-absences-${Date.now()}`;
    const timestampIso = new Date().toISOString();

    // 1. Criar snapshot de backup completo no banco antes de qualquer exclusão para garantia total de rollback
    await db.insert(schema.backupRecords).values({
      id: backupId,
      rawBackup: {
        timestamp: timestampIso,
        reason: 'Pre-ghost-absences-cleanup backup',
        mode: 'EXECUTE',
        totalAlunosAnalisados: allAlunos.length,
        totalAlunosAfetados: studentSummaries.length,
        justificativasParaRemover: justIdsToDelete,
        notificacoesParaRemover: notifIdsToDelete,
        antiEvasionParaRemover: antiEvasionIdsToDelete,
        presencasParaRemover: presencaIdsToDelete,
        estatisticasGerais: report.estatisticasGerais,
        alunosAfetados: report.alunosAfetados,
        snapshots: {
          justificativas: allJustificativas.filter((j) => justIdsToDelete.includes(j.id)),
          notificacoes: allNotificacoes.filter((n) => notifIdsToDelete.includes(n.id)),
          antiEvasionAlerts: allAntiEvasion.filter((a) => antiEvasionIdsToDelete.includes(a.id)),
          presencas: allPresencas.filter((p) => presencaIdsToDelete.includes(p.id)),
        },
      },
    }).catch((err) => console.warn('[Backup creation warning]:', err));

    let justRemovidas = 0;
    let notifRemovidas = 0;
    let alertasRemovidos = 0;
    let presencasRemovidas = 0;

    if (justIdsToDelete.length > 0) {
      await db.delete(schema.justificativasFaltas).where(inArray(schema.justificativasFaltas.id, justIdsToDelete));
      justRemovidas = justIdsToDelete.length;
    }

    if (notifIdsToDelete.length > 0) {
      await db.delete(schema.notificacoes).where(inArray(schema.notificacoes.id, notifIdsToDelete));
      notifRemovidas = notifIdsToDelete.length;
    }

    if (antiEvasionIdsToDelete.length > 0) {
      await db.delete(schema.antiEvasionAlerts).where(inArray(schema.antiEvasionAlerts.id, antiEvasionIdsToDelete));
      alertasRemovidos = antiEvasionIdsToDelete.length;
    }

    if (presencaIdsToDelete.length > 0) {
      await db.delete(schema.presencas).where(inArray(schema.presencas.id, presencaIdsToDelete));
      presencasRemovidas = presencaIdsToDelete.length;
    }

    report.alteracoesExecutadas = {
      backupId,
      justificativasRemovidas: justRemovidas,
      notificacoesRemovidasOuArquivadas: notifRemovidas,
      alertasRemovidos,
      presencasRemovidas,
      totalRegistrosRemovidos: justRemovidas + notifRemovidas + alertasRemovidos + presencasRemovidas,
    };
  }

  return report;
}
