// [ACBJJ Oficial] App Principal: Eliminação de Fallback Otimista de Aceites e Estado Server-Owned
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Zap, MapPin, CalendarDays } from 'lucide-react';
import {
  User,
  Student,
  Professor,
  ClassUnit,
  NewsItem,
  VideoItem,
  CertificateItem,
  Notification,
  CheckinRequest,
  SentExam,
  TrainingSchedule,
  PublicidadeItem,
  JustificativaFalta,
  RecuperacaoSenha,
  AulaExperimental,
  LiveStreamItem,
  AuditLog,
  HealthRecord,
  AntiEvasionAlert,
  TimelineEvent,
  TeacherAiAnalysis,
  StudentGoal,
  StudentAchievement,
  CrmInteraction,
  DigitalContract,
  UserDigitalDocument,
  BackupRecord,
  OfficialContract,
  ContractAcceptanceRecord,
  ProfessorCheckinRecord,
  MensalidadeAluno,
  isAdultPerson,
  calculatePersonAge,
  UserRole,
  Campaign,
  MessageTemplate,
  RenewalRecord,
  RetentionRecord,
  StudentDocumentItem,
  OperationalTask,
  CalendarEventItem,
  getRandomHonorQuote,
  HistoricoMedalha,
  stripTurmaFields,
} from './types';
import { sanitizeDocumentsForStorage, migrateLegacyDocuments, deleteDocumentFromServer, saveDocumentToServer } from './services/documentService';
import { CONTRATOS_INICIAIS } from './data/contratosOficiais';
import { mergeOfficialContracts } from './utils/officialDocumentRequirements';
import { hasPublicChampionshipLive } from './utils/liveStreamProviderUtils';
import { stableStringify, getStableNumericId } from './utils/stableStringify';
import { mergeCanonicalSessionUser } from './utils/sessionProfile';
import { hasGeneralAdminHydrationScope, preferNewestArenaSessionToken } from './utils/sessionHydration';
import { getAuthHeaders, getFreshAuthHeaders } from './utils/authHeaders';
import { formatOfficialDateTime, getExamReleaseStatus, getExamTargetAudienceLabel, isStaffOnlyExam } from './utils/examUtils';
import { syncServerClock } from './hooks/useServerClock';
import { canDeleteJustification } from './utils/justificativasPermissions';
import { resolveThemeLogoSrc, resolveThemeColors, isColorVeryLight } from './utils/themeColorUtils';
import {
  INITIAL_USERS,
  INITIAL_STUDENTS,
  INITIAL_PROFESSORS,
  INITIAL_TURMAS,
  INITIAL_NEWS,
  INITIAL_VIDEOS,
  INITIAL_CAROUSEL_FOTOS,
  INITIAL_GRADE,
} from './data';
import LoginScreen from './components/LoginScreen';
import DashboardPane from './components/DashboardPane';
import AlunosPane from './components/AlunosPane';
import AvaliacoesPane from './components/AvaliacoesPane';
import ProvasPane from './components/ProvasPane';
import ProvasEAvaliacoesModule from './components/avaliacoes/ProvasEAvaliacoesModule';
import TurmasPane from './components/TurmasPane';
import NoticiasPane from './components/NoticiasPane';
import VideosPane from './components/VideosPane';
import ArenaPublicLivePage from './components/ArenaPublicLivePage';
import CertificadosPane from './components/CertificadosPane';
import ChatPane from './components/ChatPane';
import NotificacoesCentralPane from './components/NotificacoesCentralPane';
import AlunoArea from './components/AlunoArea';
import ProfessoresPane from './components/ProfessoresPane';
import SolicitacoesPendentesPane from './components/SolicitacoesPendentesPane';
import ProfessoresCheckinPane from './components/ProfessoresCheckinPane';
import CompetitoresCheckinDashboard from './components/CompetitoresCheckinDashboard';
import ResetRequestsPane from './components/ResetRequestsPane';
import OConfrontoModule from './components/OConfrontoModule';
import AiCentralModal from './components/AiCentralModal';
import AdminSupportPane from './components/AdminSupportPane';
import BirthdayConfetti from './components/BirthdayConfetti';
import CarteirinhaAdminPane from './components/CarteirinhaAdminPane';
import CarteirinhaCard from './components/CarteirinhaCard';
import AgendaAulasExperimentaisPane from './components/AgendaAulasExperimentaisPane';
import EvolucaoEmpresarialPane from './components/EvolucaoEmpresarialPane';
import PlacarModuleGuard from './components/PlacarModuleGuard';
import ProfessorUriCruzPane from './components/ProfessorUriCruzPane';
import CentralPublicidadePane from './components/CentralPublicidadePane';
import PublicCardVerificationModal from './components/PublicCardVerificationModal';
import RegistroPresencaPane from './components/RegistroPresencaPane';
import TerminalPresencaStandalone from './components/TerminalPresencaStandalone';
import GlobalSearchModal from './components/GlobalSearchModal';
import CentralDocumentosPane from './components/CentralDocumentosPane';
import FilaTarefasPane from './components/FilaTarefasPane';
import CalendarioCompletoPane from './components/CalendarioCompletoPane';
import GamificacaoPane from './components/GamificacaoPane';
import CheckinLocationsPane from './components/CheckinLocationsPane';
import PasswordStrengthMeter from './components/PasswordStrengthMeter';
import ArenaFeedbackModal from './components/ArenaFeedbackModal';
import ModalEditarFotoPerfil from './components/ModalEditarFotoPerfil';
import { FeedbackItem } from './types/feedback';
import { classifyAlertMessage } from './utils/feedbackClassifier';
import { feedbackManager } from './utils/feedbackManager';
import { getCarteirinhaConfig, getUserCarteirinhaData, removeCarteirinhaFromLocalCache, updateUserCarteirinhaStatus, getOrCreateUserCredential, saveSingleCredentialCloudSQL, updateInMemoryCarteirinhaPhoto } from './utils/carteirinhaUtils';
import {
  persistLightweightUsersCache,
  persistLightweightAlunosCache,
  persistLightweightProfessoresCache,
  getLightweightUsersCache,
  getLightweightAlunosCache,
  getLightweightProfessoresCache,
  purgeAllBloatedStorageKeys,
} from './utils/storageCache';
import {
  isAlunoOperacional,
  findCanonicalUser,
  findCanonicalStudentForUser,
  resolveCurrentUserRole,
  isProfessorOperacional,
  isInstrutorOperacional,
  isDocenteOperacional,
} from './utils/operationalEligibility';
import { getSaoPauloDateInfo, DATA_CORTE_DADOS_REAIS, getTurmaBusinessSignature, isDayMatching } from './utils/scheduleUtils';
import { getTurmaOperationalResponsible } from './utils/professorUtils';
import { isStrictAdmin, isPendingRequestAssignedToProfessor, isStudentAssignedToProfessor, canAccessModule } from './utils/authorizationUtils';
import {
  AulaCancelada
} from './types';
import {
  isAulaCancelada,
  getGlobalAcademyRecessForDate,
  getAulasCanceladasStorage,
  setAulasCanceladasStorage,
  saveAulaCanceladaCloudSQL,
  revertAulaCanceladaCloudSQL
} from './utils/aulasCanceladasUtils';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  MASTER_ADMIN_NAME,
  MASTER_ADMIN_CANONICAL_DATA,
  isMasterAdminIdentifier,
  isProtectedMasterAdminUser,
  getCanonicalMasterAdmin,
  validateNotOverwritingMasterAdmin,
} from './utils/masterAdminConstants';

import { fetchSystemState, subscribeToSystemState, updateSystemStateKey, setCachedSystemSnapshot } from './lib/systemState';
import { computeCanonicalHashAsync } from './utils/contractCanonicalUtils';
import {
  getUserScopedNotifications,
  getUserUnreadCount,
  markUserNotifsAsRead,
  deleteUserNotification,
  deleteAllUserNotifications,
  getUserKey,
  isNotificationReadByUser,
  recordNotificationReceipt,
  markNotificationAsReadRemotely,
} from './utils/notificationUtils';
import {
  isProvisionalCpf,
  isSyntheticEmail,
  getCleanDisplayEmail,
  formatUserDisplayEmail,
  isValidCPF,
} from './utils/cpfUtils';

// --- SESSION STORAGE TYPES & HELPERS (LIGHTWEIGHT - ZERO BASE64) ---
export interface SessionUser {
  id: number | string;
  uid: string;
  nome: string;
  email: string;
  tipo: UserRole;
  cpf: string;
  token?: string;
  aprovado: boolean;
  turma?: string;
  faixa?: string;
  fotoPerfil?: string;
}

// Helper to ensure an ID is never displayed as a class name
export function resolveCleanTurmaName(rawTurma: any, rawTurmaId: any, turmasList: ClassUnit[] = []): string {
  const tStr = rawTurma ? String(rawTurma).trim() : '';
  const idStr = rawTurmaId ? String(rawTurmaId).trim() : '';

  const isRawNumericId = /^\d{5,}$/.test(tStr);
  const isTurmaWithId = /^turma\s+\d{5,}$/i.test(tStr);

  if (tStr && !isRawNumericId && !isTurmaWithId) {
    if (Array.isArray(turmasList) && turmasList.length > 0) {
      const match = turmasList.find((t) => t && t.nome && t.nome.trim().toLowerCase() === tStr.toLowerCase());
      if (match && match.nome) return match.nome.trim();
    } else {
      return tStr;
    }
  }

  const targetId = idStr || (isRawNumericId ? tStr : isTurmaWithId ? tStr.replace(/turma\s*/i, '').trim() : '');
  if (targetId && Array.isArray(turmasList) && turmasList.length > 0) {
    const match = turmasList.find((t) => t && (String(t.id).trim() === targetId || (t.nome && t.nome.trim().toLowerCase() === targetId.toLowerCase())));
    if (match && match.nome && match.nome.trim()) {
      return match.nome.trim();
    }
  }

  return '';
}

export function sanitizeSessionUser(u: any): SessionUser | null {
  if (!u || typeof u !== 'object') return null;
  const uid = String(u.uid || u.id || '');
  if (!uid && !u.email) return null;

  const isMasterAdmin =
    u.tipo === 'admin' ||
    u.id === 349 ||
    String(u.id) === '349' ||
    u.email === 'admin@admin.com' ||
    u.email === 'acbjj@acbjj.com.br' ||
    u.email === 'uricruz@gmail.com' ||
    u.email === 'yuricruz@gmail.com' ||
    (u.nome && (u.nome.toUpperCase().includes('ADMINISTRADOR') || u.nome.toUpperCase().includes('URI CRUZ') || u.nome.toUpperCase().includes('YURI CRUZ')));

  const tipo: UserRole = isMasterAdmin ? 'admin' : (u.tipo || 'aluno');
  const cleanUid = uid || (isMasterAdmin ? '349' : String(u.id || '1'));
  const cleanId = isMasterAdmin ? 349 : (u.id || cleanUid);

  // Preserve lightweight photo reference (URL, never heavy base64 to protect storage)
  let resolvedFoto = '';
  if (u.fotoPerfil && typeof u.fotoPerfil === 'string') {
    if (u.fotoPerfil.startsWith('/api/avatar/') || u.fotoPerfil.startsWith('http://') || u.fotoPerfil.startsWith('https://')) {
      resolvedFoto = u.fotoPerfil;
    } else {
      resolvedFoto = isMasterAdmin ? '/api/avatar/349' : `/api/avatar/${cleanId}`;
    }
  } else if (isMasterAdmin) {
    resolvedFoto = '/api/avatar/349';
  } else if (cleanId) {
    resolvedFoto = `/api/avatar/${cleanId}`;
  }

  return {
    id: cleanId,
    uid: cleanUid,
    nome: isMasterAdmin ? (u.nome || 'YURI CRUZ') : (u.nome || 'Usuário'),
    email: u.email || (isMasterAdmin ? 'admin@admin.com' : ''),
    tipo,
    cpf: u.cpf ? String(u.cpf).trim() : (isMasterAdmin ? '00000000000' : ''),
    // Somente sessões assinadas pelo servidor podem autenticar chamadas da Arena.
    token: typeof u.token === 'string' && u.token.startsWith('acbjj.v1.') ? u.token : '',
    aprovado: isMasterAdmin ? true : (u.aprovado !== undefined && u.aprovado !== null ? Boolean(u.aprovado) : true),
    turma: resolveCleanTurmaName(u.turma, u.turmaId),
    faixa: u.faixa || u.graduacao || (isMasterAdmin ? 'Faixa Preta' : ''),
    fotoPerfil: resolvedFoto,
  };
}

function getSessionTokenIssuedAt(token: unknown): number {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 4 || parts[0] !== 'acbjj' || parts[1] !== 'v1') return 0;
  try {
    const encoded = parts[2].replace(/-/g, '+').replace(/_/g, '/');
    const payload = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '='));
    const match = payload.match(/"iat"\s*:\s*(\d+)/);
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

export function persistSessionUser(user: any): void {
  try {
    if (!user) {
      try { localStorage.removeItem('arena_session'); } catch (e) {}
      try { sessionStorage.removeItem('arena_session'); } catch (e) {}
      return;
    }

    const sanitized = sanitizeSessionUser(user);
    if (!sanitized) {
      try { localStorage.removeItem('arena_session'); } catch (e) {}
      try { sessionStorage.removeItem('arena_session'); } catch (e) {}
      return;
    }

    // Não regride para um token antigo se um storage ainda mantiver a sessão
    // assinada mais recente do mesmo usuário.
    const storedCandidates: string[] = [];
    try { storedCandidates.push(localStorage.getItem('arena_session') || ''); } catch {}
    try { storedCandidates.push(sessionStorage.getItem('arena_session') || ''); } catch {}
    const existingTokens: string[] = [];
    const currentIdentity = [sanitized.uid, sanitized.id]
      .map((value) => String(value || '').trim())
      .filter(Boolean);
    for (const candidate of storedCandidates) {
      if (!candidate) continue;
      try {
        const existing = JSON.parse(candidate);
        const existingIdentity = [existing?.uid, existing?.id]
          .map((value) => String(value || '').trim())
          .filter(Boolean);
        const sameUser = currentIdentity.some((value) => existingIdentity.includes(value));
        if (sameUser && typeof existing?.token === 'string' && existing.token.startsWith('acbjj.v1.')) {
          existingTokens.push(existing.token);
        }
      } catch {}
    }
    const preferredToken = preferNewestArenaSessionToken(sanitized.token, existingTokens);
    if (!preferredToken) {
      try { localStorage.removeItem('arena_session'); } catch {}
      try { sessionStorage.removeItem('arena_session'); } catch {}
      return;
    }
    sanitized.token = preferredToken;

    const sessionStr = JSON.stringify(sanitized);

    // Try localStorage first
    try {
      localStorage.setItem('arena_session', sessionStr);
    } catch (e) {
      console.warn('[Session Storage] localStorage full or restricted, fallback to sessionStorage:', e);
    }

    // Always maintain in sessionStorage as guaranteed fallback
    try {
      sessionStorage.setItem('arena_session', sessionStr);
    } catch (e) {
      console.warn('[Session Storage] sessionStorage warning:', e);
    }
  } catch (err) {
    console.warn('[Session Storage] Non-blocking notice persisting session:', err);
  }
}

export function getStoredSessionUser(): SessionUser | null {
  try {
    const candidates = [
      typeof localStorage !== 'undefined' ? localStorage.getItem('arena_session') : null,
      typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('arena_session') : null,
    ];
    const validSessions: SessionUser[] = [];
    for (const raw of candidates) {
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        const sanitized = sanitizeSessionUser(parsed);
        if (sanitized?.token && sanitized.token.startsWith('acbjj.v1.')) validSessions.push(sanitized);
      } catch {}
    }
    validSessions.sort((a, b) => getSessionTokenIssuedAt(b.token) - getSessionTokenIssuedAt(a.token));
    if (validSessions.length > 0) return validSessions[0];
    // Sessões antigas baseadas apenas em UID não são mais válidas.
    try { localStorage.removeItem('arena_session'); } catch {}
    try { sessionStorage.removeItem('arena_session'); } catch {}
    return null;
  } catch (e) {
    console.warn('[Session Storage] Notice reading session:', e);
    return null;
  }
}

// Automatically prune legacy multi-megabyte cache keys from localStorage
export function cleanupLegacyStorageCache(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    purgeAllBloatedStorageKeys();

    // Sanitize arena_session if it already contains legacy base64 or bloated fields
    try {
      const currentRaw = localStorage.getItem('arena_session') || sessionStorage.getItem('arena_session');
      if (currentRaw) {
        const parsed = JSON.parse(currentRaw);
        if (parsed && (parsed.fotoPerfil || parsed.historicoGraduacoes || parsed.senha)) {
          persistSessionUser(parsed);
        }
      }
    } catch (e) {}
  } catch (err) {
    console.warn('[Storage Cleanup] Non-blocking notice during cleanup:', err);
  }
}

// Run cleanup immediately on module evaluation
cleanupLegacyStorageCache();

// --- AUTOMATIC SCHEMA MIGRATION & BACKWARD COMPATIBILITY HELPERS ---
export function ensureUserSchema(u: any, alunos: Student[] = [], turmas: ClassUnit[] = []): User {
  if (!u || typeof u !== 'object') {
    return {
      id: Date.now(),
      nome: 'Usuário',
      email: '',
      senha: '123',
      tipo: 'aluno',
      aprovado: true,
      cpf: '',
      fotoPerfil: '',
      whatsapp: '',
      endereco: '',
      tipoSangue: '',
      alergico: 'Nenhum',
      dataNascimento: '',
      turma: '',
    };
  }

  const isMasterAdmin =
    isProtectedMasterAdminUser(u) ||
    u.tipo === 'admin' ||
    u.id === MASTER_ADMIN_USER_ID ||
    String(u.id) === String(MASTER_ADMIN_USER_ID) ||
    u.uid === MASTER_ADMIN_UID ||
    u.email === MASTER_ADMIN_EMAIL ||
    u.email === 'acbjj@acbjj.com.br' ||
    u.email === 'uricruz@gmail.com' ||
    u.email === 'yuricruz@gmail.com' ||
    (u.nome && (u.nome.toUpperCase().includes('ADMINISTRADOR') || u.nome.toUpperCase().includes('URI CRUZ') || u.nome.toUpperCase().includes('YURI CRUZ')));

  // Cross-reference fotoPerfil from linked student if user object doesn't have it
  let resolvedFoto = u.fotoPerfil || '';
  if (!resolvedFoto && Array.isArray(alunos) && alunos.length > 0) {
    const matchingStudentForPhoto = alunos.find((a) => {
      if (!a || !a.fotoPerfil) return false;
      if (u.id != null && a.usuarioId != null && (Number(a.usuarioId) === Number(u.id) || String(a.usuarioId) === String(u.id))) return true;
      if (Number(a.id) === Number(u.id) || String(a.id) === String(u.id)) return true;
      if (u.uid && a.uid && String(a.uid) === String(u.uid)) return true;
      if (isMasterAdmin && (Number(a.id) === MASTER_ADMIN_USER_ID || (a.nome && (a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('URI CRUZ'))))) return true;
      return false;
    });
    if (matchingStudentForPhoto?.fotoPerfil) {
      resolvedFoto = matchingStudentForPhoto.fotoPerfil;
    }
  }

  if (isMasterAdmin) {
    return {
      ...u,
      id: MASTER_ADMIN_USER_ID,
      uid: MASTER_ADMIN_UID,
      nome: MASTER_ADMIN_NAME,
      name: MASTER_ADMIN_NAME,
      email: MASTER_ADMIN_EMAIL,
      senha: u.senha || '123456',
      tipo: 'admin' as UserRole,
      aprovado: true,
      status: 'ativo',
      fotoPerfil: resolvedFoto,
      whatsapp: u.whatsapp || '(11) 99999-9999',
      endereco: u.endereco || '',
      tipoSangue: u.tipoSangue || '',
      alergico: u.alergico || 'Nenhum',
      dataNascimento: u.dataNascimento || '',
      cpf: '00000000000',
      rg: u.rg || '',
      turma: '',
      turmaId: '',
      graduacao: 'Faixa Preta',
      faixa: 'Faixa Preta',
      tratamento: 'Professor',
      perfilLabel: 'Administrador',
      statusAnuidade: 'Em Dia',
      statusMensalidade: 'Em Dia',
      exameSaudeData: u.exameSaudeData || '',
      peso: u.peso || '',
      altura: u.altura || '',
      observacoesMedicas: u.observacoesMedicas || '',
      dataInscricao: u.dataInscricao || '2025-01-01T00:00:00.000Z',
    };
  }

  const tipo: UserRole = u.tipo || 'aluno';

  // If approved is undefined or null, default to true for existing accounts so they are never locked out!
  const aprovado = u.aprovado !== undefined && u.aprovado !== null ? Boolean(u.aprovado) : true;

  let userTurma = resolveCleanTurmaName(u.turma, u.turmaId, turmas);
  let userFaixa = u.faixa || u.graduacao || (tipo === 'professor' ? 'Faixa Preta' : '');
  let userCpf = u.cpf ? String(u.cpf).trim() : '';
  let userWhatsapp = u.whatsapp || '';

  // Cross-reference with alunos array if user is an aluno and missing turma/faixa/cpf (CANONICAL IDENTITY ONLY)
  if (tipo === 'aluno' && Array.isArray(alunos) && alunos.length > 0) {
    const cleanUserCpf = userCpf.replace(/\D/g, '');
    const cleanUserEmail = u.email ? String(u.email).trim().toLowerCase() : '';

    const matchingStudent = alunos.find((a) => {
      if (!a) return false;
      if (u.id != null && a.usuarioId != null && Number(a.usuarioId) === Number(u.id)) return true;
      if (cleanUserCpf && cleanUserCpf.length === 11 && a.cpf && a.cpf.replace(/\D/g, '') === cleanUserCpf) return true;
      if (cleanUserEmail && !cleanUserEmail.endsWith('@arena.com') && a.email && a.email.trim().toLowerCase() === cleanUserEmail) return true;
      return false;
    });

    if (matchingStudent) {
      if (!userTurma) userTurma = resolveCleanTurmaName(matchingStudent.turma, matchingStudent.turmaId, turmas);
      if (!userFaixa) userFaixa = matchingStudent.faixa || matchingStudent.graduacao || '';
      if (!userCpf) userCpf = matchingStudent.cpf || '';
      if (!userWhatsapp) userWhatsapp = matchingStudent.whatsapp || '';
    }
  }

  const finalCpf = userCpf || '';

  const resUser = {
    ...u,
    id: getStableNumericId(u, 1000),
    nome: u.nome || 'Usuário',
    email: u.email || '',
    senha: u.senha || '123456',
    tipo,
    aprovado,
    fotoPerfil: resolvedFoto,
    whatsapp: userWhatsapp,
    endereco: u.endereco || '',
    tipoSangue: u.tipoSangue || '',
    alergico: u.alergico || 'Nenhum',
    dataNascimento: u.dataNascimento || '',
    cpf: finalCpf,
    rg: u.rg || '',
    turma: userTurma,
    turmaId: u.turmaId ? String(u.turmaId) : '',
    graduacao: userFaixa || (tipo === 'professor' ? 'Faixa Preta' : 'Faixa Branca'),
    faixa: userFaixa || (tipo === 'professor' ? 'Faixa Preta' : 'Faixa Branca'),
    tratamento: u.tratamento || (tipo === 'instrutor' ? 'Instrutor' : (tipo === 'professor' ? 'Professor' : undefined)),
    perfilLabel: u.perfilLabel || '',
    statusAnuidade: u.statusAnuidade || 'Em Dia',
    statusMensalidade: u.statusMensalidade || 'Em Dia',
    exameSaudeData: u.exameSaudeData || '',
    peso: u.peso || '',
    altura: u.altura || '',
    observacoesMedicas: u.observacoesMedicas || '',
    dataInscricao: u.dataInscricao && !u.dataInscricao.startsWith('2025-01-01')
      ? u.dataInscricao
      : (u.dataCadastro || u.dataAprovacao || (u.createdAt && !u.createdAt.startsWith('2025-01-01') ? u.createdAt : new Date().toISOString())),
  };
  return JSON.parse(JSON.stringify(resUser));
}

export function ensureStudentSchema(a: any, usuarios: User[] = [], turmas: ClassUnit[] = []): Student {
  const currentIso = new Date().toISOString();
  const currentTodayStr = getSaoPauloDateInfo().dateStr;

  if (!a || typeof a !== 'object') {
    return {
      id: Date.now(),
      usuarioId: null,
      nome: 'Aluno Sem Nome',
      email: '',
      cpf: '',
      whatsapp: '',
      faixa: 'Branca',
      graduacao: 'Branca',
      turma: '',
      turmaId: '',
      dataNascimento: '',
      idade: 18,
      endereco: '',
      tipoSangue: '',
      alergico: 'Nenhum',
      fotoPerfil: '',
      ativo: true,
      checkins: [],
      pontosCompeticao: 0,
      notaAvaliacao: null,
      mediaGeral: 0,
      medalhasOuro: 0,
      medalhasPrata: 0,
      medalhasBronze: 0,
      presencas: 0,
      historicoGraduacoes: [],
      dataCadastro: currentTodayStr,
      dataInicioTreino: currentTodayStr,
      createdAt: currentIso,
    };
  }

  let usuarioId = a.usuarioId;
  let studentTurma = resolveCleanTurmaName(a.turma, a.turmaId, turmas);
  let studentCpf = a.cpf || '';
  let studentFaixa = a.faixa || a.graduacao || 'Branca';
  let studentWhatsapp = a.whatsapp || '';

  // Canonical Identity Resolution (findCanonicalUser)
  if (Array.isArray(usuarios) && usuarios.length > 0) {
    const matchingUser = findCanonicalUser(a, usuarios);

    if (matchingUser) {
      if (!usuarioId) usuarioId = matchingUser.id;
      if (!studentTurma) studentTurma = resolveCleanTurmaName(matchingUser.turma, matchingUser.turmaId, turmas);
      if (!studentFaixa) studentFaixa = matchingUser.faixa || matchingUser.graduacao || 'Branca';
      if (!studentCpf) studentCpf = matchingUser.cpf || '';
      if (!studentWhatsapp) studentWhatsapp = matchingUser.whatsapp || '';
    }
  }

  const cleanCreatedAt = a.createdAt && !a.createdAt.startsWith('2025-01-01')
    ? a.createdAt
    : (a.dataCadastro || a.dataInicioTreino || a.dataAprovacao || currentIso);

  const cleanDataCadastro = a.dataCadastro && !a.dataCadastro.startsWith('2025-01-01')
    ? a.dataCadastro
    : (a.dataInicioTreino || a.dataAprovacao || cleanCreatedAt.slice(0, 10));

  const resStudent = {
    ...a,
    id: getStableNumericId(a, 2000),
    usuarioId: usuarioId ? Number(usuarioId) : (a.usuarioId ?? null),
    nome: a.nome || 'Aluno Sem Nome',
    email: a.email || '',
    cpf: studentCpf,
    whatsapp: studentWhatsapp,
    faixa: studentFaixa,
    graduacao: studentFaixa,
    turma: studentTurma,
    turmaId: a.turmaId ? String(a.turmaId) : '',
    dataNascimento: a.dataNascimento || '',
    idade: typeof a.idade === 'number' ? a.idade : 18,
    endereco: a.endereco || '',
    tipoSangue: a.tipoSangue || '',
    alergico: a.alergico || 'Nenhum',
    fotoPerfil: a.fotoPerfil || '',
    ativo: a.ativo !== undefined ? Boolean(a.ativo) : true,
    checkins: Array.isArray(a.checkins) ? a.checkins : [],
    turmaIds: Array.isArray(a.turmaIds) ? a.turmaIds : [],
    turmas: Array.isArray(a.turmas) ? a.turmas : [],
    historicoProvas: Array.isArray(a.historicoProvas) ? a.historicoProvas : [],
    pontosCompeticao: typeof a.pontosCompeticao === 'number' ? a.pontosCompeticao : 0,
    notaAvaliacao: a.notaAvaliacao !== undefined ? a.notaAvaliacao : null,
    mediaGeral: typeof a.mediaGeral === 'number' ? a.mediaGeral : 0,
    medalhasOuro: typeof a.medalhasOuro === 'number' ? a.medalhasOuro : 0,
    medalhasPrata: typeof a.medalhasPrata === 'number' ? a.medalhasPrata : 0,
    medalhasBronze: typeof a.medalhasBronze === 'number' ? a.medalhasBronze : 0,
    presencas: typeof a.presencas === 'number' ? a.presencas : 0,
    historicoGraduacoes: Array.isArray(a.historicoGraduacoes) ? a.historicoGraduacoes : [],
    historicoMedalhas: Array.isArray(a.historicoMedalhas) ? a.historicoMedalhas : [],
    dataCadastro: cleanDataCadastro,
    dataInicioTreino: a.dataInicioTreino || cleanDataCadastro,
    createdAt: cleanCreatedAt,
  };
  return JSON.parse(JSON.stringify(resStudent));
}

export function ensureProfessorSchema(p: any, usuarios: User[] = []): Professor {
  if (!p || typeof p !== 'object') {
    return {
      id: Date.now(),
      nome: 'Professor Sem Nome',
      email: '',
      aprovado: true,
      cpf: '',
      whatsapp: '',
      faixa: 'Preta',
      grau: '1º Grau',
      turmasResponsaveis: [],
    };
  }

  let usuarioId = p.usuarioId;
  let profCpf = p.cpf || '';
  let profWhatsapp = p.whatsapp || '';
  let profTratamento = p.tratamento;

  // Canonical Identity Resolution (findCanonicalUser)
  if (Array.isArray(usuarios) && usuarios.length > 0) {
    const matchingUser = findCanonicalUser(p, usuarios);

    if (matchingUser) {
      if (!usuarioId) usuarioId = matchingUser.id;
      if (!profCpf) profCpf = matchingUser.cpf || '';
      if (!profWhatsapp) profWhatsapp = matchingUser.whatsapp || '';
      if (!profTratamento) profTratamento = matchingUser.tratamento || 'Professor';
    }
  }

  const result = {
    ...p,
    id: getStableNumericId(p, 3000),
    nome: p.nome || 'Professor Sem Nome',
    email: p.email || '',
    cpf: profCpf,
    whatsapp: profWhatsapp,
    faixa: p.faixa || 'Preta',
    grau: p.grau || '1º Grau',
    tratamento: profTratamento || 'Professor',
    usuarioId: usuarioId ? Number(usuarioId) : null,
    turmasResponsaveis: Array.isArray(p.turmasResponsaveis) ? p.turmasResponsaveis : [],
  };
  return JSON.parse(JSON.stringify(result));
}

import {
  LogOut,
  User as UserIcon,
  Shield,
  Clock,
  Award,
  BookOpen,
  Calendar,
  Grid,
  Heart,
  AlertCircle,
  AlertTriangle,
  X,
  Plus,
  Trophy,
  Users,
  Bell,
  Trash2,
  Phone,
  Cake,
  MessageCircle,
  Newspaper,
  PlayCircle,
  FileText,
  Menu,
  CheckCircle,
  CheckCheck,
  XCircle,
  KeyRound,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Sparkles,
  Bot,
  Ticket,
  CreditCard,
  ShieldAlert,
  Wallet,
  ShieldCheck,
  Edit2,
  Timer,
  GraduationCap,
  UserCheck,
  Megaphone,
  RefreshCw,
  ScanLine,
  Search,
  FolderOpen,
  CheckSquare,
  ListTodo,
  Eye,
  EyeOff,
  Loader2,
  Camera,
  ClipboardList,
} from 'lucide-react';

export const maskPhone = (val: string) => {
  if (!val) return '';
  const clean = val.replace(/\D/g, '').slice(0, 11);
  if (clean.length <= 10) {
    return clean.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').trim().replace(/-$/, '');
  }
  return clean.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').trim().replace(/-$/, '');
};

export const maskCPF = (val: string) => {
  if (!val) return '';
  if (isProvisionalCpf(val)) return val.toUpperCase().trim();
  const clean = val.replace(/\D/g, '').slice(0, 11);
  if (clean === '00000000000') return '00000000000';
  return clean
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
};

export function formatDiasSemana(diasStr: string): string {
  if (!diasStr) return '';
  const dias = diasStr.split(', ');
  const formattedDays = dias.map(d => d.replace('-feira', ''));
  if (formattedDays.length === 1) return diasStr; // Keep full name if only 1 day, e.g. "Segunda-feira"
  const lastDay = formattedDays[formattedDays.length - 1];
  const otherDays = formattedDays.slice(0, -1);
  return `${otherDays.join(', ')} e ${lastDay}`;
}

export function sanitizeProfName(pName?: string): string {
  if (!pName || typeof pName !== 'string') return '';
  let clean = pName.replace(/Y+URI/gi, 'YURI').replace(/\bURI\b/gi, 'YURI').trim();
  return clean;
}

export default function App() {
  const [publicVerificationCode, setPublicVerificationCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const path = window.location.pathname;
    if (path.startsWith('/verify/card/')) {
      const raw = decodeURIComponent(path.replace('/verify/card/', ''));
      return raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
    }
    if (path.startsWith('/carteirinha/')) {
      const raw = decodeURIComponent(path.replace('/carteirinha/', ''));
      return raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('verify')) {
      return params.get('verify')!.trim();
    }
    if (params.get('code')) {
      return params.get('code')!.trim();
    }
    return null;
  });

  const [arenaPublicStreamId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('arenaLive')?.trim() || null;
  });

  // --- REAL-TIME SYNC ENGINE ---
  const initialMountRef = useRef<{ [key: string]: boolean }>({});
  const hasInitialFetchedRef = useRef(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const isHydratedRef = useRef(false);
  const [hydrationStatus, setHydrationStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const [hydrationAttempt, setHydrationAttempt] = useState(1);
  
  useEffect(() => {
    isHydratedRef.current = isHydrated;
  }, [isHydrated]);

  const syncIgnoreKeysRef = useRef<{ [key: string]: string }>({});
  const lastSyncedValueRef = useRef<{ [key: string]: string }>({});
  const lastLocalUpdateRef = useRef<{ [key: string]: number }>({});

  const syncState = async (key: string, value: any) => {
    if (!key || value === undefined) return;
    
    // CRITICAL: Prevent initial mount default state from overwriting Cloud SQL before cloud hydration completes
    if (!isHydratedRef.current) {
      return;
    }

    // /api/update-state exige uma sessão autenticada para qualquer chave.
    // Não enviar estado público/local do visitante ao endpoint protegido.
    const sessionToken = String(usuarioLogado?.token || '').trim();
    if (!sessionToken.startsWith('acbjj.v1.')) return;
    const authHeaders = getAuthHeaders();
    if (!String(authHeaders.Authorization || '').startsWith('Bearer acbjj.v1.')) return;

    const cleanVal = JSON.parse(JSON.stringify(value));
    const valueStr = stableStringify(cleanVal);
    
    // Ignore server echo if this exact payload was just received from a remote sync
    if (syncIgnoreKeysRef.current[key] === valueStr) {
      return;
    }

    if (lastSyncedValueRef.current[key] === valueStr) {
      return;
    }
    
    lastLocalUpdateRef.current[key] = Date.now();

    // updateSystemStateKey centraliza a gravação autenticada.
    // Não repetir a mesma chamada diretamente neste componente.
    try {
      const persisted = await updateSystemStateKey(key, cleanVal, true);
      if (persisted) {
        lastSyncedValueRef.current[key] = valueStr;
      } else {
        delete lastLocalUpdateRef.current[key];
      }
    } catch (e) {
      delete lastLocalUpdateRef.current[key];
      console.warn('Direct Cloud SQL state sync notice:', key, e);
    }
  };

  const processDataUpdate = (data: any, isInitialHydration = false): boolean => {
    try {
      if (!data || typeof data !== 'object') return false;

      // 1. UNIVERSAL EVENT DISPATCH FOR STATE KEYS: In-memory propagation without saturating localStorage
      Object.keys(data).forEach((key) => {
        const val = data[key];
        if (val !== undefined && val !== null) {
          if (key === 'themeKey' || key === 'arena_theme_key') {
            try {
              const valStr = typeof val === 'string' ? val : JSON.stringify(val);
              localStorage.setItem('arena_theme_key', valStr);
              localStorage.setItem('themeKey', valStr);
            } catch (e) {}
          }
          if (key === 'arena_contract_logo_config' && val) {
            try {
              const valStr = typeof val === 'string' ? val : JSON.stringify(val);
              localStorage.setItem('arena_contract_logo_config', valStr);
              window.dispatchEvent(new Event('arena_contract_logo_updated'));
            } catch (e) {}
          }
          window.dispatchEvent(new CustomEvent('arena_system_sync', { detail: { key, value: val } }));
          window.dispatchEvent(new CustomEvent('arena_firestore_sync', { detail: { key, value: val } }));
        }
      });

      const safeSync = (key: string, value: any, setter: (val: any) => void) => {
        if (value === undefined || value === null) return;
        // CRITICAL: Do not overwrite local user state if a local update was performed in the last 5 seconds (except during initial hydration)
        if (!isInitialHydration && isHydratedRef.current && lastLocalUpdateRef.current[key] && Date.now() - lastLocalUpdateRef.current[key] < 5000) {
          return;
        }
        const cleanVal = JSON.parse(JSON.stringify(value));
        const valueStr = stableStringify(cleanVal);
        syncIgnoreKeysRef.current[key] = valueStr;
        lastSyncedValueRef.current[key] = valueStr;
        setter((prev: any) => {
          const prevStr = stableStringify(prev);
          if (prevStr !== valueStr) {
            return cleanVal;
          }
          return prev;
        });
      };

      if (data.usuarios) {
        safeSync('usuarios', data.usuarios, setUsuarios);
        if (Array.isArray(data.usuarios)) {
          setUsuarioLogado((prev) => {
            if (!prev) return prev;
            const freshUser = data.usuarios.find((u: any) =>
              (prev.id != null && (Number(u.id) === Number(prev.id) || String(u.id) === String(prev.id))) ||
              (prev.uid && u.uid && String(u.uid) === String(prev.uid)) ||
              (prev.tipo === 'admin' && (Number(u.id) === 349 || String(u.id) === '349' || u.uid === '1' || u.uid === '349'))
            );
            if (freshUser) {
              // O perfil remoto é a fonte canônica de identidade e permissões.
              // Atualizar sempre, não apenas quando a URL da foto mudar: uma sessão antiga
              // pode carregar papel/ID obsoleto e ocultar os módulos administrativos.
              const updated = mergeCanonicalSessionUser(prev, freshUser);
              if (stableStringify(updated) !== stableStringify(prev)) {
                persistSessionUser(updated);
                return updated;
              }
            }
            return prev;
          });
        }
      }
      if (data.alunos) safeSync('alunos', data.alunos, setAlunos);
      if (data.professores) safeSync('professores', data.professores, setProfessores);
      if (data.checkinsPendentes) safeSync('checkinsPendentes', data.checkinsPendentes, setCheckinsPendentes);
      if (data.checkinsConfirmados) safeSync('checkinsConfirmados', data.checkinsConfirmados, setCheckinsConfirmados);
      if (data.professorCheckins) safeSync('professorCheckins', data.professorCheckins, setProfessorCheckins);
      if (data.notificacoes) safeSync('notificacoes', data.notificacoes, setNotificacoes);
      if (data.turmas) {
        const rawList = Array.isArray(data.turmas) ? data.turmas : [];
        const seenTurmaSigs = new Set<string>();
        const cleanTurmasList: ClassUnit[] = [];
        for (const t of rawList) {
          if (!t || String(t.id).startsWith('sched-')) continue;
          const sig = getTurmaBusinessSignature({
            nome: t.nome,
            dias: t.dias || t.diaSemana,
            horario: t.horario,
          });
          if (sig && seenTurmaSigs.has(sig)) continue;
          if (sig) seenTurmaSigs.add(sig);
          cleanTurmasList.push(t);
        }
        safeSync('turmas', cleanTurmasList, setTurmas);
      }
      if (data.carouselFotos) safeSync('carouselFotos', data.carouselFotos, setCarouselFotos);
      if (data.provasEnviadas) safeSync('provasEnviadas', data.provasEnviadas, setProvasEnviadas);
      if (data.noticias) safeSync('noticias', data.noticias, setNoticias);
      if (data.videos) safeSync('videos', data.videos, setVideos);
      // liveStreams é sincronizado exclusivamente pelo endpoint dedicado do D1.
      if (data.certificados) safeSync('certificados', data.certificados, setCertificados);
      if (data.logoApp !== undefined) safeSync('logoApp', data.logoApp, setLogoApp);
      if (data.trainingSchedules) safeSync('trainingSchedules', data.trainingSchedules, setTrainingSchedules);
      if (data.themeKey) safeSync('themeKey', data.themeKey, setThemeKey);
      if (data.publicidades) safeSync('publicidades', data.publicidades, setPublicidades);
      if (data.exibirPublicidadeAdmin !== undefined) safeSync('exibirPublicidadeAdmin', data.exibirPublicidadeAdmin, setExibirPublicidadeAdmin);
      if (data.justificativasFaltas) safeSync('justificativasFaltas', data.justificativasFaltas, setJustificativasFaltas);
      if (data.recuperacoesSenha) safeSync('recuperacoesSenha', data.recuperacoesSenha, setRecuperacoesSenha);
      if (data.publicidadePosicao !== undefined) safeSync('publicidadePosicao', data.publicidadePosicao, setPublicidadePosicao);
      if (data.confrontoInscricoes) safeSync('confrontoInscricoes', data.confrontoInscricoes, setConfrontoInscricoes);
      if (data.confrontoManutencao !== undefined) safeSync('confrontoManutencao', data.confrontoManutencao, setConfrontoManutencao);
      if (Array.isArray(data.confrontoCampeonatos)) {
        // Reject only the two retired demo IDs from every hydration/realtime
        // source, not just from browser storage.
        const realChampionships = data.confrontoCampeonatos.filter(
          (champ: any) => !['ch-1', 'ch-2'].includes(String(champ?.id || ''))
        );
        safeSync('confrontoCampeonatos', realChampionships, setConfrontoCampeonatos);
      }
      if (data.auditLogs) safeSync('auditLogs', data.auditLogs, setAuditLogs);
      if (data.healthRecords) safeSync('healthRecords', data.healthRecords, setHealthRecords);
      if (data.antiEvasionAlerts) safeSync('antiEvasionAlerts', data.antiEvasionAlerts, setAntiEvasionAlerts);
      if (data.timelineEvents) safeSync('timelineEvents', data.timelineEvents, setTimelineEvents);
      if (data.teacherAiAnalyses) safeSync('teacherAiAnalyses', data.teacherAiAnalyses, setTeacherAiAnalyses);
      if (data.studentGoals) safeSync('studentGoals', data.studentGoals, setStudentGoals);
      if (data.studentAchievements) safeSync('studentAchievements', data.studentAchievements, setStudentAchievements);
      if (data.crmInteractions) safeSync('crmInteractions', data.crmInteractions, setCrmInteractions);
      if (data.digitalContracts) safeSync('digitalContracts', data.digitalContracts, setDigitalContracts);
      if (data.userDigitalDocuments) safeSync('userDigitalDocuments', data.userDigitalDocuments, setUserDigitalDocuments);
      if (data.backupRecords) safeSync('backupRecords', data.backupRecords, setBackupRecords);
      if (data.aulasExperimentais !== undefined) safeSync('aulasExperimentais', data.aulasExperimentais, setAulasExperimentais);
      if (data.contratosOficiais) {
        if (Array.isArray(data.contratosOficiais) && data.contratosOficiais.length > 0) {
          const merged = mergeOfficialContracts(data.contratosOficiais);
          safeSync('contratosOficiais', merged, setContratosOficiais);
        } else {
          setContratosOficiais((prev) => mergeOfficialContracts(prev));
        }
      } else {
        setContratosOficiais((prev) => mergeOfficialContracts(prev));
      }
      if (data.contratoAceites) {
        if (Array.isArray(data.contratoAceites) && data.contratoAceites.length > 0) {
          safeSync('contratoAceites', data.contratoAceites, setContratoAceites);
        }
      }
      if (data.mensalidades) safeSync('mensalidades', data.mensalidades, setMensalidades);
      if (data.campanhas) safeSync('campanhas', data.campanhas, setCampanhas);
      if (data.messageTemplates) safeSync('messageTemplates', data.messageTemplates, setMessageTemplates);
      if (data.registrosRenovacao) safeSync('registrosRenovacao', data.registrosRenovacao, setRegistrosRenovacao);
      if (data.registrosRetencao) safeSync('registrosRetencao', data.registrosRetencao, setRegistrosRetencao);
      if (data.studentDocuments) safeSync('studentDocuments', data.studentDocuments, setStudentDocuments);
      if (data.operationalTasks) safeSync('operationalTasks', data.operationalTasks, setOperationalTasks);
      if (data.customCalendarEvents) safeSync('customCalendarEvents', data.customCalendarEvents, setCustomCalendarEvents);
      if (data.aulasCanceladas) safeSync('aulasCanceladas', data.aulasCanceladas, setAulasCanceladas);
      return true;
    } catch (err) {
      console.warn('Error processing data update:', err);
      // Uma atualização parcial ou com erro nunca pode liberar a sincronização
      // inicial. O fetchLatestData só conclui a hidratação após sucesso explícito.
      return false;
    }
  };

  const fetchLatestData = useCallback(async (attempt = 1, isManual = false, forceAnonymous = false) => {
    if (attempt === 1) {
      setHydrationStatus('loading');
      setHydrationError(null);
    }
    setHydrationAttempt(attempt);

    // Mesmo sem sessão, busca os dados públicos no servidor. A API retorna
    // somente a allowlist pública; informações privadas continuam exigindo login.
    const cacheHeaders = {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
    };
    const requestHeaders: Record<string, string> = forceAnonymous ? cacheHeaders : getAuthHeaders(cacheHeaders);
    const hasAuthToken = Boolean(requestHeaders.Authorization);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, 12000);

    try {
      // Use cache-busting timestamp on manual/initial requests to guarantee fresh authoritative payload
      const url = attempt === 1 && !isManual ? '/api/data' : `/api/data?_t=${Date.now()}`;
      const response = await fetch(url, {
        signal: controller.signal,
        headers: requestHeaders,
      });
      clearTimeout(timeoutId);

      if (response.status === 401) {
        const authError = await response.json().catch(() => ({}));
        const error = new Error(
          authError?.error ||
          (hasAuthToken
            ? 'O servidor recusou a sessão atual. A sessão foi preservada; entre novamente para autenticar.'
            : 'O servidor recusou a leitura pública dos dados (HTTP 401).')
        ) as Error & { status?: number };
        error.status = 401;
        throw error;
      }

      if (response.status === 304) {
        // Immediate unconditional refetch if 304 arrives to ensure complete JSON body is retrieved
        const fallbackRes = await fetch(`/api/data?_nocache=${Date.now()}`, {
          headers: requestHeaders,
        });
        if (fallbackRes.ok) {
          const fullData = await fallbackRes.json();
          if (!hasGeneralAdminHydrationScope(getStoredSessionUser(), fullData)) {
            throw new Error('A resposta pública não corresponde ao escopo da sessão administrativa. Os dados locais foram preservados.');
          }
          if (fullData && typeof fullData === 'object' && processDataUpdate(fullData, true)) {
            setCachedSystemSnapshot(fullData);
            setHydrationStatus('loaded');
            isHydratedRef.current = true;
            setIsHydrated(true);
            hasInitialFetchedRef.current = true;
            setHydrationError(null);
            return true;
          }
        }
      }

      if (response.ok) {
        const data = await response.json();
        if (!hasGeneralAdminHydrationScope(getStoredSessionUser(), data)) {
          throw new Error('A resposta pública não corresponde ao escopo da sessão administrativa. Os dados locais foram preservados.');
        }
        if (data && typeof data === 'object' && processDataUpdate(data, true)) {
          const newEtag = response.headers.get('ETag');
          if (newEtag) {
            try { sessionStorage.setItem('arena_data_etag', newEtag); } catch {}
          }
          setCachedSystemSnapshot(data);
          setHydrationStatus('loaded');
          isHydratedRef.current = true;
          setIsHydrated(true);
          hasInitialFetchedRef.current = true;
          setHydrationError(null);
          return true;
        } else {
          throw new Error('Payload retornado pelo servidor está em formato inválido ou não pôde ser processado com segurança.');
        }
      } else {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || `Servidor retornou status HTTP ${response.status}`);
      }
    } catch (err: any) {
      clearTimeout(timeoutId);
      const isAbort = err?.name === 'AbortError';
      const msg = isAbort ? 'Tempo limite de conexão esgotado (12s).' : (err?.message || 'Falha na comunicação de rede.');
      console.warn(`[Hydration] Tentativa ${attempt} de carga inicial falhou: ${msg}`);

      if (err?.status === 401) {
        setHydrationStatus('error');
        setHydrationError(msg);
        isHydratedRef.current = false;
        setIsHydrated(false);
        return false;
      }

      if (attempt < 3) {
        const delay = attempt * 1200;
        await new Promise((resolve) => setTimeout(resolve, delay));
        return fetchLatestData(attempt + 1, isManual, forceAnonymous);
      } else {
        setHydrationStatus('error');
        setHydrationError(`Não foi possível carregar os dados do servidor após 3 tentativas. Motivo: ${msg}`);
        // NEVER unlock UI pretending data is empty!
        isHydratedRef.current = false;
        setIsHydrated(false);
        return false;
      }
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchLatestData(1, false);

    // Real-time listener specifically for modules requiring instant updates (Central de Atendimento & Campeonatos)
    const realtimeKeys = [
      'notificacoes',
      'arena_support_protocols',
      'arena_admin_incidents',
      'arena_admin_audit_logs',
      'arena_ai_suggestions',
      'confrontoInscricoes',
      'confrontoManutencao',
      'confrontoCampeonatos',
      'confrontoPixKey',
      'confrontoModalidades',
      'confrontoCupons',
    ];

    const unsubscribeSystemState = subscribeToSystemState((data) => {
      if (active) {
        processDataUpdate(data, false);
      }
    }, realtimeKeys);

    return () => {
      active = false;
      unsubscribeSystemState();
    };
  }, [fetchLatestData]);

  const [isRefreshingData, setIsRefreshingData] = useState(false);

  const handleManualRefresh = async () => {
    setIsRefreshingData(true);
    try {
      const data = await fetchSystemState();
      if (data) {
        processDataUpdate(data);
      }
    } catch (e) {
      console.warn('Manual refresh notice:', e);
    } finally {
      setTimeout(() => setIsRefreshingData(false), 600);
    }
  };

  // --- SAFE STORAGE HELPER ---
  function safeStorageParse<T>(key: string, fallback: T): T {
    try {
      const saved = localStorage.getItem(key);
      if (!saved) return fallback;
      const parsed = JSON.parse(saved);
      return parsed ?? fallback;
    } catch (e) {
      console.warn(`Notice parsing localStorage key "${key}":`, e);
      return fallback;
    }
  }

  // --- CORE STORAGE LOADING ---
  const [usuarios, setUsuarios] = useState<User[]>(() => {
    const cached = getLightweightUsersCache();
    let list: User[] = (cached && cached.length > 0) ? (cached as any) : INITIAL_USERS;
    if (!Array.isArray(list) || list.length === 0) list = INITIAL_USERS;

    const isUriOrAdmin = (u: User) => {
      if (!u) return false;
      return (
        u.tipo === 'admin' ||
        u.email === 'admin@admin.com' ||
        u.email === 'uricruz@gmail.com' ||
        u.email === 'yuricruz@gmail.com' ||
        u.email === 'acbjj@acbjj.com.br' ||
        (u.nome && (u.nome.toUpperCase().includes('ADMINISTRADOR') || u.nome.toUpperCase().includes('URI CRUZ') || u.nome.toUpperCase().includes('YURI CRUZ')))
      );
    };

    // Remove any user claiming to be 'aluno' if they are the admin/YURI CRUZ, or residual test user
    list = list.filter((u) => {
      if (!u) return false;
      if (u.tipo === 'aluno' && isUriOrAdmin(u)) return false;
      if (u.email && u.email.includes('344208@arena.com')) return false;
      if (u.nome && u.nome.toUpperCase().includes('LUCAS SANTOS TESTE')) return false;
      return true;
    });

    // Deduplicate admin accounts so there is only 1 master Admin account in list
    let seenAdmin = false;
    const cleanList: User[] = [];
    for (const u of list) {
      if (isUriOrAdmin(u)) {
        if (seenAdmin) continue; // Skip duplicate admin user
        seenAdmin = true;
      }
      cleanList.push(u);
    }

    const hasAdmin = cleanList.some((u) => u && isUriOrAdmin(u));
    if (!hasAdmin) {
      cleanList.push({
        id: 349,
        email: 'admin@admin.com',
        senha: '123',
        nome: 'YURI CRUZ',
        tipo: 'admin',
        aprovado: true,
        fotoPerfil: '',
        whatsapp: '(11) 98888-7777',
        endereco: 'Rua das Lutas, 450 - São Paulo',
        tipoSangue: 'A+',
        alergico: 'Nenhum',
        dataNascimento: '1980-01-01',
        cpf: '00000000000',
      });
    }

    const rawAlunos = (getLightweightAlunosCache() as any) || INITIAL_STUDENTS;
    return cleanList.map((u) => ensureUserSchema(u, rawAlunos, []));
  });

  const [alunos, setAlunos] = useState<Student[]>(() => {
    const cached = getLightweightAlunosCache();
    const raw = (cached && cached.length > 0) ? (cached as any) : INITIAL_STUDENTS;
    if (!Array.isArray(raw)) return INITIAL_STUDENTS;
    const rawUsers = (getLightweightUsersCache() as any) || INITIAL_USERS;
    return raw
      .filter((a: any) => {
        const isUriOrAdmin =
          (a.nome && (a.nome.toUpperCase().includes('URI CRUZ') || a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('ADMINISTRADOR'))) ||
          (a.email && (a.email.includes('admin') || a.email.includes('uricruz') || a.email.includes('yuricruz') || a.email.includes('acbjj')));
        return !isUriOrAdmin;
      })
      .map((a: any) => ensureStudentSchema(a, rawUsers));
  });

  const [professores, setProfessores] = useState<Professor[]>(() => {
    const cached = getLightweightProfessoresCache();
    const raw = (cached && cached.length > 0) ? (cached as any) : INITIAL_PROFESSORS;
    if (!Array.isArray(raw)) return INITIAL_PROFESSORS;
    const rawUsers = (getLightweightUsersCache() as any) || INITIAL_USERS;
    return raw.map((p: any) => ensureProfessorSchema(p, rawUsers));
  });

  const usuariosRef = useRef(usuarios);
  const alunosRef = useRef(alunos);

  useEffect(() => { usuariosRef.current = usuarios; }, [usuarios]);
  useEffect(() => { alunosRef.current = alunos; }, [alunos]);

  const [checkinsPendentes, setCheckinsPendentes] = useState<CheckinRequest[]>(() => safeStorageParse('arena_checkinsPendentes', []));

  const [checkinsConfirmados, setCheckinsConfirmados] = useState<CheckinRequest[]>(() => safeStorageParse('arena_checkinsConfirmados', []));

  const [professorCheckins, setProfessorCheckins] = useState<ProfessorCheckinRecord[]>(() => safeStorageParse('arena_professorCheckins', []));

  // ---------------------------------------------------------------------------
  // FONTE ÚNICA CANÔNICA: Presença de Professores/Instrutores (REGRA 1 DO PROJETO)
  // Cruza estritamente com a tabela `users`. Registros que não existem ou que
  // pertencem a usuários do tipo 'aluno' DEVEM ser descartados/ocultados.
  // ---------------------------------------------------------------------------
  const canonicalProfessorCheckins = useMemo(() => {
    if (!usuarios || usuarios.length === 0) return professorCheckins;
    const profUserMap = new Map<string, User>();
    usuarios.forEach((u) => {
      if (u.id != null) profUserMap.set(String(u.id), u);
      if (u.uid) profUserMap.set(String(u.uid), u);
    });

    return professorCheckins.filter((rec) => {
      const targetId = rec.usuarioId || (rec as any).userId || (rec as any).professorId;
      if (!targetId) return false;
      const u = profUserMap.get(String(targetId));
      if (!u) return false;
      if (u.tipo === 'aluno') return false;
      if (u.tipo !== 'professor' && u.tipo !== 'instrutor' && u.tipo !== 'admin') return false;
      return true;
    });
  }, [professorCheckins, usuarios]);

  // ---------------------------------------------------------------------------
  // FONTE ÚNICA CANÔNICA: Alunos com histórico real unificado de presenças
  // Cruza o blob histórico do aluno com os check-ins confirmados reais
  // ---------------------------------------------------------------------------
  const alunosComCheckinsReais = useMemo(() => {
    const porAluno = new Map<string, Set<string>>();
    checkinsConfirmados.forEach((c) => {
      // Ignorar presenças exclusivas de professores e instrutores para respeitar regra do projeto
      if (c.tipoCheckin === 'professor' || c.tipoCheckin === 'instrutor') return;
      const dateOnly = (c.data || c.dataHora || '').split('T')[0];
      if (!dateOnly) return;

      if (c.alunoId) {
        const key = String(c.alunoId);
        if (!porAluno.has(key)) porAluno.set(key, new Set());
        porAluno.get(key)!.add(dateOnly);
      }
      if (c.userId) {
        const uKey = `u_${c.userId}`;
        if (!porAluno.has(uKey)) porAluno.set(uKey, new Set());
        porAluno.get(uKey)!.add(dateOnly);
      }
    });

    return alunos.map((a) => {
      const extrasAId = porAluno.get(String(a.id));
      const extrasUId = a.usuarioId ? porAluno.get(String(a.usuarioId)) : null;
      const extrasUserKey = a.usuarioId ? porAluno.get(`u_${a.usuarioId}`) : null;
      const extrasUserIdKey = a.userId ? porAluno.get(`u_${a.userId}`) : null;

      const combinedExtras = new Set<string>();
      if (extrasAId) extrasAId.forEach((d) => combinedExtras.add(d));
      if (extrasUId) extrasUId.forEach((d) => combinedExtras.add(d));
      if (extrasUserKey) extrasUserKey.forEach((d) => combinedExtras.add(d));
      if (extrasUserIdKey) extrasUserIdKey.forEach((d) => combinedExtras.add(d));

      if (combinedExtras.size === 0) return a;
      const merged = Array.from(new Set([...(a.checkins || []), ...Array.from(combinedExtras)]));
      return merged.length === (a.checkins || []).length ? a : { ...a, checkins: merged };
    });
  }, [alunos, checkinsConfirmados]);

  const [checkinSubTab, setCheckinSubTab] = useState<'competidores' | 'professores' | 'professorUriCruz' | 'locaisCheckin'>('competidores');

  const [alertQueue, setAlertQueue] = useState<FeedbackItem[]>([]);

  useEffect(() => {
    const customAlert = (msg: string) => {
      if (!msg) return;
      const item = classifyAlertMessage(String(msg));
      setAlertQueue((prev) => [...prev, item]);
    };
    window.alert = customAlert;

    // Subscrever ao feedbackManager global para feedbacks programáticos e confirmações
    const unsubscribe = feedbackManager.subscribe((item) => {
      setAlertQueue((prev) => [...prev, item]);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const [notificacoes, setNotificacoes] = useState<Notification[]>(() => safeStorageParse('arena_notificacoes', [
    {
      id: 'init-1',
      texto: 'Seja bem-vindo à Arena do Competidor! Aqui você acompanha seus treinos, graduações e notas das provas teóricas.',
      data: new Date().toLocaleString('pt-BR'),
      para: 'Enviar para todos',
      de: 'PROFESSOR YURI CRUZ',
    },
  ]));

  const [turmas, setTurmas] = useState<ClassUnit[]>(() => {
    const list = safeStorageParse<ClassUnit[]>('arena_turmas', INITIAL_TURMAS);
    const seen = new Set<string>();
    const cleanList: ClassUnit[] = [];
    for (const t of list) {
      if (!t || String(t.id).startsWith('sched-')) continue;
      const sig = getTurmaBusinessSignature({
        nome: t.nome,
        dias: t.dias || t.diaSemana,
        horario: t.horario,
      });
      if (sig && seen.has(sig)) continue;
      if (sig) seen.add(sig);
      cleanList.push({ ...t, professorNome: sanitizeProfName(t.professorNome) });
    }
    return cleanList;
  });

  const turmasRef = useRef(turmas);
  useEffect(() => { turmasRef.current = turmas; }, [turmas]);

  const [carouselFotos, setCarouselFotos] = useState<string[]>(() => safeStorageParse('arena_carousel', INITIAL_CAROUSEL_FOTOS));

  const [carouselPaginas, setCarouselPaginas] = useState<string[]>(() => safeStorageParse('arena_carousel_paginas', ['inicio']));

  useEffect(() => {
    try {
      localStorage.setItem('arena_carousel_paginas', JSON.stringify(carouselPaginas));
    } catch (e) {
      console.warn(e);
    }
  }, [carouselPaginas]);

  const [provasEnviadas, setProvasEnviadas] = useState<SentExam[]>(() => safeStorageParse('arena_provas', []));

  const [noticias, setNoticias] = useState<NewsItem[]>(() => safeStorageParse('arena_noticias', INITIAL_NEWS));

  const [videos, setVideos] = useState<VideoItem[]>(() => safeStorageParse('arena_videos', INITIAL_VIDEOS));

  const [liveStreams, setLiveStreams] = useState<LiveStreamItem[]>([]);
  const liveStreamsSyncInFlightRef = useRef(false);

  const [certificados, setCertificados] = useState<CertificateItem[]>(() => safeStorageParse('arena_certificados', []));

  const [logoApp, setLogoApp] = useState<string>(() => {
    const saved = localStorage.getItem('arena_logo');
    if (!saved || (!saved.startsWith('data:image/') && !saved.startsWith('http://') && !saved.startsWith('https://') && !saved.startsWith('blob:'))) {
      return '';
    }
    return saved;
  });

  const [aulasExperimentais, setAulasExperimentais] = useState<AulaExperimental[]>(() => 
    safeStorageParse('arena_aulas_experimentais', [])
  );

  useEffect(() => {
    try {
      localStorage.setItem('arena_aulas_experimentais', JSON.stringify(aulasExperimentais));
    } catch (e) {
      console.warn(e);
    }
    syncState('aulasExperimentais', aulasExperimentais);
  }, [aulasExperimentais]);

  // Auto-expire unconfirmed experimental class registrations & presence deadlines past 23:59 to "Justificado"
  useEffect(() => {
    const checkExpiredDeadlines = () => {
      const hojeStr = getSaoPauloDateInfo().dateStr;

      // Convert past unconfirmed 'Pendente' registrations to 'Justificado'
      setAulasExperimentais((prev) => {
        let changed = false;
        const updated = prev.map((aula) => {
          if (aula.status === 'Pendente' && aula.dataAula && aula.dataAula < hojeStr) {
            changed = true;
            return { ...aula, status: 'Justificado' as const };
          }
          return aula;
        });
        return changed ? updated : prev;
      });
    };

    checkExpiredDeadlines();
    const interval = setInterval(checkExpiredDeadlines, 60000); // Check every minute
    return () => clearInterval(interval);
  }, []);

  const [trainingSchedules, setTrainingSchedules] = useState<TrainingSchedule[]>(() => {
    const saved = localStorage.getItem('arena_training_schedules');
    const parsed: TrainingSchedule[] = saved ? JSON.parse(saved) : [];
    return parsed.map((s) => ({
      ...s,
      professorNome: sanitizeProfName(s.professorNome),
    }));
  });

  // Note: turmas are managed independently in the relational database (schema.turmas)
  // and must never be clobbered by trainingSchedules mapping.

  const [themeKey, setThemeKey] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('arena_theme_key') || localStorage.getItem('themeKey') || '';
    }
    return '';
  });

  const [headerLogoError, setHeaderLogoError] = useState(false);
  const [hydrationLogoError, setHydrationLogoError] = useState(false);

  useEffect(() => {
    setHeaderLogoError(false);
    setHydrationLogoError(false);
  }, [logoApp, themeKey]);

  const getHeaderLogoSrc = (theme: string) => {
    return resolveThemeLogoSrc(theme, logoApp);
  };

  const getHeaderLogoContainerStyle = (theme: string) => {
    if (theme && theme.startsWith('#')) {
      const isLight = isColorVeryLight(theme);
      return isLight
        ? 'border-neutral-200 shadow-neutral-200/10'
        : 'border-white/20 shadow-lg';
    }
    switch (theme) {
      case 'blue':
        return 'bg-gradient-to-br from-blue-500 to-indigo-600 border-blue-400/20 shadow-blue-500/10';
      case 'emerald':
        return 'bg-gradient-to-br from-emerald-500 to-teal-600 border-emerald-400/20 shadow-emerald-500/10';
      case 'purple':
        return 'bg-gradient-to-br from-purple-500 to-fuchsia-600 border-purple-400/20 shadow-purple-500/10';
      case 'red':
        return 'bg-gradient-to-br from-red-500 to-rose-600 border-red-400/20 shadow-red-500/10';
      case 'yellow':
        return 'bg-gradient-to-br from-yellow-500 to-amber-600 border-yellow-400/20 shadow-yellow-500/10';
      case 'cyan':
        return 'bg-gradient-to-br from-cyan-500 to-blue-600 border-cyan-400/20 shadow-cyan-500/10';
      case 'rose':
        return 'bg-gradient-to-br from-rose-500 to-pink-600 border-rose-400/20 shadow-rose-500/10';
      case 'fuchsia':
        return 'bg-gradient-to-br from-fuchsia-500 to-purple-600 border-fuchsia-400/20 shadow-fuchsia-500/10';
      case 'lime':
        return 'bg-gradient-to-br from-lime-500 to-emerald-600 border-lime-400/20 shadow-lime-500/10';
      case 'white':
        return 'bg-white border-neutral-200 shadow-neutral-200/10';
      case 'orange':
      default:
        return 'bg-gradient-to-br from-orange-500 to-red-600 border-orange-400/20 shadow-orange-500/10';
    }
  };

  const [currentModule, setCurrentModule] = useState<'arena' | 'confronto'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const path = window.location.pathname;
        if (path.startsWith('/campeonato/') || path.startsWith('/confronto/') || path.startsWith('/evento/')) {
          return 'confronto';
        }
        const params = new URLSearchParams(window.location.search);
        if (
          params.get('campeonato') ||
          params.get('campeonatoId') ||
          params.get('c') ||
          params.get('evento') ||
          params.get('module') === 'confronto'
        ) {
          return 'confronto';
        }
      } catch (e) {
        console.warn('Notice checking URL for initial module:', e);
      }
    }
    return 'arena';
  });

  const [sharedCampeonatoId, setSharedCampeonatoId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const path = window.location.pathname;
        if (path.startsWith('/campeonato/')) {
          const raw = decodeURIComponent(path.replace('/campeonato/', ''));
          const id = raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
          if (id) return id;
        }
        if (path.startsWith('/evento/')) {
          const raw = decodeURIComponent(path.replace('/evento/', ''));
          const id = raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
          if (id) return id;
        }
        if (path.startsWith('/confronto/')) {
          const raw = decodeURIComponent(path.replace('/confronto/', ''));
          const id = raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
          if (id) return id;
        }
        const params = new URLSearchParams(window.location.search);
        const p = params.get('campeonato') || params.get('campeonatoId') || params.get('c') || params.get('evento');
        if (p) return p.trim();
      } catch (e) {
        console.warn('Notice checking URL for initial shared championship:', e);
      }
    }
    return null;
  });

  const [confrontoInscricoes, setConfrontoInscricoes] = useState<any[]>(() => safeStorageParse('arena_confronto_inscricoes', []));

  const [confrontoManutencao, setConfrontoManutencao] = useState<boolean>(() => {
    const saved = localStorage.getItem('arena_confronto_manutencao');
    return saved === 'true';
  });

  // Campeonatos são carregados exclusivamente do registro canônico no D1.
  // Não reutilizar cache local: ele podia ressuscitar eventos de demonstração já removidos.
  const [confrontoCampeonatos, setConfrontoCampeonatos] = useState<any[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem('arena_confronto_inscricoes', JSON.stringify(confrontoInscricoes));
    } catch (e) {
      console.warn(e);
    }
  }, [confrontoInscricoes]);

  useEffect(() => {
    try {
      localStorage.setItem('arena_confronto_manutencao', String(confrontoManutencao));
    } catch (e) {
      console.warn(e);
    }
    syncState('confrontoManutencao', confrontoManutencao);
  }, [confrontoManutencao]);

  useEffect(() => {
    try {
      localStorage.removeItem('arena_confronto_campeonatos');
    } catch (e) {
      console.warn('Não foi possível limpar cache antigo de campeonatos:', e);
    }
  }, []);

  const [publicidadePosicao, setPublicidadePosicao] = useState<'topo' | 'meio' | 'fim'>(() => {
    return (localStorage.getItem('arena_publicidade_posicao') as 'topo' | 'meio' | 'fim') || 'topo';
  });

  useEffect(() => {
    try {
      localStorage.setItem('arena_publicidade_posicao', publicidadePosicao);
    } catch (e) {
      console.warn(e);
    }
    syncState('publicidadePosicao', publicidadePosicao);
  }, [publicidadePosicao]);

  const [publicidades, setPublicidades] = useState<PublicidadeItem[]>(() => safeStorageParse('arena_publicidades', []));
  const [exibirPublicidadeAdmin, setExibirPublicidadeAdmin] = useState<boolean>(() => safeStorageParse('arena_exibirPublicidadeAdmin', true));

  useEffect(() => {
    try {
      localStorage.setItem('arena_exibirPublicidadeAdmin', JSON.stringify(exibirPublicidadeAdmin));
    } catch (e) {
      console.warn(e);
    }
    syncState('exibirPublicidadeAdmin', exibirPublicidadeAdmin);
  }, [exibirPublicidadeAdmin]);

  const handleToggleExibirPublicidadeAdmin = async (newVal: boolean) => {
    const prevVal = exibirPublicidadeAdmin;
    setExibirPublicidadeAdmin(newVal);
    try {
      localStorage.setItem('arena_exibirPublicidadeAdmin', JSON.stringify(newVal));
    } catch (e) {
      console.warn(e);
    }

    try {
      const res = await fetch('/api/update-state', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ key: 'exibirPublicidadeAdmin', data: newVal }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      console.error('Failed to update exibirPublicidadeAdmin in Cloud SQL:', err);
      setExibirPublicidadeAdmin(prevVal);
      try {
        localStorage.setItem('arena_exibirPublicidadeAdmin', JSON.stringify(prevVal));
      } catch (e) {}
      alert('⚠️ Falha ao salvar a configuração de visualização no servidor. O estado foi revertido.');
    }
  };

  const [justificativasFaltas, setJustificativasFaltas] = useState<JustificativaFalta[]>(() => safeStorageParse('arena_justificativasFaltas', []));

  const [recuperacoesSenha, setRecuperacoesSenha] = useState<RecuperacaoSenha[]>(() => safeStorageParse('arena_recuperacoes_senha', []));

  // Master Plan Structural States
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => safeStorageParse('arena_audit_logs', []));

  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>(() => safeStorageParse('arena_health_records', []));

  const [antiEvasionAlerts, setAntiEvasionAlerts] = useState<AntiEvasionAlert[]>(() => safeStorageParse('arena_anti_evasion_alerts', []));

  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>(() => safeStorageParse('arena_timeline_events', []));

  const [teacherAiAnalyses, setTeacherAiAnalyses] = useState<TeacherAiAnalysis[]>(() => safeStorageParse('arena_teacher_ai_analyses', []));

  const [studentGoals, setStudentGoals] = useState<StudentGoal[]>(() => safeStorageParse('arena_student_goals', []));

  const [studentAchievements, setStudentAchievements] = useState<StudentAchievement[]>(() => safeStorageParse('arena_student_achievements', []));

  const [crmInteractions, setCrmInteractions] = useState<CrmInteraction[]>(() => safeStorageParse('arena_crm_interactions', []));

  const [digitalContracts, setDigitalContracts] = useState<DigitalContract[]>(() => safeStorageParse('arena_digital_contracts', []));

  const [userDigitalDocuments, setUserDigitalDocuments] = useState<UserDigitalDocument[]>(() => safeStorageParse('arena_user_digital_documents', []));

  const [backupRecords, setBackupRecords] = useState<BackupRecord[]>(() => safeStorageParse('arena_backup_records', []));

  const [contratosOficiais, setContratosOficiais] = useState<OfficialContract[]>(() => {
    const parsed = safeStorageParse<OfficialContract[]>('arena_contratos_oficiais', CONTRATOS_INICIAIS);
    return mergeOfficialContracts(parsed);
  });

  const [contratoAceites, setContratoAceites] = useState<ContractAcceptanceRecord[]>(() => {
    const saved = localStorage.getItem('arena_contrato_aceites') || localStorage.getItem('contratoAceites');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
    }
    return [];
  });

  const [mensalidades, setMensalidades] = useState<MensalidadeAluno[]>(() => safeStorageParse('arena_mensalidades', []));

  useEffect(() => {
    try {
      localStorage.setItem('arena_mensalidades', JSON.stringify(mensalidades));
    } catch (e) {
      console.warn(e);
    }
  }, [mensalidades]);

  // --- BLOCO 1: COMUNICAÇÃO, CAMPANHAS, RENOVAÇÃO & RETENÇÃO STATES ---
  const [campanhas, setCampanhas] = useState<Campaign[]>(() => safeStorageParse('arena_campanhas', []));
  useEffect(() => {
    try {
      localStorage.setItem('arena_campanhas', JSON.stringify(campanhas));
    } catch (e) {
      console.warn(e);
    }
    syncState('campanhas', campanhas);
  }, [campanhas]);

  const [messageTemplates, setMessageTemplates] = useState<MessageTemplate[]>(() => safeStorageParse('arena_message_templates', []));
  useEffect(() => {
    try {
      localStorage.setItem('arena_message_templates', JSON.stringify(messageTemplates));
    } catch (e) {
      console.warn(e);
    }
    syncState('messageTemplates', messageTemplates);
  }, [messageTemplates]);

  const [registrosRenovacao, setRegistrosRenovacao] = useState<RenewalRecord[]>(() => safeStorageParse('arena_registros_renovacao', []));
  useEffect(() => {
    try {
      localStorage.setItem('arena_registros_renovacao', JSON.stringify(registrosRenovacao));
    } catch (e) {
      console.warn(e);
    }
    syncState('registrosRenovacao', registrosRenovacao);
  }, [registrosRenovacao]);

  const [registrosRetencao, setRegistrosRetencao] = useState<RetentionRecord[]>(() => safeStorageParse('arena_registros_retencao', []));
  useEffect(() => {
    try {
      localStorage.setItem('arena_registros_retencao', JSON.stringify(registrosRetencao));
    } catch (e) {
      console.warn(e);
    }
    syncState('registrosRetencao', registrosRetencao);
  }, [registrosRetencao]);

  const handleSaveCampanha = (campanha: Campaign) => {
    setCampanhas((prev) => {
      const idx = prev.findIndex((c) => c.id === campanha.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = campanha;
        return copy;
      }
      return [campanha, ...prev];
    });
  };

  const handleSaveTemplate = (template: MessageTemplate) => {
    setMessageTemplates((prev) => {
      const idx = prev.findIndex((t) => t.id === template.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = template;
        return copy;
      }
      return [template, ...prev];
    });
  };

  const handleSaveRegistroRenovacao = (registro: RenewalRecord) => {
    setRegistrosRenovacao((prev) => {
      const idx = prev.findIndex((r) => r.id === registro.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = registro;
        return copy;
      }
      return [registro, ...prev];
    });
  };

  const handleSaveRegistroRetencao = (registro: RetentionRecord) => {
    setRegistrosRetencao((prev) => {
      const idx = prev.findIndex((r) => r.id === registro.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = registro;
        return copy;
      }
      return [registro, ...prev];
    });
  };

  // --- BLOCO 2: OPERAÇÃO + PRODUTIVIDADE STATES & PERSISTENCE ---
  const [showGlobalSearchModal, setShowGlobalSearchModal] = useState<boolean>(false);
  const isAbsenceBlockActiveRef = useRef(false);
  const handlePendingAbsenceBlockChange = useCallback((blocked: boolean) => {
    isAbsenceBlockActiveRef.current = blocked;
  }, []);

  const [studentDocuments, setStudentDocuments] = useState<StudentDocumentItem[]>(() => {
    const raw = safeStorageParse('arena_student_documents', []);
    return sanitizeDocumentsForStorage(raw);
  });

  // Automatically migrate any legacy Base64 files to server storage in background
  useEffect(() => {
    if (studentDocuments.length > 0) {
      const hasBase64 = studentDocuments.some(
        (d) =>
          (typeof d.arquivoUrl === 'string' && d.arquivoUrl.startsWith('data:')) ||
          (Array.isArray(d.historico) && d.historico.some((h) => typeof h.arquivoUrl === 'string' && h.arquivoUrl.startsWith('data:')))
      );
      if (hasBase64) {
        migrateLegacyDocuments(studentDocuments).then((migrated) => {
          const hasChanged = migrated.some((m, idx) => m.arquivoUrl !== studentDocuments[idx]?.arquivoUrl);
          if (hasChanged) {
            setStudentDocuments(migrated);
          }
        });
      }
    }
  }, []);

  useEffect(() => {
    try {
      // Strips large Base64 so localStorage NEVER throws QuotaExceededError
      const safeLocalDocs = sanitizeDocumentsForStorage(studentDocuments);
      localStorage.setItem('arena_student_documents', JSON.stringify(safeLocalDocs));
    } catch (e) {
      console.warn('[Storage Quota Safety] Notice persisting arena_student_documents:', e);
    }
    syncState('studentDocuments', studentDocuments);
  }, [studentDocuments]);

  const [operationalTasks, setOperationalTasks] = useState<OperationalTask[]>(() =>
    safeStorageParse('arena_operational_tasks', [])
  );
  useEffect(() => {
    try {
      localStorage.setItem('arena_operational_tasks', JSON.stringify(operationalTasks));
    } catch (e) {
      console.warn(e);
    }
    syncState('operationalTasks', operationalTasks);
  }, [operationalTasks]);

  const [customCalendarEvents, setCustomCalendarEvents] = useState<CalendarEventItem[]>(() =>
    safeStorageParse('arena_calendar_events', [])
  );
  useEffect(() => {
    try {
      localStorage.setItem('arena_calendar_events', JSON.stringify(customCalendarEvents));
    } catch (e) {
      console.warn(e);
    }
    syncState('customCalendarEvents', customCalendarEvents);
  }, [customCalendarEvents]);

  const [aulasCanceladas, setAulasCanceladas] = useState<AulaCancelada[]>(() =>
    getAulasCanceladasStorage()
  );

  const recessoGlobalAtivoHoje = useMemo(() => {
    const hoje = getSaoPauloDateInfo().dateStr;
    return aulasCanceladas.find((item) => {
      if (item.status === 'revertida') return false;
      const global = String(item.turmaId || '').trim() === '*' ||
        String(item.turmaNome || '').trim().toLowerCase() === 'todas as turmas';
      const motivo = String(item.motivo || '').toLowerCase();
      const isRecesso = motivo.includes('recesso geral') || String(item.id || '').startsWith('recesso-geral');
      const inicio = String(item.data || '');
      const fim = String(item.dataFim || item.data || '');
      return global && isRecesso && hoje >= inicio && hoje <= fim;
    }) || null;
  }, [aulasCanceladas]);

  const recessoGlobalParaData = (dataStr?: string) => {
    if (!dataStr) return null;
    const dataAlvo = String(dataStr).slice(0, 10);
    // A proteção do recesso é global: não depende da turma vinculada ao registro.
    return aulasCanceladas.find((item) => {
      if (item.status === 'revertida') return false;
      const global = String(item.turmaId || '').trim() === '*' ||
        String(item.turmaNome || '').trim().toLowerCase() === 'todas as turmas';
      const motivo = String(item.motivo || '').toLowerCase();
      const isRecesso = motivo.includes('recesso geral') || String(item.id || '').startsWith('recesso-geral');
      const inicio = String(item.data || '').slice(0, 10);
      const fim = String(item.dataFim || item.data || '').slice(0, 10);
      return global && isRecesso && dataAlvo >= inicio && dataAlvo <= fim;
    }) || null;
  };

  const bloquearRegistroDuranteRecesso = (dataStr: string | undefined, operacao: string) => {
    const recesso = recessoGlobalParaData(dataStr);
    if (!recesso) return false;
    const formato = (data: string) => new Date(`${data}T12:00:00`).toLocaleDateString('pt-BR');
    const fim = String(recesso.dataFim || recesso.data || '');
    alert(
      `A Arena do Competidor está em recesso de ${formato(String(recesso.data))} até ${formato(fim)}. Durante esse período, ${operacao} não é permitido e não será contabilizado.`
    );
    return true;
  };
  useEffect(() => {
    setAulasCanceladasStorage(aulasCanceladas);
    syncState('aulasCanceladas', aulasCanceladas);
  }, [aulasCanceladas]);

  const handleSaveAulaCancelada = (cancelada: AulaCancelada) => {
    setAulasCanceladas((prev) => [cancelada, ...prev.filter((a) => a.id !== cancelada.id)]);
  };

  const handleRevertAulaCancelada = (id: string) => {
    setAulasCanceladas((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: 'revertida', revertidoEm: new Date().toISOString() } : a))
    );
  };

  // Atualiza o calendário global somente depois da confirmação do backend.
  const handleUpdateAulasCanceladas = async (next: AulaCancelada[]) => {
    if (!usuarioLogado || usuarioLogado.tipo !== 'admin') {
      throw new Error('Somente o administrador pode alterar o calendário de recesso.');
    }

    const isGlobalRecesso = (item: AulaCancelada) => {
      const global = String(item.turmaId || '').trim() === '*' ||
        String(item.turmaNome || '').trim().toLowerCase() === 'todas as turmas';
      const motivo = String(item.motivo || '').toLowerCase();
      return global && (motivo.includes('recesso geral') || String(item.id || '').startsWith('recesso-geral'));
    };

    const cleanValue = JSON.parse(JSON.stringify(next)) as AulaCancelada[];
    const nextIds = new Set(cleanValue.map((item) => String(item.id)));
    const now = new Date().toISOString();

    // Registros legados removidos da lista visual ficam preservados como histórico revertido.
    const legacyItemsReverted = aulasCanceladas
      .filter((item) => isGlobalRecesso(item) && !nextIds.has(String(item.id)))
      .map((item) => ({
        ...item,
        status: 'revertida' as const,
        revertidoEm: now,
        revertidoPorId: String(usuarioLogado.id),
        revertidoPorNome: usuarioLogado.nome || 'Administração',
      }));

    const mergedValue = [
      ...cleanValue,
      ...legacyItemsReverted,
    ];
    const serialized = JSON.parse(JSON.stringify(mergedValue)) as AulaCancelada[];

    const response = await fetch('/api/update-state', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ key: 'aulasCanceladas', data: serialized }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success === false) {
      throw new Error(result?.error || result?.message || 'O servidor não confirmou a gravação do recesso.');
    }

    // Espelhar somente ciclos globais de recesso na tabela própria, que também alimenta o estado server-side.
    const oldById = new Map(aulasCanceladas.map((item) => [String(item.id), item]));
    const changedGlobalRecesses = serialized.filter((item) => {
      if (!isGlobalRecesso(item)) return false;
      const old = oldById.get(String(item.id));
      return !old || stableStringify(old) !== stableStringify(item);
    });

    for (const item of changedGlobalRecesses) {
      const saveResponse = await fetch('/api/cloudsql/aulas-canceladas/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(item),
      });
      const saveResult = await saveResponse.json().catch(() => null);
      if (!saveResponse.ok || saveResult?.success === false) {
        throw new Error(saveResult?.error || saveResult?.message || 'Não foi possível sincronizar o ciclo de recesso na tabela de aulas canceladas.');
      }
    }

    const valueStr = stableStringify(serialized);
    lastSyncedValueRef.current.aulasCanceladas = valueStr;
    lastLocalUpdateRef.current.aulasCanceladas = Date.now();
    setAulasCanceladasStorage(serialized);
    setAulasCanceladas(serialized);
  };

  // Global Keyboard Shortcut: Ctrl+K or Cmd+K to open Global Search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAbsenceBlockActiveRef.current) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setShowGlobalSearchModal((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSaveDocument = (doc: StudentDocumentItem) => {
    if (!doc || !doc.id) return;
    saveDocumentToServer(doc).catch((err) => {
      console.warn('[Doc Save] Server save notice:', err);
    });
    setStudentDocuments((prev) => {
      const idx = prev.findIndex((d) => d.id === doc.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = doc;
        return copy;
      }
      return [doc, ...prev];
    });
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!docId) return;

    // Se for um certificado integrado à Central de Documentos (ex: cert-123456)
    if (docId.startsWith('cert-')) {
      const certIdNum = Number(docId.replace(/^cert-/, ''));
      if (!isNaN(certIdNum)) {
        await handleRemoverCertificado(certIdNum);
        return;
      }
    }

    // 1. Immediately delete from backend Cloud SQL database and file storage
    try {
      await deleteDocumentFromServer(docId);
    } catch (err) {
      console.warn('[Doc Delete] Server deletion notice:', err);
    }

    // 2. Update local state and storage
    setStudentDocuments((prev) => {
      const updated = prev.filter((d) => d.id !== docId);
      try {
        const safeLocalDocs = sanitizeDocumentsForStorage(updated);
        localStorage.setItem('arena_student_documents', JSON.stringify(safeLocalDocs));
      } catch (e) {
        console.warn(e);
      }
      syncState('studentDocuments', updated);
      return updated;
    });
  };

  const handleApproveDocument = (docId: string, aprovadoPor: string) => {
    setStudentDocuments((prev) => {
      const updated = prev.map((d) => {
        if (d.id === docId) {
          const item: StudentDocumentItem = {
            ...d,
            status: 'aprovado' as const,
            aprovadoPor,
            dataAprovacao: new Date().toLocaleDateString('pt-BR'),
          };
          saveDocumentToServer(item).catch(() => {});
          return item;
        }
        return d;
      });
      return updated;
    });
  };

  const handleRejectDocument = (docId: string, motivo: string) => {
    setStudentDocuments((prev) => {
      const updated = prev.map((d) => {
        if (d.id === docId) {
          const item: StudentDocumentItem = {
            ...d,
            status: 'rejeitado' as const,
            motivoRejeicao: motivo,
          };
          saveDocumentToServer(item).catch(() => {});
          return item;
        }
        return d;
      });
      return updated;
    });
  };

  const handleRequestDocument = (alunoId: number, tipoDoc: string, categoria: any, obrigatorio: boolean) => {
    const student = alunos.find((a) => a.id === alunoId);
    const newDoc: StudentDocumentItem = {
      id: `doc_req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      alunoId,
      alunoNome: student?.nome || 'Aluno',
      titulo: tipoDoc,
      tipoDocumento: tipoDoc,
      tipo: tipoDoc,
      categoria,
      status: 'pendente',
      obrigatorio,
      dataUpload: new Date().toLocaleDateString('pt-BR'),
      observacoes: 'Solicitado pela coordenação da academia',
    };
    saveDocumentToServer(newDoc).catch(() => {});
    setStudentDocuments((prev) => [newDoc, ...prev]);

    if (student) {
      const newNotif: Notification = {
        id: `notif-doc-${Date.now()}`,
        texto: `📄 Documento solicitado pela administração: ${tipoDoc}. Favor providenciar o envio na secretaria/app.`,
        data: getSaoPauloDateInfo().dateStr,
        para: student.nome,
        de: usuarioLogado?.nome || 'Administrador',
      };
      setNotificacoes((prev) => [newNotif, ...prev]);
    }
  };

  const handleSaveTask = (task: OperationalTask) => {
    setOperationalTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === task.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = task;
        return copy;
      }
      return [task, ...prev];
    });
  };

  const handleDeleteTask = (taskId: string) => {
    setOperationalTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  const handleToggleTaskStatus = (taskId: string) => {
    setOperationalTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const nextStatus = t.status === 'concluida' ? 'pendente' : 'concluida';
          return {
            ...t,
            status: nextStatus,
            dataConclusao: nextStatus === 'concluida' ? new Date().toLocaleDateString('pt-BR') : undefined,
          };
        }
        return t;
      })
    );
  };

  const handleSaveCustomCalendarEvent = (event: CalendarEventItem) => {
    setCustomCalendarEvents((prev) => {
      const idx = prev.findIndex((e) => e.id === event.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = event;
        return copy;
      }
      return [event, ...prev];
    });
  };

  const handleDeleteCustomCalendarEvent = (eventId: string) => {
    setCustomCalendarEvents((prev) => prev.filter((e) => e.id !== eventId));
  };

  // Financial REST handlers
  const handleSaveMensalidade = async (m: Partial<MensalidadeAluno>): Promise<MensalidadeAluno | null> => {
    try {
      const res = await fetch('/api/cloudsql/mensalidades/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ mensalidade: m }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao salvar mensalidade');
      }
      const saved: MensalidadeAluno = data.mensalidade;
      setMensalidades((prev) => {
        const idx = prev.findIndex((item) => item.id === saved.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        }
        return [saved, ...prev];
      });
      return saved;
    } catch (err: any) {
      console.error('Error saving mensalidade:', err);
      alert(`⚠️ ${err.message || 'Falha ao salvar mensalidade no Neon PostgreSQL'}`);
      return null;
    }
  };

  const handleExcluirMensalidade = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/cloudsql/mensalidades/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Erro ao excluir mensalidade');
      }
      setMensalidades((prev) => prev.filter((m) => m.id !== id));
      return true;
    } catch (err: any) {
      console.error('Error deleting mensalidade:', err);
      alert(`⚠️ ${err.message || 'Falha ao excluir mensalidade no Neon PostgreSQL'}`);
      return false;
    }
  };

  const handlePagarMensalidade = async (id: string, details: { metodoPagamento?: string; transactionId?: string; pixTxid?: string; observacao?: string }) => {
    try {
      const res = await fetch(`/api/cloudsql/mensalidades/${id}/pagamento`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(details),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao registrar pagamento');
      }
      const updated: MensalidadeAluno = data.mensalidade;
      setMensalidades((prev) => prev.map((m) => (m.id === id ? updated : m)));
      return updated;
    } catch (err: any) {
      console.error('Error recording payment:', err);
      alert(`⚠️ ${err.message || 'Falha ao registrar pagamento no Neon PostgreSQL'}`);
      return null;
    }
  };

  const handleCancelarMensalidade = async (id: string, observacao?: string) => {
    try {
      const res = await fetch(`/api/cloudsql/mensalidades/${id}/cancelar`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ observacao }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao cancelar mensalidade');
      }
      const updated: MensalidadeAluno = data.mensalidade;
      setMensalidades((prev) => prev.map((m) => (m.id === id ? updated : m)));
      return updated;
    } catch (err: any) {
      console.error('Error canceling mensalidade:', err);
      alert(`⚠️ ${err.message || 'Falha ao cancelar mensalidade no Neon PostgreSQL'}`);
      return null;
    }
  };

  const handleEstornarMensalidade = async (id: string, observacao?: string) => {
    try {
      const res = await fetch(`/api/cloudsql/mensalidades/${id}/estornar`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ observacao }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao estornar mensalidade');
      }
      const updated: MensalidadeAluno = data.mensalidade;
      setMensalidades((prev) => prev.map((m) => (m.id === id ? updated : m)));
      return updated;
    } catch (err: any) {
      console.error('Error refunding mensalidade:', err);
      alert(`⚠️ ${err.message || 'Falha ao estornar mensalidade no Neon PostgreSQL'}`);
      return null;
    }
  };

  useEffect(() => {
    syncState('contratosOficiais', contratosOficiais);
  }, [contratosOficiais]);

  const handleSaveContract = (updated: OfficialContract) => {
    setContratosOficiais(prev => prev.map(c => c.id === updated.id ? updated : c));
  };

  const handlePublishContractVersion = async (contractId: string, novaVersao: string, descricaoAlteracoes: string) => {
    const currentDoc = contratosOficiais.find(c => c.id === contractId);
    if (!currentDoc) return;

    // Calcula hash SHA-256 criptográfico real para a nova versão
    const updatedDraft = {
      ...currentDoc,
      versao: novaVersao,
      dataAtualizacao: new Date().toLocaleDateString('pt-BR'),
    };
    const novoHash = await computeCanonicalHashAsync(updatedDraft);

    setContratosOficiais(prev => prev.map(c => {
      if (c.id === contractId) {
        const hist = c.historicoVersoes || [];
        const newHist = [
          {
            versao: novaVersao,
            data: new Date().toLocaleDateString('pt-BR'),
            responsavel: usuarioLogado?.nome || 'Administrador',
            hash: novoHash,
            descricaoAlteracoes: descricaoAlteracoes || 'Atualização contratual de rotina.',
          },
          ...hist
        ];
        return {
          ...c,
          versao: novaVersao,
          hashSHA256: novoHash,
          status: 'publicado' as const,
          dataAtualizacao: new Date().toLocaleDateString('pt-BR'),
          historicoVersoes: newHist
        };
      }
      return c;
    }));
  };

  const handleRegisterContractAcceptance = async (record: Omit<ContractAcceptanceRecord, 'id'>) => {
    const token = (usuarioLogado as any)?.token || (typeof localStorage !== 'undefined' ? localStorage.getItem('arena_auth_token') : null);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    const subjectId = record.subjectUserId || record.userId || record.usuarioId || (usuarioLogado ? usuarioLogado.id : '0');
    const response = await fetch('/api/cloudsql/contracts/accept', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        documentoId: record.documentoId || (record as any).contratoId,
        subjectUserId: subjectId,
        subjectNome: record.subjectNome || record.usuarioNome || usuarioLogado?.nome || '',
        subjectCpf: record.subjectCpf || record.usuarioCpf || usuarioLogado?.cpf || '',
        actorUserId: record.actorUserId !== undefined ? record.actorUserId : (usuarioLogado ? usuarioLogado.id : null),
        actorNome: record.actorNome || (usuarioLogado ? usuarioLogado.nome : (record.subjectNome || record.usuarioNome)),
        actorCpf: record.actorCpf || (usuarioLogado ? usuarioLogado.cpf : (record.subjectCpf || record.usuarioCpf)),
        legalRepresentativeUserId: record.legalRepresentativeUserId || null,
        legalRepresentativeNome: record.legalRepresentativeNome || null,
        legalRepresentativeCpf: record.legalRepresentativeCpf || null,
        representanteRelacao: record.representanteRelacao || 'proprio_titular',
        versaoSolicitada: record.versao,
        origem: record.origem || 'plataforma',
        termoAceito: true,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      const errorMsg = errData.error || `Erro HTTP ${response.status} ao registrar aceite no servidor`;
      console.error('[App] Erro na confirmação oficial do aceite:', errorMsg);
      throw new Error(errorMsg);
    }

    const data = await response.json();
    if (data.success && data.record) {
      setContratoAceites(prev => {
        const exists = prev.some(a => a.id === data.record.id || (a.documentoId === data.record.documentoId && a.versao === data.record.versao && String(a.subjectUserId || a.usuarioId || a.userId) === String(data.record.subjectUserId)));
        if (exists) {
          return prev.map(a => (a.id === data.record.id || (a.documentoId === data.record.documentoId && a.versao === data.record.versao && String(a.subjectUserId || a.usuarioId || a.userId) === String(data.record.subjectUserId))) ? data.record : a);
        }
        return [data.record, ...prev];
      });
      return data.record;
    } else {
      const errMsg = data.error || 'Falha ao registrar aceite no servidor oficial';
      console.error('[App] Aceite não confirmado pelo backend:', errMsg);
      throw new Error(errMsg);
    }
  };

  // --- STATE PERSISTENCE TRIGGER (CLOUD SQL) ---
  useEffect(() => {
    syncState('recuperacoesSenha', recuperacoesSenha);
  }, [recuperacoesSenha]);

  useEffect(() => {
    syncState('auditLogs', auditLogs);
  }, [auditLogs]);

  useEffect(() => {
    syncState('healthRecords', healthRecords);
  }, [healthRecords]);

  useEffect(() => {
    syncState('antiEvasionAlerts', antiEvasionAlerts);
  }, [antiEvasionAlerts]);

  useEffect(() => {
    syncState('timelineEvents', timelineEvents);
  }, [timelineEvents]);

  useEffect(() => {
    syncState('teacherAiAnalyses', teacherAiAnalyses);
  }, [teacherAiAnalyses]);

  useEffect(() => {
    syncState('studentGoals', studentGoals);
  }, [studentGoals]);

  useEffect(() => {
    syncState('studentAchievements', studentAchievements);
  }, [studentAchievements]);

  useEffect(() => {
    syncState('crmInteractions', crmInteractions);
  }, [crmInteractions]);

  useEffect(() => {
    syncState('digitalContracts', digitalContracts);
  }, [digitalContracts]);

  useEffect(() => {
    syncState('userDigitalDocuments', userDigitalDocuments);
  }, [userDigitalDocuments]);

  useEffect(() => {
    syncState('backupRecords', backupRecords);
  }, [backupRecords]);

  useEffect(() => {
    syncState('publicidades', publicidades);
  }, [publicidades]);

  useEffect(() => {
    syncState('justificativasFaltas', justificativasFaltas);
  }, [justificativasFaltas]);

  useEffect(() => {
    syncState('logoApp', logoApp);
  }, [logoApp]);

  useEffect(() => {
    syncState('trainingSchedules', trainingSchedules);
  }, [trainingSchedules]);

  useEffect(() => {
    if (!themeKey) return;
    try {
      localStorage.setItem('arena_theme_key', themeKey);
      localStorage.setItem('themeKey', themeKey);
    } catch (e) {
      console.warn(e);
    }
  }, [themeKey]);

  useEffect(() => {
    syncState('usuarios', usuarios);
  }, [usuarios]);

  useEffect(() => {
    syncState('alunos', alunos);
  }, [alunos]);

  useEffect(() => {
    syncState('professores', professores);
  }, [professores]);

  useEffect(() => {
    syncState('checkinsPendentes', checkinsPendentes);
  }, [checkinsPendentes]);

  useEffect(() => {
    syncState('checkinsConfirmados', checkinsConfirmados);
  }, [checkinsConfirmados]);

  useEffect(() => {
    syncState('professorCheckins', professorCheckins);
  }, [professorCheckins]);

  useEffect(() => {
    try {
      localStorage.setItem('arena_notificacoes', JSON.stringify(notificacoes));
    } catch (e) {
      console.warn('Erro ao salvar arena_notificacoes em localStorage:', e);
    }
    syncState('notificacoes', notificacoes);
  }, [notificacoes]);

  useEffect(() => {
    try {
      if (Array.isArray(turmas) && turmas.length > 0) {
        localStorage.setItem('arena_turmas', JSON.stringify(turmas));
      }
    } catch (e) {
      console.warn('Erro ao salvar arena_turmas em localStorage:', e);
    }
  }, [turmas]);

  useEffect(() => {
    syncState('carouselFotos', carouselFotos);
  }, [carouselFotos]);

  useEffect(() => {
    try {
      localStorage.setItem('arena_provas', JSON.stringify(provasEnviadas));
    } catch {}
  }, [provasEnviadas]);

  useEffect(() => {
    syncState('noticias', noticias);
  }, [noticias]);

  useEffect(() => {
    syncState('videos', videos);
  }, [videos]);

  // Live streams use the dedicated persistence endpoints; never send their
  // client snapshot through the generic migration route.


  useEffect(() => {
    syncState('certificados', certificados);
  }, [certificados]);

  // --- ACTIVE SESSION (LIGHTWEIGHT & RESILIENT) ---
  const [usuarioLogado, setUsuarioLogado] = useState<User | null>(() => {
    try {
      const stored = getStoredSessionUser();
      if (stored) {
        return ensureUserSchema(stored, [], []);
      }
    } catch (e) {
      console.warn('[Session Storage] Notice parsing session string:', e);
    }

    // Auto-login as Admin if opening a direct placar profile / display URL or cronômetro URL
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('placarProfile') ||
        params.get('placarTab') ||
        params.get('profile') ||
        params.get('cronoProfile') ||
        params.get('cronoTab') ||
        params.get('module') ||
        params.get('arena')
      ) {
        return ensureUserSchema({
          id: 349,
          nome: 'YURI CRUZ',
          email: 'admin@admin.com',
          tipo: 'admin',
          cpf: '00000000000',
        }, [], []);
      }
    } catch (e) {
      console.warn('Notice reading URL params:', e);
    }

    return null;
  });

  // A lista de transmissões vem do D1; o armazenamento local não pode ressuscitar lives antigas.
  useEffect(() => {
    let active = true;
    const refreshServerLiveStreams = async () => {
      if (liveStreamsSyncInFlightRef.current) return;
      try {
        const token = String(usuarioLogado?.token || '').trim();
        const headers: Record<string, string> = {};
        if (token.startsWith('acbjj.v1.')) headers.Authorization = `Bearer ${token}`;

        const url = `/api/cloudsql/live-streams?_t=${Date.now()}`;
        let response = await fetch(url, { headers, cache: 'no-store' });
        if (response.status === 401 && headers.Authorization) {
          response = await fetch(url, { cache: 'no-store' });
        }
        if (!response.ok) return;
        const payload = await response.json().catch(() => null);
        if (payload?.success !== true || !Array.isArray(payload.liveStreams)) return;
        if (!active || liveStreamsSyncInFlightRef.current) return;

        const serverStreams = payload.liveStreams as LiveStreamItem[];
        setLiveStreams(serverStreams);
        try {
          localStorage.setItem('arena_live_streams', JSON.stringify(serverStreams));
        } catch (storageError) {
          console.warn('Erro ao atualizar cache local das transmissões:', storageError);
        }
      } catch (error) {
        console.warn('Não foi possível sincronizar as transmissões com o servidor:', error);
      }
    };

    void refreshServerLiveStreams();
    const intervalId = window.setInterval(() => void refreshServerLiveStreams(), 15000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [usuarioLogado?.token, usuarioLogado?.uid, usuarioLogado?.tipo]);

  // Track the last persisted session token/identity to prevent duplicate writes and loops
  const lastPersistedSessionKeyRef = useRef<string | null>(null);

  // Persist session only on real identity/token/role changes (never on raw re-renders or photo/blobs)
  useEffect(() => {
    if (usuarioLogado) {
      const sanitized = sanitizeSessionUser(usuarioLogado);
      const sessionKey = sanitized ? `${sanitized.uid}:${sanitized.token}:${sanitized.tipo}:${sanitized.nome}:${sanitized.email}:${sanitized.aprovado}:${sanitized.cpf}` : '';
      if (lastPersistedSessionKeyRef.current !== sessionKey) {
        lastPersistedSessionKeyRef.current = sessionKey;
        persistSessionUser(usuarioLogado);
      }
    } else {
      if (lastPersistedSessionKeyRef.current !== null) {
        lastPersistedSessionKeyRef.current = null;
        persistSessionUser(null);
      }
    }
  }, [
    usuarioLogado?.id,
    usuarioLogado?.uid,
    usuarioLogado?.nome,
    usuarioLogado?.email,
    usuarioLogado?.tipo,
    usuarioLogado?.cpf,
    usuarioLogado?.aprovado,
    usuarioLogado?.token,
  ]);

  // Restore only sessions carrying a token issued and signed by the server.
  useEffect(() => {
    const restoreSessionIfNeeded = () => {
      try {
        const parsed = getStoredSessionUser() as User | null;
        if (parsed?.id && parsed.token?.startsWith('acbjj.v1.')) {
          setUsuarioLogado((prev) => {
            if (!prev || Number(prev.id) !== Number(parsed.id)) {
              if (parsed.tipo === 'admin' || (parsed.email === 'admin@admin.com' && (parsed.nome === 'Mestre Uri Cruz' || parsed.nome === 'YURI CRUZ' || parsed.nome === 'URI CRUZ'))) {
                if (!parsed.cpf) parsed.cpf = '00000000000';
              }
              return parsed;
            }
            return prev;
          });
        }
      } catch (e) {
        console.warn('Error restoring session on focus:', e);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (!document.hidden) restoreSessionIfNeeded();
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  // Keep active session user data seamlessly updated if usuarios data changes from sync
  useEffect(() => {
    if (!usuarioLogado) return;
    const matchingUser = usuarios.find((u) => Number(u.id) === Number(usuarioLogado.id));
    if (matchingUser) {
      const hasMeaningfulChange =
        matchingUser.nome !== usuarioLogado.nome ||
        matchingUser.email !== usuarioLogado.email ||
        matchingUser.tipo !== usuarioLogado.tipo ||
        matchingUser.aprovado !== usuarioLogado.aprovado ||
        matchingUser.cpf !== usuarioLogado.cpf ||
        matchingUser.faixa !== usuarioLogado.faixa ||
        matchingUser.turma !== usuarioLogado.turma ||
        matchingUser.fotoPerfil !== usuarioLogado.fotoPerfil ||
        matchingUser.status !== usuarioLogado.status;

      if (hasMeaningfulChange) {
        setUsuarioLogado((prev) => (prev ? { ...prev, ...matchingUser, token: prev.token || matchingUser.token } : matchingUser));
      }
    }
  }, [usuarios]);

  // If active user lacks a profile photo but a linked student entity has one, synchronize automatically
  useEffect(() => {
    if (!usuarioLogado || usuarioLogado.fotoPerfil) return;
    const isMasterAdmin =
      usuarioLogado.tipo === 'admin' ||
      usuarioLogado.id === MASTER_ADMIN_USER_ID ||
      isProtectedMasterAdminUser(usuarioLogado) ||
      (usuarioLogado.nome && (usuarioLogado.nome.toUpperCase().includes('YURI CRUZ') || usuarioLogado.nome.toUpperCase().includes('URI CRUZ')));

    const linkedStudent = alunos.find(
      (a) =>
        a.fotoPerfil &&
        ((a.usuarioId != null && Number(a.usuarioId) === Number(usuarioLogado.id)) ||
          Number(a.id) === Number(usuarioLogado.id) ||
          (usuarioLogado.uid && a.uid && String(a.uid) === String(usuarioLogado.uid)) ||
          (isMasterAdmin && (Number(a.id) === MASTER_ADMIN_USER_ID || (a.nome && (a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('URI CRUZ'))))))
    );

    if (linkedStudent?.fotoPerfil) {
      setUsuarioLogado((prev) => {
        if (!prev || prev.fotoPerfil) return prev;
        const updated = { ...prev, fotoPerfil: linkedStudent.fotoPerfil };
        persistSessionUser(updated);
        return updated;
      });
      setUsuarios((prev) =>
        prev.map((u) => (Number(u.id) === Number(usuarioLogado.id) && !u.fotoPerfil ? { ...u, fotoPerfil: linkedStudent.fotoPerfil } : u))
      );
    }
  }, [alunos, usuarioLogado?.id]);

  // --- UI CONTROLS ---
  const [activeAdminTab, setActiveAdminTab] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('placarProfile') ||
        params.get('placarTab') ||
        params.get('profile') ||
        params.get('cronoProfile') ||
        params.get('cronoTab') ||
        params.get('module') ||
        params.get('arena')
      ) {
        return 'placar';
      }
    } catch (e) {
      console.warn('Notice checking URL params for admin tab:', e);
    }
    return 'dashboard';
  });

  const [isAppFullscreen, setIsAppFullscreen] = useState<boolean>(() => !!document.fullscreenElement);

  // Quick Action Shortcuts Panel toggle on Dashboard (starts hidden on each login)
  const [showAdminShortcuts, setShowAdminShortcuts] = useState<boolean>(false);

  // Redirecionamento automático caso usuário não possua permissão de acesso à aba ativa
  useEffect(() => {
    // Alunos renderizam a área própria (AlunoArea), não a navegação administrativa.
    // Não validar a aba administrativa residual do estado global para esse perfil.
    if (!usuarioLogado || usuarioLogado.tipo === 'aluno') return;
    if (!canAccessModule(usuarioLogado, activeAdminTab)) {
      console.warn('[Security] Usuário ' + usuarioLogado.nome + ' (tipo: ' + usuarioLogado.tipo + ') não possui autorização para o módulo ' + "'" + activeAdminTab + "'" + '. Redirecionando ao dashboard.');
      setActiveAdminTab('dashboard');
    }
  }, [usuarioLogado?.tipo, usuarioLogado?.id, activeAdminTab]);

  useEffect(() => {
    setShowAdminShortcuts(false);
  }, [usuarioLogado?.id]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsAppFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
    };
  }, []);

  const isTerminalRoute = React.useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (
        params.get('mode') === 'terminal' ||
        params.get('terminal') === 'true' ||
        window.location.pathname === '/terminal-presenca'
      );
    } catch (e) {
      return false;
    }
  }, []);

  const isTelaoRoute = React.useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (
        params.get('mod') === 'telao' ||
        params.get('route') === 'telao' ||
        window.location.pathname === '/placar/telao'
      );
    } catch (e) {
      return false;
    }
  }, []);

  const isStandaloneTelao = React.useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (
        params.get('placarTab') === 'exibicao' ||
        params.get('cronoTab') === 'exibicao' ||
        params.get('standalone') === 'true'
      );
    } catch (e) {
      return false;
    }
  }, []);

  // Auto-redirect restricted tabs for Instrutor role
  useEffect(() => {
    if (usuarioLogado?.tipo === 'instrutor') {
      if (activeAdminTab === 'chat') {
        setActiveAdminTab('dashboard');
      }
    }
  }, [usuarioLogado, activeAdminTab]);
  const [provasSubTab, setProvasSubTab] = useState<'provas' | 'avaliacoes'>('provas');
  const [professoresSubTab, setProfessoresSubTab] = useState<'solicitacoes' | 'professores' | 'turmas' | 'cadastrados' | 'reset-requests'>('solicitacoes');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAdminBellNotificationsModal, setShowAdminBellNotificationsModal] = useState(false);
  const [recessoAvisoConfirmadoKey, setRecessoAvisoConfirmadoKey] = useState<string | null>(null);

  const [showInternalAiCentral, setShowInternalAiCentral] = useState(false);
  const [notifStateVersion, setNotifStateVersion] = useState(0);
  const [confirmDeleteNotifId, setConfirmDeleteNotifId] = useState<string | null>(null);
  const [showConfirmDeleteAllNotifs, setShowConfirmDeleteAllNotifs] = useState(false);
  const [showConfirmMarkAllRead, setShowConfirmMarkAllRead] = useState(false);
  useEffect(() => {
    setRecessoAvisoConfirmadoKey(null);
  }, [usuarioLogado?.id, usuarioLogado?.tipo]);

  const recessoAvisoKey = recessoGlobalAtivoHoje
    ? `${recessoGlobalAtivoHoje.id}:${recessoGlobalAtivoHoje.data}:${recessoGlobalAtivoHoje.dataFim || recessoGlobalAtivoHoje.data}`
    : '';
  const usuarioRecebeAvisoRecesso = ['aluno', 'professor', 'instrutor'].includes(
    String(usuarioLogado?.tipo || '').toLowerCase()
  );
  const mostrarAvisoRecesso = Boolean(
    isHydrated &&
    usuarioLogado &&
    usuarioRecebeAvisoRecesso &&
    recessoGlobalAtivoHoje &&
    recessoAvisoConfirmadoKey !== recessoAvisoKey
  );


  const adminUserKey = getUserKey(usuarioLogado);
  const scopedAdminNotifs = getUserScopedNotifications(notificacoes, usuarioLogado);
  const unreadAdminNotifCount = getUserUnreadCount(notificacoes, usuarioLogado);

  const isConfrontoAdmin = usuarioLogado && (
    usuarioLogado.email === 'admin@admin.com' ||
    usuarioLogado.tipo === 'admin' ||
    usuarioLogado.cpf?.replace(/\D/g, '') === '00000000000' ||
    usuarioLogado.cpf?.replace(/\D/g, '') === '12345678912'
  );

  // --- SEGURANÇA E VÍNCULO DE USUÁRIOS/ALUNOS (INVARIANTE: TODO USER ALUNO TEM FICHA EM ALUNOS) ---
  useEffect(() => {
    if (!hasInitialFetchedRef.current || !usuarios || usuarios.length === 0) return;
    
    setAlunos((prevAlunos) => {
      let modified = false;
      const nextAlunos = [...prevAlunos];

      // 1. Ajustar usuarioId e sincronizar campos em alunos existentes
      for (let i = 0; i < nextAlunos.length; i++) {
        const a = nextAlunos[i];
        let linkedUser = a.usuarioId != null ? usuarios.find((u) => Number(u.id) === Number(a.usuarioId)) : undefined;

        if (!linkedUser) {
          const match = usuarios.find((u) =>
            (u.email && a.email && u.email.toLowerCase().trim() === a.email.toLowerCase().trim() && !u.email.endsWith('@arena.com')) ||
            (u.cpf && a.cpf && u.cpf.replace(/\D/g, '') === a.cpf.replace(/\D/g, '') && u.cpf.replace(/\D/g, '').length === 11) ||
            (u.nome && a.nome && u.nome.toUpperCase().trim() === a.nome.toUpperCase().trim())
          );
          if (match) {
            linkedUser = match;
            if (Number(a.usuarioId) !== Number(match.id)) {
              modified = true;
              nextAlunos[i] = { ...a, usuarioId: Number(match.id) };
            }
          }
        }
      }

      // 2. Auto-healing: Para todo usuário com tipo === 'aluno', garantir que existe ficha em alunos
      for (const u of usuarios) {
        if (u.tipo === 'aluno') {
          const uId = u.id != null ? Number(u.id) : null;
          const uUid = u.uid ? String(u.uid) : '';
          const uCpfClean = u.cpf ? String(u.cpf).replace(/\D/g, '') : '';
          const uEmailClean = u.email ? String(u.email).trim().toLowerCase() : '';

          const studentExists = Boolean(findCanonicalStudentForUser(u, nextAlunos));

          if (!studentExists) {
            modified = true;
            const syntheticId = uId !== null ? uId : (Math.max(...nextAlunos.map((a) => Number(a.id) || 0), 0) + 1);
            const isUserActive = u.aprovado === true || u.status === 'ativo';
            const newStudent: Student = {
              id: syntheticId,
              usuarioId: uId !== null ? uId : syntheticId,
              userId: u.uid || (uId !== null ? String(uId) : undefined),
              uid: u.uid || (uId !== null ? String(uId) : undefined),
              nome: u.nome || 'Aluno Arena',
              email: u.email || '',
              cpf: u.cpf || '',
              whatsapp: u.whatsapp || '',
              faixa: u.faixa || 'Faixa Branca',
              graduacao: u.faixa || 'Faixa Branca',
              turma: u.turma || '',
              turmaId: u.turmaId ? String(u.turmaId) : '',
              dataNascimento: u.dataNascimento || '',
              idade: 18,
              endereco: u.endereco || '',
              tipoSangue: u.tipoSangue || '',
              alergico: u.alergico || 'Nenhum',
              fotoPerfil: u.fotoPerfil || '',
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
              dataCadastro: u.dataCadastro || getSaoPauloDateInfo().dateStr,
              dataInicioTreino: u.dataInicioTreino || u.dataCadastro || getSaoPauloDateInfo().dateStr,
              tipo: 'aluno',
              professorResponsavelId: u.professorResponsavelId || null,
              professorResponsavelNome: u.professorResponsavelNome || '',
              contatoEmergenciaNome: u.contatoEmergenciaNome || '',
              contatoEmergenciaTelefone: u.contatoEmergenciaTelefone || '',
            };
            nextAlunos.push(newStudent);

            // Persistir de forma assíncrona para Cloud SQL
            fetch('/api/cloudsql/students/save', {
              method: 'POST',
              headers: getAuthHeaders(),
              body: JSON.stringify(stripTurmaFields(newStudent)),
            }).catch((err) => console.warn('Cloud SQL student auto-heal save notice:', err));
          }
        }
      }

      if (modified) {
        persistLightweightAlunosCache(nextAlunos);
        return nextAlunos;
      }
      return prevAlunos;
    });
  }, [usuarios]);

  const getThemeClasses = () => {
    if (themeKey && themeKey.startsWith('#')) {
      const isLight = isColorVeryLight(themeKey);
      return {
        bg: isLight ? 'from-neutral-200 to-neutral-400' : 'from-neutral-800 to-neutral-900',
        text: isLight ? 'text-amber-400' : 'text-orange-500',
        shadow: 'shadow-orange-500/10',
        bgBtn: 'bg-orange-500',
        border: 'border-orange-500/20',
      };
    }
    switch (themeKey) {
      case 'blue':
        return {
          bg: 'from-blue-600 to-indigo-700',
          text: 'text-blue-500',
          shadow: 'shadow-blue-500/10',
          bgBtn: 'bg-blue-500',
          border: 'border-blue-500/20'
        };
      case 'emerald':
        return {
          bg: 'from-emerald-500 to-teal-600',
          text: 'text-emerald-500',
          shadow: 'shadow-emerald-500/10',
          bgBtn: 'bg-emerald-500',
          border: 'border-emerald-500/20'
        };
      case 'purple':
        return {
          bg: 'from-purple-600 to-fuchsia-700',
          text: 'text-purple-500',
          shadow: 'shadow-purple-500/10',
          bgBtn: 'bg-purple-500',
          border: 'border-purple-500/20'
        };
      case 'red':
        return {
          bg: 'from-red-600 to-rose-700',
          text: 'text-red-500',
          shadow: 'shadow-red-500/10',
          bgBtn: 'bg-red-500',
          border: 'border-red-500/20'
        };
      case 'yellow':
        return {
          bg: 'from-yellow-500 to-amber-600',
          text: 'text-yellow-500',
          shadow: 'shadow-yellow-500/10',
          bgBtn: 'bg-yellow-500',
          border: 'border-yellow-500/20'
        };
      case 'cyan':
        return {
          bg: 'from-cyan-500 to-blue-600',
          text: 'text-cyan-500',
          shadow: 'shadow-cyan-500/10',
          bgBtn: 'bg-cyan-500',
          border: 'border-cyan-500/20'
        };
      case 'rose':
        return {
          bg: 'from-rose-500 to-pink-600',
          text: 'text-rose-500',
          shadow: 'shadow-rose-500/10',
          bgBtn: 'bg-rose-500',
          border: 'border-rose-500/20'
        };
      case 'lime':
        return {
          bg: 'from-lime-500 to-emerald-600',
          text: 'text-lime-500',
          shadow: 'shadow-lime-500/10',
          bgBtn: 'bg-lime-500',
          border: 'border-lime-500/20'
        };
      case 'fuchsia':
        return {
          bg: 'from-fuchsia-500 to-purple-600',
          text: 'text-fuchsia-500',
          shadow: 'shadow-fuchsia-500/10',
          bgBtn: 'bg-fuchsia-500',
          border: 'border-fuchsia-500/20'
        };
      case 'white':
        return {
          bg: 'from-white to-neutral-200',
          text: 'text-white',
          shadow: 'shadow-white/10',
          bgBtn: 'bg-white',
          border: 'border-white/20'
        };
      case 'orange':
      default:
        return {
          bg: 'from-orange-500 to-red-600',
          text: 'text-orange-500',
          shadow: 'shadow-orange-500/10',
          bgBtn: 'bg-orange-500',
          border: 'border-orange-500/20'
        };
    }
  };

  const themeClasses = getThemeClasses();

  // Parabens Modal Control
  const [showParabensModal, setShowParabensModal] = useState(false);
  const [selectedParabensAlunoId, setSelectedParabensAlunoId] = useState<number | null>(null);
  const [parabensMensagem, setParabensMensagem] = useState('');

  // User's own birthday congrats modal
  const [showUserBirthdayCongrats, setShowUserBirthdayCongrats] = useState(false);

  useEffect(() => {
    if (usuarioLogado && usuarioLogado.dataNascimento) {
      const checkedSessionKey = `arena_bday_shown_${usuarioLogado.id}`;
      const alreadyShown = sessionStorage.getItem(checkedSessionKey);
      if (!alreadyShown) {
        const spInfo = getSaoPauloDateInfo();
        const [spYear, spMonth, spDay] = spInfo.dateStr.split('-').map(Number);
        const partes = usuarioLogado.dataNascimento.split('-');
        if (partes.length >= 3) {
          const bdayDay = parseInt(partes[2], 10);
          const bdayMonth = parseInt(partes[1], 10);
          if (bdayDay === spDay && bdayMonth === spMonth) {
            setShowUserBirthdayCongrats(true);
            sessionStorage.setItem(checkedSessionKey, 'true');
          }
        }
      }
    }
  }, [usuarioLogado]);

  // Profile Edit Modal Control
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [editNome, setEditNome] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editSenha, setEditSenha] = useState('');
  const [editConfirmarSenha, setEditConfirmarSenha] = useState('');
  const [showEditSenha, setShowEditSenha] = useState(false);
  const [showEditConfirmarSenha, setShowEditConfirmarSenha] = useState(false);
  const [editEndereco, setEditEndereco] = useState('');
  const [editTipoSangue, setEditTipoSangue] = useState('');
  const [editAlergico, setEditAlergico] = useState('');
  const [editFotoBase64, setEditFotoBase64] = useState('');
  const [editCpf, setEditCpf] = useState('');
  const [editDataNascimento, setEditDataNascimento] = useState('');
  const [editFaixa, setEditFaixa] = useState('');
  const [editCargo, setEditCargo] = useState('');
  const [editContatoEmergenciaNome, setEditContatoEmergenciaNome] = useState('');
  const [editContatoEmergenciaTelefone, setEditContatoEmergenciaTelefone] = useState('');
  const [editNaoPossuiEmail, setEditNaoPossuiEmail] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [modalAdminFotoDashboardOpen, setModalAdminFotoDashboardOpen] = useState(false);
  const [modalAdminFotoCadastroOpen, setModalAdminFotoCadastroOpen] = useState(false);

  const handleSaveAdminDashboardPhoto = async (newPhotoDataUrl: string) => {
    if (!usuarioLogado) return;
    const updatedUser: User = {
      ...usuarioLogado,
      fotoPerfil: newPhotoDataUrl,
    };

    const token = (updatedUser as any)?.token || usuarioLogado?.token || (typeof localStorage !== 'undefined' ? localStorage.getItem('arena_auth_token') : null);
    const authHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    // 1. Persistir no backend Cloud SQL antes de atualizar estado local (Regra 7)
    const response = await fetch('/api/cloudsql/users/save', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(stripTurmaFields(updatedUser)),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
      throw new Error(data.message || data.error || `Erro ao salvar foto de perfil (Status ${response.status})`);
    }

    // Atualizar estado local após confirmação do backend
    setUsuarioLogado(updatedUser);
    persistSessionUser(updatedUser);
    setUsuarios((prev) => prev.map((usr) => (Number(usr.id) === Number(updatedUser.id) ? updatedUser : usr)));
    setEditFotoBase64(newPhotoDataUrl);

    // Atualizar na lista de professores caso exista
    setProfessores((prev) =>
      prev.map((p) =>
        Number(p.id) === Number(updatedUser.id)
          ? { ...p, fotoPerfil: newPhotoDataUrl }
          : p
      )
    );

    // 2. Persistir entidade de aluno associada se existir (ex: Yuri Cruz ou professor/instrutor cadastrado como atleta)
    const linkedStudent = alunos.find(
      (a) => Number(a.usuarioId) === Number(updatedUser.id) || (updatedUser.cpf && a.cpf && a.cpf.replace(/\D/g, '') === updatedUser.cpf.replace(/\D/g, ''))
    );
    if (linkedStudent) {
      const studentPayload = {
        ...linkedStudent,
        fotoPerfil: newPhotoDataUrl,
      };
      await fetch('/api/cloudsql/students/save', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(stripTurmaFields(studentPayload)),
      }).catch((err) => console.warn('Aviso ao sincronizar foto com tabela de alunos:', err));

      setAlunos((prev) =>
        prev.map((a) =>
          Number(a.usuarioId) === Number(updatedUser.id) || (updatedUser.cpf && a.cpf && a.cpf.replace(/\D/g, '') === updatedUser.cpf.replace(/\D/g, ''))
            ? { ...a, fotoPerfil: newPhotoDataUrl }
            : a
        )
      );
    }

    // Purgar cache de carteirinhas em memória para o titular
    updateInMemoryCarteirinhaPhoto(updatedUser.id, newPhotoDataUrl);
  };

  const handleSaveAdminCadastroPhoto = (newPhotoDataUrl: string) => {
    setEditFotoBase64(newPhotoDataUrl);
  };

  const handleOpenProfileModal = () => {
    if (!usuarioLogado) return;
    const userHasSynthetic = isSyntheticEmail(usuarioLogado.email);
    const userNoEmail = Boolean(usuarioLogado.naoPossuiEmail || userHasSynthetic);
    setEditNome(usuarioLogado.nome || '');
    setEditNaoPossuiEmail(userNoEmail);
    setEditEmail(userNoEmail ? '' : (usuarioLogado.email || ''));
    setEditWhatsapp(usuarioLogado.whatsapp || '');
    setEditSenha('');
    setEditConfirmarSenha('');
    setShowEditSenha(false);
    setShowEditConfirmarSenha(false);
    setEditEndereco(usuarioLogado.endereco || '');
    setEditTipoSangue(usuarioLogado.tipoSangue || '');
    setEditAlergico(usuarioLogado.alergico || '');
    const initialPhoto =
      usuarioLogado.fotoPerfil ||
      alunos.find((a) => (a.usuarioId != null && Number(a.usuarioId) === Number(usuarioLogado.id)) || Number(a.id) === Number(usuarioLogado.id) || (usuarioLogado.tipo === 'admin' && Number(a.id) === MASTER_ADMIN_USER_ID))?.fotoPerfil ||
      '';
    setEditFotoBase64(initialPhoto);
    setEditCpf(usuarioLogado.cpf || '');
    setEditDataNascimento(usuarioLogado.dataNascimento || '');
    setEditFaixa(usuarioLogado.faixa || '');
    setEditCargo(usuarioLogado.cargo || '');
    setEditContatoEmergenciaNome(usuarioLogado.contatoEmergenciaNome || '');
    setEditContatoEmergenciaTelefone(usuarioLogado.contatoEmergenciaTelefone || '');
    setShowProfileModal(true);
  };

  const handleSaveUserProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usuarioLogado) return;

    const userBirth = editDataNascimento || usuarioLogado.dataNascimento || '';
    const profileUserAge = calculatePersonAge(userBirth);
    const isProfileUserMinor = profileUserAge < 18 && profileUserAge >= 0;
    const userCpfValue = editCpf || usuarioLogado.cpf || '';
    const isProfileUserEditingWithProvisorio = userCpfValue.trim().toUpperCase().startsWith('INF-') || Boolean(usuarioLogado.isCpfProvisorio);
    const isProfileUserMinorProvisorio = isProfileUserMinor && isProfileUserEditingWithProvisorio;

    const cleanWa = editWhatsapp.replace(/\D/g, '');
    const cleanEmerg = editContatoEmergenciaTelefone.replace(/\D/g, '');

    if (!isProfileUserMinorProvisorio && cleanWa.length > 0 && cleanEmerg.length > 0 && cleanWa === cleanEmerg) {
      alert('Atenção! O número de emergência não pode ser igual ao número do WhatsApp. Informe um contato de emergência diferente.');
      return;
    }

    if (isProfileUserMinor && !isProfileUserEditingWithProvisorio) {
      if (!editContatoEmergenciaNome.trim() || !editContatoEmergenciaTelefone.trim()) {
        alert('Para menores de idade com CPF oficial, o Contato de Emergência (Nome e Telefone) é obrigatório!');
        return;
      }
    }

    const isUserAdminOrYuri = Boolean(
      usuarioLogado.tipo === 'admin' ||
      usuarioLogado.id === 349 ||
      String(usuarioLogado.id) === '349' ||
      usuarioLogado.email === 'admin@admin.com' ||
      usuarioLogado.nome?.toUpperCase().includes('YURI CRUZ') ||
      usuarioLogado.nome?.toUpperCase().includes('ADMINISTRADOR')
    );
    const isAdmin = isUserAdminOrYuri;
    const trimmedSenha = editSenha.trim();
    const trimmedConfirm = editConfirmarSenha.trim();
    const isChangingPassword = trimmedSenha.length > 0 || trimmedConfirm.length > 0;

    if (isChangingPassword) {
      if (trimmedSenha !== trimmedConfirm) {
        alert('As senhas digitadas não coincidem!');
        return;
      }

      if (isUserAdminOrYuri) {
        if (trimmedSenha.length < 3) {
          alert('A senha de Administrador deve ter no mínimo 3 caracteres.');
          return;
        }
      } else {
        if (trimmedSenha === '1234567') {
          alert('Por favor, defina uma senha personalizada diferente da senha padrão 1234567.');
          return;
        }
        if (trimmedSenha.length < 8 || !/[a-zA-Z]/.test(trimmedSenha) || !/[0-9]/.test(trimmedSenha)) {
          alert('A senha deve ter no mínimo 8 caracteres e conter letras e números.');
          return;
        }
      }
    }

    const finalSavedCpf = isUserAdminOrYuri ? (editCpf.trim() || '00000000000') : usuarioLogado.cpf;

    const finalNaoPossuiEmail = editNaoPossuiEmail || (!editEmail.trim() && Boolean(usuarioLogado.naoPossuiEmail || isSyntheticEmail(usuarioLogado.email)));
    const trimmedEmail = editEmail.trim();
    if (!finalNaoPossuiEmail && !trimmedEmail) {
      alert('Por favor, informe o e-mail ou marque "Não possui e-mail".');
      return;
    }
    const finalEmail = finalNaoPossuiEmail
      ? (isSyntheticEmail(usuarioLogado.email) ? usuarioLogado.email : '')
      : trimmedEmail;

    const updatedUser: User = {
      ...usuarioLogado,
      nome: isAdmin ? (editNome.trim() || usuarioLogado.nome) : usuarioLogado.nome,
      email: finalEmail,
      naoPossuiEmail: finalNaoPossuiEmail,
      whatsapp: editWhatsapp,
      senha: isChangingPassword ? trimmedSenha : usuarioLogado.senha,
      endereco: editEndereco,
      tipoSangue: editTipoSangue,
      alergico: editAlergico,
      fotoPerfil: editFotoBase64 !== undefined ? editFotoBase64 : (usuarioLogado.fotoPerfil || ''),
      cpf: finalSavedCpf,
      dataNascimento: isAdmin ? editDataNascimento : usuarioLogado.dataNascimento,
      faixa: isAdmin ? editFaixa : usuarioLogado.faixa,
      cargo: isAdmin ? editCargo : usuarioLogado.cargo,
      contatoEmergenciaNome: editContatoEmergenciaNome,
      contatoEmergenciaTelefone: editContatoEmergenciaTelefone,
    };

    setIsSavingProfile(true);
    try {
      // Persist to Cloud SQL backend first before updating local state
      const response = await fetch('/api/cloudsql/users/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(stripTurmaFields(updatedUser)),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        throw new Error(data.message || data.error || `Erro ao salvar cadastro (Status ${response.status})`);
      }

      setUsuarioLogado(updatedUser);
      persistSessionUser(updatedUser);

      setUsuarios((prev) => prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)));

      // Synchronize linked student in backend and state
      const isMasterAdminUser =
        usuarioLogado.tipo === 'admin' ||
        usuarioLogado.id === MASTER_ADMIN_USER_ID ||
        isProtectedMasterAdminUser(usuarioLogado) ||
        (usuarioLogado.nome && (usuarioLogado.nome.toUpperCase().includes('YURI CRUZ') || usuarioLogado.nome.toUpperCase().includes('URI CRUZ')));

      const linkedStudent = alunos.find(
        (a) =>
          (a.usuarioId != null && (Number(a.usuarioId) === Number(updatedUser.id) || String(a.usuarioId) === String(updatedUser.id))) ||
          Number(a.id) === Number(updatedUser.id) ||
          String(a.id) === String(updatedUser.id) ||
          (updatedUser.uid && a.uid && String(a.uid) === String(updatedUser.uid)) ||
          (isMasterAdminUser && (Number(a.id) === MASTER_ADMIN_USER_ID || (a.nome && (a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('URI CRUZ')))))
      );

      if (linkedStudent) {
        const studentPayload: Student = {
          ...linkedStudent,
          usuarioId: updatedUser.id,
          nome: updatedUser.nome,
          email: updatedUser.email,
          naoPossuiEmail: updatedUser.naoPossuiEmail,
          whatsapp: updatedUser.whatsapp,
          fotoPerfil: updatedUser.fotoPerfil !== undefined ? updatedUser.fotoPerfil : linkedStudent.fotoPerfil,
          faixa: updatedUser.faixa || linkedStudent.faixa,
          cpf: updatedUser.cpf || linkedStudent.cpf,
          dataNascimento: updatedUser.dataNascimento || linkedStudent.dataNascimento,
          contatoEmergenciaNome: updatedUser.contatoEmergenciaNome || linkedStudent.contatoEmergenciaNome,
          contatoEmergenciaTelefone: updatedUser.contatoEmergenciaTelefone || linkedStudent.contatoEmergenciaTelefone,
        };
        await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(stripTurmaFields(studentPayload)),
        }).catch((err) => console.warn('Aviso ao sincronizar perfil com tabela de alunos:', err));
      }

      setAlunos((prev) =>
        prev.map((a) => {
          const matches =
            (a.usuarioId != null && (Number(a.usuarioId) === Number(updatedUser.id) || String(a.usuarioId) === String(updatedUser.id))) ||
            Number(a.id) === Number(updatedUser.id) ||
            String(a.id) === String(updatedUser.id) ||
            (updatedUser.uid && a.uid && String(a.uid) === String(updatedUser.uid)) ||
            (isMasterAdminUser && (Number(a.id) === MASTER_ADMIN_USER_ID || (a.nome && (a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('URI CRUZ')))));

          if (matches) {
            return {
              ...a,
              usuarioId: updatedUser.id,
              nome: updatedUser.nome,
              email: updatedUser.email,
              naoPossuiEmail: updatedUser.naoPossuiEmail,
              whatsapp: updatedUser.whatsapp,
              fotoPerfil: updatedUser.fotoPerfil !== undefined ? updatedUser.fotoPerfil : a.fotoPerfil,
              faixa: updatedUser.faixa || a.faixa,
              cpf: updatedUser.cpf || a.cpf,
              dataNascimento: updatedUser.dataNascimento || a.dataNascimento,
              contatoEmergenciaNome: updatedUser.contatoEmergenciaNome || a.contatoEmergenciaNome,
              contatoEmergenciaTelefone: updatedUser.contatoEmergenciaTelefone || a.contatoEmergenciaTelefone,
            };
          }
          return a;
        })
      );

      setProfessores((prev) =>
        prev.map((p) =>
          Number(p.id) === Number(updatedUser.id)
            ? {
                ...p,
                nome: updatedUser.nome,
                email: updatedUser.email,
                fotoPerfil: updatedUser.fotoPerfil !== undefined ? updatedUser.fotoPerfil : p.fotoPerfil,
                faixa: updatedUser.faixa || p.faixa,
              }
            : p
        )
      );

      // Purgar cache de carteirinhas em memória para o titular
      updateInMemoryCarteirinhaPhoto(updatedUser.id, updatedUser.fotoPerfil || null);

      setShowProfileModal(false);
      alert('✓ Cadastro pessoal atualizado com sucesso!');
    } catch (err: any) {
      console.error('Erro ao atualizar perfil:', err);
      alert(err.message || 'Erro ao salvar alterações do perfil.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLoginSuccess = (user: User) => {
    const u = ensureUserSchema(user, alunos, turmas);
    setUsuarioLogado(u);
    persistSessionUser(u);
    // Re-fetch authoritative state with authenticated headers so role-scoped data (e.g. scheduled exams) syncs immediately
    setTimeout(() => {
      fetchLatestData(1, true);
    }, 0);
  };

  const handleLogout = () => {
    setUsuarioLogado(null);
    persistSessionUser(null);
    // Sanitize any unreleased scheduled exam questions from client memory on logout
    setProvasEnviadas((prev) =>
      prev.map((p) =>
        getExamReleaseStatus(p) === 'PROGRAMADA'
          ? { ...p, questoes: [], questoesCount: p.questoesCount ?? p.questoes?.length ?? 0 }
          : p
      )
    );
    setTimeout(() => {
      fetchLatestData(1, true);
    }, 0);
  };

  const handleRegister = (newUser: User, newStudent?: Student) => {
    setUsuarios((prev) => [...prev, newUser]);
    if (newStudent) {
      setAlunos((prev) => [...prev, newStudent]);
    }
    if (newUser.tipo === 'professor' || newUser.tipo === 'instrutor') {
      setProfessores((prev) => [...prev, { id: newUser.id, nome: newUser.nome, email: newUser.email, aprovado: false }]);
    }
  };

  const handleAgendarExperimental = (aula: any, notif: any) => {
    setAulasExperimentais((prev) => [aula, ...prev]);
    setNotificacoes((prev) => [notif, ...prev]);
  };

  // Aniversarios congratulator
  const handleOpenParabensModal = (alunoId: number) => {
    setSelectedParabensAlunoId(alunoId);
    setParabensMensagem('');
    setShowParabensModal(true);
  };

  const handleEnviarParabens = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParabensAlunoId || !usuarioLogado) return;
    const target = alunos.find((a) => a.id === selectedParabensAlunoId);
    if (!target) return;

    const customMsg =
      parabensMensagem.trim() ||
      `🎂 Parabéns, guerreiro! Desejo saúde, felicidade e muita evolução técnica nos tatames da Arena! Oss.`;

    const newNotification: Notification = {
      id: Date.now().toString(),
      texto: `🎂 ${usuarioLogado.nome} te enviou parabéns: "${customMsg}"`,
      data: new Date().toLocaleString('pt-BR'),
      para: target.nome,
      de: usuarioLogado.nome,
    };

    setNotificacoes((prev) => [newNotification, ...prev]);
    setShowParabensModal(false);
    alert(`Mensagem enviada com carinho para ${target.nome}!`);
  };

  // Admin / Professor: Checkin management
  const handleAprovarCheckin = (alunoId: number, dataStr?: string) => {
    if (!usuarioLogado) return;

    // Para docentes e instrutores, validar escopo estrito de suas turmas
    if (usuarioLogado.tipo !== 'admin') {
      const targetStudent = alunosComCheckinsReais.find((a) => Number(a.id) === Number(alunoId));
      if (targetStudent && !isStudentAssignedToProfessor(targetStudent, usuarioLogado, turmas)) {
        console.warn(`[Security] Usuário ${usuarioLogado.nome} (tipo: ${usuarioLogado.tipo}) não possui permissão para aprovar check-in do aluno ${targetStudent.nome} (fora de suas turmas).`);
        return;
      }
    }

    const matchIdx = checkinsPendentes.findIndex((c) => {
      if (dataStr) {
        return Number(c.alunoId) === Number(alunoId) && c.data === dataStr;
      }
      return Number(c.alunoId) === Number(alunoId);
    });
    if (matchIdx !== -1) {
      const matched = checkinsPendentes[matchIdx];
      if (bloquearRegistroDuranteRecesso(matched.data, 'aprovar presença')) return;
      const checkinId = matched.id || `chk-aluno-${alunoId}-${matched.data}${matched.turmaId ? '-' + matched.turmaId : ''}${matched.horario ? '-' + matched.horario.replace(':', '') : ''}`;
      const confirmedCheckin: CheckinRequest = {
        ...matched,
        id: checkinId,
        status: 'confirmado',
        dataHora: matched.dataHora || new Date().toISOString(),
      };

      setCheckinsConfirmados((prev) => [...prev.filter(c => c.id !== checkinId), confirmedCheckin]);
      // Remove a ocorrência aprovada e duplicatas idênticas da mesma turma/horário, preservando outras turmas legítimas na mesma data
      setCheckinsPendentes((prev) =>
        prev.filter((c) => {
          if (c.id === checkinId || (matched.id && c.id === matched.id)) return false;
          const isSameStudentAndDate = Number(c.alunoId) === Number(alunoId) && c.data === matched.data;
          if (isSameStudentAndDate) {
            const isSameTurma = (!matched.turmaId && !c.turmaId) || String(matched.turmaId) === String(c.turmaId) || (!matched.turma && !c.turma) || String(matched.turma) === String(c.turma);
            const isSameHorario = (!matched.horario && !c.horario) || String(matched.horario) === String(c.horario);
            if (isSameTurma && isSameHorario) return false;
          }
          return true;
        })
      );

      let approvedStudent: Student | null = null;
      // Append checkin date to student record
      setAlunos((prev) =>
        prev.map((a) => {
          if (Number(a.id) === Number(alunoId)) {
            const updated = { ...a, checkins: Array.from(new Set([...(a.checkins || []), matched.data])) };
            approvedStudent = updated;
            return updated;
          }
          return a;
        })
      );

      lastLocalUpdateRef.current['alunos'] = Date.now();

      if (approvedStudent) {
        fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(stripTurmaFields(approvedStudent)),
        }).catch((err) => console.warn('Cloud SQL student checkin save notice:', err));
      }

      // Direct Cloud SQL persistence
      fetch('/api/cloudsql/checkins/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(confirmedCheckin),
      }).catch((err) => console.error('Error persisting checkin approval:', err));

      // Sincronizar status da presença na tabela de presencas
      fetch('/api/cloudsql/presencas/status', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ alunoId: String(alunoId), data: matched.data, status: 'confirmada' }),
      }).catch((err) => console.warn('Cloud SQL presencas status update notice:', err));

      alert('Presença aprovada com sucesso!');
    }
  };

  const handleAdicionarPresencaManual = (
    alunoId: number,
    dataStr: string,
    turmaNome?: string,
    turmaId?: string,
    horario?: string
  ) => {
    const isUserAdmin =
      usuarioLogado?.tipo === 'admin' ||
      (usuarioLogado?.tipo as string) === 'administrador' ||
      usuarioLogado?.email === 'admin@admin.com';

    if (!isUserAdmin) {
      alert('Acesso restrito: Apenas administradores podem registrar presença manual.');
      return;
    }

    if (bloquearRegistroDuranteRecesso(dataStr, 'registrar presença manual')) return;

    const targetStudent = alunos.find((a) => Number(a.id) === Number(alunoId));
    if (!targetStudent) {
      alert('Erro: Aluno não localizado no sistema.');
      return;
    }

    const horaAtual = getSaoPauloDateInfo().timeStr.substring(0, 5);
    const horaUsar = horario || horaAtual;
    const checkinId = `chk-manual-${alunoId}-${dataStr}-${Date.now()}`;
    const dataHoraStr = `${dataStr}T${horaUsar}:00`;

    const confirmedCheckin: CheckinRequest = {
      id: checkinId,
      alunoId,
      alunoNome: targetStudent.nome,
      data: dataStr,
      turma: turmaNome || targetStudent.turma || '',
      turmaId: turmaId || targetStudent.turmaId || '',
      status: 'confirmado',
      dataHora: dataHoraStr,
      tipoCheckin: 'aluno',
      userId: targetStudent.userId || (targetStudent.usuarioId ? String(targetStudent.usuarioId) : undefined),
      origem: 'manual',
      horario: horaUsar,
    };

    // Adiciona ao estado de confirmados
    setCheckinsConfirmados((prev) => [...prev.filter((c) => c.id !== checkinId), confirmedCheckin]);

    // Limpa eventuais pendentes deste aluno nesta mesma data
    setCheckinsPendentes((prev) =>
      prev.filter((c) => !(Number(c.alunoId) === Number(alunoId) && c.data === dataStr))
    );

    let approvedStudent: Student | null = null;
    setAlunos((prev) =>
      prev.map((a) => {
        if (Number(a.id) === Number(alunoId)) {
          const updated = { ...a, checkins: Array.from(new Set([...(a.checkins || []), dataStr])) };
          approvedStudent = updated;
          return updated;
        }
        return a;
      })
    );

    lastLocalUpdateRef.current['alunos'] = Date.now();

    if (approvedStudent) {
      fetch('/api/cloudsql/students/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(stripTurmaFields(approvedStudent)),
      }).catch((err) => console.warn('Cloud SQL student checkin save notice:', err));
    }

    // Persistência direta em checkins
    fetch('/api/cloudsql/checkins/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(confirmedCheckin),
    }).catch((err) => console.error('Error persisting manual student checkin:', err));

    // Sincronizar status da presença na tabela de presencas
    fetch('/api/cloudsql/presencas/status', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ alunoId: String(alunoId), data: dataStr, status: 'confirmada', origem: 'manual' }),
    }).catch((err) => console.warn('Cloud SQL presencas status update notice:', err));

    alert(`Presença manual registrada com sucesso para ${targetStudent.nome} na data ${dataStr}!`);
  };

  const handleRejeitarCheckinSingle = (alunoId: number, dataStr?: string) => {
    const matchIdx = checkinsPendentes.findIndex((c) => {
      if (dataStr) {
        return Number(c.alunoId) === Number(alunoId) && c.data === dataStr;
      }
      return Number(c.alunoId) === Number(alunoId);
    });
    if (matchIdx !== -1) {
      const matched = checkinsPendentes[matchIdx];
      const checkinId = matched.id || `chk-aluno-${alunoId}-${matched.data}${matched.turmaId ? '-' + matched.turmaId : ''}${matched.horario ? '-' + matched.horario.replace(':', '') : ''}`;

      // Remove a ocorrência rejeitada e duplicatas idênticas da mesma turma/horário, preservando outras turmas legítimas na mesma data
      setCheckinsPendentes((prev) =>
        prev.filter((c) => {
          if (c.id === checkinId || (matched.id && c.id === matched.id)) return false;
          const isSameStudentAndDate = Number(c.alunoId) === Number(alunoId) && c.data === matched.data;
          if (isSameStudentAndDate) {
            const isSameTurma = (!matched.turmaId && !c.turmaId) || String(matched.turmaId) === String(c.turmaId) || (!matched.turma && !c.turma) || String(matched.turma) === String(c.turma);
            const isSameHorario = (!matched.horario && !c.horario) || String(matched.horario) === String(c.horario);
            if (isSameTurma && isSameHorario) return false;
          }
          return true;
        })
      );

      // Persist status as 'rejeitado' in Cloud SQL
      fetch('/api/cloudsql/checkins/status', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ id: checkinId, status: 'rejeitado' }),
      }).catch((err) => console.error('Error persisting checkin rejection:', err));

      // Sincronizar status da presença como falta/rejeitada
      fetch('/api/cloudsql/presencas/status', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ alunoId: String(alunoId), data: matched.data, status: 'falta' }),
      }).catch((err) => console.warn('Cloud SQL presencas status update notice:', err));

      alert('Solicitação de presença rejeitada.');
    }
  };

  const handleAprovarTodosCheckins = () => {
    if (!usuarioLogado) return;
    
    // Determine which students are visible to the current user
    const visibleAlunos = isStrictAdmin(usuarioLogado)
      ? alunosComCheckinsReais
      : alunosComCheckinsReais.filter((a) => isStudentAssignedToProfessor(a, usuarioLogado, turmas));
      
    const visibleStudentIds = new Set(visibleAlunos.map(a => Number(a.id)));

    // Nunca aprovar check-ins de datas abrangidas pelo recesso global.
    const visiblePending = checkinsPendentes.filter(req => visibleStudentIds.has(Number(req.alunoId)));
    const blockedByRecess = visiblePending.filter(req => Boolean(recessoGlobalParaData(req.data)));
    const blockedKeys = new Set(blockedByRecess.map(req => String(req.id || `${req.alunoId}-${req.data}`)));
    const toApprove = visiblePending.filter(req => !recessoGlobalParaData(req.data));
    const toKeep = checkinsPendentes.filter((req) =>
      !visibleStudentIds.has(Number(req.alunoId)) ||
      blockedKeys.has(String(req.id || `${req.alunoId}-${req.data}`))
    );

    if (blockedByRecess.length > 0) {
      alert(`${blockedByRecess.length} registro(s) permanecem bloqueados porque pertencem a um período de recesso.`);
    }
    if (toApprove.length === 0) return;

    const approvedList: CheckinRequest[] = toApprove.map(req => {
      const checkinId = req.id || `chk-aluno-${req.alunoId}-${req.data}${req.turmaId ? '-' + req.turmaId : ''}${req.horario ? '-' + req.horario.replace(':', '') : ''}`;
      return {
        ...req,
        id: checkinId,
        status: 'confirmado',
        dataHora: req.dataHora || new Date().toISOString(),
      };
    });
    
    const approvedIds = new Set(approvedList.map(c => c.id));
    setCheckinsConfirmados((prev) => [...prev.filter(c => !approvedIds.has(c.id)), ...approvedList]);
    
    const updatedStudentsList: Student[] = [];
    setAlunos((prevAlunos) => {
      return prevAlunos.map((student) => {
        const approvalsForStudent = approvedList.filter(req => req.alunoId === student.id);
        if (approvalsForStudent.length > 0) {
          const datesToAdd = approvalsForStudent.map(req => req.data);
          const updated = {
            ...student,
            checkins: Array.from(new Set([...(student.checkins || []), ...datesToAdd]))
          };
          updatedStudentsList.push(updated);
          return updated;
        }
        return student;
      });
    });
    
    lastLocalUpdateRef.current['alunos'] = Date.now();

    for (const stu of updatedStudentsList) {
      fetch('/api/cloudsql/students/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(stripTurmaFields(stu)),
      }).catch((err) => console.error('Error persisting updated student in batch approval:', err));
    }

    setCheckinsPendentes(toKeep);

    // Save all approved checkins to Cloud SQL
    for (const chk of approvedList) {
      fetch('/api/cloudsql/checkins/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(chk),
      }).catch((err) => console.error('Error persisting batch checkin approval:', err));
    }

    alert(`${toApprove.length} presença(s) aprovada(s) com sucesso!`);
  };

  // Justificativas de Falta / Ausência
  const handleJustificarFalta = async (
    alunoId: number | string,
    alunoNome: string,
    data: string,
    motivo: string,
    turma?: string,
    horario?: string,
    professorNome?: string,
    status: 'pendente' | 'aprovada' | 'rejeitada' = 'pendente'
  ): Promise<boolean> => {
    // Não abrir justificativa para uma data que foi declarada como recesso geral.
    if (bloquearRegistroDuranteRecesso(data, 'enviar justificativa de falta')) return false;

    // Trava preventiva e resolução do aluno canônico por ID
    const student = alunos.find(a => String(a.id) === String(alunoId) || (a.usuarioId && String(a.usuarioId) === String(alunoId)));
    const canonicalAlunoId = student ? student.id : (typeof alunoId === 'number' ? alunoId : Number(alunoId) || (alunoId as any));
    const canonicalAlunoIdStr = String(canonicalAlunoId);

    // Normalizar ID e verificar se já existe justificativa para este aluno nesta data
    if (justificativasFaltas.some(j => 
      (String(j.alunoId) === canonicalAlunoIdStr || 
       (student?.usuarioId && String((j as any).userId) === String(student.usuarioId))) && 
      j.data === data
    )) {
      return false;
    }

    const jaTemPresencaConfirmada = checkinsConfirmados.some((c) => {
      const dateOnly = (c.data || (c as any).dataHora || '').split('T')[0];
      const mesmoAluno = String(c.alunoId) === canonicalAlunoIdStr || (student?.usuarioId && String((c as any).userId) === String(student.usuarioId));
      return mesmoAluno && dateOnly === data;
    }) || (student?.checkins && Array.isArray(student.checkins) && student.checkins.includes(data));

    if (jaTemPresencaConfirmada && status === 'pendente') {
      alert('Você já possui presença confirmada neste dia.');
      return false;
    }

    const newJust: JustificativaFalta = {
      id: `just_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      alunoId: canonicalAlunoId,
      userId: student?.usuarioId ? String(student.usuarioId) : undefined,
      alunoNome: student?.nome || alunoNome,
      turma: turma || '',
      horario: horario || '',
      professorNome: professorNome || '',
      data,
      dataEnvio: new Date().toLocaleString('pt-BR'),
      motivo,
      status,
    };

    // 1. Persistência direta na tabela dedicada — igual ao já feito em aprovar/rejeitar/excluir
    try {
      const res = await fetch('/api/cloudsql/justificativas/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(newJust),
      });
      const data2 = await res.json().catch(() => ({}));
      if (!res.ok || data2.success === false) {
        if (data2.code === 'ACADEMY_RECESS_ACTIVE') {
          // Bloqueio esperado do recesso: atualiza o calendário e elimina a pendência local.
          try {
            const calendarRes = await fetch('/api/cloudsql/aulas-canceladas', { cache: 'no-store' });
            const calendarJson = await calendarRes.json().catch(() => ({}));
            const serverCalendar = Array.isArray(calendarJson.aulasCanceladas)
              ? calendarJson.aulasCanceladas.filter((item: any) =>
                  String(item?.turmaId || item?.turma_id || '').trim() === '*' ||
                  String(item?.turmaNome || item?.turma_nome || '').trim().toLowerCase() === 'todas as turmas'
                )
              : [];
            const mergedById = new Map<string, AulaCancelada>();
            for (const item of aulasCanceladas) {
              if (item?.id) mergedById.set(String(item.id), item);
            }
            for (const item of serverCalendar) {
              if (item?.id) mergedById.set(String(item.id), item as AulaCancelada);
            }
            const recesso = data2.recesso || {};
            const startDate = String(recesso.startDate || '').slice(0, 10);
            const endDate = String(recesso.endDate || startDate).slice(0, 10);
            if (startDate && endDate) {
              const hasGlobalCycle = Array.from(mergedById.values()).some((item) =>
                (String(item.turmaId || '').trim() === '*' ||
                  String(item.turmaNome || '').trim().toLowerCase() === 'todas as turmas') &&
                String(item.data || '') <= startDate &&
                String(item.dataFim || item.data || '') >= endDate
              );
              if (!hasGlobalCycle) {
                const fallbackId = 'recesso-geral-' + startDate + '-' + endDate;
                mergedById.set(fallbackId, {
                  id: fallbackId,
                  turmaId: '*',
                  turmaNome: 'TODAS AS TURMAS',
                  data: startDate,
                  dataFim: endDate,
                  motivo: 'Recesso geral da academia',
                  status: 'cancelada',
                  canceladoPorId: 'system',
                  canceladoPorNome: 'Administração',
                  canceladoPorTipo: 'admin',
                  criadoEm: new Date().toISOString(),
                } as AulaCancelada);
              }
            }
            const refreshedCalendar = Array.from(mergedById.values());
            const calendarValue = stableStringify(refreshedCalendar);
            lastSyncedValueRef.current.aulasCanceladas = calendarValue;
            lastLocalUpdateRef.current.aulasCanceladas = Date.now();
            setAulasCanceladasStorage(refreshedCalendar);
            setAulasCanceladas(refreshedCalendar);
          } catch {
            // O status 423 já protegeu o banco; não transformar isso em falha genérica.
          }
          return false;
        }
        console.warn('Falha ao persistir criação de justificativa no servidor:', data2);
        alert('Não foi possível registrar sua justificativa agora. Tente novamente em instantes.');
        return false;
      }
    } catch (err) {
      console.warn('Erro de rede ao criar justificativa:', err);
      alert('Não foi possível registrar sua justificativa agora. Verifique sua conexão e tente novamente.');
      return false;
    }

    // 2. Atualizar estado local só depois da confirmação do servidor
    setJustificativasFaltas(prev => [newJust, ...prev]);

    try {
      const updatedList = [newJust, ...justificativasFaltas];
      localStorage.setItem('arena_justificativasFaltas', JSON.stringify(updatedList));
      await syncState('justificativasFaltas', updatedList);
    } catch (syncErr) {
      console.warn('Sync justificativasFaltas state error:', syncErr);
    }

    if (status === 'pendente') {
      const notificationText = `⚠️ ALUNO(A) ${alunoNome.toUpperCase()} JUSTIFICOU AUSÊNCIA NO DIA ${data}: "${motivo}"`;
      setNotificacoes(prev => {
        // Prevenir duplicação de notificação de justificativa para a mesma data e aluno
        const jaExiste = prev.some(n => 
          n && (n.para === (professorNome || 'Enviar para todos') || (typeof n.texto === 'string' && n.texto.includes(alunoNome.toUpperCase()))) &&
          (typeof n.texto === 'string' && n.texto.includes(`NO DIA ${data}:`))
        );
        if (jaExiste) return prev;
        return [
          {
            id: Date.now().toString(),
            de: 'Sistema de Frequência',
            texto: notificationText,
            data: new Date().toLocaleDateString('pt-BR'),
            para: professorNome || 'Enviar para todos',
            visualizada: false
          },
          ...prev
        ];
      });
    }

    return true;
  };

  const handleAprovarJustificativa = async (id: string, resposta?: string, analisadoPor?: string): Promise<boolean> => {
    const targetJust = justificativasFaltas.find(j => String(j.id) === String(id));
    if (!targetJust) {
      console.error('[handleAprovarJustificativa] id não encontrado no estado atual:', id, 'ids disponíveis:', justificativasFaltas.map(j => j.id));
      return false;
    }
    if (bloquearRegistroDuranteRecesso(targetJust.data || targetJust.dataFalta, 'analisar justificativa de falta')) return false;

    // REGRA PERMANENTE: Uma justificativa já aprovada ou rejeitada NÃO pode ser reprocessada
    if (targetJust.status !== 'pendente') {
      console.warn('[handleAprovarJustificativa] Bloqueio: justificativa já foi finalizada com status:', targetJust.status);
      return false;
    }

    const nomeAnalista = analisadoPor || usuarioLogado?.nome || 'Administrador';
    const targetAlunoIdStr = String(targetJust.alunoId);
    const studentToUpdate = alunos.find(a => String(a.id) === targetAlunoIdStr || (a.usuarioId && String(a.usuarioId) === targetAlunoIdStr));

    // Para professores/instrutores, validar se o aluno pertence às turmas sob sua responsabilidade
    if (usuarioLogado && usuarioLogado.tipo !== 'admin' && studentToUpdate) {
      if (!isStudentAssignedToProfessor(studentToUpdate, usuarioLogado, turmas)) {
        console.warn(`[Security] Usuário ${usuarioLogado.nome} tentou aprovar justificativa do aluno ${studentToUpdate.nome} fora de suas turmas.`);
        return false;
      }
    }

    // RESOLUÇÃO DE CONFLITOS (Seção 4):
    // Checar se já existe um registro em checkinsConfirmados para o mesmo aluno e mesma data
    const conflitosCheckin = checkinsConfirmados.filter((c) => {
      const dateOnly = (c.data || (c as any).dataHora || '').split('T')[0];
      const mesmoAluno = String(c.alunoId) === targetAlunoIdStr || (studentToUpdate?.usuarioId && String((c as any).userId) === String(studentToUpdate.usuarioId));
      return mesmoAluno && dateOnly === targetJust.data;
    });

    if (conflitosCheckin.length > 0) {
      const conflitosIds = new Set(conflitosCheckin.map(c => c.id).filter(Boolean));
      const updatedCheckinsConfirmados = checkinsConfirmados.filter(c => {
        if (c.id && conflitosIds.has(c.id)) return false;
        const dateOnly = (c.data || (c as any).dataHora || '').split('T')[0];
        const mesmoAluno = String(c.alunoId) === targetAlunoIdStr || (studentToUpdate?.usuarioId && String((c as any).userId) === String(studentToUpdate.usuarioId));
        return !(mesmoAluno && dateOnly === targetJust.data);
      });
      setCheckinsConfirmados(updatedCheckinsConfirmados);
      try {
        localStorage.setItem('arena_checkinsConfirmados', JSON.stringify(updatedCheckinsConfirmados));
        await syncState('checkinsConfirmados', updatedCheckinsConfirmados);
      } catch (err) {
        console.warn('Erro ao sincronizar checkinsConfirmados após remoção de conflito:', err);
      }

      // Persistir a exclusão dos check-ins duplicados/conflitantes no Cloud SQL
      for (const c of conflitosCheckin) {
        if (c.id) {
          fetch(`/api/cloudsql/checkins/${encodeURIComponent(c.id)}`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
          }).catch(err => console.warn('Erro ao deletar checkin conflitante no Cloud SQL:', err));
        }
      }
    }

    const updatedJust: JustificativaFalta = {
      ...targetJust,
      status: 'aprovada',
      resposta: resposta !== undefined ? resposta : targetJust.resposta,
      analisadoPor: nomeAnalista,
      dataAnalise: new Date().toLocaleString('pt-BR')
    };

    // 1. Persistência direta no banco de dados Cloud SQL
    try {
      const res = await fetch('/api/cloudsql/justificativas/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(updatedJust),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        console.warn('Falha ao persistir aprovação de justificativa no servidor:', data);
        return false;
      }
    } catch (err) {
      console.warn('Erro de rede ao salvar aprovação de justificativa:', err);
      return false;
    }

    // 2. Atualizar estado local e cache de justificativas
    setJustificativasFaltas(prev => {
      const updated = prev.map(j => String(j.id) === String(id) ? updatedJust : j);
      try {
        localStorage.setItem('arena_justificativasFaltas', JSON.stringify(updated));
      } catch (e) {
        console.warn(e);
      }
      return updated;
    });

    try {
      const currentJusts = justificativasFaltas.map(j => String(j.id) === String(id) ? updatedJust : j);
      await syncState('justificativasFaltas', currentJusts);
    } catch (syncErr) {
      console.warn('Sync justificativasFaltas state error:', syncErr);
    }

    // 3. Auto-add presence to student checkins upon approval (Presença Justificada / Abono)
    // E remover de diasIgnoradosFrequencia se porventura estava lá
    if (studentToUpdate) {
      const currentCheckins = Array.isArray(studentToUpdate.checkins) ? studentToUpdate.checkins : [];
      const updatedCheckins = currentCheckins.includes(targetJust.data)
        ? currentCheckins
        : [...currentCheckins, targetJust.data];

      const currentIgnorados = Array.isArray(studentToUpdate.diasIgnoradosFrequencia)
        ? studentToUpdate.diasIgnoradosFrequencia
        : [];
      const updatedIgnorados = currentIgnorados.filter(d => d !== targetJust.data);

      const updatedStudent: Student = {
        ...studentToUpdate,
        checkins: updatedCheckins,
        diasIgnoradosFrequencia: updatedIgnorados,
      };

      setAlunos(prev => prev.map(a => String(a.id) === targetAlunoIdStr ? updatedStudent : a));

      try {
        await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(stripTurmaFields(updatedStudent)),
        });
      } catch (saveErr) {
        console.warn('Erro ao salvar presença abonada do aluno no servidor:', saveErr);
      }
    }

    // 4. Notify student com guard de duplicidade
    const notifText = `✅ Sua justificativa para a aula do dia ${targetJust.data} foi APROVADA por ${nomeAnalista}! Sua presença foi abonada.`;
    setNotificacoes(prev => {
      const alunoNomeNorm = targetJust.alunoNome.toUpperCase().trim();
      const jaNotificado = prev.some(n => 
        n && ((typeof n.para === 'string' && n.para.toUpperCase().trim() === alunoNomeNorm) || (typeof n.texto === 'string' && n.texto.toUpperCase().includes(alunoNomeNorm))) &&
        (typeof n.texto === 'string' && n.texto.includes(`aula do dia ${targetJust.data}`)) &&
        (typeof n.texto === 'string' && n.texto.includes('APROVADA'))
      );
      if (jaNotificado) return prev;

      return [
        {
          id: Date.now().toString(),
          de: nomeAnalista,
          texto: notifText,
          data: new Date().toLocaleString('pt-BR'),
          para: targetJust.alunoNome,
          visualizada: false
        },
        ...prev
      ];
    });

    return true;
  };

  const handleRejeitarJustificativa = async (id: string, resposta?: string, analisadoPor?: string): Promise<boolean> => {
    const targetJust = justificativasFaltas.find(j => String(j.id) === String(id));
    if (!targetJust) {
      console.error('[handleRejeitarJustificativa] id não encontrado no estado atual:', id, 'ids disponíveis:', justificativasFaltas.map(j => j.id));
      return false;
    }

    // REGRA PERMANENTE: Uma justificativa já aprovada ou rejeitada NÃO pode ser reprocessada
    if (targetJust.status !== 'pendente') {
      console.warn('[handleRejeitarJustificativa] Bloqueio: justificativa já foi finalizada com status:', targetJust.status);
      return false;
    }

    const nomeAnalista = analisadoPor || usuarioLogado?.nome || 'Administrador';
    const targetAlunoIdStr = String(targetJust.alunoId);
    const studentToUpdate = alunos.find(a => String(a.id) === targetAlunoIdStr || (a.usuarioId && String(a.usuarioId) === targetAlunoIdStr));

    // Para professores/instrutores, validar se o aluno pertence às turmas sob sua responsabilidade
    if (usuarioLogado && usuarioLogado.tipo !== 'admin' && studentToUpdate) {
      if (!isStudentAssignedToProfessor(studentToUpdate, usuarioLogado, turmas)) {
        console.warn(`[Security] Usuário ${usuarioLogado.nome} tentou rejeitar justificativa do aluno ${studentToUpdate.nome} fora de suas turmas.`);
        return false;
      }
    }

    const updatedJust: JustificativaFalta = {
      ...targetJust,
      status: 'rejeitada',
      resposta: resposta !== undefined ? resposta : targetJust.resposta,
      analisadoPor: nomeAnalista,
      dataAnalise: new Date().toLocaleString('pt-BR')
    };

    // 1. Persistência direta no banco de dados Cloud SQL
    try {
      const res = await fetch('/api/cloudsql/justificativas/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(updatedJust),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        console.warn('Falha ao persistir rejeição de justificativa no servidor:', data);
        return false;
      }
    } catch (err) {
      console.warn('Erro de rede ao salvar rejeição de justificativa:', err);
      return false;
    }

    // 2. Atualizar estado local e cache
    setJustificativasFaltas(prev => {
      const updated = prev.map(j => String(j.id) === String(id) ? updatedJust : j);
      try {
        localStorage.setItem('arena_justificativasFaltas', JSON.stringify(updated));
      } catch (e) {
        console.warn(e);
      }
      return updated;
    });

    try {
      const currentJusts = justificativasFaltas.map(j => String(j.id) === String(id) ? updatedJust : j);
      await syncState('justificativasFaltas', currentJusts);
    } catch (syncErr) {
      console.warn('Sync justificativasFaltas state error:', syncErr);
    }

    // 3. Ao rejeitar: o dia deve contar como FALTA.
    // Garantir que NÃO conste em checkins e NÃO conste em diasIgnoradosFrequencia
    if (studentToUpdate) {
      const currentCheckins = Array.isArray(studentToUpdate.checkins) ? studentToUpdate.checkins : [];
      const currentIgnorados = Array.isArray(studentToUpdate.diasIgnoradosFrequencia)
        ? studentToUpdate.diasIgnoradosFrequencia
        : [];

      const needsCheckinRemoval = currentCheckins.includes(targetJust.data);
      const needsIgnoradosRemoval = currentIgnorados.includes(targetJust.data);

      if (needsCheckinRemoval || needsIgnoradosRemoval) {
        const updatedStudent: Student = {
          ...studentToUpdate,
          checkins: currentCheckins.filter(d => d !== targetJust.data),
          diasIgnoradosFrequencia: currentIgnorados.filter(d => d !== targetJust.data),
        };

        setAlunos(prev => prev.map(a => String(a.id) === targetAlunoIdStr ? updatedStudent : a));

        try {
          await fetch('/api/cloudsql/students/save', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(stripTurmaFields(updatedStudent)),
          });
        } catch (saveErr) {
          console.warn('Erro ao atualizar falta do aluno no servidor:', saveErr);
        }
      }
    }

    // 4. Notify student com guard de duplicidade
    const notifText = `❌ Sua justificativa para a aula do dia ${targetJust.data} foi REJEITADA. A falta foi mantida nos registros.`;
    setNotificacoes(prev => {
      const alunoNomeNorm = targetJust.alunoNome.toUpperCase().trim();
      const jaNotificado = prev.some(n => 
        n && ((typeof n.para === 'string' && n.para.toUpperCase().trim() === alunoNomeNorm) || (typeof n.texto === 'string' && n.texto.toUpperCase().includes(alunoNomeNorm))) &&
        (typeof n.texto === 'string' && n.texto.includes(`aula do dia ${targetJust.data}`)) &&
        (typeof n.texto === 'string' && n.texto.includes('REJEITADA'))
      );
      if (jaNotificado) return prev;

      return [
        {
          id: Date.now().toString(),
          de: nomeAnalista,
          texto: notifText,
          data: new Date().toLocaleString('pt-BR'),
          para: targetJust.alunoNome,
          visualizada: false
        },
        ...prev
      ];
    });

    return true;
  };

  const handleExcluirJustificativa = async (id: string): Promise<boolean> => {
    if (!id) return false;
    const targetJust = justificativasFaltas.find(j => String(j.id) === String(id));
    if (!targetJust) {
      console.error('[handleExcluirJustificativa] id não encontrado no estado atual:', id, 'ids disponíveis:', justificativasFaltas.map(j => j.id));
      return false;
    }

    // REGRA DE PERMISSÃO: Validar se o usuário logado possui autorização para excluir esta justificativa
    if (!canDeleteJustification(usuarioLogado, targetJust, { alunos, turmas, usuarios })) {
      console.warn('[handleExcluirJustificativa] Permissão negada: o usuário não tem permissão para excluir esta justificativa.', {
        userId: usuarioLogado?.id,
        userTipo: usuarioLogado?.tipo,
        justStatus: targetJust.status,
      });
      return false;
    }

    // 1. Chamar endpoint DELETE no backend Cloud SQL antes de atualizar estado
    try {
      const res = await fetch(`/api/cloudsql/justificativas/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        console.warn('DELETE /api/cloudsql/justificativas error:', data);
        return false;
      }
    } catch (err) {
      console.warn('DELETE /api/cloudsql/justificativas network error:', err);
      return false;
    }

    // 2. Atualizar state e localStorage imediatamente
    setJustificativasFaltas(prev => {
      const updated = prev.filter(j => String(j.id) !== String(id));
      try {
        localStorage.setItem('arena_justificativasFaltas', JSON.stringify(updated));
      } catch (e) {
        console.warn(e);
      }
      return updated;
    });

    // 3. Sincronizar exclusão com o estado global do servidor
    try {
      const currentJusts = justificativasFaltas.filter(j => String(j.id) !== String(id));
      await syncState('justificativasFaltas', currentJusts);
    } catch (syncErr) {
      console.warn('Sync justificativasFaltas deletion error:', syncErr);
    }

    // 4. NEUTRALIDADE REAL (nem falta, nem presença):
    // Adicionar a data ao array diasIgnoradosFrequencia do aluno e remover de checkins (caso tivesse sido aprovada antes)
    const targetAlunoIdStr = String(targetJust.alunoId);
    const studentToUpdate = alunos.find(a => String(a.id) === targetAlunoIdStr);
    if (studentToUpdate) {
      const currentCheckins = Array.isArray(studentToUpdate.checkins) ? studentToUpdate.checkins : [];
      const updatedCheckins = currentCheckins.filter(d => d !== targetJust.data);

      const currentIgnorados = Array.isArray(studentToUpdate.diasIgnoradosFrequencia)
        ? studentToUpdate.diasIgnoradosFrequencia
        : [];
      const updatedIgnorados = Array.from(new Set([...currentIgnorados, targetJust.data]));

      const updatedStudent: Student = {
        ...studentToUpdate,
        checkins: updatedCheckins,
        diasIgnoradosFrequencia: updatedIgnorados,
      };

      setAlunos(prev => prev.map(a => String(a.id) === targetAlunoIdStr ? updatedStudent : a));

      try {
        await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(stripTurmaFields(updatedStudent)),
        });
      } catch (saveErr) {
        console.warn('Erro ao atualizar diasIgnoradosFrequencia do aluno pós exclusão:', saveErr);
      }
    }

    const logUser = usuarioLogado?.nome || 'Administrador';
    console.log(`[Audit] Justificativa ${id} do aluno ${targetJust.alunoNome} excluída definitivamente por ${logUser}. Data ${targetJust.data} neutralizada.`);
    return true;
  };

  const handleReverterFaltaParaPresenca = async (id: string, motivoReversao?: string): Promise<boolean> => {
    // REGRA DE SEGURANÇA: Validação estrita de conta Administradora (Yuri Cruz / Admin)
    const isUserAdmin =
      isStrictAdmin(usuarioLogado) ||
      usuarioLogado?.tipo === 'admin' ||
      (usuarioLogado?.tipo as string) === 'administrador' ||
      usuarioLogado?.email === 'admin@admin.com';

    if (!isUserAdmin) {
      console.warn('[handleReverterFaltaParaPresenca] Acesso negado: apenas o Administrador pode reverter faltas finalizadas.');
      alert('Acesso restrito: Apenas a conta Administradora pode reverter faltas já finalizadas.');
      return false;
    }

    if (!id) return false;

    const targetJust = justificativasFaltas.find(j => String(j.id) === String(id));
    if (!targetJust) {
      console.error('[handleReverterFaltaParaPresenca] id não encontrado no estado atual:', id);
      return false;
    }
    if (bloquearRegistroDuranteRecesso(targetJust.data || targetJust.dataFalta, 'reverter falta para presença')) return false;

    // REGRA: Esta função opera exclusivamente em faltas já finalizadas (não pendentes)
    if (targetJust.status === 'pendente') {
      console.warn('[handleReverterFaltaParaPresenca] Justificativa pendente deve ser analisada pelo fluxo normal.');
      return false;
    }

    const adminNome = usuarioLogado?.nome || 'Administrador (Yuri Cruz)';
    const dataHoraReversao = new Date().toLocaleString('pt-BR');
    const notaReversao = `[Revertido manualmente como Presença pelo Administrador ${adminNome} em ${dataHoraReversao}${motivoReversao ? `: ${motivoReversao}` : ''}]`;
    const novaResposta = targetJust.resposta
      ? `${targetJust.resposta}\n${notaReversao}`
      : notaReversao;

    const updatedJust: JustificativaFalta = {
      ...targetJust,
      status: 'aprovada',
      resposta: novaResposta,
      analisadoPor: adminNome,
      dataAnalise: dataHoraReversao,
      revertidaPorAdmin: true,
      dataReversao: dataHoraReversao,
      revertidoPor: adminNome,
      motivoReversao: motivoReversao || undefined,
    };

    // 1. Chamar endpoint dedicado de reversão no backend Cloud SQL (ou fallback para save com permissão admin)
    try {
      let res = await fetch('/api/cloudsql/justificativas/reverter', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ id, motivoReversao }),
      });

      if (!res.ok) {
        res = await fetch('/api/cloudsql/justificativas/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(updatedJust),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        console.warn('Falha ao persistir reversão de falta no servidor:', data);
        return false;
      }
    } catch (err) {
      console.warn('Erro de rede ao salvar reversão de falta:', err);
      return false;
    }

    // 2. Atualizar estado local e localStorage de justificativas
    setJustificativasFaltas(prev => {
      const updated = prev.map(j => String(j.id) === String(id) ? updatedJust : j);
      try {
        localStorage.setItem('arena_justificativasFaltas', JSON.stringify(updated));
      } catch (e) {
        console.warn(e);
      }
      return updated;
    });

    try {
      const currentJusts = justificativasFaltas.map(j => String(j.id) === String(id) ? updatedJust : j);
      await syncState('justificativasFaltas', currentJusts);
    } catch (syncErr) {
      console.warn('Sync justificativasFaltas reversao error:', syncErr);
    }

    // 3. Confirmar a presença do aluno nos registros oficiais (checkinsConfirmados)
    const targetAlunoIdStr = String(targetJust.alunoId);
    const targetAlunoIdNum = Number(targetJust.alunoId);
    const studentToUpdate = alunos.find(a => String(a.id) === targetAlunoIdStr || (a.usuarioId && String(a.usuarioId) === targetAlunoIdStr));

    const dataStr = targetJust.data;
    const horaUsar = targetJust.horario || '19:00';
    const turmaNomeUsar = targetJust.turma || studentToUpdate?.turma || '';
    const turmaIdUsar = targetJust.turmaId ? String(targetJust.turmaId) : (studentToUpdate?.turmaId || '');

    // Prevenção de duplicidade: checar se já existe presença confirmada para o aluno na mesma data
    const jaPossuiCheckinConfirmado = checkinsConfirmados.some(c => {
      const dateOnly = (c.data || (c as any).dataHora || '').split('T')[0];
      const mesmoAluno = String(c.alunoId) === targetAlunoIdStr || (studentToUpdate?.usuarioId && String((c as any).userId) === String(studentToUpdate.usuarioId));
      return mesmoAluno && dateOnly === dataStr;
    });

    if (!jaPossuiCheckinConfirmado) {
      const checkinId = `chk-revert-${targetAlunoIdNum}-${dataStr}-${Date.now()}`;
      const dataHoraStr = `${dataStr}T${horaUsar}:00`;
      const confirmedCheckin: CheckinRequest = {
        id: checkinId,
        alunoId: targetAlunoIdNum,
        alunoNome: targetJust.alunoNome || studentToUpdate?.nome || 'Aluno',
        data: dataStr,
        turma: turmaNomeUsar,
        turmaId: turmaIdUsar,
        status: 'confirmado',
        dataHora: dataHoraStr,
        tipoCheckin: 'aluno',
        userId: studentToUpdate?.userId || (studentToUpdate?.usuarioId ? String(studentToUpdate.usuarioId) : undefined),
        origem: 'manual',
        horario: horaUsar,
      };

      setCheckinsConfirmados(prev => [...prev.filter(c => c.id !== checkinId), confirmedCheckin]);

      // Persistir check-in e status de presencas
      fetch('/api/cloudsql/checkins/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(confirmedCheckin),
      }).catch(err => console.error('Erro ao persistir check-in de reversão:', err));

      fetch('/api/cloudsql/presencas/status', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ alunoId: String(targetAlunoIdNum), data: dataStr, status: 'confirmada', origem: 'manual' }),
      }).catch(err => console.warn('Erro ao atualizar status presenças:', err));
    }

    // 4. Atualizar registro do aluno (adicionar data aos checkins e remover de diasIgnoradosFrequencia)
    if (studentToUpdate) {
      const currentCheckins = Array.isArray(studentToUpdate.checkins) ? studentToUpdate.checkins : [];
      const updatedCheckins = currentCheckins.includes(dataStr)
        ? currentCheckins
        : [...currentCheckins, dataStr];

      const currentIgnorados = Array.isArray(studentToUpdate.diasIgnoradosFrequencia)
        ? studentToUpdate.diasIgnoradosFrequencia
        : [];
      const updatedIgnorados = currentIgnorados.filter(d => d !== dataStr);

      const updatedStudent: Student = {
        ...studentToUpdate,
        checkins: updatedCheckins,
        diasIgnoradosFrequencia: updatedIgnorados,
      };

      setAlunos(prev => prev.map(a => String(a.id) === targetAlunoIdStr ? updatedStudent : a));

      try {
        await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(stripTurmaFields(updatedStudent)),
        });
      } catch (saveErr) {
        console.warn('Erro ao salvar presença do aluno após reversão de falta:', saveErr);
      }
    }

    // 5. Notificar o aluno com guard de duplicidade
    const notifText = `✅ Sua falta na aula do dia ${dataStr} foi REVERTIDA para PRESENÇA pelo Administrador ${adminNome}!`;
    setNotificacoes(prev => {
      const alunoNomeNorm = targetJust.alunoNome.toUpperCase().trim();
      const jaNotificado = prev.some(n =>
        n && ((typeof n.para === 'string' && n.para.toUpperCase().trim() === alunoNomeNorm) || (typeof n.texto === 'string' && n.texto.toUpperCase().includes(alunoNomeNorm))) &&
        (typeof n.texto === 'string' && n.texto.includes(`aula do dia ${dataStr}`)) &&
        (typeof n.texto === 'string' && n.texto.includes('REVERTIDA'))
      );
      if (jaNotificado) return prev;

      return [
        {
          id: Date.now().toString(),
          de: adminNome,
          texto: notifText,
          data: new Date().toLocaleString('pt-BR'),
          para: targetJust.alunoNome,
          visualizada: false
        },
        ...prev
      ];
    });

    console.log(`[Audit] Falta do aluno ${targetJust.alunoNome} na data ${dataStr} revertida para presença pelo Administrador ${adminNome}.`);
    return true;
  };

  // Aluno: Checkin request
  const handleSolicitarCheckin = () => {
    if (!usuarioLogado) return;
    const currentStudent = findCanonicalStudentForUser(usuarioLogado, alunos);

    if (!currentStudent) {
      alert('Cadastro de aluno não localizado para a conta autenticada.');
      return;
    }

    const hojeStr = getSaoPauloDateInfo().dateStr;
    if (bloquearRegistroDuranteRecesso(hojeStr, 'solicitar presença')) return;
    const checkinId = `chk-aluno-${currentStudent.id}-${hojeStr}`;

    const jaConfirmado =
      (Array.isArray(currentStudent.checkins) && currentStudent.checkins.includes(hojeStr)) ||
      checkinsConfirmados.some(
        (c) =>
          (c.id === checkinId || Number(c.alunoId) === Number(currentStudent.id) || String(c.userId) === String(usuarioLogado.id)) &&
          c.data === hojeStr &&
          (c.status === 'confirmado' || c.status === 'confirmada')
      ) ||
      (() => {
        try {
          const rawPres = JSON.parse(localStorage.getItem('arena_presencas') || '[]');
          return rawPres.some(
            (p: any) =>
              (Number(p.alunoId) === Number(currentStudent.id) || String(p.userId) === String(usuarioLogado.id)) &&
              p.data === hojeStr &&
              (p.status === 'confirmada' || p.status === 'confirmado')
          );
        } catch (e) {
          return false;
        }
      })();

    if (jaConfirmado) {
      alert('Sua presença de hoje já está confirmada nos registros oficiais!');
      return;
    }

    const jaSolicitado =
      checkinsPendentes.some(
        (c) =>
          (c.id === checkinId || Number(c.alunoId) === Number(currentStudent.id) || String(c.userId) === String(usuarioLogado.id)) &&
          c.data === hojeStr &&
          (c.status === 'pendente' || !c.status)
      ) ||
      (() => {
        try {
          const rawPending = JSON.parse(localStorage.getItem('arena_checkinsPendentes') || '[]');
          return rawPending.some(
            (c: any) =>
              (Number(c.alunoId) === Number(currentStudent.id) || String(c.userId) === String(usuarioLogado.id)) &&
              c.data === hojeStr &&
              (c.status === 'pendente' || !c.status)
          );
        } catch (e) {
          return false;
        }
      })() ||
      (() => {
        try {
          const rawPres = JSON.parse(localStorage.getItem('arena_presencas') || '[]');
          return rawPres.some(
            (p: any) =>
              (Number(p.alunoId) === Number(currentStudent.id) || String(p.userId) === String(usuarioLogado.id)) &&
              p.data === hojeStr &&
              (p.status === 'pendente' || p.status === 'aguardando' || !p.status)
          );
        } catch (e) {
          return false;
        }
      })();

    if (jaSolicitado) {
      alert('Você já possui uma presença registrada para hoje (na portaria ou no aplicativo) aguardando homologação.');
      return;
    }

    const newCheckin: CheckinRequest = {
      id: checkinId,
      alunoId: currentStudent.id,
      alunoNome: currentStudent.nome,
      data: hojeStr,
      dataHora: new Date().toISOString(),
      status: 'pendente',
      tipoCheckin: 'aluno',
      turma: currentStudent.turma,
      turmaId: currentStudent.turmaId,
      userId: String(usuarioLogado.id),
    };

    setCheckinsPendentes((prev) => [...prev, newCheckin]);

    // Save directly to Cloud SQL
    fetch('/api/cloudsql/checkins/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(newCheckin),
    })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data.code === 'DUPLICATE_ATTENDANCE' || data.code === 'DUPLICATE_PENDING_ATTENDANCE') {
            console.info('Checkin already synchronized in Cloud SQL backend:', data.error);
          }
        }
        window.dispatchEvent(new CustomEvent('arena_system_sync', { detail: { type: 'checkin', checkinId } }));
        window.dispatchEvent(new CustomEvent('arena_firestore_sync', { detail: { type: 'checkin', checkinId } }));
      })
      .catch((err) => console.error('Error persisting checkin request:', err));

    alert('✅ Solicitação de presença enviada! Aguarde a confirmação do seu professor.');
  };

  // Provas / exams answers submissions
  const handleSubmitProvaRespostas = async (provaId: number, respostas: { [qIdx: number]: string }, isAntifraude: boolean = false): Promise<boolean> => {
    if (!usuarioLogado) return false;
    const currentStudent = alunos.find((a) => a.usuarioId === usuarioLogado.id);
    if (!currentStudent) return false;

    try {
      const res = await fetch('/api/cloudsql/exams/submit', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ examId: provaId, alunoId: currentStudent.id, respostas, isAntifraude }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.success === false) {
        const msg = data.error || `Erro ao enviar respostas (HTTP ${res.status})`;
        if (!isAntifraude) {
          alert(`⚠️ ${msg}`);
        }
        fetchLatestData(1, true);
        return false;
      }

      const serverExam: SentExam | undefined = data.exam;
      setProvasEnviadas((prev) =>
        prev.map((p) => {
          if (p.id !== provaId) return p;
          if (serverExam) return serverExam;
          const updatedRespostas = { ...p.respostas, [currentStudent.id]: respostas };
          const updatedNotas = { ...p.notas };
          const updatedAntifraudeFlags = {
            ...(p.antifraudeFlags || {}),
            ...(isAntifraude ? { [currentStudent.id]: true } : {}),
          };
          return { ...p, respostas: updatedRespostas, notas: updatedNotas, antifraudeFlags: updatedAntifraudeFlags };
        })
      );

      const finalScore = serverExam?.notas?.[currentStudent.id];
      if (finalScore !== undefined && finalScore !== null) {
        setAlunos((currentAlunos) =>
          currentAlunos.map((a) => {
            if (a.id === currentStudent.id) {
              const updatedStu = { ...a, notaAvaliacao: finalScore, mediaGeral: finalScore };
              fetch('/api/cloudsql/students/save', {
                method: 'POST',
                headers: getAuthHeaders(),
                body: JSON.stringify(stripTurmaFields(updatedStu)),
              }).catch((err) => console.error('Error saving student grade in Cloud SQL:', err));
              return updatedStu;
            }
            return a;
          })
        );
      }

      return true;
    } catch (err) {
      console.error('Error submitting exam to Cloud SQL:', err);
      if (!isAntifraude) {
        alert('Erro de conexão ao enviar suas respostas. Verifique sua internet e tente novamente.');
      }
      return false;
    }
  };

  // Admin: Student CRUD helpers
  const handleAddAluno = (
    fields: Omit<Student, 'id' | 'usuarioId' | 'checkins' | 'pontosCompeticao' | 'notaAvaliacao' | 'mediaGeral' | 'medalhasOuro' | 'medalhasPrata' | 'medalhasBronze'>,
    foto: string
  ) => {
    const novoId = Math.max(...alunos.map((a) => a.id), 0) + 1;
    const cleanCpf = fields.cpf && !fields.cpf.startsWith('INF-') ? fields.cpf.replace(/\D/g, '') : '';
    const cleanEmail = fields.email ? fields.email.trim().toLowerCase() : '';

    // REGRA 3: Check if a User already exists with matching CPF or Email (NUNCA usar nome para pular duplicidade)
    const existingUser = usuarios.find((u) => {
      const uCpfClean = u.cpf && !u.cpf.startsWith('INF-') ? u.cpf.replace(/\D/g, '') : '';
      const uEmail = u.email ? u.email.trim().toLowerCase() : '';

      if (cleanCpf && cleanCpf.length === 11 && cleanCpf !== '00000000000' && uCpfClean && cleanCpf === uCpfClean) return true;
      if (cleanEmail && !cleanEmail.endsWith('@arena.com') && uEmail && cleanEmail === uEmail) return true;
      return false;
    });

    let linkedUserId: number;

    const todaySp = getSaoPauloDateInfo().dateStr;
    const nowIsoStr = new Date().toISOString();

    if (existingUser) {
      linkedUserId = existingUser.id;
      setUsuarios((prev) =>
        prev.map((u) => (u.id === existingUser.id ? { ...u, aprovado: true, status: 'ativo' as const, tipo: 'aluno' } : u))
      );
    } else {
      linkedUserId = Math.max(...usuarios.map((u) => u.id), 0) + 1;
      const newUser: User = {
        id: linkedUserId,
        senha: '1234567',
        nome: fields.nome,
        email: fields.email || `aluno${novoId}@arena.com`,
        cpf: fields.cpf || '',
        dataNascimento: fields.dataNascimento || '',
        whatsapp: fields.whatsapp || '',
        fotoPerfil: foto || '',
        endereco: '',
        tipoSangue: '',
        alergico: '',
        faixa: fields.faixa || 'Faixa Branca',
        tipo: 'aluno',
        aprovado: true,
        contatoEmergenciaNome: fields.contatoEmergenciaNome || '',
        contatoEmergenciaTelefone: fields.contatoEmergenciaTelefone || '',
        professorResponsavelId: fields.professorResponsavelId,
        professorResponsavelNome: fields.professorResponsavelNome,
        dataCadastro: todaySp,
        dataInscricao: todaySp,
        createdAt: nowIsoStr,
      };
      setUsuarios((prev) => [...prev, newUser]);
    }

    const novoAluno: Student = {
      ...fields,
      id: novoId,
      usuarioId: linkedUserId,
      userId: existingUser?.uid || String(linkedUserId),
      uid: existingUser?.uid || String(linkedUserId),
      fotoPerfil: foto,
      checkins: [],
      pontosCompeticao: 0,
      notaAvaliacao: null,
      mediaGeral: 0,
      medalhasOuro: 0,
      medalhasPrata: 0,
      medalhasBronze: 0,
      ativo: true,
      dataCadastro: todaySp,
      dataInicioTreino: todaySp,
      createdAt: nowIsoStr,
      isExplicitTurmaUpdate: true,
    };
    setAlunos((prev) => [...prev, novoAluno]);

    // Persist to Cloud SQL
    fetch('/api/cloudsql/students/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(novoAluno),
    }).catch((err) => console.warn('Cloud SQL student save err:', err));

    if (!existingUser) {
      fetch('/api/cloudsql/users/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          id: linkedUserId,
          uid: String(linkedUserId),
          nome: fields.nome,
          email: fields.email || `aluno${novoId}@arena.com`,
          tipo: 'aluno',
          status: 'ativo',
          aprovado: true,
        }),
      }).catch((err) => console.warn('Cloud SQL user save err:', err));
    }

    // REGRA 7: Sincronizar tabela usuario_turmas chamando rota de sincronização
    const finalTurmaIds = Array.isArray(novoAluno.turmaIds) && novoAluno.turmaIds.length > 0
      ? novoAluno.turmaIds
      : (novoAluno.turmaId ? [String(novoAluno.turmaId)] : []);
    const finalTurmas = Array.isArray(novoAluno.turmas) && novoAluno.turmas.length > 0
      ? novoAluno.turmas
      : (novoAluno.turma ? [novoAluno.turma] : []);

    if (finalTurmaIds.length > 0 || finalTurmas.length > 0) {
      fetch('/api/cloudsql/usuario-turmas/sync', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          usuarioId: linkedUserId,
          turmaIds: finalTurmaIds,
          turmas: finalTurmas,
        }),
      }).catch((err) => console.warn('Cloud SQL usuario-turmas sync err:', err));
    }
  };

  const handleToggleStatus = (id: number) => {
    const student = alunos.find((a) => a.id === id);
    if (!student) return;
    const newAtivo = !student.ativo;

    setAlunos((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ativo: newAtivo, status: newAtivo ? 'ativo' : 'inativo' } : a))
    );

    fetch('/api/cloudsql/students/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(stripTurmaFields({ ...student, ativo: newAtivo, status: newAtivo ? 'ativo' : 'inativo' })),
    }).catch((err) => console.warn('Cloud SQL student toggle status err:', err));
  };

  const handleDeletarAluno = async (id: number) => {
    const student = alunos.find((a) => a.id === id);
    if (!student) return;

    const studentCpfClean = student.cpf ? student.cpf.replace(/\D/g, '') : '';
    const linkedUser = usuarios.find((u) => {
      if (student.usuarioId != null && Number(u.id) === Number(student.usuarioId)) return true;
      if (student.uid && u.uid && String(u.uid) === String(student.uid)) return true;
      if (studentCpfClean && u.cpf && u.cpf.replace(/\D/g, '') === studentCpfClean) return true;
      return false;
    });

    if (linkedUser?.tipo === 'admin' || linkedUser?.email === 'admin@admin.com') {
      alert('A conta administradora é a conta base da plataforma e não pode ser excluída.');
      return;
    }

    try {
      const headers = await getFreshAuthHeaders();

      // 1. Send DELETE request to Cloud SQL API first
      const res = await fetch(`/api/cloudsql/students/${id}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.success === false) {
        const errorMsg = data.error || data.details || `Erro ${res.status} ao excluir aluno.`;
        alert(`⚠️ Não foi possível excluir o aluno: ${errorMsg}`);
        return;
      }

      // 2. Only on HTTP 2xx success: update React state & purge local storage caches
      const sNameNorm = student.nome ? student.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

      const nextAlunos = alunos.filter((a) => a.id !== id);
      const nextUsers = usuarios.filter((u) => {
        if (student.usuarioId != null && Number(u.id) === Number(student.usuarioId)) return false;
        if (linkedUser && Number(u.id) === Number(linkedUser.id)) return false;
        const uNameNorm = u.nome ? u.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";
        if (sNameNorm && uNameNorm === sNameNorm && u.tipo === 'aluno') return false;
        return true;
      });

      setAlunos(nextAlunos);
      setUsuarios(nextUsers);

      // Update local storage caches with lightweight DTOs
      persistLightweightAlunosCache(nextAlunos);
      persistLightweightUsersCache(nextUsers);

      // Purge carteirinha from local cache
      removeCarteirinhaFromLocalCache(linkedUser?.id || student.usuarioId, student.id, studentCpfClean);

      // Cascade delete non-historical local UI state
      setCheckinsPendentes((prev) => prev.filter(c => Number(c.alunoId) !== Number(id) && (!c.alunoNome || c.alunoNome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") !== sNameNorm)));
      setNotificacoes((prev) => prev.filter(n => Number(n.usuarioId) !== Number(id) && Number(n.destinatarioId) !== Number(id)));

      alert(`✅ O aluno "${student.nome}" e seus registros foram excluídos com sucesso!`);
    } catch (err: any) {
      alert(`⚠️ Erro de rede ou servidor ao tentar excluir o aluno: ${err?.message || String(err)}`);
    }
  };

  const handleUpdateAluno = async (id: number, updatedFields: Partial<Student> & { tipo?: UserRole }): Promise<boolean> => {
    // Standardize name to upper case if present
    const cleanedFields = { ...updatedFields };
    if (cleanedFields.nome) {
      cleanedFields.nome = cleanedFields.nome.trim().toUpperCase();
    }
    if (cleanedFields.contatoEmergenciaNome) {
      cleanedFields.contatoEmergenciaNome = cleanedFields.contatoEmergenciaNome.trim().toUpperCase();
    }

    const targetStudent = alunos.find((a) => Number(a.id) === Number(id));
    if (!targetStudent) {
      alert('Erro: Aluno não localizado no sistema.');
      return false;
    }

    const oldCpfClean = targetStudent.cpf ? targetStudent.cpf.replace(/\D/g, '') : '';
    const newCpfClean = cleanedFields.cpf ? cleanedFields.cpf.replace(/\D/g, '') : oldCpfClean;
    const oldEmailClean = targetStudent.email ? targetStudent.email.trim().toLowerCase() : '';
    const newEmailClean = cleanedFields.email ? cleanedFields.email.trim().toLowerCase() : oldEmailClean;

    // Step 1: Find if a direct canonical user link already exists for this student
    const directLinkedUserId = targetStudent.usuarioId ? Number(targetStudent.usuarioId) : null;
    let existingUser: User | null = null;

    if (directLinkedUserId != null) {
      existingUser = usuarios.find((u) => Number(u.id) === directLinkedUserId) || null;
    }

    // If targetStudent is Yuri Cruz / Master Admin, associate with Master Admin user
    const isTargetMasterAdmin =
      (directLinkedUserId != null && directLinkedUserId === MASTER_ADMIN_USER_ID) ||
      Number(targetStudent.id) === MASTER_ADMIN_USER_ID ||
      targetStudent.uid === MASTER_ADMIN_UID ||
      (targetStudent.nome && (targetStudent.nome.toUpperCase().includes('YURI CRUZ') || targetStudent.nome.toUpperCase().includes('URI CRUZ')) && Boolean(usuarioLogado && (usuarioLogado.id === MASTER_ADMIN_USER_ID || usuarioLogado.tipo === 'admin')));

    if (!existingUser && isTargetMasterAdmin) {
      existingUser = usuarios.find((u) => Number(u.id) === MASTER_ADMIN_USER_ID || u.uid === MASTER_ADMIN_UID || isProtectedMasterAdminUser(u)) || null;
    }

    // Step 2: If no direct link exists yet, find regular user by CPF or Email
    // CRITICAL SECURITY RULE: NEVER match or link an admin/Master Admin user via loose CPF/Email!
    if (!existingUser) {
      existingUser = usuarios.find((u) => {
        if (isProtectedMasterAdminUser(u) || u.id === MASTER_ADMIN_USER_ID || u.uid === MASTER_ADMIN_UID || u.tipo === 'admin') {
          return false;
        }
        if (oldCpfClean && oldCpfClean.length === 11 && oldCpfClean !== '00000000000' && u.cpf && u.cpf.replace(/\D/g, '') === oldCpfClean) return true;
        if (newCpfClean && newCpfClean.length === 11 && newCpfClean !== '00000000000' && u.cpf && u.cpf.replace(/\D/g, '') === newCpfClean) return true;
        if (oldEmailClean && !oldEmailClean.endsWith('@arena.com') && oldEmailClean !== MASTER_ADMIN_EMAIL.toLowerCase() && u.email && u.email.trim().toLowerCase() === oldEmailClean) return true;
        if (newEmailClean && !newEmailClean.endsWith('@arena.com') && newEmailClean !== MASTER_ADMIN_EMAIL.toLowerCase() && u.email && u.email.trim().toLowerCase() === newEmailClean) return true;
        return false;
      }) || null;
    }

    let matchedUserId: number | null = existingUser ? existingUser.id : (directLinkedUserId || null);
    const newTipo: UserRole = (cleanedFields.tipo as UserRole) || (targetStudent.tipo as UserRole) || 'aluno';
    const isInstrutor = newTipo === 'instrutor';
    const isAluno = newTipo === 'aluno';

    // Resolve turma for aluno or clear for staff
    let resolvedTurmaNome = '';
    let resolvedTurmaId = '';
    let resolvedTurmas: string[] = [];
    let resolvedTurmaIds: string[] = [];
    let resolvedProfId = cleanedFields.professorResponsavelId || targetStudent.professorResponsavelId;
    let resolvedProfNome = cleanedFields.professorResponsavelNome || targetStudent.professorResponsavelNome;

    const isExplicitTurmaUpdate = (cleanedFields as any).turmaIds !== undefined || (cleanedFields as any).isExplicitTurmaUpdate === true;
    const existingTurmaIds = new Set(turmas.map((t) => String(t.id)));
    if (isAluno) {
      if (isExplicitTurmaUpdate) {
        resolvedTurmaIds = Array.isArray((cleanedFields as any).turmaIds)
          ? (cleanedFields as any).turmaIds
              .map((t: any) => String(t).trim())
              .filter((tid: string) => {
                const ok = existingTurmaIds.has(tid);
                if (!ok) console.warn(`[handleUpdateAluno] Ignorando turmaId que não existe no cadastro de turmas: "${tid}"`);
                return ok;
              })
          : [];
        resolvedTurmas = resolvedTurmaIds
          .map((tid: string) => turmas.find((t) => String(t.id) === tid)?.nome)
          .filter(Boolean) as string[];
        resolvedTurmaId = resolvedTurmaIds[0] || '';
        resolvedTurmaNome = resolvedTurmas.join(', ');
      } else if (Array.isArray((cleanedFields as any).turmas)) {
        const rawNames = (cleanedFields as any).turmas.map((t: any) => String(t).trim()).filter(Boolean);
        const matched = rawNames.map((tName: string) => {
          const found = turmas.find((t) => t.nome === tName || String(t.id) === String(tName));
          if (!found) {
            console.warn(`[handleUpdateAluno] Ignorando turma com nome não encontrado: "${tName}"`);
            return null;
          }
          return found;
        }).filter(Boolean);
        resolvedTurmaIds = matched.map((t: any) => String(t.id));
        resolvedTurmas = matched.map((t: any) => t.nome);
        resolvedTurmaId = resolvedTurmaIds[0] || '';
        resolvedTurmaNome = resolvedTurmas.join(', ');
      } else {
        // Not modifying turmas: PRESERVE canonical selection without blind fallback or reset
        resolvedTurmaIds = Array.isArray(targetStudent.turmaIds)
          ? targetStudent.turmaIds.map((t: any) => String(t).trim()).filter(Boolean)
          : (targetStudent.turmaId ? [String(targetStudent.turmaId)] : []);
        resolvedTurmas = Array.isArray(targetStudent.turmas) && targetStudent.turmas.length > 0
          ? targetStudent.turmas
          : resolvedTurmaIds.map((tid) => turmas.find((t) => String(t.id) === tid)?.nome || tid);
        resolvedTurmaId = resolvedTurmaIds[0] || targetStudent.turmaId || '';
        resolvedTurmaNome = resolvedTurmas.join(', ') || targetStudent.turma || '';
      }
    } else {
      resolvedTurmaNome = '';
      resolvedTurmaId = '';
      resolvedTurmas = [];
      resolvedTurmaIds = [];
      if (isInstrutor) {
        resolvedProfId = MASTER_ADMIN_USER_ID;
        resolvedProfNome = MASTER_ADMIN_NAME;
      }
    }

    const finalDataInicio = (cleanedFields as any).dataInicioTreino || targetStudent.dataInicioTreino || targetStudent.dataCadastro || getSaoPauloDateInfo().dateStr;

    const updatedStudentData: Student = {
      ...targetStudent,
      ...cleanedFields,
      tipo: newTipo,
      turma: resolvedTurmaNome,
      turmaId: resolvedTurmaId,
      turmas: resolvedTurmas,
      turmaIds: resolvedTurmaIds,
      dataInicioTreino: finalDataInicio,
      professorResponsavelId: resolvedProfId,
      professorResponsavelNome: resolvedProfNome,
      usuarioId: matchedUserId || (targetStudent.usuarioId && Number(targetStudent.usuarioId) !== MASTER_ADMIN_USER_ID ? targetStudent.usuarioId : null),
      ativo: cleanedFields.ativo !== undefined ? cleanedFields.ativo : (targetStudent.ativo ?? true),
      naoPossuiWhatsapp: cleanedFields.naoPossuiWhatsapp !== undefined ? cleanedFields.naoPossuiWhatsapp : (targetStudent.naoPossuiWhatsapp ?? (!targetStudent.whatsapp)),
    };

    try {
      // REGRA 7: AWAIT backend confirmation before updating local state
      const studentPayload = isExplicitTurmaUpdate
        ? { ...updatedStudentData, isExplicitTurmaUpdate: true }
        : stripTurmaFields(updatedStudentData);

      const response = await fetch('/api/cloudsql/students/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(studentPayload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        const errorMsg = data.error || data.details || 'Falha ao salvar ficha no servidor.';
        alert(`Erro ao salvar cadastro do aluno: ${errorMsg}`);
        return false;
      }

      // Also save corresponding user
      if (existingUser) {
        const isMaster = isProtectedMasterAdminUser(existingUser) || existingUser.id === MASTER_ADMIN_USER_ID || existingUser.uid === MASTER_ADMIN_UID;
        const isAdminUser = isMaster || existingUser.tipo === 'admin';

        const updatedUser: User = {
          ...existingUser,
          nome: isMaster ? (existingUser.nome || MASTER_ADMIN_NAME) : (cleanedFields.nome !== undefined ? cleanedFields.nome : existingUser.nome),
          email: isMaster ? (existingUser.email || MASTER_ADMIN_EMAIL) : (cleanedFields.email !== undefined ? cleanedFields.email : existingUser.email),
          cpf: isMaster ? (existingUser.cpf || '00000000000') : (cleanedFields.cpf !== undefined ? cleanedFields.cpf : existingUser.cpf),
          fotoPerfil: cleanedFields.fotoPerfil !== undefined ? cleanedFields.fotoPerfil : existingUser.fotoPerfil,
          isCpfProvisorio: isMaster ? false : (cleanedFields.isCpfProvisorio !== undefined ? cleanedFields.isCpfProvisorio : existingUser.isCpfProvisorio),
          cpfProvisorioSubstituidoEm: cleanedFields.cpfProvisorioSubstituidoEm !== undefined ? cleanedFields.cpfProvisorioSubstituidoEm : existingUser.cpfProvisorioSubstituidoEm,
          cpfProvisorioSubstituidoPor: cleanedFields.cpfProvisorioSubstituidoPor !== undefined ? cleanedFields.cpfProvisorioSubstituidoPor : existingUser.cpfProvisorioSubstituidoPor,
          cpfProvisorioAnterior: cleanedFields.cpfProvisorioAnterior !== undefined ? cleanedFields.cpfProvisorioAnterior : existingUser.cpfProvisorioAnterior,
          dataNascimento: cleanedFields.dataNascimento !== undefined ? cleanedFields.dataNascimento : existingUser.dataNascimento,
          whatsapp: cleanedFields.whatsapp !== undefined ? cleanedFields.whatsapp : existingUser.whatsapp,
          naoPossuiWhatsapp: cleanedFields.naoPossuiWhatsapp !== undefined ? cleanedFields.naoPossuiWhatsapp : (existingUser.naoPossuiWhatsapp ?? (!existingUser.whatsapp)),
          faixa: cleanedFields.faixa !== undefined ? cleanedFields.faixa : existingUser.faixa,
          tipo: isAdminUser ? existingUser.tipo : newTipo,
          turma: isAdminUser ? existingUser.turma : resolvedTurmaNome,
          turmaId: isAdminUser ? existingUser.turmaId : resolvedTurmaId,
          turmas: isAdminUser ? existingUser.turmas : resolvedTurmas,
          turmaIds: isAdminUser ? existingUser.turmaIds : resolvedTurmaIds,
          contatoEmergenciaNome: cleanedFields.contatoEmergenciaNome !== undefined ? cleanedFields.contatoEmergenciaNome : existingUser.contatoEmergenciaNome,
          contatoEmergenciaTelefone: cleanedFields.contatoEmergenciaTelefone !== undefined ? cleanedFields.contatoEmergenciaTelefone : existingUser.contatoEmergenciaTelefone,
          professorResponsavelId: isAdminUser ? existingUser.professorResponsavelId : resolvedProfId,
          professorResponsavelNome: isAdminUser ? existingUser.professorResponsavelNome : resolvedProfNome,
          aprovado: true,
          status: 'ativo' as const,
        };

        const userPayload = isExplicitTurmaUpdate && !isAdminUser
          ? { ...updatedUser, isExplicitTurmaUpdate: true }
          : stripTurmaFields(updatedUser);

        const userRes = await fetch('/api/cloudsql/users/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(userPayload),
        });

        const userData = await userRes.json().catch(() => ({}));
        if (!userRes.ok || userData.success === false) {
          const errorMsg = userData.error || userData.details || 'Falha ao sincronizar usuário correspondente no servidor.';
          alert(`Erro ao atualizar cadastro: ${errorMsg}`);
          return false;
        }

        setUsuarios((currentUsers) => {
          const next = currentUsers.map((u) => (Number(u.id) === Number(existingUser.id) ? updatedUser : u));
          if (
            usuarioLogado &&
            (Number(usuarioLogado.id) === Number(existingUser.id) ||
              (usuarioLogado.cpf && existingUser.cpf && (isProvisionalCpf(usuarioLogado.cpf) ? usuarioLogado.cpf.toUpperCase() === existingUser.cpf.toUpperCase() : usuarioLogado.cpf.replace(/\D/g, '') === existingUser.cpf.replace(/\D/g, ''))))
          ) {
            setUsuarioLogado(updatedUser);
            persistSessionUser(updatedUser);
          }
          persistLightweightUsersCache(next);
          return next;
        });
      }

      setAlunos((prev) => {
        const next = prev.map((aluno) => (Number(aluno.id) === Number(id) ? updatedStudentData : aluno));
        persistLightweightAlunosCache(next);
        return next;
      });

      // Update Professores list if necessary
      setProfessores((prev) => {
        let next = prev.map((p) => {
          const matches =
            (matchedUserId && Number(p.id) === Number(matchedUserId)) ||
            Number(p.id) === Number(id);

          if (matches) {
            return {
              ...p,
              nome: cleanedFields.nome !== undefined ? cleanedFields.nome : p.nome,
              email: cleanedFields.email !== undefined ? cleanedFields.email : p.email,
              fotoPerfil: cleanedFields.fotoPerfil !== undefined ? cleanedFields.fotoPerfil : p.fotoPerfil,
              tipo: newTipo,
              faixa: cleanedFields.faixa !== undefined ? cleanedFields.faixa : p.faixa,
            };
          }
          return p;
        });

        if (newTipo === 'professor' || newTipo === 'instrutor') {
          const exists = next.some((p) => (matchedUserId && Number(p.id) === Number(matchedUserId)) || Number(p.id) === Number(id));
          if (!exists) {
            next.push({
              id: matchedUserId || id,
              nome: cleanedFields.nome || targetStudent.nome,
              email: cleanedFields.email || targetStudent.email || '',
              tipo: newTipo,
              aprovado: true,
            });
          }
        } else if (newTipo === 'aluno' || newTipo === 'admin') {
          next = next.filter((p) => Number(p.id) !== Number(id) && (matchedUserId ? Number(p.id) !== Number(matchedUserId) : true));
        }

        persistLightweightProfessoresCache(next);
        return next;
      });

      // Audit log if profile changed
      if (targetStudent.tipo && targetStudent.tipo !== newTipo) {
        const newLog: AuditLog = {
          id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          timestamp: new Date().toISOString(),
          usuarioId: usuarioLogado?.id || 349,
          usuarioNome: usuarioLogado?.nome || 'Administrador',
          usuarioEmail: usuarioLogado?.email || 'admin@admin.com',
          acao: 'MIGRACAO_PERFIL',
          modulo: 'Competidores',
          descricao: `Perfil de ${targetStudent.nome} migrado de ${targetStudent.tipo} para ${newTipo}.`,
          dadosAnteriores: { tipo: targetStudent.tipo, turma: targetStudent.turma },
          dadosNovos: { tipo: newTipo, turma: resolvedTurmaNome, dataInicioTreino: finalDataInicio },
        };
        setAuditLogs((prev) => [newLog, ...prev]);
      }

      // Auditoria de alteração de turmas (Item 28)
      const prevAlunoTurmaIds = Array.isArray(targetStudent.turmaIds)
        ? targetStudent.turmaIds.map((t: any) => String(t).trim()).filter(Boolean)
        : (targetStudent.turmaId ? [String(targetStudent.turmaId).trim()] : []);
      const turmaListChanged = isExplicitTurmaUpdate && (
        prevAlunoTurmaIds.length !== resolvedTurmaIds.length ||
        prevAlunoTurmaIds.some((tid) => !resolvedTurmaIds.includes(tid)) ||
        resolvedTurmaIds.some((tid) => !prevAlunoTurmaIds.includes(tid))
      );

      if (turmaListChanged) {
        const prevNames = prevAlunoTurmaIds.map((tid) => turmas.find((t) => String(t.id) === tid)?.nome || tid);
        const nextNames = resolvedTurmas;
        const added = nextNames.filter((n) => !prevNames.includes(n));
        const removed = prevNames.filter((n) => !nextNames.includes(n));

        const turmaLog: AuditLog = {
          id: `log_turma_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          timestamp: new Date().toISOString(),
          usuarioId: usuarioLogado?.id || 349,
          usuarioNome: usuarioLogado?.nome || 'Administrador',
          usuarioEmail: usuarioLogado?.email || 'admin@admin.com',
          acao: 'ATUALIZACAO_TURMAS',
          modulo: 'Turmas',
          descricao: `Turmas de ${targetStudent.nome} alteradas: [${nextNames.join(', ')}]. Removidas: [${removed.join(', ')}]. Adicionadas: [${added.join(', ')}].`,
          dadosAnteriores: { turmaIds: prevAlunoTurmaIds, turmas: prevNames },
          dadosNovos: { turmaIds: resolvedTurmaIds, turmas: nextNames, adicionadas: added, removidas: removed },
        };
        setAuditLogs((prev) => [turmaLog, ...prev]);
      }

      // REGRA 7: Sincronizar tabela usuario_turmas apenas quando turmas forem explicitamente alteradas
      const syncUid = matchedUserId || targetStudent.usuarioId || id;
      if (syncUid && (isExplicitTurmaUpdate || (cleanedFields as any).turmas !== undefined)) {
        await fetch('/api/cloudsql/usuario-turmas/sync', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            usuarioId: syncUid,
            turmaIds: isAluno ? resolvedTurmaIds : [],
            turmas: isAluno ? resolvedTurmas : [],
          }),
        }).catch((err) => console.warn('Cloud SQL usuario-turmas sync err:', err));
      }

      alert('Ficha atualizada com sucesso!');
      return true;
    } catch (err) {
      console.error('Erro de conexão ao salvar aluno:', err);
      alert('Erro de conexão ao salvar cadastro no servidor.');
      return false;
    }
  };

  const handleUpdateUsuario = async (id: number, updatedFields: Partial<User>): Promise<boolean> => {
    const cleanedFields = { ...updatedFields };
    if (cleanedFields.nome) {
      cleanedFields.nome = cleanedFields.nome.trim().toUpperCase();
    }
    if (cleanedFields.contatoEmergenciaNome) {
      cleanedFields.contatoEmergenciaNome = cleanedFields.contatoEmergenciaNome.trim().toUpperCase();
    }

    const targetUser = usuarios.find((u) => Number(u.id) === Number(id));
    if (!targetUser) {
      alert('Erro: Usuário não localizado no sistema.');
      return false;
    }

    const oldTipo = targetUser.tipo || 'aluno';
    const newTipo = cleanedFields.tipo || oldTipo;
    const isInstrutor = newTipo === 'instrutor';
    const isAluno = newTipo === 'aluno';

    // Resolve turma for aluno or clear for staff
    let resolvedTurmaNome = '';
    let resolvedTurmaId = '';
    let resolvedTurmas: string[] = [];
    let resolvedTurmaIds: string[] = [];
    let resolvedProfId = cleanedFields.professorResponsavelId !== undefined ? cleanedFields.professorResponsavelId : targetUser.professorResponsavelId;
    let resolvedProfNome = cleanedFields.professorResponsavelNome !== undefined ? cleanedFields.professorResponsavelNome : targetUser.professorResponsavelNome;

    const isExplicitUserTurmaUpdate = (cleanedFields as any).turmaIds !== undefined || (cleanedFields as any).isExplicitTurmaUpdate === true;
    const existingTurmaIds = new Set(turmas.map((t) => String(t.id)));
    if (isAluno) {
      if (isExplicitUserTurmaUpdate) {
        resolvedTurmaIds = Array.isArray((cleanedFields as any).turmaIds)
          ? (cleanedFields as any).turmaIds
              .map((t: any) => String(t).trim())
              .filter((tid: string) => {
                const ok = existingTurmaIds.has(tid);
                if (!ok) console.warn(`[handleUpdateUsuario] Ignorando turmaId que não existe no cadastro de turmas: "${tid}"`);
                return ok;
              })
          : [];
        resolvedTurmas = resolvedTurmaIds
          .map((tid: string) => turmas.find((t) => String(t.id) === tid)?.nome)
          .filter(Boolean) as string[];
        resolvedTurmaId = resolvedTurmaIds[0] || '';
        resolvedTurmaNome = resolvedTurmas.join(', ');
      } else if (Array.isArray((cleanedFields as any).turmas)) {
        const rawNames = (cleanedFields as any).turmas.map((t: any) => String(t).trim()).filter(Boolean);
        const matched = rawNames.map((tName: string) => {
          const found = turmas.find((t) => t.nome === tName || String(t.id) === String(tName));
          if (!found) {
            console.warn(`[handleUpdateUsuario] Ignorando turma com nome não encontrado: "${tName}"`);
            return null;
          }
          return found;
        }).filter(Boolean);
        resolvedTurmaIds = matched.map((t: any) => String(t.id));
        resolvedTurmas = matched.map((t: any) => t.nome);
        resolvedTurmaId = resolvedTurmaIds[0] || '';
        resolvedTurmaNome = resolvedTurmas.join(', ');
      } else {
        // Not modifying turmas: PRESERVE canonical selection without blind fallback or reset
        resolvedTurmaIds = Array.isArray(targetUser.turmaIds)
          ? targetUser.turmaIds.map((t: any) => String(t).trim()).filter(Boolean)
          : (targetUser.turmaId ? [String(targetUser.turmaId)] : []);
        resolvedTurmas = Array.isArray(targetUser.turmas) && targetUser.turmas.length > 0
          ? targetUser.turmas
          : resolvedTurmaIds.map((tid) => turmas.find((t) => String(t.id) === tid)?.nome || tid);
        resolvedTurmaId = resolvedTurmaIds[0] || targetUser.turmaId || '';
        resolvedTurmaNome = resolvedTurmas.join(', ') || targetUser.turma || '';
      }
    } else {
      resolvedTurmaNome = '';
      resolvedTurmaId = '';
      resolvedTurmas = [];
      resolvedTurmaIds = [];
      if (isInstrutor) {
        resolvedProfId = 349;
        resolvedProfNome = 'PROFESSOR YURI CRUZ';
      }
    }

    const finalDataInicio = (cleanedFields as any).dataInicioTreino || (targetUser as any).dataInicioTreino || targetUser.dataCadastro || getSaoPauloDateInfo().dateStr;

    const updatedUserData: User = {
      ...targetUser,
      ...cleanedFields,
      naoPossuiWhatsapp: cleanedFields.naoPossuiWhatsapp !== undefined ? cleanedFields.naoPossuiWhatsapp : (targetUser.naoPossuiWhatsapp ?? (!targetUser.whatsapp)),
      tipo: newTipo,
      turma: resolvedTurmaNome,
      turmaId: resolvedTurmaId,
      turmas: resolvedTurmas,
      turmaIds: resolvedTurmaIds,
      professorResponsavelId: resolvedProfId,
      professorResponsavelNome: resolvedProfNome,
    };

    try {
      // REGRA 7: AWAIT backend confirmation before updating local state
      const userPayload = isExplicitUserTurmaUpdate
        ? { ...updatedUserData, isExplicitTurmaUpdate: true }
        : stripTurmaFields(updatedUserData);

      const response = await fetch('/api/cloudsql/users/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(userPayload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        const errorMsg = data.error || data.details || 'Falha ao salvar usuário no servidor.';
        alert(`Erro ao salvar cadastro: ${errorMsg}`);
        return false;
      }

      const oldCpfClean = targetUser.cpf
        ? (isProvisionalCpf(targetUser.cpf) ? targetUser.cpf.toUpperCase() : targetUser.cpf.replace(/\D/g, ''))
        : '';
      const newCpfClean = cleanedFields.cpf
        ? (isProvisionalCpf(cleanedFields.cpf) ? cleanedFields.cpf.toUpperCase() : cleanedFields.cpf.replace(/\D/g, ''))
        : oldCpfClean;
      const oldEmailClean = targetUser.email ? targetUser.email.trim().toLowerCase() : '';
      const newEmailClean = cleanedFields.email ? cleanedFields.email.trim().toLowerCase() : oldEmailClean;

      setUsuarios((prev) => {
        const next = prev.map((u) => {
          if (Number(u.id) === Number(id)) {
            const updated = { ...u, ...cleanedFields, tipo: newTipo, turma: resolvedTurmaNome, turmaId: resolvedTurmaId, turmas: resolvedTurmas, turmaIds: resolvedTurmaIds, professorResponsavelId: resolvedProfId, professorResponsavelNome: resolvedProfNome };

            if (
              usuarioLogado &&
              (Number(usuarioLogado.id) === Number(id) ||
                (usuarioLogado.email && u.email && usuarioLogado.email.toLowerCase() === u.email.toLowerCase()))
            ) {
              setUsuarioLogado(updated);
              persistSessionUser(updated);
            }
            return updated;
          }
          return u;
        });
        persistLightweightUsersCache(next);
        return next;
      });

      // Atomic Student record migration & sync (preserve identity and history)
      const existingStudentIndex = alunos.findIndex((a) => {
        if (!a) return false;
        if (a.usuarioId != null && (Number(a.usuarioId) === Number(id) || String(a.usuarioId) === String(id))) return true;
        if (Number(a.id) === Number(id) || String(a.id) === String(id)) return true;
        if (targetUser.uid && a.uid && String(a.uid) === String(targetUser.uid)) return true;
        if (oldCpfClean && (isProvisionalCpf(oldCpfClean) ? a.cpf?.toUpperCase() === oldCpfClean : (oldCpfClean.length === 11 && a.cpf && a.cpf.replace(/\D/g, '') === oldCpfClean))) return true;
        if (newCpfClean && (isProvisionalCpf(newCpfClean) ? a.cpf?.toUpperCase() === newCpfClean : (newCpfClean.length === 11 && a.cpf && a.cpf.replace(/\D/g, '') === newCpfClean))) return true;
        if (oldEmailClean && !oldEmailClean.endsWith('@arena.com') && a.email && a.email.trim().toLowerCase() === oldEmailClean) return true;
        if (newEmailClean && !newEmailClean.endsWith('@arena.com') && a.email && a.email.trim().toLowerCase() === newEmailClean) return true;
        return false;
      });

      let studentToSave: Student | null = null;
      if (isAluno) {
        if (existingStudentIndex >= 0) {
          const currentA = alunos[existingStudentIndex];
          studentToSave = {
            ...currentA,
            usuarioId: id,
            userId: targetUser.uid || currentA.userId || currentA.uid || String(id),
            uid: targetUser.uid || currentA.uid || currentA.userId || String(id),
            nome: cleanedFields.nome !== undefined ? cleanedFields.nome : currentA.nome,
            email: cleanedFields.email !== undefined ? cleanedFields.email : currentA.email,
            cpf: cleanedFields.cpf !== undefined ? cleanedFields.cpf : currentA.cpf,
            fotoPerfil: cleanedFields.fotoPerfil !== undefined ? cleanedFields.fotoPerfil : currentA.fotoPerfil,
            dataNascimento: cleanedFields.dataNascimento !== undefined ? cleanedFields.dataNascimento : currentA.dataNascimento,
            whatsapp: cleanedFields.whatsapp !== undefined ? cleanedFields.whatsapp : currentA.whatsapp,
            naoPossuiWhatsapp: cleanedFields.naoPossuiWhatsapp !== undefined ? cleanedFields.naoPossuiWhatsapp : (currentA.naoPossuiWhatsapp ?? (!currentA.whatsapp)),
            faixa: cleanedFields.faixa !== undefined ? cleanedFields.faixa : currentA.faixa,
            graduacao: cleanedFields.faixa !== undefined ? cleanedFields.faixa : (currentA.graduacao || currentA.faixa),
            turma: resolvedTurmaNome,
            turmaId: resolvedTurmaId,
            turmas: resolvedTurmas,
            turmaIds: resolvedTurmaIds,
            dataInicioTreino: finalDataInicio,
            tipo: 'aluno',
            isHistorico: false,
            contatoEmergenciaNome: cleanedFields.contatoEmergenciaNome !== undefined ? cleanedFields.contatoEmergenciaNome : currentA.contatoEmergenciaNome,
            contatoEmergenciaTelefone: cleanedFields.contatoEmergenciaTelefone !== undefined ? cleanedFields.contatoEmergenciaTelefone : currentA.contatoEmergenciaTelefone,
            professorResponsavelId: resolvedProfId,
            professorResponsavelNome: resolvedProfNome,
            ativo: cleanedFields.aprovado !== undefined ? cleanedFields.aprovado : (currentA.ativo ?? true),
          };
        } else {
          studentToSave = {
            id: getStableNumericId(targetUser, 2000),
            usuarioId: id,
            userId: targetUser.uid || String(id),
            uid: targetUser.uid || String(id),
            nome: targetUser.nome,
            email: targetUser.email || '',
            cpf: targetUser.cpf || '',
            whatsapp: targetUser.whatsapp || '',
            faixa: targetUser.faixa || 'Branca',
            graduacao: targetUser.faixa || 'Branca',
            turma: resolvedTurmaNome,
            turmaId: resolvedTurmaId,
            turmas: resolvedTurmas,
            turmaIds: resolvedTurmaIds,
            dataNascimento: targetUser.dataNascimento || '',
            idade: 18,
            endereco: targetUser.endereco || '',
            tipoSangue: targetUser.tipoSangue || '',
            alergico: targetUser.alergico || 'Nenhum',
            fotoPerfil: targetUser.fotoPerfil || '',
            ativo: true,
            isHistorico: false,
            checkins: [],
            pontosCompeticao: 0,
            notaAvaliacao: null,
            mediaGeral: 0,
            medalhasOuro: 0,
            medalhasPrata: 0,
            medalhasBronze: 0,
            presencas: 0,
            historicoGraduacoes: [],
            dataCadastro: targetUser.dataCadastro || finalDataInicio,
            dataInicioTreino: finalDataInicio,
            tipo: 'aluno',
            professorResponsavelId: resolvedProfId,
            professorResponsavelNome: resolvedProfNome,
            contatoEmergenciaNome: targetUser.contatoEmergenciaNome || '',
            contatoEmergenciaTelefone: targetUser.contatoEmergenciaTelefone || '',
          };
        }
      } else if (existingStudentIndex >= 0) {
        const currentA = alunos[existingStudentIndex];
        studentToSave = {
          ...currentA,
          usuarioId: id,
          nome: cleanedFields.nome !== undefined ? cleanedFields.nome : currentA.nome,
          email: cleanedFields.email !== undefined ? cleanedFields.email : currentA.email,
          cpf: cleanedFields.cpf !== undefined ? cleanedFields.cpf : currentA.cpf,
          fotoPerfil: cleanedFields.fotoPerfil !== undefined ? cleanedFields.fotoPerfil : currentA.fotoPerfil,
          faixa: cleanedFields.faixa !== undefined ? cleanedFields.faixa : currentA.faixa,
          tipo: newTipo,
          isHistorico: true,
          turma: '',
          turmaId: '',
          turmas: [],
          turmaIds: [],
          professorResponsavelId: resolvedProfId,
          professorResponsavelNome: resolvedProfNome,
        };
      }

      if (studentToSave) {
        const studentPayload = isExplicitUserTurmaUpdate
          ? { ...studentToSave, isExplicitTurmaUpdate: true }
          : stripTurmaFields(studentToSave);

        const studentRes = await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(studentPayload),
        });

        const studentData = await studentRes.json().catch(() => ({}));
        if (!studentRes.ok || studentData.success === false) {
          const errorMsg = studentData.error || studentData.details || 'Falha ao sincronizar ficha do aluno no servidor.';
          alert(`Erro ao salvar cadastro: ${errorMsg}`);
          return false;
        }

        setAlunos((prev) => {
          let next = [...prev];
          if (existingStudentIndex >= 0) {
            next[existingStudentIndex] = studentToSave!;
          } else if (isAluno) {
            next.push(studentToSave!);
          }
          persistLightweightAlunosCache(next);
          return next;
        });
      }

      // Update Professores list (No name matching; strictly canonical ID/UID/Email)
      setProfessores((prev) => {
        let next = prev.map((p) => {
          const matches =
            (p.usuarioId != null && (Number(p.usuarioId) === Number(id) || String(p.usuarioId) === String(id))) ||
            Number(p.id) === Number(id) ||
            String(p.id) === String(id) ||
            (oldCpfClean && (isProvisionalCpf(oldCpfClean) ? p.cpf?.toUpperCase() === oldCpfClean : (oldCpfClean.length === 11 && p.cpf && p.cpf.replace(/\D/g, '') === oldCpfClean))) ||
            (oldEmailClean && !oldEmailClean.endsWith('@arena.com') && p.email && p.email.toLowerCase().trim() === oldEmailClean);

          if (matches) {
            return {
              ...p,
              nome: cleanedFields.nome !== undefined ? cleanedFields.nome : p.nome,
              email: cleanedFields.email !== undefined ? cleanedFields.email : p.email,
              fotoPerfil: cleanedFields.fotoPerfil !== undefined ? cleanedFields.fotoPerfil : p.fotoPerfil,
              tipo: newTipo,
              faixa: cleanedFields.faixa !== undefined ? cleanedFields.faixa : p.faixa,
              aprovado: cleanedFields.aprovado !== undefined ? cleanedFields.aprovado : p.aprovado,
              isHistorico: !['professor', 'instrutor'].includes(newTipo),
            };
          }
          return p;
        });

        if (newTipo === 'professor' || newTipo === 'instrutor') {
          const exists = next.some((p) =>
            (p.usuarioId != null && (Number(p.usuarioId) === Number(id) || String(p.usuarioId) === String(id))) ||
            Number(p.id) === Number(id) ||
            String(p.id) === String(id) ||
            (oldEmailClean && !oldEmailClean.endsWith('@arena.com') && p.email && p.email.toLowerCase().trim() === oldEmailClean)
          );
          if (!exists) {
            next.push({
              id,
              usuarioId: id,
              nome: updatedUserData.nome,
              email: updatedUserData.email || '',
              tipo: newTipo,
              aprovado: true,
              faixa: updatedUserData.faixa,
              isHistorico: false,
            });
          }
        } else if (newTipo === 'aluno' || (newTipo === 'admin' && Number(id) !== 349)) {
          next = next.filter((p) => {
            if (p.usuarioId != null && Number(p.usuarioId) === Number(id)) return false;
            if (Number(p.id) === Number(id)) return false;
            if (oldEmailClean && !oldEmailClean.endsWith('@arena.com') && p.email && p.email.toLowerCase().trim() === oldEmailClean) return false;
            return true;
          });
        }

        persistLightweightProfessoresCache(next);
        return next;
      });

      // Audit log if profile changed
      if (oldTipo !== newTipo) {
        const newLog: AuditLog = {
          id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          timestamp: new Date().toISOString(),
          usuarioId: usuarioLogado?.id || 349,
          usuarioNome: usuarioLogado?.nome || 'Administrador',
          usuarioEmail: usuarioLogado?.email || 'admin@admin.com',
          acao: 'MIGRACAO_PERFIL',
          modulo: 'Usuários',
          descricao: `Perfil de ${targetUser.nome} migrado de ${oldTipo} para ${newTipo}.`,
          dadosAnteriores: { tipo: oldTipo, turma: targetUser.turma },
          dadosNovos: { tipo: newTipo, turma: resolvedTurmaNome, dataInicioTreino: finalDataInicio },
        };
        setAuditLogs((prev) => [newLog, ...prev]);
      }

      // Auditoria de alteração de turmas (Item 28)
      const prevUserTurmaIds = Array.isArray(targetUser.turmaIds)
        ? targetUser.turmaIds.map((t: any) => String(t).trim()).filter(Boolean)
        : (targetUser.turmaId ? [String(targetUser.turmaId).trim()] : []);
      const userTurmaListChanged = isExplicitUserTurmaUpdate && (
        prevUserTurmaIds.length !== resolvedTurmaIds.length ||
        prevUserTurmaIds.some((tid) => !resolvedTurmaIds.includes(tid)) ||
        resolvedTurmaIds.some((tid) => !prevUserTurmaIds.includes(tid))
      );

      if (userTurmaListChanged) {
        const prevNames = prevUserTurmaIds.map((tid) => turmas.find((t) => String(t.id) === tid)?.nome || tid);
        const nextNames = resolvedTurmas;
        const added = nextNames.filter((n) => !prevNames.includes(n));
        const removed = prevNames.filter((n) => !nextNames.includes(n));

        const turmaLog: AuditLog = {
          id: `log_turma_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          timestamp: new Date().toISOString(),
          usuarioId: usuarioLogado?.id || 349,
          usuarioNome: usuarioLogado?.nome || 'Administrador',
          usuarioEmail: usuarioLogado?.email || 'admin@admin.com',
          acao: 'ATUALIZACAO_TURMAS',
          modulo: 'Turmas',
          descricao: `Turmas de ${targetUser.nome} alteradas: [${nextNames.join(', ')}]. Removidas: [${removed.join(', ')}]. Adicionadas: [${added.join(', ')}].`,
          dadosAnteriores: { turmaIds: prevUserTurmaIds, turmas: prevNames },
          dadosNovos: { turmaIds: resolvedTurmaIds, turmas: nextNames, adicionadas: added, removidas: removed },
        };
        setAuditLogs((prev) => [turmaLog, ...prev]);
      }

      // REGRA 7: Sincronizar tabela usuario_turmas apenas quando turmas forem explicitamente alteradas
      if (isExplicitUserTurmaUpdate || (cleanedFields as any).turmas !== undefined) {
        await fetch('/api/cloudsql/usuario-turmas/sync', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            usuarioId: id,
            turmaIds: isAluno ? resolvedTurmaIds : [],
            turmas: isAluno ? resolvedTurmas : [],
          }),
        }).catch((err) => console.warn('Cloud SQL usuario-turmas sync err:', err));
      }

      alert('Cadastro atualizado com sucesso!');
      return true;
    } catch (err) {
      console.error('Erro de conexão ao salvar usuário:', err);
      alert('Erro de conexão ao salvar cadastro no servidor.');
      return false;
    }
  };

  const handleExcluirNoticia = async (id: number) => {
    try {
      await fetch(`/api/cloudsql/noticias/${encodeURIComponent(id)}`, { method: 'DELETE', headers: getAuthHeaders() });
    } catch (err) {
      console.warn('Erro ao deletar notícia do servidor:', err);
    }
    setNoticias((prev) => prev.filter((n) => n.id !== id));
  };

  const handleExcluirVideo = async (id: number) => {
    try {
      await fetch(`/api/cloudsql/videos/${encodeURIComponent(id)}`, { method: 'DELETE', headers: getAuthHeaders() });
    } catch (err) {
      console.warn('Erro ao deletar vídeo do servidor:', err);
    }
    setVideos((prev) => prev.filter((v) => v.id !== id));
  };

  const handleExcluirLiveStream = async (id: string): Promise<boolean> => {
    const previousList = liveStreams;
    if (liveStreamsSyncInFlightRef.current) return false;
    liveStreamsSyncInFlightRef.current = true;
    try {
      const response = await fetch(`/api/cloudsql/live-streams/${encodeURIComponent(String(id))}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || `HTTP ${response.status}`);

      const verifyResponse = await fetch(`/api/cloudsql/live-streams?_t=${Date.now()}`, {
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      const verifyPayload = await verifyResponse.json().catch(() => ({}));
      if (!verifyResponse.ok || !Array.isArray(verifyPayload.liveStreams)) {
        throw new Error(verifyPayload.error || verifyPayload.message || 'Não foi possível confirmar a exclusão no servidor.');
      }
      const serverList = verifyPayload.liveStreams as LiveStreamItem[];
      if (serverList.some((item) => String(item.id) === String(id))) {
        throw new Error('A transmissão continua registrada no servidor.');
      }
      setLiveStreams(serverList);
      try { localStorage.setItem('arena_live_streams', JSON.stringify(serverList)); } catch {}
      return true;
    } catch (err) {
      setLiveStreams(previousList);
      try { localStorage.setItem('arena_live_streams', JSON.stringify(previousList)); } catch {}
      const message = err instanceof Error ? err.message : String(err);
      console.error('Erro ao deletar live stream:', message);
      return false;
    } finally {
      liveStreamsSyncInFlightRef.current = false;
    }
  };

  const handleUpdateLiveStreams = async (newList: LiveStreamItem[]): Promise<boolean> => {
    const previousList = liveStreams;
    if (liveStreamsSyncInFlightRef.current) {
      alert('Já existe uma atualização de transmissão em andamento. Tente novamente em instantes.');
      return false;
    }
    liveStreamsSyncInFlightRef.current = true;

    const oldMap = new Map<string, LiveStreamItem>(previousList.map((s) => [String(s.id), s]));
    const newMap = new Map<string, LiveStreamItem>(newList.map((s) => [String(s.id), s]));

    try {
      // Persistir primeiro todos os registros novos/alterados. Excluir somente depois dos salvamentos.
      for (const [id, item] of newMap) {
        const oldItem = oldMap.get(id);
        if (!oldItem || JSON.stringify(oldItem) !== JSON.stringify(item)) {
          const response = await fetch('/api/cloudsql/live-streams/save', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ liveStream: item }),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || payload?.success !== true) {
            throw new Error(payload.error || payload.message || `HTTP ${response.status}`);
          }
        }
      }

      for (const [id] of oldMap) {
        if (!newMap.has(id)) {
          const response = await fetch(`/api/cloudsql/live-streams/${encodeURIComponent(String(id))}`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || payload?.success !== true) {
            throw new Error(payload.error || payload.message || `HTTP ${response.status}`);
          }
        }
      }

      // Leitura de retorno: só confirma sucesso se o D1 realmente refletir a lista enviada.
      const verifyResponse = await fetch(`/api/cloudsql/live-streams?_t=${Date.now()}`, {
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      const verifyPayload = await verifyResponse.json().catch(() => ({}));
      if (!verifyResponse.ok || !Array.isArray(verifyPayload.liveStreams)) {
        throw new Error(verifyPayload.error || verifyPayload.message || 'Não foi possível confirmar a gravação no banco.');
      }
      const serverList = verifyPayload.liveStreams as LiveStreamItem[];
      const persistedIds = new Set(serverList.map((item) => String(item.id)));
      const missingIds = [...newMap.keys()].filter((id) => !persistedIds.has(id));
      const undeletedIds = [...oldMap.keys()].filter((id) => !newMap.has(id) && persistedIds.has(id));
      if (missingIds.length || undeletedIds.length) {
        throw new Error('O banco não confirmou integralmente a alteração das transmissões.');
      }

      setLiveStreams(serverList);
      try { localStorage.setItem('arena_live_streams', JSON.stringify(serverList)); } catch {}
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Erro ao persistir transmissão ao vivo:', message);
      setLiveStreams(previousList);
      try { localStorage.setItem('arena_live_streams', JSON.stringify(previousList)); } catch {}
      alert(`A transmissão não foi confirmada no servidor. Confira sua sessão e tente novamente. Detalhe: ${message}`);
      return false;
    } finally {
      liveStreamsSyncInFlightRef.current = false;
    }
  };

  const handleExcluirAulaExperimental = async (id: string) => {
    const updatedList = aulasExperimentais.filter((a) => String(a.id) !== String(id));
    setAulasExperimentais(updatedList);

    try {
      localStorage.setItem('arena_aulas_experimentais', JSON.stringify(updatedList));
    } catch (err) {
      console.warn('Erro ao salvar arena_aulas_experimentais:', err);
    }

    try {
      await fetch(`/api/cloudsql/aulas-experimentais/${encodeURIComponent(String(id))}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
    } catch (err) {
      console.warn('Erro ao deletar aula experimental do Cloud SQL:', err);
    }

    try {
      await syncState('aulasExperimentais', updatedList);
    } catch (err) {
      console.warn('Erro ao sincronizar aulasExperimentais após exclusão:', err);
    }
  };

  const handleUpdateAulasExperimentais = async (
    updater: AulaExperimental[] | ((prev: AulaExperimental[]) => AulaExperimental[])
  ) => {
    const newList = typeof updater === 'function' ? updater(aulasExperimentais) : updater;
    setAulasExperimentais(newList);

    try {
      localStorage.setItem('arena_aulas_experimentais', JSON.stringify(newList));
    } catch (err) {
      console.warn('Erro ao salvar arena_aulas_experimentais:', err);
    }

    const oldMap = new Map<string, AulaExperimental>(aulasExperimentais.map((a) => [String(a.id), a]));
    const newMap = new Map<string, AulaExperimental>(newList.map((a) => [String(a.id), a]));

    for (const [id] of oldMap) {
      if (!newMap.has(id)) {
        try {
          await fetch(`/api/cloudsql/aulas-experimentais/${encodeURIComponent(String(id))}`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
          });
        } catch (err) {
          console.warn('Erro ao deletar aula experimental:', err);
        }
      }
    }

    for (const [id, item] of newMap) {
      const oldItem = oldMap.get(id);
      if (!oldItem || JSON.stringify(oldItem) !== JSON.stringify(item)) {
        try {
          await fetch('/api/cloudsql/aulas-experimentais/save', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ aula: item }),
          });
        } catch (err) {
          console.warn('Erro ao salvar aula experimental:', err);
        }
      }
    }

    try {
      await syncState('aulasExperimentais', newList);
    } catch (err) {
      console.warn('Erro ao sincronizar aulasExperimentais:', err);
    }
  };

  const handleCriarNotificacao = async (newNotif: Notification) => {
    setNotificacoes((prev) => [newNotif, ...prev]);

    try {
      const res = await fetch('/api/cloudsql/notificacoes/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ notificacao: newNotif }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          alert('Erro de permissão: Você não tem autorização para criar ou modificar esta notificação.');
        } else {
          console.warn('Notice saving notification to Cloud SQL:', data);
        }
      }
    } catch (err) {
      console.warn('Erro ao conectar ao servidor para salvar notificação:', err);
    }
  };

  const handleRemoverNotificacao = async (id: string) => {
    const previous = [...notificacoes];
    setNotificacoes((prev) => prev.filter((n) => n.id !== id));

    try {
      const res = await fetch(`/api/cloudsql/notificacoes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          alert('Erro de permissão: Você só pode excluir notificações criadas por você.');
          setNotificacoes(previous);
        } else {
          console.warn('Notice deleting notification from Cloud SQL:', data);
        }
      }
    } catch (err) {
      console.warn('Erro ao conectar ao servidor para excluir notificação:', err);
    }
  };

  const handleRemoverVariasNotificacoes = async (ids: string[]) => {
    const setIds = new Set(ids);
    const previous = [...notificacoes];
    setNotificacoes((prev) => prev.filter((n) => !setIds.has(n.id)));

    try {
      const res = await fetch('/api/cloudsql/notificacoes/delete-batch', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          alert('Erro de permissão: Uma ou mais notificações selecionadas pertencem a outros autores.');
          setNotificacoes(previous);
        } else {
          console.warn('Notice batch deleting notifications from Cloud SQL:', data);
        }
      }
    } catch (err) {
      console.warn('Erro ao conectar ao servidor para exclusão em lote:', err);
    }
  };

  const handleAtualizarNotificacao = async (updated: Notification) => {
    const previous = [...notificacoes];
    setNotificacoes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));

    try {
      const res = await fetch('/api/cloudsql/notificacoes/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ notificacao: updated }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          alert('Erro de permissão: Você só pode editar notificações criadas por você.');
          setNotificacoes(previous);
        } else {
          console.warn('Notice updating notification on Cloud SQL:', data);
        }
      }
    } catch (err) {
      console.warn('Erro ao conectar ao servidor para atualizar notificação:', err);
    }
  };

  const handleZerarNotificacoes = async () => {
    const previous = [...notificacoes];
    setNotificacoes([]);

    try {
      const res = await fetch('/api/cloudsql/notificacoes/clear-all', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          alert('Erro de permissão: Apenas o Administrador / Mestre Geral pode zerar a base de notificações.');
          setNotificacoes(previous);
        } else {
          console.warn('Notice clearing all notifications on Cloud SQL:', data);
        }
      }
    } catch (err) {
      console.warn('Erro ao conectar ao servidor para zerar notificações:', err);
    }
  };

  // Admin: Medal adding helper - Prioriza Ledger Oficial (Fonte B) como fonte de verdade
  const handleAdicionarMedalha = async (alunoId: number, medalhaTipo: 'ouro' | 'prata' | 'bronze', evento: string) => {
    let pontos = 150; // bronze default
    if (medalhaTipo === 'ouro') pontos = 300;
    else if (medalhaTipo === 'prata') pontos = 200;

    const payloadMedalha = {
      alunoId: Number(alunoId),
      tipo: medalhaTipo,
      evento: evento || 'Torneio Oficial ACBJJ',
      pontosXP: pontos,
      concedidoPor: usuarioLogado?.nome || 'PROFESSOR YURI CRUZ',
      dataConcessao: new Date().toISOString(),
    };

    try {
      // 1. Chamar o endpoint oficial de medalhas do Ledger PRIMEIRO com await
      const res = await fetch('/api/cloudsql/gamificacao/medalhas/add', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payloadMedalha),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || data?.details || 'Erro ao registrar medalha no Ledger');
      }

      // 2. Usar a medalha real retornada pelo banco com seu ID oficial gerado pelo banco
      const medalhaCriada: HistoricoMedalha = data.medalha ? {
        id: Number(data.medalha.id),
        alunoId: Number(data.medalha.alunoId || alunoId),
        tipo: data.medalha.tipo,
        evento: data.medalha.evento,
        pontosXP: Number(data.medalha.pontosXP) || pontos,
        concedidoPor: data.medalha.concedidoPor || usuarioLogado?.nome || 'PROFESSOR YURI CRUZ',
        dataConcessao: data.medalha.dataConcessao ? new Date(data.medalha.dataConcessao).toISOString() : new Date().toISOString(),
      } : {
        ...payloadMedalha,
        id: Date.now(),
      };

      let updatedStudent: Student | null = null;

      setAlunos((prev) =>
        prev.map((a) => {
          if (Number(a.id) === Number(alunoId)) {
            const currentHistorico = Array.isArray(a.historicoMedalhas) ? a.historicoMedalhas : [];
            const novoHistorico = [medalhaCriada, ...currentHistorico.filter(m => Number(m.id) !== Number(medalhaCriada.id))];

            const goldCount = novoHistorico.filter(m => m.tipo === 'ouro').length;
            const silverCount = novoHistorico.filter(m => m.tipo === 'prata').length;
            const bronzeCount = novoHistorico.filter(m => m.tipo === 'bronze').length;
            const computedPoints = goldCount * 300 + silverCount * 200 + bronzeCount * 150;

            const updated: Student = {
              ...a,
              pontosCompeticao: computedPoints,
              medalhasOuro: goldCount,
              medalhasPrata: silverCount,
              medalhasBronze: bronzeCount,
              xpTotal: data.balances?.xpProgressaoValido ?? data.balances?.xpDisponivel ?? a.xpTotal,
              nivel: data.balances?.nivel ?? a.nivel,
              historicoMedalhas: novoHistorico,
            };
            updatedStudent = updated;
            return updated;
          }
          return a;
        })
      );

      lastLocalUpdateRef.current['alunos'] = Date.now();

      // 3. Persistir snapshot compatível no aluno
      if (updatedStudent) {
        fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(stripTurmaFields(updatedStudent)),
        }).catch((err) => console.warn('Cloud SQL student medal update save notice:', err));
      }

      // 4. Disparar sincronização global para todos os painéis e ranking
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('arena_gamification_updated', {
          detail: { alunoId: Number(alunoId), balances: data.balances }
        }));
      }

      const targetObj = updatedStudent || alunos.find((a) => Number(a.id) === Number(alunoId));
      const studentName = targetObj?.nome || 'Atleta';
      const medalIcon = medalhaTipo === 'ouro' ? '🥇' : medalhaTipo === 'prata' ? '🥈' : '🥉';

      // 5. Broadcast achievement
      setNotificacoes((prev) => [
        {
          id: Date.now().toString(),
          texto: `🏆 CONQUISTA NA ARENA! O atleta ${studentName} conquistou a medalha de ${medalIcon} ${medalhaTipo.toUpperCase()} no evento "${evento}" somando +${pontos} pontos no ranking! Parabéns! 🥋🔥`,
          data: new Date().toLocaleString('pt-BR'),
          para: 'Enviar para todos',
          de: usuarioLogado?.nome || 'PROFESSOR YURI CRUZ',
        },
        ...prev,
      ]);

      feedbackManager.showSuccess(
        'Medalha Registrada!',
        `A medalha de ${medalhaTipo.toUpperCase()} foi concedida a ${studentName} e lançada no Ledger com sucesso!`
      );
    } catch (err: any) {
      console.error('[Gamification] Error adding medal:', err);
      feedbackManager.showError('Erro ao Adicionar Medalha', err?.message || 'Falha ao registrar medalha no servidor');
    }
  };

  // Admin: Medal removing helper with cascade reversal - Prioriza Ledger Oficial (Fonte B)
  const handleRemoverMedalha = async (historicoId: number, alunoId?: number) => {
    try {
      // 1. Chamar rota oficial do Ledger com await
      const res = await fetch('/api/cloudsql/gamificacao/medalhas/delete', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ id: historicoId, alunoId, motivo: 'Revogação manual de medalha' }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || data?.details || 'Erro ao remover medalha no Ledger');
      }

      let updatedStudent: Student | null = null;

      setAlunos((prev) =>
        prev.map((a) => {
          const matchesStudent =
            alunoId !== undefined
              ? Number(a.id) === Number(alunoId)
              : Array.isArray(a.historicoMedalhas) && a.historicoMedalhas.some((m) => Number(m.id) === Number(historicoId));
          if (!matchesStudent) return a;

          const currentHistorico = Array.isArray(a.historicoMedalhas) ? a.historicoMedalhas : [];
          const novoHistorico = currentHistorico.filter((m) => Number(m.id) !== Number(historicoId));

          const goldCount = novoHistorico.filter(m => m.tipo === 'ouro').length;
          const silverCount = novoHistorico.filter(m => m.tipo === 'prata').length;
          const bronzeCount = novoHistorico.filter(m => m.tipo === 'bronze').length;
          const computedPoints = goldCount * 300 + silverCount * 200 + bronzeCount * 150;

          const updated: Student = {
            ...a,
            pontosCompeticao: computedPoints,
            medalhasOuro: goldCount,
            medalhasPrata: silverCount,
            medalhasBronze: bronzeCount,
            xpTotal: data.balances?.xpProgressaoValido ?? data.balances?.xpDisponivel ?? a.xpTotal,
            nivel: data.balances?.nivel ?? a.nivel,
            historicoMedalhas: novoHistorico,
          };
          updatedStudent = updated;
          return updated;
        })
      );

      lastLocalUpdateRef.current['alunos'] = Date.now();

      if (updatedStudent) {
        fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(stripTurmaFields(updatedStudent)),
        }).catch((err) => console.warn('Cloud SQL student medal delete save notice:', err));
      }

      // Disparar sincronização global
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('arena_gamification_updated', {
          detail: { alunoId: alunoId || (updatedStudent as any)?.id, balances: data.balances }
        }));
      }

      feedbackManager.showSuccess(
        'Medalha Removida!',
        'A medalha foi revogada com sucesso e o estorno de pontuação foi registrado no Ledger contábil.'
      );
    } catch (err: any) {
      console.error('[Gamification] Error removing medal:', err);
      feedbackManager.showError('Erro ao Remover Medalha', err?.message || 'Falha ao excluir medalha no servidor');
    }
  };

  // Admin: Direct adjustment for medal counts (grava estritamente na Fonte B historico_medalhas sem alterar XP/nível)
  const handleAjustarContadorMedalhas = async (
    alunoId: number,
    deltaOuro: number,
    deltaPrata: number,
    deltaBronze: number,
    deltaPontos?: number
  ) => {
    try {
      // 1. Chamar rota dedicada do backend que escreve na Fonte B (historico_medalhas)
      // NUNCA lança no Ledger de XP com CREDITO_PROGRESSAO ou ESTORNO que afete progressão/nível
      const res = await fetch('/api/cloudsql/gamificacao/medalhas/ajustar-contadores', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          alunoId: Number(alunoId),
          deltaOuro,
          deltaPrata,
          deltaBronze,
          deltaPontos,
          motivo: 'Ajuste manual de contadores',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || data?.details || 'Erro ao ajustar contadores no servidor');
      }

      // 2. Extrair contadores calculados estritamente a partir de historico_medalhas
      const currentStudent = alunos.find((a) => Number(a.id) === Number(alunoId));
      const counts = data.counts || {};
      const newGold = counts.ouro != null ? counts.ouro : Math.max(0, (currentStudent?.medalhasOuro || 0) + deltaOuro);
      const newSilver = counts.prata != null ? counts.prata : Math.max(0, (currentStudent?.medalhasPrata || 0) + deltaPrata);
      const newBronze = counts.bronze != null ? counts.bronze : Math.max(0, (currentStudent?.medalhasBronze || 0) + deltaBronze);
      const newPontos = counts.pontos != null ? counts.pontos : (newGold * 300 + newSilver * 200 + newBronze * 150);

      let updatedStudent: Student | null = null;

      // 3. Atualizar estado local dos alunos com os novos contadores (XP e nível permanecem intocados)
      setAlunos((prev) =>
        prev.map((a) => {
          if (Number(a.id) === Number(alunoId)) {
            const updated: Student = {
              ...a,
              medalhasOuro: newGold,
              medalhasPrata: newSilver,
              medalhasBronze: newBronze,
              pontosCompeticao: newPontos,
              historicoMedalhas: data.medalhas || a.historicoMedalhas,
              // NUNCA alterar xpTotal ou nivel aqui!
            };
            updatedStudent = updated;
            return updated;
          }
          return a;
        })
      );

      lastLocalUpdateRef.current['alunos'] = Date.now();

      // 4. Disparar evento de sincronização global
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('arena_gamification_updated', {
          detail: { alunoId: Number(alunoId) }
        }));
      }

      feedbackManager.showSuccess(
        'Contadores Atualizados!',
        'Os contadores de medalhas e pontos de competição foram atualizados no histórico oficial.'
      );
    } catch (err: any) {
      console.error('[Gamification] Error adjusting medal counters:', err);
      feedbackManager.showError('Erro ao Ajustar Contadores', err?.message || 'Falha ao processar ajuste de medalhas no servidor');
    }
  };

  // Admin: Saved evaluations saver
  const handleSaveAvaliacao = (alunoId: number, media: number, detalheAvaliacao?: any) => {
    const cleanMedia = typeof media === 'string' ? String(media).trim().replace(',', '.') : media;
    const numMedia = Number(cleanMedia);
    const safeMedia = Number.isFinite(numMedia) && !isNaN(numMedia) ? numMedia : 0;

    setAlunos((prev) =>
      prev.map((a) => {
        if (a.id === alunoId) {
          const updated = { ...a, notaAvaliacao: safeMedia, mediaGeral: safeMedia };
          fetch('/api/cloudsql/students/save', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(stripTurmaFields(updated)),
          }).catch((err) => console.error('Error updating student evaluation grade in Cloud SQL:', err));
          return updated;
        }
        return a;
      })
    );

    const alunoTarget = alunos.find((a) => a.id === alunoId);
    if (alunoTarget) {
      const mediaStr = safeMedia.toFixed(2).replace('.', ',');
      setNotificacoes((prev) => [
        {
          id: Date.now().toString(),
          texto: `🥋 AVALIAÇÃO DE TATAME CONCLUÍDA! Sua Média Geral de Tatame foi lançada: ${mediaStr}. Acesse o portal para ver os detalhes do seu desempenho!`,
          data: new Date().toLocaleString('pt-BR'),
          para: alunoTarget.nome,
          de: 'PROFESSOR YURI CRUZ',
        },
        ...prev,
      ]);
    }
  };

  // Professores & Instrutores Checkin Handlers
  const handleAddProfessorCheckin = (record: ProfessorCheckinRecord) => {
    if (bloquearRegistroDuranteRecesso(record.data, 'registrar presença de professor/instrutor')) return;
    // REGRA 1 DO PROJETO ACBJJ: Validar contra tabela/estado de usuários
    const targetUser = usuarios.find(
      (u) => Number(u.id) === Number(record.usuarioId) || String(u.uid) === String(record.usuarioId)
    );
    if (!targetUser) {
      alert('Erro: Usuário não localizado no cadastro de usuários. Não é possível registrar presença de professor.');
      return;
    }
    if (targetUser.tipo === 'aluno') {
      alert('Erro: O usuário é um Aluno e não pode ter presença registrada no módulo de professores/instrutores.');
      return;
    }

    const recordWithId: ProfessorCheckinRecord = {
      ...record,
      id: record.id || `chk-prof-${record.usuarioId}-${record.data}`,
    };
    setProfessorCheckins((prev) => [recordWithId, ...prev.filter(p => p.id !== recordWithId.id)]);

    const isInstrutor = recordWithId.cargo === 'instrutor' || recordWithId.tipoCheckin === 'instrutor';
    fetch('/api/cloudsql/checkins/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        ...recordWithId,
        usuarioId: recordWithId.usuarioId,
        dataHora: `${recordWithId.data} ${recordWithId.hora}`,
        status: recordWithId.status || 'PENDENTE',
        tipoCheckin: isInstrutor ? 'instrutor' : 'professor',
      }),
    }).catch((err) => console.error('Error persisting professor checkin request:', err));
  };

  const handleAprovarProfessorCheckin = (id: string, adminNome: string, adminId: number) => {
    // REGRA 1: Validar se o registro pertence a um usuário real do tipo professor/instrutor
    const targetCheckin = professorCheckins.find((c) => c.id === id);
    if (targetCheckin && bloquearRegistroDuranteRecesso(targetCheckin.data, 'aprovar presença de professor/instrutor')) return;
    if (targetCheckin) {
      const targetUser = usuarios.find(
        (u) => Number(u.id) === Number(targetCheckin.usuarioId) || String(u.uid) === String(targetCheckin.usuarioId)
      );
      if (!targetUser) {
        alert('Erro: Registro de presença órfão (usuário inexistente na base de usuários). Não pode ser aprovado.');
        return;
      }
      if (targetUser.tipo === 'aluno') {
        alert('Erro: O usuário deste check-in é um Aluno e não pode ser aprovado no painel de docentes.');
        return;
      }
    }

    const dataConfirmacao = new Date().toLocaleString('pt-BR');
    let updatedRecord: ProfessorCheckinRecord | null = null;
    setProfessorCheckins((prev) =>
      prev.map((c) => {
        if (c.id === id) {
          updatedRecord = {
            ...c,
            status: 'CONFIRMADO',
            adminResponsavelNome: adminNome,
            adminResponsavelId: adminId,
            dataConfirmacao,
          };
          return updatedRecord;
        }
        return c;
      })
    );

    if (updatedRecord) {
      const rec = updatedRecord as ProfessorCheckinRecord;
      const isInstrutor = rec.cargo === 'instrutor' || rec.tipoCheckin === 'instrutor';
      fetch('/api/cloudsql/checkins/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          ...rec,
          usuarioId: rec.usuarioId,
          dataHora: `${rec.data} ${rec.hora}`,
          status: 'CONFIRMADO',
          tipoCheckin: isInstrutor ? 'instrutor' : 'professor',
        }),
      }).catch((err) => console.error('Error persisting professor checkin approval:', err));

      // Sincronizar status da presença na tabela de presencas
      fetch('/api/cloudsql/presencas/status', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ userId: String(rec.usuarioId), data: rec.data, status: 'confirmada' }),
      }).catch((err) => console.warn('Cloud SQL presencas status update notice for professor:', err));
    }
  };

  const handleRejeitarProfessorCheckin = (id: string, adminNome: string, adminId: number, motivo?: string) => {
    const dataConfirmacao = new Date().toLocaleString('pt-BR');
    let updatedRecord: ProfessorCheckinRecord | null = null;
    setProfessorCheckins((prev) =>
      prev.map((c) => {
        if (c.id === id) {
          updatedRecord = {
            ...c,
            status: 'REJEITADO',
            adminResponsavelNome: adminNome,
            adminResponsavelId: adminId,
            dataConfirmacao,
            motivoRejeicao: motivo || '',
          };
          return updatedRecord;
        }
        return c;
      })
    );

    if (updatedRecord) {
      const rec = updatedRecord as ProfessorCheckinRecord;
      const isInstrutor = rec.cargo === 'instrutor' || rec.tipoCheckin === 'instrutor';
      fetch('/api/cloudsql/checkins/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          ...rec,
          usuarioId: rec.usuarioId,
          dataHora: `${rec.data} ${rec.hora}`,
          status: 'REJEITADO',
          tipoCheckin: isInstrutor ? 'instrutor' : 'professor',
        }),
      }).catch((err) => console.error('Error persisting professor checkin rejection:', err));

      // Sincronizar status da presença na tabela de presencas
      fetch('/api/cloudsql/presencas/status', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ userId: String(rec.usuarioId), data: rec.data, status: 'rejeitada' }),
      }).catch((err) => console.warn('Cloud SQL presencas status update notice for professor rejection:', err));
    }
  };

  const handleDeleteProfessorCheckin = (id: string) => {
    setProfessorCheckins((prev) => prev.filter((c) => c.id !== id));

    fetch(`/api/cloudsql/checkins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }).catch((err) => console.error('Error deleting professor checkin in Cloud SQL:', err));
  };

  // Admin: Provas/exams sender & scheduler (confirmed by backend before updating local state)
  const handleEnviarProva = async (novaProva: SentExam): Promise<boolean> => {
    try {
      const res = await fetch('/api/cloudsql/exams/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(novaProva),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.success === false) {
        const errorMsg = data.error || `Erro HTTP ${res.status}`;
        const codeTag = data.pgCode || data.code ? `[${data.pgCode || data.code}] ` : '';
        const detailMsg = data.details && data.details !== errorMsg ? ` — ${data.details}` : '';
        console.error('Error saving exam to Cloud SQL:', {
          status: res.status,
          code: data.code,
          pgCode: data.pgCode,
          error: errorMsg,
          details: data.details,
        });
        alert(`⚠️ Não foi possível salvar a prova: ${codeTag}${errorMsg}${detailMsg}`);
        return false;
      }

      const savedExam: SentExam = data.exam || novaProva;
      const isEdit = provasEnviadas.some((p) => String(p.id) === String(savedExam.id));

      setProvasEnviadas((prev) => {
        const exists = prev.some((p) => String(p.id) === String(savedExam.id));
        if (exists) {
          return prev.map((p) => (String(p.id) === String(savedExam.id) ? savedExam : p));
        }
        return [...prev, savedExam];
      });

      const targetLabel = getExamTargetAudienceLabel(savedExam, alunos, turmas, usuarios);
      const staffExamFlag = isStaffOnlyExam(savedExam);

      if (!isEdit && !staffExamFlag) {
        const isScheduled = savedExam.statusLiberacao === 'PROGRAMADA' || Boolean(savedExam.dataLiberacaoProgramadaISO && getExamReleaseStatus(savedExam) === 'PROGRAMADA');
        const releaseInfo = isScheduled ? formatOfficialDateTime(savedExam.dataLiberacaoProgramadaISO) : null;
        const qCount = savedExam.questoesCount ?? savedExam.questoes?.length ?? 0;

        setNotificacoes((prev) => [
          {
            id: Date.now().toString(),
            texto: isScheduled && releaseInfo
              ? `📅 DESAFIO TEÓRICO PROGRAMADO: "${savedExam.tituloProva}" será liberado em ${releaseInfo.formatted} (Horário oficial UTC-3). Acompanhe a contagem regressiva no seu painel!`
              : `📋 NOVO DESAFIO TEÓRICO LANÇADO: "${savedExam.tituloProva}" (${qCount} questões). Acesse a aba "Provas" para responder e obter sua outorga de faixa!`,
            data: new Date().toLocaleString('pt-BR'),
            para: savedExam.alunoId === 'todos' ? 'Enviar para todos' : targetLabel,
            de: savedExam.enviadoPor,
          },
          ...prev,
        ]);
      }

      return true;
    } catch (err) {
      console.error('Network error saving exam to Cloud SQL:', err);
      alert('Erro de conexão ao salvar a prova no servidor. Verifique sua internet e tente novamente.');
      return false;
    }
  };

  const handleRefreshExamById = useCallback(async (examId: number) => {
    try {
      const res = await fetch(`/api/cloudsql/exams/${encodeURIComponent(String(examId))}?_t=${Date.now()}`, {
        headers: getAuthHeaders({ 'Cache-Control': 'no-cache, no-store, must-revalidate' }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data?.success && data.exam) {
        const unlockedExam: SentExam = data.exam;
        setProvasEnviadas((prev) => {
          const exists = prev.some((p) => String(p.id) === String(unlockedExam.id));
          if (!exists) return [...prev, unlockedExam];
          return prev.map((p) => (String(p.id) === String(unlockedExam.id) ? unlockedExam : p));
        });
        return unlockedExam;
      }

      // If client reached 0 slightly before server clock, calibrate server clock and retry once
      if (res.status === 403 && data?.code === 'EXAM_NOT_RELEASED_YET') {
        await syncServerClock(true);
        const releaseMs = data.dataLiberacaoProgramadaISO ? Date.parse(data.dataLiberacaoProgramadaISO) : 0;
        const serverNow = data.serverTimeMs || Date.now();
        const remainingMs = releaseMs > serverNow ? Math.min(releaseMs - serverNow + 250, 10000) : 1000;
        setTimeout(() => {
          fetch(`/api/cloudsql/exams/${encodeURIComponent(String(examId))}?_t=${Date.now()}`, {
            headers: getAuthHeaders({ 'Cache-Control': 'no-cache, no-store, must-revalidate' }),
          })
            .then((r) => r.json())
            .then((retryData) => {
              if (retryData?.success && retryData.exam) {
                const unlocked: SentExam = retryData.exam;
                setProvasEnviadas((prev) =>
                  prev.map((p) => (String(p.id) === String(unlocked.id) ? unlocked : p))
                );
              }
            })
            .catch(() => {});
        }, remainingMs);
      }
    } catch (err) {
      console.warn('Error refreshing released exam:', err);
    }
    return null;
  }, []);

  const handleRemoverProva = async (id: number) => {
    try {
      const res = await fetch(`/api/cloudsql/exams/${encodeURIComponent(String(id))}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        const errorMsg = data.error || `Erro HTTP ${res.status}`;
        console.error('Error deleting exam in Cloud SQL:', { status: res.status, ...data });
        alert(`⚠️ Não foi possível excluir a prova: ${errorMsg}`);
        return;
      }
      setProvasEnviadas((prev) => prev.filter((p) => String(p.id) !== String(id)));
    } catch (err) {
      console.error('Error deleting exam in Cloud SQL:', err);
      alert('Erro de conexão ao excluir a prova no servidor. Tente novamente.');
    }
  };

  const handleLancarNotaProva = async (provaId: number, alunoId: number, nota: number): Promise<boolean> => {
    try {
      const res = await fetch('/api/cloudsql/exams/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ examId: provaId, alunoId, nota }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.success === false) {
        const errorMsg = data.error || `Erro HTTP ${res.status}`;
        console.error('Error grading exam in Cloud SQL:', errorMsg);
        alert(`Não foi possível salvar a nota da prova no servidor (${errorMsg}). Por favor, verifique a conexão e tente novamente.`);
        return false;
      }

      setProvasEnviadas((prev) =>
        prev.map((p) => {
          if (p.id === provaId) {
            const updatedNotas = { ...p.notas, [alunoId]: nota };
            return { ...p, notas: updatedNotas };
          }
          return p;
        })
      );

      return true;
    } catch (err) {
      console.error('Network or server error while grading exam:', err);
      alert('Erro de conexão: Não foi possível salvar a nota da prova no servidor. Por favor, verifique sua internet e tente novamente.');
      return false;
    }
  };

  const handleLiberarRefazerProva = (provaId: number, alunoId: number) => {
    let examTitle = '';
    const targetStudent = alunos.find((a) => a.id === alunoId);
    const liberadoPorNome = usuarioLogado?.nome || 'Professor';

    setProvasEnviadas((prev) =>
      prev.map((p) => {
        if (p.id === provaId) {
          examTitle = p.tituloProva;
          const existingFlag = p.refazerLiberadoFlags && p.refazerLiberadoFlags[alunoId];
          if (existingFlag && (existingFlag.vezesLiberadas || 0) >= 1) {
            return p;
          }

          // Clear student's answers, score, and antifraud flag for this exam
          const updatedRespostas = { ...p.respostas };
          delete updatedRespostas[alunoId];

          const updatedNotas = { ...p.notas };
          delete updatedNotas[alunoId];

          const updatedAntifraudeFlags = { ...(p.antifraudeFlags || {}) };
          delete updatedAntifraudeFlags[alunoId];

          const updatedRefazerFlags = {
            ...(p.refazerLiberadoFlags || {}),
            [alunoId]: {
              liberadoEm: new Date().toLocaleString('pt-BR'),
              liberadoPor: liberadoPorNome,
              vezesLiberadas: (existingFlag?.vezesLiberadas || 0) + 1,
            },
          };

          return {
            ...p,
            respostas: updatedRespostas,
            notas: updatedNotas,
            antifraudeFlags: updatedAntifraudeFlags,
            refazerLiberadoFlags: updatedRefazerFlags,
          };
        }
        return p;
      })
    );

    // Update aluno's grade record if applicable
    setAlunos((currentAlunos) =>
      currentAlunos.map((a) => {
        if (a.id === alunoId) {
          const otherSolvedExams = provasEnviadas.filter(
            (p) => p.id !== provaId && (p.alunoId === 'todos' || p.alunoId === alunoId) && p.notas && p.notas[alunoId] !== undefined
          );
          let newMedia = 0;
          if (otherSolvedExams.length > 0) {
            const sum = otherSolvedExams.reduce((acc, curr) => acc + (curr.notas[alunoId] || 0), 0);
            newMedia = parseFloat((sum / otherSolvedExams.length).toFixed(1));
          }
          const updatedStu = { ...a, notaAvaliacao: newMedia, mediaGeral: newMedia };
          fetch('/api/cloudsql/students/save', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(stripTurmaFields(updatedStu)),
          }).catch((err) => console.error('Error saving student reset grade in Cloud SQL:', err));
          return updatedStu;
        }
        return a;
      })
    );

    // Send notification to the student
    if (targetStudent) {
      setNotificacoes((prev) => [
        {
          id: Date.now().toString(),
          texto: `🔄 NOVA TENTATIVA LIBERADA: O Mestre ${liberadoPorNome} liberou uma 2ª e última oportunidade para você refazer o desafio teórico "${examTitle}" do zero!`,
          data: new Date().toLocaleString('pt-BR'),
          para: targetStudent.nome,
          de: liberadoPorNome,
        },
        ...prev,
      ]);
    }

    fetch('/api/cloudsql/exams/reset-attempt', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ examId: provaId, alunoId, liberadoPor: liberadoPorNome }),
    }).catch((err) => console.info('Local reset synchronized:', err));
  };

  const handleAddTurma = async (
    nome: string,
    horario: string,
    diaSemana?: string,
    professorId?: number,
    professorNome?: string,
    instrutorId?: number,
    instrutorNome?: string,
    professores?: any[]
  ) => {
    // Verificar se já existe uma turma ativa/cadastrada com a mesma assinatura de programação
    const incomingSig = getTurmaBusinessSignature({
      nome,
      horario,
      diaSemana,
    });

    const existingMatch = turmas.find((t) => {
      const sig = getTurmaBusinessSignature({
        nome: t.nome,
        horario: t.horario,
        dias: t.dias || t.diaSemana,
        diaSemana: t.diaSemana || t.dias,
      });
      return sig === incomingSig;
    });

    if (existingMatch) {
      alert(`Já existe uma turma cadastrada com este mesmo horário e programação (${existingMatch.nome} - ${existingMatch.horario}). Utilize a opção de editar para atualizar esta turma.`);
      return;
    }

    const isInstrutor = usuarioLogado?.tipo === 'instrutor' || Boolean(instrutorId);
    const newId = Date.now().toString();
    const novaSchedule: TrainingSchedule = {
      id: `sched-${newId}`,
      turmaId: newId,
      diaSemana: diaSemana || 'Segunda',
      horario,
      status: isInstrutor ? 'aguardando' : 'confirmado',
      professorId: professorId || undefined,
      professorNome: professorNome || undefined,
      instrutorId: instrutorId || undefined,
      instrutorNome: instrutorNome || undefined,
      nomeTurma: nome,
    };
    const novaTurma: ClassUnit = {
      id: newId,
      nome,
      horario,
      diaSemana: diaSemana || 'Segunda',
      dias: diaSemana || 'Segunda',
      status: novaSchedule.status,
      professorId: novaSchedule.professorId,
      professorNome: novaSchedule.professorNome,
      instrutorId: novaSchedule.instrutorId,
      instrutorNome: novaSchedule.instrutorNome,
      professores: professores || [],
      professoresIds: Array.isArray(professores) ? professores.map((p: any) => String(p.id || p.professorId || p)) : [],
    };

    try {
      const headers = await getFreshAuthHeaders();
      const res = await fetch('/api/cloudsql/turmas/save', {
        method: 'POST',
        headers,
        body: JSON.stringify({ turma: novaTurma }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      const savedTurma = data.turma || novaTurma;

      setTurmas((prev) => [...prev, savedTurma]);
      setTrainingSchedules((prev) => [...prev, { ...novaSchedule, id: `sched-${savedTurma.id}`, turmaId: savedTurma.id }]);
    } catch (err: any) {
      console.error('Erro ao criar turma:', err);
      alert(`Erro ao criar turma: ${err.message || 'Falha no servidor'}`);
    }
  };

  const handleUpdateTurma = async (
    turmaId: string,
    updatedFields: Partial<ClassUnit> & { professores?: any[]; professoresIds?: string[] }
  ) => {
    const tidStr = String(turmaId).trim();
    const existing = turmas.find((t) => String(t.id).trim() === tidStr);
    if (!existing) return;

    // Regra permanente 11: O ID interno da turma NUNCA muda depois de criado
    const mergedTurma: ClassUnit = {
      ...existing,
      ...updatedFields,
      id: tidStr,
    };

    try {
      const headers = await getFreshAuthHeaders();
      const res = await fetch('/api/cloudsql/turmas/save', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          turma: mergedTurma,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      const confirmedTurma = data.turma || mergedTurma;

      // Regra permanente 7: Atualizar estado local SOMENTE após confirmação do backend
      setTurmas((prev) => prev.map((t) => (String(t.id).trim() === tidStr ? confirmedTurma : t)));
      setTrainingSchedules((prev) =>
        prev.map((s) => {
          if (String(s.turmaId || s.id).trim() === tidStr || String(s.id).trim() === `sched-${tidStr}`) {
            return {
              ...s,
              turmaId: tidStr,
              nomeTurma: confirmedTurma.nome,
              horario: confirmedTurma.horario,
              diaSemana: confirmedTurma.diaSemana || confirmedTurma.dias || s.diaSemana,
              professorId: confirmedTurma.professorId,
              professorNome: confirmedTurma.professorNome,
              instrutorId: confirmedTurma.instrutorId,
              instrutorNome: confirmedTurma.instrutorNome,
            };
          }
          return s;
        })
      );
    } catch (err: any) {
      console.error('Erro ao atualizar turma:', err);
      alert(`Erro ao atualizar turma: ${err.message || 'Falha no servidor'}`);
    }
  };

  const handleRemoveTurma = async (id: string) => {
    const idStr = String(id).trim();

    try {
      const headers = await getFreshAuthHeaders();
      const res = await fetch(`/api/cloudsql/turmas/delete?id=${encodeURIComponent(idStr)}`, {
        method: 'DELETE',
        headers,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }

      setTrainingSchedules((prev) =>
        prev.filter((t) => String(t.turmaId || t.id).trim() !== idStr && String(t.id).trim() !== `sched-${idStr}`)
      );
      setTurmas((prev) => prev.filter((t) => String(t.id).trim() !== idStr));
    } catch (err: any) {
      console.error('Erro ao remover turma:', err);
      alert(`Erro ao remover turma: ${err.message || 'Falha no servidor'}`);
    }
  };

  const handleToggleLockTurma = (id: string) => {
    setTrainingSchedules((prev) =>
      prev.map((t) => (t.id === id ? { ...t, locked: !t.locked } : t))
    );
    setTurmas((prev) =>
      prev.map((t) => (t.id === id ? { ...t, locked: !t.locked } : t))
    );
  };

  const handleAprovarTurma = async (id: string) => {
    const idStr = String(id).trim();
    setTrainingSchedules((prev) =>
      prev.map((t) => (String(t.id).trim() === idStr ? { ...t, status: 'confirmado' } : t))
    );
    setTurmas((prev) =>
      prev.map((t) => (String(t.id).trim() === idStr ? { ...t, status: 'confirmado' } : t))
    );

    try {
      const headers = await getFreshAuthHeaders();
      fetch('/api/cloudsql/turmas/approve', {
        method: 'POST',
        headers,
        body: JSON.stringify({ id: idStr }),
      }).catch((e) => console.warn('Error approving turma in Cloud SQL:', e));

      fetch('/api/cloudsql/training-schedules/approve', {
        method: 'POST',
        headers,
        body: JSON.stringify({ id: idStr }),
      }).catch((e) => console.warn('Error approving training schedule in Cloud SQL:', e));
    } catch (err) {
      console.warn('Notice approving turma:', err);
    }
  };

  // Admin: Graduation Belt promotion helper
  const handleGraduarAluno = (alunoId: number, faixaOutorgada: string) => {
    setAlunos((prev) =>
      prev.map((a) => {
        if (a.id === alunoId) {
          const updated = { ...a, faixa: faixaOutorgada, notaAvaliacao: null };
          fetch('/api/cloudsql/students/save', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(stripTurmaFields(updated)),
          }).catch((err) => console.error('Error saving student graduation in Cloud SQL:', err));

          // Gamification Ledger: Creditar +300 XP pela graduação de faixa de forma idempotente
          fetch('/api/cloudsql/gamificacao/graduacao', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ alunoId, faixa: faixaOutorgada }),
          }).catch((err) => console.warn('[Gamification] Error recording graduation XP:', err));

          return updated;
        }
        return a;
      })
    );

    const studentName = alunos.find((a) => a.id === alunoId)?.nome || 'Atleta';
    setNotificacoes((prev) => [
      {
        id: Date.now().toString(),
        texto: `🥋🎉 SOLENIDADE DE GRADUAÇÃO! Com imensa honra, declaramos o atleta ${studentName} promovido para a Faixa ${faixaOutorgada.toUpperCase()}! Que essa nova etapa traga sabedoria e persistência. Oss! 🔴⚫`,
        data: new Date().toLocaleString('pt-BR'),
        para: 'Enviar para todos',
        de: 'PROFESSOR YURI CRUZ',
      },
      ...prev,
    ]);
  };

  // Admin: News publisher
  const handlePublicarNoticia = async (titulo: string, conteudo: string, tipo: 'noticia' | 'aviso' | 'urgente') => {
    const nova: NewsItem = {
      id: Date.now(),
      titulo,
      conteudo,
      tipo,
      data: new Date().toLocaleString('pt-BR'),
      autor: usuarioLogado?.nome || 'PROFESSOR YURI CRUZ',
    };
    try {
      await fetch('/api/cloudsql/noticias/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ noticia: nova }),
      });
    } catch (err) {
      console.warn('Erro ao salvar notícia no servidor:', err);
    }
    setNoticias((prev) => [nova, ...prev]);
  };

  // Admin/Professor: Video adder
  const handleAddVideo = async (titulo: string, descricao: string, url: string, base64Local: string | null) => {
    let videoId: string | null = null;
    if (url) {
      if (url.includes('youtube.com/watch?v=')) {
        videoId = url.split('v=')[1]?.split('&')[0] || null;
      } else if (url.includes('youtu.be/')) {
        videoId = url.split('youtu.be/')[1]?.split('?')[0] || null;
      }
    }

    const novo: VideoItem = {
      id: Date.now(),
      titulo,
      descricao,
      url,
      videoId,
      arquivoLocal: base64Local,
      tipoFonte: base64Local ? 'local' : 'youtube',
      data: new Date().toLocaleString('pt-BR'),
      autor: usuarioLogado?.nome || 'Mestre Carlos',
    };
    try {
      await fetch('/api/cloudsql/videos/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ video: novo }),
      });
    } catch (err) {
      console.warn('Erro ao salvar vídeo no servidor:', err);
    }
    setVideos((prev) => [novo, ...prev]);
  };

  // Admin: Certificates attaching helper with persistent upload to Neon
  const handleAddCertificado = async (alunoId: number, nomeArq: string, pdfBase64: string) => {
    const student = alunos.find((a) => a.id === alunoId);
    if (!student) {
      throw new Error('Aluno não encontrado para emissão do certificado.');
    }

    const cleanFileName = nomeArq.toLowerCase().endsWith('.pdf') ? nomeArq : `${nomeArq}.pdf`;

    // 1. Upload do PDF para persistência e deduplicação no Neon
    const uploadRes = await fetch('/api/cloudsql/documents/upload', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        base64: pdfBase64,
        fileName: cleanFileName,
        mimeType: 'application/pdf',
        alunoId,
      }),
    });

    const uploadData = await uploadRes.json();
    if (!uploadRes.ok || !uploadData.success) {
      throw new Error(uploadData?.error || 'Erro ao realizar upload do certificado no servidor.');
    }

    const storageUrl = uploadData.storageUrl || `/api/cloudsql/documents/file/${uploadData.fileKey}`;
    const certId = Date.now();

    // 2. Metadados do certificado com a referência persistida do arquivo (NUNCA base64!)
    const novo: CertificateItem = {
      id: certId,
      alunoId,
      alunoNome: student.nome,
      nomeArquivo: cleanFileName,
      arquivoPDF: storageUrl,
      data: new Date().toLocaleString('pt-BR'),
      enviadoPor: usuarioLogado?.nome || 'Mestre Carlos Silva',
      fileHash: uploadData.hashSHA256,
      fileSizeBytes: uploadData.fileSize,
      storageUrl,
    };

    // 3. Persistência dos metadados do certificado no backend Neon
    const saveRes = await fetch('/api/cloudsql/certificados/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ certificado: novo }),
    });

    const saveData = await saveRes.json().catch(() => ({}));
    if (!saveRes.ok || saveData?.success === false) {
      throw new Error(saveData?.error || 'Erro ao persistir certificado no banco de dados.');
    }

    // 4. Atualizar o estado local e localStorage com a referência limpa
    setCertificados((prev) => {
      const updated = [novo, ...prev.filter((c) => c.id !== novo.id)];
      try {
        localStorage.setItem('arena_certificados', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    // 5. Enviar notificação ao aluno
    setNotificacoes((prev) => [
      {
        id: Date.now().toString(),
        texto: `📜 CERTIFICADO EMITIDO: Um novo certificado oficial de graduação (${cleanFileName}) foi anexado e está disponível para download na sua aba "Certificados".`,
        data: new Date().toLocaleString('pt-BR'),
        para: student.nome,
        de: usuarioLogado?.nome || 'Diretoria',
      },
      ...prev,
    ]);
  };

  const handleRemoverCertificado = async (id: number) => {
    try {
      const res = await fetch(`/api/cloudsql/certificados/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        const errorMsg = data?.error || `Erro HTTP ${res.status} ao excluir certificado.`;
        console.error('[Certificados] Erro ao excluir certificado no servidor:', errorMsg);
        alert(`Não foi possível excluir o certificado: ${errorMsg}`);
        return;
      }

      // Sucesso confirmado pelo servidor: remove do estado local e localStorage
      setCertificados((prev) => {
        const updated = prev.filter((c) => c.id !== id);
        try {
          localStorage.setItem('arena_certificados', JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });
    } catch (err: any) {
      const errorMsg = err?.message || 'Falha de comunicação com o servidor.';
      console.error('[Certificados] Falha na exclusão remota do certificado:', err);
      alert(`Erro de conexão ao excluir o certificado: ${errorMsg}`);
    }
  };

  // Chat: sending notifications custom dispatcher
  const handleEnviarNotificacao = (texto: string, para: string) => {
    const nova: Notification = {
      id: Date.now().toString(),
      texto,
      data: new Date().toLocaleString('pt-BR'),
      para,
      de: usuarioLogado?.nome || 'Administração',
    };
    setNotificacoes((prev) => [nova, ...prev]);
  };

  // Admin: Approve professor
  const handleAprovarProfessor = (profId: number) => {
    handleAprovarUsuario(profId);
    alert('Professor aprovado com sucesso! Agora ele tem permissão de acesso ao sistema.');
  };

  // Admin: Theme customization
  const handleThemeChange = (newThemeKey: string) => {
    setThemeKey(newThemeKey);
    try {
      localStorage.setItem('arena_theme_key', newThemeKey);
      localStorage.setItem('themeKey', newThemeKey);
    } catch (e) {
      console.warn(e);
    }
    if (isHydratedRef.current) {
      syncState('themeKey', newThemeKey);
    }
  };

  // Admin: Training schedules checklist
  const handleAddTrainingSchedule = (diaSemana: string, horario: string, status: 'aguardando' | 'confirmado' | 'cancelado') => {
    const newId = Date.now().toString();
    const newItem: TrainingSchedule = {
      id: newId,
      diaSemana,
      horario,
      status,
    };
    setTrainingSchedules((prev) => [...prev, newItem]);
  };

  const handleUpdateTrainingStatus = (id: string, newStatus: 'aguardando' | 'confirmado' | 'cancelado') => {
    setTrainingSchedules((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: newStatus } : item))
    );
  };

  const handleDeleteTrainingSchedule = (id: string) => {
    setTrainingSchedules((prev) => prev.filter((item) => item.id !== id));
  };

  // Admin: Approval of users (students/professors/instructors)
  const handleAprovarUsuario = async (id: number): Promise<boolean> => {
    const targetUser = usuarios.find((u) => Number(u.id) === Number(id));
    if (!targetUser) return false;

    const todayStr = getSaoPauloDateInfo().dateStr;
    const updatedUser: User = {
      ...targetUser,
      aprovado: true,
      status: 'ativo',
      dataAprovacao: todayStr,
    };

    try {
      const authHeaders = await getFreshAuthHeaders();

      // 1. Save approved user status to Cloud SQL FIRST and validate HTTP 2xx
      const userRes = await fetch('/api/cloudsql/users/save', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(stripTurmaFields(updatedUser)),
      });
      const userData = await userRes.json().catch(() => ({}));

      if (!userRes.ok || userData.success === false) {
        const errorMsg = userData.error || userData.details || `Erro ${userRes.status} ao aprovar usuário.`;
        alert(`⚠️ Não foi possível aprovar o cadastro: ${errorMsg}`);
        return false;
      }

      // 2. If student, save approved student status to Cloud SQL FIRST and validate HTTP 2xx
      let updatedStudentToSave: Student | null = null;

      if (targetUser.tipo === 'aluno') {
        const targetCpfDigits = targetUser.cpf ? targetUser.cpf.replace(/\D/g, '') : '';
        const targetEmailLower = targetUser.email ? targetUser.email.trim().toLowerCase() : '';

        // Match existing student by usuarioId, uid, CPF (11 digits), or email
        const existingStudent = alunos.find((a) => {
          if (a.usuarioId != null && Number(a.usuarioId) === Number(id)) return true;
          if (a.uid && targetUser.uid && String(a.uid) === String(targetUser.uid)) return true;
          if (targetCpfDigits && targetCpfDigits.length === 11 && a.cpf && a.cpf.replace(/\D/g, '') === targetCpfDigits) return true;
          if (targetEmailLower && !targetEmailLower.endsWith('@arena.com') && a.email && a.email.trim().toLowerCase() === targetEmailLower) return true;
          return false;
        });

        if (existingStudent) {
          updatedStudentToSave = {
            ...existingStudent,
            usuarioId: targetUser.id,
            userId: targetUser.uid || existingStudent.userId || existingStudent.uid || String(targetUser.id),
            uid: targetUser.uid || existingStudent.uid || existingStudent.userId || String(targetUser.id),
            ativo: true,
            status: 'ativo' as const,
            dataAprovacao: existingStudent.dataAprovacao || todayStr,
            dataInicioTreino: existingStudent.dataInicioTreino || targetUser.dataInicioTreino || todayStr,
          };
        } else {
          const newStudentId = Math.max(...alunos.map((a) => a.id), 0) + 1;
          updatedStudentToSave = {
            id: newStudentId,
            usuarioId: targetUser.id,
            userId: targetUser.uid || String(targetUser.id),
            uid: targetUser.uid || String(targetUser.id),
            nome: targetUser.nome,
            cpf: targetUser.cpf || '',
            dataNascimento: targetUser.dataNascimento || '',
            idade: calculatePersonAge(targetUser.dataNascimento),
            faixa: targetUser.faixa || 'Faixa Branca',
            fotoPerfil: targetUser.fotoPerfil || '',
            ativo: true,
            status: 'ativo',
            endereco: targetUser.endereco || '',
            whatsapp: targetUser.whatsapp || '',
            tipoSangue: targetUser.tipoSangue || '',
            alergico: targetUser.alergico || '',
            checkins: [],
            pontosCompeticao: 0,
            notaAvaliacao: null,
            mediaGeral: 0,
            medalhasOuro: 0,
            medalhasPrata: 0,
            medalhasBronze: 0,
            professorResponsavelId: targetUser.professorResponsavelId,
            professorResponsavelNome: targetUser.professorResponsavelNome,
            dataInicioTreino: targetUser.dataInicioTreino || todayStr,
            dataCadastro: targetUser.dataCadastro || todayStr,
            dataAprovacao: todayStr,
            createdAt: targetUser.createdAt || new Date().toISOString(),
          };
        }

        const studentRes = await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(stripTurmaFields(updatedStudentToSave)),
        });
        const studentData = await studentRes.json().catch(() => ({}));

        if (!studentRes.ok || studentData.success === false) {
          const errorMsg = studentData.error || studentData.details || `Erro ${studentRes.status} ao aprovar aluno.`;
          alert(`⚠️ Não foi possível aprovar o aluno: ${errorMsg}`);
          return false;
        }
      }

      // 3. ONLY after ALL backend calls return HTTP 2xx: update local React state!
      setUsuarios((prev) =>
        prev.map((u) => {
          if (Number(u.id) === Number(id)) {
            if (u.tipo === 'professor' || u.tipo === 'instrutor') {
              setProfessores((profList) => {
                const exists = profList.some((p) => Number(p.id) === Number(id));
                if (exists) {
                  return profList.map((p) => (Number(p.id) === Number(id) ? { ...p, aprovado: true } : p));
                } else {
                  return [...profList, { id: u.id, nome: u.nome, email: u.email, aprovado: true }];
                }
              });
            }
            return updatedUser;
          }
          return u;
        })
      );

      if (updatedStudentToSave) {
        const stToSave = updatedStudentToSave;
        setAlunos((prevAlunos) => {
          const exists = prevAlunos.some((a) => Number(a.id) === Number(stToSave.id));
          if (exists) {
            return prevAlunos.map((a) => (Number(a.id) === Number(stToSave.id) ? stToSave : a));
          } else {
            return [...prevAlunos, stToSave];
          }
        });
      }

      // 4. Update Carteirinha status to 'ativo' and sync with Cloud SQL & localStorage
      try {
        const entityType = updatedUser.tipo === 'aluno' ? 'student' : 'user';
        const entityId = updatedStudentToSave ? String(updatedStudentToSave.id) : String(updatedUser.id);
        const cardCred = getOrCreateUserCredential(
          entityType,
          entityId,
          updatedUser,
          updatedStudentToSave || undefined
        );
        if (cardCred) {
          cardCred.status = 'ativo';
          saveSingleCredentialCloudSQL(cardCred);
          await updateUserCarteirinhaStatus(updatedUser.id, 'ativo', 'Aprovação oficial de cadastro', updatedUser);
        }
      } catch (cardErr) {
        console.warn('Auto-sync carteirinha upon approval warning:', cardErr);
      }

      return true;
    } catch (err: any) {
      console.error('[handleAprovarUsuario Error]:', err);
      alert(`⚠️ Erro de rede ao aprovar cadastro: ${err?.message || 'Falha de conexão.'}`);
      return false;
    }
  };

  const handleDeletarUsuario = async (idOrUid: number | string, userObj?: User) => {
    const user = userObj || usuarios.find((u) => (
      String(u.id) === String(idOrUid) ||
      (u.uid && String(u.uid) === String(idOrUid)) ||
      (typeof idOrUid === 'number' && u.id === idOrUid)
    ));

    if (user && (user.tipo === 'admin' || user.email === 'admin@admin.com')) {
      alert('A conta administradora é a conta base da plataforma e não pode ser excluída.');
      return;
    }

    // Use user.uid as preferred identifier, fallback to user.id or param
    const targetIdentifier = (user?.uid && user.uid.trim()) ? user.uid.trim() : (user?.id !== undefined && user?.id !== null ? String(user.id) : String(idOrUid));

    try {
      const headers = await getFreshAuthHeaders();

      // 1. Send DELETE request to Cloud SQL API
      const res = await fetch(`/api/cloudsql/users/${encodeURIComponent(targetIdentifier)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.success === false) {
        const errorMsg = data.error || data.details || `Erro ${res.status} ao excluir usuário.`;
        alert(`⚠️ Não foi possível excluir o usuário: ${errorMsg}`);
        return;
      }

      // 2. Only on HTTP 2xx success: update React state & purge local storage caches
      const rawId = user ? user.id : (typeof idOrUid === 'number' ? idOrUid : parseInt(String(idOrUid), 10));
      const rawUid = user?.uid || (typeof idOrUid === 'string' ? idOrUid : '');
      const userCpfClean = user?.cpf && !user.cpf.startsWith('INF-') ? user.cpf.replace(/\D/g, '') : '';
      const userEmailClean = user?.email ? user.email.trim().toLowerCase() : '';
      const uNameNorm = user?.nome ? user.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

      const linkedStudent = alunos.find((a) => {
        if (rawId && a.usuarioId != null && Number(a.usuarioId) === Number(rawId)) return true;
        if (rawUid && a.uid && String(a.uid) === String(rawUid)) return true;
        if (rawUid && a.userId && String(a.userId) === String(rawUid)) return true;
        if (userCpfClean && a.cpf && a.cpf.replace(/\D/g, '') === userCpfClean) return true;
        return false;
      });

      const nextUsers = usuarios.filter((u) => {
        if (rawId && Number(u.id) === Number(rawId)) return false;
        if (rawUid && u.uid && String(u.uid) === String(rawUid)) return false;
        if (userEmailClean && u.email && u.email.trim().toLowerCase() === userEmailClean) return false;
        return true;
      });

      const nextAlunos = alunos.filter((a) => {
        if (rawId && a.usuarioId != null && Number(a.usuarioId) === Number(rawId)) return false;
        if (rawId && Number(a.id) === Number(rawId)) return false;
        if (linkedStudent && Number(a.id) === Number(linkedStudent.id)) return false;
        if (rawUid && a.uid && String(a.uid) === String(rawUid)) return false;
        if (rawUid && a.userId && String(a.userId) === String(rawUid)) return false;
        if (userCpfClean && a.cpf && a.cpf.replace(/\D/g, '') === userCpfClean) return false;
        if (userEmailClean && a.email && a.email.trim().toLowerCase() === userEmailClean) return false;
        const aNameNorm = a.nome ? a.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";
        if (uNameNorm && aNameNorm === uNameNorm && user?.tipo === 'aluno') return false;
        return true;
      });

      setUsuarios(nextUsers);
      setAlunos(nextAlunos);
      setProfessores((prev) => prev.filter((p) => {
        if (rawId && Number(p.id) === Number(rawId)) return false;
        if (rawUid && (p as any).uid && String((p as any).uid) === String(rawUid)) return false;
        if (userEmailClean && p.email.trim().toLowerCase() === userEmailClean) return false;
        return true;
      }));

      // Cascade remove non-historical local UI state
      setCheckinsPendentes((prev) => prev.filter(c => {
        if (rawId && Number(c.alunoId) === Number(rawId)) return false;
        if (uNameNorm && c.alunoNome && c.alunoNome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === uNameNorm) return false;
        return true;
      }));
      setNotificacoes((prev) => prev.filter(n => {
        if (rawId && (Number(n.usuarioId) === Number(rawId) || Number(n.destinatarioId) === Number(rawId))) return false;
        return true;
      }));

      alert(`✅ O cadastro ${user?.nome ? `de "${user.nome}"` : ''} foi excluído com sucesso!`);
    } catch (err: any) {
      alert(`⚠️ Erro de rede ou servidor ao tentar excluir o usuário: ${err?.message || String(err)}`);
    }
  };

  // Admin/User: Personal Profile updates
  const handleSaveAdminProfile = async (updatedUser: User) => {
    let u = { ...updatedUser };
    if (!u.nome) {
      u.nome = 'Administrador';
    }

    try {
      const token = (u as any)?.token || usuarioLogado?.token || (typeof localStorage !== 'undefined' ? localStorage.getItem('arena_auth_token') : null);
      const authHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      // 1. Persist user entity to backend first and validate response (REGRA 7)
      const res = await fetch('/api/cloudsql/users/save', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(stripTurmaFields(u)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.message || data.error || `Erro ao atualizar perfil (Status ${res.status})`);
      }

      // 2. Persist associated student entity if existing
      const linkedStudent = alunos.find(
        (a) => Number(a.usuarioId) === Number(u.id) || (u.cpf && a.cpf && a.cpf.replace(/\D/g, '') === u.cpf.replace(/\D/g, ''))
      );
      if (linkedStudent) {
        const studentPayload = {
          ...linkedStudent,
          usuarioId: u.id,
          userId: u.uid || linkedStudent.userId || linkedStudent.uid || String(u.id),
          uid: u.uid || linkedStudent.uid || linkedStudent.userId || String(u.id),
          nome: u.nome,
          email: u.email || linkedStudent.email,
          whatsapp: u.whatsapp,
          endereco: u.endereco,
          tipoSangue: u.tipoSangue,
          alergico: u.alergico,
          fotoPerfil: u.fotoPerfil,
          faixa: u.faixa || linkedStudent.faixa,
          contatoEmergenciaNome: u.contatoEmergenciaNome,
          contatoEmergenciaTelefone: u.contatoEmergenciaTelefone,
          ...(u.senha ? { senha: u.senha } : {}),
        };
        await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(stripTurmaFields(studentPayload)),
        }).catch((err) => console.warn('Aviso ao sincronizar dados com alunos:', err));
      }

      // 3. Atualizar estado local SOMENTE após confirmação do backend (Regra 7)
      setUsuarioLogado(u);
      persistSessionUser(u);
      setUsuarios((prev) => prev.map((usr) => (Number(usr.id) === Number(u.id) ? u : usr)));

      // Update associated student details if necessary
      setAlunos((prev) =>
        prev.map((a) =>
          Number(a.usuarioId) === Number(u.id) || (u.cpf && a.cpf && a.cpf.replace(/\D/g, '') === u.cpf.replace(/\D/g, ''))
            ? {
                ...a,
                nome: u.nome,
                email: u.email || a.email,
                whatsapp: u.whatsapp,
                endereco: u.endereco,
                tipoSangue: u.tipoSangue,
                alergico: u.alergico,
                fotoPerfil: u.fotoPerfil,
                faixa: u.faixa || a.faixa,
                contatoEmergenciaNome: u.contatoEmergenciaNome,
                contatoEmergenciaTelefone: u.contatoEmergenciaTelefone,
                ...(u.senha ? { senha: u.senha } : {}),
              }
            : a
        )
      );

      // Purgar cache de carteirinhas em memória para o titular
      updateInMemoryCarteirinhaPhoto(u.id, u.fotoPerfil || null);
    } catch (saveErr: any) {
      console.error('Erro ao persistir perfil no Cloud SQL:', saveErr);
      alert(`⚠️ Erro ao salvar perfil: ${saveErr?.message || String(saveErr)}`);
      throw saveErr;
    }
  };

  // Admin: Change student password
  const handleChangeStudentPassword = async (alunoId: number, novaSenha: string) => {
    const student = alunos.find((a) => Number(a.id) === Number(alunoId));
    if (!student) return;

    const studentCpfClean = student.cpf ? student.cpf.replace(/\D/g, '') : '';
    const studentNameNormalized = student.nome ? student.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

    const matchedUser = usuarios.find((u) => {
      if (student.usuarioId && Number(u.id) === Number(student.usuarioId)) return true;
      if (studentCpfClean && u.cpf && u.cpf.replace(/\D/g, '') === studentCpfClean) return true;
      const uNameNormalized = u.nome ? u.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";
      if (uNameNormalized && uNameNormalized === studentNameNormalized && u.tipo === 'aluno') return true;
      return false;
    });

    if (!matchedUser) {
      console.warn('Este aluno não possui uma conta de usuário correspondente em usuarios.');
      return;
    }

    const trimmedNewPass = novaSenha.trim();
    // AWAIT backend confirmation before updating local state (Regra 7)
    const success = await saveUserPassword(matchedUser, trimmedNewPass);
    if (success) {
      setUsuarios((prev) =>
        prev.map((u) => (Number(u.id) === Number(matchedUser.id) ? { ...u, senha: trimmedNewPass } : u))
      );
    } else {
      alert('⚠️ Erro ao atualizar senha no servidor. Nenhuma alteração local foi realizada.');
    }
  };

  // Reusable helper function to persist user password changes to Cloud SQL
  const saveUserPassword = async (userRecord: User, newSenha: string, authToken?: string): Promise<boolean> => {
    try {
      const trimmedPass = newSenha.trim();
      const updatedUserPayload = {
        ...userRecord,
        senha: trimmedPass,
      };

      const tokenToUse = authToken || (userRecord as any)?.token;

      let authHeaders: Record<string, string>;
      if (tokenToUse) {
        authHeaders = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenToUse}`,
        };
      } else {
        authHeaders = await getFreshAuthHeaders();
      }

      const response = await fetch('/api/cloudsql/users/save', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(stripTurmaFields(updatedUserPayload)),
      });

      if (!response.ok) {
        console.error(`saveUserPassword: HTTP error ${response.status}`);
        return false;
      }

      const json = await response.json().catch(() => null);
      if (json && json.success === true) {
        return true;
      }
      return false;
    } catch (err) {
      console.error('saveUserPassword: Network/Server error', err);
      return false;
    }
  };

  // Admin: Change any user password
  const handleChangeUserPassword = async (id: number | string, novaSenha: string): Promise<boolean> => {
    // 1. Direct search by user.id or user.uid
    let targetUser = usuarios.find(
      (u) => Number(u.id) === Number(id) || String(u.id) === String(id) || (u.uid && String(u.uid) === String(id))
    );

    // 2. Fallback: if 'id' was an aluno.id, lookup matching user
    if (!targetUser) {
      const student = alunos.find((a) => Number(a.id) === Number(id) || String(a.id) === String(id));
      if (student) {
        const studentCpfClean = student.cpf ? student.cpf.replace(/\D/g, '') : '';
        const studentNameNormalized = student.nome ? student.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";
        targetUser = usuarios.find((u) => {
          if (student.usuarioId && Number(u.id) === Number(student.usuarioId)) return true;
          if (studentCpfClean && u.cpf && u.cpf.replace(/\D/g, '') === studentCpfClean) return true;
          const uNameNormalized = u.nome ? u.nome.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";
          if (uNameNormalized && uNameNormalized === studentNameNormalized && u.tipo === 'aluno') return true;
          return false;
        });
      }
    }

    if (!targetUser) {
      alert('Erro: Usuário não encontrado.');
      return false;
    }

    const trimmedNewPass = novaSenha.trim();
    if (!trimmedNewPass) {
      alert('Erro: A nova senha não pode ser vazia.');
      return false;
    }

    // Send POST /api/cloudsql/users/save with auth headers
    const success = await saveUserPassword(targetUser, trimmedNewPass);

    if (!success) {
      alert('Erro ao alterar senha no servidor. A alteração NÃO foi salva no banco de dados.');
      return false;
    }

    // ONLY update local state AFTER confirmed HTTP 200 & success === true from backend
    const resolvedUserId = targetUser.id;
    setUsuarios((prev) =>
      prev.map((u) => {
        if (Number(u.id) === Number(resolvedUserId) || String(u.id) === String(resolvedUserId)) {
          return { ...u, senha: trimmedNewPass };
        }
        return u;
      })
    );

    // Sync active session if it matches the target user
    setUsuarioLogado((prev) => {
      if (prev && (Number(prev.id) === Number(resolvedUserId) || String(prev.id) === String(resolvedUserId))) {
        const updated = { ...prev, senha: trimmedNewPass };
        persistSessionUser(updated);
        return updated;
      }
      return prev;
    });

    alert(`Senha alterada com sucesso para o usuário ${targetUser.nome}!`);
    return true;
  };

  // Password Recovery: User submits reset request
  const handleSubmitRecuperacao = (cpf: string): boolean => {
    const cleanCpf = cpf.replace(/\D/g, '');
    const matchedUser = usuarios.find(
      (u) => u.cpf && u.cpf.replace(/\D/g, '') === cleanCpf
    );

    if (recuperacoesSenha.some((r) => r.cpf.replace(/\D/g, '') === cleanCpf && r.status === 'pendente')) {
      alert('Já existe uma solicitação de redefinição pendente para este CPF.');
      return false;
    }

    const newRequest = {
      id: Date.now().toString(),
      cpf: cpf,
      email: matchedUser ? matchedUser.email : undefined,
      data: new Date().toLocaleString('pt-BR'),
      status: 'pendente' as const,
    };

    setRecuperacoesSenha((prev) => [...prev, newRequest]);
    return true;
  };

  // Password Recovery: Admin clicks "Resetar Senha" (resets to 1234567)
  const handleResetarSenhaRecuperacao = async (requestId: string): Promise<boolean> => {
    const request = recuperacoesSenha.find((r) => r.id === requestId);
    if (!request) return false;

    const cleanReqCpf = request.cpf.replace(/\D/g, '');
    const userToReset = usuarios.find((u) => {
      const uCpfClean = u.cpf ? u.cpf.replace(/\D/g, '') : '';
      return uCpfClean && uCpfClean === cleanReqCpf;
    });

    if (!userToReset) {
      alert('Erro: Usuário correspondente a este CPF não foi encontrado.');
      return false;
    }

    // Reset password to '1234567' with auth headers
    const success = await saveUserPassword(userToReset, '1234567');

    if (!success) {
      alert('Erro: O servidor não confirmou a redefinição de senha. A solicitação NÃO foi resolvida.');
      return false;
    }

    // ONLY THEN update local state of usuarios
    setUsuarios((prev) =>
      prev.map((u) => (Number(u.id) === Number(userToReset.id) || String(u.id) === String(userToReset.id) ? { ...u, senha: '1234567' } : u))
    );

    // ONLY THEN remove or mark the request as resolved
    setRecuperacoesSenha((prev) =>
      prev.filter((r) => r.id !== requestId)
    );

    alert(`Senha redefinida com sucesso para 1234567 para o usuário ${userToReset.nome}.`);
    return true;
  };

  // Password Recovery: Admin deletes a log
  const handleRemoverSolicitacaoRecuperacao = (requestId: string) => {
    setRecuperacoesSenha((prev) => prev.filter((r) => r.id !== requestId));
  };

  // Password Recovery: Force first-time login change
  const handleMandatoryPasswordChange = async (userId: number | string, newSenha: string, authToken?: string): Promise<boolean> => {
    const targetUser = usuarios.find((u) => Number(u.id) === Number(userId) || String(u.id) === String(userId)) || usuarioLogado;
    if (!targetUser) {
      alert('Erro: Usuário não encontrado.');
      return false;
    }

    const trimmedNewPass = newSenha.trim();
    if (!trimmedNewPass) {
      alert('A nova senha não pode ser vazia.');
      return false;
    }

    const resetToken = authToken || (targetUser as any)?.token;
    if (!resetToken && !usuarioLogado) {
      alert('Erro de autenticação: Token de segurança não encontrado.');
      return false;
    }

    // Send POST /api/cloudsql/users/save with auth headers
    const success = await saveUserPassword(targetUser, trimmedNewPass, resetToken);

    if (!success) {
      alert('Erro ao salvar a nova senha no banco de dados. Por favor, tente novamente.');
      return false;
    }

    // ONLY AFTER backend confirmation:
    setUsuarios((prev) =>
      prev.map((u) => {
        if (Number(u.id) === Number(userId) || String(u.id) === String(userId)) {
          return { ...u, senha: trimmedNewPass };
        }
        return u;
      })
    );

    setUsuarioLogado((prev) => {
      if (prev && (Number(prev.id) === Number(userId) || String(prev.id) === String(userId))) {
        const updated = { ...prev, senha: trimmedNewPass, token: resetToken || prev.token };
        persistSessionUser(updated);
        return updated;
      }
      return prev;
    });

    return true;
  };

  // Carousel Manage Handlers
  const handleAdicionarFotoCarrossel = (fotoBase64: string) => {
    setCarouselFotos((prev) => [...prev, fotoBase64]);
  };

  const handleRemoverUltimaFoto = () => {
    setCarouselFotos((prev) => prev.slice(0, -1));
  };

  // Publicidade Click & View Handlers
  const handleRegistrarCliquePublicidade = (campaignId: string, pagina: string) => {
    setPublicidades((prev) =>
      prev.map((pub) => {
        if (pub.id === campaignId) {
          const clicks = (pub.cliques || 0) + 1;
          const history = pub.historicoCliques || [];
          const newEntry = {
            dataHora: new Date().toLocaleString('pt-BR'),
            pagina,
          };
          return {
            ...pub,
            cliques: clicks,
            historicoCliques: [newEntry, ...history].slice(0, 100),
          };
        }
        return pub;
      })
    );
  };

  const handleRegistrarVisualizacaoPublicidade = (campaignId: string) => {
    setPublicidades((prev) =>
      prev.map((pub) => {
        if (pub.id === campaignId) {
          return {
            ...pub,
            visualizacoes: (pub.visualizacoes || 0) + 1,
          };
        }
        return pub;
      })
    );
  };

  // Renders the correct pane based on tab selection
  const renderAdminPane = () => {
    const adminManageableAlunos = alunosComCheckinsReais.filter((a) => {
      if (!usuarioLogado) return false;
      const isUriOrAdmin =
        (a.nome && (a.nome.toUpperCase().includes('URI CRUZ') || a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('ADMINISTRADOR'))) ||
        (a.email && (a.email.includes('admin') || a.email.includes('uricruz') || a.email.includes('yuricruz')));
      if (isUriOrAdmin) return false;

      // Para Professor ou Instrutor Geral: restringir estritamente aos alunos sob sua responsabilidade
      if (usuarioLogado.tipo !== 'admin') {
        if (!isStudentAssignedToProfessor(a, usuarioLogado, turmas)) {
          return false;
        }
      }

      return true;
    });

    const visibleAlunos = alunosComCheckinsReais.filter((a) => {
      if (!usuarioLogado) return false;

      // 1. Exclude YURI CRUZ / Admin accounts from student lists
      const isUriOrAdmin =
        (a.nome && (a.nome.toUpperCase().includes('URI CRUZ') || a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('ADMINISTRADOR'))) ||
        (a.email && (a.email.includes('admin') || a.email.includes('uricruz') || a.email.includes('yuricruz')));
      if (isUriOrAdmin) return false;

      // 2. Regra Canônica: Apenas alunos aprovados e ativos são operacionais
      if (!isAlunoOperacional(a, usuarios)) {
        return false;
      }

      // 3. Cross-check with linked user profile
      const matchedUser = usuarios.find((u) => {
        if (a.usuarioId && (String(u.id) === String(a.usuarioId) || Number(u.id) === Number(a.usuarioId))) return true;
        if (a.cpf && u.cpf && a.cpf.replace(/\D/g, '') === u.cpf.replace(/\D/g, '')) return true;
        if (a.email && u.email && a.email.trim().toLowerCase() === u.email.trim().toLowerCase()) return true;
        return false;
      });

      if (matchedUser) {
        if (matchedUser.tipo === 'admin' || matchedUser.tipo === 'professor' || matchedUser.tipo === 'instrutor') {
          return false; // Exclude non-student user profiles
        }
      }

      // 4. For Professors/Instructors: filter by responsible teacher using canonical N:N authorization
      if (usuarioLogado.tipo !== 'admin') {
        if (!isStudentAssignedToProfessor(a, usuarioLogado, turmas)) {
          return false;
        }
      }

      return true;
    });

    // Guarda de autorização canônica por módulo
    if (!canAccessModule(usuarioLogado, activeAdminTab)) {
      return (
        <div className="bg-[#141414] border border-red-500/30 p-8 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8 shadow-2xl animate-scale-in">
          <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-black text-white uppercase tracking-wider">Acesso Restrito</h3>
          <p className="text-xs text-neutral-400 leading-relaxed">
            Este módulo é de acesso exclusivo do perfil <strong>Administrador (ADM)</strong>.
          </p>
          <div className="pt-2">
            <button
              onClick={() => setActiveAdminTab('dashboard')}
              className="bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white font-bold py-2.5 px-6 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
            >
              Voltar ao Dashboard
            </button>
          </div>
        </div>
      );
    }

    switch (activeAdminTab) {
      case 'dashboard':
        return (
          <DashboardPane
            user={usuarioLogado!}
            usuarios={usuarios}
            alunos={visibleAlunos}
            checkinsPendentes={checkinsPendentes}
            checkinsConfirmados={checkinsConfirmados}
            notificacoes={notificacoes}
            carouselFotos={carouselFotos}
            carouselPaginas={carouselPaginas}
            onUpdateCarouselPaginas={setCarouselPaginas}
            logoApp={logoApp}
            onAprovarCheckin={handleAprovarCheckin}
            onAprovarTodosCheckins={handleAprovarTodosCheckins}
            onAdicionarFotoCarrossel={handleAdicionarFotoCarrossel}
            onRemoverUltimaFoto={handleRemoverUltimaFoto}
            onOpenParabensModal={handleOpenParabensModal}
            onLogoChange={setLogoApp}
            onRemoverNotificacao={handleRemoverNotificacao}
            trainingSchedules={trainingSchedules}
            themeKey={themeKey}
            onThemeChange={handleThemeChange}
            onAddTrainingSchedule={handleAddTrainingSchedule}
            onUpdateTrainingStatus={handleUpdateTrainingStatus}
            onDeleteTrainingSchedule={handleDeleteTrainingSchedule}
            onAprovarUsuario={handleAprovarUsuario}
            onDeletarUsuario={handleDeletarUsuario}
            onSaveAdminProfile={handleSaveAdminProfile}
            publicidades={publicidades}
            exibirPublicidadeAdmin={exibirPublicidadeAdmin}
            onToggleExibirPublicidadeAdmin={handleToggleExibirPublicidadeAdmin}
            onAddPublicidade={(imagemUrl, paginas, slideNumero) => {
              setPublicidades((prev) => {
                const filtered = prev.filter((item) => item.slideNumero !== slideNumero);
                const newItem: PublicidadeItem = {
                  id: `slide-${slideNumero}-${Math.random().toString().slice(2, 6)}`,
                  imagemUrl,
                  paginas,
                  slideNumero
                };
                return [...filtered, newItem].sort((a, b) => (a.slideNumero || 0) - (b.slideNumero || 0));
              });
            }}
            onRemovePublicidade={(id) => {
              setPublicidades((prev) => prev.filter((item) => item.id !== id));
            }}
            onUpdatePublicidadePages={(id, paginas) => {
              setPublicidades((prev) =>
                prev.map((item) => (item.id === id ? { ...item, paginas } : item))
              );
            }}
            justificativasFaltas={justificativasFaltas}
            onAprovarJustificativa={handleAprovarJustificativa}
            onRejeitarJustificativa={handleRejeitarJustificativa}
            publicidadePosicao={publicidadePosicao}
            onUpdatePublicidadePosicao={setPublicidadePosicao}
            onRegistrarCliquePublicidade={handleRegistrarCliquePublicidade}
            onRegistrarVisualizacaoPublicidade={handleRegistrarVisualizacaoPublicidade}
            onOpenPlacar={() => window.open('https://arenadocompetidor.ai.studio', '_blank', 'noopener,noreferrer')}
            turmas={turmas}
            aulasCanceladas={aulasCanceladas}
            studentDocuments={studentDocuments}
            operationalTasks={operationalTasks}
            calendarEvents={customCalendarEvents}
            studentAchievements={studentAchievements}
            studentGoals={studentGoals}
            renewalRecords={registrosRenovacao}
            retentionRecords={registrosRetencao}
            sentExams={provasEnviadas}
            onNavigateToTab={(tabId) => {
              setActiveAdminTab(tabId);
            }}
          />
        );
      case 'alunos':
        return (
          <AlunosPane
            currentUser={usuarioLogado!}
            alunos={adminManageableAlunos}
            onAddAluno={handleAddAluno}
            onToggleStatus={handleToggleStatus}
            onDeletarAluno={handleDeletarAluno}
            onChangePassword={handleChangeStudentPassword}
            onDeletarUsuario={handleDeletarUsuario}
            onChangeUserPassword={handleChangeUserPassword}
            onAprovarUsuario={handleAprovarUsuario}
            isAdmin={usuarioLogado?.tipo === 'admin'}
            onUpdateAluno={handleUpdateAluno}
            onUpdateUsuario={handleUpdateUsuario}
            usuarios={usuarios}
            turmas={turmas}
          />
        );
      case 'checkin': {
        const myPendingCheckins = checkinsPendentes.filter(req => visibleAlunos.some(a => a.id === req.alunoId));
        const pendingProfessoresCount = canonicalProfessorCheckins.filter(c => c.status === 'PENDENTE').length;
        const isAdmin = usuarioLogado?.tipo === 'admin';

        return (
          <div className="space-y-6">
            {/* SUB-TAB SWITCHER FOR CHECK-IN MODULE */}
            <div className="flex flex-wrap gap-2 bg-[#141414] p-1.5 rounded-2xl border border-neutral-800 max-w-2xl text-left">
              <button
                type="button"
                onClick={() => setCheckinSubTab('competidores')}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
                  checkinSubTab === 'competidores'
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{isAdmin ? 'Competidores / Alunos' : 'Minhas Turmas (Alunos)'}</span>
                {myPendingCheckins.length > 0 && (
                  <span className="ml-1 px-2 py-0.5 text-[10px] bg-amber-500 text-black font-black rounded-full">
                    {myPendingCheckins.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setCheckinSubTab('professores')}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
                  checkinSubTab === 'professores'
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{isAdmin ? 'Professores e Instrutores' : 'Minha Presença & Histórico'}</span>
                {isAdmin && pendingProfessoresCount > 0 && (
                  <span className="ml-1 px-2 py-0.5 text-[10px] bg-amber-500 text-black font-black rounded-full">
                    {pendingProfessoresCount}
                  </span>
                )}
              </button>

              {(isAdmin || usuarioLogado?.email === 'admin@admin.com') && (
                <button
                  type="button"
                  onClick={() => setCheckinSubTab('professorUriCruz')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
                    checkinSubTab === 'professorUriCruz'
                      ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <GraduationCap className="w-4 h-4 text-orange-400" />
                  <span>PROFESSOR YURI CRUZ</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setCheckinSubTab('locaisCheckin')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
                    checkinSubTab === 'locaisCheckin'
                      ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-md'
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <MapPin className="w-4 h-4 text-teal-400" />
                  <span>Locais de Check-in (GPS)</span>
                </button>
              )}
            </div>

            {checkinSubTab === 'competidores' ? (
              <CompetitoresCheckinDashboard
                currentUser={usuarioLogado!}
                alunos={visibleAlunos}
                usuarios={usuarios}
                checkinsPendentes={checkinsPendentes}
                checkinsConfirmados={checkinsConfirmados}
                turmas={turmas}
                professores={professores}
                onAprovarCheckin={handleAprovarCheckin}
                onRejeitarCheckinSingle={handleRejeitarCheckinSingle}
                onAprovarTodosCheckins={handleAprovarTodosCheckins}
                isAdmin={isAdmin}
                justificativasFaltas={justificativasFaltas}
                onAprovarJustificativa={handleAprovarJustificativa}
                onRejeitarJustificativa={handleRejeitarJustificativa}
                onExcluirJustificativa={handleExcluirJustificativa}
                onAdicionarPresencaManual={handleAdicionarPresencaManual}
                onReverterFalta={handleReverterFaltaParaPresenca}
              />
            ) : checkinSubTab === 'professores' ? (
              <ProfessoresCheckinPane
                currentUser={usuarioLogado!}
                professorCheckins={canonicalProfessorCheckins}
                usuarios={usuarios}
                trainingSchedules={trainingSchedules}
                turmas={turmas}
                onAddCheckin={handleAddProfessorCheckin}
                onAprovarCheckin={handleAprovarProfessorCheckin}
                onRejeitarCheckin={handleRejeitarProfessorCheckin}
                onDeleteCheckin={handleDeleteProfessorCheckin}
                themeKey={themeKey}
              />
            ) : checkinSubTab === 'locaisCheckin' ? (
              <CheckinLocationsPane
                currentUser={usuarioLogado!}
                themeKey={themeKey}
              />
            ) : (
              <ProfessorUriCruzPane
                currentUser={usuarioLogado!}
                turmas={turmas}
                alunos={alunosComCheckinsReais}
                usuarios={usuarios}
                checkinsPendentes={checkinsPendentes}
                checkinsConfirmados={checkinsConfirmados}
                justificativasFaltas={justificativasFaltas}
                trainingSchedules={trainingSchedules}
                onAprovarCheckin={handleAprovarCheckin}
                onAprovarTodosCheckins={handleAprovarTodosCheckins}
                onAprovarJustificativa={handleAprovarJustificativa}
                onRejeitarJustificativa={handleRejeitarJustificativa}
                onExcluirJustificativa={handleExcluirJustificativa}
                onReverterFalta={handleReverterFaltaParaPresenca}
                themeKey={themeKey}
              />
            )}
          </div>
        );
      }
      case 'rankings':
        return <GamificacaoPane currentUser={usuarioLogado!} alunos={visibleAlunos} turmas={turmas} justificativasFaltas={justificativasFaltas} checkinsConfirmados={checkinsConfirmados} onAdicionarMedalha={handleAdicionarMedalha} onRemoverMedalha={handleRemoverMedalha} onAjustarMedalhas={handleAjustarContadorMedalhas} initialTab="ranking" />;
      case 'gamificacao':
        return <GamificacaoPane currentUser={usuarioLogado!} alunos={visibleAlunos} turmas={turmas} justificativasFaltas={justificativasFaltas} checkinsConfirmados={checkinsConfirmados} onAdicionarMedalha={handleAdicionarMedalha} onRemoverMedalha={handleRemoverMedalha} onAjustarMedalhas={handleAjustarContadorMedalhas} />;
      case 'rankingPresenca':
        return <GamificacaoPane currentUser={usuarioLogado!} alunos={visibleAlunos} turmas={turmas} justificativasFaltas={justificativasFaltas} checkinsConfirmados={checkinsConfirmados} onAdicionarMedalha={handleAdicionarMedalha} onRemoverMedalha={handleRemoverMedalha} onAjustarMedalhas={handleAjustarContadorMedalhas} initialTab="frequencia" />;
      case 'avaliacoes':
      case 'provas':
      case 'minhasProvas':
        return (
          <ProvasEAvaliacoesModule
            currentUser={usuarioLogado!}
            alunos={visibleAlunos}
            turmas={turmas}
            usuarios={usuarios}
            checkinsConfirmados={checkinsConfirmados}
            provasEnviadas={provasEnviadas}
            onSaveAvaliacaoLegacy={handleSaveAvaliacao}
            onEnviarProva={handleEnviarProva}
            onRemoverProva={handleRemoverProva}
            onLancarNotaProva={handleLancarNotaProva}
            onLiberarRefazerProva={handleLiberarRefazerProva}
            onRefreshExamOnRelease={handleRefreshExamById}
            aulasCanceladas={aulasCanceladas}
            onUpdateAulasCanceladas={handleUpdateAulasCanceladas}
            initialTab={activeAdminTab === 'minhasProvas' ? 'minhasProvas' : undefined}
          />
        );
      case 'aniversariantes':
        const spCurrentMonth = getSaoPauloDateInfo().month;
        const aniversariantesMes = visibleAlunos
          .filter((a) => {
            if (!a.dataNascimento) return false;
            const partes = a.dataNascimento.split('-');
            return parseInt(partes[1], 10) === spCurrentMonth;
          })
          .sort((a, b) => {
            const dA = parseInt(a.dataNascimento.split('-')[2]);
            const dB = parseInt(b.dataNascimento.split('-')[2]);
            return dA - dB;
          });

        return (
          <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
            <div className="flex items-center gap-2 mb-6 border-b border-neutral-900 pb-3 text-left">
              <Cake className="w-5.5 h-5.5 text-orange-500" />
              <div>
                <h3 className="text-base font-bold text-white uppercase tracking-wider">Aniversariantes do Mês</h3>
                <p className="text-xs text-neutral-400 mt-0.5">Fique de olho e parabenize seus colegas atletas</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {aniversariantesMes.length > 0 ? (
                aniversariantesMes.map((a) => {
                  const partes = a.dataNascimento.split('-');
                  const dia = partes[2];
                  const mesNome = new Date(2026, parseInt(partes[1]) - 1, 1).toLocaleString('pt-BR', { month: 'long' });

                  return (
                    <div key={a.id} className="bg-[#1a1a1a] p-4 rounded-xl border border-neutral-850 flex items-center justify-between text-left">
                      <div>
                        <strong className="text-white text-sm block">{a.nome}</strong>
                        <span className="text-xs text-neutral-400 block mt-0.5">Dia {dia} de {mesNome}</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="col-span-full text-center py-10 opacity-50 text-sm">Nenhum aniversariante registrado neste mês.</div>
              )}
            </div>
          </div>
        );
      case 'noticias':
        return (
          <NotificacoesCentralPane
            user={usuarioLogado!}
            alunos={visibleAlunos}
            usuarios={usuarios}
            turmas={turmas}
            notificacoes={notificacoes}
            noticias={noticias}
            onPublicarNoticia={handlePublicarNoticia}
            onExcluirNoticia={handleExcluirNoticia}
            onEnviarNotificacao={handleCriarNotificacao}
            onRemoverNotificacao={handleRemoverNotificacao}
            onRemoverVariasNotificacoes={handleRemoverVariasNotificacoes}
            onAtualizarNotificacao={handleAtualizarNotificacao}
            onZerarNotificacoes={handleZerarNotificacoes}
            campanhas={campanhas}
            onSaveCampanha={handleSaveCampanha}
            onExcluirCampanha={(id) => setCampanhas((prev) => prev.filter((c) => c.id !== id))}
            templates={messageTemplates}
            onSaveTemplate={handleSaveTemplate}
            onExcluirTemplate={(id) => setMessageTemplates((prev) => prev.filter((t) => t.id !== id))}
            registrosRenovacao={registrosRenovacao}
            onSaveRegistroRenovacao={handleSaveRegistroRenovacao}
            registrosRetencao={registrosRetencao}
            onSaveRegistroRetencao={handleSaveRegistroRetencao}
            contratosOficiais={contratosOficiais}
            initialTab="noticias"
          />
        );
      case 'videos':
        return (
          <VideosPane
            user={usuarioLogado!}
            videos={videos}
            onAddVideo={handleAddVideo}
            onExcluirVideo={handleExcluirVideo}
            liveStreams={liveStreams}
            onUpdateLiveStreams={handleUpdateLiveStreams}
            onExcluirLiveStream={handleExcluirLiveStream}
            alunos={alunosComCheckinsReais}
            turmas={turmas}
            confrontoCampeonatos={confrontoCampeonatos}
            onAddNotification={(texto, para) => {
              const newNotif: Notification = {
                id: `notif-${Date.now()}-${Math.random()}`,
                texto,
                data: getSaoPauloDateInfo().dateStr,
                para,
                de: usuarioLogado?.nome || 'Administrador',
              };
              setNotificacoes((prev) => [newNotif, ...prev]);
            }}
            themeKey={themeKey}
          />
        );
      case 'certificados':
        return (
          <CertificadosPane
            user={usuarioLogado!}
            alunos={visibleAlunos}
            certificados={certificados}
            onAddCertificado={handleAddCertificado}
            onRemoverCertificado={handleRemoverCertificado}
            contratosOficiais={contratosOficiais}
            aceitesContratos={contratoAceites}
            onSaveContract={handleSaveContract}
            onPublishContractVersion={handlePublishContractVersion}
          />
        );
      case 'turmas':
        return (
          <TurmasPane
            user={usuarioLogado!}
            turmas={turmas}
            alunos={visibleAlunos}
            onAddTurma={handleAddTurma}
            onRemoveTurma={handleRemoveTurma}
            onToggleLockTurma={handleToggleLockTurma}
            onAprovarTurma={handleAprovarTurma}
            onAddAluno={handleAddAluno}
            onToggleStatus={handleToggleStatus}
            onDeletarAluno={handleDeletarAluno}
            onChangePassword={handleChangeStudentPassword}
            usuarios={usuarios}
            themeKey={themeKey}
            onUpdateTurma={handleUpdateTurma}
          />
        );
      case 'chat':
      case 'notificacoes':
      case 'comunicacaoRetencao':
      case 'retencaoRenovacao':
        return (
          <NotificacoesCentralPane
            user={usuarioLogado!}
            alunos={visibleAlunos}
            usuarios={usuarios}
            turmas={turmas}
            notificacoes={notificacoes}
            noticias={noticias}
            onPublicarNoticia={handlePublicarNoticia}
            onExcluirNoticia={handleExcluirNoticia}
            onEnviarNotificacao={handleCriarNotificacao}
            onRemoverNotificacao={handleRemoverNotificacao}
            onRemoverVariasNotificacoes={handleRemoverVariasNotificacoes}
            onAtualizarNotificacao={handleAtualizarNotificacao}
            onZerarNotificacoes={handleZerarNotificacoes}
            campanhas={campanhas}
            onSaveCampanha={handleSaveCampanha}
            onExcluirCampanha={(id) => setCampanhas((prev) => prev.filter((c) => c.id !== id))}
            templates={messageTemplates}
            onSaveTemplate={handleSaveTemplate}
            onExcluirTemplate={(id) => setMessageTemplates((prev) => prev.filter((t) => t.id !== id))}
            registrosRenovacao={registrosRenovacao}
            onSaveRegistroRenovacao={handleSaveRegistroRenovacao}
            registrosRetencao={registrosRetencao}
            onSaveRegistroRetencao={handleSaveRegistroRetencao}
            contratosOficiais={contratosOficiais}
          />
        );
      case 'agenda':
        if (usuarioLogado?.tipo !== 'admin' && usuarioLogado?.tipo !== 'professor' && usuarioLogado?.tipo !== 'instrutor') {
          return (
            <div className="bg-[#141414] border border-red-500/30 p-8 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8 shadow-2xl animate-scale-in">
              <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">Acesso Negado</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                O módulo <strong className="text-white">AGENDA / AULAS EXPERIMENTAIS</strong> é de uso restrito a Administradores e Professores/Instrutores.
              </p>
              <button
                onClick={() => setActiveAdminTab('dashboard')}
                className="bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white font-bold py-2.5 px-6 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Voltar ao Dashboard
              </button>
            </div>
          );
        }
        return (
          <AgendaAulasExperimentaisPane
            currentUser={usuarioLogado!}
            turmas={turmas}
            trainingSchedules={trainingSchedules}
            professores={professores}
            aulasExperimentais={aulasExperimentais}
            onUpdateAulasExperimentais={handleUpdateAulasExperimentais}
            onExcluirAulaExperimental={handleExcluirAulaExperimental}
            onUpdateSchedules={setTrainingSchedules}
          />
        );

      case 'professores': {
        const isGlobalAdmin = isStrictAdmin(usuarioLogado);
        const pendingUsersCount = usuarios.filter((u) => {
          if (u.aprovado) return false;
          if (!isGlobalAdmin) {
            return isPendingRequestAssignedToProfessor(u, usuarioLogado);
          }
          return true;
        }).length;

        return (
          <div className="space-y-6">
            {/* Sub-tab Switcher for Mestres & Turmas */}
            <div className="flex flex-wrap gap-2 bg-[#141414] p-1.5 rounded-xl border border-neutral-800 max-w-5xl text-left">
              <button
                type="button"
                onClick={() => setProfessoresSubTab('solicitacoes')}
                className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer relative ${
                  professoresSubTab === 'solicitacoes'
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>Solicitações Pendentes</span>
                {pendingUsersCount > 0 && (
                  <span className="bg-amber-500 text-black text-[9px] font-black h-4 px-1.5 rounded-full flex items-center justify-center animate-pulse">
                    {pendingUsersCount}
                  </span>
                )}
              </button>
              {isGlobalAdmin && (
                <button
                  type="button"
                  onClick={() => setProfessoresSubTab('professores')}
                  className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    professoresSubTab === 'professores'
                      ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Mestres & Instrutores</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setProfessoresSubTab('turmas')}
                className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                  professoresSubTab === 'turmas'
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Calendar className="w-4 h-4" />
                <span>Turmas Cadastradas</span>
              </button>
              <button
                type="button"
                onClick={() => setProfessoresSubTab('cadastrados')}
                className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                  professoresSubTab === 'cadastrados'
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{isGlobalAdmin ? 'Gestão de Cadastrados' : 'Gestão de Seus Alunos'}</span>
              </button>
              {isGlobalAdmin && (
                <button
                  type="button"
                  onClick={() => setProfessoresSubTab('reset-requests')}
                  className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer relative ${
                    professoresSubTab === 'reset-requests'
                      ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Solicitação de Reset</span>
                  {recuperacoesSenha.filter(r => r.status === 'pendente').length > 0 && (
                    <span className="bg-red-600 text-white text-[9px] font-black h-4 w-4 rounded-full flex items-center justify-center animate-bounce shadow-md">
                      {recuperacoesSenha.filter(r => r.status === 'pendente').length}
                    </span>
                  )}
                </button>
              )}
            </div>

            {professoresSubTab === 'solicitacoes' && (
              <SolicitacoesPendentesPane
                currentUser={usuarioLogado!}
                usuarios={usuarios}
                alunos={alunosComCheckinsReais}
                onAprovarUsuario={handleAprovarUsuario}
                onDeletarUsuario={handleDeletarUsuario}
              />
            )}
            {professoresSubTab === 'professores' && (
              <ProfessoresPane
                currentUser={usuarioLogado!}
                usuarios={usuarios}
                alunos={adminManageableAlunos}
                turmas={turmas}
                onAprovarUsuario={handleAprovarUsuario}
                onDeletarUsuario={handleDeletarUsuario}
                onChangeUserPassword={handleChangeUserPassword}
                onUpdateUsuario={handleUpdateUsuario}
              />
            )}
            {professoresSubTab === 'turmas' && (
              <TurmasPane
                user={usuarioLogado!}
                turmas={turmas}
                alunos={visibleAlunos}
                onAddTurma={handleAddTurma}
                onRemoveTurma={handleRemoveTurma}
                onToggleLockTurma={handleToggleLockTurma}
                onAprovarTurma={handleAprovarTurma}
                onAddAluno={handleAddAluno}
                onToggleStatus={handleToggleStatus}
                onDeletarAluno={handleDeletarAluno}
                onChangePassword={handleChangeStudentPassword}
                usuarios={usuarios}
                themeKey={themeKey}
                onAprovarUsuario={handleAprovarUsuario}
                onUpdateAluno={handleUpdateAluno}
                onUpdateUsuario={handleUpdateUsuario}
                onUpdateTurma={handleUpdateTurma}
              />
            )}
            {professoresSubTab === 'cadastrados' && (
              <AlunosPane
                currentUser={usuarioLogado!}
                alunos={adminManageableAlunos}
                onAddAluno={handleAddAluno}
                onToggleStatus={handleToggleStatus}
                onDeletarAluno={handleDeletarAluno}
                onChangePassword={handleChangeStudentPassword}
                onDeletarUsuario={handleDeletarUsuario}
                onChangeUserPassword={handleChangeUserPassword}
                onAprovarUsuario={handleAprovarUsuario}
                isAdmin={usuarioLogado?.tipo === 'admin'}
                onUpdateAluno={handleUpdateAluno}
                onUpdateUsuario={handleUpdateUsuario}
                usuarios={usuarios}
                turmas={turmas}
              />
            )}
            {professoresSubTab === 'reset-requests' && (
              <ResetRequestsPane
                recuperacoesSenha={recuperacoesSenha}
                usuarios={usuarios}
                onResetarSenha={handleResetarSenhaRecuperacao}
                onRemoverRequest={handleRemoverSolicitacaoRecuperacao}
              />
            )}
          </div>
        );
      }
      case 'confrontoAdmin':
        return (
          <div className="bg-[#141414] border border-neutral-850 p-6 rounded-3xl space-y-6 animate-fade-in text-left">
            <div className="border-b border-neutral-900 pb-4">
              <h3 className="text-lg font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
                <Trophy className="w-5 h-5 text-orange-500" />
                Administração do CAMPEONATOS / INSCRIÇÕES
              </h3>
              <p className="text-xs text-neutral-400 mt-1">
                Painel de Controle e Gestão dos campeonatos, chaves, inscrições e logs do módulo CAMPEONATOS / INSCRIÇÕES.
              </p>
            </div>
            <div className="bg-[#0c0c0c] border border-neutral-850 rounded-2xl p-1 md:p-4">
              <OConfrontoModule
                onBack={() => setActiveAdminTab('dashboard')}
                isAdmin={true}
                confrontoInscricoes={confrontoInscricoes}
                onUpdateInscricoes={setConfrontoInscricoes}
                confrontoManutencao={confrontoManutencao}
                onUpdateManutencao={setConfrontoManutencao}
                confrontoCampeonatos={confrontoCampeonatos}
                onUpdateCampeonatos={setConfrontoCampeonatos}
                logoApp={logoApp}
                themeKey={themeKey}
                onRegisterAcceptance={handleRegisterContractAcceptance}
                contratosOficiais={contratosOficiais}
                aceitesContratos={contratoAceites}
                currentUser={usuarioLogado}
                liveStreams={liveStreams}
                initialCampeonatoId={sharedCampeonatoId}
                onClearSharedCampeonatoId={() => setSharedCampeonatoId(null)}
              />
            </div>
          </div>
        );
      case 'centralAtendimento':
        if (usuarioLogado?.tipo !== 'admin') {
          return (
            <div className="bg-[#141414] border border-red-500/30 p-8 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8 shadow-2xl animate-scale-in">
              <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">Acesso Negado</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                A Central de Inteligência e Gestão de Atendimento (Suporte IA & Protocolos) é de acesso exclusivo do perfil Administrador.
              </p>
              <button
                onClick={() => setActiveAdminTab('dashboard')}
                className="bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white font-bold py-2.5 px-6 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Voltar ao Dashboard
              </button>
            </div>
          );
        }
        return (
          <AdminSupportPane
            notificacoes={notificacoes}
            onUpdateNotificacoes={setNotificacoes}
            onClose={() => setActiveAdminTab('dashboard')}
          />
        );
      case 'centralPublicidade':
        if (usuarioLogado?.tipo !== 'admin') {
          return (
            <div className="bg-[#141414] border border-red-500/30 p-8 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8 shadow-2xl animate-scale-in">
              <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">Acesso Negado</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                A Central de Publicidade Patrocinada é de acesso exclusivo do perfil Administrador.
              </p>
              <button
                onClick={() => setActiveAdminTab('dashboard')}
                className="bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white font-bold py-2.5 px-6 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Voltar ao Dashboard
              </button>
            </div>
          );
        }
        return (
          <CentralPublicidadePane
            publicidades={publicidades}
            exibirPublicidadeAdmin={exibirPublicidadeAdmin}
            onToggleExibirPublicidadeAdmin={handleToggleExibirPublicidadeAdmin}
            onAddPublicidade={(novaCampanha) => {
              setPublicidades((prev) => [...prev.filter((p) => p.id !== novaCampanha.id), novaCampanha]);
            }}
            onUpdatePublicidade={(campanhaAtualizada) => {
              setPublicidades((prev) =>
                prev.map((p) => (p.id === campanhaAtualizada.id ? campanhaAtualizada : p))
              );
            }}
            onRemovePublicidade={(id) => {
              setPublicidades((prev) => prev.filter((p) => p.id !== id));
            }}
            onArchivePublicidade={(id) => {
              setPublicidades((prev) =>
                prev.map((p) => (p.id === id ? { ...p, status: 'arquivada' } : p))
              );
            }}
            onRestorePublicidade={(id) => {
              setPublicidades((prev) =>
                prev.map((p) => (p.id === id ? { ...p, status: 'ativa' } : p))
              );
            }}
            onResetAllMetrics={() => {
              setPublicidades((prev) =>
                prev.map((p) => ({
                  ...p,
                  visualizacoes: 0,
                  cliques: 0,
                  historicoCliques: [],
                }))
              );
            }}
          />
        );
      case 'carteirinhaAdmin':
        if (usuarioLogado?.tipo !== 'admin') {
          return (
            <div className="bg-[#141414] border border-red-500/30 p-8 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8 shadow-2xl animate-scale-in">
              <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">Acesso Negado</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                O Módulo de Gestão das Carteiras Virtuais é de uso exclusivo do perfil Administrador.
              </p>
              <button
                onClick={() => setActiveAdminTab('dashboard')}
                className="bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white font-bold py-2.5 px-6 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Voltar ao Dashboard
              </button>
            </div>
          );
        }
        return (
          <CarteirinhaAdminPane
            usuarios={usuarios}
            alunos={alunosComCheckinsReais}
            turmas={turmas}
            currentUser={usuarioLogado}
            onDeletarUsuario={handleDeletarUsuario}
            onUpdateAluno={(updated: Student) => {
              setAlunos((prev) => prev.map((a) => (String(a.id) === String(updated.id) ? updated : a)));
            }}
            onUpdateUsuario={(updated: User) => {
              setUsuarios((prev) => prev.map((u) => (String(u.id) === String(updated.id) ? updated : u)));
            }}
          />
        );
      case 'registroPresenca':
        return (
          <RegistroPresencaPane
            usuarioLogado={usuarioLogado!}
            usuarios={usuarios}
            alunos={visibleAlunos}
            onClose={() => setActiveAdminTab('dashboard')}
          />
        );

      case 'placar':
        if (usuarioLogado?.tipo !== 'admin') {
          return (
            <div className="bg-[#141414] border border-red-500/30 p-8 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8 shadow-2xl animate-scale-in">
              <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">Acesso Negado</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                O Módulo de Placar e Cronômetro (CBJJ) é de uso exclusivo do perfil Administrador.
              </p>
              <button
                onClick={() => setActiveAdminTab('dashboard')}
                className="bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white font-bold py-2.5 px-6 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Voltar ao Dashboard
              </button>
            </div>
          );
        }
        return <PlacarModuleGuard onBack={() => setActiveAdminTab('dashboard')} />;
      case 'minhaCarteirinha':
        return (
          <div className="space-y-6 animate-fade-in text-left max-w-xl mx-auto">
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md">
              <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900">
                <Wallet className="w-5.5 h-5.5 text-orange-500" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider">💳 Carteira Digital ACBJJ</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Sua identificação oficial de {
                      usuarioLogado?.tipo === 'professor' ? 'Mestre / Professor' :
                      usuarioLogado?.tipo === 'instrutor' ? 'Instrutor' :
                      usuarioLogado?.tipo === 'arbitro' ? 'Árbitro' :
                      usuarioLogado?.tipo === 'admin' ? 'Administrador' :
                      'Atleta / Membro'
                    } da Arena do Competidor
                  </p>
                </div>
              </div>

              <CarteirinhaCard
                user={usuarioLogado!}
                student={alunos.find((a) => Number(a.usuarioId) === Number(usuarioLogado?.id)) || null}
                config={getCarteirinhaConfig()}
                userCardData={getUserCarteirinhaData(usuarioLogado!.id)}
                showPrintButton={true}
                turmas={turmas}
              />

              <div className="mt-4 text-center">
                <p className="text-[10px] text-neutral-500">
                  Apresente esta carteira digital na entrada da academia ou durante eventos oficiais ACBJJ.
                </p>
              </div>
            </div>
          </div>
        );
      case 'evolucaoEmpresarial':
        return (
          <EvolucaoEmpresarialPane
            user={usuarioLogado!}
            alunos={alunosComCheckinsReais}
            usuarios={usuarios}
            turmas={turmas}
            confrontoCampeonatos={confrontoCampeonatos}
            confrontoInscricoes={confrontoInscricoes}
            onUpdateInscricoes={setConfrontoInscricoes}
            onUpdateCampeonatos={setConfrontoCampeonatos}
            auditLogs={auditLogs}
            mensalidades={mensalidades}
            onSaveMensalidade={handleSaveMensalidade}
            onExcluirMensalidade={handleExcluirMensalidade}
            onPagarMensalidade={handlePagarMensalidade}
            onCancelarMensalidade={handleCancelarMensalidade}
            onEstornarMensalidade={handleEstornarMensalidade}
            onAddAuditLog={(acao, entidade, detalhes, dadosAnt, dadosNovos) => {
              const newLog: AuditLog = {
                id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                timestamp: new Date().toLocaleString('pt-BR'),
                userId: usuarioLogado?.id || 1,
                userNome: usuarioLogado?.nome || 'Admin',
                userTipo: usuarioLogado?.tipo || 'admin',
                acao,
                entidade,
                detalhes,
                dadosAnt,
                dadosNovos,
                ipAddress: 'Client (Web)',
              };
              setAuditLogs((prev) => [newLog, ...prev]);
            }}
            healthRecords={healthRecords}
            onUpdateHealthRecord={(record) => {
              setHealthRecords((prev) => {
                const idx = prev.findIndex((h) => h.alunoId === record.alunoId);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = record;
                  return copy;
                }
                return [...prev, record];
              });
            }}
            antiEvasionAlerts={antiEvasionAlerts}
            onUpdateAntiEvasionAlert={(alertId, status, acaoObs) => {
              setAntiEvasionAlerts((prev) =>
                prev.map((a) => (a.id === alertId ? { ...a, status, observacaoAcao: acaoObs || a.observacaoAcao } : a))
              );
            }}
            timelineEvents={timelineEvents}
            onAddTimelineEvent={(event) => {
              const newEv: TimelineEvent = {
                ...event,
                id: `ev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              };
              setTimelineEvents((prev) => [newEv, ...prev]);
            }}
            teacherAiAnalyses={teacherAiAnalyses}
            onAddTeacherAiAnalysis={(analysis) => {
              const newAi: TeacherAiAnalysis = {
                ...analysis,
                id: `ai_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              };
              setTeacherAiAnalyses((prev) => [newAi, ...prev]);
            }}
            studentGoals={studentGoals}
            onAddStudentGoal={(goal) => {
              const newGoal: StudentGoal = {
                ...goal,
                id: `goal_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              };
              setStudentGoals((prev) => [...prev, newGoal]);
            }}
            onToggleGoalConcluido={(goalId) => {
              setStudentGoals((prev) =>
                prev.map((g) => (g.id === goalId ? { ...g, concluido: !g.concluido, progressoPercent: !g.concluido ? 100 : 0 } : g))
              );
            }}
            studentAchievements={studentAchievements}
            onAddAchievement={(ach) => {
              const newAch: StudentAchievement = {
                ...ach,
                id: `ach_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              };
              setStudentAchievements((prev) => [...prev, newAch]);
            }}
            crmInteractions={crmInteractions}
            onAddCrmInteraction={(crm) => {
              const newCrm: CrmInteraction = {
                ...crm,
                id: `crm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              };
              setCrmInteractions((prev) => [newCrm, ...prev]);
            }}
            digitalContracts={digitalContracts}
            onSignContract={(contractId) => {
              setDigitalContracts((prev) =>
                prev.map((c) =>
                  c.id === contractId
                    ? {
                        ...c,
                        assinado: true,
                        dataAssinatura: new Date().toLocaleString('pt-BR'),
                        ipAssinatura: 'Autenticado via Web',
                      }
                    : c
                )
              );
            }}
            userDigitalDocuments={userDigitalDocuments}
            onAddDigitalDocument={(doc) => {
              const newDoc: UserDigitalDocument = {
                ...doc,
                id: `doc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              };
              setUserDigitalDocuments((prev) => [newDoc, ...prev]);
            }}
            backupRecords={backupRecords}
            onCreateBackup={(tipo) => {
              const snapshotData = {
                usuarios,
                alunos,
                professores,
                turmas,
                checkinsConfirmados,
                notificacoes,
                provasEnviadas,
                liveStreams,
                auditLogs,
                healthRecords,
                timelineEvents,
                crmInteractions,
              };
              const jsonStr = JSON.stringify(snapshotData);
              const sizeKb = Math.round(jsonStr.length / 1024);
              const totalEnt =
                usuarios.length +
                alunos.length +
                professores.length +
                turmas.length +
                checkinsConfirmados.length +
                notificacoes.length;

              const newBackup: BackupRecord = {
                id: `bck_${Date.now()}`,
                dataCriacao: new Date().toLocaleString('pt-BR'),
                tipo,
                tamanhoKb: sizeKb,
                totalEntidades: totalEnt,
                jsonSnapshot: jsonStr,
                hashIntegridade: `sha256_${Date.now()}`,
              };
              setBackupRecords((prev) => [newBackup, ...prev]);
            }}
            onRestoreBackup={(backupId) => {
              const target = backupRecords.find((b) => b.id === backupId);
              if (!target) return;
              try {
                const parsed = JSON.parse(target.jsonSnapshot);
                if (parsed.usuarios) setUsuarios(parsed.usuarios);
                if (parsed.alunos) setAlunos(parsed.alunos);
                if (parsed.professores) setProfessores(parsed.professores);
                if (parsed.turmas) setTurmas(parsed.turmas);
                if (parsed.checkinsConfirmados) setCheckinsConfirmados(parsed.checkinsConfirmados);
                if (parsed.notificacoes) setNotificacoes(parsed.notificacoes);
              } catch (e) {
                console.warn(e);
              }
            }}
          />
        );
      case 'centralDocumentos':
      case 'documentos':
        return (
          <CentralDocumentosPane
            currentUser={usuarioLogado!}
            alunos={visibleAlunos}
            documents={studentDocuments}
            contratosOficiais={contratosOficiais}
            aceitesContratos={contratoAceites}
            certificados={certificados}
            onSaveDocument={handleSaveDocument}
            onDeleteDocument={handleDeleteDocument}
            onApproveDocument={handleApproveDocument}
            onRejectDocument={handleRejectDocument}
            onRequestDocument={handleRequestDocument}
            onRegisterAcceptance={handleRegisterContractAcceptance}
            themeKey={themeKey}
          />
        );
      case 'filaTarefas':
      case 'tarefas':
        return (
          <FilaTarefasPane
            currentUser={usuarioLogado!}
            tasks={operationalTasks}
            alunos={visibleAlunos}
            professores={professores}
            turmas={turmas}
            studentDocuments={studentDocuments}
            registrosRenovacao={registrosRenovacao}
            aulasExperimentais={aulasExperimentais}
            onSaveTask={handleSaveTask}
            onDeleteTask={handleDeleteTask}
            onToggleTaskStatus={handleToggleTaskStatus}
            themeKey={themeKey}
          />
        );
      case 'calendarioCompleto':
      case 'calendario':
        return (
          <CalendarioCompletoPane
            currentUser={usuarioLogado!}
            turmas={turmas}
            trainingSchedules={trainingSchedules}
            professores={professores}
            alunos={visibleAlunos}
            provasEnviadas={provasEnviadas}
            usuarios={usuarios}
            aulasExperimentais={aulasExperimentais}
            tasks={operationalTasks}
            campeonatos={confrontoCampeonatos}
            customEvents={customCalendarEvents}
            aulasCanceladas={aulasCanceladas}
            onSaveCustomEvent={handleSaveCustomCalendarEvent}
            onDeleteCustomEvent={handleDeleteCustomCalendarEvent}
            onCancelClass={handleSaveAulaCancelada}
            onRevertCancelClass={handleRevertAulaCancelada}
            onNavigateToTab={(tabKey, subTabKey) => {
              setActiveAdminTab(tabKey);
              if (subTabKey && tabKey === 'professores') {
                setProfessoresSubTab(subTabKey as any);
              }
            }}
            themeKey={themeKey}
          />
        );
      case 'checkinLocations':
      case 'locaisCheckin':
      case 'geolocalizacao':
        return (
          <CheckinLocationsPane
            currentUser={usuarioLogado!}
            themeKey={themeKey}
          />
        );
      default:
        return null;
    }
  };

  const getThemeColors = () => {
    return resolveThemeColors(themeKey || 'emerald');
  };

  const themeColors = getThemeColors();

  const getThemeStyleTag = () => {
    const p = themeColors.primary;
    const pHov = themeColors.primaryHover;
    const s = themeColors.secondary;
    const sHov = themeColors.secondaryHover;
    const cText = themeColors.contrastText;

    return `
      :root {
        --color-orange-500: ${p} !important;
        --color-orange-600: ${pHov} !important;
        --color-orange-400: ${p} !important;
        --color-orange-300: ${p}dd !important;
        --color-amber-500: ${p} !important;
        --color-amber-600: ${pHov} !important;
        --color-amber-400: ${p} !important;
        --color-red-600: ${s} !important;
        --color-red-700: ${sHov} !important;
      }

      .text-orange-300 { color: ${p}dd !important; }
      .text-orange-400 { color: ${p} !important; }
      .text-orange-500 { color: ${p} !important; }
      .text-orange-500\\/80 { color: ${p}cc !important; }
      .text-orange-500\\/30 { color: ${p}4d !important; }
      .text-orange-600 { color: ${pHov} !important; }
      .hover\\:text-orange-400:hover { color: ${p} !important; }
      .hover\\:text-orange-500:hover { color: ${p} !important; }
      .hover\\:text-orange-600:hover { color: ${pHov} !important; }
      .group-hover\\:text-orange-400 { color: ${p} !important; }
      .group-hover\\:text-orange-500 { color: ${p} !important; }

      .text-amber-400 { color: ${p} !important; }
      .text-amber-500 { color: ${p} !important; }
      .text-amber-500\\/80 { color: ${p}cc !important; }
      .text-amber-500\\/30 { color: ${p}4d !important; }
      .text-amber-600 { color: ${pHov} !important; }

      .bg-orange-400 { background-color: ${p} !important; }
      .bg-orange-500 { background-color: ${p} !important; color: ${cText} !important; }
      .bg-orange-500\\/5 { background-color: ${p}0d !important; }
      .bg-orange-500\\/10 { background-color: ${p}1a !important; }
      .bg-orange-500\\/15 { background-color: ${p}26 !important; }
      .bg-orange-500\\/20 { background-color: ${p}33 !important; }
      .bg-orange-600 { background-color: ${pHov} !important; color: ${cText} !important; }
      .hover\\:bg-orange-500:hover { background-color: ${p} !important; color: ${cText} !important; }
      .hover\\:bg-orange-600:hover { background-color: ${pHov} !important; color: ${cText} !important; }

      .bg-amber-500 { background-color: ${p} !important; }
      .bg-amber-500\\/10 { background-color: ${p}1a !important; }
      .bg-amber-500\\/20 { background-color: ${p}33 !important; }
      .bg-amber-600 { background-color: ${pHov} !important; }

      .border-orange-400\\/20 { border-color: ${p}33 !important; }
      .border-orange-500 { border-color: ${p} !important; }
      .border-orange-500\\/10 { border-color: ${p}1a !important; }
      .border-orange-500\\/20 { border-color: ${p}33 !important; }
      .border-orange-500\\/30 { border-color: ${p}4d !important; }
      .border-orange-500\\/40 { border-color: ${p}66 !important; }
      .border-orange-500\\/50 { border-color: ${p}80 !important; }
      .focus\\:border-orange-500:focus { border-color: ${p} !important; }
      .hover\\:border-orange-500:hover { border-color: ${p} !important; }
      .hover\\:border-orange-500\\/30:hover { border-color: ${p}4d !important; }

      .border-amber-500 { border-color: ${p} !important; }
      .border-amber-500\\/20 { border-color: ${p}33 !important; }
      .border-amber-500\\/40 { border-color: ${p}66 !important; }
      .border-amber-500\\/50 { border-color: ${p}80 !important; }

      .from-orange-500 {
        --tw-gradient-from: ${p} !important;
        --tw-gradient-to: ${p}00 !important;
        --tw-gradient-stops: var(--tw-gradient-via-stops, var(--tw-gradient-position, to right), var(--tw-gradient-from) var(--tw-gradient-from-position, 0%), var(--tw-gradient-to) var(--tw-gradient-to-position, 100%)) !important;
      }
      .from-orange-500\\/5 {
        --tw-gradient-from: ${p}0d !important;
        --tw-gradient-to: ${p}00 !important;
        --tw-gradient-stops: var(--tw-gradient-via-stops, var(--tw-gradient-position, to right), var(--tw-gradient-from) var(--tw-gradient-from-position, 0%), var(--tw-gradient-to) var(--tw-gradient-to-position, 100%)) !important;
      }
      .from-orange-500\\/10 {
        --tw-gradient-from: ${p}1a !important;
        --tw-gradient-to: ${p}00 !important;
        --tw-gradient-stops: var(--tw-gradient-via-stops, var(--tw-gradient-position, to right), var(--tw-gradient-from) var(--tw-gradient-from-position, 0%), var(--tw-gradient-to) var(--tw-gradient-to-position, 100%)) !important;
      }
      .from-orange-600 {
        --tw-gradient-from: ${pHov} !important;
        --tw-gradient-to: ${pHov}00 !important;
        --tw-gradient-stops: var(--tw-gradient-via-stops, var(--tw-gradient-position, to right), var(--tw-gradient-from) var(--tw-gradient-from-position, 0%), var(--tw-gradient-to) var(--tw-gradient-to-position, 100%)) !important;
      }
      .from-amber-500 {
        --tw-gradient-from: ${p} !important;
        --tw-gradient-to: ${p}00 !important;
        --tw-gradient-stops: var(--tw-gradient-via-stops, var(--tw-gradient-position, to right), var(--tw-gradient-from) var(--tw-gradient-from-position, 0%), var(--tw-gradient-to) var(--tw-gradient-to-position, 100%)) !important;
      }
      .from-amber-500\\/10 {
        --tw-gradient-from: ${p}1a !important;
        --tw-gradient-to: ${p}00 !important;
        --tw-gradient-stops: var(--tw-gradient-via-stops, var(--tw-gradient-position, to right), var(--tw-gradient-from) var(--tw-gradient-from-position, 0%), var(--tw-gradient-to) var(--tw-gradient-to-position, 100%)) !important;
      }

      .to-orange-500 { --tw-gradient-to: ${p} !important; }
      .to-orange-500\\/10 { --tw-gradient-to: ${p}1a !important; }
      .to-orange-600 { --tw-gradient-to: ${pHov} !important; }
      .to-amber-600 { --tw-gradient-to: ${s} !important; }
      .to-red-600 { --tw-gradient-to: ${s} !important; }
      .to-red-700 { --tw-gradient-to: ${sHov} !important; }

      .hover\\:from-orange-600:hover { --tw-gradient-from: ${pHov} !important; }
      .hover\\:to-red-700:hover { --tw-gradient-to: ${sHov} !important; }

      .shadow-orange-500 { box-shadow: 0 10px 15px -3px ${p}40 !important; }
      .shadow-orange-500\\/10 { --tw-shadow-color: ${p}1a !important; box-shadow: 0 10px 15px -3px ${p}1a !important; }
      .shadow-orange-500\\/15 { --tw-shadow-color: ${p}26 !important; box-shadow: 0 10px 15px -3px ${p}26 !important; }
      .shadow-orange-500\\/20 { --tw-shadow-color: ${p}33 !important; box-shadow: 0 10px 15px -3px ${p}33 !important; }
      .shadow-orange-500\\/25 { --tw-shadow-color: ${p}40 !important; box-shadow: 0 10px 15px -3px ${p}40 !important; }
      .shadow-red-600\\/15 { --tw-shadow-color: ${s}26 !important; box-shadow: 0 10px 15px -3px ${s}26 !important; }
      .shadow-red-600\\/20 { --tw-shadow-color: ${s}33 !important; box-shadow: 0 10px 15px -3px ${s}33 !important; }

      .selection\\:bg-orange-500::selection { background-color: ${p} !important; }
      .custom-scrollbar::-webkit-scrollbar-thumb { background: ${p} !important; }
      .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: ${pHov} !important; }

      .login-bg-glow {
        background-image: radial-gradient(circle at top, ${p}33 0%, transparent 70%) !important;
      }
    `;
  };

  const renderAdminTodayTrainingStatus = () => {
    const spInfo = getSaoPauloDateInfo();
    const globalRecess = getGlobalAcademyRecessForDate(spInfo.dateStr, aulasCanceladas);

    if (globalRecess) {
      const startDate = String(globalRecess.data || spInfo.dateStr).slice(0, 10);
      const endDate = String(globalRecess.dataFim || globalRecess.data || spInfo.dateStr).slice(0, 10);
      const formatRecessDate = (value: string) =>
        new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR');

      return (
        <div className="bg-red-500/10 border border-red-500/30 p-3.5 rounded-xl space-y-1.5 text-left">
          <div className="flex items-center gap-2.5 text-xs font-bold text-red-400">
            <CalendarDays className="w-4 h-4 text-red-400 shrink-0" />
            <span>Período de recesso da academia</span>
          </div>
          <div className="pl-6 space-y-1 text-[11px] text-neutral-300">
            <div className="font-bold text-red-300">
              {formatRecessDate(startDate)} até {formatRecessDate(endDate)}
            </div>
            <div>
              Durante esse período, as atividades de treino e os registros de presença/check-in ficam suspensos.
            </div>
          </div>
        </div>
      );
    }

    const currentDayOfWeek = spInfo.dayOfWeek;
    const classesToday = (trainingSchedules || []).filter(
      (s) => s && isDayMatching(s.diaSemana, currentDayOfWeek)
    );

    if (classesToday.length === 0) {
      return (
        <div className="bg-neutral-900/60 border border-neutral-850 p-3.5 rounded-xl flex items-center gap-2.5 text-left">
          <XCircle className="w-4 h-4 text-neutral-500 shrink-0" />
          <span className="text-xs text-neutral-400 font-semibold">Hoje não há turmas ou treinos programados.</span>
        </div>
      );
    }

    const classifiedClasses = classesToday.map((c) => {
      const turmaId = (c as any).turmaId || c.id;
      const turmaNome = c.nomeTurma || (c as any).nome || (c as any).disciplina;
      const linkedTurma = turmas?.find(
        (t) =>
          String(t?.id).trim().toLowerCase() === String(turmaId).trim().toLowerCase() ||
          (t?.nome && turmaNome && t.nome.trim().toLowerCase() === String(turmaNome).trim().toLowerCase())
      );

      // Regra permanente 8 & 2: O responsável operacional vem da turma canônica e cruza com a tabela de usuários
      const opResp = getTurmaOperationalResponsible(linkedTurma || c, usuarios);
      let docenteDisplay = '';
      if (opResp?.label) {
        docenteDisplay = opResp.cargo === 'instrutor' ? `Instrutor(a): ${opResp.nome}` : `Docente Responsável: ${opResp.nome}`;
      }

      // Checa cancelamento pontual para a data de hoje ou cancelamento fixo da turma
      const isPermanentlyCancelled = c.status === 'cancelado' || linkedTurma?.status === 'cancelado';
      const cancelRecord =
        (turmaId ? isAulaCancelada(turmaId, spInfo.dateStr, c.horario, aulasCanceladas) : null) ||
        (linkedTurma?.id && linkedTurma.id !== turmaId ? isAulaCancelada(linkedTurma.id, spInfo.dateStr, c.horario, aulasCanceladas) : null) ||
        (turmaNome ? isAulaCancelada(turmaNome, spInfo.dateStr, c.horario, aulasCanceladas) : null) ||
        (linkedTurma?.nome && linkedTurma.nome !== turmaNome ? isAulaCancelada(linkedTurma.nome, spInfo.dateStr, c.horario, aulasCanceladas) : null);

      const isCancelledToday = isPermanentlyCancelled || !!cancelRecord;
      const motivo = cancelRecord?.motivo || (isPermanentlyCancelled ? 'Cancelamento fixo da turma' : '');

      const displayTurmaNome = linkedTurma?.nome || c.nomeTurma || (c as any).disciplina || 'Turma Arena';
      const rawHorario = (c.horario || linkedTurma?.horario || (c as any).horarioInicio || '').trim();
      const horarioParts = rawHorario.includes('-') ? rawHorario.split('-') : null;
      const displayHorario = horarioParts ? `${horarioParts[0].trim()} às ${horarioParts[1].trim()}` : rawHorario;

      return {
        c,
        turmaNome: displayTurmaNome,
        horario: displayHorario,
        docenteDisplay,
        isCancelledToday,
        motivo,
      };
    });

    const classesConfirmadas = classifiedClasses.filter((item) => !item.isCancelledToday);
    const classesCanceladas = classifiedClasses.filter((item) => item.isCancelledToday);

    return (
      <div className="space-y-2.5">
        {/* Caixa de Aulas Confirmadas Hoje */}
        {classesConfirmadas.length > 0 && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 p-3.5 rounded-xl space-y-1.5 text-left">
            <div className="flex items-center gap-2.5 text-xs font-bold text-emerald-400">
              <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Hoje é dia de treino! Aulas confirmadas no cronograma:</span>
            </div>
            <div className="pl-6 space-y-0.5 text-[11px] text-neutral-400">
              {classesConfirmadas.map((item, idx) => (
                <div key={idx}>
                  • <strong className="text-neutral-200">{item.turmaNome}</strong> ({item.horario}){item.docenteDisplay ? ` - ${item.docenteDisplay}` : ''}
                </div>
              ))}
            </div>
          </div>
        )}
        {/* Caixa de Aulas Canceladas Hoje */}
        {classesCanceladas.length > 0 && (
          <div className="bg-red-500/10 border border-red-500/30 p-3.5 rounded-xl space-y-1.5 text-left">
            <div className="flex items-center gap-2.5 text-xs font-bold text-red-400">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>Aulas canceladas hoje:</span>
            </div>
            <div className="pl-6 space-y-0.5 text-[11px] text-neutral-300">
              {classesCanceladas.map((item, idx) => (
                <div key={idx}>
                  • <strong className="text-neutral-200">{item.turmaNome}</strong> ({item.horario}){item.docenteDisplay ? ` - ${item.docenteDisplay}` : ''}
                  {item.motivo ? <span className="text-red-300/90 font-medium"> — Motivo: {item.motivo}</span> : ''}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderAdminProfileWelcomeBlock = () => {
    const unreadCount = unreadAdminNotifCount;
    return (
      <div className="bg-gradient-to-b from-[#1c1c1c] to-[#121212] border border-neutral-800 rounded-3xl p-5 md:p-6 shadow-2xl relative overflow-hidden flex flex-col md:flex-row gap-5 justify-between items-start md:items-stretch text-left">
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Left Section: Profile Info and Today's Training Status */}
        <div className="flex-1 space-y-4 w-full text-left">
          {/* Profile Header Row with Bell Icon */}
          <div className="flex items-center justify-between border-b border-neutral-900 pb-3">
            <div className="flex items-center gap-3.5">
              {/* Profile Circle with clickable crop/zoom editor */}
              <button
                type="button"
                id="btn-admin-avatar-welcome"
                onClick={() => setModalAdminFotoDashboardOpen(true)}
                title="Clique para alterar ou ajustar a foto de perfil"
                className="group relative w-12 h-12 rounded-full border-2 border-orange-500 bg-neutral-900 flex items-center justify-center shrink-0 shadow-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 focus:ring-offset-neutral-950 transition cursor-pointer hover:border-orange-400 active:scale-95"
              >
                <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                  {!isHydrated && !usuarioLogado?.fotoPerfil ? (
                    <Loader2 className="w-5 h-5 animate-spin text-orange-400" />
                  ) : (usuarioLogado?.fotoPerfil || (usuarioLogado?.tipo === 'admin' ? '/api/avatar/349' : (usuarioLogado?.id ? `/api/avatar/${usuarioLogado.id}` : ''))) ? (
                    <img
                      src={usuarioLogado?.fotoPerfil || (usuarioLogado?.tipo === 'admin' ? '/api/avatar/349' : `/api/avatar/${usuarioLogado?.id}`)}
                      alt="Perfil"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-white font-black text-lg uppercase">
                      {(usuarioLogado?.nome || 'A').charAt(0)}
                    </span>
                  )}
                </div>

                {/* Indicativo visual no hover com ícone de câmera */}
                <div className="absolute inset-0 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white backdrop-blur-[1px]">
                  <Camera className="w-4 h-4 text-white drop-shadow" />
                </div>

                {/* Badge sutil com ícone de câmera sobreposto no canto inferior do círculo */}
                <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-orange-500 rounded-full border border-neutral-900 flex items-center justify-center text-white shadow-md group-hover:scale-110 transition-transform">
                  <Camera className="w-2.5 h-2.5" />
                </div>
              </button>
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <h2 className="text-lg md:text-xl font-black text-white tracking-tight">
                    Olá, {usuarioLogado?.nome || 'Usuário'}!
                  </h2>
                  <button
                    type="button"
                    onClick={handleOpenProfileModal}
                    className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-orange-400 hover:text-white rounded-lg border border-neutral-800 text-xs font-bold transition flex items-center gap-1 cursor-pointer w-fit"
                    title="Editar Cadastro Pessoal"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Editar Perfil</span>
                  </button>
                </div>
                <button
                  type="button"
                  id="btn-admin-alterar-foto-link"
                  onClick={() => setModalAdminFotoDashboardOpen(true)}
                  className="text-[10px] text-orange-400/90 hover:text-orange-300 hover:underline flex items-center gap-1 font-semibold transition cursor-pointer mt-0.5"
                >
                  <Camera className="w-3 h-3" />
                  <span>Alterar foto de perfil</span>
                </button>
              </div>
            </div>

            {/* Notification Bell next to profile name section */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setShowAdminBellNotificationsModal(true);
                }}
                className="relative p-2.5 bg-neutral-900 hover:bg-neutral-850 text-orange-500 hover:text-white rounded-xl border border-neutral-800 transition active:scale-95 cursor-pointer group"
                title="Minhas Notificações"
              >
                <Bell className={`w-5 h-5 group-hover:rotate-12 transition-transform ${unreadCount > 0 ? 'animate-bounce text-orange-400' : ''}`} />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full animate-ping" />
                )}
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full border border-neutral-900" />
                )}
              </button>
            </div>
          </div>

          {/* Current Date & Training Status Section */}
          <div className="space-y-3">
            <div className="text-xs text-neutral-400 font-semibold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-orange-500 shrink-0" />
              <span>
                {new Date().toLocaleDateString('pt-BR', {
                  timeZone: 'America/Sao_Paulo',
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric'
                })}
              </span>
            </div>

            {renderAdminTodayTrainingStatus()}
          </div>
        </div>

        {/* Right Section: Checklist Belt / Role Card */}
        <div className="w-full md:w-64 bg-neutral-950/60 border border-neutral-850 p-4 rounded-2xl flex flex-col justify-between shrink-0">
          <div className="space-y-2.5 text-left">
            <span className="text-[10px] text-orange-500 font-extrabold uppercase tracking-wider block">Verificação de Credenciais</span>
            
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <div className="w-4 h-4 rounded bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500 text-[10px] shrink-0 font-bold">✓</div>
                <span>Status do Perfil: <span className="text-emerald-400 font-extrabold inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>Ativo</span></span>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <div className="w-4 h-4 rounded bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500 text-[10px] shrink-0 font-bold">✓</div>
                <span className="capitalize">Tipo: {usuarioLogado?.tipo === 'admin' ? 'Administrador(a)' : usuarioLogado?.tipo === 'professor' ? 'Professor(a)' : 'Instrutor(a)'}</span>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <div className="w-4 h-4 rounded bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500 text-[10px] shrink-0 font-bold">✓</div>
                <span>Credencial: Mestre Homologado</span>
              </div>
            </div>
          </div>
          
          <div className="mt-4 pt-3 border-t border-neutral-900 text-left">
            {(() => {
              const userFaixa = usuarioLogado?.faixa || 'Faixa Preta';
              const f = userFaixa.toLowerCase();
              let mainColor = '#171717';
              let tipColor = '#000000';
              let textColor = 'text-white';

              if (f.includes('azul')) {
                mainColor = '#2563eb';
                textColor = 'text-white';
              } else if (f.includes('roxa') || f.includes('roxo')) {
                mainColor = '#7c3aed';
                textColor = 'text-white';
              } else if (f.includes('marrom')) {
                mainColor = '#78350f';
                textColor = 'text-white';
              } else if (f.includes('preta') || f.includes('preto')) {
                mainColor = '#171717';
                tipColor = '#dc2626';
                textColor = 'text-white';
              } else if (f.includes('branca') || f.includes('branco')) {
                mainColor = '#ffffff';
                textColor = 'text-neutral-900 font-extrabold';
              } else if (f.includes('amarela') || f.includes('amarelo')) {
                mainColor = '#eab308';
                textColor = 'text-neutral-950 font-extrabold';
              } else if (f.includes('laranja')) {
                mainColor = '#f97316';
                textColor = 'text-white';
              } else if (f.includes('verde')) {
                mainColor = '#10b981';
                textColor = 'text-white';
              } else if (f.includes('cinza')) {
                mainColor = '#9ca3af';
                textColor = 'text-neutral-900 font-extrabold';
              } else if (f.includes('coral') || f.includes('vermelha') || f.includes('vermelho')) {
                mainColor = '#dc2626';
                textColor = 'text-white';
              }

              const isWhiteBg = f.includes('branca') || f.includes('branco');
              const containerStyle = isWhiteBg
                ? 'bg-[#fafafa] border-neutral-400 border-2 shadow-[0_0_8px_rgba(150,150,150,0.4)]'
                : 'bg-[#eeeeee] border-white border-2 shadow-[0_0_8px_rgba(255,255,255,0.45)]';

              return (
                <div 
                  className={`w-full h-8 rounded-xl p-[2px] relative overflow-hidden flex items-center ${containerStyle}`} 
                  title={`Faixa: ${userFaixa}`}
                >
                  <div className="w-full h-full rounded-lg relative overflow-hidden flex">
                    <div className="w-full h-full flex items-center justify-between" style={{ backgroundColor: mainColor }}>
                      <span className={`text-[10px] uppercase font-black tracking-widest pl-3 flex items-center gap-1.5 ${textColor}`}>
                        <span>🥋 {userFaixa}</span>
                      </span>
                      <div className="flex h-full items-center shrink-0">
                        <div className="h-full w-[2px] bg-white opacity-40" />
                        <div className="h-full w-12 flex items-center justify-center font-bold text-[9px] text-white tracking-tighter shrink-0" style={{ backgroundColor: tipColor }}>
                          <div className="flex gap-[2px]">
                            <span className="w-[1.5px] h-3 bg-white/70" />
                            <span className="w-[1.5px] h-3 bg-white/70" />
                            <span className="w-[1.5px] h-3 bg-white/70" />
                            <span className="w-[1.5px] h-3 bg-white/70" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    );
  };

  // Check if opening direct Telão/Display view
  const isDirectDisplayWindow = typeof window !== 'undefined' && (() => {
    try {
      const p = new URLSearchParams(window.location.search);
      return p.get('cronoTab') === 'exibicao' || p.get('placarTab') === 'exibicao';
    } catch (e) {
      return false;
    }
  })();

  if (isDirectDisplayWindow) {
    return (
      <div className="w-screen h-screen bg-black overflow-hidden fixed inset-0 z-[999999]">
        <PlacarModuleGuard />
      </div>
    );
  }

  if (!isHydrated) {
    const logoSrc = getHeaderLogoSrc(themeKey || 'orange');
    const containerStyle = getHeaderLogoContainerStyle(themeKey || 'orange');

    if (hydrationStatus === 'error') {
      return (
        <div className="min-h-screen bg-[#0a0a0a] text-white flex flex-col items-center justify-center p-4 font-sans">
          <div className="max-w-md w-full bg-[#141414] border border-neutral-800 rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-4">
              <AlertTriangle className="w-8 h-8 text-amber-500" />
            </div>
            <h2 className="text-lg font-bold text-white mb-2">Falha na Conexão</h2>
            <p className="text-xs sm:text-sm text-neutral-400 mb-6">
              {hydrationError || 'Não foi possível carregar as informações do sistema a partir do servidor. O banco de dados pode estar iniciando.'}
            </p>
            <button
              onClick={() => {
                setHydrationAttempt(1);
                setHydrationStatus('loading');
                setHydrationError(null);
                fetchLatestData(1, true);
              }}
              className="w-full py-3 px-4 bg-orange-600 hover:bg-orange-500 text-white text-xs sm:text-sm font-bold uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-lg hover:shadow-orange-600/20 active:scale-95 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Tentar Novamente
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#0a0a0a] text-white flex flex-col items-center justify-center p-4 font-sans">
        <div className="flex flex-col items-center gap-4">
          <div 
            className={`w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center rounded-3xl overflow-hidden p-2 shadow-2xl border transition-all duration-300 ${containerStyle}`}
            style={themeKey && themeKey.startsWith('#') ? { backgroundColor: themeKey } : undefined}
          >
            {!hydrationLogoError && logoSrc ? (
              <img
                src={logoSrc}
                alt="Arena do Competidor"
                onError={() => setHydrationLogoError(true)}
                className="w-full h-full object-contain animate-fade-in"
              />
            ) : (
              <Shield className={`w-12 h-12 ${isColorVeryLight(themeKey || 'orange') ? 'text-neutral-900' : 'text-white'} animate-pulse`} />
            )}
          </div>
          <div className="text-center">
            <h1 className="text-xl font-extrabold tracking-wider text-neutral-200">ARENA DO COMPETIDOR</h1>
            <p className="text-xs text-neutral-400 mt-1">
              {hydrationAttempt > 1
                ? `Reconectando ao servidor (tentativa ${hydrationAttempt} de 3)...`
                : 'Sincronizando dados com o servidor...'}
            </p>
          </div>
          <div className="w-8 h-8 border-3 border-orange-500 border-t-transparent rounded-full animate-spin mt-2" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0f0f0f] text-neutral-200 flex flex-col font-sans selection:bg-orange-500 selection:text-white antialiased animate-slow-fade-in">
      <style>{getThemeStyleTag()}</style>
      {isTerminalRoute ? (
        <TerminalPresencaStandalone
          usuarioLogado={usuarioLogado}
          usuarios={usuarios}
          alunos={alunosComCheckinsReais}
          turmas={turmas}
          trainingSchedules={trainingSchedules}
          checkinsPendentes={checkinsPendentes}
          checkinsConfirmados={checkinsConfirmados}
          professorCheckins={canonicalProfessorCheckins}
          aulasCanceladas={aulasCanceladas}
          onCheckinCreated={(newCheckin) => {
            setCheckinsPendentes((prev) => {
              if (prev.some(c => c.id === newCheckin.id || (Number(c.alunoId) === Number(newCheckin.alunoId) && c.data === newCheckin.data))) {
                return prev;
              }
              return [...prev, newCheckin];
            });
          }}
        />
      ) : isTelaoRoute ? (
        <PlacarModuleGuard isTelao={true} />
      ) : currentModule === 'confronto' ? (
        <OConfrontoModule
          onBack={() => {
            setCurrentModule('arena');
            setSharedCampeonatoId(null);
            try {
              if (
                window.location.pathname.startsWith('/campeonato/') ||
                window.location.pathname.startsWith('/confronto/') ||
                window.location.pathname.startsWith('/evento/') ||
                window.location.search.includes('campeonato')
              ) {
                window.history.replaceState({}, '', '/');
              }
            } catch (e) {
              console.warn(e);
            }
          }}
          isAdmin={usuarioLogado?.tipo === 'admin'}
          confrontoInscricoes={confrontoInscricoes}
          onUpdateInscricoes={setConfrontoInscricoes}
          confrontoManutencao={confrontoManutencao}
          onUpdateManutencao={setConfrontoManutencao}
          confrontoCampeonatos={confrontoCampeonatos}
          onUpdateCampeonatos={setConfrontoCampeonatos}
          logoApp={logoApp}
          themeKey={themeKey}
          onRegisterAcceptance={handleRegisterContractAcceptance}
          contratosOficiais={contratosOficiais}
          aceitesContratos={contratoAceites}
          currentUser={usuarioLogado}
          liveStreams={liveStreams}
          initialCampeonatoId={sharedCampeonatoId}
          onClearSharedCampeonatoId={() => setSharedCampeonatoId(null)}
        />
      ) : usuarioLogado ? (
        isAppFullscreen || isStandaloneTelao ? (
          <div className="w-screen h-screen min-h-screen bg-black text-white p-0 m-0 overflow-hidden select-none fixed inset-0 z-[999999]">
            {renderAdminPane()}
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
          {/* HEADER PRINCIPAL */}
          <header className="sticky top-0 bg-[#0f0f0f]/95 backdrop-blur-md border-b border-neutral-850 z-50">
            <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 min-h-[4rem] py-2 flex items-center justify-between gap-1.5 sm:gap-3">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div 
                  className={`w-10 h-10 sm:w-14 sm:h-14 flex items-center justify-center rounded-xl sm:rounded-2xl overflow-hidden shrink-0 p-0.5 shadow-lg border transition-all duration-300 ${
                    getHeaderLogoContainerStyle(themeKey || 'emerald')
                  }`}
                  style={themeKey && themeKey.startsWith('#') ? { backgroundColor: themeKey } : undefined}
                >
                  {headerLogoError ? (
                    <Shield className={`w-5 h-5 sm:w-7 sm:h-7 ${isColorVeryLight(themeKey || 'emerald') ? 'text-neutral-900' : 'text-white/90'}`} />
                  ) : (
                    <img 
                      src={getHeaderLogoSrc(themeKey || 'emerald')} 
                      alt="Logo" 
                      onError={() => setHeaderLogoError(true)}
                      className="w-full h-full object-contain animate-fade-in" 
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <h1 className="text-xs sm:text-sm font-black text-white tracking-wider leading-none truncate">ARENA DO COMPETIDOR</h1>
                  <span className={`text-[8px] sm:text-[9px] ${themeClasses.text} font-extrabold uppercase tracking-widest block mt-0.5 truncate`}>ACBJJ PRO</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                {/* Botão de Busca Global */}
                <button
                  onClick={() => { if (!isAbsenceBlockActiveRef.current) setShowGlobalSearchModal(true); }}
                  className="flex items-center gap-1.5 sm:gap-2 py-1.5 px-2 sm:px-3 bg-[#181818] hover:bg-neutral-800 border border-neutral-750 hover:border-orange-500/50 text-neutral-200 hover:text-white rounded-xl transition cursor-pointer text-[10px] sm:text-xs font-bold shadow-sm shrink-0 group"
                  title="Busca Global em Todo o Sistema (Ctrl+K)"
                >
                  <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-orange-400 group-hover:scale-110 transition-transform shrink-0" />
                  <span className="hidden sm:inline">Buscar</span>
                  <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[9px] font-mono text-neutral-400 bg-neutral-900 border border-neutral-700 rounded-md">
                    ⌘K
                  </kbd>
                </button>

                {/* Botão de Atualização Manual Sob Demanda */}
                <button
                  onClick={handleManualRefresh}
                  disabled={isRefreshingData}
                  className="flex items-center gap-1 sm:gap-1.5 py-1.5 px-2 sm:px-3 bg-[#1a1a1a] hover:bg-neutral-800 border border-emerald-500/50 hover:border-emerald-500 text-emerald-400 hover:text-emerald-300 rounded-xl transition cursor-pointer text-[10px] sm:text-xs font-bold uppercase tracking-wider shadow-sm shrink-0 disabled:opacity-50"
                  title="Atualizar Dados Sob Demanda (Sem Listener Permanente)"
                >
                  <RefreshCw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 ${isRefreshingData ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Atualizar</span>
                </button>

                {/* Botão Central de Atendimento / Meus Tickets (Apenas Administrador) */}
                {usuarioLogado?.tipo === 'admin' && (
                  <button
                    onClick={() => setShowInternalAiCentral(true)}
                    className="flex items-center gap-1 sm:gap-1.5 py-1.5 px-2 sm:px-3 bg-[#1a1a1a] hover:bg-neutral-800 border border-orange-500/50 hover:border-orange-500 text-orange-400 hover:text-orange-300 rounded-xl transition cursor-pointer text-[10px] sm:text-xs font-bold uppercase tracking-wider shadow-sm group shrink-0"
                    title="Central de Atendimento / Meus Tickets"
                  >
                    <Ticket className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-orange-500 group-hover:scale-110 transition-transform shrink-0" />
                    <span className="hidden sm:inline">Central de Atendimento</span>
                    <span className="sm:hidden">Tickets</span>
                  </button>
                )}

                {/* Profile Avatar Pill */}
                <div
                  className="flex items-center gap-1.5 border border-neutral-850 rounded-full py-1 px-2 sm:py-1.5 sm:px-3.5 bg-neutral-900/60 select-none text-left shrink-0"
                  title={usuarioLogado.nome}
                >
                  {usuarioLogado.fotoPerfil ? (
                    <img src={usuarioLogado.fotoPerfil} alt={usuarioLogado.nome} className="w-6 h-6 sm:w-7 sm:h-7 rounded-full object-cover border border-neutral-700 shrink-0" />
                  ) : (
                    <UserIcon className="w-4 h-4 sm:w-5 sm:h-5 text-neutral-400 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-neutral-300 hidden lg:inline-block max-w-[100px] truncate">
                    {usuarioLogado.nome}
                  </span>
                </div>

                {/* Logout Button */}
                <button
                  onClick={handleLogout}
                  className={`flex items-center gap-1 sm:gap-1.5 py-1.5 px-2.5 sm:px-3 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 rounded-xl transition cursor-pointer text-[10px] sm:text-xs font-black uppercase tracking-wider shrink-0 ${themeClasses.text}`}
                  title="Sair da Arena"
                >
                  <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </header>

          {/* MAIN BODY AREA */}
          <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 w-full animate-fade-in">
            {usuarioLogado.tipo === 'aluno' ? (
              // RENDER ALUNO CORE COMPONENT
               <AlunoArea
                 user={usuarioLogado}
                 alunos={alunosComCheckinsReais}
                 provasEnviadas={provasEnviadas}
                 noticias={noticias}
                 videos={videos}
                 certificados={certificados}
                 contratosOficiais={contratosOficiais}
                 aceitesContratos={contratoAceites}
                 studentDocuments={studentDocuments}
                 onSaveDocument={handleSaveDocument}
                 onDeleteDocument={handleDeleteDocument}
                 onApproveDocument={handleApproveDocument}
                 onRejectDocument={handleRejectDocument}
                 onRequestDocument={handleRequestDocument}
                 notificacoes={notificacoes}
                 carouselFotos={carouselFotos}
                 carouselPaginas={carouselPaginas}
                  onSolicitarCheckin={handleSolicitarCheckin}
                  onSubmitProvaRespostas={handleSubmitProvaRespostas}
                  onRefreshExamOnRelease={handleRefreshExamById}
                  onExamStateSynced={(updatedExam) => {
                    setProvasEnviadas((prev) => {
                      const exists = prev.some((p) => String(p.id) === String(updatedExam.id));
                      if (!exists) return [...prev, updatedExam];
                      return prev.map((p) => (String(p.id) === String(updatedExam.id) ? updatedExam : p));
                    });
                  }}
                  onOpenParabensModal={handleOpenParabensModal}
                 trainingSchedules={trainingSchedules}
                 checkinsPendentes={checkinsPendentes}
                 checkinsConfirmados={checkinsConfirmados}
                 themeClasses={themeClasses}
                 publicidades={publicidades}
                 justificativasFaltas={justificativasFaltas}
                 onAddJustificativa={handleJustificarFalta}
                 onSaveProfile={handleSaveAdminProfile}
                 usuarios={usuarios}
                 publicidadePosicao={publicidadePosicao}
                 onOpenAiCentral={() => setShowInternalAiCentral(true)}
                 liveStreams={liveStreams}
                 onUpdateLiveStreams={handleUpdateLiveStreams}
                 turmas={turmas}
                 aulasCanceladas={aulasCanceladas}
                 confrontoCampeonatos={confrontoCampeonatos}
                 onRegisterAcceptance={handleRegisterContractAcceptance}
                 onLogout={handleLogout}
                 onPendingAbsenceBlockChange={handlePendingAbsenceBlockChange}
                 onAddNotification={(texto, para) => {
                   const newNotif: Notification = {
                     id: `notif-${Date.now()}-${Math.random()}`,
                     texto,
                     data: getSaoPauloDateInfo().dateStr,
                     para,
                     de: usuarioLogado?.nome || 'Administrador',
                   };
                   setNotificacoes((prev) => [newNotif, ...prev]);
                 }}
                 onRemoverNotificacao={handleRemoverNotificacao}
                 onAtualizarNotificacao={handleAtualizarNotificacao}
                 onRemoverVariasNotificacoes={handleRemoverVariasNotificacoes}
               />
            ) : (
              // RENDER ADMIN/PROFESSOR TABS STRUCTURE
              <div className="space-y-6">
                {/* TABS HEADER ADMIN - UNIVERSAL HAMBURGER BUTTON */}
                <div className="sticky top-[64px] z-40 bg-[#0c0c0c] py-2">
                  <button
                    onClick={() => setMobileMenuOpen(true)}
                    className="w-full bg-[#141414] border border-neutral-800 text-white font-bold py-3.5 px-4 rounded-2xl flex items-center justify-between shadow-lg active:scale-[0.98] transition cursor-pointer"
                  >
                    <Menu className="w-5 h-5 text-orange-500 shrink-0" />
                    <span className="text-sm font-black uppercase tracking-wider text-center flex-1">
                      {[
                        { id: 'dashboard', label: 'Dashboard' },
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'centralAtendimento', label: 'Central de Atendimento (Suporte IA & Protocolos)' }] : []),
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'centralPublicidade', label: 'Central de Publicidade Patrocinada' }] : []),
                        ...(usuarioLogado?.tipo === 'admin' || usuarioLogado?.tipo === 'professor' ? [{ id: 'comunicacaoRetencao', label: 'Comunicação & Notificações' }] : []),
                        ...(usuarioLogado?.tipo === 'admin' || usuarioLogado?.tipo === 'professor' ? [{ id: 'centralDocumentos', label: 'Central de Documentos do Aluno' }] : []),
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'filaTarefas', label: 'Fila de Tarefas Operacionais' }] : []),
                        { id: 'calendarioCompleto', label: 'Calendário Geral da Academia' },
                        ...(usuarioLogado?.tipo === 'admin' || usuarioLogado?.tipo === 'professor' ? [{ id: 'registroPresenca', label: 'Registro de Presença' }] : []),
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'placar', label: 'Placar e Cronômetro (CBJJ)' }] : []),
                        { id: 'checkin', label: 'Check-in' },
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'checkinLocations', label: 'Locais de Check-in (GPS)' }] : []),
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'gamificacao', label: 'Gamificação, Metas & Conquistas' }] : []),
                        { id: 'provas', label: 'Provas & Avaliações' },
                        ...((usuarioLogado?.tipo === 'professor' || usuarioLogado?.tipo === 'instrutor')
                          ? [{ id: 'minhasProvas', label: 'Minhas Provas Teóricas' }]
                          : []),
                        { id: 'videos', label: 'VÍDEO AULAS / AO VIVO' },
                        { id: 'certificados', label: 'Certificados e Contratos' },
                        ...(usuarioLogado?.tipo === 'admin'
                          ? [{ id: 'carteirinhaAdmin', label: 'Gestão das Carteiras Virtuais' }]
                          : [{ id: 'minhaCarteirinha', label: 'Carteira Digital' }]),
                        ...((usuarioLogado?.tipo === 'admin' || usuarioLogado?.tipo === 'professor' || usuarioLogado?.tipo === 'instrutor')
                          ? [{ id: 'agenda', label: 'AGENDA / AULAS EXPERIMENTAIS' }]
                          : []),
                        { id: 'professores', label: 'Mestres & Instrutores' },
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'evolucaoEmpresarial', label: 'Governança & Evolução (Plano Mestre)' }] : []),
                        ...(isConfrontoAdmin ? [{ id: 'confrontoAdmin', label: 'Administração CAMPEONATOS / INSCRIÇÕES' }] : []),
                      ].find((t) => t.id === activeAdminTab)?.label || 'Dashboard'}
                    </span>
                    <div className="w-5 h-5" />
                  </button>
                </div>

                {/* USER WELCOME HEADER BLOCK (O Bloco Geral) */}
                {renderAdminProfileWelcomeBlock()}

                {/* EXCLUSIVE ADMIN PROMINENT BUTTONS FOR CENTRAL DE ATENDIMENTO, PUBLICIDADE, COMUNICAÇÃO & RETENÇÃO, REGISTRO DE PRESENÇA, GAMIFICAÇÃO */}
                {(usuarioLogado.tipo === 'admin' || usuarioLogado.tipo === 'professor') && activeAdminTab === 'dashboard' && (() => {
                  const isAdmin = usuarioLogado.tipo === 'admin';

                  // Definição tipada e dinâmica de atalhos e centrais
                  const shortcutsList = [
                    {
                      id: 'comunicacaoRetencao',
                      title: 'Comunicação & Notificações',
                      subtitle: 'Campanhas, régua de retenção e avisos em massa',
                      icon: Bell,
                      tag: 'Engajamento',
                      borderClass: 'border-amber-500/30 hover:border-amber-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-amber-500/10 text-amber-400 border border-amber-500/25',
                      tagClass: 'bg-amber-500/10 text-amber-300 border border-amber-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(245,158,11,0.18)]',
                      visible: true,
                    },
                    {
                      id: 'gamificacao',
                      title: 'Gamificação & Metas',
                      subtitle: 'Conquistas, honra, desafios e progressão',
                      icon: Zap,
                      tag: 'Metas & Honra',
                      borderClass: 'border-orange-500/30 hover:border-orange-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-orange-500/10 text-orange-400 border border-orange-500/25',
                      tagClass: 'bg-orange-500/10 text-orange-300 border border-orange-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(249,115,22,0.18)]',
                      visible: isAdmin,
                    },
                    {
                      id: 'registroPresenca',
                      title: 'Registro de Presença',
                      subtitle: 'Terminal físico, leitura de QR Code e catraca',
                      icon: ScanLine,
                      tag: 'Frequência',
                      borderClass: 'border-emerald-500/30 hover:border-emerald-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25',
                      tagClass: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(16,185,129,0.18)]',
                      visible: true,
                    },
                    {
                      id: 'centralAtendimento',
                      title: 'Central de Atendimento (IA)',
                      subtitle: 'Suporte inteligente automatizado e triagem ágil',
                      icon: Bot,
                      tag: 'Suporte IA',
                      borderClass: 'border-blue-500/30 hover:border-blue-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-blue-500/10 text-blue-400 border border-blue-500/25',
                      tagClass: 'bg-blue-500/10 text-blue-300 border border-blue-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(59,130,246,0.18)]',
                      visible: isAdmin,
                    },
                    {
                      id: 'centralPublicidade',
                      title: 'Publicidade Patrocinada',
                      subtitle: 'Banners, anunciantes parceiros e métricas',
                      icon: Megaphone,
                      tag: 'Patrocínios',
                      borderClass: 'border-yellow-500/30 hover:border-yellow-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/25',
                      tagClass: 'bg-yellow-500/10 text-yellow-300 border border-yellow-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(234,179,8,0.18)]',
                      visible: isAdmin,
                    },
                    {
                      id: 'centralDocumentos',
                      title: 'Central de Documentos',
                      subtitle: 'Contratos, termos digitais e atestados médicos',
                      icon: FolderOpen,
                      tag: 'Documentos',
                      borderClass: 'border-cyan-500/30 hover:border-cyan-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/25',
                      tagClass: 'bg-cyan-500/10 text-cyan-300 border border-cyan-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(6,182,212,0.18)]',
                      visible: true,
                    },
                    {
                      id: 'filaTarefas',
                      title: 'Fila de Tarefas',
                      subtitle: 'Demandas diárias da equipe e checklist operacional',
                      icon: CheckSquare,
                      tag: 'Operação',
                      borderClass: 'border-indigo-500/30 hover:border-indigo-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/25',
                      tagClass: 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(99,102,241,0.18)]',
                      visible: isAdmin,
                    },
                    {
                      id: 'calendarioCompleto',
                      title: 'Calendário Geral',
                      subtitle: 'Aulas, graduações, seminários e cronograma',
                      icon: Calendar,
                      tag: 'Agenda',
                      borderClass: 'border-purple-500/30 hover:border-purple-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-purple-500/10 text-purple-400 border border-purple-500/25',
                      tagClass: 'bg-purple-500/10 text-purple-300 border border-purple-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(168,85,247,0.18)]',
                      visible: true,
                    },
                    {
                      id: 'checkinLocations',
                      title: 'Locais de Check-in (GPS)',
                      subtitle: 'Perímetros autorizados e coordenadas de satélite',
                      icon: MapPin,
                      tag: 'Geolocalização',
                      borderClass: 'border-teal-500/30 hover:border-teal-400/80',
                      bgClass: 'bg-neutral-900/90 hover:bg-neutral-850',
                      iconBoxClass: 'bg-teal-500/10 text-teal-400 border border-teal-500/25',
                      tagClass: 'bg-teal-500/10 text-teal-300 border border-teal-500/20',
                      glowClass: 'hover:shadow-[0_0_24px_rgba(20,184,166,0.18)]',
                      visible: isAdmin,
                    },
                  ];

                  const activeShortcuts = shortcutsList.filter((s) => s.visible);
                  const totalCount = activeShortcuts.length;

                  return (
                    <div className="pt-2 pb-1 space-y-3">
                      {/* BOTÃO CENTRAL DE TOGGLE DOS ATALHOS */}
                      <div className="flex flex-col items-center justify-center">
                        <div
                          className={`p-[1.5px] rounded-2xl transition-all duration-300 w-full sm:w-auto ${
                            showAdminShortcuts
                              ? 'bg-gradient-to-r from-neutral-700 via-neutral-600 to-neutral-700 shadow-md'
                              : 'bg-gradient-to-r from-[#C9A227] via-orange-500 to-[#E8C766] shadow-[0_4px_20px_rgba(201,162,39,0.18),0_0_12px_rgba(249,115,22,0.15)] hover:shadow-[0_4px_24px_rgba(201,162,39,0.28),0_0_16px_rgba(249,115,22,0.25)]'
                          }`}
                        >
                          <button
                            id="btn-toggle-admin-shortcuts"
                            onClick={() => setShowAdminShortcuts((prev) => !prev)}
                            aria-expanded={showAdminShortcuts}
                            className={`group relative w-full sm:w-auto min-w-[280px] sm:min-w-[340px] py-2.5 sm:py-3 px-4 sm:px-6 rounded-[14.5px] flex items-center justify-between gap-3 sm:gap-4 transition-all duration-300 transform active:scale-[0.99] cursor-pointer ${
                              showAdminShortcuts
                                ? 'bg-[#121212] hover:bg-[#181818] text-neutral-200'
                                : 'bg-gradient-to-b from-[#14120e] via-[#0d0d0d] to-[#0a0a0a] hover:from-[#1a1712] hover:to-[#0f0f0f] text-white'
                            }`}
                            title={showAdminShortcuts ? 'Ocultar painel de atalhos' : 'Exibir painel de atalhos rápidos'}
                          >
                            <div className="flex items-center gap-3">
                              {/* Medalhão cunhado circular com baixo-relevo */}
                              <div
                                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-all duration-300 shadow-[inset_0_2px_4px_rgba(0,0,0,0.8),0_1px_2px_rgba(255,255,255,0.05)] border ${
                                  showAdminShortcuts
                                    ? 'bg-gradient-to-b from-[#1a1a1a] to-[#0f0f0f] border-neutral-700/80 text-orange-400'
                                    : 'bg-gradient-to-b from-[#241c10] to-[#120e06] border-[#C9A227]/50 text-[#E8C766] group-hover:border-[#E8C766]/70 group-hover:text-amber-300'
                                }`}
                              >
                                {showAdminShortcuts ? (
                                  <SlidersHorizontal className="w-4 h-4" />
                                ) : (
                                  <Sparkles className="w-4 h-4 animate-pulse" />
                                )}
                              </div>

                              {/* Tipografia de Placa Gravada (Oswald) */}
                              <span className="font-['Oswald'] font-bold uppercase tracking-[0.1em] text-sm sm:text-base text-neutral-100 group-hover:text-white transition-colors">
                                {showAdminShortcuts ? 'Ocultar Atalhos' : 'Atalhos Rápidos'}
                              </span>
                            </div>

                            <div className="flex items-center gap-2.5">
                              {/* Selo esmaltado de formato reto com cantos levemente arredondados */}
                              <span
                                className={`text-[10px] sm:text-xs px-2.5 py-1 rounded-[5px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap border shadow-sm ${
                                  showAdminShortcuts
                                    ? 'bg-neutral-800/90 text-neutral-400 border-neutral-700/80'
                                    : 'bg-gradient-to-r from-orange-500/25 via-amber-500/20 to-orange-500/25 text-amber-200 border-amber-500/40 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]'
                                }`}
                              >
                                {totalCount} {totalCount === 1 ? 'Ação Rápida' : 'Ações Rápidas'}
                              </span>

                              {showAdminShortcuts ? (
                                <ChevronUp className="w-4 h-4 text-neutral-400 group-hover:-translate-y-0.5 transition-transform" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-[#E8C766] group-hover:translate-y-0.5 transition-transform" />
                              )}
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* BLOCO DE ATALHOS EM GRADE MODERNA E RESPONSIVA */}
                      {showAdminShortcuts && (
                        <div className="bg-[#101010]/90 border border-neutral-800/90 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 md:p-6 shadow-2xl animate-fade-in space-y-3.5">
                          {/* Cabeçalho informativo interno do painel */}
                          <div className="flex items-center justify-between border-b border-neutral-800/80 pb-3 flex-wrap gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <SlidersHorizontal className="w-4 h-4 text-orange-500" />
                                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                                  Centrais de Gestão e Ações Rápidas
                                </h3>
                              </div>
                              <p className="text-[11px] text-neutral-400 mt-0.5">
                                Acesso direto aos módulos administrativos e operacionais da Arena do Competidor
                              </p>
                            </div>
                            <span className="text-[10px] uppercase font-bold text-neutral-400 bg-neutral-900 px-2.5 py-1 rounded-lg border border-neutral-800">
                              {totalCount} módulos disponíveis
                            </span>
                          </div>

                          {/* Grade perfeitamente distribuída: 1 col (mobile), 2 cols (tablet), 3 cols (desktop) */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {activeShortcuts.map((item) => {
                              const IconComp = item.icon;
                              return (
                                <button
                                  key={item.id}
                                  id={`btn-shortcut-${item.id}`}
                                  onClick={() => setActiveAdminTab(item.id)}
                                  className={`group relative flex flex-col justify-between p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border transition-all duration-200 text-left cursor-pointer transform active:scale-[0.99] ${item.bgClass} ${item.borderClass} ${item.glowClass}`}
                                >
                                  <div>
                                    {/* Topo do card: Ícone + Tag + Seta */}
                                    <div className="flex items-center justify-between gap-2 mb-2.5">
                                      <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${item.iconBoxClass}`}>
                                        <IconComp className="w-4 h-4 sm:w-5 sm:h-5" />
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${item.tagClass}`}>
                                          {item.tag}
                                        </span>
                                        <ChevronRight className="w-3.5 h-3.5 text-neutral-500 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                                      </div>
                                    </div>

                                    {/* Conteúdo textual */}
                                    <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-orange-400 transition-colors line-clamp-1">
                                      {item.title}
                                    </h4>
                                    <p className="text-[11px] text-neutral-400 group-hover:text-neutral-300 transition-colors line-clamp-2 mt-1 leading-snug">
                                      {item.subtitle}
                                    </p>
                                  </div>

                                  {/* Barra de destaque inferior sutil */}
                                  <div className="mt-3 pt-2 border-t border-neutral-800/60 flex items-center justify-between text-[10px] font-semibold text-neutral-500 group-hover:text-neutral-300">
                                    <span>Abrir central</span>
                                    <span className="text-[9px] uppercase tracking-wider text-orange-500/70 group-hover:text-orange-400 font-bold">
                                      Acessar &rarr;
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* MOBILE FULLSCREEN OVERLAY MENU */}
                {mobileMenuOpen && (
                  <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[9999] flex flex-col justify-start p-6 overflow-y-auto animate-fade-in text-left">
                    <div className="flex items-center justify-between border-b border-neutral-900 pb-4 mb-6">
                      <div className="flex items-center gap-2">
                        <Shield className="w-5 h-5 text-orange-500" />
                        <span className="font-black text-white text-xs sm:text-sm tracking-widest uppercase">MÓDULO ARENA DO COMPETIDOR</span>
                      </div>
                      <button
                        onClick={() => setMobileMenuOpen(false)}
                        className={`py-1.5 px-3 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-[10px] font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1 ${themeClasses.text}`}
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Fechar</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg mx-auto w-full pt-4 pb-12">
                      {[
                        { id: 'dashboard', label: 'Dashboard', icon: Grid },
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'gamificacao', label: 'Gamificação, Metas & Conquistas', icon: Zap }] : []),
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'placar', label: 'Placar e Cronômetro (CBJJ)', icon: Timer }] : []),
                        { id: 'checkin', label: 'Check-in', icon: Clock },
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'checkinLocations', label: 'Locais de Check-in (GPS)', icon: MapPin }] : []),
                        { id: 'provas', label: 'Provas & Avaliações', icon: BookOpen },
                        ...((usuarioLogado?.tipo === 'professor' || usuarioLogado?.tipo === 'instrutor')
                          ? [{ id: 'minhasProvas', label: 'Minhas Provas Teóricas', icon: ClipboardList }]
                          : []),
                        { id: 'videos', label: 'VÍDEO AULAS / AO VIVO', icon: PlayCircle },
                        { id: 'certificados', label: 'Certificados e Contratos', icon: FileText },
                        ...(usuarioLogado?.tipo === 'admin'
                          ? [{ id: 'carteirinhaAdmin', label: 'Gestão de Carteiras', icon: CreditCard }]
                          : [{ id: 'minhaCarteirinha', label: 'Carteira Digital', icon: Wallet }]),
                        ...((usuarioLogado?.tipo === 'admin' || usuarioLogado?.tipo === 'professor' || usuarioLogado?.tipo === 'instrutor')
                          ? [{ id: 'agenda', label: 'AGENDA / AULAS EXPERIMENTAIS', icon: Calendar }]
                          : []),
                        ...(usuarioLogado?.tipo === 'admin' || usuarioLogado?.tipo === 'professor' || usuarioLogado?.tipo === 'instrutor' ? [{ id: 'professores', label: 'Mestres & Instrutores', icon: Users }] : []),
                        ...(usuarioLogado?.tipo === 'admin' || usuarioLogado?.tipo === 'professor'
                          ? [
                              { id: 'comunicacaoRetencao', label: 'Comunicação & Notificações', icon: Bell },
                              { id: 'centralDocumentos', label: 'Documentos do Aluno', icon: FolderOpen },
                            ]
                          : []),
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'filaTarefas', label: 'Fila de Tarefas', icon: CheckSquare }] : []),
                        { id: 'calendarioCompleto', label: 'Calendário Geral', icon: Calendar },
                        ...(usuarioLogado?.tipo === 'admin' ? [{ id: 'evolucaoEmpresarial', label: 'Governança & Evolução', icon: ShieldCheck }] : []),
                        ...(isConfrontoAdmin ? [{ id: 'confrontoAdmin', label: 'Admin CAMPEONATOS / INSCRIÇÕES', icon: Trophy }] : []),
                      ].map((tab) => {
                        const Icon = tab.icon;
                        const active = activeAdminTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            onClick={() => {
                              if (tab.id === 'placar') {
                                window.open('https://arenadocompetidor.ai.studio', '_blank', 'noopener,noreferrer');
                              } else {
                                setActiveAdminTab(tab.id);
                              }
                              setMobileMenuOpen(false);
                            }}
                            className={`flex flex-col items-center justify-center p-5 rounded-2xl border transition-all text-center gap-2.5 group active:scale-95 cursor-pointer ${
                              active
                                ? 'bg-gradient-to-br from-orange-500 to-red-600 border-transparent text-white shadow-lg shadow-orange-500/25'
                                : 'bg-neutral-900/40 border-neutral-850 hover:border-neutral-750 text-neutral-300 hover:text-white hover:bg-neutral-900'
                            }`}
                          >
                            <div className={`p-3 rounded-xl transition ${active ? 'bg-white/10' : 'bg-[#1a1a1a] group-hover:bg-[#222]'}`}>
                              <Icon className="w-5 h-5 text-orange-500 group-hover:scale-110 transition-transform" />
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider">{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="animate-fade-in">{renderAdminPane()}</div>
              </div>
            )}
          </main>

          <footer className="w-full py-8 mt-auto border-t border-neutral-900/60 text-center text-xs text-neutral-500 leading-relaxed font-sans bg-[#0c0c0c]">
            <p className="font-medium text-neutral-400">Desenvolvido e Elaborado por:</p>
            <p className="font-extrabold text-orange-500 text-sm tracking-wide">YURI CRUZ ©</p>
            <p className="text-[10px] uppercase font-bold tracking-widest text-neutral-600 mt-1">Versão Atualizada 2026</p>
          </footer>
        </div>
        )
      ) : (
        <LoginScreen
          usuarios={usuarios}
          alunos={alunos}
          logoApp={logoApp}
          turmas={turmas}
          onLoginSuccess={handleLoginSuccess}
          onRegister={handleRegister}
          onMandatoryPasswordChange={handleMandatoryPasswordChange}
          onSubmitRecuperacao={handleSubmitRecuperacao}
          onOpenConfronto={() => setCurrentModule('confronto')}
          hasActiveChampionshipLive={hasPublicChampionshipLive(liveStreams)}
          activeTheme={themeKey || 'emerald'}
          onRegisterAcceptance={handleRegisterContractAcceptance}
          contratosOficiais={contratosOficiais}
          onAgendarExperimental={handleAgendarExperimental}
        />
      )}

      {/* MODAL ENVIAR PARABENS */}
      {showParabensModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <button
              onClick={() => setShowParabensModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-yellow-500 mb-6 pb-2 border-b border-neutral-900">
              <Cake className="w-6 h-6" />
              <h2 className="text-xl font-bold text-white">Enviar Parabéns de Aniversário</h2>
            </div>

            <form onSubmit={handleEnviarParabens} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Escreva sua Mensagem</label>
                <textarea
                  rows={4}
                  placeholder="Escreva algo inspirador para incentivar o guerreiro!"
                  value={parabensMensagem}
                  onChange={(e) => setParabensMensagem(e.target.value)}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-4 text-xs focus:border-orange-500 outline-none transition min-h-[100px]"
                />
              </div>

              <div className="flex gap-3 pt-4 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={() => setShowParabensModal(false)}
                  className="flex-1 border border-neutral-800 text-neutral-400 py-3 rounded-xl hover:text-white hover:border-neutral-700 transition font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-yellow-500 hover:bg-yellow-600 text-black font-extrabold py-3 rounded-xl transition cursor-pointer"
                >
                  🎂 Enviar Parabéns
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PARABENS USUARIO (BIRTHDAY CONGRATS) */}
      {showUserBirthdayCongrats && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[1200] flex items-center justify-center p-4 overflow-hidden">
          <BirthdayConfetti />
          <div className="bg-[#141414] rounded-3xl p-8 max-w-md w-full border border-yellow-500/40 shadow-2xl relative z-[1210] animate-scale-in text-center overflow-hidden">
            <div className="absolute -top-10 -left-10 w-24 h-24 bg-yellow-500/10 rounded-full blur-2xl" />
            <div className="absolute -bottom-10 -right-10 w-24 h-24 bg-orange-500/10 rounded-full blur-2xl" />
            
            <button
              onClick={() => setShowUserBirthdayCongrats(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col items-center">
              <span className="text-6xl animate-bounce mb-4">🎂</span>
              <div className="inline-block px-3 py-1 bg-yellow-500/10 text-yellow-500 rounded-full text-[10px] font-black uppercase tracking-widest mb-3">
                Dia de Festa na Arena!
              </div>
              <h2 className="text-2xl font-black text-white tracking-tight mb-2">
                Feliz Aniversário, <span className="text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-orange-500">{usuarioLogado?.nome.split(' ')[0]}</span>! 🎉
              </h2>
              <p className="text-neutral-300 text-sm leading-relaxed mb-6">
                Hoje a nossa família celebra a sua vida! Que o seu novo ciclo seja repleto de conquistas, saúde, paz, e muitos treinos de Jiu-Jitsu. 
                <br /><br />
                A equipe <span className="text-orange-500 font-bold">ACBJJ PRO</span> se orgulha de ter você conosco nos tatames! OSS! 🥋
              </p>

              <button
                onClick={() => setShowUserBirthdayCongrats(false)}
                className="w-full bg-gradient-to-r from-yellow-500 to-orange-600 hover:brightness-110 text-black font-extrabold py-3.5 px-6 rounded-xl transition cursor-pointer shadow-lg shadow-yellow-500/20 active:scale-95"
              >
                Muito Obrigado! OSS
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SINO NOTIFICACOES PARA ADM/PROFESSOR */}
      {showAdminBellNotificationsModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <button
              onClick={() => {
                setShowAdminBellNotificationsModal(false);
                setConfirmDeleteNotifId(null);
                setShowConfirmDeleteAllNotifs(false);
                setShowConfirmMarkAllRead(false);
              }}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-orange-500 mb-6 pb-2 border-b border-neutral-900">
              <Bell className="w-6 h-6 animate-pulse" />
              <div>
                <h2 className="text-xl font-bold text-white">Quadro de Notificações</h2>
                <p className="text-xs text-neutral-400 mt-0.5">Mensagens direcionadas ao seu perfil</p>
              </div>
            </div>

            <div className="space-y-3.5 max-h-[55vh] overflow-y-auto pr-1">
              {scopedAdminNotifs.length > 0 ? (
                scopedAdminNotifs.map((n) => {
                  const isRead = isNotificationReadByUser(n, usuarioLogado);
                  return (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border text-left space-y-2.5 transition shadow-sm relative group ${
                        isRead
                          ? 'bg-[#181818] border-neutral-800 opacity-90'
                          : 'bg-[#1f1a14] border-orange-500/30 shadow-orange-950/10'
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] text-neutral-400 font-mono">📅 {n.data}</span>
                          {n.hora && <span className="text-[10px] text-neutral-500 font-mono">⏰ {n.hora}</span>}
                          {isRead ? (
                            <span className="text-[9px] font-bold text-neutral-400 bg-neutral-800/80 px-2 py-0.5 rounded border border-neutral-700">
                              ✓ Lida
                            </span>
                          ) : (
                            <span className="text-[9px] font-extrabold text-orange-400 bg-orange-500/15 px-2 py-0.5 rounded border border-orange-500/30 animate-pulse">
                              🔵 Não Lida
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] font-extrabold uppercase tracking-wider text-orange-400 bg-orange-500/5 py-0.5 px-2 rounded border border-orange-500/10">
                            De: {n.de}
                          </span>
                          <button
                            onClick={() => setConfirmDeleteNotifId(confirmDeleteNotifId === n.id ? null : n.id)}
                            className="text-neutral-500 hover:text-red-400 p-1 rounded-lg transition cursor-pointer hover:bg-red-500/10 flex items-center gap-1"
                            title="Apagar Notificação"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-bold">Apagar</span>
                          </button>
                        </div>
                      </div>

                      {n.titulo && (
                        <h4 className="text-xs font-bold text-white tracking-wide">
                          {n.titulo}
                        </h4>
                      )}

                      <p className="text-xs text-neutral-200 whitespace-pre-wrap leading-relaxed">{n.texto}</p>

                      {!isRead && usuarioLogado && (
                        <div className="pt-1 flex justify-end">
                          <button
                            onClick={() => {
                              const updated = recordNotificationReceipt(notificacoes, n.id, usuarioLogado, 'lido');
                              setNotificacoes(updated);
                              markUserNotifsAsRead(adminUserKey, [n.id]);
                              markNotificationAsReadRemotely(n.id, usuarioLogado, 'lido');
                              setNotifStateVersion((v) => v + 1);
                            }}
                            className="text-[10px] font-bold px-3 py-1.5 bg-orange-500/10 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/30 rounded-lg transition cursor-pointer flex items-center gap-1.5"
                          >
                            <span>✓ Marcar como Lida</span>
                          </button>
                        </div>
                      )}

                      {confirmDeleteNotifId === n.id && (
                        <div className="bg-red-950/40 border border-red-500/30 p-3 rounded-xl space-y-2 mt-2 animate-fade-in">
                          <p className="text-xs text-red-300 font-semibold">Deseja realmente apagar esta notificação?</p>
                          <div className="flex gap-2 justify-end">
                            <button
                              onClick={() => setConfirmDeleteNotifId(null)}
                              className="px-2.5 py-1 text-[10px] bg-neutral-800 text-neutral-300 hover:text-white rounded-lg font-bold transition cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              onClick={() => {
                                deleteUserNotification(adminUserKey, n.id);
                                setConfirmDeleteNotifId(null);
                                setNotifStateVersion((v) => v + 1);
                              }}
                              className="px-2.5 py-1 text-[10px] bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold shadow-md transition cursor-pointer"
                            >
                              Confirmar Exclusão
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-10 opacity-50 text-sm text-neutral-400">Sua caixa de notificações está limpa.</div>
              )}
            </div>

            {scopedAdminNotifs.length > 0 && (
              <div className="pt-3 border-t border-neutral-900 mt-4 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmMarkAllRead(true)}
                  className="w-full flex items-center justify-center gap-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 hover:text-orange-300 border border-orange-500/30 font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer shadow-sm active:scale-[0.99]"
                >
                  <CheckCheck className="w-4 h-4 text-orange-400" />
                  <span>
                    Marcar Todas como Lidas
                    {scopedAdminNotifs.filter((n) => !isNotificationReadByUser(n, usuarioLogado)).length > 0
                      ? ` (${scopedAdminNotifs.filter((n) => !isNotificationReadByUser(n, usuarioLogado)).length})`
                      : ''}
                  </span>
                </button>

                {showConfirmDeleteAllNotifs ? (
                  <div className="bg-red-950/40 border border-red-500/30 p-3 rounded-xl space-y-2 text-left animate-fade-in">
                    <p className="text-xs text-red-300 font-semibold">Deseja realmente apagar TODAS as suas notificações? Esta ação não pode ser desfeita.</p>
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => setShowConfirmDeleteAllNotifs(false)}
                        className="px-3 py-1.5 text-xs bg-neutral-800 text-neutral-300 hover:text-white rounded-lg font-bold transition cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={() => {
                          deleteAllUserNotifications(
                            adminUserKey,
                            scopedAdminNotifs.map((n) => n.id)
                          );
                          setShowConfirmDeleteAllNotifs(false);
                          setNotifStateVersion((v) => v + 1);
                        }}
                        className="px-3 py-1.5 text-xs bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold shadow-lg transition cursor-pointer"
                      >
                        Sim, Apagar Todas
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowConfirmDeleteAllNotifs(true)}
                    className="w-full flex items-center justify-center gap-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Apagar Todas as Notificações</span>
                  </button>
                )}
              </div>
            )}

            <button
              onClick={() => {
                setShowAdminBellNotificationsModal(false);
                setConfirmDeleteNotifId(null);
                setShowConfirmDeleteAllNotifs(false);
                setShowConfirmMarkAllRead(false);
              }}
              className="mt-4 w-full bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white font-bold py-3 px-4 rounded-xl transition cursor-pointer"
            >
              Fechar Notificações
            </button>
          </div>

          {/* MODAL BONITO DE CONFIRMAÇÃO: MARCAR TODAS COMO LIDAS */}
          {showConfirmMarkAllRead && (
            <div className="fixed inset-0 z-[1200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-[#181818] border border-neutral-800 rounded-3xl p-6 max-w-sm w-full shadow-2xl relative text-center animate-scale-in">
                <button
                  type="button"
                  onClick={() => setShowConfirmMarkAllRead(false)}
                  className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer p-1 rounded-lg hover:bg-neutral-800/60"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="w-14 h-14 rounded-2xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400 mx-auto mb-4 shadow-inner">
                  <CheckCheck className="w-7 h-7 text-orange-400" />
                </div>

                <h3 className="text-base font-bold text-white mb-2">Marcar Todas como Lidas?</h3>
                <p className="text-xs text-neutral-300 leading-relaxed mb-6">
                  Deseja marcar todas as suas notificações como lidas? Todas as mensagens pendentes serão atualizadas simultaneamente.
                </p>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowConfirmMarkAllRead(false)}
                    className="flex-1 py-2.5 px-3 bg-neutral-800/90 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-xl font-bold text-xs transition cursor-pointer border border-neutral-700/60"
                  >
                    Não, Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (usuarioLogado) {
                        const unread = scopedAdminNotifs.filter((n) => !isNotificationReadByUser(n, usuarioLogado));
                        const unreadIds = unread.map((n) => n.id);
                        if (unreadIds.length > 0) {
                          let updated = [...notificacoes];
                          unreadIds.forEach((id) => {
                            updated = recordNotificationReceipt(updated, id, usuarioLogado, 'lido');
                          });
                          setNotificacoes(updated);
                          markUserNotifsAsRead(adminUserKey, unreadIds);
                          unreadIds.forEach((id) => {
                            markNotificationAsReadRemotely(id, usuarioLogado, 'lido').catch(() => {});
                          });
                          setNotifStateVersion((v) => v + 1);
                        }
                      }
                      setShowConfirmMarkAllRead(false);
                    }}
                    className="flex-1 py-2.5 px-3 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-orange-500/20 transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <CheckCheck className="w-4 h-4" />
                    <span>Sim, Marcar Todas</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL EDITAR PERFIL PESSOAL */}
      {showProfileModal && (() => {
        const userBirth = editDataNascimento || usuarioLogado?.dataNascimento || '';
        const profileUserAge = calculatePersonAge(userBirth);
        const isProfileUserMinor = profileUserAge < 18 && profileUserAge >= 0;
        const userCpfValue = editCpf || usuarioLogado?.cpf || '';
        const isProfileUserEditingWithProvisorio = userCpfValue.trim().toUpperCase().startsWith('INF-') || Boolean(usuarioLogado?.isCpfProvisorio);
        const isProfileUserMinorProvisorio = isProfileUserMinor && isProfileUserEditingWithProvisorio;

        const isPhoneEqual = Boolean(
          editWhatsapp && editContatoEmergenciaTelefone && editWhatsapp.replace(/\D/g, '') === editContatoEmergenciaTelefone.replace(/\D/g, '')
        );
        const showEmergencyError = !isProfileUserMinorProvisorio && isPhoneEqual;

        const isUserAdmin = Boolean(
          usuarioLogado?.tipo === 'admin' ||
          usuarioLogado?.id === 349 ||
          String(usuarioLogado?.id) === '349' ||
          usuarioLogado?.email === 'admin@admin.com' ||
          usuarioLogado?.nome?.toUpperCase().includes('YURI CRUZ') ||
          usuarioLogado?.nome?.toUpperCase().includes('ADMINISTRADOR')
        );
        const isEditingEditPassword = Boolean((editSenha || '').trim().length > 0 || (editConfirmarSenha || '').trim().length > 0);
        const isEditPasswordValid = (() => {
          if (!isEditingEditPassword) return true;
          const trimmedSenha = (editSenha || '').trim();
          const trimmedConfirm = (editConfirmarSenha || '').trim();
          if (!trimmedSenha || !trimmedConfirm) return false;
          if (trimmedSenha !== trimmedConfirm) return false;

          if (isUserAdmin) return trimmedSenha.length >= 3;

          if (trimmedSenha === '1234567') return false;

          const hasMinLength = trimmedSenha.length >= 8;
          const hasLetter = /[a-zA-Z]/.test(trimmedSenha);
          const hasNumber = /[0-9]/.test(trimmedSenha);
          return hasMinLength && hasLetter && hasNumber;
        })();

        return (
          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1150] flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-[#141414] rounded-3xl p-6 sm:p-8 max-w-2xl w-full border border-neutral-800 shadow-2xl relative my-auto max-h-[90vh] overflow-y-auto text-left animate-scale-in">
              <button
                onClick={() => setShowProfileModal(false)}
                className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-3 text-orange-500 mb-6 pb-2 border-b border-neutral-900">
                <UserIcon className="w-6 h-6" />
                <div>
                  <h2 className="text-xl font-bold text-white">Editar Cadastro Pessoal</h2>
                  <p className="text-xs text-neutral-400">
                    {usuarioLogado?.tipo === 'admin'
                      ? 'Alterações do Perfil de Administrador/Mestre Geral'
                      : 'Apenas dados autorizados podem ser editados'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveUserProfile} className="space-y-4 text-xs">
                {usuarioLogado?.tipo !== 'admin' && (
                  <div className="bg-neutral-900/60 p-3 rounded-xl border border-neutral-800 text-[11px] text-neutral-400 flex items-center gap-2">
                    <span>🔒 Nome Completo, CPF, Data de Nascimento, Faixa e Cargo são protegidos pela Administração.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Nome Completo</label>
                    <input
                      type="text"
                      required
                      disabled={usuarioLogado?.tipo !== 'admin'}
                      value={editNome}
                      onChange={(e) => setEditNome(e.target.value.toUpperCase())}
                      className={`w-full text-white border border-neutral-800 rounded-xl py-2.5 px-3 outline-none font-semibold uppercase ${
                        usuarioLogado?.tipo === 'admin'
                          ? 'bg-[#1a1a1a] focus:border-orange-500'
                          : 'bg-[#151515] text-neutral-400 cursor-not-allowed opacity-75'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">WhatsApp / Celular</label>
                    <input
                      type="text"
                      required
                      value={editWhatsapp}
                      onChange={(e) => {
                        const newPhone = maskPhone(e.target.value);
                        setEditWhatsapp(newPhone);
                        if (isProfileUserMinorProvisorio) {
                          setEditContatoEmergenciaTelefone(newPhone);
                        }
                      }}
                      placeholder="(98) 99999-9999"
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none font-mono ${
                        showEmergencyError ? 'border-red-500 bg-red-500/10' : 'border-neutral-800'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Email de Acesso {editNaoPossuiEmail ? '' : '*'}
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editNaoPossuiEmail}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditNaoPossuiEmail(checked);
                          if (checked) setEditEmail('');
                        }}
                        className="rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                      />
                      <span className="text-[10px] text-neutral-400 hover:text-neutral-200">Não possui e-mail</span>
                    </label>
                  </div>
                  <input
                    type="email"
                    disabled={editNaoPossuiEmail}
                    required={!editNaoPossuiEmail}
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder={editNaoPossuiEmail ? 'Sem e-mail próprio' : 'seuemail@exemplo.com'}
                    className={`w-full text-white border border-neutral-800 rounded-xl py-2.5 px-3 outline-none ${
                      editNaoPossuiEmail
                        ? 'bg-neutral-900/50 text-neutral-500 cursor-not-allowed border-neutral-800/60'
                        : 'bg-[#1a1a1a] focus:border-orange-500'
                    }`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Nova Senha de Acesso</label>
                      <span className="text-[9px] text-neutral-500 font-medium">Opcional</span>
                    </div>
                    <div className="relative">
                      <input
                        type={showEditSenha ? 'text' : 'password'}
                        value={editSenha}
                        onChange={(e) => setEditSenha(e.target.value)}
                        placeholder="Deixe em branco para não alterar"
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-3 pr-10 focus:border-orange-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditSenha(!showEditSenha)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition cursor-pointer"
                      >
                        {showEditSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Confirmar Nova Senha</label>
                      <span className="text-[9px] text-neutral-500 font-medium">Opcional</span>
                    </div>
                    <div className="relative">
                      <input
                        type={showEditConfirmarSenha ? 'text' : 'password'}
                        value={editConfirmarSenha}
                        onChange={(e) => setEditConfirmarSenha(e.target.value)}
                        placeholder="Confirme a nova senha (opcional)"
                        className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-3 pr-10 focus:border-orange-500 outline-none ${
                          editConfirmarSenha && editSenha !== editConfirmarSenha
                            ? 'border-red-500 focus:border-red-500'
                            : 'border-neutral-800'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditConfirmarSenha(!showEditConfirmarSenha)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition cursor-pointer"
                      >
                        {showEditConfirmarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {editConfirmarSenha && editSenha !== editConfirmarSenha && (
                      <span className="text-[10px] text-red-500 font-semibold block mt-1">Senhas não coincidem</span>
                    )}
                  </div>
                </div>

                {/* MEDIDOR DE FORÇA DA SENHA COM ENTROPIA E REQUISITOS (apenas quando preenchida) */}
                {editSenha.trim().length > 0 && (
                  <PasswordStrengthMeter password={editSenha} showRequirements={true} />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    {(() => {
                      const isUserAdmin = usuarioLogado?.tipo === 'admin' || usuarioLogado?.id === 349 || String(usuarioLogado?.id) === '349' || usuarioLogado?.email === 'admin@admin.com';
                      return (
                        <>
                          <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                            CPF {isUserAdmin && <span className="text-orange-400 font-normal lowercase">(identificador especial)</span>}
                          </label>
                          <input
                            type="text"
                            disabled={!isUserAdmin}
                            value={editCpf}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (isUserAdmin) {
                                setEditCpf(val.trim());
                              } else {
                                setEditCpf(maskCPF(val));
                              }
                            }}
                            placeholder={isUserAdmin ? '00000000000' : '000.000.000-00'}
                            className={`w-full text-white border border-neutral-800 rounded-xl py-2.5 px-3 outline-none font-mono ${
                              isUserAdmin
                                ? 'bg-[#1a1a1a] focus:border-orange-500'
                                : 'bg-[#151515] text-neutral-400 cursor-not-allowed opacity-75'
                            }`}
                          />
                        </>
                      );
                    })()}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Data de Nascimento</label>
                    <input
                      type="date"
                      disabled={usuarioLogado?.tipo !== 'admin'}
                      value={editDataNascimento}
                      onChange={(e) => setEditDataNascimento(e.target.value)}
                      className={`w-full text-white border border-neutral-800 rounded-xl py-2.5 px-3 outline-none ${
                        usuarioLogado?.tipo === 'admin'
                          ? 'bg-[#1a1a1a] focus:border-orange-500'
                          : 'bg-[#151515] text-neutral-400 cursor-not-allowed opacity-75'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Graduação (Faixa)</label>
                    <select
                      disabled={usuarioLogado?.tipo !== 'admin'}
                      value={editFaixa}
                      onChange={(e) => setEditFaixa(e.target.value)}
                      className={`w-full border border-neutral-800 rounded-xl py-2.5 px-3 outline-none ${
                        usuarioLogado?.tipo === 'admin'
                          ? 'bg-[#1a1a1a] text-white focus:border-orange-500 cursor-pointer'
                          : 'bg-[#151515] text-neutral-400 cursor-not-allowed opacity-75'
                      }`}
                    >
                      <option value="Faixa Branca">Faixa Branca</option>
                      <option value="Faixa Cinza">Faixa Cinza</option>
                      <option value="Faixa Amarela">Faixa Amarela</option>
                      <option value="Faixa Laranja">Faixa Laranja</option>
                      <option value="Faixa Verde">Faixa Verde</option>
                      <option value="Faixa Azul">Faixa Azul</option>
                      <option value="Faixa Roxa">Faixa Roxa</option>
                      <option value="Faixa Marrom">Faixa Marrom</option>
                      <option value="Faixa Preta">Faixa Preta</option>
                      <option value="Faixa Preta-Vermelha">Faixa Preta-Vermelha</option>
                      <option value="Faixa Vermelha-Branca">Faixa Vermelha-Branca</option>
                      <option value="Faixa Vermelha">Faixa Vermelha</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Endereço Residencial</label>
                    <input
                      type="text"
                      placeholder="Rua, número, bairro, cidade"
                      value={editEndereco}
                      onChange={(e) => setEditEndereco(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Tipo Sanguíneo</label>
                    <input
                      type="text"
                      placeholder="Ex: AB+, O-"
                      value={editTipoSangue}
                      onChange={(e) => setEditTipoSangue(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Alergias / Observações Médicas</label>
                  <input
                    type="text"
                    placeholder="Ex: Sem alergias"
                    value={editAlergico}
                    onChange={(e) => setEditAlergico(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Contato de Emergência (Nome) {isProfileUserMinor && !isProfileUserEditingWithProvisorio ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      placeholder="NOME DO CONTATO"
                      value={editContatoEmergenciaNome}
                      onChange={(e) => setEditContatoEmergenciaNome(e.target.value.toUpperCase())}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none uppercase font-semibold"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Contato de Emergência (Telefone) {isProfileUserMinor && !isProfileUserEditingWithProvisorio ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      placeholder="(98) 99999-9999"
                      value={editContatoEmergenciaTelefone}
                      onChange={(e) => {
                        const newPhone = maskPhone(e.target.value);
                        setEditContatoEmergenciaTelefone(newPhone);
                        if (isProfileUserMinorProvisorio) {
                          setEditWhatsapp(newPhone);
                        }
                      }}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none font-mono ${
                        showEmergencyError ? 'border-red-500 bg-red-500/10' : 'border-neutral-800'
                      }`}
                    />
                    {showEmergencyError && (
                      <p className="text-[11px] text-red-500 font-bold mt-1.5 bg-red-500/10 border border-red-500/30 p-2 rounded-lg leading-snug">
                        Atenção! O número de emergência não pode ser igual ao número do WhatsApp. Informe um contato de emergência diferente.
                      </p>
                    )}
                  </div>
                </div>

              <div className="space-y-1">
                <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Foto de Perfil</label>
                <div className="flex items-center justify-between gap-3 bg-[#1a1a1a] p-3 rounded-xl border border-neutral-800">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      id="btn-admin-avatar-cadastro"
                      onClick={() => setModalAdminFotoCadastroOpen(true)}
                      className="group relative w-12 h-12 rounded-full border-2 border-orange-500 bg-neutral-900 flex items-center justify-center shrink-0 shadow overflow-hidden cursor-pointer"
                      title="Clique para editar ou recortar a foto"
                    >
                      {editFotoBase64 ? (
                        <img src={editFotoBase64} alt="Avatar" className="w-full h-full object-cover group-hover:scale-105 transition duration-200" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[9px] text-neutral-400 font-bold uppercase">
                          Sem Foto
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                        <Camera className="w-4 h-4" />
                      </div>
                    </button>
                    <div>
                      <p className="text-xs font-bold text-white">
                        {editFotoBase64 ? 'Foto Selecionada' : 'Nenhuma Foto'}
                      </p>
                      <p className="text-[10px] text-neutral-400">
                        Recorte circular com zoom estilo Google Fotos
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {editFotoBase64 && (
                      <button
                        type="button"
                        id="btn-admin-remover-foto-cadastro"
                        onClick={() => setEditFotoBase64('')}
                        className="px-2.5 py-1.5 bg-neutral-850 hover:bg-neutral-800 border border-neutral-750 text-neutral-400 hover:text-red-400 rounded-xl text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                        title="Remover foto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Remover</span>
                      </button>
                    )}
                    <button
                      type="button"
                      id="btn-abrir-modal-admin-foto-cadastro"
                      onClick={() => setModalAdminFotoCadastroOpen(true)}
                      className="px-3.5 py-2 bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer shadow-md shadow-orange-500/15 active:scale-95"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{editFotoBase64 ? 'Editar / Trocar Foto' : 'Escolher Foto'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="px-5 py-3 border border-neutral-800 text-neutral-400 hover:text-white rounded-xl transition font-semibold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!isEditPasswordValid || showEmergencyError || isSavingProfile}
                  className={`font-extrabold text-xs py-3 px-6 rounded-xl transition shadow-lg flex items-center justify-center gap-2 ${
                    !isEditPasswordValid || showEmergencyError || isSavingProfile
                      ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed opacity-60 shadow-none'
                      : 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-orange-500/15 cursor-pointer active:scale-95'
                  }`}
                >
                  {isSavingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSavingProfile ? 'Salvando...' : 'Salvar Alterações do Perfil'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ); })()}

      {alertQueue.length > 0 && (() => {
        const currentAlert = alertQueue[0];
        const alertMsg = currentAlert?.message || '';
        const isFraudAlert = Boolean(alertMsg && (alertMsg.includes('COLA OU FRAUDE') || alertMsg.includes('VIOLAÇÃO DETECTADA') || alertMsg.includes('antifraude') || alertMsg.includes('Antifraude')));

        if (isFraudAlert) {
          return createPortal(
            <div className="fixed inset-0 bg-black/95 backdrop-blur-2xl z-[999999] flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in select-none">
              <div className="bg-gradient-to-b from-[#2a0707] via-[#160404] to-[#0d0202] border-2 border-red-500 rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-[0_0_120px_rgba(239,68,68,0.7)] relative text-left space-y-6 animate-scale-in">
                {/* Efeito Glow Sirene */}
                <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-32 bg-red-600/40 blur-3xl pointer-events-none rounded-full animate-pulse" />

                {/* Top Bar Militar de Segurança */}
                <div className="flex items-center justify-between border-b border-red-800/80 pb-3 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-3.5 w-3.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-80"></span>
                      <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-red-600 shadow-[0_0_10px_#ef4444]"></span>
                    </span>
                    <span className="text-[11px] font-black uppercase tracking-widest text-red-400 font-mono">
                      🚨 SISTEMA DE AUDITORIA & ANTIFRAUDE • ACBJJ PRO
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-bold bg-red-950 text-red-300 border border-red-700 px-3 py-1 rounded-full shadow-inner">
                    HORÁRIO: {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>

                {/* Cabeçalho de Impacto Visual */}
                <div className="flex items-start sm:items-center gap-4">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-red-600/40 to-red-950/80 border-2 border-red-500 flex items-center justify-center text-red-400 shrink-0 shadow-[0_0_30px_rgba(239,68,68,0.5)]">
                    <ShieldAlert className="w-10 h-10 sm:w-12 sm:h-12 animate-bounce text-red-400" />
                  </div>
                  <div className="space-y-1 text-left flex-1">
                    <div className="inline-block bg-red-600 text-white font-black text-[10px] uppercase px-2.5 py-0.5 rounded tracking-wider mb-0.5">
                      OCORRÊNCIA DISCIPLINAR CRÍTICA
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight leading-tight">
                      VIOLAÇÃO DE CONDUTA DETECTADA!
                    </h2>
                    <p className="text-xs sm:text-sm font-bold text-red-400 uppercase tracking-wide">
                      Tentativa de consulta externa ou saída da tela registrada
                    </p>
                  </div>
                </div>

                {/* Painel com Dados e Diagnóstico da Ocorrência */}
                <div className="bg-[#1b0505]/95 border border-red-700/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-inner">
                  <div className="flex items-center justify-between text-xs border-b border-red-900/60 pb-2.5">
                    <span className="text-neutral-400 font-semibold">Status da Avaliação:</span>
                    <span className="font-black text-red-400 uppercase tracking-tight flex items-center gap-1">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" /> Bloqueio e Encerramento Compulsório
                    </span>
                  </div>

                  {/* Motivo Detalhado */}
                  <div className="p-3 bg-red-950/80 border border-red-600/60 rounded-xl space-y-1 shadow-md">
                    <p className="text-red-300 font-extrabold flex items-center gap-1.5 text-xs uppercase tracking-wide">
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                      MOTIVO DO ACIONAMENTO DE SEGURANÇA:
                    </p>
                    <p className="text-[11.5px] text-neutral-200 leading-relaxed">
                      Você saiu do aplicativo, alternou de aba no navegador, minimizou a janela ou alterou o foco da tela durante a realização da prova oficial.
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-1 text-[11px] text-neutral-300">
                    <p className="font-bold text-white uppercase text-[10.5px]">Consequências Imediatas:</p>
                    <ul className="space-y-1.5 list-disc pl-4">
                      <li>
                        <strong className="text-white">Envio Compulsório:</strong> Todas as respostas preenchidas até o milissegundo da saída foram congeladas e encaminhadas diretamente para o painel de auditoria do seu Professor / Mestre.
                      </li>
                      <li>
                        <strong className="text-white">Questões Restantes:</strong> Ficaram automaticamente bloqueadas com a marcação <span className="text-red-400 font-bold">"Sem Resposta por Violação Antifraude"</span>.
                      </li>
                      <li>
                        <strong className="text-white">Registro em Prontuário:</strong> O log de data, hora e dados do evento de segurança foi anexado ao seu histórico.
                      </li>
                    </ul>
                  </div>
                </div>

                {/* Código de Honra */}
                <div className="bg-neutral-950/90 border border-neutral-800 rounded-xl p-3.5 text-center space-y-1">
                  <p className="text-[11px] font-black text-amber-400 uppercase tracking-widest flex items-center justify-center gap-1.5">
                    🥋 Código de Honra & Conduta no Jiu-Jitsu (Bushido)
                  </p>
                  <p className="text-[11px] text-neutral-300 italic leading-relaxed">
                    {getRandomHonorQuote()}
                  </p>
                </div>

                {/* Botão de Fechamento de Alto Impacto */}
                <button
                  type="button"
                  onClick={() => setAlertQueue((prev) => prev.slice(1))}
                  className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-red-600 via-red-700 to-orange-700 hover:from-red-500 hover:to-orange-600 text-white font-black text-sm uppercase tracking-widest shadow-2xl shadow-red-950/80 border border-red-400/60 hover:brightness-110 transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2.5"
                >
                  <CheckCircle className="w-5 h-5" />
                  <span>ESTOU CIENTE DA OCORRÊNCIA E DAS CONSEQUÊNCIAS</span>
                </button>
              </div>
            </div>,
            document.body
          );
        }

        return (
          <ArenaFeedbackModal
            item={currentAlert}
            onConfirm={() => {
              if (currentAlert.onConfirm) {
                try {
                  currentAlert.onConfirm();
                } catch (e) {
                  console.error(e);
                }
              }
              setAlertQueue((prev) => prev.slice(1));
            }}
            onCancel={() => {
              if (currentAlert.onCancel) {
                try {
                  currentAlert.onCancel();
                } catch (e) {
                  console.error(e);
                }
              }
              setAlertQueue((prev) => prev.slice(1));
            }}
            onClose={() => {
              if (currentAlert.onClose) {
                try {
                  currentAlert.onClose();
                } catch (e) {
                  console.error(e);
                }
              }
              setAlertQueue((prev) => prev.slice(1));
            }}
          />
        );
      })()}

      {showInternalAiCentral && (
        <AiCentralModal
          onClose={() => setShowInternalAiCentral(false)}
          currentUser={usuarioLogado}
        />
      )}

      {showGlobalSearchModal && usuarioLogado && (
        <GlobalSearchModal
          isOpen={showGlobalSearchModal}
          onClose={() => setShowGlobalSearchModal(false)}
          currentUser={usuarioLogado}
          alunos={alunos}
          professores={professores}
          turmas={turmas}
          contratosOficiais={contratosOficiais}
          aulasExperimentais={aulasExperimentais}
          studentDocuments={studentDocuments}
          operationalTasks={operationalTasks}
          customCalendarEvents={customCalendarEvents}
          confrontoCampeonatos={confrontoCampeonatos}
          onNavigateToTab={(tabKey, subTabKey) => {
            setActiveAdminTab(tabKey);
            if (subTabKey && tabKey === 'professores') {
              setProfessoresSubTab(subTabKey as any);
            }
          }}
        />
      )}

      {publicVerificationCode && (
        <PublicCardVerificationModal
          code={publicVerificationCode}
          onClose={() => {
            setPublicVerificationCode(null);
            if (typeof window !== 'undefined' && window.history) {
              window.history.replaceState({}, '', '/');
            }
          }}
          usuarios={usuarios}
          alunos={alunos}
          currentUser={usuarioLogado}
        />
      )}

      {/* MODAL EDITAR FOTO DE PERFIL - DASHBOARD ADMIN/PROFESSOR/INSTRUTOR */}
      <ModalEditarFotoPerfil
        isOpen={modalAdminFotoDashboardOpen}
        onClose={() => setModalAdminFotoDashboardOpen(false)}
        isLoadingPhoto={!isHydrated && !usuarioLogado?.fotoPerfil}
        currentPhoto={
          usuarioLogado?.fotoPerfil ||
          editFotoBase64 ||
          alunos.find((a) => (a.usuarioId != null && Number(a.usuarioId) === Number(usuarioLogado?.id)) || Number(a.id) === Number(usuarioLogado?.id) || (usuarioLogado?.tipo === 'admin' && Number(a.id) === MASTER_ADMIN_USER_ID))?.fotoPerfil ||
          (usuarioLogado?.tipo === 'admin' ? `/api/avatar/${MASTER_ADMIN_USER_ID}` : (usuarioLogado?.id ? `/api/avatar/${usuarioLogado.id}` : ''))
        }
        userName={usuarioLogado?.nome || 'Usuário'}
        onSave={handleSaveAdminDashboardPhoto}
        title="Atualizar Foto de Perfil"
        mode="dashboard"
      />

      {/* MODAL EDITAR FOTO DE PERFIL - CADASTRO PESSOAL ADMIN/PROFESSOR/INSTRUTOR */}
      <ModalEditarFotoPerfil
        isOpen={modalAdminFotoCadastroOpen}
        onClose={() => setModalAdminFotoCadastroOpen(false)}
        isLoadingPhoto={!isHydrated && !usuarioLogado?.fotoPerfil}
        currentPhoto={
          editFotoBase64 ||
          usuarioLogado?.fotoPerfil ||
          alunos.find((a) => (a.usuarioId != null && Number(a.usuarioId) === Number(usuarioLogado?.id)) || Number(a.id) === Number(usuarioLogado?.id) || (usuarioLogado?.tipo === 'admin' && Number(a.id) === MASTER_ADMIN_USER_ID))?.fotoPerfil ||
          (usuarioLogado?.tipo === 'admin' ? `/api/avatar/${MASTER_ADMIN_USER_ID}` : (usuarioLogado?.id ? `/api/avatar/${usuarioLogado.id}` : ''))
        }
        userName={usuarioLogado?.nome || 'Usuário'}
        onSave={handleSaveAdminCadastroPhoto}
        title="Foto de Perfil - Cadastro"
        mode="form"
      />
      {mostrarAvisoRecesso && recessoGlobalAtivoHoje && createPortal(
        <div className="fixed inset-0 z-[1000000] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6 animate-fade-in">
          <div className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-orange-500/30 bg-[#111315] shadow-[0_25px_100px_rgba(0,0,0,0.75)]">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-amber-400 to-orange-600" />
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/10 text-orange-400">
                  <CalendarDays className="h-7 w-7" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-orange-400">Comunicado oficial da administração</p>
                  <p className="mt-1 text-sm font-bold text-neutral-300">ARENA DO COMPETIDOR</p>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-2xl sm:text-3xl font-black leading-tight text-white">Estamos em período de recesso</h2>
                <div className="rounded-2xl border border-orange-500/20 bg-orange-500/[0.07] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Período do recesso</p>
                  <p className="mt-1 text-lg sm:text-xl font-extrabold text-orange-300">
                    {new Date(`${recessoGlobalAtivoHoje.data}T12:00:00`).toLocaleDateString('pt-BR')}
                    {' '}até{' '}
                    {new Date(`${String(recessoGlobalAtivoHoje.dataFim || recessoGlobalAtivoHoje.data)}T12:00:00`).toLocaleDateString('pt-BR')}
                  </p>
                </div>
                <p className="text-sm leading-relaxed text-neutral-300">
                  Durante esse período, a Arena do Competidor continuará disponível para consulta, mas as atividades acadêmicas ficarão temporariamente suspensas.
                </p>
                <div className="rounded-2xl border border-neutral-800 bg-neutral-900/80 p-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-white">O que fica suspenso?</p>
                  <ul className="mt-2 space-y-2 text-xs leading-relaxed text-neutral-300">
                    <li>• Registros de presença e check-in de alunos, professores e instrutores.</li>
                    <li>• Geração e contabilização automática de faltas e justificativas.</li>
                    <li>• Percentuais de frequência e indicadores acadêmicos ligados às aulas.</li>
                    <li>• Pontuação e demais atualizações que dependam da presença durante o recesso.</li>
                  </ul>
                </div>
                <p className="text-xs leading-relaxed text-neutral-400">
                  Nenhuma presença ou falta será computada nas datas acima. A rotina normal será retomada após o último dia do recesso.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setRecessoAvisoConfirmadoKey(recessoAvisoKey)}
                className="w-full rounded-2xl border border-orange-400/40 bg-gradient-to-r from-orange-600 to-orange-500 px-6 py-4 text-sm font-black uppercase tracking-wider text-white shadow-lg shadow-orange-950/40 transition hover:brightness-110 active:scale-[0.99] cursor-pointer"
              >
                Entendido, compreendido
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {arenaPublicStreamId && (
        <ArenaPublicLivePage
          streamId={arenaPublicStreamId}
          token={usuarioLogado?.token || null}
          userName={usuarioLogado?.nome}
          isAdmin={usuarioLogado?.tipo === 'admin'}
        />
      )}
    </div>
  );
}
