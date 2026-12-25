import { eq } from 'drizzle-orm';
import { getTurmaBusinessSignature } from './turma-dedup.js';
import { db, pool, ensureSchema, ensureProvasEnviadasSchema, isDatabaseUrlConfigured, isConnectionError } from './db.js';
import * as schema from './schema.js';
import {
  INITIAL_USERS,
  INITIAL_STUDENTS,
  INITIAL_PROFESSORS,
  INITIAL_TURMAS,
  INITIAL_TRAINING_SCHEDULES,
  INITIAL_GRADE,
  INITIAL_NEWS,
  INITIAL_VIDEOS,
  INITIAL_CAROUSEL_FOTOS,
  INITIAL_LIVE_STREAMS,
  INITIAL_REWARDS,
} from './initial-data.js';
import { CONTRATOS_INICIAIS } from '../../src/data/contratosOficiais.js';
import { runServerAbsenceReconciliation } from './absence-reconciliation-service.js';
import { syncAndNormalizeExamRows } from './exam-schedule-service.js';

export const defaultState: Record<string, any> = {
  usuarios: INITIAL_USERS,
  alunos: INITIAL_STUDENTS,
  professores: INITIAL_PROFESSORS,
  turmas: INITIAL_TURMAS,
  trainingSchedules: INITIAL_TRAINING_SCHEDULES,
  grade: INITIAL_GRADE,
  noticias: INITIAL_NEWS,
  videos: INITIAL_VIDEOS,
  carouselFotos: INITIAL_CAROUSEL_FOTOS,
  liveStreams: [],
  contratosOficiais: CONTRATOS_INICIAIS,
  recompensas: INITIAL_REWARDS,
  gratificacoesRecompensas: INITIAL_REWARDS,
  resgatesRecompensas: [],
  aulasExperimentais: [],
  carteirinhasCoringa: [],
  competidoresExperimentais: [],

  checkinsPendentes: [],
  checkinsConfirmados: [],
  professorCheckins: [],
  justificativasFaltas: [],
  carteirinhasMap: {},
  notificacoes: [],
  publicidades: [],
  confrontoCampeonatos: [],
  confrontoInscricoes: [],
  certificados: [],
  provasEnviadas: [],
  evaluationCycles: [],
  studentEvaluations: [],
  evaluationSettings: {
    notaMinima: 7.0,
    frequenciaMinima: 75,
    criterios: [],
  },
  mensalidades: [],
  contratoAceites: [],
  studentDocuments: [],
  registroPresencas: [],
  presencas: [],
  aulasCanceladas: [],
};

async function safeQuery(
  queryPromise: Promise<any>,
  tableName: string,
  isCritical = false
): Promise<any[]> {
  try {
    return await queryPromise;
  } catch (err: any) {
    if (isConnectionError(err)) {
      console.error(`[CloudSQL Query Error] Connection failure querying table "${tableName}":`, err?.message || err);
      throw err;
    }
    const errCode = String(err?.code || '').toUpperCase();
    const errMsg = String(err?.message || '');
    const isColumnMissing = errCode === '42703' || /column\s+.*\s+does not exist/i.test(errMsg);
    if (isColumnMissing) {
      console.error(`[CloudSQL Schema Drift] Missing column when querying "${tableName}":`, {
        code: errCode,
        message: errMsg,
      });
      if (isCritical) throw err;
      return [];
    }
    const isTableMissing = errCode === '42P01' || (/relation\s+.*\s+does not exist/i.test(errMsg));
    if (isTableMissing) {
      console.warn(`[CloudSQL Query Notice] Table "${tableName}" does not exist yet.`);
      return [];
    }
    if (isCritical) {
      console.error(`[CloudSQL Query Error] Query on critical table "${tableName}" failed:`, err?.message || err);
      throw err;
    }
    console.warn(`[CloudSQL Query Warning] Query on table "${tableName}" notice:`, err?.message || err);
    return [];
  }
}

async function safeQueryProvasEnviadas(): Promise<any[]> {
  try {
    await ensureProvasEnviadasSchema(pool);
    return await db.select().from(schema.provasEnviadas);
  } catch (err: any) {
    if (isConnectionError(err)) {
      console.error('[CloudSQL Query Error] Connection failure querying "provas_enviadas":', err?.message || err);
      throw err;
    }
    const errCode = String(err?.code || '').toUpperCase();
    const errMsg = String(err?.message || '');
    if (errCode === '42703' || errCode === '42P01' || errMsg.includes('does not exist')) {
      try {
        console.warn('[CloudSQL Self-Heal] Recreating/updating provas_enviadas columns and retrying fetch...');
        await ensureProvasEnviadasSchema(pool, true);
        return await db.select().from(schema.provasEnviadas);
      } catch (retryErr: any) {
        console.error('[CloudSQL Query Error] provas_enviadas retry failed after DDL self-heal:', {
          code: retryErr?.code,
          message: retryErr?.message || String(retryErr),
        });
        return [];
      }
    }
    console.error('[CloudSQL Query Error] Query on "provas_enviadas" failed:', {
      code: errCode,
      message: errMsg,
    });
    return [];
  }
}

function hasValidPhotoContent(photo: any): boolean {
  if (!photo) return false;
  if (typeof photo === 'string') {
    const trimmed = photo.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return false;
    return true;
  }
  if (Buffer.isBuffer(photo) && photo.length > 0) return true;
  if (typeof photo === 'object' && (photo.fotoPerfil || photo.url || photo.foto || photo.base64)) return true;
  return false;
}

function cleanRawEntity(rawInput: any): Record<string, any> {
  const clean = (rawInput && typeof rawInput === 'object') ? { ...rawInput } : {};
  delete clean.foto;
  delete clean.photo;
  delete clean.avatar;
  delete clean.fotoPerfil;
  delete clean.base64;
  delete clean.fotoUrl;
  return clean;
}

export async function fetchStateFromCloudSQL(): Promise<Record<string, any>> {
  if (!isDatabaseUrlConfigured) {
    const err: any = new Error('DATABASE_URL is not configured');
    err.code = 'MISSING_DATABASE_URL';
    throw err;
  }

  try {
    await ensureSchema();

    // Query in 4 structured batches to avoid connection pool starvation (pool max: 10)
    // Batch 1: Primary Identity & System Config (Critical tables)
    const [
      usersRows,
      alunosRows,
      professoresRows,
      turmasRows,
      configsRows,
      carteirinhasRows,
      usuarioTurmasRows,
      turmaProfessoresRows,
    ] = await Promise.all([
      safeQuery(db.select().from(schema.users), 'users', true),
      safeQuery(db.select().from(schema.alunos), 'alunos', true),
      safeQuery(db.select().from(schema.professores), 'professores', false),
      safeQuery(db.select().from(schema.turmas), 'turmas', false),
      safeQuery(db.select().from(schema.systemConfigs), 'system_configs', true),
      safeQuery(db.select().from(schema.carteirinhas), 'carteirinhas', false),
      safeQuery(db.select().from(schema.usuarioTurmas), 'usuario_turmas', false),
      safeQuery(db.select().from(schema.turmaProfessores), 'turma_professores', false),
    ]);

    // Batch 2: Schedules, Checkins, Presences & Financial/Contracts
    const [
      schedulesRows,
      aulasRows,
      checkinsRows,
      presencasRows,
      justificativasRows,
      mensalidadesRows,
      contratosRows,
      aceitesRows,
    ] = await Promise.all([
      safeQuery(db.select().from(schema.trainingSchedules), 'training_schedules', false),
      safeQuery(db.select().from(schema.aulasExperimentais), 'aulas_experimentais', false),
      safeQuery(db.select().from(schema.checkins), 'checkins', false),
      safeQuery(db.select().from(schema.presencas), 'presencas', false),
      safeQuery(db.select().from(schema.justificativasFaltas), 'justificativas_faltas', false),
      safeQuery(db.select().from(schema.mensalidadesAlunos), 'mensalidades_alunos', false),
      safeQuery(db.select().from(schema.contratosOficiais), 'contratos_oficiais', false),
      safeQuery(db.select().from(schema.contratoAceites), 'contrato_aceites', false),
    ]);

    // Batch 3: Documents, Evaluations, News & Notifications
    const [
      studentDocsRows,
      cyclesRows,
      evalsRows,
      settingsRows,
      noticiasRows,
      videosRows,
      notificacoesRows,
      publicidadesRows,
    ] = await Promise.all([
      safeQuery(db.select().from(schema.studentDocuments), 'student_documents', false),
      safeQuery(db.select().from(schema.evaluationCycles), 'evaluation_cycles', false),
      safeQuery(db.select().from(schema.studentEvaluations), 'student_evaluations', false),
      safeQuery(db.select().from(schema.evaluationSettings), 'evaluation_settings', false),
      safeQuery(db.select().from(schema.noticias), 'noticias', false),
      safeQuery(db.select().from(schema.videos), 'videos', false),
      safeQuery(db.select().from(schema.notificacoes), 'notificacoes', false),
      safeQuery(db.select().from(schema.publicidades), 'publicidades', false),
    ]);

    // Batch 4: Tournaments, Exams, Gamification & Live Streams
    const [
      liveStreamsRows,
      campeonatosRows,
      inscricoesRows,
      certificadosRows,
      provasRows,
      recompensasRows,
      resgatesRows,
      metasRows,
      aulasCanceladasRows,
      coringasRows,
      competidoresRows,
      campeonatoAdminsRows,
    ] = await Promise.all([
      safeQuery(db.select().from(schema.liveStreams), 'live_streams', false),
      safeQuery(db.select().from(schema.campeonatos), 'campeonatos', false),
      safeQuery(db.select().from(schema.campeonatoInscricoes), 'campeonato_inscricoes', false),
      safeQuery(db.select().from(schema.certificados), 'certificados', false),
      safeQueryProvasEnviadas(),
      safeQuery(db.select().from(schema.gratificacoesRecompensas), 'gratificacoes_recompensas', false),
      safeQuery(db.select().from(schema.resgatesRecompensas), 'resgates_recompensas', false),
      safeQuery(db.select().from(schema.metasAlunos), 'metas_alunos', false),
      safeQuery(db.select().from(schema.aulasCanceladas), 'aulas_canceladas', false),
      safeQuery(db.select().from(schema.carteirinhasCoringa).orderBy(schema.carteirinhasCoringa.numero), 'carteirinhas_coringa', false),
      safeQuery(db.select().from(schema.aulasExperimentaisCompetidores), 'aulas_experimentais_competidores', false),
      safeQuery(db.select().from(schema.campeonatoAdmins), 'campeonato_admins', false),
    ]);


    const state: Record<string, any> = { ...defaultState };

    // Dynamic system_configs overlay first
    if (configsRows && configsRows.length > 0) {
      for (const row of configsRows) {
        if (row.key && row.value !== undefined) {
          state[row.key] = row.value;
          if (row.key === 'arena_contract_logo_config') {
            state._metaLogoUpdatedAt = row.updatedAt ? new Date(row.updatedAt).getTime() : 0;
          }
        }
      }
    }

    if (usersRows && usersRows.length > 0) {
      state.usuarios = usersRows.map((r: any) => {
        const raw = cleanRawEntity(r.rawUser);
        // CANÔNICO: As colunas relacionais do banco têm prioridade máxima sobre o JSON bruto
        const canonicalTipo = r.tipo || raw.tipo || 'aluno';
        const canonicalAprovado = r.aprovado !== undefined && r.aprovado !== null ? Boolean(r.aprovado) : (raw.aprovado !== undefined ? Boolean(raw.aprovado) : true);
        const canonicalStatus = r.status || raw.status || (canonicalAprovado ? 'ativo' : 'pendente');

        const targetUid = r.uid || raw.uid || String(r.id);
        const hasPhoto = hasValidPhotoContent(r.fotoPerfil) ||
          hasValidPhotoContent(r.rawUser?.fotoPerfil) ||
          hasValidPhotoContent(r.rawUser?.foto);
        const uVersion = new Date(r.updatedAt || r.createdAt || 0).getTime();
        const uFoto = hasPhoto ? `/api/avatar/user/${targetUid}?v=${uVersion}` : null;

        return {
          ...raw,
          id: r.id,
          uid: targetUid,
          nome: r.name || raw.nome || 'Usuário Arena',
          email: r.email || raw.email || '',
          cpf: r.cpf || raw.cpf || null,
          fotoPerfil: uFoto,
          temFoto: hasPhoto,
          tipo: canonicalTipo, // AUTORIDADE CANÔNICA
          aprovado: canonicalAprovado,
          status: canonicalStatus,
          perfilLabel: r.perfilLabel || raw.perfilLabel || null,
          turmaIds: Array.isArray(raw.turmaIds) ? raw.turmaIds : [],
          turmas: Array.isArray(raw.turmas) ? raw.turmas : [],
          notificacoes: Array.isArray(raw.notificacoes) ? raw.notificacoes : [],
        };
      });
    }

    if (alunosRows && alunosRows.length > 0) {
      state.alunos = alunosRows.map((r: any) => {
        const raw = cleanRawEntity(r.rawStudent);
        const sCpf = (r.cpf || raw.cpf || '').replace(/\D/g, '');
        const sUserId = r.userId || raw.userId;
        const sEmail = (r.email || raw.email || '').trim().toLowerCase();

        // Encontrar usuário correspondente com precisão estrita (CPF, UID, Email ou usuarioId explícito)
        const matchedUser = (state.usuarios || []).find((u: any) => {
          if (raw.usuarioId != null && Number(raw.usuarioId) === Number(u.id)) return true;
          if (sCpf && sCpf.length === 11 && u.cpf && String(u.cpf).replace(/\D/g, '') === sCpf) return true;
          if (sUserId && u.uid && String(u.uid) === String(sUserId)) return true;
          if (sEmail && !sEmail.endsWith('@arena.com') && u.email && String(u.email).trim().toLowerCase() === sEmail) return true;
          return false;
        });

        const canonicalUsuarioId = matchedUser ? Number(matchedUser.id) : (raw.usuarioId != null ? Number(raw.usuarioId) : null);

        const hasStudentPhoto = hasValidPhotoContent(r.fotoPerfil) ||
          hasValidPhotoContent(r.rawStudent?.fotoPerfil) ||
          hasValidPhotoContent(r.rawStudent?.foto) ||
          Boolean(matchedUser?.temFoto);

        const aVersion = new Date(r.updatedAt || r.createdAt || matchedUser?.updatedAt || 0).getTime();
        const aFoto = hasStudentPhoto
          ? `/api/avatar/student/${r.id}?v=${aVersion}`
          : (matchedUser?.fotoPerfil || null);

        return {
          ...raw,
          id: r.id,
          userId: sUserId || (matchedUser ? matchedUser.uid : undefined),
          usuarioId: canonicalUsuarioId,
          nome: r.nome || raw.nome || (matchedUser ? matchedUser.nome : 'Aluno Arena'),
          cpf: r.cpf || raw.cpf || (matchedUser ? matchedUser.cpf : null),
          email: r.email || raw.email || (matchedUser ? matchedUser.email : null),
          telefone: r.telefone || raw.telefone || (matchedUser ? matchedUser.whatsapp : null),
          fotoPerfil: aFoto,
          temFoto: Boolean(hasStudentPhoto),
          faixa: r.faixa || raw.faixa || 'Branca',
          graus: r.graus !== undefined ? r.graus : (raw.graus !== undefined ? raw.graus : 0),
          aprovado: matchedUser ? (matchedUser.aprovado !== false) : (raw.aprovado !== undefined ? Boolean(raw.aprovado) : true),
          ativo: matchedUser ? (matchedUser.ativo !== false && matchedUser.status === 'ativo') : (raw.ativo !== undefined ? Boolean(raw.ativo) : true),
          status: r.status || (matchedUser && matchedUser.status ? matchedUser.status : (raw.status || 'ativo')),
          professorResponsavelNome: r.professorResponsavel || raw.professorResponsavelNome || '',
          checkins: Array.isArray(raw.checkins) ? Array.from(new Set(raw.checkins.filter((c: any) => typeof c === 'string' && c.trim()))) : [],
          turmaIds: Array.isArray(raw.turmaIds) ? raw.turmaIds : [],
          turmas: Array.isArray(raw.turmas) ? raw.turmas : [],
          historicoGraduacoes: Array.isArray(raw.historicoGraduacoes) ? raw.historicoGraduacoes : [],
          historicoProvas: Array.isArray(raw.historicoProvas) ? raw.historicoProvas : [],
          notaAvaliacao: raw.notaAvaliacao !== undefined && raw.notaAvaliacao !== null && raw.notaAvaliacao !== '' && Number.isFinite(Number(typeof raw.notaAvaliacao === 'string' ? raw.notaAvaliacao.replace(',', '.') : raw.notaAvaliacao))
            ? Number(typeof raw.notaAvaliacao === 'string' ? raw.notaAvaliacao.replace(',', '.') : raw.notaAvaliacao)
            : null,
          mediaGeral: raw.mediaGeral !== undefined && raw.mediaGeral !== null && raw.mediaGeral !== '' && Number.isFinite(Number(typeof raw.mediaGeral === 'string' ? raw.mediaGeral.replace(',', '.') : raw.mediaGeral))
            ? Number(typeof raw.mediaGeral === 'string' ? raw.mediaGeral.replace(',', '.') : raw.mediaGeral)
            : 0,
        };
      });
    }

    // --- RECONCILIAÇÃO BIDIRECIONAL CANÔNICA (users.tipo é a FONTE DE VERDADE) ---
    if (state.usuarios && state.usuarios.length > 0) {
      if (!state.alunos) state.alunos = [];
      if (!state.professores) state.professores = [];

      for (const u of state.usuarios) {
        const uId = u.id !== undefined && u.id !== null ? Number(u.id) : null;
        const uUid = u.uid ? String(u.uid) : '';
        const uCpfClean = u.cpf ? String(u.cpf).replace(/\D/g, '') : '';
        const uEmailClean = u.email ? String(u.email).trim().toLowerCase() : '';
        const isUserActive = u.aprovado === true || u.status === 'ativo';

        if (u.tipo === 'aluno') {
          // --- 1. Usuário é ALUNO: Garantir ficha operacional em state.alunos ---
          let matchedStudentIndex = state.alunos.findIndex((a: any) => {
            if (uId !== null && a.usuarioId != null && Number(a.usuarioId) === uId) return true;
            if (uCpfClean && uCpfClean.length === 11 && a.cpf && String(a.cpf).replace(/\D/g, '') === uCpfClean) return true;
            if (uUid && a.userId && String(a.userId) === uUid) return true;
            if (uEmailClean && !uEmailClean.endsWith('@arena.com') && a.email && String(a.email).trim().toLowerCase() === uEmailClean) return true;
            return false;
          });

          if (matchedStudentIndex >= 0) {
            const existingSt = state.alunos[matchedStudentIndex];
            state.alunos[matchedStudentIndex] = {
              ...existingSt,
              usuarioId: uId !== null ? uId : existingSt.usuarioId,
              nome: existingSt.nome || u.nome || 'Aluno Arena',
              cpf: existingSt.cpf || u.cpf || null,
              email: existingSt.email || u.email || null,
              whatsapp: existingSt.whatsapp || u.whatsapp || null,
              telefone: existingSt.telefone || existingSt.whatsapp || u.whatsapp || null,
              faixa: existingSt.faixa || u.faixa || 'Branca',
              turma: existingSt.turma || u.turma || '',
              turmaId: existingSt.turmaId || (u.turmaId ? String(u.turmaId) : ''),
              dataInicioTreino: existingSt.dataInicioTreino || u.dataInicioTreino || u.dataCadastro || '',
              professorResponsavelId: existingSt.professorResponsavelId !== undefined ? existingSt.professorResponsavelId : u.professorResponsavelId,
              professorResponsavelNome: existingSt.professorResponsavelNome || u.professorResponsavelNome || '',
              tipo: 'aluno',
              aprovado: u.aprovado !== false,
              ativo: isUserActive,
              status: isUserActive ? 'ativo' : (u.status || 'pendente'),
              isHistorico: false,
              checkins: Array.isArray(existingSt.checkins) ? existingSt.checkins : [],
              turmaIds: Array.isArray(existingSt.turmaIds) ? existingSt.turmaIds : [],
              turmas: Array.isArray(existingSt.turmas) ? existingSt.turmas : [],
              historicoGraduacoes: Array.isArray(existingSt.historicoGraduacoes) ? existingSt.historicoGraduacoes : [],
              historicoProvas: Array.isArray(existingSt.historicoProvas) ? existingSt.historicoProvas : [],
            };
          } else {
            // Criar ficha faltante para o usuário aluno (ex: Eduardo Felipe ID 378 migrado de perfil)
            const syntheticStudentId = uId !== null ? uId : `aluno-${uUid || u.id || 'synthetic'}`;
            const newStudentObj: any = {
              id: syntheticStudentId,
              usuarioId: uId !== null ? uId : syntheticStudentId,
              userId: uUid || String(syntheticStudentId),
              nome: u.nome || 'Aluno Arena',
              cpf: u.cpf || null,
              email: u.email || null,
              whatsapp: u.whatsapp || u.telefone || null,
              telefone: u.whatsapp || u.telefone || null,
              faixa: u.faixa || 'Branca',
              graduacao: u.faixa || 'Branca',
              turma: u.turma || '',
              turmaId: u.turmaId ? String(u.turmaId) : '',
              dataNascimento: u.dataNascimento || null,
              idade: 18,
              endereco: u.endereco || '',
              tipoSangue: u.tipoSangue || '',
              alergico: u.alergico || 'Nenhum',
              fotoPerfil: u.fotoPerfil || null,
              temFoto: Boolean(u.temFoto || u.fotoPerfil),
              ativo: isUserActive,
              status: isUserActive ? 'ativo' : 'pendente',
              checkins: [],
              pontosCompeticao: 0,
              notaAvaliacao: null,
              mediaGeral: 0,
              medalhasOuro: 0,
              medalhasPrata: 0,
              medalhasBronze: 0,
              presencas: 0,
              historicoGraduacoes: [],
              dataCadastro: u.dataCadastro || new Date().toISOString().split('T')[0],
              dataInicioTreino: u.dataInicioTreino || u.dataCadastro || new Date().toISOString().split('T')[0],
              tipo: 'aluno',
              professorResponsavelId: u.professorResponsavelId || null,
              professorResponsavelNome: u.professorResponsavelNome || '',
              contatoEmergenciaNome: u.contatoEmergenciaNome || '',
              contatoEmergenciaTelefone: u.contatoEmergenciaTelefone || '',
              isHistorico: false,
            };

            state.alunos.push(newStudentObj);
          }

          // Se houver registro em state.professores para este usuário aluno, neutralizar como histórico
          state.professores.forEach((p: any) => {
            const isMatch = (uId !== null && (Number(p.id) === uId || String(p.id) === String(uId) || (p.userId && String(p.userId) === String(uId)))) ||
              (uUid && (p.userId && String(p.userId) === uUid || String(p.id) === uUid)) ||
              (uEmailClean && !uEmailClean.endsWith('@arena.com') && p.email && String(p.email).trim().toLowerCase() === uEmailClean);
            if (isMatch) {
              p.tipo = 'aluno';
              p.isHistorico = true;
              p.ativo = false;
            }
          });
        } else if (u.tipo === 'professor' || u.tipo === 'instrutor') {
          // --- 2. Usuário é PROFESSOR ou INSTRUTOR: Garantir registro em state.professores ---
          // Se houver ficha em state.alunos para este usuário, marcar como histórico (NÃO operacional)
          state.alunos.forEach((a: any) => {
            const isMatch = (uId !== null && a.usuarioId != null && Number(a.usuarioId) === uId) ||
              (uUid && a.userId && String(a.userId) === uUid) ||
              (uCpfClean && uCpfClean.length === 11 && a.cpf && String(a.cpf).replace(/\D/g, '') === uCpfClean);
            if (isMatch) {
              a.tipo = u.tipo;
              a.isHistorico = true;
            }
          });

          // Garantir em state.professores
          const profIdStr = uId !== null ? String(uId) : (uUid || `prof-${u.email}`);
          let existingProfIndex = state.professores.findIndex((p: any) => {
            if (uId !== null && (Number(p.id) === uId || String(p.id) === String(uId) || (p.userId && String(p.userId) === String(uId)))) return true;
            if (uUid && (p.userId && String(p.userId) === uUid || String(p.id) === uUid)) return true;
            if (uEmailClean && p.email && String(p.email).trim().toLowerCase() === uEmailClean) return true;
            return false;
          });

          const profObj = {
            id: uId !== null ? uId : profIdStr,
            userId: uUid || String(uId || profIdStr),
            nome: u.nome || 'Professor Arena',
            email: u.email || null,
            telefone: u.whatsapp || u.telefone || null,
            fotoPerfil: u.fotoPerfil || null,
            temFoto: Boolean(u.temFoto || u.fotoPerfil),
            faixa: u.faixa || 'Preta',
            grau: u.grau || 1,
            tipo: u.tipo,
            aprovado: isUserActive,
            ativo: isUserActive,
            status: isUserActive ? 'ativo' : 'pendente',
            isHistorico: false,
          };

          if (existingProfIndex >= 0) {
            state.professores[existingProfIndex] = {
              ...state.professores[existingProfIndex],
              ...profObj,
            };
          } else {
            state.professores.push(profObj);
          }
        }
      }
    }

    if (professoresRows && professoresRows.length > 0) {
      for (const r of professoresRows) {
        const raw = cleanRawEntity(r.rawProfessor);
        const pId = r.id;
        const pUserId = r.userId || raw.userId;
        const pEmailClean = r.email ? String(r.email).trim().toLowerCase() : (raw.email ? String(raw.email).trim().toLowerCase() : '');

        // Localizar o User canônico deste professor
        const canonicalUser = state.usuarios?.find((u: any) => {
          if (pId && (Number(u.id) === Number(pId) || String(u.id) === String(pId) || String(u.uid) === String(pId))) return true;
          if (pUserId && (Number(u.id) === Number(pUserId) || String(u.id) === String(pUserId) || String(u.uid) === String(pUserId))) return true;
          if (pEmailClean && !pEmailClean.endsWith('@arena.com') && u.email && String(u.email).trim().toLowerCase() === pEmailClean) return true;
          return false;
        });

        // Se o usuário correspondente mudou para aluno ou admin, marcar este registro docente como histórico
        const isHistorico = canonicalUser ? (canonicalUser.tipo !== 'professor' && canonicalUser.tipo !== 'instrutor') : false;

        const hasProfPhoto = hasValidPhotoContent(r.fotoPerfil) ||
          hasValidPhotoContent((r.rawProfessor as any)?.fotoPerfil) ||
          hasValidPhotoContent((r.rawProfessor as any)?.foto) ||
          Boolean(canonicalUser?.temFoto);

        const pVersion = new Date((r as any).updatedAt || (r as any).createdAt || 0).getTime();
        const pFoto = canonicalUser?.fotoPerfil || (hasProfPhoto ? `/api/avatar/${pId}?v=${pVersion}` : null);

        const profItem = {
          ...raw,
          id: pId,
          userId: pUserId || pId,
          nome: canonicalUser?.nome || r.nome || raw.nome || 'Professor Arena',
          email: canonicalUser?.email || r.email || raw.email || null,
          telefone: canonicalUser?.whatsapp || r.telefone || raw.telefone || null,
          fotoPerfil: pFoto,
          temFoto: Boolean(hasProfPhoto),
          faixa: canonicalUser?.faixa || r.faixa || raw.faixa || 'Preta',
          grau: typeof r.grau === 'number' ? r.grau : (raw.grau || 0),
          tipo: canonicalUser?.tipo || raw.tipo || 'professor',
          isHistorico,
          ativo: !isHistorico && (canonicalUser ? (canonicalUser.aprovado === true || canonicalUser.status === 'ativo') : true),
        };

        const existingIdx = state.professores.findIndex((p: any) => String(p.id) === String(pId));
        if (existingIdx >= 0) {
          state.professores[existingIdx] = { ...state.professores[existingIdx], ...profItem };
        } else {
          state.professores.push(profItem);
        }
      }
    }

    if (turmasRows && turmasRows.length > 0) {
      // Regra anti-duplicata: Filtrar qualquer linha com ID 'sched-' (prefixo exclusivo de training_schedules)
      const validTurmasRows = turmasRows.filter((r: any) => !String(r.id).startsWith('sched-'));
      const rawMappedTurmas = validTurmasRows.map((r: any) => {
        const item = r.rawTurma || {
          id: r.id,
          nome: r.nome,
          modulo: r.modulo,
          horario: r.horario,
          dias: r.dias,
          professor: r.professor,
        };

        // Sincronização canônica e robusta dos dias e horários a partir do banco e do payload
        const canonicalHorario = item.horario || r.horario || '';
        const rawDias = item.dias || r.dias || item.diaSemana || '';
        let canonicalDiaSemana = item.diaSemana || rawDias;
        if (!canonicalDiaSemana && rawDias) {
          canonicalDiaSemana = rawDias;
        }

        item.horario = canonicalHorario;
        item.dias = rawDias;
        item.diaSemana = canonicalDiaSemana;
        if (!item.diasSemana && canonicalDiaSemana) {
          item.diasSemana = Array.isArray(canonicalDiaSemana) ? canonicalDiaSemana : canonicalDiaSemana.split(/,\s*/);
        }

        // Reconciliação legada segura: se professorId for 24 ou nome for GIOVANNA, migrar para 420
        if (String(item.professorId) === '24' || (String(item.professor || item.professorNome).toUpperCase().includes('GIOVANNA') && (!item.professorId || item.professorId === 24))) {
          item.professorId = 420;
          item.professor_id = '420';
          item.professorNome = 'GIOVANNA COUTO BARBOSA';
        }

        const matchingProfs = (turmaProfessoresRows || [])
          .filter((tp: any) => String(tp.turmaId) === String(r.id))
          .map((tp: any) => {
            const pId = String(tp.professorId || '').trim();
            const profUser = (state.usuarios || []).find((u: any) =>
              (pId && (String(u.id) === pId || String(u.uid) === pId)) ||
              (pId === '24' && (String(u.id) === '420' || String(u.uid) === 'usr-1788403013464-913565'))
            );
            const profNome = profUser?.nome || profUser?.name || (tp.isPrincipal ? (item.professorNome || item.professor || (tp.cargo === 'instrutor' ? item.instrutorNome : '')) : '');
            return {
              id: tp.id,
              turmaId: String(tp.turmaId),
              professorId: pId,
              nome: profNome || (tp.cargo === 'instrutor' ? 'Instrutor' : 'Professor'),
              cargo: tp.cargo || 'professor',
              isPrincipal: Boolean(tp.isPrincipal),
            };
          });

        // Preserva IDs como string / UID canônico para evitar corrupção por Number()
        const profIds = matchingProfs.map((tp: any) => String(tp.professorId || '').trim()).filter(Boolean);

        // Fallback: se turma_professores estiver vazia mas a turma tem professorId configurado
        if (profIds.length === 0 && item.professorId) {
          const fallbackPid = String(item.professorId).trim();
          profIds.push(fallbackPid);
          matchingProfs.push({
            id: `fallback-${r.id}-${fallbackPid}`,
            turmaId: String(r.id),
            professorId: fallbackPid,
            nome: item.professorNome || item.professor || 'Professor',
            cargo: 'professor',
            isPrincipal: true,
          });
        }

        if (matchingProfs.length > 0) {
          const principalInst = matchingProfs.find((tp: any) => tp.cargo === 'instrutor' && tp.isPrincipal) ||
                                matchingProfs.find((tp: any) => tp.cargo === 'instrutor');
          const principalProf = matchingProfs.find((tp: any) => tp.cargo === 'professor' && tp.isPrincipal) ||
                                matchingProfs.find((tp: any) => tp.cargo === 'professor') ||
                                matchingProfs[0];
          if (principalInst) {
            item.instrutorId = item.instrutorId || principalInst.professorId;
            item.instrutorNome = item.instrutorNome || principalInst.nome;
          }
          if (principalProf && principalProf.cargo !== 'instrutor') {
            item.professorId = item.professorId || principalProf.professorId;
            item.professor = item.professor || principalProf.nome;
            item.professorNome = item.professorNome || principalProf.nome;
          }
        }

        return {
          ...item,
          professores: matchingProfs,
          professoresIds: profIds,
          professorIds: profIds,
        };
      });

      // Deduplicação determinística em memória por assinatura de negócio
      const seenSigs = new Set<string>();
      const dedupedTurmas: any[] = [];
      for (const t of rawMappedTurmas) {
        const sig = getTurmaBusinessSignature({
          nome: t.nome || t.disciplina,
          dias: t.dias || t.diaSemana,
          horario: t.horario,
        });
        if (sig && seenSigs.has(sig)) {
          continue;
        }
        if (sig) seenSigs.add(sig);
        dedupedTurmas.push(t);
      }
      state.turmas = dedupedTurmas;
    }

    state.turmaProfessores = (turmaProfessoresRows || []).map((tp: any) => ({
      id: tp.id,
      turmaId: String(tp.turmaId),
      professorId: String(tp.professorId || '').trim(),
      cargo: tp.cargo || 'professor',
      isPrincipal: Boolean(tp.isPrincipal),
    }));

    // --- 4b. MULTI-TURMAS: HYDRATION & CANONICAL LINKING ---
    const allUsuarioTurmas = (usuarioTurmasRows || []).map((ut: any) => ({
      id: ut.id,
      usuarioId: String(ut.usuarioId),
      turmaId: String(ut.turmaId),
      createdAt: ut.createdAt,
    }));
    state.usuarioTurmas = allUsuarioTurmas;

    const turmaMapById = new Map<string, string>();
    const turmaMapByName = new Map<string, string>();
    if (state.turmas) {
      state.turmas.forEach((t: any) => {
        if (t.id) turmaMapById.set(String(t.id), t.nome || t.id);
        if (t.nome) turmaMapByName.set(t.nome.trim().toLowerCase(), String(t.id));
      });
    }

    // Hydrate multi-turmas for each user
    if (state.usuarios) {
      for (const u of state.usuarios) {
        const uUidStr = u.uid ? String(u.uid) : '';

        // 1. Exact canonical matches from usuario_turmas (authoritative source keyed by user.uid)
        const userLinkedTurmaIds: string[] = [];
        if (uUidStr) {
          allUsuarioTurmas.forEach((ut: any) => {
            if (ut.usuarioId === uUidStr) {
              if (!userLinkedTurmaIds.includes(ut.turmaId)) {
                userLinkedTurmaIds.push(ut.turmaId);
              }
            }
          });
        }

        // 2. Canonical resolution:
        // If usuario_turmas table has records for this user, it is the sole authority.
        // If no records in usuario_turmas, preserve explicit turmaIds array if defined.
        if (userLinkedTurmaIds.length === 0) {
          if (Array.isArray(u.turmaIds) && u.turmaIds.length > 0) {
            u.turmaIds.forEach((tid: any) => {
              if (tid && !userLinkedTurmaIds.includes(String(tid))) {
                userLinkedTurmaIds.push(String(tid));
              }
            });
          } else if (u.turmaIds === undefined || u.turmaIds === null) {
            // One-time legacy fallback ONLY if turmaIds was never initialized
            if (u.turmaId && turmaMapById.has(String(u.turmaId))) {
              userLinkedTurmaIds.push(String(u.turmaId));
            } else if (u.turma && turmaMapByName.has(String(u.turma).trim().toLowerCase())) {
              userLinkedTurmaIds.push(turmaMapByName.get(String(u.turma).trim().toLowerCase())!);
            } else if (u.turmaId) {
              userLinkedTurmaIds.push(String(u.turmaId));
            }
          }
        }

        const userTurmaNames = userLinkedTurmaIds.map((tid) => turmaMapById.get(tid) || tid);
        u.turmaIds = userLinkedTurmaIds;
        u.turmas = userTurmaNames;
        u.turma = userTurmaNames.join(', ');
        u.turmaId = userLinkedTurmaIds[0] || '';
      }
    }

    // Hydrate multi-turmas for each student
    if (state.alunos) {
      for (const a of state.alunos) {
        const aCpf = a.cpf ? String(a.cpf).replace(/\D/g, '') : '';
        const aEmail = a.email ? String(a.email).trim().toLowerCase() : '';
        const aUserIdStr = a.userId ? String(a.userId) : '';
        const aUsuarioIdNum = a.usuarioId !== null && a.usuarioId !== undefined ? Number(a.usuarioId) : null;

        // Find matching canonical user safely without cross-table ID collisions
        const matchedUser = state.usuarios?.find((u: any) => {
          if (aUserIdStr && String(u.uid) === aUserIdStr) return true;
          if (aUsuarioIdNum !== null && Number(u.id) === aUsuarioIdNum) return true;
          const uCpf = u.cpf ? String(u.cpf).replace(/\D/g, '') : '';
          if (aCpf && uCpf && aCpf.length === 11 && uCpf.length === 11 && aCpf === uCpf) return true;
          if (aEmail && !aEmail.endsWith('@arena.com') && u.email && String(u.email).trim().toLowerCase() === aEmail) return true;
          return false;
        });

        const targetUid = aUserIdStr || (matchedUser ? String(matchedUser.uid) : '');

        // 1. Exact canonical matches from usuario_turmas by canonical user UID
        const studentLinkedTurmaIds: string[] = [];
        if (targetUid) {
          allUsuarioTurmas.forEach((ut: any) => {
            if (ut.usuarioId === targetUid) {
              if (!studentLinkedTurmaIds.includes(ut.turmaId)) {
                studentLinkedTurmaIds.push(ut.turmaId);
              }
            }
          });
        }

        // If matchedUser already has resolved turmaIds, sync with student
        if (studentLinkedTurmaIds.length === 0 && matchedUser && Array.isArray(matchedUser.turmaIds) && matchedUser.turmaIds.length > 0) {
          matchedUser.turmaIds.forEach((tid: string) => {
            if (tid && !studentLinkedTurmaIds.includes(tid)) {
              studentLinkedTurmaIds.push(tid);
            }
          });
        }

        // 2. Canonical resolution:
        // If usuario_turmas table has records, it is the sole authority.
        // If not, check explicit a.turmaIds array.
        if (studentLinkedTurmaIds.length === 0) {
          if (Array.isArray(a.turmaIds) && a.turmaIds.length > 0) {
            a.turmaIds.forEach((tid: any) => {
              if (tid && !studentLinkedTurmaIds.includes(String(tid))) {
                studentLinkedTurmaIds.push(String(tid));
              }
            });
          } else if (a.turmaIds === undefined || a.turmaIds === null) {
            // One-time legacy fallback ONLY if turmaIds was never initialized
            if (a.turmaId && turmaMapById.has(String(a.turmaId))) {
              studentLinkedTurmaIds.push(String(a.turmaId));
            } else if (a.turma && turmaMapByName.has(String(a.turma).trim().toLowerCase())) {
              studentLinkedTurmaIds.push(turmaMapByName.get(String(a.turma).trim().toLowerCase())!);
            } else if (a.turmaId) {
              studentLinkedTurmaIds.push(String(a.turmaId));
            }
          }
        }

        const studentTurmaNames = studentLinkedTurmaIds.map((tid) => turmaMapById.get(tid) || tid);
        a.turmaIds = studentLinkedTurmaIds;
        a.turmas = studentTurmaNames;
        a.turma = studentTurmaNames.join(', ');
        a.turmaId = studentLinkedTurmaIds[0] || '';
      }
    }

    if (schedulesRows && schedulesRows.length > 0) {
      state.trainingSchedules = schedulesRows.map((r: any) => {
        const raw = r.rawSchedule || {};
        const schedTurmaId = String(r.turmaId || raw.turmaId || '').trim();
        const linkedTurma = (state.turmas || []).find((t: any) => String(t.id).trim() === schedTurmaId);

        // Turmas é a fonte canônica para dados de turma e seus professores
        const diaSemana = linkedTurma?.diaSemana || linkedTurma?.dias || r.diaSemana || raw.diaSemana;
        const horario = linkedTurma?.horario || r.horarioInicio || r.horario || raw.horario;
        const nomeTurma = linkedTurma?.nome || r.disciplina || raw.disciplina || raw.nomeTurma;
        const professor = linkedTurma?.professor || linkedTurma?.professorNome || r.professor || raw.professor;
        const professorId = linkedTurma?.professorId || r.professorId || raw.professorId;
        const instrutorId = linkedTurma?.instrutorId || r.instrutorId || raw.instrutorId;
        const instrutorNome = linkedTurma?.instrutorNome || r.instrutorNome || raw.instrutorNome;

        return {
          id: r.id,
          turmaId: schedTurmaId || r.turmaId || raw.turmaId,
          diaSemana,
          horario,
          horarioInicio: r.horarioInicio || raw.horarioInicio || horario,
          horarioFim: r.horarioFim || raw.horarioFim || undefined,
          disciplina: nomeTurma,
          nomeTurma,
          professor,
          professorId,
          instrutorId,
          instrutorNome,
          status: raw.status || 'confirmado',
          ...raw,
          ...(linkedTurma
            ? {
                turmaId: schedTurmaId,
                diaSemana,
                horario,
                nomeTurma,
                disciplina: nomeTurma,
                professor,
                professorId,
                instrutorId,
                instrutorNome,
              }
            : {}),
        };
      });
    } else if (state.turmas && state.turmas.length > 0) {
      state.trainingSchedules = state.turmas.map((t: any) => ({
        id: `sched-${t.id}`,
        turmaId: String(t.id),
        diaSemana: t.diaSemana || t.dias || 'Segunda a Sexta',
        horario: t.horario || '19:00',
        status: 'confirmado',
        professorId: t.professorId,
        professorNome: t.professorNome || t.professor,
        instrutorId: t.instrutorId,
        instrutorNome: t.instrutorNome,
        nomeTurma: t.nome,
      }));
    }

    if (aulasRows) {
      state.aulasExperimentais = aulasRows.map((r: any) => {
        const raw = r.rawAula || {};
        return {
          ...raw,
          id: r.id,
          cpf: r.cpf || raw.cpf || null,
          nome: r.nome,
          email: r.email,
          telefone: r.telefone,
          whatsapp: r.telefone,
          turma: r.turmaNome || r.turmaId || raw.turma,
          turmaId: r.turmaId,
          turmaNome: r.turmaNome || raw.turmaNome,
          horario: r.horario || raw.horario,
          dataAula: r.data || raw.dataAula,
          data: r.data,
          status: r.status,
          carteirinhaCoringaId: r.carteirinhaCoringaId || raw.carteirinhaCoringaId,
          carteirinhaCoringaCodigo: r.carteirinhaCoringaCodigo || raw.carteirinhaCoringaCodigo,
          isMenor: Boolean(r.isMenor ?? raw.isMenor),
          responsavelNome: r.responsavelNome || raw.responsavelNome,
          responsavelCpf: r.responsavelCpf || raw.responsavelCpf,
          responsavelTelefone: r.responsavelTelefone || raw.responsavelTelefone,
          compareceu: Boolean(r.compareceu ?? raw.compareceu),
          checkinEm: r.checkinEm || raw.checkinEm,
          checkinOrigem: r.checkinOrigem || raw.checkinOrigem,
          canceladoEm: r.canceladoEm || raw.canceladoEm,
          motivoCancelamento: r.motivoCancelamento || raw.motivoCancelamento,
          revertidoEm: r.revertidoEm || raw.revertidoEm,
          revertidoPor: r.revertidoPor || raw.revertidoPor,
          arquivadoEm: r.arquivadoEm || raw.arquivadoEm,
          observacoes: r.observacoes || raw.observacoes,
          createdAt: r.createdAt ? r.createdAt.toISOString() : raw.createdAt,
        };
      });
    } else {
      state.aulasExperimentais = [];
    }

    if (coringasRows && coringasRows.length > 0) {
      state.carteirinhasCoringa = coringasRows;
    } else {
      state.carteirinhasCoringa = [];
    }

    if (competidoresRows && competidoresRows.length > 0) {
      state.competidoresExperimentais = competidoresRows;
    } else {
      state.competidoresExperimentais = [];
    }

    if (checkinsRows && checkinsRows.length > 0) {
      const pendentes: any[] = [];
      const confirmados: any[] = [];
      const profCheckins: any[] = [];

      // Mapeamento canônico das entidades reais do banco (users e alunos)
      const userLookupMap = new Map<string, any>();
      if (state.usuarios && Array.isArray(state.usuarios)) {
        for (const u of state.usuarios) {
          if (u.id != null) userLookupMap.set(String(u.id).trim(), u);
          if (u.uid) userLookupMap.set(String(u.uid).trim(), u);
          if (u.cpf) {
            const cleanCpf = String(u.cpf).replace(/\D/g, '');
            if (cleanCpf) userLookupMap.set(`cpf:${cleanCpf}`, u);
          }
        }
      }

      const alunoLookupMap = new Map<string, any>();
      if (state.alunos && Array.isArray(state.alunos)) {
        for (const a of state.alunos) {
          if (a.id != null) alunoLookupMap.set(String(a.id).trim(), a);
          if (a.usuarioId != null) alunoLookupMap.set(`usr:${a.usuarioId}`, a);
          if (a.userId) alunoLookupMap.set(`usr:${a.userId}`, a);
          if (a.cpf) {
            const cleanCpf = String(a.cpf).replace(/\D/g, '');
            if (cleanCpf) alunoLookupMap.set(`cpf:${cleanCpf}`, a);
          }
        }
      }

      for (const r of checkinsRows) {
        const raw = (r.rawCheckin as any) || {};

        // 1. Identificar chaves de busca para Usuário e Aluno
        const candidateUserId = r.userId || raw.usuarioId || raw.userId || r.professorId || raw.professorId;
        const candidateAlunoId = r.alunoId || raw.alunoId;
        const candidateCpfClean = raw.cpf ? String(raw.cpf).replace(/\D/g, '') : '';

        let matchedUser: any = null;
        if (candidateUserId) {
          matchedUser = userLookupMap.get(String(candidateUserId).trim());
        }
        if (!matchedUser && candidateCpfClean) {
          matchedUser = userLookupMap.get(`cpf:${candidateCpfClean}`);
        }

        let matchedAluno: any = null;
        if (candidateAlunoId) {
          matchedAluno = alunoLookupMap.get(String(candidateAlunoId).trim());
        }
        if (!matchedAluno && candidateUserId) {
          matchedAluno = alunoLookupMap.get(`usr:${candidateUserId}`) || alunoLookupMap.get(String(candidateUserId).trim());
        }
        if (!matchedAluno && candidateCpfClean) {
          matchedAluno = alunoLookupMap.get(`cpf:${candidateCpfClean}`);
        }

        // 2. REGRA DE OURO DA CLASSIFICAÇÃO (FONTE DE VERDADE CANÔNICA)
        // A classificação NUNCA deve presumir que um registro é professor por r.userId ou ausência de r.alunoId.
        let isProfOrInstr = false;
        let isStudent = false;

        if (matchedUser && matchedUser.tipo === 'aluno') {
          // Se o usuário na tabela users for do tipo 'aluno', é OBRIGATORIAMENTE um check-in de aluno
          isStudent = true;
        } else if (matchedAluno || candidateAlunoId) {
          // Se houver vínculo claro com um aluno existente ou alunoId
          isStudent = true;
        } else if (matchedUser && (matchedUser.tipo === 'professor' || matchedUser.tipo === 'instrutor')) {
          // Se o usuário for comprovadamente professor/instrutor na tabela users
          isProfOrInstr = true;
        } else if (matchedUser && (matchedUser.tipo === 'admin' || matchedUser.tipo === 'organizador')) {
          // Administrador registrando presença docente
          if (r.tipoCheckin === 'professor' || r.tipoCheckin === 'instrutor' || raw.cargo === 'professor' || raw.cargo === 'instrutor') {
            isProfOrInstr = true;
          }
        } else {
          // Registro inconsistente/órfão: nem usuário nem aluno identificados.
          // NUNCA classificar como professor por presunção!
          isProfOrInstr = false;
          isStudent = false;
        }

        // Se for um registro inconsistente/órfão sem entidade válida, isolar para não poluir filas operacionais
        if (!isProfOrInstr && !isStudent) {
          continue;
        }

        const resolvedCargo = isProfOrInstr
          ? (matchedUser?.tipo === 'instrutor' ? 'instrutor' : 'professor')
          : undefined;

        const currentStatus = r.status || raw.status || (isProfOrInstr ? 'PENDENTE' : 'pendente');

        const cleanRawCheckin = cleanRawEntity(raw);
        const item = {
          ...cleanRawCheckin,
          id: r.id,
          userId: r.userId || raw.userId,
          usuarioId: r.userId || raw.usuarioId || raw.userId,
          professorId: r.professorId || raw.professorId,
          alunoId: isStudent ? (r.alunoId || matchedAluno?.id || raw.alunoId) : undefined,
          alunoNome: isStudent ? (raw.alunoNome || matchedAluno?.nome || raw.nome) : undefined,
          turmaId: r.turmaId || raw.turmaId,
          dataHora: r.dataHora || raw.dataHora,
          status: currentStatus,
          tipoCheckin: isProfOrInstr ? resolvedCargo : 'aluno',
          cargo: resolvedCargo,
          nome: raw.nome || (isProfOrInstr ? matchedUser?.name : (matchedAluno?.nome || raw.alunoNome || 'Usuário Arena')),
          data: raw.data || (r.dataHora ? (r.dataHora.includes('T') ? r.dataHora.split('T')[0] : r.dataHora.split(' ')[0]) : ''),
          hora: raw.hora || (r.dataHora ? (r.dataHora.includes('T') ? r.dataHora.split('T')[1]?.substring(0, 8) : r.dataHora.split(' ')[1]?.substring(0, 8)) : ''),
          timestamp: raw.timestamp || ((r as any).updatedAt ? new Date((r as any).updatedAt).getTime() : (r.createdAt ? new Date(r.createdAt).getTime() : (r.dataHora ? new Date(r.dataHora).getTime() : 0))),
        };

        if (isProfOrInstr) {
          const upperStatus = String(item.status).toUpperCase();
          item.status = (upperStatus === 'CONFIRMADO' || upperStatus === 'CONFIRMADA')
            ? 'CONFIRMADO'
            : ((upperStatus === 'REJEITADO' || upperStatus === 'REJEITADA' || upperStatus === 'FALTA') ? 'REJEITADO' : 'PENDENTE');
          profCheckins.push(item);
        } else {
          const lowerStatus = String(item.status).toLowerCase();
          item.status = (lowerStatus === 'confirmado' || lowerStatus === 'confirmada')
            ? 'confirmado'
            : ((lowerStatus === 'rejeitado' || lowerStatus === 'falta') ? 'falta' : 'pendente');
          if (item.status === 'pendente') {
            pendentes.push(item);
          } else {
            confirmados.push(item);
          }
        }
      }
      state.checkinsPendentes = pendentes;
      state.checkinsConfirmados = confirmados;
      state.professorCheckins = profCheckins;
    }

    if (justificativasRows && justificativasRows.length > 0) {
      const fromTable = justificativasRows.map((r: any) => {
        const raw = r.rawJustificativa || {
          id: r.id,
          alunoId: r.alunoId,
          dataFalta: r.dataFalta,
          motivo: r.motivo,
          status: r.status,
        };

        // REGRA 11: Se alunoId estiver nulo/vazio, resolver pelo nome do aluno e curar no banco
        let effectiveAlunoId = r.alunoId || raw.alunoId;
        if ((!effectiveAlunoId || String(effectiveAlunoId).trim() === '' || String(effectiveAlunoId).trim() === '0') && (raw.alunoNome || r.alunoNome)) {
          const jName = String(raw.alunoNome || r.alunoNome).trim().toLowerCase();
          const matched = (state.alunos || []).find((a: any) => a.nome && a.nome.trim().toLowerCase() === jName);
          if (matched && matched.id) {
            effectiveAlunoId = String(matched.id);
            raw.alunoId = effectiveAlunoId;
            if (isDatabaseUrlConfigured) {
              db.update(schema.justificativasFaltas)
                .set({ alunoId: effectiveAlunoId, rawJustificativa: raw })
                .where(eq(schema.justificativasFaltas.id, r.id))
                .catch(() => {});
            }
          }
        }

        return {
          ...raw,
          alunoId: effectiveAlunoId || raw.alunoId,
        };
      });

      const tableIds = new Set(fromTable.map((j: any) => String(j.id)));
      const fromBlob = (Array.isArray(state.justificativasFaltas) ? state.justificativasFaltas : [])
        .filter((j: any) => j && j.id && !tableIds.has(String(j.id)));

      if (fromBlob.length > 0 && isDatabaseUrlConfigured) {
        for (const j of fromBlob) {
          let resolvedAlunoId = j.alunoId ? String(j.alunoId) : null;
          if (!resolvedAlunoId && j.alunoNome) {
            const jName = String(j.alunoNome).trim().toLowerCase();
            const matched = (state.alunos || []).find((a: any) => a.nome && a.nome.trim().toLowerCase() === jName);
            if (matched && matched.id) {
              resolvedAlunoId = String(matched.id);
              j.alunoId = resolvedAlunoId;
            }
          }
          db.insert(schema.justificativasFaltas).values({
            id: String(j.id),
            alunoId: resolvedAlunoId,
            dataFalta: j.dataFalta || j.data || null,
            motivo: j.motivo || null,
            status: j.status || 'pendente',
            fotoComprovante: j.fotoComprovante || null,
            rawJustificativa: j,
          }).onConflictDoNothing().catch(() => {});
        }
      }

      state.justificativasFaltas = [...fromTable, ...fromBlob];
    }

    if (carteirinhasRows && carteirinhasRows.length > 0) {
      const carteirinhasMap: Record<string, any> = {};
      const sortedRows = [...carteirinhasRows].sort((a: any, b: any) => {
        const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return timeB - timeA;
      });
      for (const r of sortedRows) {
        const key = r.userId || r.id;
        if (!carteirinhasMap[key]) {
          const rawC = cleanRawEntity(r.rawCarteirinha);
          const cVersion = new Date((r as any).updatedAt || (r as any).createdAt || 0).getTime();
          const hasPhoto = hasValidPhotoContent(r.fotoPerfil) ||
            hasValidPhotoContent((r.rawCarteirinha as any)?.fotoPerfil) ||
            hasValidPhotoContent((r.rawCarteirinha as any)?.foto);
          const cFoto = hasPhoto ? `/api/avatar/${r.entityId || r.userId || r.id}?v=${cVersion}` : null;

          const cleanEntityId = String(r.entityId || r.userId || r.id).replace(/\D/g, '');
          const item = {
            ...rawC,
            id: r.id,
            credentialId: r.credentialId,
            authCode: r.authCode,
            registro: r.registro || (rawC as any)?.registro || (cleanEntityId ? `ACBJJ2026${cleanEntityId.padStart(3, '0')}` : null),
            qrToken: r.qrToken || (rawC as any)?.qrToken || (r.credentialId ? `/verify/card/${r.credentialId}` : null),
            userId: r.userId,
            userNome: r.userNome,
            status: r.status,
            validade: r.validade,
            fotoPerfil: cFoto,
            temFoto: hasPhoto,
          };
          carteirinhasMap[key] = item;
          if (r.entityId) carteirinhasMap[`${r.entityType || 'user'}-${r.entityId}`] = item;
          if (r.id) carteirinhasMap[r.id] = item;
        }
      }
      state.carteirinhasMap = carteirinhasMap;
    }

    if (notificacoesRows && notificacoesRows.length > 0) {
      state.notificacoes = notificacoesRows.map((r: any) => r.rawNotificacao || {
        id: r.id,
        texto: r.texto,
        data: r.data,
        para: r.para,
        de: r.de,
        lida: r.lida,
        arquivada: r.arquivada,
      });
    }

    if (publicidadesRows && publicidadesRows.length > 0) {
      state.publicidades = publicidadesRows.map((r: any) => r.rawPublicidade || {
        id: r.id,
        titulo: r.titulo,
        imagemUrl: r.imagemUrl,
        linkUrl: r.linkUrl,
        posicao: r.posicao,
        ordem: r.ordem,
        ativo: r.ativo,
      });
    }

    if (noticiasRows && noticiasRows.length > 0) {
      state.noticias = noticiasRows.map((r: any) => r.rawNoticia || {
        id: r.id,
        titulo: r.titulo,
        resumo: r.resumo,
        conteudo: r.conteudo,
        imagemUrl: r.imagemUrl,
        data: r.data,
      });
    }

    if (videosRows && videosRows.length > 0) {
      state.videos = videosRows.map((r: any) => r.rawVideo || {
        id: r.id,
        titulo: r.titulo,
        descricao: r.descricao,
        videoUrl: r.videoUrl,
        thumbUrl: r.thumbUrl,
        categoria: r.categoria,
      });
    }

    if (liveStreamsRows) {
      state.liveStreams = liveStreamsRows.map((r: any) => r.rawLive || {
        id: r.id,
        titulo: r.titulo,
        descricao: r.descricao,
        streamUrl: r.streamUrl,
        status: r.status,
      });
    } else {
      state.liveStreams = [];
    }

    if (campeonatosRows && campeonatosRows.length > 0) {
      const adminPixMap = new Map<string, string>();
      if (campeonatoAdminsRows && campeonatoAdminsRows.length > 0) {
        for (const adm of campeonatoAdminsRows) {
          const pKey = adm.pixKey || (adm.rawAdmin as any)?.pixKey;
          if (pKey && adm.id) {
            adminPixMap.set(String(adm.id), String(pKey).trim());
          }
        }
      }

      state.confrontoCampeonatos = campeonatosRows.map((r: any) => {
        const raw = r.rawCampeonato || {
          id: r.id,
          nome: r.nome,
          data: r.data,
          local: r.local,
          status: r.status,
        };
        const adminId = r.campeonatoAdminId || raw.campeonatoAdminId;
        const orgPixKey = adminId ? adminPixMap.get(String(adminId)) : null;
        const isGeral = r.criadoPorAdminGeral ?? raw.criadoPorAdminGeral ?? false;
        return {
          ...raw,
          campeonatoAdminId: adminId || null,
          criadoPorAdminGeral: isGeral,
          pixKey: orgPixKey || raw.pixKey || null,
        };
      });
    }

    if (inscricoesRows && inscricoesRows.length > 0) {
      state.confrontoInscricoes = inscricoesRows.map((r: any) => r.rawInscricao || {
        id: r.id,
        campeonatoId: r.campeonatoId,
        atletaId: r.atletaId,
        atletaNome: r.atletaNome,
        statusPagamento: r.statusPagamento,
      });
    }

    if (certificadosRows && certificadosRows.length > 0) {
      state.certificados = certificadosRows.map((r: any) => {
        const raw = r.rawCertificado || {
          id: r.id,
          alunoId: r.alunoId,
          userNome: r.userNome,
          curso: r.curso,
          dataEmissao: r.dataEmissao,
          codigoValidacao: r.codigoValidacao,
          status: r.status,
        };

        // REGRA 11: Se alunoId estiver nulo/vazio, tentar resolver por nome nos alunos e salvar no banco
        let effectiveAlunoId = r.alunoId || raw.alunoId;
        if ((!effectiveAlunoId || String(effectiveAlunoId).trim() === '' || String(effectiveAlunoId).trim() === '0') && (r.userNome || raw.userNome || raw.alunoNome)) {
          const searchName = String(r.userNome || raw.userNome || raw.alunoNome).trim().toLowerCase();
          const matched = (state.alunos || []).find((a: any) => a.nome && a.nome.trim().toLowerCase() === searchName);
          if (matched && matched.id) {
            effectiveAlunoId = String(matched.id);
            raw.alunoId = effectiveAlunoId;
            if (isDatabaseUrlConfigured) {
              db.update(schema.certificados)
                .set({ alunoId: effectiveAlunoId, rawCertificado: raw })
                .where(eq(schema.certificados.id, r.id))
                .catch(() => {});
            }
          }
        }

        const finalUrl = (typeof raw.storageUrl === 'string' && raw.storageUrl.startsWith('/'))
          ? raw.storageUrl
          : (typeof raw.arquivoPDF === 'string' && raw.arquivoPDF.startsWith('/') ? raw.arquivoPDF : (raw.arquivoUrl || ''));

        return {
          ...raw,
          id: isNaN(Number(r.id)) ? r.id : Number(r.id),
          alunoId: effectiveAlunoId ? (isNaN(Number(effectiveAlunoId)) ? effectiveAlunoId : Number(effectiveAlunoId)) : raw.alunoId,
          alunoNome: raw.alunoNome || r.userNome || 'Aluno',
          nomeArquivo: raw.nomeArquivo || `${raw.curso || 'certificado'}.pdf`,
          arquivoPDF: finalUrl,
          storageUrl: finalUrl,
          data: raw.data || r.dataEmissao || '',
          enviadoPor: raw.enviadoPor || 'Mestre Carlos Silva',
        };
      });
    }

    if (provasRows && provasRows.length > 0) {
      state.provasEnviadas = await syncAndNormalizeExamRows(provasRows, Date.now(), true);
    }

    if (cyclesRows && cyclesRows.length > 0) {
      state.evaluationCycles = cyclesRows.map((r: any) => r.rawCycle || {
        id: r.id,
        nome: r.nome,
        semestre: r.semestre,
        status: r.status,
      });
    }

    if (evalsRows && evalsRows.length > 0) {
      state.studentEvaluations = evalsRows.map((r: any) => r.rawEvaluation || {
        id: r.id,
        alunoId: r.alunoId,
        cicloId: r.cicloId,
        mediaFinal: r.mediaFinal,
        aprovado: r.aprovado,
      });
    }

    if (settingsRows && settingsRows.length > 0 && settingsRows[0]) {
      const rec = settingsRows[0];
      const raw: any = rec.rawSettings || {};
      state.evaluationSettings = {
        ...raw,
        notaMinima: Number(raw.notaMinima ?? rec.notaMinima ?? 7.0),
        frequenciaMinima: Number(raw.frequenciaMinima ?? rec.frequenciaMinima ?? 75),
        criterios: raw.criterios || rec.criterios || [],
      };
    }

    if (mensalidadesRows && mensalidadesRows.length > 0) {
      state.mensalidades = mensalidadesRows.map((r: any) => r.rawMensalidade || {
        id: r.id,
        alunoId: r.alunoId,
        alunoNome: r.alunoNome,
        valor: r.valor,
        competencia: r.competencia,
        dataVencimento: r.dataVencimento,
        status: r.status,
      });
    }

    if (contratosRows && contratosRows.length > 0) {
      state.contratosOficiais = contratosRows.map((r: any) => r.rawContrato || {
        id: r.id,
        titulo: r.titulo,
        versao: r.versao,
        ativo: r.ativo,
      });
    }

    if (aceitesRows && aceitesRows.length > 0) {
      state.contratoAceites = aceitesRows.map((r: any) => {
        const raw = (r.rawAceite as any) || {};
        return {
          ...raw,
          id: r.id,
          contratoId: r.contratoId || raw.documentoId,
          documentoId: r.contratoId || raw.documentoId,
          userId: r.userId || raw.userId || raw.usuarioId,
          usuarioId: r.userId || raw.usuarioId || raw.userId,
          subjectUserId: r.subjectUserId || raw.subjectUserId || r.userId,
          actorUserId: r.actorUserId || raw.actorUserId || r.userId,
          legalRepresentativeUserId: r.legalRepresentativeUserId ?? raw.legalRepresentativeUserId ?? null,
          legalRepresentativeNome: raw.legalRepresentativeNome ?? null,
          representanteRelacao: r.representanteRelacao || raw.representanteRelacao || 'proprio_titular',
          versao: r.versao || raw.versao || '1.0',
          hashDocumento: r.hashDocumento || raw.hashDocumento || raw.hashAssinatura || '',
          hashAssinatura: r.hashDocumento || raw.hashAssinatura || '',
          ipAddress: r.ipAddress || raw.ip || 'indisponivel',
          ip: r.ipAddress || raw.ip || 'indisponivel',
          userAgent: r.userAgent || raw.userAgent || 'indisponivel',
          origem: r.origem || raw.origem || 'plataforma',
          status: r.status || raw.status || 'valido',
          dataAceite: r.dataAceite || raw.dataHora || raw.dataAceite,
          dataHora: r.dataAceite || raw.dataHora || raw.dataAceite,
        };
      });
    }

    if (studentDocsRows && studentDocsRows.length > 0) {
      state.studentDocuments = studentDocsRows.map((r: any) => {
        const raw = r.rawDocument || {
          id: r.id,
          alunoId: r.alunoId,
          alunoNome: r.alunoNome,
          titulo: r.titulo,
          tipoDocumento: r.tipoDocumento,
          status: r.status,
        };

        // REGRA 11: Se alunoId estiver nulo/vazio/'0', tentar resolver por CPF ou nome nos alunos e atualizar no banco
        let effectiveAlunoId = r.alunoId || raw.alunoId;
        if (!effectiveAlunoId || String(effectiveAlunoId).trim() === '' || String(effectiveAlunoId).trim() === '0') {
          const docCpfClean = (r.alunoCpf || raw.alunoCpf || '').replace(/\D/g, '');
          const docNameClean = String(r.alunoNome || raw.alunoNome || '').trim().toLowerCase();
          const matched = (state.alunos || []).find((a: any) => {
            if (docCpfClean && docCpfClean.length >= 6 && a.cpf) {
              const aCpfClean = a.cpf.replace(/\D/g, '');
              if (aCpfClean === docCpfClean) return true;
            }
            if (docNameClean && a.nome && a.nome.trim().toLowerCase() === docNameClean) return true;
            return false;
          });
          if (matched && matched.id) {
            effectiveAlunoId = String(matched.id);
            raw.alunoId = effectiveAlunoId;
            if (isDatabaseUrlConfigured) {
              db.update(schema.studentDocuments)
                .set({ alunoId: effectiveAlunoId, rawDocument: raw })
                .where(eq(schema.studentDocuments.id, r.id))
                .catch(() => {});
            }
          }
        }

        return {
          ...raw,
          id: r.id,
          alunoId: effectiveAlunoId !== null && effectiveAlunoId !== undefined ? (isNaN(Number(effectiveAlunoId)) ? effectiveAlunoId : Number(effectiveAlunoId)) : raw.alunoId,
          alunoNome: r.alunoNome || raw.alunoNome,
          titulo: r.titulo || raw.titulo,
          tipoDocumento: r.tipoDocumento || raw.tipoDocumento,
          status: r.status || raw.status,
        };
      });
    }

    if (presencasRows && presencasRows.length > 0) {
      const presList = presencasRows.map((r: any) => {
        const raw = (r.rawPresenca as any) || {};
        const colStatus = r.status ? String(r.status).trim().toLowerCase() : '';
        const rawStatus = raw.status ? String(raw.status).trim().toLowerCase() : '';
        // Relational status column in Cloud SQL is the authoritative source of truth
        const effectiveStatus = colStatus || rawStatus || 'confirmada';

        return {
          ...raw,
          id: r.id || raw.id,
          userId: r.userId !== null && r.userId !== undefined ? String(r.userId) : (raw.userId ? String(raw.userId) : undefined),
          uid: r.uid !== null && r.uid !== undefined ? String(r.uid) : raw.uid,
          alunoId: r.alunoId !== null && r.alunoId !== undefined ? String(r.alunoId) : (raw.alunoId ? String(raw.alunoId) : undefined),
          nome: r.nome || raw.nome || '',
          tipo: r.tipo || raw.tipo || 'aluno',
          cpf: r.cpf || raw.cpf || '',
          carteirinhaCode: r.carteirinhaCode || raw.carteirinhaCode || '',
          data: r.data || raw.data || '',
          horario: r.horario || raw.horario || '',
          timestamp: r.timestamp ? Number(r.timestamp) : (raw.timestamp || 0),
          origem: r.origem || raw.origem || 'leitor',
          status: effectiveStatus,
          faixaCargo: r.faixaCargo || raw.faixaCargo || '',
          turma: r.turma || raw.turma || '',
        };
      });
      state.registroPresencas = presList;
      state.presencas = presList;
    }

    if (recompensasRows && recompensasRows.length > 0) {
      const rewList = recompensasRows.map((r: any) => {
        const raw = (r.rawReward as any) || {};
        return {
          ...raw,
          id: r.id,
          titulo: r.titulo || raw.titulo,
          descricao: r.descricao || raw.descricao,
          nivelRequerido: r.nivelRequerido !== null && r.nivelRequerido !== undefined ? r.nivelRequerido : (raw.nivelRequerido || 1),
          xpRequerido: r.xpRequerido !== null && r.xpRequerido !== undefined ? r.xpRequerido : (raw.xpRequerido || 0),
          categoria: r.categoria || raw.categoria || 'reconhecimento',
          icone: r.icone || raw.icone || '🎁',
          badge: r.badge || raw.badge || '',
          valorEstimado: r.valorEstimado || raw.valorEstimado,
          regrasResgate: r.regrasResgate || raw.regrasResgate,
          limiteEstoque: r.limiteEstoque !== null && r.limiteEstoque !== undefined ? r.limiteEstoque : raw.limiteEstoque,
          ativo: r.ativo !== null && r.ativo !== undefined ? r.ativo : (raw.ativo !== undefined ? raw.ativo : true),
          ordem: r.ordem !== null && r.ordem !== undefined ? r.ordem : (raw.ordem || 0),
          criadoEm: r.createdAt ? new Date(r.createdAt).toISOString() : raw.criadoEm,
          atualizadoEm: r.updatedAt ? new Date(r.updatedAt).toISOString() : raw.atualizadoEm,
        };
      }).sort((a: any, b: any) => (a.ordem || 0) - (b.ordem || 0));

      state.recompensas = rewList;
      state.gratificacoesRecompensas = rewList;
    }

    if (resgatesRows && resgatesRows.length > 0) {
      state.resgatesRecompensas = resgatesRows.map((r: any) => {
        const raw = (r.rawResgate as any) || {};
        return {
          ...raw,
          id: r.id,
          recompensaId: r.recompensaId || raw.recompensaId,
          recompensaTitulo: r.recompensaTitulo || raw.recompensaTitulo,
          alunoId: r.alunoId !== null && r.alunoId !== undefined ? (isNaN(Number(r.alunoId)) ? r.alunoId : Number(r.alunoId)) : raw.alunoId,
          alunoNome: r.alunoNome || raw.alunoNome,
          alunoCpf: r.alunoCpf || raw.alunoCpf,
          dataSolicitacao: r.dataSolicitacao || raw.dataSolicitacao,
          dataAtendimento: r.dataAtendimento || raw.dataAtendimento,
          status: r.status || raw.status || 'solicitado',
          observacoes: r.observacoes || raw.observacoes,
          atendidoPor: r.atendidoPor || raw.atendidoPor,
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : raw.createdAt,
          updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : raw.updatedAt,
        };
      });
    }

    if (metasRows && metasRows.length > 0) {
      state.metasAlunos = metasRows.map((r: any) => {
        const raw = (r.rawGoal as any) || {};
        return {
          ...raw,
          id: r.id,
          alunoId: r.alunoId !== null && r.alunoId !== undefined ? (isNaN(Number(r.alunoId)) ? r.alunoId : Number(r.alunoId)) : raw.alunoId,
          alunoNome: r.alunoNome || raw.alunoNome,
          titulo: r.titulo || raw.titulo,
          descricao: r.descricao || raw.descricao,
          tipo: r.tipo || raw.tipo || 'semanal',
          metaAlvo: r.metaAlvo !== null && r.metaAlvo !== undefined ? r.metaAlvo : (raw.metaAlvo || 1),
          progressoAtual: r.progressoAtual !== null && r.progressoAtual !== undefined ? r.progressoAtual : (raw.progressoAtual || 0),
          unidade: r.unidade || raw.unidade || 'treinos',
          dataInicio: r.dataInicio || raw.dataInicio,
          dataLimite: r.dataLimite || raw.dataLimite,
          dataConclusao: r.dataConclusao || raw.dataConclusao,
          status: r.status || raw.status || 'em_andamento',
          recompensaXP: r.recompensaXp !== null && r.recompensaXp !== undefined ? r.recompensaXp : (raw.recompensaXP || 100),
          automatica: r.automatica !== null && r.automatica !== undefined ? r.automatica : Boolean(raw.automatica),
          criadoPor: r.criadoPor || raw.criadoPor || 'sistema',
        };
      });
    }

    if (aulasCanceladasRows && aulasCanceladasRows.length > 0) {
      const configuredAulasCanceladas = Array.isArray(state.aulasCanceladas) ? state.aulasCanceladas : [];
      const tableAulasCanceladas = aulasCanceladasRows.map((r: any) => {
        const raw = (r.rawAulaCancelada as any) || {};
        return {
          ...raw,
          id: String(r.id),
          turmaId: r.turmaId || raw.turmaId,
          turmaNome: r.turmaNome || raw.turmaNome || '',
          data: r.data || raw.data,
          dataFim: raw.dataFim || raw.data_fim || undefined,
          horario: r.horario || raw.horario || '',
          motivo: r.motivo || raw.motivo || '',
          canceladoPorId: r.canceladoPorId || raw.canceladoPorId || '',
          canceladoPorNome: r.canceladoPorNome || raw.canceladoPorNome || '',
          canceladoPorTipo: r.canceladoPorTipo || raw.canceladoPorTipo || 'professor',
          status: r.status || raw.status || 'cancelada',
          revertidoEm: r.revertidoEm || raw.revertidoEm || null,
          revertidoPorId: r.revertidoPorId || raw.revertidoPorId || null,
          revertidoPorNome: r.revertidoPorNome || raw.revertidoPorNome || null,
          criadoEm: r.createdAt ? new Date(r.createdAt).toISOString() : raw.criadoEm || new Date().toISOString(),
        };
      });

      // system_configs is the canonical bulk calendar; merge table-backed legacy
      // cancellations by ID instead of replacing the complete calendar.
      const mergedById = new Map<string, any>();
      for (const item of configuredAulasCanceladas) {
        if (item?.id) mergedById.set(String(item.id), item);
      }
      for (const item of tableAulasCanceladas) {
        if (item?.id) mergedById.set(String(item.id), item);
      }
      state.aulasCanceladas = Array.from(mergedById.values());
    }

    // 7. Reconciliação server-side de faltas expiradas (prazo de 24h sem justificativa) para todos os alunos
    try {
      await runServerAbsenceReconciliation(state);
    } catch (absErr) {
      console.warn('[CloudSQL State] Aviso na reconciliação server-side de faltas expiradas:', absErr);
    }

    return sanitizeStateForFastOriginTransfer(state);

  } catch (err) {
    console.error('Error in fetchStateFromCloudSQL:', err);
    return { ...defaultState };
  }
}

/**
 * Sanitiza rigorosamente o payload de estado antes do envio ao cliente.
 * Remove quaisquer buffers/strings Base64 de imagens e substitui por URLs de avatar dedicadas,
 * eliminando desperdício massivo de "Fast Origin Transfer" na Vercel.
 */
function sanitizeStateForFastOriginTransfer(state: Record<string, any>): Record<string, any> {
  const isBase64OrHuge = (val: any): boolean => {
    if (typeof val !== 'string') return false;
    return val.startsWith('data:image') || val.length > 512;
  };

  // 1. Sanitizar usuários
  if (Array.isArray(state.usuarios)) {
    for (const u of state.usuarios) {
      if (u && typeof u === 'object') {
        delete u.foto;
        delete u.photo;
        delete u.avatar;
        delete u.base64;
        if (isBase64OrHuge(u.fotoPerfil)) {
          const v = u.updatedAt ? new Date(u.updatedAt).getTime() : (u.createdAt ? new Date(u.createdAt).getTime() : 0);
          u.fotoPerfil = `/api/avatar/user/${u.uid || u.id}?v=${v}`;
          u.temFoto = true;
        }
      }
    }
  }

  // 2. Sanitizar alunos
  if (Array.isArray(state.alunos)) {
    for (const a of state.alunos) {
      if (a && typeof a === 'object') {
        delete a.foto;
        delete a.photo;
        delete a.avatar;
        delete a.base64;
        if (isBase64OrHuge(a.fotoPerfil)) {
          const v = a.updatedAt ? new Date(a.updatedAt).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
          a.fotoPerfil = `/api/avatar/student/${a.id || a.userId}?v=${v}`;
          a.temFoto = true;
        }
      }
    }
  }

  // 3. Sanitizar professores
  if (Array.isArray(state.professores)) {
    for (const p of state.professores) {
      if (p && typeof p === 'object') {
        delete p.foto;
        delete p.photo;
        delete p.avatar;
        delete p.base64;
        if (isBase64OrHuge(p.fotoPerfil)) {
          const v = p.updatedAt ? new Date(p.updatedAt).getTime() : (p.createdAt ? new Date(p.createdAt).getTime() : 0);
          p.fotoPerfil = `/api/avatar/${p.userId || p.id}?v=${v}`;
          p.temFoto = true;
        }
      }
    }
  }

  // 4. Sanitizar carteirinhasMap
  if (state.carteirinhasMap && typeof state.carteirinhasMap === 'object') {
    for (const key of Object.keys(state.carteirinhasMap)) {
      const item = state.carteirinhasMap[key];
      if (item && typeof item === 'object') {
        delete item.foto;
        delete item.photo;
        delete item.avatar;
        delete item.base64;
        if (isBase64OrHuge(item.fotoPerfil)) {
          const v = item.updatedAt ? new Date(item.updatedAt).getTime() : (item.createdAt ? new Date(item.createdAt).getTime() : 0);
          item.fotoPerfil = `/api/avatar/${item.entityId || item.userId || item.id}?v=${v}`;
          item.temFoto = true;
        }
      }
    }
  }

  // 5. Sanitizar checkins
  const checkinArrays = [state.checkinsPendentes, state.checkinsConfirmados, state.professorCheckins];
  for (const arr of checkinArrays) {
    if (Array.isArray(arr)) {
      for (const chk of arr) {
        if (chk && typeof chk === 'object') {
          delete chk.foto;
          delete chk.photo;
          delete chk.avatar;
          delete chk.base64;
          if (isBase64OrHuge(chk.fotoPerfil)) {
            delete chk.fotoPerfil;
          }
        }
      }
    }
  }

  // 6. Sanitizar arena_contract_logo_config (remover imagem Base64 do payload global)
  if (state.arena_contract_logo_config && typeof state.arena_contract_logo_config === 'object') {
    const logo = { ...state.arena_contract_logo_config };
    if (isBase64OrHuge(logo.imageUrl)) {
      const logoVersion = logo.updatedAt
        ? new Date(logo.updatedAt).getTime()
        : (state._metaLogoUpdatedAt ? new Date(state._metaLogoUpdatedAt).getTime() : 0);
      logo.imageUrl = `/api/contract-logo/image?v=${logoVersion}`;
    }
    state.arena_contract_logo_config = logo;
  }
  delete state._metaLogoUpdatedAt;

  return state;
}
