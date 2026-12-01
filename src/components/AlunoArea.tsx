import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Student, User, SentExam, NewsItem, VideoItem, CertificateItem, Notification, TrainingSchedule, CheckinRequest, PublicidadeItem, JustificativaFalta, LiveStreamItem, ClassUnit, isAdultPerson, OfficialContract, ContractAcceptanceRecord, StudentDocumentItem, CategoriaDocumentoAluno, getRandomHonorQuote, AulaCancelada } from '../types';
import { checkWeeklyClassCancellation, isClassOccurrenceAttendanceRequired, getCancelledClassesForStudent, StudentCancelledClassItem } from '../utils/aulasCanceladasUtils';
import { Home, ClipboardList, Trophy, Calendar, CalendarClock, Gift, Newspaper, PlayCircle, FileText, Bell, Award, Flame, Download, ArrowRight, CheckCircle, CheckCircle2, CheckCheck, XCircle, Menu, X, Shield, ShieldCheck, ShieldAlert, ChevronLeft, ChevronRight, Image as ImageIcon, Eye, EyeOff, AlertTriangle, User as UserIcon, Wallet, Ticket, Trash2, ScanLine, Clock, Zap, RotateCcw, Filter, UserCheck, BadgeCheck, Loader2, MapPin, CalendarX, Camera, Lock, BookOpen, Play, Sparkles } from 'lucide-react';
import PublicidadeCarousel from './PublicidadeCarousel';
import CarteirinhaCard from './CarteirinhaCard';
import VideosPane from './VideosPane';
import CertificadosPane from './CertificadosPane';
import GamificacaoPane from './GamificacaoPane';
import MeusDocumentosAlunoPane from './MeusDocumentosAlunoPane';
import CalendarioCompletoPane from './CalendarioCompletoPane';
import ModalAulaCancelada from './ModalAulaCancelada';
import ModalEditarFotoPerfil from './ModalEditarFotoPerfil';
import { ModalJustificativaPendente, PendingAbsenceItem } from './ModalJustificativaPendente';
import { calculateGamificationProfile, OfficialLedgerBalances } from '../utils/gamificationEngine';
import { getCarteirinhaConfig, getUserCarteirinhaData, getUserCredential, formatFaixaDisplay } from '../utils/carteirinhaUtils';
import {
  getStudentClassesForToday,
  getSaoPauloDateInfo,
  parseScheduleDayIndices,
  validateStudentCheckinWindow,
  getAbsenceDeadlineInfo,
  MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA,
  MOTIVO_FALTA_IGNORADA_ALUNO,
} from '../utils/scheduleUtils';
import { getCurrentUserPosition, validateLocationProximity, fetchActiveCheckinLocations } from '../utils/geoUtils';
import { maskPhone, formatDateBR } from '../utils/formatters';
import { processAndResizeUploadedImage } from '../utils/imageUtils';
import {
  getUserScopedNotifications,
  getUserUnreadCount,
  markUserNotifsAsRead,
  deleteUserNotification,
  deleteAllUserNotifications,
  getUserKey,
  getPendingWelcomeMessagesForUser,
  getPendingPersistentNoticesForUser,
  recordNotificationReceipt,
  isNotificationReadByUser,
  markNotificationAsReadRemotely,
} from '../utils/notificationUtils';
import { isAlunoOperacional, getStudentAssignedTurmas, normalizeText, getStudentEffectiveCutoffDate, SYSTEM_LAUNCH_DATE, findCanonicalStudentForUser } from '../utils/operationalEligibility';
import { formatProfessorDisplayName, getTurmaOperationalResponsible, cleanProfessorBaseName } from '../utils/professorUtils';
import { isExamExpired, getExamDateRange, applyExpiredExamZeroGrades, getExamDeadlineMs, getExamReleaseStatus, getExamReleaseMs, isExamScheduled, isExamAssignedToStudent } from '../utils/examUtils';
import { useServerNow, getServerNow } from '../hooks/useServerClock';
import { ExamCountdown, ScheduledReleaseCountdown } from './avaliacoes/ExamCountdown';
import { getAuthHeaders } from '../utils/authHeaders';
import { FrequencyCalendar, MONTH_NAMES_PTBR } from './FrequencyCalendar';
import PasswordStrengthMeter from './PasswordStrengthMeter';

export function formatDiasSemana(diasStr: string): string {
  if (!diasStr) return '';
  const dias = diasStr.split(', ');
  const formattedDays = dias.map(d => d.replace('-feira', ''));
  if (formattedDays.length === 1) return diasStr; // Keep full name if only 1 day, e.g. "Segunda-feira"
  const lastDay = formattedDays[formattedDays.length - 1];
  const otherDays = formattedDays.slice(0, -1);
  return `${otherDays.join(', ')} e ${lastDay}`;
}


const getSharedRankFreq = (index: number, list: Student[]) => {
  if (index === 0) return 1;
  let rank = 1;
  for (let i = 1; i <= index; i++) {
    const prevVal = list[i-1]?.checkins?.length || 0;
    const currVal = list[i]?.checkins?.length || 0;
    if (currVal < prevVal) {
      rank = i + 1;
    }
  }
  return rank;
};

interface AlunoAreaProps {
  user: User;
  alunos: Student[];
  provasEnviadas: SentExam[];
  noticias: NewsItem[];
  videos: VideoItem[];
  certificados: CertificateItem[];
  notificacoes: Notification[];
  carouselFotos: string[];
  carouselPaginas?: string[];
  onSolicitarCheckin: () => void;
  onSubmitProvaRespostas: (provaId: number, respostas: { [questionIndex: number]: string }, isAntifraude?: boolean) => Promise<boolean> | boolean | void;
  onRefreshExamOnRelease?: (examId: number) => Promise<SentExam | null | void> | void;
  onOpenParabensModal: (alunoId: number) => void;
  trainingSchedules?: TrainingSchedule[];
  checkinsPendentes: CheckinRequest[];
  checkinsConfirmados: CheckinRequest[];
  themeClasses?: any;
  publicidades?: PublicidadeItem[];
  justificativasFaltas?: JustificativaFalta[];
  onAddJustificativa?: (
    alunoId: number,
    alunoNome: string,
    data: string,
    motivo: string,
    turma?: string,
    horario?: string,
    professorNome?: string,
    status?: 'pendente' | 'aprovada' | 'rejeitada'
  ) => Promise<boolean> | boolean | void;
  onSaveProfile?: (updatedUser: User) => void;
  usuarios?: User[];
  publicidadePosicao?: 'topo' | 'meio' | 'fim';
  onOpenAiCentral?: () => void;
  liveStreams?: LiveStreamItem[];
  onUpdateLiveStreams?: (streams: LiveStreamItem[]) => void;
  turmas?: ClassUnit[];
  aulasCanceladas?: AulaCancelada[];
  confrontoCampeonatos?: any[];
  onAddNotification?: (texto: string, para: string) => void;
  onAtualizarNotificacao?: (notif: Notification) => void;
  onRemoverNotificacao?: (id: string) => void;
  onRemoverVariasNotificacoes?: (ids: string[]) => void;
  contratosOficiais?: OfficialContract[];
  aceitesContratos?: ContractAcceptanceRecord[];
  studentDocuments?: StudentDocumentItem[];
  onSaveDocument?: (doc: StudentDocumentItem) => void;
  onDeleteDocument?: (id: string) => void;
  onApproveDocument?: (docId: string, aprovadoPor: string) => void;
  onRejectDocument?: (docId: string, motivo: string) => void;
  onRequestDocument?: (alunoId: number, tipoDoc: string, categoria: CategoriaDocumentoAluno, obrigatorio: boolean, instrucoes?: string, dataLimite?: string) => void;
  onRegistrarCliquePublicidade?: (id: string, pagina: string) => void;
  onRegistrarVisualizacaoPublicidade?: (id: string) => void;
  onRegisterAcceptance?: (record: Omit<ContractAcceptanceRecord, 'id'>) => void;
  onLogout?: () => void;
  onPendingAbsenceBlockChange?: (blocked: boolean) => void;
}

export default function AlunoArea({
  user,
  alunos,
  provasEnviadas,
  noticias,
  videos,
  certificados,
  contratosOficiais = [],
  aceitesContratos = [],
  studentDocuments = [],
  onSaveDocument = () => {},
  onDeleteDocument,
  onApproveDocument,
  onRejectDocument,
  onRequestDocument,
  notificacoes,
  carouselFotos,
  carouselPaginas = ['inicio'],
  onSolicitarCheckin,
  onSubmitProvaRespostas,
  onOpenParabensModal,
  trainingSchedules = [],
  checkinsPendentes = [],
  checkinsConfirmados = [],
  themeClasses,
  publicidades = [],
  justificativasFaltas = [],
  onAddJustificativa,
  onSaveProfile,
  usuarios = [],
  publicidadePosicao = 'topo',
  onOpenAiCentral,
  liveStreams = [],
  onUpdateLiveStreams,
  turmas = [],
  aulasCanceladas = [],
  confrontoCampeonatos = [],
  onAddNotification,
  onAtualizarNotificacao,
  onRemoverNotificacao,
  onRemoverVariasNotificacoes,
  onRegistrarCliquePublicidade,
  onRegistrarVisualizacaoPublicidade,
  onRegisterAcceptance,
  onLogout,
  onPendingAbsenceBlockChange,
  onRefreshExamOnRelease,
}: AlunoAreaProps) {
  const serverNow = useServerNow();
  const requestedUnlockExamIdsRef = React.useRef<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'inicio' | 'calendario' | 'documentos' | 'provas' | 'competicao' | 'gamificacao' | 'rankingPresenca' | 'aniversariantes' | 'noticias' | 'videos' | 'certificados' | 'notificacoes' | 'cadastro' | 'carteira' | 'historicoPresencas'>('inicio');
  const [minhasPresencas, setMinhasPresencas] = useState<any[]>([]);
  const [presencaPeriodFilter, setPresencaPeriodFilter] = useState<'todos' | '7dias' | '30dias'>('todos');
  const [presencaTurmaFilter, setPresencaTurmaFilter] = useState<string>('todas');
  const [presencaStatusFilter, setPresencaStatusFilter] = useState<'todos' | 'confirmada' | 'pendente' | 'rejeitada' | 'apenas_faltas'>('todos');
  const [showFaltas, setShowFaltas] = useState<boolean>(true);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showBellNotificationsModal, setShowBellNotificationsModal] = useState(false);
  const [showNoClassAlertModal, setShowNoClassAlertModal] = useState(false);
  const [showCheckinBlockedModal, setShowCheckinBlockedModal] = useState(false);
  const [showCheckinExpiredModal, setShowCheckinExpiredModal] = useState(false);
  const [blockedModalDetails, setBlockedModalDetails] = useState<{ earliestTime: string; windowStartTime: string; windowEndTime?: string; userClickedTime: string } | null>(null);
  const [expiredModalDetails, setExpiredModalDetails] = useState<{ classTime: string; windowEndTime: string; userClickedTime: string } | null>(null);

  const [notifStateVersion, setNotifStateVersion] = useState(0);
  const [confirmDeleteNotifId, setConfirmDeleteNotifId] = useState<string | null>(null);
  const [showConfirmDeleteAllNotifs, setShowConfirmDeleteAllNotifs] = useState(false);
  const [showConfirmMarkAllRead, setShowConfirmMarkAllRead] = useState(false);

  const studentUserKey = getUserKey(user);
  const personalNotifications = getUserScopedNotifications(notificacoes, user, false, alunos);
  const unreadCount = getUserUnreadCount(notificacoes, user, alunos);

  // Pending welcome message for first-time or unread welcome
  const pendingWelcomeList = useMemo(() => {
    return getPendingWelcomeMessagesForUser(notificacoes, user, alunos);
  }, [notificacoes, user, alunos, notifStateVersion]);

  const [activeWelcomeModal, setActiveWelcomeModal] = useState<Notification | null>(null);

  useEffect(() => {
    if (pendingWelcomeList.length > 0 && !activeWelcomeModal) {
      setActiveWelcomeModal(pendingWelcomeList[0]);
    }
  }, [pendingWelcomeList]);

  const handleDismissWelcomeModal = (welcomeNotif: Notification) => {
    recordNotificationReceipt(notificacoes, welcomeNotif.id, user, 'lido');
    markUserNotifsAsRead(studentUserKey, [welcomeNotif.id]);
    if (onAtualizarNotificacao) {
      const updated = notificacoes.find((n) => n.id === welcomeNotif.id);
      if (updated) onAtualizarNotificacao(updated);
    }
    if (user && !user.primeiroLoginRealizado) {
      const updatedUser: User = {
        ...user,
        primeiroLoginRealizado: true,
        dataPrimeiroLogin: user.dataPrimeiroLogin || new Date().toISOString(),
      };
      if (onSaveProfile) onSaveProfile(updatedUser);
    }
    setActiveWelcomeModal(null);
    setNotifStateVersion((v) => v + 1);
  };

  // Active student matching the logged in user with robust fallback
  const currentStudent: Student = useMemo(() => {
    const foundStudent = findCanonicalStudentForUser(user, alunos);
    return foundStudent
      ? {
          ...foundStudent,
          checkins: Array.isArray(foundStudent.checkins) ? foundStudent.checkins : [],
          turmaIds: Array.isArray(foundStudent.turmaIds) ? foundStudent.turmaIds : [],
          turmas: Array.isArray(foundStudent.turmas) ? foundStudent.turmas : [],
          historicoProvas: Array.isArray(foundStudent.historicoProvas) ? foundStudent.historicoProvas : [],
          historicoGraduacoes: Array.isArray(foundStudent.historicoGraduacoes) ? foundStudent.historicoGraduacoes : [],
        }
      : {
          id: user.id || 0,
          usuarioId: user.id || null,
          nome: user.nome || 'Aluno',
          email: user.email || '',
          whatsapp: user.whatsapp || '',
          faixa: user.faixa || 'Faixa Branca',
          graus: 0,
          checkins: [],
          turmaIds: Array.isArray(user.turmaIds) ? user.turmaIds : [],
          turmas: Array.isArray(user.turmas) ? user.turmas : [],
          pontosCompeticao: 0,
          notaAvaliacao: null,
          mediaGeral: 10,
          medalhasOuro: 0,
          medalhasPrata: 0,
          medalhasBronze: 0,
          ativo: true,
          idade: 20,
          dataNascimento: user.dataNascimento || '',
          cpf: user.cpf || '',
          endereco: user.endereco || '',
          tipoSangue: user.tipoSangue || 'A+',
          alergico: user.alergico || 'Não',
          contatoEmergenciaNome: user.contatoEmergenciaNome || '',
          contatoEmergenciaTelefone: user.contatoEmergenciaTelefone || '',
          fotoPerfil: user.fotoPerfil || '',
          professorResponsavelNome: user.professorResponsavelNome || '',
          dataInicioTreino: user.dataInicioTreino || '',
          historicoProvas: [],
          historicoGraduacoes: [],
        };
  }, [user, alunos]);

  // Cancelled classes modal for today's classes
  const [showAulaCanceladaModal, setShowAulaCanceladaModal] = useState(false);
  const [activeCancelledClassesToday, setActiveCancelledClassesToday] = useState<StudentCancelledClassItem[]>([]);

  useEffect(() => {
    if (!currentStudent && !user) return;
    const spInfo = getSaoPauloDateInfo();
    const todayStr = spInfo.dateStr;
    const studentCancelled = getCancelledClassesForStudent(
      currentStudent,
      user,
      turmas,
      trainingSchedules,
      todayStr,
      aulasCanceladas
    );

    setActiveCancelledClassesToday(studentCancelled);

    if (studentCancelled.length > 0) {
      const studentKey = String(user?.id || currentStudent?.id || 'unknown');
      const sessionKey = `acbjj_cancel_modal_seen_${studentKey}_${todayStr}`;
      try {
        const alreadySeenThisSession = sessionStorage.getItem(sessionKey);
        if (!alreadySeenThisSession) {
          setShowAulaCanceladaModal(true);
        }
      } catch {
        setShowAulaCanceladaModal(true);
      }
    }
  }, [currentStudent, user, turmas, trainingSchedules, aulasCanceladas]);

  const handleCloseAulaCanceladaModal = () => {
    setShowAulaCanceladaModal(false);
    const spInfo = getSaoPauloDateInfo();
    const todayStr = spInfo.dateStr;
    const studentKey = String(user?.id || currentStudent?.id || 'unknown');
    const sessionKey = `acbjj_cancel_modal_seen_${studentKey}_${todayStr}`;
    try {
      sessionStorage.setItem(sessionKey, '1');
    } catch (e) {
      console.warn('Erro ao salvar flag de modal de aula cancelada na sessão:', e);
    }
  };

  useEffect(() => {
    const fetchMinhasPresencas = async () => {
      try {
        const res = await fetch(`/api/cloudsql/presencas?limit=500`);
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.presencas)) {
            const activeCred = currentStudent
              ? getUserCredential('student', currentStudent.id, null, currentStudent)
              : getUserCredential('user', user.id, user, null);
            const activeAuthCode = (activeCred?.authCode || activeCred?.credentialId || '').toUpperCase();
            const activeCredId = (activeCred?.credentialId || '').toUpperCase();

            const targetStudentId = currentStudent?.id ? String(currentStudent.id) : '';
            const targetUserId = user?.id ? String(user.id) : '';
            const targetUserUid = user?.uid ? String(user.uid) : '';
            const targetNomeClean = normalizeText(user?.nome || currentStudent?.nome || '');
            const targetCpfClean = (user?.cpf || currentStudent?.cpf || '').replace(/\D/g, '');
            const isCpfValid = targetCpfClean.length === 11 && !/^(\d)\1{10}$/.test(targetCpfClean);
            const targetFaixa = (currentStudent?.faixa || user?.faixa || '').toLowerCase();

            const filtered = json.presencas.filter((p: any) => {
              const pCode = (p.carteirinhaCode || p.authCode || p.credentialId || p.rawCode || '').toUpperCase();
              const pFaixa = (p.faixaCargo || '').toLowerCase();
              const pNomeClean = normalizeText(p.nome || p.userNome || '');
              const pCpfClean = (p.cpf || '').replace(/\D/g, '');
              const pStudentId = p.alunoId !== undefined && p.alunoId !== null ? String(p.alunoId) : '';
              const pUserId = p.userId !== undefined && p.userId !== null ? String(p.userId) : '';
              const pUid = p.uid !== undefined && p.uid !== null ? String(p.uid) : '';

              // Explicitly ignore known legacy residual test codes and mismatched ghost records
              if (pCode === 'ACBJJ-TU81-IT5W' || pFaixa.includes('vermelha-branca')) {
                if (!targetFaixa.includes('vermelha-branca')) return false;
              }

              // 1. Must match at least one account identifier
              const idMatches = (
                (targetStudentId && pStudentId && pStudentId === targetStudentId) ||
                (targetUserId && pUserId && pUserId === targetUserId) ||
                (targetUserUid && pUid && pUid === targetUserUid)
              );

              const cpfMatches = isCpfValid && pCpfClean === targetCpfClean;

              if (!idMatches && !cpfMatches) {
                return false;
              }

              // 2. Anti-Ghost / Anti-Inheritance name verification
              if (pNomeClean && targetNomeClean) {
                const pFirst = pNomeClean.split(' ')[0];
                const targetFirst = targetNomeClean.split(' ')[0];
                if (pFirst && targetFirst && pFirst !== targetFirst && !targetNomeClean.includes(pFirst) && !pNomeClean.includes(targetFirst)) {
                  return false;
                }
              }

              // 3. Credential validation: if a foreign credential code exists on this record that contradicts the active card, reject
              if (pCode && activeAuthCode && pCode !== activeAuthCode && pCode !== activeCredId) {
                if (pFaixa && targetFaixa && pFaixa !== targetFaixa && !pFaixa.includes(targetFaixa) && !targetFaixa.includes(pFaixa)) {
                  return false;
                }
              }

              return true;
            });
            setMinhasPresencas(filtered);
          }
        }
      } catch (e) {}
    };

    fetchMinhasPresencas();

    const handleSyncEvent = () => {
      fetchMinhasPresencas();
    };

    window.addEventListener('arena_firestore_sync', handleSyncEvent);
    window.addEventListener('storage', handleSyncEvent);

    return () => {
      window.removeEventListener('arena_firestore_sync', handleSyncEvent);
      window.removeEventListener('storage', handleSyncEvent);
    };
  }, [activeTab, user.id, user.cpf, currentStudent?.id]);

  
  // PDF Viewer states
  const [pdfViewerUrl, setPdfViewerUrl] = useState<string | null>(null);
  const [pdfViewerTitle, setPdfViewerTitle] = useState<string>('');

  const [currentSlide, setCurrentSlide] = useState(0);

  // Resolved turmas strictly assigned to current student
  const assignedTurmasData = useMemo(() => {
    return getStudentAssignedTurmas(currentStudent, user, turmas || []);
  }, [currentStudent, user, turmas]);

  // Schedules strictly belonging to student's assigned turmas
  const studentSchedules = useMemo(() => {
    if (!assignedTurmasData || (assignedTurmasData.turmaIds.length === 0 && assignedTurmasData.turmaNames.length === 0)) {
      return [];
    }
    const allowedIds = new Set(assignedTurmasData.turmaIds.map((id) => String(id).trim().toLowerCase()));
    const allowedNames = new Set(assignedTurmasData.turmaNames.map((n) => normalizeText(n)));

    return (trainingSchedules || []).filter((item) => {
      if (!item) return false;
      const schTurmaId = String((item as any).turmaId || item.id || '').trim().toLowerCase();
      const schTurmaNome = String(item.nomeTurma || (item as any).disciplina || (item as any).nome || '').trim();
      const schTurmaNomeNorm = normalizeText(schTurmaNome);

      if (schTurmaId && allowedIds.has(schTurmaId)) return true;
      if (schTurmaNome && (allowedNames.has(schTurmaNomeNorm) || Array.from(allowedNames).some((n: string) => schTurmaNomeNorm.includes(n) || n.includes(schTurmaNomeNorm)))) return true;

      const linkedTurma = turmas?.find(
        (t) =>
          String(t.id).trim().toLowerCase() === schTurmaId ||
          (t.nome && schTurmaNome && normalizeText(t.nome) === schTurmaNomeNorm)
      );
      if (linkedTurma) {
        const lId = String(linkedTurma.id).trim().toLowerCase();
        const lNomeNorm = normalizeText(linkedTurma.nome || '');
        if (allowedIds.has(lId) || allowedNames.has(lNomeNorm)) return true;
      }
      return false;
    });
  }, [assignedTurmasData, trainingSchedules, turmas]);

  // Helper to format professor / instrutor names cleanly
  const formatProfName = (pName?: string) => {
    if (!pName || pName.trim() === '') return '';
    let clean = pName.trim();
    return formatProfessorDisplayName(clean, '').toUpperCase();
  };

  // Helper to check if a specific day is an eligible class day for the current student
  const isStudentClassDay = React.useCallback(
    (targetDate: Date) => {
      if (!currentStudent) return { hasClass: false, isCancelled: false, attendanceRequired: false, turmaName: '', horario: '', professor: '', motivoCancelamento: '' };

      const dSpInfo = getSaoPauloDateInfo(targetDate);
      const dateStr = dSpInfo.dateStr;
      const dayName = dSpInfo.dayName;
      const dayOfWeek = dSpInfo.dayOfWeek;

      // 1. Direct days configured on student record (e.g. "Segunda, Quarta e Sexta")
      const directDays =
        (currentStudent as any).diasAula ||
        (currentStudent as any).dias ||
        (currentStudent as any).diaSemana ||
        (currentStudent as any).diasTreino ||
        (user as any)?.diasAula ||
        (user as any)?.diasTreino;

      if (directDays) {
        const parsedIndices = parseScheduleDayIndices(directDays);
        if (
          parsedIndices.has(dayOfWeek) ||
          String(directDays).toLowerCase().includes(dayName.toLowerCase().replace('-feira', ''))
        ) {
          const turmaId = currentStudent.turmaId || (currentStudent as any).turma_id;
          const turmaName = currentStudent.turma || 'Turma Cadastrada';
          const horario = (currentStudent as any).horario || 'Horário Oficial';
          const prof = currentStudent.professorResponsavelNome || '';

          const cancelCheck = isClassOccurrenceAttendanceRequired({
            turmaId,
            turmaNome: turmaName,
            date: dateStr,
            horario,
            professorNome: prof,
            aulasCanceladasList: aulasCanceladas,
            hasClass: true,
          });

          return {
            hasClass: true,
            isCancelled: cancelCheck.isCancelled,
            attendanceRequired: cancelCheck.attendanceRequired,
            cancelInfo: cancelCheck.cancelInfo,
            turmaName,
            horario,
            professor: prof,
            motivoCancelamento: cancelCheck.motivoCancelamento,
          };
        }
      }

      // If no turma is associated with the student, they do not have unassigned mandatory class days
      if (!assignedTurmasData || (assignedTurmasData.turmaIds.length === 0 && assignedTurmasData.turmaNames.length === 0)) {
        return { hasClass: false, isCancelled: false, attendanceRequired: false, turmaName: '', horario: '', professor: '', motivoCancelamento: '' };
      }

      // 2. Match against student's schedules
      for (const sched of studentSchedules) {
        if (!sched || sched.status === 'cancelado') continue;
        const schedDayIndices = parseScheduleDayIndices(sched.diaSemana);
        const dayMatches =
          schedDayIndices.has(dayOfWeek) || (sched.diaSemana && sched.diaSemana.includes(dayName));
        if (!dayMatches) continue;

        const schedTurmaId = String((sched as any).turmaId || sched.nomeTurma || '').trim().toLowerCase();
        const schedTurmaName = String(sched.nomeTurma || (sched as any).disciplina || '').trim();

        const linkedTurma = turmas?.find(
          (t) =>
            (t && t.id && String(t.id).trim().toLowerCase() === schedTurmaId) ||
            (t && t.nome && schedTurmaName && normalizeText(t.nome) === normalizeText(schedTurmaName))
        );
        const resolvedInstrutor = sched.instrutorNome || (sched as any).instrutor || (sched as any).instrutorResponsavelNome || linkedTurma?.instrutorNome || linkedTurma?.instrutorResponsavelNome || '';
        const resolvedProf = sched.professorNome || (sched as any).professor || (sched as any).professorResponsavelNome || linkedTurma?.professorNome || linkedTurma?.professorResponsavelNome || currentStudent.professorResponsavelNome || '';
        const finalProf = resolvedInstrutor ? (resolvedInstrutor.toUpperCase().startsWith('INSTRUTOR') ? resolvedInstrutor.toUpperCase() : `INSTRUTOR ${resolvedInstrutor.toUpperCase()}`) : (resolvedProf || '');

        const cancelCheck = isClassOccurrenceAttendanceRequired({
          turmaId: schedTurmaId || linkedTurma?.id,
          turmaNome: schedTurmaName || linkedTurma?.nome,
          date: dateStr,
          horario: sched.horario,
          professorNome: finalProf,
          aulasCanceladasList: aulasCanceladas,
          hasClass: true,
        });

        return {
          hasClass: true,
          isCancelled: cancelCheck.isCancelled,
          attendanceRequired: cancelCheck.attendanceRequired,
          cancelInfo: cancelCheck.cancelInfo,
          turmaName: sched.nomeTurma || currentStudent.turma || 'Turma Cadastrada',
          horario: sched.horario || 'Horário Oficial',
          professor: finalProf,
          motivoCancelamento: cancelCheck.motivoCancelamento,
        };
      }

      // 3. Match against student's assigned turmas directly
      for (const t of assignedTurmasData.turmas) {
        if (!t || t.status === 'cancelado' || (t as any).status === 'inativa') continue;
        const tDayIndices = parseScheduleDayIndices(t.diaSemana || (t as any).dias);
        const dayMatches = tDayIndices.has(dayOfWeek) || (t.diaSemana && t.diaSemana.includes(dayName));
        if (!dayMatches) continue;

        const resolvedInstrutor = t.instrutorNome || t.instrutorResponsavelNome || (t as any).instrutor || '';
        const resolvedProf = t.professorNome || (t as any).professor || currentStudent.professorResponsavelNome || '';
        const finalProf = resolvedInstrutor ? (resolvedInstrutor.toUpperCase().startsWith('INSTRUTOR') ? resolvedInstrutor.toUpperCase() : `INSTRUTOR ${resolvedInstrutor.toUpperCase()}`) : (resolvedProf || '');

        const cancelCheck = isClassOccurrenceAttendanceRequired({
          turmaId: t.id,
          turmaNome: t.nome,
          date: dateStr,
          horario: t.horario,
          professorNome: finalProf,
          aulasCanceladasList: aulasCanceladas,
          hasClass: true,
        });

        return {
          hasClass: true,
          isCancelled: cancelCheck.isCancelled,
          attendanceRequired: cancelCheck.attendanceRequired,
          cancelInfo: cancelCheck.cancelInfo,
          turmaName: t.nome || currentStudent.turma || 'Turma Cadastrada',
          horario: t.horario || 'Horário Oficial',
          professor: finalProf,
          motivoCancelamento: cancelCheck.motivoCancelamento,
        };
      }

      return { hasClass: false, isCancelled: false, attendanceRequired: false, turmaName: '', horario: '', professor: '', motivoCancelamento: '' };
    },
    [currentStudent, user, assignedTurmasData, studentSchedules, turmas, aulasCanceladas]
  );

  // Identify all past unconfirmed class dates for current student (Pending Absences)
  const allUnconfirmedAbsenceDates = React.useMemo(() => {
    if (!currentStudent) return [];

    const dates: PendingAbsenceItem[] = [];
    const spInfo = getSaoPauloDateInfo();
    const todayStr = spInfo.dateStr;
    const [tYear, tMonth, tDay] = todayStr.split('-').map(Number);
    const baseToday = new Date(tYear, tMonth - 1, tDay, 12, 0, 0);

    // Data de corte oficial no sistema - faltas e pendências contam ESTRITAMENTE a partir dessa data (nunca antes do lançamento ou do cadastro)
    const effectiveApprovalDate = getStudentEffectiveCutoffDate(currentStudent, user);

    // Search past dates up to 30 days back (yesterday back to 30 days ago), but never earlier than effective approval date
    for (let i = 30; i >= 1; i--) {
      const d = new Date(baseToday);
      d.setDate(baseToday.getDate() - i);
      const dSpInfo = getSaoPauloDateInfo(d);
      const dateStr = dSpInfo.dateStr;

      // Skip dates prior to effective account approval/creation date
      if (dateStr < effectiveApprovalDate) {
        continue;
      }

      // Check if student had class on this day (scoped strictly to student's own turma)
      const classCheck = isStudentClassDay(d);

      if (classCheck.hasClass && !classCheck.isCancelled && classCheck.attendanceRequired) {
        const hasCheckin =
          (currentStudent.checkins || []).includes(dateStr) ||
          checkinsConfirmados.some(
            (c) =>
              (String(c.alunoId) === String(currentStudent.id) ||
                Number(c.alunoId) === Number(currentStudent.id)) &&
              c.data === dateStr &&
              (c.status === 'confirmado' || c.status === 'confirmada' || !c.status)
          );
        const hasPendingCheckin = checkinsPendentes.some(
          (c) =>
            (String(c.alunoId) === String(currentStudent.id) ||
              Number(c.alunoId) === Number(currentStudent.id)) &&
            c.data === dateStr
        );
        const hasJustification = justificativasFaltas.some(
          (j) =>
            (String(j.alunoId) === String(currentStudent.id) ||
              Number(j.alunoId) === Number(currentStudent.id) ||
              (j.userId && (String(j.userId) === String(user.id) || (currentStudent.usuarioId && String(j.userId) === String(currentStudent.usuarioId))))) &&
            j.data === dateStr
        );

        if (!hasCheckin && !hasPendingCheckin && !hasJustification) {
          const deadlineInfo = getAbsenceDeadlineInfo(dateStr);
          dates.push({
            dateStr,
            turma: classCheck.turmaName || 'Turma Geral',
            horario: classCheck.horario || 'Horário Oficial',
            professorNome: formatProfName(classCheck.professor || currentStudent.professorResponsavelNome),
            deadlineInfo,
          });
        }
      }
    }

    return dates.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  }, [
    currentStudent,
    user,
    isStudentClassDay,
    checkinsConfirmados,
    checkinsPendentes,
    justificativasFaltas,
  ]);

  // Separação oficial: acionáveis (dentro do prazo de 1 dia) vs expiradas (prazo encerrado)
  const { actionableAbsences, expiredAbsences } = React.useMemo(() => {
    const actionable: PendingAbsenceItem[] = [];
    const expired: PendingAbsenceItem[] = [];
    for (const item of allUnconfirmedAbsenceDates) {
      if (item.deadlineInfo.isExpired) {
        expired.push(item);
      } else {
        actionable.push(item);
      }
    }
    return { actionableAbsences: actionable, expiredAbsences: expired };
  }, [allUnconfirmedAbsenceDates]);

  // O modal bloqueante e contadores exibem estritamente as faltas ACIONÁVEIS
  const pendingAbsenceDates = actionableAbsences;
  const isPendingAbsenceBlocked = pendingAbsenceDates.length > 0;

  useEffect(() => {
    onPendingAbsenceBlockChange?.(isPendingAbsenceBlocked);
    return () => onPendingAbsenceBlockChange?.(false);
  }, [isPendingAbsenceBlocked, onPendingAbsenceBlockChange]);

  // Ref para evitar chamadas concorrentes duplicadas de auto-oficialização lazy
  const autoOfficializingRef = React.useRef<Set<string>>(new Set());

  // Auto-oficialização lazy de faltas cujo prazo de 1 dia já encerrou (sem polling, sem endpoint novo)
  React.useEffect(() => {
    if (!currentStudent || !onAddJustificativa || expiredAbsences.length === 0) return;

    const processExpiredAbsences = async () => {
      for (const exp of expiredAbsences) {
        if (autoOfficializingRef.current.has(exp.dateStr)) continue;
        autoOfficializingRef.current.add(exp.dateStr);

        try {
          await onAddJustificativa(
            currentStudent.id,
            currentStudent.nome,
            exp.dateStr,
            MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA,
            exp.turma,
            exp.horario,
            formatProfName(exp.professorNome),
            'rejeitada'
          );
        } catch (err) {
          console.warn('Erro na oficialização automática da falta expirada:', exp.dateStr, err);
          autoOfficializingRef.current.delete(exp.dateStr);
        }
      }
    };

    processExpiredAbsences();
  }, [expiredAbsences, currentStudent, onAddJustificativa]);

  // Local profile states
  const [nome, setNome] = useState(user.nome);
  const [email, setEmail] = useState(user.email || '');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [showSenha, setShowSenha] = useState(false);
  const [showConfirmarSenha, setShowConfirmarSenha] = useState(false);
  const [whatsapp, setWhatsapp] = useState(user.whatsapp || '');
  const [cpf, setCpf] = useState(user.cpf || '');
  const [dataNascimento, setDataNascimento] = useState(user.dataNascimento || '');
  const [endereco, setEndereco] = useState(user.endereco || '');
  const [tipoSangue, setTipoSangue] = useState(user.tipoSangue || '');
  const [alergico, setAlergico] = useState(user.alergico || '');
  const [contatoEmergenciaNome, setContatoEmergenciaNome] = useState(user.contatoEmergenciaNome || '');
  const [contatoEmergenciaTelefone, setContatoEmergenciaTelefone] = useState(user.contatoEmergenciaTelefone || '');
  const [foto, setFoto] = useState(user.fotoPerfil || '');
  const [faixa, setFaixa] = useState(user.faixa || '');
  const [profId, setProfId] = useState<number | ''>(user.professorResponsavelId || '');
  const [profNome, setProfNome] = useState(user.professorResponsavelNome || '');

  // Modais de Edição/Crop de Foto de Perfil (Dashboard e Cadastro)
  const [modalFotoDashboardOpen, setModalFotoDashboardOpen] = useState(false);
  const [modalFotoCadastroOpen, setModalFotoCadastroOpen] = useState(false);

  const handleSaveDashboardPhoto = async (newPhotoDataUrl: string) => {
    if (onSaveProfile) {
      await onSaveProfile({
        ...user,
        fotoPerfil: newPhotoDataUrl,
      });
    }
    setFoto(newPhotoDataUrl);
  };

  const handleSaveCadastroPhoto = (newPhotoDataUrl: string) => {
    setFoto(newPhotoDataUrl);
  };

  const prevUserIdRef = React.useRef(user.id);
  React.useEffect(() => {
    if (prevUserIdRef.current !== user.id) {
      prevUserIdRef.current = user.id;
      setNome(user.nome);
      setEmail(user.email || '');
      setSenha('');
      setConfirmarSenha('');
      setWhatsapp(user.whatsapp || '');
      setCpf(user.cpf || '');
      setDataNascimento(user.dataNascimento || '');
      setEndereco(user.endereco || '');
      setTipoSangue(user.tipoSangue || '');
      setAlergico(user.alergico || '');
      setContatoEmergenciaNome(user.contatoEmergenciaNome || '');
      setContatoEmergenciaTelefone(user.contatoEmergenciaTelefone || '');
      setFoto(user.fotoPerfil || '');
      setFaixa(user.faixa || '');
      setProfId(user.professorResponsavelId || '');
      setProfNome(user.professorResponsavelNome || '');
    }
  }, [user.id]);

  React.useEffect(() => {
    if (carouselFotos.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % carouselFotos.length);
    }, 60000); // 1 minute transition
    return () => clearInterval(interval);
  }, [carouselFotos.length]);

  // Auto-apply zero grades to unanswered expired exams (released & past deadline only)
  React.useEffect(() => {
    if (provasEnviadas && provasEnviadas.length > 0 && currentStudent) {
      applyExpiredExamZeroGrades(
        provasEnviadas,
        alunos,
        (examId, studentId, nota) => {
          if (user?.tipo === 'admin' || user?.tipo === 'professor') {
            fetch('/api/cloudsql/exams/grade', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
              body: JSON.stringify({ examId, alunoId: studentId, nota }),
            }).catch((err) => console.error('Error auto-grading expired exam:', err));
          }
        },
        turmas,
        getServerNow()
      );
    }
  }, [provasEnviadas, currentStudent, alunos, turmas, user?.tipo]);

  const handlePrintCarteirinha = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('⚠️ Por favor, permita pop-ups para gerar o documento da carteirinha.');
      return;
    }

    const beltName = currentStudent?.faixa || user.faixa || 'Faixa Branca';
    const isPreta = beltName.toLowerCase().includes('preta');
    const isMarrom = beltName.toLowerCase().includes('marrom');
    const isRoxa = beltName.toLowerCase().includes('roxa');
    const isAzul = beltName.toLowerCase().includes('azul');
    const isVerde = beltName.toLowerCase().includes('verde');
    const isLaranja = beltName.toLowerCase().includes('laranja');
    const isAmarela = beltName.toLowerCase().includes('amarela');
    const isCinza = beltName.toLowerCase().includes('cinza');
    const isBranca = beltName.toLowerCase().includes('branca');

    let beltBg = 'background-color: #ffffff; color: #000000; border: 1px solid #ccc;';
    let barBg = 'background-color: #000000;';
    if (isPreta) { beltBg = 'background-color: #000000; color: #ffffff; border: 1px solid #333;'; barBg = 'background-color: #dc2626;'; }
    else if (isMarrom) { beltBg = 'background-color: #5c3818; color: #ffffff;'; barBg = 'background-color: #000000;'; }
    else if (isRoxa) { beltBg = 'background-color: #6b21a8; color: #ffffff;'; barBg = 'background-color: #000000;'; }
    else if (isAzul) { beltBg = 'background-color: #1d4ed8; color: #ffffff;'; barBg = 'background-color: #000000;'; }
    else if (isVerde) { beltBg = 'background-color: #047857; color: #ffffff;'; barBg = 'background-color: #000000;'; }
    else if (isLaranja) { beltBg = 'background-color: #f97316; color: #ffffff;'; barBg = 'background-color: #000000;'; }
    else if (isAmarela) { beltBg = 'background-color: #facc15; color: #000000;'; barBg = 'background-color: #000000;'; }
    else if (isCinza) { beltBg = 'background-color: #737373; color: #ffffff;'; barBg = 'background-color: #000000;'; }
    else if (isBranca) { beltBg = 'background-color: #ffffff; color: #000000; border: 1px solid #bbb;'; barBg = 'background-color: #000000;'; }

    const studentReg = (() => {
      const index = alunos.findIndex(a => a.id === currentStudent?.id);
      const orderNo = index !== -1 ? index + 1 : 1;
      return `ACBJJ2026${String(orderNo).padStart(3, '0')}`;
    })();

    const photoHtml = foto 
      ? `<img src="${foto}" style="width: 100%; height: 100%; object-fit: cover;" />`
      : `<div style="font-size: 32px; color: #444; text-align: center; line-height: 80px;">🥋</div>`;

    printWindow.document.write(`
      <html>
        <head>
          <title>Carteira Virtual ACBJJ - ${user.nome}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700;900&family=JetBrains+Mono:wght@700&display=swap');
            
            body {
              margin: 0;
              padding: 40px;
              display: flex;
              justify-content: center;
              align-items: center;
              background-color: #0a0a0a;
              font-family: 'Inter', sans-serif;
              color: #ffffff;
            }

            .card {
              width: 480px;
              height: 300px;
              background: linear-gradient(135deg, #0f0f0f 0%, #1c1c1c 100%);
              border: 1px solid #333;
              border-radius: 16px;
              padding: 20px;
              box-sizing: border-box;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              position: relative;
              box-shadow: 0 10px 30px rgba(0,0,0,0.5);
              overflow: hidden;
            }

            .card::before {
              content: '';
              position: absolute;
              inset: 0;
              border: 2px solid rgba(249, 115, 22, 0.1);
              border-radius: 16px;
              pointer-events: none;
            }

            .header {
              display: flex;
              justify-content: space-between;
              align-items: center;
            }

            .logo-area {
              display: flex;
              align-items: center;
              gap: 10px;
            }

            .logo-icon {
              width: 36px;
              height: 36px;
              background: linear-gradient(135deg, #f97316 0%, #dc2626 100%);
              border-radius: 8px;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 18px;
              color: white;
              font-weight: bold;
            }

            .logo-text h4 {
              margin: 0;
              font-size: 11px;
              font-weight: 900;
              letter-spacing: 2px;
            }

            .logo-text span {
              margin: 0;
              font-size: 8px;
              color: #888;
              font-weight: bold;
            }

            .status-badge {
              font-size: 8px;
              background-color: rgba(16, 185, 129, 0.15);
              color: #10b981;
              border: 1px solid rgba(16, 185, 129, 0.3);
              padding: 4px 8px;
              border-radius: 99px;
              font-weight: bold;
              letter-spacing: 1px;
            }

            .content {
              display: flex;
              gap: 15px;
              align-items: center;
              margin: auto 0;
            }

            .photo {
              width: 80px;
              height: 80px;
              border-radius: 8px;
              border: 2px solid #333;
              background-color: #111;
              overflow: hidden;
              flex-shrink: 0;
            }

            .metadata {
              display: flex;
              flex-direction: column;
              gap: 8px;
              flex-grow: 1;
              min-width: 0;
            }

            .meta-item {
              display: flex;
              flex-direction: column;
            }

            .meta-label {
              font-size: 7px;
              color: #666;
              font-weight: bold;
              text-transform: uppercase;
              letter-spacing: 1px;
            }

            .meta-val {
              font-size: 13px;
              font-weight: 900;
              color: #fff;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }

            .meta-val.reg {
              color: #f97316;
              font-family: 'JetBrains Mono', monospace;
              font-size: 11px;
            }

            .meta-val.prof {
              color: #ccc;
              font-size: 11px;
            }

            .grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 10px;
            }

            .footer {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-top: 1px solid #222;
              padding-top: 10px;
            }

            .validity-val {
              font-size: 9px;
              font-weight: bold;
              color: #ccc;
            }

            .belt {
              height: 24px;
              border-radius: 4px;
              padding: 0 36px 0 10px;
              display: flex;
              align-items: center;
              justify-content: flex-start;
              font-family: 'JetBrains Mono', monospace;
              font-size: 9px;
              font-weight: 900;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              width: fit-content;
              min-width: 115px;
              max-width: 210px;
              white-space: nowrap;
              position: relative;
              box-sizing: border-box;
              ${beltBg}
            }

            .belt-bar {
              position: absolute;
              right: 0;
              top: 0;
              bottom: 0;
              width: 32px;
              ${barBg}
              display: flex;
              align-items: center;
              justify-content: center;
            }

            .belt-stripe {
              display: flex;
              gap: 2px;
            }

            .stripe {
              width: 2px;
              height: 12px;
              background-color: #fff;
            }

            @media print {
              body {
                background-color: #ffffff;
                padding: 0;
                display: flex;
                justify-content: center;
                align-items: center;
                height: 100vh;
              }
              .card {
                box-shadow: none;
                border: 1px solid #111;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .no-print {
                display: none;
              }
            }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="header">
              <div class="logo-area">
                <div class="logo-icon">🛡️</div>
                <div class="logo-text">
                  <h4>ARENA DO COMPETIDOR</h4>
                  <span>ID DA ACADEMIA: #9240</span>
                </div>
              </div>
              <div class="status-badge">● ATIVO</div>
            </div>

            <div class="content">
              <div class="photo">
                ${photoHtml}
              </div>
              <div class="metadata">
                <div class="meta-item">
                  <span class="meta-label">Atleta</span>
                  <span class="meta-val">${user.nome}</span>
                </div>
                <div class="grid">
                  <div class="meta-item">
                    <span class="meta-label">Registro ACBJJ</span>
                    <span class="meta-val reg">${studentReg}</span>
                  </div>
                  <div class="meta-item">
                    <span class="meta-label">Professor</span>
                    <span class="meta-val prof">${currentStudent?.professorResponsavelNome || 'Mestre Arena'}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="footer">
              <div class="meta-item">
                <span class="meta-label">Validade</span>
                <span class="validity-val">DEZ/2026</span>
              </div>
              <div class="belt">
                <span>${beltName.replace('Faixa ', '')}</span>
                <div class="belt-bar">
                  <div class="belt-stripe">
                    <div class="stripe"></div>
                    <div class="stripe"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 500);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const getStartTime = (horario: string): { hour: number; minute: number } | null => {
    const match = horario.match(/(\d{1,2}):(\d{2})/);
    if (match) {
      return {
        hour: parseInt(match[1], 10),
        minute: parseInt(match[2], 10),
      };
    }
    return null;
  };

  const [isLocatingCheckin, setIsLocatingCheckin] = useState(false);

  const handleCheckinClick = async () => {
    const spInfo = getSaoPauloDateInfo();
    const hojeStr = spInfo.dateStr;

    // Duplicate verification
    const isAlreadyConfirmed =
      (Array.isArray(currentStudent.checkins) && currentStudent.checkins.includes(hojeStr)) ||
      checkinsConfirmados.some(
        (c) =>
          ((String(c.alunoId) === String(currentStudent.id) || Number(c.alunoId) === Number(currentStudent.id)) ||
           (String(c.userId) === String(user.id) || String(c.userId) === String(currentStudent.id)) ||
           c.id === `chk-aluno-${currentStudent.id}-${hojeStr}`) &&
          c.data === hojeStr &&
          (c.status === 'confirmado' || c.status === 'confirmada')
      ) ||
      minhasPresencas.some(
        (p) =>
          (p.data === hojeStr || (p.dataHora && String(p.dataHora).startsWith(hojeStr))) &&
          (p.status === 'confirmada' || p.status === 'confirmado')
      );

    if (isAlreadyConfirmed) {
      alert('Sua presença de hoje já foi confirmada nos registros oficiais.');
      return;
    }

    const isAlreadyPending =
      checkinsPendentes.some(
        (c) =>
          ((String(c.alunoId) === String(currentStudent.id) || Number(c.alunoId) === Number(currentStudent.id)) ||
           (String(c.userId) === String(user.id) || String(c.userId) === String(currentStudent.id)) ||
           c.id === `chk-aluno-${currentStudent.id}-${hojeStr}`) &&
          c.data === hojeStr &&
          (c.status === 'pendente' || !c.status)
      ) ||
      minhasPresencas.some(
        (p) =>
          (p.data === hojeStr || (p.dataHora && String(p.dataHora).startsWith(hojeStr))) &&
          (p.status === 'pendente' || p.status === 'aguardando' || !p.status)
      );

    if (isAlreadyPending) {
      alert('Você já possui uma presença registrada para hoje (na portaria ou no aplicativo) aguardando homologação do professor.');
      return;
    }

    const userTimeStr = spInfo.timeStr.substring(0, 5); // HH:mm
    const windowValidation = validateStudentCheckinWindow(
      currentStudent,
      user,
      trainingSchedules,
      turmas,
      undefined,
      aulasCanceladas
    );

    if (!windowValidation.allowed) {
      if (windowValidation.status === 'CANCELADA') {
        const studentCancelled = getCancelledClassesForStudent(
          currentStudent,
          user,
          turmas,
          trainingSchedules,
          hojeStr,
          aulasCanceladas
        );
        if (studentCancelled.length > 0) {
          setActiveCancelledClassesToday(studentCancelled);
        }
        setShowAulaCanceladaModal(true);
        return;
      }
      if (windowValidation.status === 'BEFORE_WINDOW') {
        setBlockedModalDetails({
          earliestTime: windowValidation.classTimeStr || '--:--',
          windowStartTime: windowValidation.windowStartStr || '--:--',
          windowEndTime: windowValidation.windowEndStr || '--:--',
          userClickedTime: userTimeStr,
        });
        setShowCheckinBlockedModal(true);
        return;
      }
      if (windowValidation.status === 'AFTER_WINDOW') {
        setExpiredModalDetails({
          classTime: windowValidation.classTimeStr || '--:--',
          windowEndTime: windowValidation.windowEndStr || '--:--',
          userClickedTime: userTimeStr,
        });
        setShowCheckinExpiredModal(true);
        return;
      }
      // NO_CLASS
      setShowNoClassAlertModal(true);
      return;
    }

    // Geolocation Validation (Cumulativa com a janela de horário)
    setIsLocatingCheckin(true);
    try {
      const locations = await fetchActiveCheckinLocations();
      const activeLocations = (locations || []).filter((l) => l.ativo);

      if (activeLocations.length > 0) {
        let pos: GeolocationPosition;
        try {
          pos = await getCurrentUserPosition();
        } catch (geoErr: any) {
          setIsLocatingCheckin(false);
          alert(geoErr?.message || 'LOCALIZAÇÃO NECESSÁRIA. Ative a permissão de localização no navegador para confirmar presença.');
          return;
        }

        const proxValidation = validateLocationProximity(
          pos.coords.latitude,
          pos.coords.longitude,
          activeLocations
        );

        if (!proxValidation.allowed) {
          setIsLocatingCheckin(false);
          alert(proxValidation.message || 'FORA DA ÁREA DA ACADEMIA. Você precisa estar no local para confirmar presença.');
          return;
        }
      }

      onSolicitarCheckin();
    } catch (err) {
      console.error('Error during student checkin geolocation validation:', err);
      alert('⚠️ Ocorreu um erro ao verificar sua localização. Tente novamente.');
    } finally {
      setIsLocatingCheckin(false);
    }
  };

  // SÃO PAULO DATE INFO & UNIFIED PRESENCE SETS
  const spTodayInfo = getSaoPauloDateInfo();
  const hojeStr = spTodayInfo.dateStr;
  const anoAtual = parseInt(hojeStr.split('-')[0], 10);
  const mesAtualNum = parseInt(hojeStr.split('-')[1], 10);

  // Set of all unique confirmed dates across all sources for currentStudent
  const allUniqueConfirmedDates = React.useMemo(() => {
    const dates = new Set<string>();
    if (!currentStudent) return dates;

    if (Array.isArray(currentStudent.checkins)) {
      currentStudent.checkins.forEach((d) => {
        if (d && typeof d === 'string') dates.add(d);
      });
    }

    checkinsConfirmados.forEach((c) => {
      const isStudentMatch =
        (String(c.alunoId) === String(currentStudent.id) || Number(c.alunoId) === Number(currentStudent.id)) ||
        (String(c.userId) === String(user.id) || String(c.userId) === String(currentStudent.id));
      if (isStudentMatch && (c.status === 'confirmado' || c.status === 'confirmada') && c.data) {
        dates.add(c.data);
      }
    });

    minhasPresencas.forEach((p) => {
      const isStudentMatch =
        (String(p.alunoId) === String(currentStudent.id) || Number(p.alunoId) === Number(currentStudent.id)) ||
        (String(p.userId) === String(user.id) || String(p.userId) === String(currentStudent.id));
      if (isStudentMatch && (p.status === 'confirmado' || p.status === 'confirmada' || !p.status)) {
        const dStr = p.data || (p.dataHora ? String(p.dataHora).slice(0, 10) : '');
        if (dStr) dates.add(dStr);
      }
    });

    return dates;
  }, [currentStudent, checkinsConfirmados, minhasPresencas, user.id]);

  // Set of approved justification dates
  const approvedJustificationDates = React.useMemo(() => {
    const dates = new Set<string>();
    if (!currentStudent) return dates;
    justificativasFaltas.forEach((j) => {
      const matchId = 
        String(j.alunoId) === String(currentStudent.id) || 
        Number(j.alunoId) === Number(currentStudent.id) ||
        (j.userId && (String(j.userId) === String(user.id) || (currentStudent.usuarioId && String(j.userId) === String(currentStudent.usuarioId))));

      if (matchId && j.status === 'aprovada' && j.data) {
        dates.add(j.data);
      }
    });
    return dates;
  }, [currentStudent, justificativasFaltas, user.id]);

  // Set of rejected justification dates (explicit absences)
  const rejectedJustificationDates = React.useMemo(() => {
    const dates = new Set<string>();
    if (!currentStudent) return dates;
    justificativasFaltas.forEach((j) => {
      const matchId = 
        String(j.alunoId) === String(currentStudent.id) || 
        Number(j.alunoId) === Number(currentStudent.id) ||
        (j.userId && (String(j.userId) === String(user.id) || (currentStudent.usuarioId && String(j.userId) === String(currentStudent.usuarioId))));

      if (matchId && j.status === 'rejeitada' && j.data) {
        dates.add(j.data);
      }
    });
    return dates;
  }, [currentStudent, justificativasFaltas, user.id]);

  // Data de corte oficial no sistema - presença e aproveitamento contam ESTRITAMENTE a partir dessa data
  const effectiveApprovalDate = getStudentEffectiveCutoffDate(currentStudent, user);

  // Function to evaluate attendance in a given date range [startDateStr, endDateStr]
  const calculateAttendanceForRange = React.useCallback(
    (startDateStr: string, endDateStr: string) => {
      if (!currentStudent) {
        return { presencas: 0, faltas: 0, totalConsideradas: 0, aproveitamento: 0 };
      }

      const [sYear, sMonth, sDay] = startDateStr.split('-').map(Number);
      const [eYear, eMonth, eDay] = endDateStr.split('-').map(Number);
      const startDate = new Date(sYear, sMonth - 1, sDay, 12, 0, 0);
      const endDate = new Date(eYear, eMonth - 1, eDay, 12, 0, 0);

      let presencasCount = 0;
      let faltasCount = 0;

      const curr = new Date(startDate);
      while (curr <= endDate) {
        const dSpInfo = getSaoPauloDateInfo(curr);
        const dateStr = dSpInfo.dateStr;

        if (dateStr >= effectiveApprovalDate) {
          const isPresent = allUniqueConfirmedDates.has(dateStr);
          const isJustified = approvedJustificationDates.has(dateStr);
          const isRejected = rejectedJustificationDates.has(dateStr);

          const classCheck = isStudentClassDay(curr);

          if (isPresent) {
            presencasCount++;
          } else if ((classCheck.hasClass && !classCheck.isCancelled) || isRejected) {
            if (!isJustified && dateStr <= hojeStr) {
              faltasCount++;
            }
          }
        }

        curr.setDate(curr.getDate() + 1);
      }

      const totalConsideradas = presencasCount + faltasCount;
      const aproveitamento =
        totalConsideradas > 0
          ? Math.min(100, Math.round((presencasCount / totalConsideradas) * 100))
          : presencasCount > 0
          ? 100
          : 0;

      return {
        presencas: presencasCount,
        faltas: faltasCount,
        totalConsideradas,
        aproveitamento,
      };
    },
    [
      currentStudent,
      effectiveApprovalDate,
      allUniqueConfirmedDates,
      approvedJustificationDates,
      rejectedJustificationDates,
      isStudentClassDay,
      hojeStr,
    ]
  );

  // 1. FREQUÊNCIA MENSAL
  const primeiroDiaMesStr = `${anoAtual}-${String(mesAtualNum).padStart(2, '0')}-01`;
  const metricsMes = calculateAttendanceForRange(primeiroDiaMesStr, hojeStr);

  // 2. ÚLTIMOS 30 DIAS
  const [tYear, tMonth, tDay] = hojeStr.split('-').map(Number);
  const baseToday = new Date(tYear, tMonth - 1, tDay, 12, 0, 0);
  const d30Ago = new Date(baseToday);
  d30Ago.setDate(baseToday.getDate() - 30);
  const d30AgoStr = getSaoPauloDateInfo(d30Ago).dateStr;
  const metrics30Dias = calculateAttendanceForRange(d30AgoStr, hojeStr);

  // 3. FREQUÊNCIA DO CICLO SEMESTRAL
  const isPrimeiroSemestre = mesAtualNum <= 6;
  const inicioCicloStr = isPrimeiroSemestre ? `${anoAtual}-01-01` : `${anoAtual}-07-01`;
  const metricsCiclo = calculateAttendanceForRange(inicioCicloStr, hojeStr);

  // 4. ESCALA DINÂMICA DA BARRA DE PROGRESSO DO CICLO
  const referenceBase = 54; // Referência interna base (~9 aulas/mês × 6 meses)
  const totalPrevistoOuReal = Math.max(referenceBase, metricsCiclo.totalConsideradas);
  const scaleMax = Math.max(totalPrevistoOuReal, metricsCiclo.presencas);
  const barPercentage = scaleMax > 0 ? Math.min(100, Math.round((metricsCiclo.presencas / scaleMax) * 100)) : 0;

  // Month select for student presence grid
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());

  // Exam answering state
  const [answeringExam, setAnsweringExam] = useState<SentExam | null>(null);
  const [studentAnswers, setStudentAnswers] = useState<{ [qIdx: number]: string }>({});
  const [lockedQuestions, setLockedQuestions] = useState<{ [qIdx: number]: boolean }>({});

  // Pre-exam anti-fraud warning confirmation state
  const [pendingExamWarning, setPendingExamWarning] = useState<SentExam | null>(null);
  const [antifraudeChecked, setAntifraudeChecked] = useState(false);

  // High-impact anti-fraud alert modal state
  const [fraudAlertData, setFraudAlertData] = useState<{
    examTitle: string;
    examType: string;
    answeredCount: number;
    totalCount: number;
    timestamp: string;
    professorNome?: string;
    honorQuote?: string;
  } | null>(null);

  const studentAnswersRef = React.useRef(studentAnswers);
  studentAnswersRef.current = studentAnswers;
  const answeringExamRef = React.useRef(answeringExam);
  answeringExamRef.current = answeringExam;

  React.useEffect(() => {
    if (!answeringExam) return;

    const handleVisibilityChange = () => {
      if (document.hidden && answeringExamRef.current) {
        const currentExam = answeringExamRef.current;
        const answers = studentAnswersRef.current;
        const answeredKeys = Object.keys(answers || {}).filter(
          (k) => answers[Number(k)] !== undefined && String(answers[Number(k)]).trim() !== ''
        );

        // Auto-submit with antifraud flag and close exam immediately
        onSubmitProvaRespostas(currentExam.id, answers, true);
        setAnsweringExam(null);

        // Open high-impact alert modal with full breach details
        setFraudAlertData({
          examTitle: currentExam.tituloProva,
          examType: currentExam.tipo === 'objetiva' ? 'Objetiva (Múltipla Escolha)' : 'Discursiva (Texto)',
          answeredCount: answeredKeys.length,
          totalCount: currentExam.questoes.length,
          timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          professorNome: currentStudent?.professorResponsavelNome || 'Mestre Responsável',
          honorQuote: getRandomHonorQuote(),
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [answeringExam, currentStudent]);

  // Request to start exam -> Opens mandatory anti-fraud warning modal
  const handleStartExam = (exam: SentExam) => {
    const nowMs = getServerNow();
    if (isExamScheduled(exam, nowMs)) {
      const { releaseFormatted } = getExamDateRange(exam);
      alert(`⏳ Esta prova está programada para liberação em ${releaseFormatted || 'breve'}. Aguarde a contagem regressiva finalizar.`);
      return;
    }
    if (!exam.questoes || exam.questoes.length === 0) {
      if ((exam.questoesCount ?? 0) > 0) {
        onRefreshExamOnRelease?.(exam.id);
        alert('🔄 A prova acabou de ser liberada e as questões estão sendo sincronizadas. Aguarde um instante e tente novamente.');
        return;
      }
      alert('⚠️ Esta prova não possui questões disponíveis no momento.');
      return;
    }
    if (isExamExpired(exam, nowMs)) {
      alert('⚠️ O prazo de validade desta avaliação já expirou e o envio de respostas está bloqueado.');
      return;
    }
    setPendingExamWarning(exam);
    setAntifraudeChecked(false);
  };

  const handleConfirmStartExam = () => {
    if (!pendingExamWarning || !antifraudeChecked) return;
    const examToStart = pendingExamWarning;
    setPendingExamWarning(null);
    setAntifraudeChecked(false);
    setAnsweringExam(examToStart);
    setStudentAnswers({});
    setLockedQuestions({});
    setActiveTab('provas');
  };

  const handleCancelStartExam = () => {
    setPendingExamWarning(null);
    setAntifraudeChecked(false);
  };

  const handleSelectOption = (qIdx: number, val: string) => {
    if (lockedQuestions[qIdx]) return;
    setStudentAnswers((prev) => ({ ...prev, [qIdx]: val }));
    setLockedQuestions((prev) => ({ ...prev, [qIdx]: true }));
  };

  const handleTextAnswerChange = (qIdx: number, val: string) => {
    if (lockedQuestions[qIdx]) return;
    setStudentAnswers((prev) => ({ ...prev, [qIdx]: val }));
  };

  const handleConfirmDiscursiva = (qIdx: number) => {
    const val = studentAnswers[qIdx]?.trim();
    if (!val) {
      alert('Por favor, digite sua resposta antes de travar!');
      return;
    }
    setLockedQuestions((prev) => ({ ...prev, [qIdx]: true }));
  };

  const handleSubmitExamAnswers = async () => {
    if (!answeringExam || !currentStudent) return;
    const qCount = answeringExam.questoes.length;
    const allLocked = answeringExam.questoes.every((_, idx) => lockedQuestions[idx]);

    if (!allLocked) {
      alert(`⚠️ Você precisa responder e travar todas as ${qCount} questões antes de submeter a prova!`);
      return;
    }

    const ok = await onSubmitProvaRespostas(answeringExam.id, studentAnswers, false);
    if (ok !== false) {
      alert('🥋 Parabéns por concluir o desafio! Suas respostas foram salvas e enviadas ao Mestre.');
      setAnsweringExam(null);
    }
  };

  // Helper Stats
  const totalTreinos = currentStudent?.checkins?.length || 0;
  const pontosCompeticao = currentStudent?.pontosCompeticao || 0;
  const mediaAvaliacao = currentStudent?.notaAvaliacao !== null && currentStudent?.notaAvaliacao !== undefined && !isNaN(Number(currentStudent.notaAvaliacao))
    ? Number(currentStudent.notaAvaliacao).toFixed(1)
    : 'N/A';

  const meses = MONTH_NAMES_PTBR;

  // Filter personal exams strictly by target audience ('todos', turma, or specific student ID) and deduplicate
  const personalExams = React.useMemo(() => {
    if (!currentStudent) return [];
    const seen = new Set<string>();
    return (provasEnviadas || []).filter((p) => {
      if (!p || p.id === undefined || p.id === null) return false;
      const key = String(p.id);
      if (seen.has(key)) return false;
      if (!isExamAssignedToStudent(p, currentStudent, turmas)) return false;
      seen.add(key);
      return true;
    });
  }, [provasEnviadas, currentStudent, turmas]);

  // Scheduled exams waiting for official release timestamp
  const scheduledExams = React.useMemo(() => {
    if (!currentStudent || !personalExams.length) return [];
    return personalExams
      .filter((p) => getExamReleaseStatus(p, serverNow) === 'PROGRAMADA')
      .sort((a, b) => {
        const ra = getExamReleaseMs(a) ?? Number.MAX_SAFE_INTEGER;
        const rb = getExamReleaseMs(b) ?? Number.MAX_SAFE_INTEGER;
        return ra - rb;
      });
  }, [personalExams, currentStudent, serverNow]);

  // Automatically unlock/fetch exam questions when a scheduled exam reaches its release time
  React.useEffect(() => {
    if (!onRefreshExamOnRelease || !personalExams.length) return;
    personalExams.forEach((exam) => {
      const status = getExamReleaseStatus(exam, serverNow);
      const needsQuestions = (!exam.questoes || exam.questoes.length === 0) && (exam.questoesCount ?? 0) > 0;
      const key = String(exam.id);
      if (status !== 'PROGRAMADA' && needsQuestions && !requestedUnlockExamIdsRef.current.has(key)) {
        requestedUnlockExamIdsRef.current.add(key);
        Promise.resolve(onRefreshExamOnRelease(exam.id)).catch(() => {
          requestedUnlockExamIdsRef.current.delete(key);
        });
      }
    });
  }, [personalExams, serverNow, onRefreshExamOnRelease]);

  // Filter pending released exams (unsolved or retake granted) with countdown for student dashboard
  const pendingExams = React.useMemo(() => {
    if (!currentStudent || !personalExams) return [];
    return personalExams
      .filter((p) => {
        if (getExamReleaseStatus(p, serverNow) === 'PROGRAMADA') return false;
        const solved = p.respostas && p.respostas[currentStudent.id] !== undefined;
        const retakeInfo = p.refazerLiberadoFlags && p.refazerLiberadoFlags[currentStudent.id];
        const isRetake = Boolean(retakeInfo && retakeInfo.vezesLiberadas >= 1);
        if (solved && !isRetake) return false;
        const deadlineMs = getExamDeadlineMs(p);
        // Do not clutter dashboard with exams expired more than 48 hours ago
        if (deadlineMs !== null && serverNow - deadlineMs > 48 * 60 * 60 * 1000) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = getExamDeadlineMs(a);
        const db = getExamDeadlineMs(b);
        if (da !== null && db !== null) return da - db;
        if (da !== null) return -1;
        if (db !== null) return 1;
        return 0;
      });
  }, [personalExams, currentStudent, serverNow]);

  // Official ledger balances from Cloud SQL (Source of Truth)
  const [officialBalances, setOfficialBalances] = useState<OfficialLedgerBalances | null>(null);

  useEffect(() => {
    if (!currentStudent?.id) {
      setOfficialBalances(null);
      return;
    }
    let isMounted = true;
    const token = (user as any)?.token || (user?.uid ? `token-${user.uid}` : (user?.id ? `token-${user.id}` : ''));
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    fetch(`/api/cloudsql/gamificacao/aluno/${currentStudent.id}`, { headers })
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data?.success && data.balances) {
          setOfficialBalances(data.balances);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [currentStudent?.id, user]);

  // Gamification profile computed for student header summary and cards (Aligned with Official Ledger)
  const gamifProfile = React.useMemo(() => {
    if (!currentStudent) return null;
    return calculateGamificationProfile(
      currentStudent,
      Array.from(allUniqueConfirmedDates),
      personalExams || [],
      [],
      [],
      officialBalances
    );
  }, [currentStudent, allUniqueConfirmedDates, personalExams, officialBalances]);

  // Filter personal certificates
  const personalCertificates = currentStudent
    ? certificados.filter((c) => c.alunoId === currentStudent.id)
    : [];

  // Leaderboard lists
  const renderNormalCarousel = () => {
    if (!carouselPaginas.includes(activeTab) || !carouselFotos || carouselFotos.length === 0) return null;
    return (
      <div className="relative w-full h-[180px] bg-neutral-900 rounded-2xl overflow-hidden shadow-md border border-neutral-800 animate-fade-in">
        <div
          className="flex flex-row flex-nowrap h-full transition-transform duration-700 ease-out"
          style={{ transform: `translate3d(-${currentSlide * 100}%, 0, 0)`, width: '100%' }}
        >
          {carouselFotos.map((foto, idx) => (
            <div
              key={idx}
              className="h-full w-full flex-shrink-0 shrink-0 bg-cover bg-center"
              style={{ backgroundImage: `url('${foto}')` }}
            />
          ))}
        </div>
        {carouselFotos.length > 1 && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
            {carouselFotos.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentSlide(idx)}
                className={`w-1.5 h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === currentSlide ? 'bg-orange-500 w-4' : 'bg-white/40'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderPublicidade = () => {
    if (!publicidades || publicidades.length === 0) return null;
    return (
      <PublicidadeCarousel
        pagina={activeTab}
        publicidades={publicidades}
        onRegistrarClique={onRegistrarCliquePublicidade}
        onRegistrarVisualizacao={onRegistrarVisualizacaoPublicidade}
      />
    );
  };

  // Filter only operational (approved and active) students for rankings and leaderboards
  const operacionaisAlunos = React.useMemo(() => {
    return alunos.filter((a) => isAlunoOperacional(a, usuarios));
  }, [alunos, usuarios]);

  const sortedComp = [...operacionaisAlunos].sort((a, b) => b.pontosCompeticao - a.pontosCompeticao);
  const myLeaderboardRank = currentStudent ? sortedComp.findIndex((a) => a.id === currentStudent.id) + 1 : 'N/A';

  const sortedFreq = [...operacionaisAlunos].sort((a, b) => (b.checkins?.length || 0) - (a.checkins?.length || 0));
  const myFreqRankIndexInSorted = currentStudent ? sortedFreq.findIndex((a) => a.id === currentStudent.id) : -1;
  const myFreqSharedRank = myFreqRankIndexInSorted !== -1 ? getSharedRankFreq(myFreqRankIndexInSorted, sortedFreq) : -1;

  // Birthday listing helper
  const getAniversariantesMes = () => {
    const hoje = new Date();
    const mesAtual = hoje.getMonth() + 1;
    return operacionaisAlunos
      .filter((a) => {
        if (!a.dataNascimento) return false;
        const partes = a.dataNascimento.split('-');
        if (partes.length < 3) return false;
        return parseInt(partes[1]) === mesAtual;
      })
      .sort((a, b) => {
        const dA = parseInt(a.dataNascimento.split('-')[2]);
        const dB = parseInt(b.dataNascimento.split('-')[2]);
        return dA - dB;
      });
  };

  const getAniversariantesHoje = () => {
    const hoje = new Date();
    const dh = hoje.getDate();
    const mh = hoje.getMonth() + 1;
    return operacionaisAlunos.filter((a) => {
      if (!a.dataNascimento) return false;
      const partes = a.dataNascimento.split('-');
      if (partes.length < 3) return false;
      return parseInt(partes[2]) === dh && parseInt(partes[1]) === mh;
    });
  };

  const localDownloadCertificate = (cert: CertificateItem) => {
    const link = document.createElement('a');
    link.href = cert.arquivoPDF;
    link.download = cert.nomeArquivo;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 30 Days presence calculator (Returns calculated attendance percentage)
  const calculate30DaysPresence = () => {
    return `${metrics30Dias.aproveitamento}%`;
  };

  const renderTodayTrainingStatus = () => {
    if (!currentStudent) return null;
    const spInfo = getSaoPauloDateInfo();
    const hojeStr = spInfo.dateStr;

    const isCheckinConfirmadoHoje =
      (Array.isArray(currentStudent.checkins) && currentStudent.checkins.includes(hojeStr)) ||
      checkinsConfirmados.some(
        (c) =>
          ((String(c.alunoId) === String(currentStudent.id) || Number(c.alunoId) === Number(currentStudent.id)) ||
           (String(c.userId) === String(user.id) || String(c.userId) === String(currentStudent.id)) ||
           c.id === `chk-aluno-${currentStudent.id}-${hojeStr}`) &&
          c.data === hojeStr &&
          (c.status === 'confirmado' || c.status === 'confirmada')
      ) ||
      minhasPresencas.some(
        (p) =>
          (p.data === hojeStr || (p.dataHora && String(p.dataHora).startsWith(hojeStr))) &&
          (p.status === 'confirmada' || p.status === 'confirmado')
      );

    const isCheckinPendenteHoje =
      !isCheckinConfirmadoHoje && (
        checkinsPendentes.some(
          (c) =>
            ((String(c.alunoId) === String(currentStudent.id) || Number(c.alunoId) === Number(currentStudent.id)) ||
             (String(c.userId) === String(user.id) || String(c.userId) === String(currentStudent.id)) ||
             c.id === `chk-aluno-${currentStudent.id}-${hojeStr}`) &&
            c.data === hojeStr &&
            (c.status === 'pendente' || !c.status)
        ) ||
        minhasPresencas.some(
          (p) =>
            (p.data === hojeStr || (p.dataHora && String(p.dataHora).startsWith(hojeStr))) &&
            (p.status === 'pendente' || p.status === 'aguardando' || !p.status)
        ) ||
        (() => {
          try {
            const rawPending = JSON.parse(localStorage.getItem('arena_checkinsPendentes') || '[]');
            return rawPending.some(
              (c: any) =>
                ((String(c.alunoId) === String(currentStudent.id) || Number(c.alunoId) === Number(currentStudent.id)) ||
                 String(c.userId) === String(user.id)) &&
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
                ((String(p.alunoId) === String(currentStudent.id) || Number(p.alunoId) === Number(currentStudent.id)) ||
                 String(p.userId) === String(user.id)) &&
                p.data === hojeStr &&
                (p.status === 'pendente' || p.status === 'aguardando' || !p.status)
            );
          } catch (e) {
            return false;
          }
        })()
      );

    const justificativaHoje = justificativasFaltas?.find(
      (j) =>
        (String(j.alunoId) === String(currentStudent.id) || 
         Number(j.alunoId) === Number(currentStudent.id) ||
         (j.userId && (String(j.userId) === String(user.id) || (currentStudent.usuarioId && String(j.userId) === String(currentStudent.usuarioId))))) &&
        j.data === hojeStr
    );

    if (isCheckinConfirmadoHoje) {
      return (
        <div className="bg-emerald-500/10 border border-emerald-500/30 p-3.5 rounded-xl flex items-center gap-2.5">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <div>
            <span className="text-xs font-bold text-emerald-400 block">Presença Confirmada (Treino Validado Hoje)</span>
            <span className="text-[10px] text-emerald-300/80 block">Homologado pelo corpo docente</span>
          </div>
        </div>
      );
    }

    if (isCheckinPendenteHoje) {
      return (
        <div className="bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-xl flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
          <div>
            <span className="text-xs font-bold text-amber-400 block">Presença Registrada na Portaria</span>
            <span className="text-[10px] text-amber-300/80 block">Aguardando confirmação do professor em aula</span>
          </div>
        </div>
      );
    }

    if (justificativaHoje) {
      return (
        <div className="bg-rose-500/10 border border-rose-500/30 p-3.5 rounded-xl flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <div>
            <span className="text-xs font-bold text-rose-400 block">Falta Registrada ({justificativaHoje.status || 'Registrada'})</span>
            <span className="text-[10px] text-rose-300/80 block">{justificativaHoje.motivo || 'Ausência registrada para hoje'}</span>
          </div>
        </div>
      );
    }

    const scheduleResult = getStudentClassesForToday(currentStudent, user, trainingSchedules, turmas);
    const classesToday = scheduleResult.classesToday;

    const studentCancelledToday = activeCancelledClassesToday.length > 0
      ? activeCancelledClassesToday
      : getCancelledClassesForStudent(currentStudent, user, turmas, trainingSchedules, hojeStr, aulasCanceladas);

    const hasOnlyCancelledToday =
      studentCancelledToday.length > 0 &&
      (!scheduleResult.hasClassToday ||
        classesToday.every((c) => {
          const cTurmaId = String(c.turmaId || (c as any).id || '').trim().toLowerCase();
          const cTurmaNome = String(c.nomeTurma || (c as any).turma || '').trim().toLowerCase();
          return studentCancelledToday.some(
            (sc) =>
              sc.turmaId.toLowerCase() === cTurmaId ||
              sc.turmaNome.toLowerCase() === cTurmaNome ||
              (cTurmaNome && sc.turmaNome.toLowerCase().includes(cTurmaNome))
          );
        }));

    if (hasOnlyCancelledToday) {
      const primaryCancel = studentCancelledToday[0];
      return (
        <div className="bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-xl space-y-2 text-left">
          <div className="flex items-center gap-2.5 text-xs font-bold text-amber-400">
            <CalendarX className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Aula Cancelada Hoje ({spInfo.dayName})</span>
          </div>
          <div className="pl-6 space-y-0.5 text-[11px] text-neutral-300">
            <div>• <strong className="text-white">{primaryCancel.turmaNome}</strong> ({primaryCancel.horario})</div>
            <div className="text-amber-300/90">• Motivo: {primaryCancel.motivo}</div>
            <div className="text-[10px] text-emerald-400 flex items-center gap-1 mt-1">
              <CheckCircle2 className="w-3 h-3 text-emerald-400 inline" />
              <span>Presença não exigida. Seu streak e aproveitamento estão mantidos.</span>
            </div>
          </div>
          <button
            onClick={() => setShowAulaCanceladaModal(true)}
            className="w-full bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-black text-[10px] uppercase tracking-wider py-1.5 px-3 rounded-lg cursor-pointer active:scale-95 transition flex items-center justify-center gap-1.5"
          >
            <span>Ver Comunicado Oficial</span>
          </button>
        </div>
      );
    }

    if (scheduleResult.hasClassToday) {
      return (
        <div className="bg-orange-500/10 border border-orange-500/30 p-3.5 rounded-xl space-y-2 text-left">
          <div className="flex items-center gap-2.5 text-xs font-bold text-orange-400">
            <Flame className="w-4 h-4 text-orange-500 shrink-0 animate-pulse" />
            <span>Hoje é dia de treino ({spInfo.dayName})! Faça check-in:</span>
          </div>
          <div className="pl-6 space-y-0.5 text-[11px] text-neutral-400">
            {classesToday && classesToday.length > 0 ? (
              classesToday.map((c, idx) => {
                const linkedTurma = turmas?.find(
                  (t) =>
                    String(t?.id).trim().toLowerCase() === String((c as any).turmaId || c.id).trim().toLowerCase() ||
                    (t?.nome && c.nomeTurma && t.nome.trim().toLowerCase() === c.nomeTurma.trim().toLowerCase())
                );

                const rawInst =
                  c.instrutorNome ||
                  (c as any).instrutor ||
                  (c as any).instrutorResponsavelNome ||
                  linkedTurma?.instrutorNome ||
                  linkedTurma?.instrutorResponsavelNome ||
                  '';

                const rawProf =
                  c.professorNome ||
                  (c as any).professor ||
                  (c as any).professorResponsavelNome ||
                  linkedTurma?.professorNome ||
                  linkedTurma?.professorResponsavelNome ||
                  '';

                let docenteDisplay = '';
                if (rawInst && rawInst.trim()) {
                  let cleanInst = rawInst.trim().toUpperCase().replace(/Y+URI/gi, 'YURI').replace(/\bURI\b/gi, 'YURI');
                  if (!cleanInst.startsWith('INSTRUTOR')) {
                    cleanInst = `INSTRUTOR ${cleanInst}`;
                  }
                  docenteDisplay = `Instrutor: ${cleanInst}`;
                } else if (rawProf && rawProf.trim()) {
                  const profFormatted = formatProfName(rawProf);
                  if (profFormatted) {
                    docenteDisplay = `Docente Responsável: ${profFormatted}`;
                  }
                }

                return (
                  <div key={idx}>• {c.horario}{docenteDisplay ? ` - ${docenteDisplay}` : ''}</div>
                );
              })
            ) : (
              <div>• {scheduleResult.turmaInfo || 'Horário Oficial de Treino'}</div>
            )}
          </div>
          <button
            onClick={handleCheckinClick}
            disabled={isLocatingCheckin}
            className={`w-full font-black text-[10px] uppercase tracking-wider py-1.5 px-3 rounded-lg shadow cursor-pointer active:scale-95 transition flex items-center justify-center gap-1.5 ${
              isLocatingCheckin
                ? 'bg-neutral-800 text-neutral-400 border border-neutral-700 cursor-wait'
                : 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white'
            }`}
          >
            {isLocatingCheckin ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
                <span>Verificando Localização GPS...</span>
              </>
            ) : (
              <span>Confirmar Presença Agora</span>
            )}
          </button>
        </div>
      );
    }

    return (
      <div className="bg-neutral-900/60 border border-neutral-850 p-3.5 rounded-xl space-y-2 text-left">
        <div className="flex items-center gap-2.5 text-xs font-bold text-neutral-400">
          <XCircle className="w-4 h-4 text-neutral-500 shrink-0" />
          <span>Hoje ({spInfo.dayName}) não há nenhuma aula programada na grade.</span>
        </div>
        <button
          onClick={() => setShowNoClassAlertModal(true)}
          className="w-full bg-neutral-800 hover:bg-neutral-750 text-neutral-300 hover:text-white font-black text-[10px] uppercase tracking-wider py-1.5 px-3 rounded-lg border border-neutral-700 cursor-pointer active:scale-95 transition"
        >
          Confirmar Presença Agora
        </button>
      </div>
    );
  };

  const renderProfileWelcomeBlock = () => {
    if (!currentStudent) return null;

    return (
      <div className="bg-gradient-to-b from-[#1c1c1c] to-[#121212] border border-neutral-800 rounded-3xl p-5 md:p-6 shadow-2xl relative overflow-hidden flex flex-col md:flex-row gap-5 justify-between items-start md:items-stretch text-left">
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex-1 space-y-4 w-full">
          <div className="flex items-center justify-between border-b border-neutral-900 pb-3">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                id="btn-aluno-avatar-welcome"
                onClick={() => setModalFotoDashboardOpen(true)}
                title="Clique para alterar ou ajustar a foto de perfil"
                className="group relative w-12 h-12 rounded-full border-2 border-orange-500 bg-neutral-900 flex items-center justify-center shrink-0 shadow-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 focus:ring-offset-neutral-950 transition cursor-pointer hover:border-orange-400 active:scale-95"
              >
                <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                  {user.fotoPerfil || foto ? (
                    <img
                      src={user.fotoPerfil || foto}
                      alt="Perfil"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-white font-black text-lg uppercase">
                      {(user?.nome || 'Aluno').charAt(0)}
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
                <h2 className="text-lg md:text-xl font-black text-white tracking-tight">
                  Olá, {user?.nome || 'Aluno'}!
                </h2>
                <button
                  type="button"
                  onClick={() => setModalFotoDashboardOpen(true)}
                  className="text-[10px] text-orange-400/90 hover:text-orange-300 hover:underline flex items-center gap-1 font-semibold transition cursor-pointer mt-0.5"
                >
                  <Camera className="w-3 h-3" />
                  <span>Alterar foto de perfil</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setShowBellNotificationsModal(true);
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

            {renderTodayTrainingStatus()}
          </div>
        </div>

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
                <span className="capitalize">Tipo: Competidor</span>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <div className="w-4 h-4 rounded bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500 text-[10px] shrink-0 font-bold">✓</div>
                <span>Graduação: <strong className="text-orange-400 uppercase text-[11px]">{formatFaixaDisplay(currentStudent.faixa)}</strong></span>
              </div>
            </div>
          </div>
          
          <div className="mt-4 pt-3 border-t border-neutral-900 text-left">
            {(() => {
              const f = currentStudent.faixa.toLowerCase();
              let mainColor = '#4b5563'; // neutral-600
              let tipColor = '#000000'; // black sleeve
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
                tipColor = '#dc2626'; // red sleeve for black belt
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

              const getFaixaContainerStyle = (faixa: string) => {
                const f = faixa.toLowerCase();
                if (f.includes('branca') || f.includes('branco')) {
                  return {
                    bg: 'bg-[#fafafa]',
                    border: 'border-neutral-400 border-2',
                    shadow: 'shadow-[0_0_8px_rgba(150,150,150,0.4)]'
                  };
                }
                return {
                  bg: 'bg-[#eeeeee]',
                  border: 'border-white border-2',
                  shadow: 'shadow-[0_0_8px_rgba(255,255,255,0.45)]'
                };
              };
              const style = getFaixaContainerStyle(currentStudent.faixa);

              return (
                <div 
                  className={`w-full h-8 rounded-xl p-[2px] ${style.bg} ${style.border} ${style.shadow} relative overflow-hidden flex items-center`} 
                  title={`Faixa ${currentStudent.faixa}`}
                >
                  <div className="w-full h-full rounded-lg relative overflow-hidden flex">
                    <div className="w-full h-full flex items-center justify-between" style={{ backgroundColor: mainColor }}>
                      <span className={`text-[10px] uppercase font-black tracking-widest pl-3 flex items-center gap-1.5 ${textColor}`}>
                        <span>🥋 Faixa Atual</span>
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

  return (
    <div className="space-y-6">
      {/* TABS HEADER ALUNO - UNIVERSAL HAMBURGER BUTTON */}
      <div className="sticky top-[64px] z-40 bg-[#0c0c0c] py-2">
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="w-full bg-[#141414] border border-neutral-800 text-white font-bold py-3.5 px-4 rounded-2xl flex items-center justify-between shadow-lg active:scale-[0.98] transition cursor-pointer"
        >
          <Menu className="w-5 h-5 text-orange-500 shrink-0" />
          <span className="text-sm font-black uppercase tracking-wider text-center flex-1">
            {[
              { id: 'inicio', label: 'Início' },
              { id: 'calendario', label: 'Meu Calendário' },
              { id: 'documentos', label: 'Meus Documentos' },
              { id: 'gamificacao', label: 'Gamificação, Metas & Conquistas' },
              { id: 'carteira', label: 'Carteira Virtual' },
              { id: 'historicoPresencas', label: 'Registro de Presença (Entrada)' },
              { id: 'provas', label: 'Provas' },
              { id: 'aniversariantes', label: 'Aniversariantes' },
              { id: 'videos', label: 'VÍDEO AULAS / AO VIVO' },
              { id: 'certificados', label: 'Certificados e Contratos' },
              { id: 'cadastro', label: 'Meu Cadastro' },
            ].find((t) => t.id === activeTab)?.label || ((activeTab as any) === 'competicao' || (activeTab as any) === 'rankingPresenca' ? 'Gamificação, Metas & Conquistas' : 'Início')}
          </span>
          <div className="w-5 h-5" />
        </button>
      </div>

      {/* MOBILE FULLSCREEN OVERLAY MENU */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[9999] flex flex-col justify-start p-6 overflow-y-auto animate-fade-in text-left">
          <div className="flex items-center justify-between border-b border-neutral-900 pb-4 mb-6">
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-orange-500" />
              <span className="font-black text-white text-sm tracking-widest uppercase">ÁREA DO ALUNO</span>
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className={`py-1.5 px-3 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-[10px] font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1 ${themeClasses?.text || 'text-orange-500'}`}
            >
              <X className="w-3.5 h-3.5" />
              <span>Fechar</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg mx-auto w-full pt-4 pb-12">
            {[
              { id: 'inicio', label: 'Início', icon: Home },
              { id: 'calendario', label: 'Meu Calendário', icon: Calendar },
              { id: 'documentos', label: 'Meus Documentos', icon: FileText },
              { id: 'gamificacao', label: 'Gamificação, Metas & Conquistas', icon: Trophy },
              { id: 'carteira', label: 'Carteira Virtual', icon: Wallet },
              { id: 'historicoPresencas', label: 'Registro de Entrada', icon: Clock },
              { id: 'provas', label: 'Provas', icon: ClipboardList },
              { id: 'aniversariantes', label: 'Aniversariantes', icon: Gift },
              { id: 'videos', label: 'VÍDEO AULAS / AO VIVO', icon: PlayCircle },
              { id: 'certificados', label: 'Certificados e Contratos', icon: FileText },
              { id: 'cadastro', label: 'Meu Cadastro', icon: UserIcon },
            ].map((tab) => {

              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id as any);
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

      {/* PANES CONTENT */}
      {currentStudent ? (
        <div className="space-y-6">
          {/* USER WELCOME HEADER BLOCK (O Bloco Geral) */}
          {renderProfileWelcomeBlock()}

          {/* DYNAMIC CAROUSEL SLOTS BASED ON PREFERENCE */}
          {publicidadePosicao === 'topo' ? renderPublicidade() : renderNormalCarousel()}

          {/* INICIO TAB */}
          {activeTab === 'inicio' && (
            <div className="space-y-6 animate-fade-in text-left">
              {/* PROVAS PROGRAMADAS — AGUARDANDO LIBERAÇÃO */}
              {scheduledExams.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-amber-400" />
                      <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                        <span>Provas Programadas</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          {scheduledExams.length}
                        </span>
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('provas')}
                      className="text-[11px] font-bold text-neutral-400 hover:text-amber-300 transition flex items-center gap-1 cursor-pointer"
                    >
                      <span>Ver na aba Provas</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {scheduledExams.map((exam) => {
                      const releaseMs = getExamReleaseMs(exam);
                      const { releaseFormatted, limitDateTimeFormatted } = getExamDateRange(exam);
                      const qTotal = exam.questoes?.length || exam.questoesCount || 0;

                      return (
                        <div
                          key={exam.id}
                          className="p-4 sm:p-5 rounded-2xl border border-amber-500/35 bg-gradient-to-r from-[#1a1610] via-[#141414] to-[#17130d] shadow-lg shadow-amber-950/10 space-y-4"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 py-0.5 px-2.5 rounded-md border border-amber-500/40 flex items-center gap-1.5">
                                  <CalendarClock className="w-3 h-3" />
                                  PROVA PROGRAMADA — AGUARDANDO LIBERAÇÃO
                                </span>
                                <span className="text-[9px] font-extrabold uppercase tracking-widest bg-neutral-900 text-neutral-300 py-0.5 px-2 rounded-md border border-neutral-800">
                                  {exam.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}
                                </span>
                              </div>

                              <h4 className="text-sm sm:text-base font-black text-white truncate" title={exam.tituloProva}>
                                {exam.tituloProva}
                              </h4>

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-400">
                                {exam.enviadoPor && (
                                  <span>
                                    Professor responsável: <strong className="text-neutral-200">{exam.enviadoPor}</strong>
                                  </span>
                                )}
                                <span>•</span>
                                <span>
                                  Liberação prevista: <strong className="text-amber-300">{releaseFormatted || 'Em breve'}</strong>
                                </span>
                                {qTotal > 0 && (
                                  <>
                                    <span>•</span>
                                    <span>
                                      Questões: <strong className="text-neutral-200">{qTotal}</strong>
                                    </span>
                                  </>
                                )}
                                {exam.prazoDias && (
                                  <>
                                    <span>•</span>
                                    <span>
                                      Prazo após liberação: <strong className="text-neutral-200">{exam.prazoDias} dia(s)</strong>
                                      {limitDateTimeFormatted ? ` (até ${limitDateTimeFormatted})` : ''}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="px-3.5 py-2 rounded-xl bg-neutral-900/90 border border-neutral-800 text-neutral-400 font-bold text-[11px] flex items-center justify-center gap-1.5 shrink-0 select-none">
                              <Lock className="w-3.5 h-3.5 text-amber-400" />
                              <span>Aguardando Liberação Oficial</span>
                            </div>
                          </div>

                          <ScheduledReleaseCountdown
                            releaseMs={releaseMs}
                            variant="dashboard"
                            onReleaseReached={() => onRefreshExamOnRelease?.(exam.id)}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* DESTAQUE DE PROVAS/DESAFIOS PENDENTES COM CONTAGEM REGRESSIVA */}
              {pendingExams.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-ping" />
                      <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-orange-500" />
                        <span>Desafios & Provas Pendentes</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-orange-500/20 text-orange-400 border border-orange-500/30">
                          {pendingExams.length}
                        </span>
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('provas')}
                      className="text-[11px] font-bold text-neutral-400 hover:text-orange-400 transition flex items-center gap-1 cursor-pointer"
                    >
                      <span>Ver todas</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {pendingExams.map((exam) => {
                      const deadlineMs = getExamDeadlineMs(exam);
                      const isExpired = isExamExpired(exam, serverNow);
                      const retakeInfo = exam.refazerLiberadoFlags && currentStudent && exam.refazerLiberadoFlags[currentStudent.id];
                      const isRetake = Boolean(retakeInfo && retakeInfo.vezesLiberadas >= 1);
                      const { limitFormatted } = getExamDateRange(exam);
                      const qCount = exam.questoes?.length || exam.questoesCount || 0;
                      const isSyncingQuestions = (!exam.questoes || exam.questoes.length === 0) && (exam.questoesCount ?? 0) > 0;
                      const wasScheduledRelease = Boolean(exam.dataLiberacaoProgramadaISO);

                      return (
                        <div
                          key={exam.id}
                          className={`p-4 sm:p-5 rounded-2xl border transition-all ${
                            isExpired
                              ? 'bg-neutral-900/60 border-red-500/30'
                              : 'bg-gradient-to-r from-[#171717] via-[#141414] to-[#1a1412] border-orange-500/30 shadow-lg shadow-orange-950/10 hover:border-orange-500/50'
                          } flex flex-col lg:flex-row lg:items-center justify-between gap-4`}
                        >
                          {/* INFORMAÇÕES DA PROVA */}
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[9px] font-extrabold uppercase tracking-widest bg-neutral-900 text-neutral-300 py-0.5 px-2 rounded-md border border-neutral-800">
                                {exam.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}
                              </span>

                              {!isExpired && wasScheduledRelease && (
                                <span className="text-[9px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-300 py-0.5 px-2 rounded-md border border-emerald-500/35 flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> PROVA LIBERADA — DISPONÍVEL PARA REALIZAÇÃO
                                </span>
                              )}

                              {isRetake && (
                                <span className="text-[9px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 py-0.5 px-2 rounded-md border border-orange-500/30 flex items-center gap-1 animate-pulse">
                                  <RotateCcw className="w-3 h-3" /> 2ª Tentativa Liberada
                                </span>
                              )}

                              {isExpired ? (
                                <span className="text-[9px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 py-0.5 px-2 rounded-md border border-red-500/40 flex items-center gap-1">
                                  <Lock className="w-3 h-3" /> Prazo Encerrado
                                </span>
                              ) : (
                                <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 py-0.5 px-2 rounded-md border border-amber-500/30 flex items-center gap-1">
                                  <Sparkles className="w-3 h-3" /> Pendente de Envio
                                </span>
                              )}
                            </div>

                            <h4 className="text-sm sm:text-base font-black text-white truncate" title={exam.tituloProva}>
                              {exam.tituloProva}
                            </h4>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-400">
                              <span>
                                Questões: <strong className="text-neutral-200">{qCount}</strong>
                              </span>
                              <span>•</span>
                              <span>
                                Pontuação: <strong className="text-neutral-200">{exam.pontuacaoTotal || 0} pts</strong>
                              </span>
                              {exam.enviadoPor && (
                                <>
                                  <span>•</span>
                                  <span className="truncate">
                                    Por: <strong className="text-neutral-200">{exam.enviadoPor}</strong>
                                  </span>
                                </>
                              )}
                              {exam.prazoDias && (
                                <>
                                  <span>•</span>
                                  <span className="text-neutral-400">
                                    Limite: <strong className="text-orange-400">{limitFormatted}</strong>
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* CONTAGEM REGRESSIVA + BOTÃO DE AÇÃO */}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                            <ExamCountdown deadlineMs={deadlineMs} variant="banner" />

                            {isExpired ? (
                              <div className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0">
                                <Lock className="w-3.5 h-3.5" />
                                <span>Encerrado</span>
                              </div>
                            ) : isSyncingQuestions ? (
                              <button
                                type="button"
                                onClick={() => onRefreshExamOnRelease?.(exam.id)}
                                className="bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-black text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                              >
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Carregando questões...</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStartExam(exam)}
                                className="bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 active:scale-95 text-white font-black text-xs sm:text-sm py-2.5 px-5 rounded-xl shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                              >
                                {isRetake ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-white" />}
                                <span>{isRetake ? 'Refazer Desafio' : 'Responder Agora'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. FREQUENCY SUMMARY */}
                <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md space-y-4 text-left">
                  <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
                    <div className="flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-amber-500" />
                      <span className="text-neutral-200 font-extrabold text-sm uppercase tracking-wider">
                        Resumo de Frequência
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-orange-400 uppercase bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
                      {new Date(anoAtual, mesAtualNum - 1, 1).toLocaleString('pt-BR', { month: 'long' })} / {anoAtual}
                    </span>
                  </div>

                  {/* 3 METRIC CARDS IN GRID: MENSAL, ÚLTIMOS 30 DIAS, CICLO */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* A) FREQUÊNCIA MENSAL */}
                    <div className="bg-neutral-900/80 p-3 rounded-xl border border-neutral-800 flex flex-col justify-between">
                      <div>
                        <span className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-wider block">
                          Frequência Mensal
                        </span>
                        <div className="mt-2 space-y-0.5">
                          <p className="text-xs text-neutral-300 font-medium">
                            Presenças: <strong className="text-emerald-400 font-bold">{metricsMes.presencas}</strong>
                          </p>
                          <p className="text-xs text-neutral-300 font-medium">
                            Faltas: <strong className="text-red-400 font-bold">{metricsMes.faltas}</strong>
                          </p>
                        </div>
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-neutral-800/60 flex items-center justify-between">
                        <span className="text-[9px] text-neutral-400 font-bold uppercase">Aproveitamento</span>
                        <span className="text-sm font-black text-emerald-400">{metricsMes.aproveitamento}%</span>
                      </div>
                    </div>

                    {/* B) ÚLTIMOS 30 DIAS */}
                    <div className="bg-neutral-900/80 p-3 rounded-xl border border-neutral-800 flex flex-col justify-between">
                      <div>
                        <span className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-wider block">
                          Últimos 30 Dias
                        </span>
                        <div className="mt-2 space-y-0.5">
                          <p className="text-xs text-neutral-300 font-medium">
                            Presenças: <strong className="text-emerald-400 font-bold">{metrics30Dias.presencas}</strong>
                          </p>
                          <p className="text-xs text-neutral-300 font-medium">
                            Faltas: <strong className="text-red-400 font-bold">{metrics30Dias.faltas}</strong>
                          </p>
                        </div>
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-neutral-800/60 flex items-center justify-between">
                        <span className="text-[9px] text-neutral-400 font-bold uppercase">Aproveitamento</span>
                        <span className="text-sm font-black text-emerald-400">{metrics30Dias.aproveitamento}%</span>
                      </div>
                    </div>

                    {/* C) FREQUÊNCIA DO CICLO */}
                    <div className="bg-neutral-900/80 p-3 rounded-xl border border-neutral-800 flex flex-col justify-between">
                      <div>
                        <span className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-wider block">
                          Frequência do Ciclo
                        </span>
                        <div className="mt-2 space-y-0.5">
                          <p className="text-xs text-neutral-300 font-medium">
                            Presenças: <strong className="text-emerald-400 font-bold">{metricsCiclo.presencas}</strong>
                          </p>
                          <p className="text-xs text-neutral-300 font-medium">
                            Faltas: <strong className="text-red-400 font-bold">{metricsCiclo.faltas}</strong>
                          </p>
                        </div>
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-neutral-800/60 flex items-center justify-between">
                        <span className="text-[9px] text-neutral-400 font-bold uppercase">Ciclo Ativo</span>
                        <span className="text-sm font-black text-orange-400">{metricsCiclo.aproveitamento}%</span>
                      </div>
                    </div>
                  </div>

                  {/* DYNAMIC PROGRESS BAR */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-[11px] font-bold text-neutral-400">
                      <span>Consistência no Ciclo Semestral</span>
                      <span className="text-orange-400 font-black">{barPercentage}%</span>
                    </div>
                    <div className="w-full bg-neutral-900 h-2.5 rounded-full overflow-hidden border border-neutral-800/50">
                      <div
                        className="bg-gradient-to-r from-orange-500 via-amber-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${barPercentage}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-neutral-400 font-medium">
                      Acompanhe sua consistência e evolução ao longo do ciclo de avaliação.
                    </p>
                  </div>
                </div>

                {/* 2. CALENDAR-STYLE DAY/WEEK INDICATOR */}
                <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md space-y-2 text-left">
                  <span className="text-[10px] text-neutral-400 font-black uppercase tracking-wider block">
                    Cronograma de Hoje
                  </span>
                  <div className="grid grid-cols-7 gap-1 sm:gap-1.5 bg-neutral-950/60 p-1.5 sm:p-2 rounded-xl border border-neutral-850/60 text-center">
                    {(() => {
                      const spInfo = getSaoPauloDateInfo();
                      const todayWeekday = spInfo.dayOfWeek; // 0 = Dom, 1 = Seg, ..., 6 = Sab
                      const [tYear, tMonth, tDay] = spInfo.dateStr.split('-').map(Number);
                      const todayDate = new Date(tYear, tMonth - 1, tDay, 12, 0, 0);
                      const startOfWeek = new Date(todayDate);
                      const dayDiff = todayWeekday === 0 ? -6 : 1 - todayWeekday;
                      startOfWeek.setDate(todayDate.getDate() + dayDiff);

                      return Array.from({ length: 7 }, (_, i) => {
                        const d = new Date(startOfWeek);
                        d.setDate(startOfWeek.getDate() + i);
                        const dSpInfo = getSaoPauloDateInfo(d);
                        const dayNames = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
                        const isToday = dSpInfo.dateStr === spInfo.dateStr;
                        const dayNumber = parseInt(dSpInfo.dateStr.split('-')[2], 10);
                        return (
                          <div
                            key={i}
                            className={`py-1.5 sm:py-2 px-0.5 sm:px-1 rounded-xl transition flex flex-col items-center gap-0.5 sm:gap-1 select-none min-w-0 ${
                              isToday
                                ? 'bg-gradient-to-br from-orange-500 to-red-600 text-white shadow-lg shadow-orange-500/25 ring-2 ring-orange-500/30'
                                : 'bg-neutral-900/60 text-neutral-400 hover:text-white'
                            }`}
                          >
                            <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-tight opacity-80 truncate w-full">{dayNames[i]}</span>
                            <span className="text-xs sm:text-sm font-black tracking-tight">{dayNumber}</span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>

              {/* PUBLICIDADE CAROUSEL PATROCINADA - AGORA NO TOPO */}
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}

              {/* GAMIFICAÇÃO, METAS & CONQUISTAS QUICK ACCESS BANNER */}
              {(() => {
                const isNegative = (gamifProfile?.xpTotal || 0) < 0;
                return (
                  <div
                    onClick={() => setActiveTab('gamificacao')}
                    className={`p-5 rounded-2xl transition-all cursor-pointer group text-left relative overflow-hidden ${
                      isNegative
                        ? 'bg-gradient-to-r from-[#200f0f] via-[#241212] to-[#1c0d0d] border-2 border-red-500 shadow-[0_0_30px_rgba(239,68,68,0.35)] animate-pulse'
                        : 'bg-gradient-to-r from-[#181818] via-[#1c1815] to-[#20150f] border border-orange-500/30 hover:border-orange-500/60 shadow-lg shadow-orange-500/5 hover:shadow-orange-500/15'
                    }`}
                  >
                    <div className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-2xl pointer-events-none transition-all ${
                      isNegative ? 'bg-red-500/15 group-hover:bg-red-500/25' : 'bg-orange-500/10 group-hover:bg-orange-500/20'
                    }`} />
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
                      <div className="flex items-center gap-3.5">
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg transition-transform shrink-0 ${
                          isNegative
                            ? 'bg-gradient-to-br from-red-600 to-rose-700 text-white shadow-red-600/40 border border-red-400 group-hover:scale-105'
                            : 'bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-orange-500/30 group-hover:scale-105'
                        }`}>
                          {isNegative ? <AlertTriangle className="w-6 h-6 animate-bounce text-red-100" /> : <Trophy className="w-6 h-6 animate-pulse" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {isNegative ? (
                              <span className="text-[10px] font-black uppercase tracking-widest text-white bg-red-600 px-2 py-0.5 rounded border border-red-500 shadow-sm animate-pulse">
                                ⚠️ XP NEGATIVO • PUNIÇÃO ATIVA
                              </span>
                            ) : (
                              <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                                ACBJJ PRO • Nível {gamifProfile?.nivel || 1}
                              </span>
                            )}
                            {Boolean(gamifProfile?.sequencia?.semanas && gamifProfile.sequencia.semanas > 0) && (
                              <span className="text-[10px] font-bold text-amber-400 flex items-center gap-1">
                                <Flame className="w-3.5 h-3.5 text-orange-500" />
                                {gamifProfile?.sequencia?.semanas} {gamifProfile?.sequencia?.semanas === 1 ? 'sem. ativa' : 'sem. ativas'}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-black text-white mt-1 flex items-center gap-1.5">
                            <span>Gamificação, Metas & Conquistas</span>
                            <span className="text-xs text-neutral-400 font-medium">({gamifProfile?.tituloNivel || 'Iniciante do Tatame'})</span>
                          </h3>
                          <p className="text-xs text-neutral-300 mt-0.5">
                            {isNegative ? (
                              <>
                                <strong className="text-red-400 font-black text-sm">{gamifProfile?.xpTotal || 0} XP</strong> • Saldo negativo por falta oficializada (-100 XP por falta). Clique para ver o extrato.
                              </>
                            ) : (
                              <>
                                <strong className="text-amber-400 font-extrabold">{gamifProfile?.xpTotal || 0} XP</strong> acumulados • {gamifProfile?.conquistas?.filter((c: any) => c.desbloqueada).length || 0} conquistas desbloqueadas • Competição & Ranking
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 self-end sm:self-center">
                        <div className="hidden md:block text-right">
                          <div className="text-[10px] font-bold text-neutral-400">Progresso do Nível</div>
                          <div className="w-28 bg-neutral-900 h-2 rounded-full overflow-hidden border border-neutral-800 mt-1">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isNegative
                                  ? 'bg-red-600'
                                  : 'bg-gradient-to-r from-orange-500 to-amber-500'
                              }`}
                              style={{ width: `${isNegative ? 0 : (gamifProfile?.progressoNivelPct || 0)}%` }}
                            />
                          </div>
                        </div>
                        <button className={`text-xs font-black uppercase tracking-wider py-2.5 px-4 rounded-xl transition flex items-center gap-2 cursor-pointer shadow-md ${
                          isNegative
                            ? 'bg-red-600/30 group-hover:bg-red-600 text-red-300 group-hover:text-white border border-red-500/60'
                            : 'bg-orange-500/20 group-hover:bg-orange-500 text-orange-400 group-hover:text-white border border-orange-500/40'
                        }`}>
                          <span>Acessar Painel</span>
                          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* MEUS DOCUMENTOS & SOLICITAÇÕES QUICK ACCESS BANNER */}
              {(() => {
                const userCpfClean = (user.cpf || currentStudent?.cpf || '').replace(/\D/g, '');
                const myDocs = (studentDocuments || []).filter((doc) => {
                  if (currentStudent && (String(doc.alunoId) === String(currentStudent.id) || Number(doc.alunoId) === Number(currentStudent.id))) return true;
                  if (currentStudent?.usuarioId && (String(doc.alunoId) === String(currentStudent.usuarioId) || Number(doc.alunoId) === Number(currentStudent.usuarioId))) return true;
                  if (String(doc.alunoId) === String(user.id) || Number(doc.alunoId) === Number(user.id)) return true;
                  if (userCpfClean && doc.alunoCpf && doc.alunoCpf.replace(/\D/g, '') === userCpfClean) return true;
                  if (doc.alunoNome && user.nome && doc.alunoNome.trim().toLowerCase() === user.nome.trim().toLowerCase()) return true;
                  return false;
                });
                const pendingCount = myDocs.filter((d) => d.status === 'pendente').length;
                const rejectedCount = myDocs.filter((d) => d.status === 'rejeitado').length;
                const inAnalysisCount = myDocs.filter((d) => d.status === 'em_analise').length;
                const approvedCount = myDocs.filter((d) => d.status === 'aprovado').length;
                const hasUrgent = pendingCount > 0 || rejectedCount > 0;

                return (
                  <div
                    onClick={() => setActiveTab('documentos')}
                    className={`p-5 rounded-2xl border transition-all cursor-pointer group text-left relative overflow-hidden shadow-lg ${
                      hasUrgent
                        ? 'bg-gradient-to-r from-[#201111] via-[#1c1515] to-[#181414] border-red-500/40 hover:border-red-500/70 shadow-red-500/10'
                        : 'bg-gradient-to-r from-[#181818] via-[#1c1815] to-[#20150f] border-orange-500/30 hover:border-orange-500/60 shadow-orange-500/5'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
                      <div className="flex items-center gap-3.5">
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform shrink-0 ${
                          hasUrgent
                            ? 'bg-gradient-to-br from-red-600 to-rose-700 shadow-red-600/30'
                            : 'bg-gradient-to-br from-orange-500 to-amber-600 shadow-orange-500/30'
                        }`}>
                          <FileText className="w-6 h-6" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded border ${
                              hasUrgent
                                ? 'text-red-400 bg-red-500/15 border-red-500/30'
                                : 'text-orange-400 bg-orange-500/10 border-orange-500/20'
                            }`}>
                              {hasUrgent ? 'Ação Necessária' : 'Documentação Oficial'}
                            </span>
                            {hasUrgent && (
                              <span className="text-[10px] font-bold text-red-400 flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 animate-bounce" />
                                {pendingCount + rejectedCount} pendência(s)
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-black text-white mt-1 flex items-center gap-1.5">
                            <span>Meus Documentos & Solicitações</span>
                          </h3>
                          <p className="text-xs text-neutral-300 mt-0.5">
                            {hasUrgent 
                              ? `${pendingCount + rejectedCount} solicitação(ões) da administração aguardando envio ou correção.`
                              : `${approvedCount} documento(s) aprovado(s) • ${inAnalysisCount} em análise`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-center">
                        <button className={`text-xs font-black uppercase tracking-wider py-2.5 px-4 rounded-xl transition flex items-center gap-2 cursor-pointer shadow-md ${
                          hasUrgent
                            ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/20'
                            : 'bg-orange-500/20 group-hover:bg-orange-500 text-orange-400 group-hover:text-white border border-orange-500/40'
                        }`}>
                          <span>{hasUrgent ? 'Resolver Pendências' : 'Acessar Documentos'}</span>
                          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* OTHER STATS GRID */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md text-left">
                  <span className="text-neutral-400 text-[10px] font-extrabold uppercase tracking-widest block">Tempo de Treino</span>
                  <p className="text-lg font-black text-rose-500 mt-2 truncate">
                    {(() => {
                      if (!currentStudent.dataInicioTreino) return 'Não inf.';
                      const inicio = new Date(currentStudent.dataInicioTreino);
                      if (isNaN(inicio.getTime())) return 'Não inf.';
                      const hoje = new Date();
                      const diffAnos = hoje.getFullYear() - inicio.getFullYear();
                      const diffMeses = hoje.getMonth() - inicio.getMonth();
                      const totalMeses = diffAnos * 12 + diffMeses;
                      if (totalMeses <= 0) return '1 mês';
                      if (totalMeses === 1) return '1 mês';
                      if (totalMeses < 12) return `${totalMeses} meses`;
                      const anos = Math.floor(totalMeses / 12);
                      const restos = totalMeses % 12;
                      if (restos === 0) return `${anos} ${anos === 1 ? 'ano' : 'anos'}`;
                      return `${anos} ${anos === 1 ? 'ano' : 'anos'} e ${restos} ${restos === 1 ? 'mês' : 'meses'}`;
                    })()}
                  </p>
                </div>
                <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md text-left">
                  <span className="text-neutral-400 text-[10px] font-extrabold uppercase tracking-widest block">Graduação</span>
                  <p className="text-lg font-black text-orange-500 mt-2 truncate">🥋 {formatFaixaDisplay(currentStudent.faixa)}</p>
                </div>
                <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md text-left">
                  <span className="text-neutral-400 text-[10px] font-extrabold uppercase tracking-widest block">Comp. Pontos</span>
                  <p className="text-lg font-black text-amber-500 mt-2">{pontosCompeticao} pts</p>
                </div>
                <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md text-left">
                  <span className="text-neutral-400 text-[10px] font-extrabold uppercase tracking-widest block">Média Teórica</span>
                  <p className="text-lg font-black text-blue-500 mt-2">{mediaAvaliacao}</p>
                </div>
              </div>

              {/* ANIVERSARIANTES HOJE */}
              {getAniversariantesHoje().length > 0 && (
                <div className="bg-[#141414] p-5 rounded-2xl border border-yellow-500/20 bg-gradient-to-r from-yellow-500/5 to-orange-500/5 shadow-md">
                  <div className="flex items-center gap-2 mb-3 text-amber-500">
                    <Gift className="w-5 h-5" />
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Aniversariante de Hoje!</h3>
                  </div>
                  {getAniversariantesHoje().map((a) => (
                    <div key={a.id} className="flex justify-between items-center bg-neutral-900/60 p-3.5 rounded-xl border border-neutral-850">
                      <span className="text-white text-sm font-semibold">🥋 {a.nome}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* CALENDARIO DE FREQUENCIA */}
              <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
                <div className="flex justify-between items-center mb-4 border-b border-neutral-900 pb-3">
                  <div className="flex items-center gap-2 text-orange-500">
                    <Calendar className="w-5 h-5" />
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Grade de Frequência</h3>
                  </div>
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
                    className="bg-[#1a1a1a] text-xs text-white border border-neutral-800 rounded-lg py-1 px-2 focus:border-orange-500 outline-none cursor-pointer"
                  >
                    {meses.map((m, i) => (
                      <option key={i} value={i}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <FrequencyCalendar
                  student={currentStudent}
                  confirmedDates={allUniqueConfirmedDates}
                  justificativasFaltas={justificativasFaltas}
                  selectedMonth={selectedMonth}
                />
              </div>

              {/* CRONOGRAMA DE TREINOS DA SEMANA (ESTUDANTE) */}
              <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md text-left flex flex-col min-h-[250px]">
                <div className="flex items-center justify-between gap-2 mb-4 border-b border-neutral-900 pb-3 shrink-0">
                  <div className="flex items-center gap-2 text-orange-500">
                    <Calendar className="w-5.5 h-5.5 text-orange-500 shrink-0" />
                    <div>
                      <h3 className="text-base font-bold text-white uppercase tracking-wider">Cronograma de Treinos da Semana</h3>
                      <p className="text-xs text-neutral-400 mt-0.5 font-medium">Confira a agenda e a confirmação de treinos da sua grade oficial</p>
                    </div>
                  </div>
                  <span className="text-[10px] text-neutral-400 font-semibold bg-neutral-900/80 px-2.5 py-1 rounded-full border border-neutral-800 shrink-0">
                    {studentSchedules ? studentSchedules.length : 0} {studentSchedules?.length === 1 ? 'aula' : 'aulas'}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto max-h-[500px] pr-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {assignedTurmasData.turmas.length === 0 ? (
                      <div className="col-span-full text-center py-10 px-4 bg-neutral-900/50 border border-neutral-800 rounded-xl space-y-2">
                        <AlertTriangle className="w-8 h-8 text-yellow-500 mx-auto" />
                        <h4 className="text-sm font-bold text-neutral-300 uppercase tracking-wider">Nenhuma Turma Vinculada</h4>
                        <p className="text-xs text-neutral-500 max-w-md mx-auto">
                          Você ainda não está matriculado em nenhuma turma no sistema. Entre em contato com a recepção ou com seu professor para regularizar sua matrícula e visualizar sua grade de treinos.
                        </p>
                      </div>
                    ) : studentSchedules && studentSchedules.length > 0 ? (
                      studentSchedules.map((item) => {
                        const linkedTurma = turmas?.find(
                          (t) =>
                            String(t.id).trim().toLowerCase() === String((item as any).turmaId || item.id).trim().toLowerCase() ||
                            (t.nome && item.nomeTurma && normalizeText(t.nome) === normalizeText(item.nomeTurma))
                        );

                        const rawTurmaNome =
                          item.nomeTurma ||
                          (item as any).nome ||
                          linkedTurma?.nome ||
                          'Turma Geral';

                        const turmaNome = rawTurmaNome.toUpperCase();

                        const resp = getTurmaOperationalResponsible(item, usuarios);

                        const hasInstrutor = resp ? resp.cargo === 'instrutor' : Boolean(
                          item.instrutorId ||
                          item.instrutorNome ||
                          (item as any).instrutor ||
                          (item as any).instrutorResponsavelNome ||
                          linkedTurma?.instrutorId ||
                          linkedTurma?.instrutorNome ||
                          linkedTurma?.instrutorResponsavelNome
                        );

                        const instrutorDisplay = resp?.cargo === 'instrutor'
                          ? resp.nome.toUpperCase()
                          : (
                              item.instrutorNome ||
                              (item as any).instrutor ||
                              (item as any).instrutorResponsavelNome ||
                              linkedTurma?.instrutorNome ||
                              linkedTurma?.instrutorResponsavelNome ||
                              ''
                            )
                              .replace(/Y+URI/gi, 'YURI')
                              .replace(/\bURI\b/gi, 'YURI')
                              .toUpperCase();

                        const profDisplay = resp?.cargo === 'professor'
                          ? resp.nome.toUpperCase()
                          : (
                              item.professorNome ||
                              (item as any).professor ||
                              (item as any).professorResponsavelNome ||
                              linkedTurma?.professorNome ||
                              linkedTurma?.professorResponsavelNome ||
                              'Não informado'
                            )
                              .replace(/Y+URI/gi, 'YURI')
                              .replace(/\bURI\b/gi, 'YURI')
                              .toUpperCase();

                        const diaSemana = item.diaSemana || linkedTurma?.diaSemana || '';
                        const horario = item.horario || linkedTurma?.horario || '';
                        const cancelInfo = checkWeeklyClassCancellation(
                          {
                            ...item,
                            turmaId: (item as any).turmaId || item.id || linkedTurma?.id,
                            diaSemana,
                            horario,
                            status: item.status || linkedTurma?.status,
                          },
                          aulasCanceladas
                        );
                        const isTotalmenteCancelada = cancelInfo.isFullyCancelled || item.status === 'cancelado' || linkedTurma?.status === 'cancelado';
                        const temCancelamento = cancelInfo.isCancelled;

                        return (
                          <div
                            key={item.id}
                            className={`p-4 rounded-xl border flex flex-col justify-between gap-3 text-xs shadow-sm transition ${
                              isTotalmenteCancelada
                                ? 'bg-[#181414] border-red-900/40 hover:border-red-700/60'
                                : 'bg-[#1a1a1a] border-neutral-800/80 hover:border-neutral-700'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 border-b border-neutral-800/60 pb-2">
                              {/* 1. Nome da Aula / Turma */}
                              <div className={`font-extrabold text-xs sm:text-sm tracking-tight uppercase leading-snug break-words ${isTotalmenteCancelada ? 'line-through text-neutral-400' : 'text-white'}`}>
                                {turmaNome}
                              </div>

                              <span
                                className={`text-[9px] font-extrabold uppercase py-1 px-2.5 rounded-lg border tracking-wide select-none shrink-0 ${
                                  isTotalmenteCancelada
                                    ? 'bg-red-500/15 text-red-400 border-red-500/30'
                                    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                }`}
                              >
                                {isTotalmenteCancelada ? 'Cancelada' : 'Confirmado'}
                              </span>
                            </div>

                            <div className="text-left space-y-1.5 pt-0.5">
                              {/* 2. Responsável Operacional: Se tem Instrutor, mostra APENAS Instrutor. Se não, mostra Professor */}
                              {hasInstrutor && instrutorDisplay ? (
                                <div className="text-xs text-sky-400 font-bold tracking-normal flex items-center gap-1.5 break-words">
                                  <span className="shrink-0 text-sm">🥋</span>
                                  <span className="break-words font-bold uppercase text-sky-400">Instrutor: {instrutorDisplay}</span>
                                </div>
                              ) : (
                                <div className="text-xs text-orange-500 font-bold tracking-normal flex items-center gap-1.5 break-words">
                                  <span className="shrink-0 text-sm">🥋</span>
                                  <span className="break-words font-bold uppercase text-orange-500">
                                    Professor: {profDisplay || 'Não informado'}
                                  </span>
                                </div>
                              )}

                              {/* 3. Dia da Semana */}
                              <div className="text-xs text-neutral-300 font-medium flex items-center gap-1.5 break-words">
                                <span className="shrink-0 text-sm">🗓️</span>
                                <span className="break-words">{formatDiasSemana(diaSemana)}</span>
                              </div>

                              {/* 4. Horário da Aula */}
                              <div className="text-xs text-neutral-400 font-medium flex items-center gap-1.5 break-words">
                                <span className="shrink-0 text-sm">⏰</span>
                                <span className="break-words">{horario}</span>
                              </div>

                              {/* Alerta de Cancelamento se houver */}
                              {temCancelamento && (
                                <div className="bg-red-500/10 border border-red-500/20 p-2.5 rounded-lg space-y-1 mt-1">
                                  <div className="text-[10px] font-bold text-red-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-400" />
                                    <span>
                                      {cancelInfo.isFullyCancelled
                                        ? 'Aula cancelada nesta semana'
                                        : `Cancelada em: ${cancelInfo.cancelledDays.map((cd) => cd.dayName).join(', ')}`}
                                    </span>
                                  </div>
                                  {cancelInfo.cancelledDays.map((cd, idx) => (
                                    <p key={idx} className="text-[10px] text-neutral-300">
                                      <span className="font-semibold text-neutral-400">{cd.dayName}:</span> {cd.motivo}
                                    </p>
                                  ))}
                                  {cancelInfo.cancelledDays.length === 0 && cancelInfo.primaryMotivo && (
                                    <p className="text-[10px] text-neutral-300">
                                      {cancelInfo.primaryMotivo}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Botão Ver no Calendário */}
                            <div className="pt-2 border-t border-neutral-850 flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => setActiveTab('calendario')}
                                className="text-[11px] font-bold text-orange-400 hover:text-orange-300 flex items-center gap-1.5 transition cursor-pointer"
                                title="Ver no calendário oficial"
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                <span>Ver no Calendário</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="col-span-full text-center py-8 text-xs text-neutral-500">
                        Nenhum treino agendado para as suas turmas nesta semana.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'calendario' && (
            <div className="space-y-6 animate-fade-in text-left">
              <CalendarioCompletoPane
                currentUser={user}
                turmas={turmas}
                trainingSchedules={trainingSchedules}
                alunos={alunos}
                provasEnviadas={provasEnviadas}
                usuarios={usuarios}
                themeKey="orange"
              />
            </div>
          )}

          {/* CARTEIRA VIRTUAL TAB */}
          {activeTab === 'carteira' && (
            <div className="space-y-6 animate-fade-in text-left max-w-xl mx-auto">
              <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md">
                <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900">
                  <Wallet className="w-5.5 h-5.5 text-orange-500" />
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider">💳 Carteira Virtual ACBJJ</h3>
                    <p className="text-xs text-neutral-400 mt-0.5">Sua identificação oficial de atleta da Arena do Competidor</p>
                  </div>
                </div>

                <CarteirinhaCard
                  user={user}
                  student={currentStudent}
                  config={getCarteirinhaConfig()}
                  userCardData={getUserCarteirinhaData(user.id, currentStudent || user)}
                  showPrintButton={true}
                  turmas={turmas}
                />

                <div className="mt-4 text-center">
                  <p className="text-[10px] text-neutral-500">
                    Apresente esta carteira virtual na entrada da academia ou durante campeonatos oficiais ACBJJ.
                  </p>
                </div>
              </div>
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* HISTÓRICO DE PRESENÇAS / ENTRADA FÍSICA TAB */}
          {activeTab === 'historicoPresencas' && (() => {
            const activeCred = currentStudent?.id
              ? getUserCredential('student', currentStudent.id, null, currentStudent)
              : getUserCredential('user', user.id, user, null);
            const activeAuthCode = (activeCred?.authCode || activeCred?.credentialId || '').toUpperCase();

            // SÃO PAULO DATE CALCULATION FOR PERIOD
            const [tYear, tMonth, tDay] = hojeStr.split('-').map(Number);
            const baseToday = new Date(tYear, tMonth - 1, tDay, 12, 0, 0);

            let daysBack = 60;
            if (presencaPeriodFilter === '7dias') daysBack = 7;
            if (presencaPeriodFilter === '30dias') daysBack = 30;

            // Generate absences for scheduled classes without confirmed check-in
            const periodFaltas: Array<{
              id: string;
              tipoItem: 'falta';
              data: string;
              horario: string;
              turma: string;
              professorResponsavel: string;
              faixaCargo: string;
              isJustificada: boolean;
              justificativa?: JustificativaFalta;
              statusJustificativa?: string;
              motivoJustificativa?: string;
              timestamp: number;
            }> = [];

            if (currentStudent) {
              for (let i = daysBack; i >= 1; i--) {
                const d = new Date(baseToday);
                d.setDate(baseToday.getDate() - i);
                const dSpInfo = getSaoPauloDateInfo(d);
                const dateStr = dSpInfo.dateStr;

                if (dateStr < effectiveApprovalDate) continue;

                const isPresent = allUniqueConfirmedDates.has(dateStr);
                const isPendingCheckin = checkinsPendentes.some(
                  (c) =>
                    (String(c.alunoId) === String(currentStudent.id) ||
                      Number(c.alunoId) === Number(currentStudent.id) ||
                      String(c.userId) === String(user.id)) &&
                    c.data === dateStr
                );

                if (!isPresent && !isPendingCheckin) {
                  const classCheck = isStudentClassDay(d);
                  if (classCheck.hasClass && !classCheck.isCancelled) {
                    const matchedJust = justificativasFaltas.find(
                      (j) =>
                        (String(j.alunoId) === String(currentStudent.id) ||
                          Number(j.alunoId) === Number(currentStudent.id) ||
                          String(j.userId) === String(user.id)) &&
                        j.data === dateStr
                    );

                    const isJustificada = Boolean(
                      matchedJust && (matchedJust.status === 'aprovada' || matchedJust.status === 'pendente')
                    );

                    const timeParts = (classCheck.horario || '12:00').split(' - ')[0].split(':');
                    const hVal = parseInt(timeParts[0] || '12', 10);
                    const mVal = parseInt(timeParts[1] || '0', 10);
                    const faltaDateObj = new Date(d);
                    faltaDateObj.setHours(hVal, mVal, 0, 0);

                    periodFaltas.push({
                      id: `falta-${dateStr}`,
                      tipoItem: 'falta',
                      data: dateStr,
                      horario: classCheck.horario || 'Horário Oficial',
                      turma: classCheck.turmaName || currentStudent.turma || 'Turma Cadastrada',
                      professorResponsavel: classCheck.professor || currentStudent.professorResponsavelNome || 'Instrutor / Professor Responsável',
                      faixaCargo: currentStudent.faixa || user.faixa || 'Atleta ACBJJ',
                      isJustificada,
                      justificativa: matchedJust,
                      statusJustificativa: matchedJust?.status,
                      motivoJustificativa: matchedJust?.motivo,
                      timestamp: faltaDateObj.getTime(),
                    });
                  }
                }
              }
            }

            // Distinct turmas found in records & absences
            const turmasOptions = Array.from(
              new Set(
                [
                  ...minhasPresencas.map((p) => p.turma),
                  ...periodFaltas.map((f) => f.turma),
                  currentStudent?.turma,
                ].filter((t): t is string => Boolean(t && t.trim()))
              )
            );

            // Filter logic for entries
            const filteredPresencas = minhasPresencas.filter((pres) => {
              // Period Filter
              if (presencaPeriodFilter !== 'todos') {
                const pDate = new Date(pres.data);
                const now = new Date();
                const diffTime = now.getTime() - pDate.getTime();
                const diffDays = diffTime / (1000 * 3600 * 24);
                if (presencaPeriodFilter === '7dias' && diffDays > 7) return false;
                if (presencaPeriodFilter === '30dias' && diffDays > 30) return false;
              }

              // Turma Filter
              if (presencaTurmaFilter !== 'todas') {
                if ((pres.turma || '') !== presencaTurmaFilter) return false;
              }

              // Status Filter
              if (presencaStatusFilter !== 'todos') {
                if (presencaStatusFilter === 'apenas_faltas') return false;
                const s = (pres.status || 'confirmada').toLowerCase();
                if (presencaStatusFilter === 'confirmada' && s !== 'confirmada' && s !== 'confirmado' && s !== 'ativo') return false;
                if (presencaStatusFilter === 'pendente' && s !== 'pendente') return false;
                if (presencaStatusFilter === 'rejeitada' && s !== 'rejeitada' && s !== 'rejeitado') return false;
              }

              return true;
            });

            // Filter logic for absences
            const filteredFaltas = periodFaltas.filter((falta) => {
              if (!showFaltas && presencaStatusFilter !== 'apenas_faltas') return false;
              if (presencaTurmaFilter !== 'todas' && falta.turma !== presencaTurmaFilter) return false;

              if (presencaStatusFilter === 'confirmada') return false;
              if (presencaStatusFilter === 'pendente' && falta.statusJustificativa !== 'pendente') return false;
              if (presencaStatusFilter === 'rejeitada' && falta.statusJustificativa !== 'rejeitada') return false;

              return true;
            });

            // Unified Chronological Timeline
            type TimelineItem =
              | ({ tipoItem: 'presenca' } & (typeof minhasPresencas)[0])
              | ({
                  tipoItem: 'falta';
                  id: string;
                  data: string;
                  horario: string;
                  turma: string;
                  professorResponsavel: string;
                  faixaCargo: string;
                  isJustificada: boolean;
                  justificativa?: JustificativaFalta;
                  statusJustificativa?: string;
                  motivoJustificativa?: string;
                  timestamp: number;
                });

            const timelineItems: TimelineItem[] = [];

            if (presencaStatusFilter !== 'apenas_faltas') {
              filteredPresencas.forEach((p) => {
                let tMs = typeof p.timestamp === 'number' ? p.timestamp : 0;
                if (!tMs && p.data) {
                  tMs = new Date(`${p.data}T${p.horario || '12:00:00'}`).getTime();
                }
                timelineItems.push({
                  tipoItem: 'presenca',
                  ...p,
                  timestamp: tMs || 0,
                });
              });
            }

            filteredFaltas.forEach((f) => {
              timelineItems.push(f);
            });

            // Sort most recent first
            timelineItems.sort((a, b) => {
              if (b.data !== a.data) {
                return b.data.localeCompare(a.data);
              }
              return (b.timestamp || 0) - (a.timestamp || 0);
            });

            const totalEntradas = minhasPresencas.length;
            const totalConfirmadas = minhasPresencas.filter((p) => {
              const s = (p.status || 'confirmada').toLowerCase();
              return s === 'confirmada' || s === 'confirmado' || s === 'ativo';
            }).length;
            const totalPendentes = minhasPresencas.filter((p) => (p.status || '').toLowerCase() === 'pendente').length;
            const totalFaltasNaoJustificadas = periodFaltas.filter((f) => !f.isJustificada).length;

            return (
              <div className="space-y-6 animate-fade-in text-left max-w-4xl mx-auto">
                {/* TOP METRICS DASHBOARD */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">Total Entradas</span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-2xl font-black text-white">{totalEntradas}</span>
                      <span className="text-xs text-neutral-500 font-medium">registros</span>
                    </div>
                  </div>

                  <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">Confirmadas</span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-2xl font-black text-emerald-400">{totalConfirmadas}</span>
                      <span className="text-xs text-emerald-500/70 font-medium">homologadas</span>
                    </div>
                  </div>

                  <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">Pendentes</span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-2xl font-black text-amber-400">{totalPendentes}</span>
                      <span className="text-xs text-amber-500/70 font-medium">em análise</span>
                    </div>
                  </div>

                  <div className="bg-[#141414] p-4 rounded-2xl border border-red-500/20 bg-red-950/10 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-red-400 uppercase tracking-wider">Faltas</span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-2xl font-black text-red-400">{totalFaltasNaoJustificadas}</span>
                      <span className="text-xs text-red-400/70 font-medium">não justificadas</span>
                    </div>
                  </div>

                  <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between col-span-2 sm:col-span-1">
                    <span className="text-[11px] font-bold text-orange-400 uppercase tracking-wider">Credencial Ativa</span>
                    <div className="mt-1 font-mono text-xs font-bold text-white truncate" title={activeAuthCode}>
                      {activeAuthCode || '---'}
                    </div>
                  </div>
                </div>

                {/* MAIN CONTAINER */}
                <div className="bg-[#141414] p-5 sm:p-7 rounded-3xl border border-neutral-800 shadow-xl space-y-6">
                  {/* HEADER */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-850 pb-5">
                    <div className="flex items-center gap-3">
                      <div className="p-3 bg-orange-500/10 text-orange-400 rounded-2xl border border-orange-500/20 shrink-0">
                        <ScanLine className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                          Meu Histórico de Entrada Física e Presenças
                        </h3>
                        <p className="text-xs text-neutral-400 mt-0.5">
                          Registros de acesso autenticados na portaria e controle de frequência nas aulas programadas
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto">
                      <span className="px-3 py-1 text-xs font-mono font-bold bg-neutral-800 text-neutral-300 border border-neutral-700 rounded-xl">
                        {timelineItems.length} registro(s) exibido(s)
                      </span>
                    </div>
                  </div>

                  {/* FILTER BAR */}
                  <div className="bg-[#0c0c0c] p-3.5 rounded-2xl border border-neutral-850 flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs text-neutral-400 font-bold uppercase tracking-wider mr-1">
                      <Filter className="w-3.5 h-3.5 text-orange-500" />
                      Filtros:
                    </div>

                    {/* Period Filter */}
                    <div className="flex items-center gap-1 bg-[#161616] p-1 rounded-xl border border-neutral-800">
                      <button
                        type="button"
                        onClick={() => setPresencaPeriodFilter('todos')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                          presencaPeriodFilter === 'todos'
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setPresencaPeriodFilter('7dias')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                          presencaPeriodFilter === '7dias'
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        7 dias
                      </button>
                      <button
                        type="button"
                        onClick={() => setPresencaPeriodFilter('30dias')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                          presencaPeriodFilter === '30dias'
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        30 dias
                      </button>
                    </div>

                    {/* Turma Filter */}
                    {turmasOptions.length > 0 && (
                      <select
                        value={presencaTurmaFilter}
                        onChange={(e) => setPresencaTurmaFilter(e.target.value)}
                        className="bg-[#161616] text-white border border-neutral-800 rounded-xl px-3 py-1.5 text-xs font-medium focus:border-orange-500 outline-none transition cursor-pointer"
                      >
                        <option value="todas">Todas as Turmas</option>
                        {turmasOptions.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    )}

                    {/* Status Filter */}
                    <select
                      value={presencaStatusFilter}
                      onChange={(e) => setPresencaStatusFilter(e.target.value as any)}
                      className="bg-[#161616] text-white border border-neutral-800 rounded-xl px-3 py-1.5 text-xs font-medium focus:border-orange-500 outline-none transition cursor-pointer"
                    >
                      <option value="todos">Todos os Registros</option>
                      <option value="confirmada">Confirmadas</option>
                      <option value="pendente">Pendentes</option>
                      <option value="rejeitada">Rejeitadas</option>
                      <option value="apenas_faltas">Apenas Faltas</option>
                    </select>

                    {/* Toggle Exibir Faltas Button */}
                    <button
                      type="button"
                      onClick={() => setShowFaltas(!showFaltas)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition cursor-pointer flex items-center gap-1.5 ${
                        showFaltas
                          ? 'bg-red-500/15 border-red-500/30 text-red-400 hover:bg-red-500/25'
                          : 'bg-[#161616] border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                      title={showFaltas ? 'Ocultar faltas da lista' : 'Exibir faltas na lista'}
                    >
                      {showFaltas ? <Eye className="w-3.5 h-3.5 text-red-400" /> : <EyeOff className="w-3.5 h-3.5 text-neutral-500" />}
                      <span>{showFaltas ? 'Faltas Visíveis' : 'Faltas Ocultas'}</span>
                    </button>
                  </div>

                  {/* LIST OF TIMELINE CARDS */}
                  {timelineItems.length > 0 ? (
                    <div className="space-y-3.5">
                      {timelineItems.map((item) => {
                        if (item.tipoItem === 'falta') {
                          return (
                            <div
                              key={item.id}
                              className="bg-[#0c0c0c] border border-red-500/30 hover:border-red-500/50 p-5 rounded-2xl space-y-3.5 transition shadow-sm"
                            >
                              {/* Falta Card Header */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-900 pb-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-red-500/10 border-red-500/20 text-red-400">
                                    <XCircle className="w-5 h-5" />
                                  </div>
                                  <div>
                                    <div className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                                      <span>Ausência no Treino Programado</span>
                                      <span
                                        className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                          item.isJustificada
                                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                            : 'bg-red-500/10 text-red-400 border-red-500/30'
                                        }`}
                                      >
                                        {item.isJustificada
                                          ? (item.statusJustificativa === 'aprovada' ? 'Falta Justificada' : 'Justificativa em Análise')
                                          : 'Falta Não Justificada'}
                                      </span>
                                    </div>
                                    <div className="text-xs text-neutral-400 font-mono mt-0.5">
                                      📅 {item.data} • Horário: <strong className="text-white">{item.horario}</strong>
                                    </div>
                                  </div>
                                </div>

                                {/* Badge */}
                                <div className="text-left sm:text-right">
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-red-950/30 border border-red-500/20 text-[11px] font-bold text-red-300">
                                    <XCircle className="w-3.5 h-3.5 text-red-400" />
                                    Ausência Registrada
                                  </span>
                                </div>
                              </div>

                              {/* Details Grid */}
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                                  <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Turma / Aula</span>
                                  <p className="text-neutral-200 font-semibold truncate" title={item.turma}>
                                    🥋 {item.turma}
                                  </p>
                                </div>

                                <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                                  <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Professor / Instrutor</span>
                                  <p className="text-orange-400 font-semibold truncate" title={item.professorResponsavel}>
                                    👤 {item.professorResponsavel}
                                  </p>
                                </div>

                                <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                                  <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Graduação / Cargo</span>
                                  <p className="text-neutral-300 font-semibold truncate">
                                    🎗️ {item.faixaCargo}
                                  </p>
                                </div>
                              </div>

                              {/* Justification details if present */}
                              {item.motivoJustificativa && (
                                <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-3 text-xs space-y-1">
                                  <div className="flex items-center gap-1.5 text-amber-400 font-bold text-[11px] uppercase tracking-wider">
                                    <FileText className="w-3.5 h-3.5" />
                                    <span>Justificativa apresentada</span>
                                    <span className="text-[10px] text-amber-300 font-mono">
                                      ({item.statusJustificativa === 'aprovada'
                                        ? 'Homologada pelo Professor'
                                        : item.statusJustificativa === 'rejeitada'
                                        ? item.motivoJustificativa?.includes('Prazo de Justificativa Expirado')
                                          ? 'Prazo Expirado (Oficializada)'
                                          : item.motivoJustificativa?.includes('Ignorado pelo Aluno')
                                          ? 'Falta Registrada (Pelo Aluno)'
                                          : 'Recusada pelo Professor'
                                        : 'Em análise'})
                                    </span>
                                  </div>
                                  <p className="text-neutral-200 text-xs italic">
                                    "{item.motivoJustificativa}"
                                  </p>
                                </div>
                              )}

                              {/* Footer Info of Absence */}
                              <div className="pt-2 border-t border-neutral-900 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 text-xs text-red-400">
                                  <AlertTriangle className="w-4 h-4 shrink-0" />
                                  <span>Nenhum check-in confirmado na aula programada</span>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        // Presença Card
                        const pres = item;
                        const statusRaw = (pres.status || 'confirmada').toLowerCase();
                        const isConfirmado = statusRaw === 'confirmada' || statusRaw === 'confirmado' || statusRaw === 'ativo';
                        const isPendente = statusRaw === 'pendente';
                        const isRejeitado = statusRaw === 'rejeitada' || statusRaw === 'rejeitado';

                        const recordedCode = (pres.carteirinhaCode || pres.authCode || pres.credentialId || '').toUpperCase();
                        const isCodeCurrent = Boolean(activeAuthCode && recordedCode && (
                          recordedCode === activeAuthCode ||
                          (activeCred?.credentialId && recordedCode === activeCred.credentialId.toUpperCase())
                        ));

                        const turmaDisplay = pres.turma || (currentStudent?.turmas?.[0]) || 'Turma Regular';
                        const profDisplay = pres.professorResponsavel || 'Instrutor / Professor Responsável';
                        const faixaDisplay = pres.faixaCargo || currentStudent?.faixa || user.faixa || 'Atleta ACBJJ';
                        const validationMethod = pres.metodoValidacao || (
                          pres.origem === 'leitor' ? 'Leitor Físico (Portaria)' : 'Código Manual / Terminal'
                        );

                        return (
                          <div
                            key={pres.id}
                            className="bg-[#0c0c0c] border border-neutral-850 hover:border-neutral-750 p-5 rounded-2xl space-y-3.5 transition shadow-sm"
                          >
                            {/* Card Header */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-900 pb-3">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                                    isConfirmado
                                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                                      : isPendente
                                      ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                                      : 'bg-red-500/10 border-red-500/20 text-red-400'
                                  }`}
                                >
                                  {isConfirmado && <CheckCircle2 className="w-5 h-5" />}
                                  {isPendente && <Clock className="w-5 h-5 animate-pulse" />}
                                  {isRejeitado && <XCircle className="w-5 h-5" />}
                                </div>
                                <div>
                                  <div className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                                    <span>Presença na Portaria</span>
                                    <span
                                      className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                        isConfirmado
                                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                          : isPendente
                                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                          : 'bg-red-500/10 text-red-400 border-red-500/30'
                                      }`}
                                    >
                                      {isConfirmado ? 'Confirmada' : isPendente ? 'Pendente' : 'Rejeitada'}
                                    </span>
                                  </div>
                                  <div className="text-xs text-neutral-400 font-mono mt-0.5">
                                    📅 {pres.data} às <strong className="text-white">{pres.horario}</strong>
                                  </div>
                                </div>
                              </div>

                              {/* Validation Method Badge */}
                              <div className="text-left sm:text-right">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-neutral-900 border border-neutral-800 text-[11px] font-bold text-neutral-300">
                                  <ScanLine className="w-3.5 h-3.5 text-orange-400" />
                                  {validationMethod}
                                </span>
                              </div>
                            </div>

                            {/* Card Details Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                              {/* Turma & Aula */}
                              <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Turma / Aula</span>
                                <p className="text-neutral-200 font-semibold truncate" title={turmaDisplay}>
                                  🥋 {turmaDisplay}
                                </p>
                              </div>

                              {/* Professor Responsável */}
                              <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Professor / Instrutor</span>
                                <p className="text-orange-400 font-semibold truncate" title={profDisplay}>
                                  👤 {profDisplay}
                                </p>
                              </div>

                              {/* Faixa & Cargo */}
                              <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Graduação / Cargo</span>
                                <p className="text-neutral-300 font-semibold truncate">
                                  🎗️ {faixaDisplay}
                                </p>
                              </div>
                            </div>

                            {/* Integrity Seal */}
                            <div className="pt-2 border-t border-neutral-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                {isCodeCurrent ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] font-bold">
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    Credencial Autêntica / Sincronizada
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 text-[11px] font-bold">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Registro de via anterior
                                  </span>
                                )}

                                <span className="text-xs text-neutral-400 font-mono">
                                  Código utilizado: <strong className="text-neutral-200">{recordedCode || 'N/D'}</strong>
                                </span>
                              </div>

                              {pres.homologadoPor && (
                                <div className="text-[11px] text-neutral-400">
                                  Homologado por: <strong className="text-neutral-200">{pres.homologadoPor}</strong>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-12 bg-[#0c0c0c] border border-neutral-850 border-dashed rounded-2xl space-y-2">
                      <ScanLine className="w-10 h-10 text-neutral-600 mx-auto animate-pulse" />
                      <h4 className="text-sm font-bold text-neutral-400 uppercase">Nenhum registro encontrado</h4>
                      <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                        {minhasPresencas.length > 0 || periodFaltas.length > 0
                          ? 'Nenhum registro corresponde aos filtros selecionados acima.'
                          : 'Sua presença será registrada aqui automaticamente sempre que você passar sua carteirinha virtual no leitor da portaria.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}


          {/* PROVAS TAB (Assigned tests / exam taking interface) */}
          {activeTab === 'provas' && (
            <div className="space-y-6 animate-fade-in text-left">
              {answeringExam ? (
                // ACTIVE EXAM TAKER PANEL
                <div className="bg-[#141414] p-6 rounded-2xl border-2 border-orange-500/40 shadow-xl max-w-2xl mx-auto space-y-6">
                  <div className="flex justify-between items-start border-b border-neutral-900 pb-4 flex-wrap gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-orange-500 block">Desafio em Lançamento</span>
                      <h3 className="text-lg font-bold text-white mt-1">{answeringExam.tituloProva}</h3>
                    </div>
                    <button
                      onClick={() => setAnsweringExam(null)}
                      className="text-xs text-neutral-400 hover:text-white bg-neutral-900 border border-neutral-800 py-1.5 px-3 rounded-lg"
                    >
                      Cancelar
                    </button>
                  </div>

                  <div className="space-y-5">
                    {answeringExam.questoes.map((q, idx) => {
                      const isLocked = lockedQuestions[idx];
                      const chosenAnswer = studentAnswers[idx];

                      return (
                        <div key={idx} className="bg-neutral-950/40 p-4 rounded-xl border border-neutral-900 space-y-3">
                          <div className="flex justify-between items-center">
                            <span className="text-xs text-orange-400 font-extrabold uppercase">Questão {q.numero} ({q.pontuacao} pts)</span>
                            {isLocked ? (
                              <span className="inline-flex items-center gap-1 text-[10px] text-red-400 bg-red-500/10 py-0.5 px-2.5 rounded border border-red-500/25 font-bold uppercase">
                                🔒 Travada
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 bg-amber-500/10 py-0.5 px-2.5 rounded border border-amber-500/25 font-bold uppercase animate-pulse">
                                🔓 Aberta
                              </span>
                            )}
                          </div>
                          <p className="text-white text-sm font-semibold">{q.pergunta}</p>

                          {q.tipo === 'objetiva' ? (
                            <div className="space-y-2 pt-2">
                              {['A', 'B', 'C', 'D', 'E'].map((letter) => {
                                const optionText = (q as any)[`opcao${letter}`];
                                if (!optionText) return null;
                                const isSelected = chosenAnswer === letter;
                                const isCorrectOption = letter === q.respostaCorreta;

                                // Style definitions depending on lock state
                                let buttonClass = '';
                                if (isLocked) {
                                  if (isSelected) {
                                    buttonClass = isCorrectOption
                                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                                      : 'bg-red-500/10 border-red-500 text-red-400';
                                  } else if (isCorrectOption) {
                                    buttonClass = 'bg-emerald-500/5 border-dashed border-emerald-500/40 text-emerald-400 opacity-80';
                                  } else {
                                    buttonClass = 'bg-[#1a1a1a]/40 border-neutral-900 text-neutral-500 opacity-50 cursor-not-allowed';
                                  }
                                } else {
                                  buttonClass = isSelected
                                    ? 'bg-orange-500/10 border-orange-500 text-orange-400 cursor-pointer'
                                    : 'bg-[#1a1a1a] border-neutral-850 text-neutral-300 hover:border-neutral-700 cursor-pointer';
                                }

                                let badgeClass = '';
                                if (isLocked) {
                                  if (isSelected) {
                                    badgeClass = isCorrectOption ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white';
                                  } else if (isCorrectOption) {
                                    badgeClass = 'bg-emerald-500 text-white';
                                  } else {
                                    badgeClass = 'bg-neutral-800 text-neutral-600';
                                  }
                                } else {
                                  badgeClass = isSelected ? 'bg-orange-500 text-white' : 'bg-neutral-800 text-neutral-400';
                                }

                                return (
                                  <button
                                    key={letter}
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => handleSelectOption(idx, letter)}
                                    className={`w-full flex items-center gap-3 p-3 rounded-xl text-left border text-xs font-medium transition ${buttonClass}`}
                                  >
                                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${badgeClass}`}>
                                      {letter}
                                    </span>
                                    {optionText}
                                  </button>
                                );
                              })}

                              {/* Immediate feedback banner */}
                              {isLocked && (
                                <div className="mt-3 animate-scale-in">
                                  {chosenAnswer === q.respostaCorreta ? (
                                    <div className="flex items-center gap-2 p-3 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl text-xs font-bold">
                                      ✨ Resposta Correta! Você acertou e somou {q.pontuacao} pts.
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2 p-3 bg-red-500/10 text-red-400 border border-red-500/20 rounded-xl text-xs font-bold">
                                      ❌ Resposta Incorreta! O gabarito oficial era a Alternativa {q.respostaCorreta}.
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-2 pt-2">
                              <textarea
                                rows={3}
                                disabled={isLocked}
                                placeholder="Escreva detalhadamente sua resposta discursiva..."
                                value={chosenAnswer || ''}
                                onChange={(e) => handleTextAnswerChange(idx, e.target.value)}
                                className={`w-full text-white border rounded-xl py-2.5 px-3.5 text-xs outline-none transition min-h-[80px] ${
                                  isLocked
                                    ? 'bg-[#1a1a1a]/50 border-neutral-900 text-neutral-400 cursor-not-allowed'
                                    : 'bg-[#1a1a1a] border-neutral-800 focus:border-orange-500'
                                }`}
                              />
                              {!isLocked ? (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDiscursiva(idx)}
                                  className="text-xs font-bold bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-neutral-300 hover:text-white py-1.5 px-3.5 rounded-xl transition flex items-center gap-1.5 cursor-pointer ml-auto"
                                >
                                  <span>🔒 Confirmar e Bloquear Resposta</span>
                                </button>
                              ) : (
                                <div className="flex items-center gap-2 p-3 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-xl text-xs font-bold animate-scale-in">
                                  <span>🔒 Resposta gravada e bloqueada! Aguardando a avaliação do Mestre.</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    onClick={handleSubmitExamAnswers}
                    className="w-full bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-extrabold text-sm py-3 px-4 rounded-xl shadow-lg shadow-orange-500/10 cursor-pointer"
                  >
                    Enviar Minhas Respostas
                  </button>
                </div>
              ) : (
                // PROVAS LIST
                <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
                  <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900">
                    <ClipboardList className="w-5.5 h-5.5 text-orange-500" />
                    <div>
                      <h3 className="text-base font-bold text-white uppercase tracking-wider">Desafios & Provas Teóricas</h3>
                      <p className="text-xs text-neutral-400 mt-0.5">Responda aos testes de graduação e regras da IBJJF</p>
                    </div>
                  </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {personalExams.length > 0 ? (
                      personalExams.map((p) => {
                        const releaseStatus = getExamReleaseStatus(p, serverNow);
                        const isProgramada = releaseStatus === 'PROGRAMADA';
                        const releaseMs = getExamReleaseMs(p);
                        const solved = !isProgramada && p.respostas && p.respostas[currentStudent.id] !== undefined;
                        const score = p.notas && p.notas[currentStudent.id] !== undefined ? p.notas[currentStudent.id] : null;
                        const retakeInfo = p.refazerLiberadoFlags && p.refazerLiberadoFlags[currentStudent.id];
                        const isRetake = Boolean(!isProgramada && retakeInfo && retakeInfo.vezesLiberadas >= 1);
                        const expired = isExamExpired(p, serverNow);
                        const { limitFormatted, releaseFormatted, limitDateTimeFormatted } = getExamDateRange(p);
                        const qTotal = p.questoes?.length || p.questoesCount || 0;
                        const isSyncingQuestions = !isProgramada && (!p.questoes || p.questoes.length === 0) && (p.questoesCount ?? 0) > 0;
                        const wasScheduledRelease = Boolean(p.dataLiberacaoProgramadaISO);

                        return (
                          <div
                            key={p.id}
                            className={`p-5 rounded-2xl border bg-neutral-950/40 text-left space-y-3 relative ${
                              isProgramada
                                ? 'border-amber-500/35 bg-amber-500/5'
                                : solved
                                ? 'border-neutral-850'
                                : expired
                                ? 'border-red-500/30 bg-red-500/5'
                                : isRetake
                                ? 'border-orange-500/50 bg-orange-500/5'
                                : 'border-orange-500/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="text-[9px] font-extrabold uppercase tracking-widest bg-neutral-900 text-neutral-400 py-1 px-2.5 rounded-md">
                                {p.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}
                              </span>
                              {isProgramada ? (
                                <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 py-0.5 px-2 rounded-md border border-amber-500/40 flex items-center gap-1">
                                  <CalendarClock className="w-3 h-3" /> PROVA PROGRAMADA — AGUARDANDO LIBERAÇÃO
                                </span>
                              ) : (
                                <>
                                  {!solved && !expired && wasScheduledRelease && (
                                    <span className="text-[9px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-300 py-0.5 px-2 rounded-md border border-emerald-500/35 flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" /> PROVA LIBERADA — DISPONÍVEL PARA REALIZAÇÃO
                                    </span>
                                  )}
                                  {!solved && expired && (
                                    <span className="text-[9px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 py-0.5 px-2 rounded-md border border-red-500/40 flex items-center gap-1">
                                      <Lock className="w-3 h-3" /> Prazo Encerrado
                                    </span>
                                  )}
                                  {!solved && !expired && isRetake && (
                                    <span className="text-[9px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 py-0.5 px-2 rounded-md border border-orange-500/40 flex items-center gap-1 animate-pulse">
                                      <RotateCcw className="w-3 h-3" /> 2ª Tentativa Liberada
                                    </span>
                                  )}
                                </>
                              )}
                            </div>

                            <h4 className="font-bold text-white text-sm pt-1">{p.tituloProva}</h4>

                            <div className="text-xs text-neutral-400 space-y-1">
                              <p>Questões: <strong className="text-neutral-300">{qTotal}</strong> | Pontuação máxima: <strong className="text-neutral-300">{p.pontuacaoTotal} pts</strong></p>
                              {p.enviadoPor && (
                                <p className="text-[11px] text-neutral-400">
                                  Professor responsável: <strong className="text-neutral-300">{p.enviadoPor}</strong>
                                </p>
                              )}

                              {isProgramada ? (
                                <div className="space-y-2 pt-1">
                                  <p className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
                                    <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span>Liberação prevista: <strong>{releaseFormatted || 'Em breve'}</strong></span>
                                  </p>
                                  {p.prazoDias && (
                                    <p className="text-[11px] text-neutral-400">
                                      Prazo para responder: <strong className="text-neutral-200">{p.prazoDias} dia(s) após a liberação</strong>
                                      {limitDateTimeFormatted ? ` (até ${limitDateTimeFormatted})` : ''}
                                    </p>
                                  )}
                                  <ScheduledReleaseCountdown
                                    releaseMs={releaseMs}
                                    variant="dashboard"
                                    onReleaseReached={() => onRefreshExamOnRelease?.(p.id)}
                                  />
                                </div>
                              ) : (
                                <>
                                  {p.prazoDias && (
                                    <p className="text-[11px] text-neutral-400 flex items-center gap-1">
                                      <Clock className="w-3.5 h-3.5 text-orange-400" />
                                      <span>Disponível até: <strong className="text-neutral-300">{limitFormatted}</strong></span>
                                    </p>
                                  )}
                                  {!solved && (
                                    <div className="pt-1">
                                      <ExamCountdown deadlineMs={getExamDeadlineMs(p)} variant="card" />
                                    </div>
                                  )}
                                  {solved && (
                                    p.antifraudeFlags && p.antifraudeFlags[currentStudent.id] ? (
                                      <p className="text-red-400 font-semibold flex items-center gap-1">
                                        <ShieldAlert className="w-4 h-4 text-red-400" /> Prova Encerrada pelo Antifraude
                                      </p>
                                    ) : (
                                      <p className="text-emerald-400 font-semibold flex items-center gap-1">
                                        <CheckCircle className="w-4 h-4" /> Resolvida com Sucesso!
                                      </p>
                                    )
                                  )}
                                  {score !== null && (
                                    <p className="text-orange-500 font-bold">
                                      🎯 Sua Nota: <span className="text-white text-sm font-black">{score} / {p.pontuacaoTotal}</span> pontos
                                    </p>
                                  )}
                                  {!solved && !expired && isRetake && (
                                    <p className="text-[11px] text-orange-300/90 font-medium">
                                      O Mestre liberou uma nova oportunidade para você refazer o desafio do zero.
                                    </p>
                                  )}
                                </>
                              )}
                            </div>

                            {isProgramada ? (
                              <div className="p-3 bg-neutral-900/70 border border-amber-500/25 rounded-xl text-center space-y-1 mt-2 select-none">
                                <div className="flex items-center justify-center gap-1.5 text-amber-300 font-bold text-xs">
                                  <Lock className="w-4 h-4" />
                                  <span>Conteúdo Bloqueado Até a Liberação</span>
                                </div>
                                <p className="text-[11px] text-neutral-400">
                                  As questões e o início da prova serão liberados automaticamente ao término da contagem regressiva.
                                </p>
                              </div>
                            ) : !solved ? (
                              expired ? (
                                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-center space-y-1 mt-2">
                                  <div className="flex items-center justify-center gap-1.5 text-red-400 font-bold text-xs">
                                    <Lock className="w-4 h-4" />
                                    <span>Avaliação Bloqueada por Prazo</span>
                                  </div>
                                  <p className="text-[11px] text-neutral-400">
                                    O prazo para resposta encerrou em {limitFormatted}. Nota 0.0 atribuída por ausência de envio.
                                  </p>
                                </div>
                              ) : isSyncingQuestions ? (
                                <button
                                  type="button"
                                  onClick={() => onRefreshExamOnRelease?.(p.id)}
                                  className="w-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-extrabold text-xs py-2 px-4 rounded-xl cursor-pointer transition mt-2 flex items-center justify-center gap-1.5"
                                >
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Sincronizando Questões Liberadas...</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleStartExam(p)}
                                  className="w-full bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-md cursor-pointer transition mt-2 flex items-center justify-center gap-1.5"
                                >
                                  {isRetake && <RotateCcw className="w-3.5 h-3.5" />}
                                  <span>{isRetake ? 'Refazer Desafio do Zero' : 'Responder Desafio'}</span>
                                </button>
                              )
                            ) : (
                              <div className="pt-2 border-t border-neutral-900/60 mt-3 text-[10px] text-neutral-500">
                                Respondida em {p.data}
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <div className="col-span-full text-center py-12 opacity-50 text-sm">Nenhum desafio teórico atribuído a você ainda.</div>
                    )}
                  </div>
                </div>
              )}
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* GAMIFICAÇÃO, METAS & CONQUISTAS TAB (UNIFICADA) */}
          {(activeTab === 'gamificacao' || (activeTab as any) === 'competicao' || (activeTab as any) === 'rankingPresenca') && (
            <div className="space-y-6 animate-fade-in text-left">
              <GamificacaoPane
                currentUser={user}
                targetStudent={currentStudent}
                alunos={alunos}
                turmas={turmas}
                justificativasFaltas={justificativasFaltas}
                checkinsConfirmados={checkinsConfirmados}
                initialTab={(activeTab as any) === 'competicao' ? 'competicao' : (activeTab as any) === 'rankingPresenca' ? 'frequencia' : 'visao_geral'}
              />
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* ANIVERSARIANTES TAB */}
          {activeTab === 'aniversariantes' && (
            <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md animate-fade-in text-left space-y-6">
              <div className="flex items-center gap-2 pb-3 border-b border-neutral-900">
                <Gift className="w-5.5 h-5.5 text-orange-500" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider">🎂 Aniversariantes do Mês</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">Parabenize seus irmãos de tatame por completar mais um ano de conquistas</p>
                </div>
              </div>

              {(() => {
                if (!currentStudent || !currentStudent.dataNascimento) return null;
                const partes = currentStudent.dataNascimento.split('-');
                if (partes.length < 3) return null;
                const dia = parseInt(partes[2], 10);
                const mes = parseInt(partes[1], 10);
                const spInfo = getSaoPauloDateInfo();
                const [spYear, spMonth, spDay] = spInfo.dateStr.split('-').map(Number);
                const isStudentBirthdayToday = dia === spDay && mes === spMonth;
                if (!isStudentBirthdayToday) return null;
                return (
                  <div className="p-5 rounded-2xl border-2 border-yellow-500 bg-gradient-to-r from-yellow-500/25 via-orange-500/20 to-red-500/10 text-center space-y-2 shadow-lg shadow-yellow-500/15">
                    <span className="text-4xl block">🥳🎂🎉</span>
                    <h4 className="text-lg font-black text-white uppercase tracking-wider">Hoje é o seu dia, {currentStudent?.nome.split(' ')[0]}!</h4>
                    <p className="text-xs text-neutral-200 max-w-md mx-auto leading-relaxed">
                      Parabéns por mais um ano de vida! A Arena do Competidor te deseja muita saúde, paz, conquistas e evolução constante dentro e fora dos tatames. Oss! 🥋👊
                    </p>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {getAniversariantesMes().length > 0 ? (
                  getAniversariantesMes().map((a) => {
                    const partes = a.dataNascimento.split('-');
                    const dia = parseInt(partes[2], 10);
                    const mes = parseInt(partes[1], 10);
                    const mesNome = new Date(2026, mes - 1, 1).toLocaleString('pt-BR', { month: 'long' });
                    const spInfo = getSaoPauloDateInfo();
                    const [spYear, spMonth, spDay] = spInfo.dateStr.split('-').map(Number);
                    const isHoje = dia === spDay && mes === spMonth;

                    return (
                      <div
                        key={a.id}
                        className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${
                          isHoje ? 'border-yellow-500/40 bg-gradient-to-r from-yellow-500/10 to-orange-500/5' : 'border-neutral-850 bg-[#1a1a1a]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-2xl">🎂</span>
                          <div>
                            <strong className="text-white text-sm block">
                              {a.nome} {a.usuarioId === user.id && <span className="text-[10px] bg-orange-500/25 text-orange-400 py-0.5 px-2 rounded-full font-black ml-1 uppercase tracking-wider">Você</span>}
                            </strong>
                            <span className="text-xs text-neutral-400 block mt-0.5">
                              Dia {dia} de {mesNome} {isHoje && (
                                <strong className="text-yellow-500 font-semibold block mt-0.5">
                                  🎉 {a.usuarioId === user.id ? "HOJE É SEU DIA! PARABÉNS! 🥳" : "É HOJE! 🎉"}
                                </strong>
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-full text-center py-10 opacity-50 text-sm">Nenhum aniversariante registrado neste mês.</div>
                )}
              </div>
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* NOTICIAS TAB */}
          {activeTab === 'noticias' && (
            <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md animate-fade-in text-left">
              <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900">
                <Newspaper className="w-5.5 h-5.5 text-orange-500" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider">Quadro Geral de Notícias</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">Informativos e regras publicados pela comissão</p>
                </div>
              </div>

              <div className="space-y-4 max-w-2xl">
                {noticias.length > 0 ? (
                  noticias.map((item) => (
                    <div
                      key={item.id}
                      className={`p-5 rounded-2xl bg-[#1a1a1a] border-l-4 ${
                        item.tipo === 'urgente' ? 'border-l-red-500' : item.tipo === 'aviso' ? 'border-l-amber-500' : 'border-l-blue-500'
                      } border-r border-t border-b border-neutral-850 hover:border-neutral-700 transition shadow-sm text-left`}
                    >
                      <div className="flex justify-between items-start gap-4 mb-2 flex-wrap">
                        <span className={`text-[9px] font-black uppercase tracking-wider py-1 px-3 rounded-full ${
                          item.tipo === 'urgente'
                            ? 'bg-red-500/10 text-red-400 border border-red-500/25'
                            : item.tipo === 'aviso'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/25'
                            : 'bg-blue-500/10 text-blue-400 border border-blue-500/25'
                        }`}>
                          {item.tipo}
                        </span>
                        <span className="text-[10px] text-neutral-500 font-mono">{formatDateBR(item.data)}</span>
                      </div>

                      <h4 className="text-base font-bold text-white tracking-tight">{item.titulo}</h4>
                      <p className="text-neutral-300 text-xs mt-2.5 leading-relaxed whitespace-pre-wrap">{item.conteudo}</p>

                      <div className="mt-4 pt-3 border-t border-neutral-900 flex justify-between text-[10px] text-neutral-500">
                        <span>Autor: <strong className="text-neutral-400">{item.autor}</strong></span>
                        <span>ACBJJ PRO</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-10 opacity-50 text-sm">Nenhuma notícia publicada.</div>
                )}
              </div>
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* MEUS DOCUMENTOS TAB */}
          {activeTab === 'documentos' && (
            <div className="space-y-6">
              <MeusDocumentosAlunoPane
                user={user}
                currentStudent={currentStudent}
                studentDocuments={studentDocuments}
                contratosOficiais={contratosOficiais}
                aceitesContratos={aceitesContratos}
                certificados={certificados}
                onRegisterAcceptance={onRegisterAcceptance}
                onSaveDocument={onSaveDocument}
                themeKey="orange"
              />
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* VIDEOS TAB */}
          {activeTab === 'videos' && (
            <VideosPane
              user={user}
              videos={videos}
              onAddVideo={() => {}}
              onExcluirVideo={() => {}}
              liveStreams={liveStreams}
              onUpdateLiveStreams={onUpdateLiveStreams}
              alunos={alunos}
              turmas={turmas}
              confrontoCampeonatos={confrontoCampeonatos}
              onAddNotification={onAddNotification}
              themeKey="orange"
            />
          )}

          {/* CERTIFICADOS E CONTRATOS TAB */}
          {activeTab === 'certificados' && (
            <div className="space-y-6">
              <CertificadosPane
                user={user}
                certificados={certificados}
                contratosOficiais={contratosOficiais}
                aceitesContratos={aceitesContratos}
                onRegisterAcceptance={onRegisterAcceptance}
              />
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* NOTIFICACOES TAB */}
          {activeTab === 'notificacoes' && (
            <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md animate-fade-in text-left">
              <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900">
                <Bell className="w-5.5 h-5.5 text-orange-500" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider">Minha Caixa de Mensagens</h3>
                  <p className="text-xs text-neutral-400 mt-0.5 font-medium">Recados importantes de diretoria emitidos para você</p>
                </div>
              </div>

              <div className="space-y-3.5 max-w-xl">
                {personalNotifications.length > 0 ? (
                  personalNotifications.map((n) => {
                    const isRead = isNotificationReadByUser(n, user);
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
                            <span className="text-[10px] text-neutral-400 font-mono">📅 {formatDateBR(n.data)}</span>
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

                        {!isRead && (
                          <div className="pt-1 flex justify-end">
                            <button
                              onClick={() => {
                                recordNotificationReceipt(notificacoes, n.id, user, 'lido');
                                markUserNotifsAsRead(studentUserKey, [n.id]);
                                markNotificationAsReadRemotely(n.id, user, 'lido');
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
                                  if (onRemoverNotificacao) {
                                    onRemoverNotificacao(n.id);
                                  }
                                  deleteUserNotification(studentUserKey, n.id);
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
                  <div className="text-center py-10 opacity-50 text-sm">Sua caixa de mensagens está limpa.</div>
                )}
              </div>

              {personalNotifications.length > 0 && (
                <div className="max-w-xl pt-4 border-t border-neutral-900 mt-6 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setShowConfirmMarkAllRead(true)}
                    className="flex items-center gap-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 hover:text-orange-300 border border-orange-500/30 font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer shadow-sm active:scale-[0.99]"
                  >
                    <CheckCheck className="w-4 h-4 text-orange-400" />
                    <span>
                      Marcar Todas como Lidas
                      {personalNotifications.filter((n) => !isNotificationReadByUser(n, user)).length > 0
                        ? ` (${personalNotifications.filter((n) => !isNotificationReadByUser(n, user)).length})`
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
                            const idsToDelete = personalNotifications.map((n) => n.id);
                            if (onRemoverVariasNotificacoes) {
                              onRemoverVariasNotificacoes(idsToDelete);
                            } else if (onRemoverNotificacao) {
                              idsToDelete.forEach((id) => onRemoverNotificacao(id));
                            }
                            deleteAllUserNotifications(studentUserKey, idsToDelete);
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
                      className="flex items-center gap-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Apagar Todas as Notificações</span>
                    </button>
                  )}
                </div>
              )}

              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}

          {/* CADASTRO TAB */}
          {activeTab === 'cadastro' && (
            <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md animate-fade-in text-left">
              <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900">
                <UserIcon className="w-5.5 h-5.5 text-orange-500" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider">Meu Cadastro Pessoal</h3>
                  <p className="text-xs text-neutral-400 mt-0.5 font-medium">Mantenha suas informações cadastrais e médicas sempre atualizadas</p>
                </div>
              </div>

              {(() => {
                const isUserCpfProvisorio = Boolean(user.isCpfProvisorio || cpf?.startsWith('INF-') || user.cpf?.startsWith('INF-'));
                const userBirthDate = dataNascimento || user.dataNascimento;
                const userAge = (() => {
                  if (!userBirthDate) return 99;
                  const bDate = new Date(userBirthDate);
                  if (isNaN(bDate.getTime())) return 99;
                  const today = new Date();
                  let age = today.getFullYear() - bDate.getFullYear();
                  const m = today.getMonth() - bDate.getMonth();
                  if (m < 0 || (m === 0 && today.getDate() < bDate.getDate())) age--;
                  return age;
                })();
                const isMinorStudent = userAge < 18 && userAge >= 0;
                const isMinorProvisorio = isMinorStudent && isUserCpfProvisorio;

                const cleanWa = whatsapp.replace(/\D/g, '');
                const cleanEmerg = contatoEmergenciaTelefone.replace(/\D/g, '');
                const isPhoneEqual = cleanWa.length > 0 && cleanEmerg.length > 0 && cleanWa === cleanEmerg;
                const showEmergencyPhoneError = !isMinorProvisorio && isPhoneEqual;

                const trimmedSenha = (senha || '').trim();
                const trimmedConfirm = (confirmarSenha || '').trim();
                const isEditingPassword = trimmedSenha.length > 0 || trimmedConfirm.length > 0;

                const isPasswordValid = (() => {
                  if (!isEditingPassword) return true;
                  if (!trimmedSenha || !trimmedConfirm) return false;
                  if (trimmedSenha !== trimmedConfirm) return false;
                  if (trimmedSenha === '1234567') return false;

                  const isAdmin = user.tipo === 'admin';
                  if (isAdmin) return trimmedSenha.length >= 3;

                  const hasMinLength = trimmedSenha.length >= 8;
                  const hasLetter = /[a-zA-Z]/.test(trimmedSenha);
                  const hasNumber = /[0-9]/.test(trimmedSenha);
                  return hasMinLength && hasLetter && hasNumber;
                })();

                const assignedProfName = formatProfName(
                  currentStudent?.professorResponsavelNome ||
                  user.professorResponsavelNome ||
                  (usuarios.find((u) => u.id === (currentStudent?.professorResponsavelId || user.professorResponsavelId))?.nome) ||
                  'PROFESSOR YURI CRUZ'
                );

                return (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (showEmergencyPhoneError) {
                        alert('Atenção! O número de emergência não pode ser igual ao número do WhatsApp. Informe um contato de emergência diferente.');
                        return;
                      }
                      if (isMinorStudent && !isUserCpfProvisorio) {
                        if (!contatoEmergenciaNome.trim() || !contatoEmergenciaTelefone.trim()) {
                          alert('Para alunos menores de idade com CPF oficial, o Contato de Emergência (Nome e Telefone) é obrigatório!');
                          return;
                        }
                      }
                      if (isEditingPassword) {
                        if (trimmedSenha !== trimmedConfirm) {
                          alert('As senhas digitadas não coincidem!');
                          return;
                        }
                        if (trimmedSenha === '1234567') {
                          alert('Por favor, defina uma senha personalizada diferente da senha padrão 1234567.');
                          return;
                        }
                        const isAdmin = user.tipo === 'admin';
                        if (isAdmin) {
                          if (trimmedSenha.length < 3) {
                            alert('A senha de Administrador deve ter no mínimo 3 caracteres.');
                            return;
                          }
                        } else {
                          if (trimmedSenha.length < 8 || !/[a-zA-Z]/.test(trimmedSenha) || !/[0-9]/.test(trimmedSenha)) {
                            alert('A senha deve ter no mínimo 8 caracteres e conter letras e números.');
                            return;
                          }
                        }
                      }

                      // Only validate CPF duplicity if the CPF is changed to a different value
                      const cleanOriginalUserCpf = (user.cpf || '').replace(/\D/g, '');
                      const cleanNewCpf = (cpf || '').replace(/\D/g, '');
                      if (!isMinorStudent && cleanNewCpf && cleanNewCpf !== cleanOriginalUserCpf && cleanNewCpf.length === 11) {
                        const adultCpfExists =
                          usuarios.some((u) => u.id !== user.id && isAdultPerson(u) && u.cpf && !u.cpf.startsWith('INF-') && u.cpf.replace(/\D/g, '') === cleanNewCpf) ||
                          alunos.some((a) => a.usuarioId !== user.id && a.id !== currentStudent.id && a.id !== user.id && isAdultPerson(a) && a.cpf && !a.cpf.startsWith('INF-') && a.cpf.replace(/\D/g, '') === cleanNewCpf);
                        if (adultCpfExists) {
                          alert('Este CPF já está cadastrado no sistema!');
                          return;
                        }
                      }

                      if (onSaveProfile) {
                        onSaveProfile({
                          ...user,
                          // Strictly preserve immutable administrative fields
                          nome: user.nome,
                          cpf: user.cpf,
                          dataNascimento: user.dataNascimento,
                          faixa: user.faixa || faixa,
                          professorResponsavelId: user.professorResponsavelId || currentStudent?.professorResponsavelId || null,
                          professorResponsavelNome: user.professorResponsavelNome || currentStudent?.professorResponsavelNome || assignedProfName,
                          tipo: user.tipo,
                          aprovado: user.aprovado,
                          // Update permitted editable fields
                          email: email.trim(),
                          senha: isEditingPassword ? trimmedSenha : user.senha,
                          whatsapp: whatsapp.trim(),
                          endereco: endereco.trim(),
                          tipoSangue: tipoSangue.trim(),
                          alergico: alergico.trim(),
                          contatoEmergenciaNome: contatoEmergenciaNome.trim(),
                          contatoEmergenciaTelefone: contatoEmergenciaTelefone.trim(),
                          fotoPerfil: foto,
                        });
                        alert('Seu cadastro pessoal foi atualizado com sucesso!');
                      }
                    }}
                    className="space-y-4 text-xs max-w-2xl"
                  >
                    <div className="bg-neutral-900/60 p-3.5 rounded-xl border border-neutral-800 text-left text-[11px] text-neutral-400 mb-4 flex items-center gap-2 sm:col-span-2">
                      <span>🔒 Nome Completo, CPF, Data de Nascimento, Faixa e Professor Responsável são protegidos e só podem ser alterados pela Administração.</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Nome Completo</label>
                        <input
                          type="text"
                          required
                          disabled
                          value={nome}
                          onChange={(e) => setNome(e.target.value.toUpperCase())}
                          className="w-full bg-[#151515] text-neutral-400 border border-neutral-850 rounded-xl py-2.5 px-3 outline-none cursor-not-allowed opacity-75 uppercase font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">WhatsApp</label>
                        <input
                          type="text"
                          required
                          value={whatsapp}
                          onChange={(e) => {
                            const newPhone = maskPhone(e.target.value);
                            setWhatsapp(newPhone);
                            if (isMinorProvisorio) {
                              setContatoEmergenciaTelefone(newPhone);
                            }
                          }}
                          placeholder="(98) 99999-9999"
                          className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none font-mono ${
                            showEmergencyPhoneError
                              ? 'border-red-500 bg-red-500/10'
                              : 'border-neutral-800'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Email de Acesso *</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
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
                            type={showSenha ? 'text' : 'password'}
                            value={senha}
                            onChange={(e) => setSenha(e.target.value)}
                            placeholder="Deixe em branco para não alterar"
                            className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-3 pr-10 focus:border-orange-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSenha(!showSenha)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition cursor-pointer"
                          >
                            {showSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                            type={showConfirmarSenha ? 'text' : 'password'}
                            value={confirmarSenha}
                            onChange={(e) => setConfirmarSenha(e.target.value)}
                            placeholder="Confirme a nova senha (opcional)"
                            className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-3 pr-10 focus:border-orange-500 outline-none ${
                              confirmarSenha && senha !== confirmarSenha
                                ? 'border-red-500 focus:border-red-500'
                                : 'border-neutral-800'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmarSenha(!showConfirmarSenha)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition cursor-pointer"
                          >
                            {showConfirmarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {confirmarSenha && senha !== confirmarSenha && (
                          <span className="text-[10px] text-red-500 font-semibold block mt-1">Senhas não coincidem</span>
                        )}
                      </div>
                    </div>

                    {/* MEDIDOR DE FORÇA DA SENHA COM ENTROPIA E REQUISITOS (apenas quando preenchida) */}
                    {trimmedSenha.length > 0 && (
                      <div className="sm:col-span-2">
                        <PasswordStrengthMeter password={senha} showRequirements={true} />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">CPF</label>
                        <input
                          type="text"
                          disabled
                          placeholder="Ex: 000.000.000-00"
                          value={cpf}
                          onChange={(e) => setCpf(e.target.value)}
                          className="w-full bg-[#151515] text-neutral-400 border border-neutral-850 rounded-xl py-2.5 px-3 outline-none font-mono cursor-not-allowed opacity-75"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Data de Nascimento</label>
                        <input
                          type="date"
                          disabled
                          value={dataNascimento}
                          onChange={(e) => setDataNascimento(e.target.value)}
                          className="w-full bg-[#151515] text-neutral-400 border border-neutral-850 rounded-xl py-2.5 px-3 outline-none font-mono cursor-not-allowed opacity-75"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Graduação (Faixa)</label>
                        <select
                          disabled
                          value={faixa}
                          onChange={(e) => setFaixa(e.target.value)}
                          className="w-full bg-[#151515] text-neutral-400 border border-neutral-850 rounded-xl py-2.5 px-3 outline-none cursor-not-allowed opacity-75"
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
                          value={endereco}
                          onChange={(e) => setEndereco(e.target.value)}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Tipo Sanguíneo</label>
                        <input
                          type="text"
                          placeholder="Ex: AB+, O-"
                          value={tipoSangue}
                          onChange={(e) => setTipoSangue(e.target.value)}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Fatores Alérgicos / Observações Médicas</label>
                      <input
                        type="text"
                        placeholder="Ex: Asma, alergia a dipirona ou 'Sem alergias'"
                        value={alergico}
                        onChange={(e) => setAlergico(e.target.value)}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                          Falar Com (Contato de Emergência) {isMinorStudent && !isUserCpfProvisorio ? '*' : ''}
                        </label>
                        <input
                          type="text"
                          placeholder="NOME DO CONTATO"
                          value={contatoEmergenciaNome}
                          onChange={(e) => setContatoEmergenciaNome(e.target.value.toUpperCase())}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none uppercase font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                          Nº de Emergência {isMinorStudent && !isUserCpfProvisorio ? '*' : ''}
                        </label>
                        <input
                          type="text"
                          placeholder="(98) 99999-9999"
                          value={contatoEmergenciaTelefone}
                          onChange={(e) => {
                            const newPhone = maskPhone(e.target.value);
                            setContatoEmergenciaTelefone(newPhone);
                            if (isMinorProvisorio) {
                              setWhatsapp(newPhone);
                            }
                          }}
                          className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none font-mono ${
                            showEmergencyPhoneError
                              ? 'border-red-500 bg-red-500/10'
                              : 'border-neutral-800'
                          }`}
                        />
                        {showEmergencyPhoneError && (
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
                            onClick={() => setModalFotoCadastroOpen(true)}
                            className="group relative w-12 h-12 rounded-full border-2 border-orange-500 bg-neutral-900 flex items-center justify-center shrink-0 shadow overflow-hidden cursor-pointer"
                            title="Clique para editar ou recortar a foto"
                          >
                            {foto ? (
                              <img src={foto} alt="Avatar" className="w-full h-full object-cover group-hover:scale-105 transition duration-200" />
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
                              {foto ? 'Foto Selecionada' : 'Nenhuma Foto'}
                            </p>
                            <p className="text-[10px] text-neutral-400">
                              Recorte circular com zoom estilo Google Fotos
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {foto && (
                            <button
                              type="button"
                              onClick={() => setFoto('')}
                              className="px-2.5 py-1.5 bg-neutral-850 hover:bg-neutral-800 border border-neutral-750 text-neutral-400 hover:text-red-400 rounded-xl text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                              title="Remover foto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Remover</span>
                            </button>
                          )}
                          <button
                            type="button"
                            id="btn-abrir-modal-foto-cadastro"
                            onClick={() => setModalFotoCadastroOpen(true)}
                            className="px-3.5 py-2 bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer shadow-md shadow-orange-500/15 active:scale-95"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>{foto ? 'Editar / Trocar Foto' : 'Escolher Foto'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                        Professor(a) ou Instrutor(a) Responsável (Vínculo Administrativo)
                      </label>
                      <input
                        type="text"
                        disabled
                        value={assignedProfName}
                        className="w-full bg-[#151515] text-neutral-400 border border-neutral-850 rounded-xl py-2.5 px-3 outline-none cursor-not-allowed opacity-75 font-semibold uppercase"
                      />
                    </div>

                    <div className="flex justify-end pt-4">
                      <button
                        type="submit"
                        disabled={!isPasswordValid || showEmergencyPhoneError}
                        className={`w-full sm:w-auto font-extrabold text-xs py-3 px-6 rounded-xl transition shadow-lg flex items-center justify-center gap-2 ${
                          !isPasswordValid || showEmergencyPhoneError
                            ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed opacity-60 shadow-none'
                            : 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-orange-500/15 cursor-pointer active:scale-95'
                        }`}
                      >
                        <span>Salvar Cadastro Pessoal</span>
                      </button>
                    </div>
                  </form>
                );
              })()}
              {publicidadePosicao === 'topo' ? renderNormalCarousel() : renderPublicidade()}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-[#141414] p-10 rounded-2xl border border-neutral-800 text-center py-12">
          <p className="text-neutral-400 text-sm">Aguarde... Vinculando seu perfil de atleta à sua conta.</p>
        </div>
      )}

      {/* MODAL DE BOAS-VINDAS / PRIMEIRO ACESSO DO ALUNO */}
      {activeWelcomeModal && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[1200] flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="bg-[#141414] border border-amber-500/50 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative text-left space-y-5 animate-scale-in">
            {/* Background Glow */}
            <div className="absolute -top-10 -right-10 w-44 h-44 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

            {activeWelcomeModal.imagemUrl && (
              <div className="w-full max-h-56 sm:max-h-72 rounded-2xl overflow-hidden border border-neutral-800 bg-black/60 shadow-inner">
                <img
                  src={activeWelcomeModal.imagemUrl}
                  alt={activeWelcomeModal.titulo || 'Boas-Vindas'}
                  className="w-full h-full object-cover max-h-56 sm:max-h-72"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-gradient-to-br from-amber-500/20 to-orange-500/20 border border-amber-500/40 rounded-2xl text-amber-400 shadow-lg">
                  <Award className="w-8 h-8" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/30">
                    Primeiro Acesso • Boas-Vindas
                  </span>
                  <h3 className="text-lg font-black text-white mt-1">
                    {activeWelcomeModal.titulo || 'Bem-vindo(a) à Família ACBJJ!'}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDismissWelcomeModal(activeWelcomeModal)}
                className="text-neutral-500 hover:text-white p-1 rounded-lg transition cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#0c0c0c] border border-neutral-850 text-neutral-200 text-xs sm:text-sm leading-relaxed space-y-3 whitespace-pre-line max-h-[50vh] overflow-y-auto">
              {activeWelcomeModal.texto}
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[10px] text-neutral-500">
                Emitido por {activeWelcomeModal.de || 'Administração ACBJJ'}
              </div>

              <button
                type="button"
                onClick={() => handleDismissWelcomeModal(activeWelcomeModal)}
                className="w-full sm:w-auto py-3 px-6 bg-gradient-to-r from-amber-600 via-orange-600 to-red-600 hover:from-amber-500 hover:to-red-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer flex items-center justify-center gap-2 active:scale-95"
              >
                <CheckCircle className="w-4 h-4" />
                <span>Entendido / Iniciar Meus Treinos (OSS!)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SINO NOTIFICACOES */}
      {showBellNotificationsModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-start justify-center p-4 pt-12 sm:pt-16 md:pt-20 overflow-y-auto">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <button
              onClick={() => {
                setShowBellNotificationsModal(false);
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
                <h2 className="text-xl font-bold text-white">Minhas Notificações</h2>
                <p className="text-xs text-neutral-400 mt-0.5">Recados importantes para você</p>
              </div>
            </div>

            <div className="space-y-3.5 max-h-[55vh] overflow-y-auto pr-1">
              {personalNotifications.length > 0 ? (
                personalNotifications.map((n) => {
                  const isRead = isNotificationReadByUser(n, user);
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

                      {!isRead && (
                        <div className="pt-1 flex justify-end">
                          <button
                            onClick={() => {
                              recordNotificationReceipt(notificacoes, n.id, user, 'lido');
                              markUserNotifsAsRead(studentUserKey, [n.id]);
                              markNotificationAsReadRemotely(n.id, user, 'lido');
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
                                deleteUserNotification(studentUserKey, n.id);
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
                <div className="text-center py-10 opacity-50 text-sm text-neutral-400">Sua caixa de mensagens está limpa.</div>
              )}
            </div>

            {personalNotifications.length > 0 && (
              <div className="pt-3 border-t border-neutral-900 mt-4 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmMarkAllRead(true)}
                  className="w-full flex items-center justify-center gap-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 hover:text-orange-300 border border-orange-500/30 font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer shadow-sm active:scale-[0.99]"
                >
                  <CheckCheck className="w-4 h-4 text-orange-400" />
                  <span>
                    Marcar Todas como Lidas
                    {personalNotifications.filter((n) => !isNotificationReadByUser(n, user)).length > 0
                      ? ` (${personalNotifications.filter((n) => !isNotificationReadByUser(n, user)).length})`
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
                            studentUserKey,
                            personalNotifications.map((n) => n.id)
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
                setShowBellNotificationsModal(false);
                setConfirmDeleteNotifId(null);
                setShowConfirmDeleteAllNotifs(false);
                setShowConfirmMarkAllRead(false);
              }}
              className="mt-4 w-full bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white font-bold py-3 px-4 rounded-xl transition cursor-pointer"
            >
              Fechar Notificações
            </button>
          </div>
        </div>
      )}

      {/* MODAL BONITO DE CONFIRMAÇÃO: MARCAR TODAS COMO LIDAS */}
      {showConfirmMarkAllRead && (
        <div className="fixed inset-0 z-[1400] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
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
                  if (user) {
                    const unread = personalNotifications.filter((n) => !isNotificationReadByUser(n, user));
                    const unreadIds = unread.map((n) => n.id);
                    if (unreadIds.length > 0) {
                      unreadIds.forEach((id) => {
                        recordNotificationReceipt(notificacoes, id, user, 'lido');
                        markNotificationAsReadRemotely(id, user, 'lido').catch(() => {});
                      });
                      markUserNotifsAsRead(studentUserKey, unreadIds);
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

      {/* MODAL NENHUMA AULA PROGRAMADA */}
      {showNoClassAlertModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-center">
            <button
              onClick={() => setShowNoClassAlertModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col items-center">
              <span className="text-5xl mb-4 animate-bounce">⚠️</span>
              <h3 className="text-lg font-bold text-white mb-2">Sem Aula Programada</h3>
              <p className="text-neutral-400 text-xs leading-relaxed mb-6">
                Não há nenhuma aula ou treino agendado na grade para o dia de hoje. 
                <br /><br />
                Por este motivo, a confirmação automática de presença não está disponível no momento. Caso tenha ocorrido um treino extra ou reposição, por favor solicite o lançamento manual diretamente ao seu professor ou administrador da academia.
              </p>
              
              <button
                onClick={() => setShowNoClassAlertModal(false)}
                className="w-full bg-orange-500 hover:bg-orange-600 text-white font-extrabold py-2.5 px-4 rounded-xl shadow-lg shadow-orange-500/25 cursor-pointer transition active:scale-95"
              >
                Entendi, Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHECK-IN BLOQUEADO ANTES DO HORÁRIO */}
      {showCheckinBlockedModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-start justify-center p-4 pt-12 sm:pt-16 md:pt-20 overflow-y-auto animate-fade-in">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-center">
            <button
              onClick={() => setShowCheckinBlockedModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col items-center">
              <span className="text-5xl mb-4 animate-bounce">🥋</span>
              <h3 className="text-lg font-bold text-white mb-2 uppercase tracking-wide text-orange-500">Check-in Ainda Não Liberado</h3>
              <p className="text-neutral-300 text-xs leading-relaxed mb-4">
                O registro de presença para a aula de hoje ainda não está aberto. A janela de presença é liberada 15 minutos antes do início oficial da aula!
              </p>
              <div className="bg-[#1c1c1c] rounded-xl p-3 w-full border border-neutral-800 text-left space-y-1.5 text-xs mb-6">
                <p className="text-neutral-400">📅 <span className="font-semibold text-neutral-200">Dia:</span> Hoje</p>
                <p className="text-neutral-400">⏰ <span className="font-semibold text-neutral-200">Início da Aula:</span> {blockedModalDetails?.earliestTime || '--:--'}</p>
                <p className="text-neutral-400">🔓 <span className="font-semibold text-neutral-200">Janela Liberada a partir de:</span> <span className="text-emerald-400 font-bold">{blockedModalDetails?.windowStartTime || '--:--'}</span></p>
                <p className="text-neutral-400">⏱️ <span className="font-semibold text-neutral-200">Sua Hora Atual:</span> {blockedModalDetails?.userClickedTime || '--:--'}</p>
                <div className="bg-orange-500/10 border border-orange-500/30 rounded-lg p-2 mt-2">
                  <p className="text-[10px] text-orange-400 font-bold leading-normal uppercase">
                    * Regra de Presença: Check-in permitido de {blockedModalDetails?.windowStartTime || '--:--'} (15 min antes) até 3h após o início da aula.
                  </p>
                </div>
              </div>
              
              <button
                onClick={() => setShowCheckinBlockedModal(false)}
                className="w-full bg-orange-500 hover:bg-orange-600 text-white font-extrabold py-2.5 px-4 rounded-xl shadow-lg shadow-orange-500/25 cursor-pointer transition active:scale-95"
              >
                Entendi, Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHECK-IN ENCERRADO (EXPIRADO) */}
      {showCheckinExpiredModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-start justify-center p-4 pt-12 sm:pt-16 md:pt-20 overflow-y-auto animate-fade-in">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-center">
            <button
              onClick={() => setShowCheckinExpiredModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col items-center">
              <div className="w-14 h-14 rounded-full bg-rose-500/15 border-2 border-rose-500/40 flex items-center justify-center mb-4">
                <Clock className="w-7 h-7 text-rose-500" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2 uppercase tracking-wide text-rose-500">Check-in Encerrado</h3>
              <p className="text-neutral-300 text-xs leading-relaxed mb-4">
                O período para confirmação de presença nesta aula já encerrou. O limite para check-in é de até 3 horas após o horário de início da aula.
              </p>
              <div className="bg-[#1c1c1c] rounded-xl p-3 w-full border border-neutral-800 text-left space-y-1.5 text-xs mb-6">
                <p className="text-neutral-400">📅 <span className="font-semibold text-neutral-200">Dia:</span> Hoje</p>
                <p className="text-neutral-400">⏰ <span className="font-semibold text-neutral-200">Início da Aula:</span> {expiredModalDetails?.classTime || '--:--'}</p>
                <p className="text-neutral-400">🔒 <span className="font-semibold text-neutral-200">Janela Encerrou às:</span> <span className="text-rose-400 font-bold">{expiredModalDetails?.windowEndTime || '--:--'}</span></p>
                <p className="text-neutral-400">⏱️ <span className="font-semibold text-neutral-200">Sua Hora Atual:</span> {expiredModalDetails?.userClickedTime || '--:--'}</p>
                <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-2 mt-2">
                  <p className="text-[10px] text-rose-300 font-bold leading-normal">
                    Procure a recepção da academia ou seu professor para verificar a regularização de sua frequência.
                  </p>
                </div>
              </div>
              
              <button
                onClick={() => setShowCheckinExpiredModal(false)}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white font-extrabold py-2.5 px-4 rounded-xl shadow-lg shadow-rose-600/25 cursor-pointer transition active:scale-95"
              >
                Entendi, Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL VISUALIZAR PDF */}
      {pdfViewerUrl && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-[1200] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-4xl w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left flex flex-col h-[85vh]">
            <button
              onClick={() => { setPdfViewerUrl(null); setPdfViewerTitle(''); }}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer z-10"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-orange-500 mb-4 pb-2 border-b border-neutral-900">
              <Award className="w-6 h-6" />
              <h2 className="text-base font-bold text-white truncate pr-8">{pdfViewerTitle}</h2>
            </div>

            <div className="flex-1 bg-black rounded-xl overflow-hidden relative">
              <iframe
                src={pdfViewerUrl}
                className="w-full h-full border-0 rounded-xl"
                title={pdfViewerTitle}
              />
            </div>

            <div className="flex gap-3 mt-4 pt-4 border-t border-neutral-900 justify-end">
              <button
                onClick={() => { setPdfViewerUrl(null); setPdfViewerTitle(''); }}
                className="border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white font-bold py-2.5 px-5 rounded-xl transition cursor-pointer"
              >
                Fechar Visualização
              </button>
              <a
                href={pdfViewerUrl}
                download={pdfViewerTitle || 'documento.pdf'}
                className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold py-2.5 px-5 rounded-xl shadow transition cursor-pointer flex items-center gap-2"
              >
                <Download className="w-4 h-4" /> Baixar PDF
              </a>
            </div>
          </div>
        </div>
      )}
      {/* MANDATORY BLOCKING MODAL FOR PENDING ABSENCES (COM PRAZO OFICIAL DE 1 DIA E CONTADOR REGRESSIVO) */}
      {pendingAbsenceDates.length > 0 && currentStudent && createPortal(
        <ModalJustificativaPendente
          pendingAbsenceDates={pendingAbsenceDates}
          studentId={currentStudent.id}
          studentNome={currentStudent.nome}
          onAddJustificativa={onAddJustificativa}
          onLogout={onLogout}
        />,
        document.body
      )}

      {/* MODAL DE ADVERTÊNCIA DE SEGURANÇA / ANTIFRAUDE PRÉ-PROVA */}
      {pendingExamWarning && createPortal(
        <div
          className="fixed inset-0 bg-black/90 backdrop-blur-md z-[99999] flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleCancelStartExam();
            }
          }}
        >
          <div
            className="bg-[#141414] border-2 border-amber-500/50 rounded-2xl max-w-lg w-full p-6 sm:p-7 shadow-2xl shadow-amber-950/40 relative text-left space-y-5 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabeçalho */}
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <span className="text-[11px] font-black uppercase tracking-widest text-orange-500">
                Arena do Competidor • Termo de Conduta
              </span>
              <button
                type="button"
                onClick={handleCancelStartExam}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-850 transition"
                title="Cancelar e Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Título em destaque */}
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-tight">
                  ⚠️ ATENÇÃO — SISTEMA ANTIFRAUDE ATIVO
                </h3>
              </div>
              <p className="text-xs text-neutral-400 font-medium pl-0.5">
                Desafio: <strong className="text-white font-bold">{pendingExamWarning.tituloProva}</strong> ({pendingExamWarning.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'})
              </p>
            </div>

            {/* Texto de Advertência e Regras */}
            <div className="bg-neutral-950/70 border border-neutral-850 rounded-xl p-4 space-y-3 text-xs leading-relaxed text-neutral-300">
              <p className="font-bold text-amber-400 text-xs">
                Antes de iniciar esta prova, leia atentamente:
              </p>
              <ul className="space-y-2.5 list-none pl-0">
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold shrink-0 mt-0.5">•</span>
                  <span>
                    Durante a realização da prova, não saia da tela, não mude de aba, não abra outra aba ou janela e não altere a visualização da prova.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold shrink-0 mt-0.5">•</span>
                  <span>
                    O sistema possui mecanismos de segurança e detecção de fraude.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold shrink-0 mt-0.5">•</span>
                  <span>
                    <strong className="text-amber-300">Caso você saia da prova, mude de aba, minimize ou altere a visualização da tela durante a realização, a prova será encerrada imediatamente por motivo de segurança.</strong>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold shrink-0 mt-0.5">•</span>
                  <span>
                    Nesse caso, <strong className="text-white">as respostas registradas até o momento serão enviadas para avaliação do Mestre</strong>, e as questões que ainda não tiverem sido respondidas ficarão registradas como interrompidas pelo antifraude com nota zero.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold shrink-0 mt-0.5">•</span>
                  <span>
                    <strong className="text-white">Depois de iniciar a prova, permaneça nela até concluí-la e enviá-la.</strong>
                  </span>
                </li>
              </ul>

              <div className="pt-2 border-t border-neutral-800/80">
                <p className="text-amber-400 font-extrabold text-[11px] uppercase tracking-wide">
                  ⚠️ ATENÇÃO: AO INICIAR, VOCÊ DECLARA ESTAR CIENTE DESTAS REGRAS.
                </p>
              </div>
            </div>

            {/* Confirmação Obrigatória com Checkbox */}
            <label className="flex items-start gap-3 p-3.5 rounded-xl border border-neutral-800 bg-[#1a1a1a] hover:border-neutral-700 cursor-pointer transition select-none">
              <input
                type="checkbox"
                checked={antifraudeChecked}
                onChange={(e) => setAntifraudeChecked(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
              />
              <span className="text-xs text-neutral-200 font-semibold leading-snug">
                Li e estou ciente de que sair da prova ou mudar de aba/tela encerrará minha prova imediatamente.
              </span>
            </label>

            {/* Botões de Ação */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={!antifraudeChecked}
                onClick={handleConfirmStartExam}
                className={`flex-1 py-3 px-4 rounded-xl font-extrabold text-xs sm:text-sm uppercase tracking-wider transition flex items-center justify-center gap-2 ${
                  antifraudeChecked
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-lg shadow-orange-500/20 cursor-pointer'
                    : 'bg-neutral-800 text-neutral-500 border border-neutral-700/50 cursor-not-allowed opacity-60'
                }`}
              >
                <CheckCircle className="w-4 h-4" />
                <span>ESTOU CIENTE — INICIAR PROVA</span>
              </button>
              <button
                type="button"
                onClick={handleCancelStartExam}
                className="sm:w-32 py-3 px-4 rounded-xl font-bold text-xs sm:text-sm bg-neutral-900 hover:bg-neutral-850 text-neutral-300 hover:text-white border border-neutral-800 transition cursor-pointer text-center"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL DE ALTO IMPACTO VIBRANTE: VIOLAÇÃO DE SEGURANÇA E ANTIFRAUDE */}
      {fraudAlertData && createPortal(
        <div
          className="fixed inset-0 bg-black/95 backdrop-blur-2xl z-[999999] flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in select-none"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="bg-gradient-to-b from-[#2a0707] via-[#160404] to-[#0d0202] border-2 border-red-500 rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-[0_0_120px_rgba(239,68,68,0.7)] relative text-left space-y-6 animate-scale-in">
            
            {/* Efeito Glow / Sirene de Emergência */}
            <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-32 bg-red-600/40 blur-3xl pointer-events-none rounded-full animate-pulse" />

            {/* Top Bar de Auditoria Militar e Segurança */}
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
                HORÁRIO DO FLAGRANTE: {fraudAlertData.timestamp}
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
                <span className="text-neutral-400 font-semibold">Avaliação Interrompida:</span>
                <span className="font-bold text-white text-right max-w-[65%] truncate">{fraudAlertData.examTitle}</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-black/60 p-3 rounded-xl border border-red-900/80 space-y-0.5">
                  <span className="text-[10px] text-neutral-400 uppercase font-black block">Respostas Salvas:</span>
                  <span className="text-sm font-black text-amber-400 font-mono">
                    {fraudAlertData.answeredCount} de {fraudAlertData.totalCount} questões
                  </span>
                  <span className="text-[9px] text-neutral-500 block">
                    {fraudAlertData.totalCount - fraudAlertData.answeredCount} questões travadas
                  </span>
                </div>
                <div className="bg-black/60 p-3 rounded-xl border border-red-900/80 space-y-0.5">
                  <span className="text-[10px] text-neutral-400 uppercase font-black block">Status do Exame:</span>
                  <span className="text-xs font-black text-red-400 uppercase tracking-tight flex items-center gap-1 mt-0.5">
                    <XCircle className="w-4 h-4 text-red-500 shrink-0" /> Bloqueio Compulsório
                  </span>
                  <span className="text-[9px] text-neutral-500 block">
                    Encerrado por segurança
                  </span>
                </div>
              </div>

              {/* Detalhes da Infração */}
              <div className="space-y-2 pt-1 text-xs text-neutral-200 leading-relaxed text-left">
                <div className="p-3 bg-red-950/80 border border-red-600/60 rounded-xl space-y-1 shadow-md">
                  <p className="text-red-300 font-extrabold flex items-center gap-1.5 text-xs uppercase tracking-wide">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    MOTIVO DO ACIONAMENTO DE SEGURANÇA:
                  </p>
                  <p className="text-[11.5px] text-neutral-200 leading-relaxed">
                    Você saiu do aplicativo, alternou de aba no navegador, minimizou a janela ou dividiu a tela enquanto a avaliação oficial estava em andamento.
                  </p>
                </div>

                <div className="space-y-1.5 pt-1 text-[11px] text-neutral-300">
                  <p className="font-bold text-white uppercase text-[10.5px]">Consequências Imediatas:</p>
                  <ul className="space-y-1.5 list-disc pl-4">
                    <li>
                      <strong className="text-white">Envio Compulsório:</strong> As respostas marcadas até o segundo anterior à saída foram salvas e enviadas para o painel do <strong className="text-orange-400">{fraudAlertData.professorNome}</strong>.
                    </li>
                    <li>
                      <strong className="text-white">Questões Não Respondidas:</strong> Ficaram registradas e destacadas em vermelho no Checklist Docente como <span className="text-red-400 font-bold">"Sem Resposta por Violação Antifraude"</span>.
                    </li>
                    <li>
                      <strong className="text-white">Registro em Prontuário:</strong> O horário e os detalhes da ocorrência foram vinculados ao seu histórico no sistema.
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Código de Honra do Jiu-Jitsu */}
            <div className="bg-neutral-950/90 border border-neutral-800 rounded-xl p-3.5 text-center space-y-1">
              <p className="text-[11px] font-black text-amber-400 uppercase tracking-widest flex items-center justify-center gap-1.5">
                🥋 Código de Honra & Conduta no Jiu-Jitsu (Bushido)
              </p>
              <p className="text-[11px] text-neutral-300 italic leading-relaxed">
                {fraudAlertData.honorQuote || getRandomHonorQuote()}
              </p>
            </div>

            {/* Botão de Fechamento */}
            <button
              type="button"
              onClick={() => setFraudAlertData(null)}
              className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-red-600 via-red-700 to-orange-700 hover:from-red-500 hover:to-orange-600 text-white font-black text-sm uppercase tracking-widest shadow-2xl shadow-red-950/80 border border-red-400/60 hover:brightness-110 transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2.5"
            >
              <CheckCircle className="w-5 h-5" />
              <span>ESTOU CIENTE DA OCORRÊNCIA E DAS CONSEQUÊNCIAS</span>
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Modal de Aula Cancelada no Login */}
      {showAulaCanceladaModal && activeCancelledClassesToday.length > 0 && (
        <ModalAulaCancelada
          isOpen={showAulaCanceladaModal}
          onClose={handleCloseAulaCanceladaModal}
          cancelledClasses={activeCancelledClassesToday}
          studentName={currentStudent?.nome || user?.nome || 'Aluno'}
        />
      )}

      {/* MODAL EDITAR FOTO DE PERFIL - DASHBOARD (Salva diretamente e atualiza em tempo real) */}
      <ModalEditarFotoPerfil
        isOpen={modalFotoDashboardOpen}
        onClose={() => setModalFotoDashboardOpen(false)}
        currentPhoto={user.fotoPerfil || foto || (user.id ? `/api/avatar/${user.id}` : '')}
        userName={user.nome || 'Aluno'}
        onSave={handleSaveDashboardPhoto}
        title="Atualizar Foto de Perfil"
        mode="dashboard"
      />

      {/* MODAL EDITAR FOTO DE PERFIL - MEU CADASTRO (Atualiza estado local do formulário) */}
      <ModalEditarFotoPerfil
        isOpen={modalFotoCadastroOpen}
        onClose={() => setModalFotoCadastroOpen(false)}
        currentPhoto={foto || user.fotoPerfil || (user.id ? `/api/avatar/${user.id}` : '')}
        userName={user.nome || 'Aluno'}
        onSave={handleSaveCadastroPhoto}
        title="Foto de Perfil - Cadastro"
        mode="form"
      />
    </div>
  );
}
