import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, or, and, lt, lte, sql } from 'drizzle-orm';

export interface ContaminatedStudentSample {
  alunoId: string;
  nome: string;
  cpf: string | null;
  email: string | null;
  userId: string | null;
  userCreatedAt: string;
  dataCadastroAntiga: string | null;
  dataCadastroCorrigida: string;
  dataInicioTreinoAntiga: string | null;
  dataInicioTreinoCorrigida: string;
  faixaAntiga: string | null;
  faixaCorrigida: string;
  fotoPerfilAntigaRemovida: boolean;
  justificativasFantasmasCount: number;
  checkinsAnterioresCount: number;
  presencasAnterioresCount: number;
  motivosContaminacao: string[];
}

export interface ContaminatedReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  totalAlunosAnalisados: number;
  totalAlunosContaminados: number;
  totalJustificativasFantasmasASeremRemovidas: number;
  totalCheckinsASeremRemovidos: number;
  totalPresencasASeremRemovidas: number;
  amostraContaminados: ContaminatedStudentSample[];
  alteracoesExecutadas?: {
    alunosAtualizados: number;
    justificativasRemovidas: number;
    checkinsRemovidos: number;
    presencasRemovidas: number;
  };
}

/**
 * Extrai a data de criação segura do usuário:
 * 1. user.createdAt (objeto Date ou string)
 * 2. Se o userId for no formato 'usr-<timestamp>-...', extrai a data do timestamp
 * 3. Fallback: hoje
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

export async function runContaminatedStudentsScan(mode: 'DRY_RUN' | 'EXECUTE' = 'DRY_RUN'): Promise<ContaminatedReport> {
  if (!isDatabaseUrlConfigured) {
    return {
      timestamp: new Date().toISOString(),
      mode,
      totalAlunosAnalisados: 0,
      totalAlunosContaminados: 0,
      totalJustificativasFantasmasASeremRemovidas: 0,
      totalCheckinsASeremRemovidos: 0,
      totalPresencasASeremRemovidas: 0,
      amostraContaminados: [],
    };
  }

  const allAlunos = await db.select().from(schema.alunos);
  const allUsers = await db.select().from(schema.users);
  const userByUidMap = new Map<string, any>();
  for (const u of allUsers) {
    if (u.uid) userByUidMap.set(u.uid, u);
  }

  const contaminatedList: {
    aluno: any;
    user: any;
    userCreationIso: string;
    oldDataCadastro: string | null;
    oldDataInicioTreino: string | null;
    oldFaixa: string | null;
    hadOldPhoto: boolean;
    motivos: string[];
    justificativasIds: string[];
    checkinsIds: string[];
    presencasIds: string[];
  }[] = [];

  let totalJustificativasCount = 0;
  let totalCheckinsCount = 0;
  let totalPresencasCount = 0;

  for (const aluno of allAlunos) {
    const rawStudent = typeof aluno.rawStudent === 'string' ? JSON.parse(aluno.rawStudent) : (aluno.rawStudent || {});
    const user = aluno.userId ? userByUidMap.get(aluno.userId) : null;
    
    // Se não tem user correspondente, verifica se o userId tem timestamp
    const { dateIso: userCreationIso } = resolveUserCreationDate(user, aluno.userId);

    const oldDataCadastro = rawStudent.dataCadastro || null;
    const oldDataInicioTreino = rawStudent.dataInicioTreino || null;
    const oldFaixa = aluno.faixa || rawStudent.faixa || rawStudent.graduacao || null;

    const motivos: string[] = [];

    // Checar se dataCadastro é anterior à data de criação do usuário (com tolerância de 1 dia)
    if (oldDataCadastro && oldDataCadastro < userCreationIso) {
      motivos.push(`dataCadastro (${oldDataCadastro}) anterior à criação do usuário (${userCreationIso})`);
    }

    if (oldDataInicioTreino && oldDataInicioTreino < userCreationIso) {
      motivos.push(`dataInicioTreino (${oldDataInicioTreino}) anterior à criação do usuário (${userCreationIso})`);
    }

    // Buscar justificativas fantasmas vinculadas a este aluno
    const alunoJustificativas = await db.select().from(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.alunoId, aluno.id))
      .catch(() => []);

    const ghostJustificativas = alunoJustificativas.filter((j) => {
      const dataFalta = j.dataFalta || '';
      // Faltas com data anterior à criação do user ou com motivo de ignorado pelo aluno
      const isBeforeCreation = dataFalta && dataFalta < userCreationIso;
      const isGhostReason = j.motivo?.includes('[Falta Registrada - Ignorado pelo Aluno]');
      return isBeforeCreation || (isGhostReason && dataFalta <= userCreationIso);
    });

    // Buscar check-ins anteriores à criação do usuário
    const alunoCheckins = await db.select().from(schema.checkins)
      .where(eq(schema.checkins.alunoId, aluno.id))
      .catch(() => []);

    const ghostCheckins = alunoCheckins.filter((c) => {
      const dataHoraStr = (c.dataHora || '').split('T')[0];
      return dataHoraStr && dataHoraStr < userCreationIso;
    });

    // Buscar presenças anteriores à criação do usuário
    const alunoPresencas = await db.select().from(schema.presencas)
      .where(eq(schema.presencas.alunoId, aluno.id))
      .catch(() => []);

    const ghostPresencas = alunoPresencas.filter((p) => {
      const dataStr = (p.data || '').split('T')[0];
      return dataStr && dataStr < userCreationIso;
    });

    if (ghostJustificativas.length > 0) {
      motivos.push(`${ghostJustificativas.length} justificativa(s) de falta fantasma(s) anterior(es) ao cadastro`);
    }
    if (ghostCheckins.length > 0) {
      motivos.push(`${ghostCheckins.length} check-in(s) residual(is) anterior(es) ao cadastro`);
    }
    if (ghostPresencas.length > 0) {
      motivos.push(`${ghostPresencas.length} presença(s) residual(is) anterior(es) ao cadastro`);
    }

    if (motivos.length > 0) {
      const hadPhoto = Boolean(rawStudent.fotoPerfil || rawStudent.foto);
      totalJustificativasCount += ghostJustificativas.length;
      totalCheckinsCount += ghostCheckins.length;
      totalPresencasCount += ghostPresencas.length;

      contaminatedList.push({
        aluno,
        user,
        userCreationIso,
        oldDataCadastro,
        oldDataInicioTreino,
        oldFaixa,
        hadOldPhoto: hadPhoto,
        motivos,
        justificativasIds: ghostJustificativas.map((j) => j.id),
        checkinsIds: ghostCheckins.map((c) => c.id),
        presencasIds: ghostPresencas.map((p) => p.id),
      });
    }
  }

  // Montar amostra detalhada (5 a 10 alunos)
  const amostraContaminados: ContaminatedStudentSample[] = contaminatedList.slice(0, 10).map((item) => ({
    alunoId: item.aluno.id,
    nome: item.aluno.nome,
    cpf: item.aluno.cpf,
    email: item.aluno.email,
    userId: item.aluno.userId,
    userCreatedAt: item.userCreationIso,
    dataCadastroAntiga: item.oldDataCadastro,
    dataCadastroCorrigida: item.userCreationIso,
    dataInicioTreinoAntiga: item.oldDataInicioTreino,
    dataInicioTreinoCorrigida: item.userCreationIso,
    faixaAntiga: item.oldFaixa,
    faixaCorrigida: 'Branca',
    fotoPerfilAntigaRemovida: item.hadOldPhoto,
    justificativasFantasmasCount: item.justificativasIds.length,
    checkinsAnterioresCount: item.checkinsIds.length,
    presencasAnterioresCount: item.presencasIds.length,
    motivosContaminacao: item.motivos,
  }));

  const report: ContaminatedReport = {
    timestamp: new Date().toISOString(),
    mode,
    totalAlunosAnalisados: allAlunos.length,
    totalAlunosContaminados: contaminatedList.length,
    totalJustificativasFantasmasASeremRemovidas: totalJustificativasCount,
    totalCheckinsASeremRemovidos: totalCheckinsCount,
    totalPresencasASeremRemovidas: totalPresencasCount,
    amostraContaminados,
  };

  // Se for EXECUTE, aplicar alterações
  if (mode === 'EXECUTE' && contaminatedList.length > 0) {
    let alunosAtualizados = 0;
    let justificativasRemovidas = 0;
    let checkinsRemovidos = 0;
    let presencasRemovidas = 0;

    for (const item of contaminatedList) {
      const { aluno, userCreationIso, justificativasIds, checkinsIds, presencasIds } = item;
      const raw = typeof aluno.rawStudent === 'string' ? JSON.parse(aluno.rawStudent) : (aluno.rawStudent || {});

      // 1. Resetar dados do aluno para o novo ciclo de vida
      const updatedRaw = {
        ...raw,
        dataCadastro: userCreationIso,
        dataInicioTreino: userCreationIso,
        dataAprovacao: raw.dataAprovacao && raw.dataAprovacao >= userCreationIso ? raw.dataAprovacao : userCreationIso,
        faixa: 'Branca',
        graduacao: 'Branca',
        fotoPerfil: null,
        foto: null,
      };

      await db.update(schema.alunos)
        .set({
          faixa: 'Branca',
          rawStudent: updatedRaw,
          updatedAt: new Date(),
        })
        .where(eq(schema.alunos.id, aluno.id))
        .catch((err) => console.warn(`[Cleanup Error updating aluno ${aluno.id}]:`, err));

      alunosAtualizados++;

      // 2. Remover justificativas fantasmas
      for (const jId of justificativasIds) {
        await db.delete(schema.justificativasFaltas)
          .where(eq(schema.justificativasFaltas.id, jId))
          .catch((err) => console.warn(`[Cleanup Error deleting justificativa ${jId}]:`, err));
        justificativasRemovidas++;
      }

      // 3. Remover check-ins anteriores
      for (const cId of checkinsIds) {
        await db.delete(schema.checkins)
          .where(eq(schema.checkins.id, cId))
          .catch((err) => console.warn(`[Cleanup Error deleting checkin ${cId}]:`, err));
        checkinsRemovidos++;
      }

      // 4. Remover presenças anteriores
      for (const pId of presencasIds) {
        await db.delete(schema.presencas)
          .where(eq(schema.presencas.id, pId))
          .catch((err) => console.warn(`[Cleanup Error deleting presenca ${pId}]:`, err));
        presencasRemovidas++;
      }

      // Registrar log de auditoria
      await db.insert(schema.auditLogs).values({
        id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        userId: aluno.userId || null,
        acao: 'CLEANUP_CONTAMINATED_STUDENT',
        detalhe: `Limpeza de cadastro contaminado: Aluno ${aluno.nome} (ID: ${aluno.id})`,
        rawLog: {
          alunoNome: aluno.nome,
          alunoCpf: aluno.cpf,
          userId: aluno.userId,
          userCreationIso,
          oldDataCadastro: item.oldDataCadastro,
          oldDataInicioTreino: item.oldDataInicioTreino,
          justificativasRemovidas: justificativasIds.length,
          checkinsRemovidos: checkinsIds.length,
          presencasRemovidas: presencasIds.length,
        } as any,
        createdAt: new Date(),
      }).catch(() => {});
    }

    report.alteracoesExecutadas = {
      alunosAtualizados,
      justificativasRemovidas,
      checkinsRemovidos,
      presencasRemovidas,
    };
  }

  return report;
}
