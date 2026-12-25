import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Filter,
  Clock,
  User,
  Users,
  Award,
  Cake,
  CheckSquare,
  Trophy,
  Sparkles,
  MapPin,
  X,
  List,
  Grid,
  Eye,
  Trash2,
  CalendarCheck,
  AlertCircle,
  AlertTriangle,
  Ban,
  RotateCcw,
  CheckCircle2,
  FileText
} from 'lucide-react';
import {
  User as UserType,
  Student,
  Professor,
  ClassUnit,
  TrainingSchedule,
  AulaExperimental,
  OperationalTask,
  CalendarEventItem,
  TipoEventoCalendario,
  Campeonato,
  SentExam,
  AulaCancelada
} from '../types';
import { getSaoPauloDateInfo, isDayMatching } from '../utils/scheduleUtils';
import { getStudentAssignedTurmas, isAlunoOperacional, cleanCpfDigits, normalizeText, findCanonicalStudentForUser } from '../utils/operationalEligibility';
import {
  formatProfessorDisplayName,
  cleanProfessorBaseName,
  getTurmaOperationalResponsible,
  formatUserCompetenciaDisplayName,
  isProfessorOfTurma,
} from '../utils/professorUtils';
import { isProtectedMasterAdminUser, normalizeAuthText } from '../utils/authorizationUtils';
import { isExamExpired, getExamDateRange, getExamReleaseStatus, isExamAssignedToStudent } from '../utils/examUtils';
import {
  isAulaCancelada,
  isGlobalAcademyRecessCancellation,
  getAulasCanceladasStorage,
  saveAulaCanceladaCloudSQL,
  revertAulaCanceladaCloudSQL,
  fetchAulasCanceladasCloudSQL
} from '../utils/aulasCanceladasUtils';

interface CalendarioCompletoPaneProps {
  currentUser: UserType;
  turmas?: ClassUnit[];
  trainingSchedules?: TrainingSchedule[];
  professores?: Professor[];
  usuarios?: UserType[];
  alunos?: Student[];
  provasEnviadas?: SentExam[];
  aulasExperimentais?: AulaExperimental[];
  tasks?: OperationalTask[];
  campeonatos?: Campeonato[];
  customEvents?: CalendarEventItem[];
  aulasCanceladas?: AulaCancelada[];
  onSaveCustomEvent?: (event: CalendarEventItem) => void;
  onDeleteCustomEvent?: (eventId: string) => void;
  onCancelClass?: (item: AulaCancelada) => void;
  onRevertCancelClass?: (id: string) => void;
  onNavigateToTab?: (tabKey: string, subTabKey?: string, targetEntityId?: string | number) => void;
  themeKey?: string;
}

const DIAS_SEMANA_MAP: Record<number, string> = {
  0: 'Domingo',
  1: 'Segunda',
  2: 'Terça',
  3: 'Quarta',
  4: 'Quinta',
  5: 'Sexta',
  6: 'Sábado',
};

const CATEGORIAS_EVENTOS_STAFF: { key: TipoEventoCalendario | 'todos'; label: string; color: string }[] = [
  { key: 'todos', label: 'Todos os Eventos', color: 'neutral' },
  { key: 'aula_regular', label: 'Treinos & Turmas', color: 'emerald' },
  { key: 'aula_experimental', label: 'Aulas Experimentais', color: 'amber' },
  { key: 'aniversariante', label: 'Aniversários', color: 'pink' },
  { key: 'tarefa', label: 'Prazos de Tarefas', color: 'blue' },
  { key: 'prova_avaliacao', label: 'Avaliações & Provas', color: 'purple' },
  { key: 'campeonato', label: 'Campeonatos', color: 'orange' },
  { key: 'seminario', label: 'Seminários & Eventos', color: 'red' },
];

const CATEGORIAS_EVENTOS_ALUNO: { key: TipoEventoCalendario | 'todos'; label: string; color: string }[] = [
  { key: 'todos', label: 'Todos os Meus Eventos', color: 'neutral' },
  { key: 'aula_regular', label: 'Meus Treinos Regulares', color: 'emerald' },
  { key: 'aniversariante', label: 'Aniversários da Equipe', color: 'pink' },
  { key: 'prova_avaliacao', label: 'Avaliações & Graduações', color: 'purple' },
  { key: 'campeonato', label: 'Campeonatos ACBJJ', color: 'orange' },
  { key: 'seminario', label: 'Seminários & Workshops', color: 'red' },
];

export default function CalendarioCompletoPane({
  currentUser,
  turmas = [],
  trainingSchedules = [],
  professores = [],
  usuarios = [],
  alunos = [],
  provasEnviadas = [],
  aulasExperimentais = [],
  tasks = [],
  campeonatos = [],
  customEvents = [],
  aulasCanceladas = [],
  onSaveCustomEvent = () => {},
  onDeleteCustomEvent = () => {},
  onCancelClass = () => {},
  onRevertCancelClass = () => {},
  onNavigateToTab = () => {},
  themeKey = 'orange',
}: CalendarioCompletoPaneProps) {
  const isAdmin = currentUser.tipo === 'admin';
  const isProfessor = currentUser.tipo === 'professor' || currentUser.tipo === 'instrutor';
  const isStaff = isAdmin || isProfessor;
  const isAluno = currentUser.tipo === 'aluno' || isAlunoOperacional(currentUser as any);

  // Local synced state for class cancellations
  const [localAulasCanceladas, setLocalAulasCanceladas] = useState<AulaCancelada[]>(() => {
    return aulasCanceladas && aulasCanceladas.length > 0 ? aulasCanceladas : getAulasCanceladasStorage();
  });

  React.useEffect(() => {
    if (aulasCanceladas && aulasCanceladas.length > 0) {
      setLocalAulasCanceladas(aulasCanceladas);
    }
  }, [aulasCanceladas]);

  React.useEffect(() => {
    const handleSync = (e: any) => {
      if (e?.detail && Array.isArray(e.detail)) {
        setLocalAulasCanceladas(e.detail);
      } else {
        setLocalAulasCanceladas(getAulasCanceladasStorage());
      }
    };
    window.addEventListener('arena_aulas_canceladas_sync', handleSync);
    window.addEventListener('storage', handleSync);

    // Initial background refresh from database
    fetchAulasCanceladasCloudSQL().then((list) => {
      if (list && Array.isArray(list) && list.length > 0) {
        setLocalAulasCanceladas(list);
      }
    });

    return () => {
      window.removeEventListener('arena_aulas_canceladas_sync', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // Class cancellation dialog state
  const [cancellingEvent, setCancellingEvent] = useState<CalendarEventItem | null>(null);
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [cancelJustificativaCustom, setCancelJustificativaCustom] = useState('');
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);

  // Revert cancellation dialog state
  const [revertingTarget, setRevertingTarget] = useState<AulaCancelada | null>(null);
  const [isSubmittingRevert, setIsSubmittingRevert] = useState(false);

  // Student resolution & assigned turmas
  const matchingStudent = useMemo(() => {
    if (!isAluno) return null;
    return findCanonicalStudentForUser(currentUser, alunos);
  }, [isAluno, alunos, currentUser]);

  const studentAssignedTurmas = useMemo(() => {
    if (!isAluno) {
      return { turmaIds: turmas.map((t) => String(t.id)), turmaNames: turmas.map((t) => t.nome), turmas };
    }
    return getStudentAssignedTurmas(matchingStudent, currentUser, turmas);
  }, [isAluno, matchingStudent, currentUser, turmas]);

  const teacherAssignedTurmas = useMemo(() => {
    if (!isProfessor || isAdmin) {
      return { turmaIds: turmas.map((t) => String(t.id)), turmaNames: turmas.map((t) => t.nome), turmas };
    }
    const currentUidStr = String(currentUser.id).trim().toLowerCase();
    const currentCleanName = cleanProfessorBaseName(currentUser.nome).toLowerCase();

    const matchedTurmas = turmas.filter((t) => {
      const resp = getTurmaOperationalResponsible(t, usuarios);
      if (!resp) return false;
      if (resp.user && String(resp.user.id).trim().toLowerCase() === currentUidStr) return true;
      return cleanProfessorBaseName(resp.nome).toLowerCase() === currentCleanName;
    });

    return {
      turmaIds: matchedTurmas.map((t) => String(t.id)),
      turmaNames: matchedTurmas.map((t) => t.nome),
      turmas: matchedTurmas,
    };
  }, [isProfessor, isAdmin, turmas, currentUser, usuarios]);

  const teacherManagedStudentIds = useMemo(() => {
    if (isAdmin || isAluno) return new Set<number>();
    const managedIds = new Set<number>();
    const myTurmaNames = new Set(teacherAssignedTurmas.turmaNames.map((n) => normalizeText(n)));
    const myTurmaIds = new Set(teacherAssignedTurmas.turmaIds.map((id) => String(id)));

    alunos.forEach((a) => {
      const aTurmaNome = normalizeText(a.turma || (a as any).turmaNome || '');
      const aTurmaId = String(a.turmaId || '');
      const isResp = a.professorResponsavelId && String(a.professorResponsavelId) === String(currentUser.id);
      const isRespName = a.professorResponsavelNome && cleanProfessorBaseName(a.professorResponsavelNome).toLowerCase() === cleanProfessorBaseName(currentUser.nome).toLowerCase();
      if (myTurmaNames.has(aTurmaNome) || myTurmaIds.has(aTurmaId) || isResp || isRespName) {
        managedIds.add(Number(a.id));
      }
    });
    return managedIds;
  }, [isAdmin, isAluno, teacherAssignedTurmas, alunos, currentUser]);

  // Current calendar navigation date based on America/Sao_Paulo timezone
  const [currentDate, setCurrentDate] = useState(() => {
    const sp = getSaoPauloDateInfo();
    return new Date(sp.year, sp.month - 1, sp.day);
  });

  // View Mode: 'mes' | 'semana' | 'agenda'
  const [calendarView, setCalendarView] = useState<'mes' | 'semana' | 'agenda'>('mes');

  // Filters
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('todos');
  const [turmaFilter, setTurmaFilter] = useState<string>('todos');
  const [professorFilter, setProfessorFilter] = useState<string>('todos');

  // Selected Day Details Modal
  const [selectedDayDetails, setSelectedDayDetails] = useState<string | null>(null);

  // New Custom Event Modal
  const [showNewEventModal, setShowNewEventModal] = useState<boolean>(false);
  const [newEvTitulo, setNewEvTitulo] = useState('');
  const [newEvDescricao, setNewEvDescricao] = useState('');
  const [newEvTipo, setNewEvTipo] = useState<TipoEventoCalendario>('seminario');
  const [newEvDataInicio, setNewEvDataInicio] = useState(() => getSaoPauloDateInfo().dateStr);
  const [newEvHorarioInicio, setNewEvHorarioInicio] = useState('19:00');
  const [newEvHorarioFim, setNewEvHorarioFim] = useState('21:00');
  const [newEvLocal, setNewEvLocal] = useState('Dojô Principal - Matriz');

  // Computed Year and Month
  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth(); // 0-indexed

  // Navigation handlers
  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const handleToday = () => {
    const sp = getSaoPauloDateInfo();
    setCurrentDate(new Date(sp.year, sp.month - 1, sp.day));
  };

  const availableTeachers = useMemo(() => {
    const list: UserType[] = [];
    const seen = new Set<string>();
    const addUser = (u?: UserType | null) => {
      if (!u) return;
      const uidStr = String(u.id).trim().toLowerCase();
      if (!seen.has(uidStr)) {
        seen.add(uidStr);
        list.push(u);
      }
    };

    if (isAluno) {
      const directId = (matchingStudent as any)?.professorResponsavelId ?? (currentUser as any)?.professorResponsavelId;
      const directNome = (matchingStudent as any)?.professorResponsavelNome || (currentUser as any)?.professorResponsavelNome;

      let directUser: UserType | null = null;
      if (directId !== undefined && directId !== null && directId !== '' && usuarios) {
        const directIdStr = String(directId).trim().toLowerCase();
        directUser = usuarios.find((u) => String(u.id).trim().toLowerCase() === directIdStr) || null;
      }
      if (!directUser && directNome && usuarios) {
        const cleanDirect = cleanProfessorBaseName(directNome).toLowerCase();
        directUser = usuarios.find((u) => cleanProfessorBaseName(u.nome).toLowerCase() === cleanDirect) || null;
      }

      if (directUser) {
        // Vínculo direto do cadastro (definido/editado pelo administrador) é a fonte
        // de verdade quando existe. Não mesclar com o responsável operacional de
        // turma, que pode divergir dele.
        addUser(directUser);
      } else {
        // Sem vínculo direto de cadastro: usa o(s) responsável(is) operacional(is)
        // da(s) turma(s) em que o aluno está matriculado.
        studentAssignedTurmas.turmas.forEach((t) => {
          const resp = getTurmaOperationalResponsible(t, usuarios);
          if (resp?.user) addUser(resp.user);
        });
      }

      return list.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    }

    // Staff (admin/professor/instrutor): mantém o comportamento global existente.
    if (usuarios && usuarios.length > 0) {
      usuarios.forEach((u) => {
        if (u.aprovado === false) return;
        const uidStr = String(u.id).trim().toLowerCase();
        const uCleanName = cleanProfessorBaseName(u.nome).toLowerCase();
        const isDirect = u.tipo === 'professor' || u.tipo === 'instrutor';
        const isMaster = isProtectedMasterAdminUser(u) || Number(u.id) === 349 || normalizeAuthText(u.nome).includes('yuri cruz');

        const hasTurma = turmas.some((t) => {
          const resp = getTurmaOperationalResponsible(t, usuarios);
          if (!resp) return false;
          if (resp.user && String(resp.user.id).trim().toLowerCase() === uidStr) return true;
          return cleanProfessorBaseName(resp.nome).toLowerCase() === uCleanName;
        });

        const hasSchedule = trainingSchedules.some((s) => {
          const resp = getTurmaOperationalResponsible(s, usuarios);
          if (!resp) return false;
          if (resp.user && String(resp.user.id).trim().toLowerCase() === uidStr) return true;
          return cleanProfessorBaseName(resp.nome).toLowerCase() === uCleanName;
        });

        if (isDirect || isMaster || hasTurma || hasSchedule) addUser(u);
      });
    }

    if (list.length === 0 && professores && professores.length > 0) {
      professores.forEach((p) => {
        addUser({
          id: p.id,
          nome: p.nome,
          email: p.email,
          tipo: p.tipo || 'professor',
          aprovado: p.aprovado !== false,
          tratamento: p.tratamento,
          tituloExibicao: p.tituloExibicao,
        } as UserType);
      });
    }

    return list.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [isAluno, matchingStudent, currentUser, usuarios, professores, turmas, trainingSchedules, studentAssignedTurmas]);

  const allCompiledEvents = useMemo<CalendarEventItem[]>(() => {
    const events: CalendarEventItem[] = [];

    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    const allowedTurmaIds = new Set(studentAssignedTurmas.turmaIds.map((id) => String(id).trim().toLowerCase()));
    const allowedTurmaNames = new Set(studentAssignedTurmas.turmaNames.map((n) => normalizeText(n)));
    const hasAssignedTurmas = studentAssignedTurmas.turmaIds.length > 0 || studentAssignedTurmas.turmaNames.length > 0;

    const shouldAddRegularClasses = !isAluno || hasAssignedTurmas;

    if (shouldAddRegularClasses) {
      for (let day = 1; day <= daysInMonth; day++) {
        const dayDate = new Date(currentYear, currentMonth, day);
        const dayOfWeekIdx = dayDate.getDay();
        const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayName = DIAS_SEMANA_MAP[dayOfWeekIdx]?.toLowerCase();

        trainingSchedules.forEach((sch) => {
          if (!sch) return;
          const schTurmaId = String((sch as any).turmaId || sch.id || '').trim().toLowerCase();
          const schTurmaNome = String(sch.nomeTurma || (sch as any).disciplina || (sch as any).nome || '').trim();
          const schTurmaNomeNorm = normalizeText(schTurmaNome);
          const matchedTurma = turmas.find(
            (t) =>
              String(t.id).trim().toLowerCase() === schTurmaId ||
              (t.nome && schTurmaNome && normalizeText(t.nome) === schTurmaNomeNorm)
          );

          // Usa isDayMatching com os dias da turma canônica ou do schedule
          const effectiveDias = matchedTurma?.diaSemana || matchedTurma?.dias || sch.diaSemana || '';
          if (!isDayMatching(effectiveDias, dayOfWeekIdx)) return;

          const mTurmaId = matchedTurma ? String(matchedTurma.id).trim().toLowerCase() : '';
          const mTurmaNomeNorm = matchedTurma ? normalizeText(matchedTurma.nome || '') : '';

          if (isAluno) {
            const isMatch =
              (schTurmaId && allowedTurmaIds.has(schTurmaId)) ||
              (schTurmaNome && allowedTurmaNames.has(schTurmaNomeNorm)) ||
              (mTurmaId && allowedTurmaIds.has(mTurmaId)) ||
              (mTurmaNomeNorm && allowedTurmaNames.has(mTurmaNomeNorm)) ||
              Array.from(allowedTurmaNames).some((n: string) => schTurmaNomeNorm.includes(n) || n.includes(schTurmaNomeNorm));

            if (!isMatch) return;
          }

          // Fonte da verdade: responsável operacional obtido diretamente da turma canônica
          const opResp = getTurmaOperationalResponsible(matchedTurma || sch, usuarios);
          const turmaNome = matchedTurma?.nome || sch.nomeTurma || (sch as any).disciplina || 'Jiu-Jitsu';
          const profLabel = opResp?.label || (opResp?.titulo ? `${opResp.titulo} ${opResp.nome}` : 'Equipe');

          const rawHorario = (matchedTurma?.horario || sch.horario || (sch as any).horarioInicio || '').trim();
          const horarioParts = rawHorario.includes('-') ? rawHorario.split('-') : null;
          const hInicio = (sch as any).horarioInicio || (horarioParts ? horarioParts[0]?.trim() : rawHorario) || '19:00';
          const hFim = (sch as any).horarioFim || (horarioParts ? horarioParts[1]?.trim() : '') || '';

          const resolvedTurmaId = sch.turmaId || matchedTurma?.id || schTurmaId;
          const cancelRecord = isAulaCancelada(resolvedTurmaId, dateStr, rawHorario, localAulasCanceladas)
            || (turmaNome ? isAulaCancelada(turmaNome, dateStr, rawHorario, localAulasCanceladas) : null);

          events.push({
            id: `sch-${sch.id}-${dateStr}`,
            titulo: cancelRecord ? `Treino: ${turmaNome} [CANCELADA]` : `Treino: ${turmaNome}`,
            descricao: cancelRecord
              ? `🚫 AULA CANCELADA: ${cancelRecord.motivo || 'Sem justificativa informada'} • Horário: ${hInicio}${hFim ? ` às ${hFim}` : ''}`
              : `Horário: ${hInicio}${hFim ? ` às ${hFim}` : ''} • ${profLabel || 'Equipe'}`,
            tipo: 'aula_regular',
            dataInicio: dateStr,
            horarioInicio: hInicio,
            horarioFim: hFim || undefined,
            turmaId: sch.turmaId || matchedTurma?.id,
            turmaNome,
            professorNome: profLabel,
            local: 'ACBJJ',
            cor: cancelRecord ? 'neutral' : 'emerald',
            isCancelada: Boolean(cancelRecord),
            cancelamentoInfo: cancelRecord || undefined,
          });
        });

        if (trainingSchedules.length === 0) {
          turmas.forEach((t) => {
            if (!t) return;
            const tIdStr = String(t.id).trim().toLowerCase();
            const tNomeNorm = normalizeText(t.nome || '');

            if (isAluno) {
              const isMatch =
                allowedTurmaIds.has(tIdStr) ||
                allowedTurmaNames.has(tNomeNorm) ||
                Array.from(allowedTurmaNames).some((n: string) => tNomeNorm.includes(n) || n.includes(tNomeNorm));

              if (!isMatch) return;
            }

            const tDays = t.diaSemana || (t as any).dias || '';
            if (!isDayMatching(tDays, dayOfWeekIdx)) return;

            const opResp = getTurmaOperationalResponsible(t, usuarios);
            const profLabel = opResp?.label || (opResp?.titulo ? `${opResp.titulo} ${opResp.nome}` : 'Equipe');

            const rawHorario = (t.horario || '').trim();
            const horarioParts = rawHorario.includes('-') ? rawHorario.split('-') : null;
            const hInicio = (horarioParts ? horarioParts[0]?.trim() : rawHorario) || '19:00';
            const hFim = (horarioParts ? horarioParts[1]?.trim() : '') || '';

            const cancelRecord = isAulaCancelada(t.id, dateStr, rawHorario, localAulasCanceladas)
              || (t.nome ? isAulaCancelada(t.nome, dateStr, rawHorario, localAulasCanceladas) : null);

            events.push({
              id: `turma-${t.id}-${dateStr}`,
              titulo: cancelRecord ? `Treino: ${t.nome} [CANCELADA]` : `Treino: ${t.nome}`,
              descricao: cancelRecord
                ? `🚫 AULA CANCELADA: ${cancelRecord.motivo || 'Sem justificativa informada'} • Horário: ${hInicio}${hFim ? ` às ${hFim}` : ''}`
                : `Horário: ${hInicio}${hFim ? ` às ${hFim}` : ''} • ${profLabel || 'Equipe'}`,
              tipo: 'aula_regular',
              dataInicio: dateStr,
              horarioInicio: hInicio,
              horarioFim: hFim || undefined,
              turmaId: t.id,
              turmaNome: t.nome,
              professorNome: profLabel,
              local: 'ACBJJ',
              cor: cancelRecord ? 'neutral' : 'emerald',
              isCancelada: Boolean(cancelRecord),
              cancelamentoInfo: cancelRecord || undefined,
            });
          });
        }
      }
    }

    const daysInMonthTotal = new Date(currentYear, currentMonth + 1, 0).getDate();
    for (let day = 1; day <= daysInMonthTotal; day++) {
      const monthStr = String(currentMonth + 1).padStart(2, '0');
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${currentYear}-${monthStr}-${dayStr}`;

      alunos.forEach((a) => {
        if (a.dataNascimento) {
          const parts = a.dataNascimento.includes('-') ? a.dataNascimento.split('-') : a.dataNascimento.split('/');
          let birthMonth = '';
          let birthDay = '';
          if (parts.length === 3) {
            if (parts[0].length === 4) {
              birthMonth = parts[1];
              birthDay = parts[2];
            } else {
              birthDay = parts[0];
              birthMonth = parts[1];
            }
          }
          if (birthMonth.padStart(2, '0') === monthStr && birthDay.padStart(2, '0') === dayStr) {
            events.push({
              id: `bday-${a.id}-${dateStr}`,
              titulo: `🎂 Aniversário: ${a.nome}`,
              descricao: `Aluno da turma ${a.turma || 'Geral'} (${a.faixa || 'Branca'}) comemora aniversário hoje!`,
              tipo: 'aniversariante',
              dataInicio: dateStr,
              alunoId: Number(a.id),
              alunoNome: a.nome,
              cor: 'pink',
            });
          }
        }
      });
    }

    if (!isAluno) {
      aulasExperimentais.forEach((exp) => {
        if (exp.dataAula) {
          events.push({
            id: `exp-${exp.id}`,
            titulo: `🎯 Experimental: ${exp.nome}`,
            descricao: `Turma: ${exp.turma} • Horário: ${exp.horario} • WhatsApp: ${exp.whatsapp} (${exp.status})`,
            tipo: 'aula_experimental',
            dataInicio: exp.dataAula,
            horarioInicio: exp.horario?.split('-')?.[0]?.trim(),
            horarioFim: exp.horario?.split('-')?.[1]?.trim(),
            turmaNome: exp.turma,
            status: exp.status,
            cor: 'amber',
          });
        }
      });
    }

    if (!isAluno) {
      tasks.forEach((t) => {
        if (t.dataVencimento) {
          events.push({
            id: `task-${t.id}`,
            titulo: `📌 Tarefa: ${t.titulo}`,
            descricao: `Prioridade: ${t.prioridade.toUpperCase()} • Responsável: ${t.responsavelNome || 'Equipe'} (${t.status.toUpperCase()})`,
            tipo: 'tarefa',
            dataInicio: t.dataVencimento,
            status: t.status,
            cor: t.prioridade === 'urgente' ? 'red' : 'blue',
          });
        }
      });
    }

    provasEnviadas.forEach((p) => {
      if (!p) return;

      if (isAluno) {
        const studentCandidate = matchingStudent || (currentUser.id != null ? { id: currentUser.id, turmaIds: (currentUser as any).turmaIds, turmas: (currentUser as any).turmas } : null);
        if (!studentCandidate || !isExamAssignedToStudent(p, studentCandidate, turmas)) return;
      } else if (!isAdmin && isProfessor) {
        // For non-admin professor/instructor: show if sent by this professor OR if student belongs to professor's turmas
        const isAuthor = p.enviadoPor && p.enviadoPor.toLowerCase().includes(currentUser.nome.toLowerCase());
        const isForMyStudent = p.alunoId === 'todos' || (typeof p.alunoId === 'number' && teacherManagedStudentIds.has(p.alunoId));
        if (!isAuthor && !isForMyStudent) return;
      }

      const { startIso, endIso, limitFormatted, releaseFormatted } = getExamDateRange(p);
      if (!startIso || !endIso) return;

      const profNome = p.enviadoPor || (p as any).professorNome || 'Professor';
      const releaseStatus = getExamReleaseStatus(p);
      const isProgramada = releaseStatus === 'PROGRAMADA';
      const isExpired = !isProgramada && isExamExpired(p);

      if (isProgramada) {
        events.push({
          id: `prova-${p.id}-programada-${startIso}`,
          titulo: `⏳ Prova Programada: ${p.tituloProva || 'Avaliação Teórica'} (Liberação em ${releaseFormatted || startIso})`,
          descricao: `Prova agendada (${p.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}) • Liberação prevista: ${releaseFormatted || startIso} • Prazo após liberação: ${p.prazoDias || 7} dia(s) • Prof. ${profNome}`,
          tipo: 'prova_avaliacao',
          dataInicio: startIso,
          professorNome: profNome,
          status: 'programada',
          cor: 'amber',
        });
        return;
      }

      // Check if student has answered
      let studentSolved = false;
      let studentScore: number | null = null;
      if (isAluno && matchingStudent) {
        studentSolved = p.respostas && p.respostas[matchingStudent.id] !== undefined;
        studentScore = p.notas && p.notas[matchingStudent.id] !== undefined ? p.notas[matchingStudent.id] : null;
      }

      // Generate daily entries across the range [startDate, endDate]
      const [sy, sm, sd] = startIso.split('-').map(Number);
      const [ey, em, ed] = endIso.split('-').map(Number);
      const startDate = new Date(sy, sm - 1, sd);
      const endDate = new Date(ey, em - 1, ed);

      const maxDays = 60;
      let curr = new Date(startDate.getTime());
      let dayCount = 0;

      while (curr.getTime() <= endDate.getTime() && dayCount < maxDays) {
        const y = curr.getFullYear();
        const m = String(curr.getMonth() + 1).padStart(2, '0');
        const d = String(curr.getDate()).padStart(2, '0');
        const dateStr = `${y}-${m}-${d}`;

        const isDeadlineDay = dateStr === endIso;

        let statusText = '';
        if (studentSolved) {
          statusText = ` (Concluída • Nota: ${studentScore ?? 'Corrigida'})`;
        } else if (isExpired) {
          statusText = ' (Prazo Encerrado)';
        } else if (isDeadlineDay) {
          statusText = ' (⚠️ Último Dia!)';
        }

        events.push({
          id: `prova-${p.id}-${dateStr}`,
          titulo: `📝 Prova: ${p.tituloProva || 'Avaliação Teórica'}${statusText}`,
          descricao: `Período da Avaliação (${p.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}) • Disponível até ${limitFormatted} • Total: ${p.pontuacaoTotal || 10} pts • Prof. ${profNome}`,
          tipo: 'prova_avaliacao',
          dataInicio: dateStr,
          professorNome: profNome,
          status: studentSolved ? 'concluido' : isExpired ? 'expirado' : 'ativo',
          cor: studentSolved ? 'purple' : isExpired ? 'neutral' : isDeadlineDay ? 'red' : 'purple',
        });

        curr.setDate(curr.getDate() + 1);
        dayCount++;
      }
    });

    alunos.forEach((a) => {
      const gradData = (a as any).dataGraduacaoSugerida;
      if (gradData) {
        let dateStr = gradData;
        if (dateStr.includes('/')) {
          const parts = dateStr.split('/');
          if (parts.length === 3) {
            dateStr = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
          }
        }

        if (isAluno) {
          const isSelf =
            (matchingStudent && (String(a.id) === String(matchingStudent.id) || Number(a.id) === Number(matchingStudent.id))) ||
            (currentUser.id != null && (String(a.id) === String(currentUser.id) || Number(a.id) === Number(currentUser.id)));
          if (!isSelf) return;
        }

        const profNome = a.professorResponsavelNome || 'Mestre';
        events.push({
          id: `grad-${a.id}-${dateStr}`,
          titulo: `🥋 Exame de Graduação: ${a.nome}`,
          descricao: `Avaliação técnica para promoção de faixa (${a.faixa || 'Faixa Seguinte'})`,
          tipo: 'prova_avaliacao',
          dataInicio: dateStr,
          alunoId: Number(a.id),
          alunoNome: a.nome,
          professorNome: profNome,
          cor: 'purple',
        });
      }
    });

    campeonatos.forEach((camp) => {
      if (camp.data) {
        events.push({
          id: `camp-${camp.id}`,
          titulo: `🏆 Campeonato: ${camp.nome}`,
          descricao: `Local: ${camp.local || 'Arena ACBJJ'} • Status: ${camp.status || 'Confirmado'}`,
          tipo: 'campeonato',
          dataInicio: camp.data,
          local: camp.local,
          status: camp.status,
          cor: 'orange',
        });
      }
    });

    customEvents.forEach((ce) => {
      events.push({
        ...ce,
        cor: ce.cor || 'purple',
      });
    });

    return events;
  }, [currentYear, currentMonth, trainingSchedules, turmas, alunos, provasEnviadas, aulasExperimentais, tasks, campeonatos, customEvents, isAluno, studentAssignedTurmas, matchingStudent, currentUser, usuarios, localAulasCanceladas]);

  const filteredEvents = useMemo(() => {
    const pFilterClean = professorFilter !== 'todos' ? cleanProfessorBaseName(professorFilter).toLowerCase() : '';

    return allCompiledEvents.filter((ev) => {
      if (eventTypeFilter !== 'todos' && ev.tipo !== eventTypeFilter) return false;
      if (turmaFilter !== 'todos' && ev.turmaId !== turmaFilter && ev.turmaNome !== turmaFilter) return false;
      if (pFilterClean) {
        const evProfClean = cleanProfessorBaseName(ev.professorNome || '').toLowerCase();
        if (!evProfClean.includes(pFilterClean) && !pFilterClean.includes(evProfClean)) return false;
      }
      return true;
    });
  }, [allCompiledEvents, eventTypeFilter, turmaFilter, professorFilter]);

  // Save new custom event handler
  const handleSaveNewEvent = () => {
    if (!newEvTitulo.trim()) {
      alert('Por favor, informe o título do evento.');
      return;
    }

    const eventItem: CalendarEventItem = {
      id: `custom-ev-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      titulo: newEvTitulo.trim(),
      descricao: newEvDescricao.trim() || undefined,
      tipo: newEvTipo,
      dataInicio: newEvDataInicio,
      horarioInicio: newEvHorarioInicio || undefined,
      horarioFim: newEvHorarioFim || undefined,
      local: newEvLocal || undefined,
      criadoPor: currentUser.nome,
      cor: newEvTipo === 'seminario' ? 'purple' : newEvTipo === 'campeonato' ? 'orange' : 'red',
    };

    onSaveCustomEvent(eventItem);
    setShowNewEventModal(false);
    setNewEvTitulo('');
    setNewEvDescricao('');
  };

  // Calendar Month Matrix Generation
  const calendarGrid = useMemo(() => {
    const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay(); // 0 = Dom, 1 = Seg...
    const daysInCurrentMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

    const cells: { dateStr: string; dayNum: number; isCurrentMonth: boolean; events: CalendarEventItem[] }[] = [];

    // Previous month trailing days
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const dayNum = daysInPrevMonth - i;
      const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
      const prevYear = currentMonth === 0 ? currentYear - 1 : currentYear;
      const dateStr = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      cells.push({
        dateStr,
        dayNum,
        isCurrentMonth: false,
        events: filteredEvents.filter((e) => e.dataInicio === dateStr),
      });
    }

    // Current month days
    for (let day = 1; day <= daysInCurrentMonth; day++) {
      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({
        dateStr,
        dayNum: day,
        isCurrentMonth: true,
        events: filteredEvents.filter((e) => e.dataInicio === dateStr),
      });
    }

    // Next month leading days to complete grid (multiples of 7)
    const remaining = 42 - cells.length;
    if (remaining > 0 && remaining < 7) {
      for (let nextDay = 1; nextDay <= remaining; nextDay++) {
        const nextMonth = currentMonth === 11 ? 0 : currentMonth + 1;
        const nextYear = currentMonth === 11 ? currentYear + 1 : currentYear;
        const dateStr = `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
        cells.push({
          dateStr,
          dayNum: nextDay,
          isCurrentMonth: false,
          events: filteredEvents.filter((e) => e.dataInicio === dateStr),
        });
      }
    }

    return cells;
  }, [currentYear, currentMonth, filteredEvents]);

  // Selected Day's events
  const selectedDayEventList = useMemo(() => {
    if (!selectedDayDetails) return [];
    return filteredEvents.filter((e) => e.dataInicio === selectedDayDetails);
  }, [selectedDayDetails, filteredEvents]);

  const monthNames = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  const getEventBadgeColor = (tipo: TipoEventoCalendario, isCancelada?: boolean) => {
    if (isCancelada) {
      return 'bg-red-500/10 text-red-400 border-red-500/40 line-through border-dashed';
    }
    switch (tipo) {
      case 'aula_regular':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
      case 'aula_experimental':
        return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
      case 'aniversariante':
        return 'bg-pink-500/10 text-pink-400 border-pink-500/30';
      case 'tarefa':
        return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
      case 'prova_avaliacao':
      case 'seminario':
        return 'bg-purple-500/10 text-purple-400 border-purple-500/30';
      case 'campeonato':
        return 'bg-orange-500/10 text-orange-400 border-orange-500/30';
      default:
        return 'bg-neutral-800 text-neutral-300 border-neutral-700';
    }
  };

  const getEventIcon = (tipo: TipoEventoCalendario, isCancelada?: boolean) => {
    if (isCancelada) {
      return <Ban className="w-3.5 h-3.5 text-red-400" />;
    }
    switch (tipo) {
      case 'aula_regular':
        return <Users className="w-3.5 h-3.5" />;
      case 'aula_experimental':
        return <CalendarCheck className="w-3.5 h-3.5" />;
      case 'aniversariante':
        return <Cake className="w-3.5 h-3.5" />;
      case 'tarefa':
        return <CheckSquare className="w-3.5 h-3.5" />;
      case 'campeonato':
        return <Trophy className="w-3.5 h-3.5" />;
      case 'prova_avaliacao':
      case 'seminario':
        return <Award className="w-3.5 h-3.5" />;
      default:
        return <CalendarIcon className="w-3.5 h-3.5" />;
    }
  };

  const todayStr = getSaoPauloDateInfo().dateStr;

  // Permission checks: Admin can cancel/revert any class; Professors/Instructors only classes they are responsible for
  const canManageClassCancellation = (ev: CalendarEventItem): boolean => {
    if (isAdmin) return true;
    if (!isProfessor) return false;
    if (!ev) return false;

    // Try finding turma in turmas list
    const turma = (turmas || []).find(
      (t) => String(t.id) === String(ev.turmaId) || (ev.turmaNome && t.nome.trim().toLowerCase() === ev.turmaNome.trim().toLowerCase())
    );

    if (turma) {
      return isProfessorOfTurma(currentUser, turma, usuarios);
    }

    // Fallback if event contains direct teacher IDs or names
    if (ev.professorId && (String(ev.professorId) === String(currentUser.id) || String(ev.professorId) === String(currentUser.uid))) {
      return true;
    }
    if (ev.professorNome && currentUser.nome) {
      const cleanEvProf = cleanProfessorBaseName(ev.professorNome).toLowerCase();
      const cleanUser = cleanProfessorBaseName(currentUser.nome).toLowerCase();
      if (cleanEvProf && cleanUser && (cleanEvProf.includes(cleanUser) || cleanUser.includes(cleanEvProf))) {
        return true;
      }
    }

    return false;
  };

  const canManageCancelRevert = (cancelInfo?: AulaCancelada): boolean => {
    if (isAdmin) return true;
    if (!isProfessor) return false;
    if (!cancelInfo) return false;

    const turma = (turmas || []).find(
      (t) => String(t.id) === String(cancelInfo.turmaId) || (cancelInfo.turmaNome && t.nome.trim().toLowerCase() === cancelInfo.turmaNome.trim().toLowerCase())
    );

    if (turma) {
      return isProfessorOfTurma(currentUser, turma, usuarios);
    }

    // If teacher themselves cancelled it
    if (cancelInfo.canceladoPorId && (String(cancelInfo.canceladoPorId) === String(currentUser.id) || String(cancelInfo.canceladoPorId) === String(currentUser.uid))) {
      return true;
    }

    return false;
  };

  // Handlers for class cancellation
  const handleInitiateCancel = (ev: CalendarEventItem) => {
    if (!canManageClassCancellation(ev)) {
      alert('Acesso restrito: Você só possui permissão para cancelar aulas das turmas pelas quais é responsável.');
      return;
    }
    setCancellingEvent(ev);
    setCancelMotivo('Manutenção no Tatame');
    setCancelJustificativaCustom('');
  };

  const handleConfirmCancel = async () => {
    if (!cancellingEvent) return;
    if (!canManageClassCancellation(cancellingEvent)) {
      alert('Acesso restrito: Você só possui permissão para cancelar aulas das turmas pelas quais é responsável.');
      return;
    }
    const finalMotivo = cancelJustificativaCustom.trim()
      ? `${cancelMotivo}: ${cancelJustificativaCustom.trim()}`
      : cancelMotivo;

    if (!finalMotivo.trim()) {
      alert('Por favor, selecione ou informe a justificativa do cancelamento.');
      return;
    }

    setIsSubmittingCancel(true);
    try {
      const canceladoPorCompetencia = formatUserCompetenciaDisplayName(currentUser, usuarios);

      const cancelItem: AulaCancelada = {
        id: `cancel-${cancellingEvent.turmaId || 'turma'}-${cancellingEvent.dataInicio}-${Date.now()}`,
        turmaId: String(cancellingEvent.turmaId || ''),
        turmaNome: cancellingEvent.turmaNome || cancellingEvent.titulo.replace(/^Treino:\s*/, '').replace(/\s*\[CANCELADA\]$/, ''),
        data: cancellingEvent.dataInicio,
        horario: cancellingEvent.horarioInicio || '',
        motivo: finalMotivo,
        canceladoPorId: String(currentUser.id),
        canceladoPorNome: canceladoPorCompetencia,
        canceladoPorTipo: (currentUser.tipo as any) || 'professor',
        status: 'cancelada',
        criadoEm: new Date().toISOString(),
      };

      await saveAulaCanceladaCloudSQL(cancelItem);
      onCancelClass(cancelItem);
      setLocalAulasCanceladas((prev) => [cancelItem, ...prev.filter((a) => a.id !== cancelItem.id)]);
      setCancellingEvent(null);
      setCancelMotivo('');
      setCancelJustificativaCustom('');
    } catch (err) {
      console.error('Erro ao registrar cancelamento de aula:', err);
      alert('Ocorreu um erro ao salvar o cancelamento.');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  const handleInitiateRevert = (cancelInfo: AulaCancelada) => {
    if (isGlobalAcademyRecessCancellation(cancelInfo)) {
      alert('O recesso geral da academia não pode ser revertido pelo calendário.');
      return;
    }
    if (!canManageCancelRevert(cancelInfo)) {
      alert('Acesso restrito: Você só possui permissão para reverter o cancelamento de aulas das turmas pelas quais é responsável.');
      return;
    }
    setRevertingTarget(cancelInfo);
  };

  const handleConfirmRevert = async () => {
    if (!revertingTarget) return;
    if (isGlobalAcademyRecessCancellation(revertingTarget)) {
      alert('O recesso geral da academia não pode ser revertido pelo calendário.');
      setRevertingTarget(null);
      return;
    }
    if (!canManageCancelRevert(revertingTarget)) {
      alert('Acesso restrito: Você só possui permissão para reverter o cancelamento de aulas das turmas pelas quais é responsável.');
      return;
    }
    setIsSubmittingRevert(true);
    try {
      await revertAulaCanceladaCloudSQL(revertingTarget.id, currentUser.id, currentUser.nome);
      onRevertCancelClass(revertingTarget.id);
      setLocalAulasCanceladas((prev) =>
        prev.map((a) => (a.id === revertingTarget.id ? { ...a, status: 'revertida', revertidoEm: new Date().toISOString() } : a))
      );
      setRevertingTarget(null);
    } catch (err) {
      console.error('Erro ao reverter cancelamento de aula:', err);
      alert('Ocorreu um erro ao reverter o cancelamento.');
    } finally {
      setIsSubmittingRevert(false);
    }
  };

  return (
    <div id="calendario-completo-module" className="space-y-6 animate-fade-in">
      {/* Student notice if no turmas assigned */}
      {isAluno && studentAssignedTurmas.turmas.length === 0 && (
        <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-start gap-3 text-left">
          <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-sm font-bold text-amber-400">Você ainda não possui turmas vinculadas</h4>
            <p className="text-xs text-neutral-300 mt-1">
              Os horários de treinos regulares serão liberados automaticamente assim que a administração vincular sua matrícula a uma turma oficial. Graduações, eventos e campeonatos continuam disponíveis abaixo.
            </p>
          </div>
        </div>
      )}

      {/* Calendar Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-[#141414] border border-neutral-800 rounded-2xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-orange-500/10 border border-orange-500/20 text-orange-500 rounded-xl">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <div className="text-left">
            <h2 className="text-xl font-bold text-white tracking-tight">
              {isAluno ? 'Meu Calendário de Treinos & Eventos' : 'Calendário Completo & Cronograma'}
            </h2>
            <p className="text-xs text-neutral-400">
              {isAluno
                ? 'Sua agenda individual de treinos vinculados, graduações, aniversários e campeonatos ACBJJ.'
                : 'Grade de treinos, aulas experimentais, aniversariantes, provas e eventos da academia.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Month Navigator */}
          <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-xl p-1">
            <button
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-bold text-white font-mono">
              {monthNames[currentMonth]} {currentYear}
            </span>
            <button
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={handleToday}
            className="px-3 py-2 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-300 hover:text-white rounded-xl text-xs font-semibold"
          >
            Hoje
          </button>

          {/* View Mode Toggle */}
          <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-xl p-1">
            <button
              onClick={() => setCalendarView('mes')}
              className={`p-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                calendarView === 'mes' ? 'bg-orange-500 text-black font-bold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Grid className="w-4 h-4" />
              Mês
            </button>
            <button
              onClick={() => setCalendarView('agenda')}
              className={`p-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                calendarView === 'agenda' ? 'bg-orange-500 text-black font-bold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <List className="w-4 h-4" />
              Agenda
            </button>
          </div>

          {/* Add Event Button (Staff) */}
          {isStaff && (
            <button
              onClick={() => setShowNewEventModal(true)}
              className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-black font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md shadow-orange-500/20"
            >
              <Plus className="w-4 h-4" />
              Novo Evento
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 bg-[#141414] border border-neutral-800 rounded-2xl space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Category Filter */}
          <div>
            <select
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              {(isAluno ? CATEGORIAS_EVENTOS_ALUNO : CATEGORIAS_EVENTOS_STAFF).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {/* Turma Filter */}
          <div>
            <select
              value={turmaFilter}
              onChange={(e) => setTurmaFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              {isAluno ? (
                <>
                  <option value="todos">
                    {studentAssignedTurmas.turmas.length > 0
                      ? `Minhas Turmas (${studentAssignedTurmas.turmas.length})`
                      : 'Nenhuma turma vinculada'}
                  </option>
                  {studentAssignedTurmas.turmas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
                </>
              ) : (
                <>
                  <option value="todos">Todas as Turmas ({turmas.length})</option>
                  {turmas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          <div>
            <select
              value={professorFilter}
              onChange={(e) => setProfessorFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500 cursor-pointer"
            >
              <option value="todos">Todos os Professores</option>
              {availableTeachers.map((p) => {
                const displayName = formatProfessorDisplayName(p);
                const cleanValue = cleanProfessorBaseName(p.nome);
                return (
                  <option key={p.id} value={cleanValue}>
                    {displayName}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {/* Month View Matrix */}
      {calendarView === 'mes' ? (
        <div className="bg-[#141414] border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl">
          {/* Days of week header */}
          <div className="grid grid-cols-7 bg-[#181818] border-b border-neutral-800 text-center text-[9px] sm:text-[11px] font-bold uppercase tracking-wider text-neutral-400 py-2 sm:py-3">
            <span>Dom</span>
            <span>Seg</span>
            <span>Ter</span>
            <span>Qua</span>
            <span>Qui</span>
            <span>Sex</span>
            <span>Sáb</span>
          </div>

          {/* Calendar Day Cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-neutral-850 bg-[#121212]">
            {calendarGrid.map((cell, idx) => {
              const isToday = cell.dateStr === todayStr;
              return (
                <div
                  key={`${cell.dateStr}-${idx}`}
                  onClick={() => setSelectedDayDetails(cell.dateStr)}
                  className={`min-h-[72px] sm:min-h-[110px] p-1 sm:p-2 transition-all flex flex-col justify-between cursor-pointer hover:bg-neutral-900/60 ${
                    !cell.isCurrentMonth ? 'opacity-30 bg-[#0f0f0f]' : 'bg-[#141414]'
                  } ${isToday ? 'ring-1 ring-orange-500 bg-orange-500/5' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[10px] sm:text-xs font-mono font-bold w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center ${
                        isToday
                          ? 'bg-orange-500 text-black'
                          : cell.isCurrentMonth
                          ? 'text-white'
                          : 'text-neutral-500'
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    {cell.events.length > 0 && (
                      <span className="text-[8px] sm:text-[10px] font-mono text-neutral-500 font-semibold hidden xs:inline sm:inline">
                        {cell.events.length} {cell.events.length === 1 ? 'item' : 'itens'}
                      </span>
                    )}
                  </div>

                  {/* Compact event badges */}
                  <div className="space-y-0.5 sm:space-y-1 mt-1 sm:mt-1.5 overflow-hidden">
                    {cell.events.slice(0, 2).map((ev) => (
                      <div
                        key={ev.id}
                        className={`px-1 py-0.5 rounded text-[8px] sm:text-[10px] font-medium truncate flex items-center gap-0.5 sm:gap-1 border ${getEventBadgeColor(
                          ev.tipo,
                          ev.isCancelada
                        )}`}
                      >
                        {getEventIcon(ev.tipo, ev.isCancelada)}
                        <span className={`truncate ${ev.isCancelada ? 'line-through text-red-400' : ''}`}>
                          {ev.titulo.replace(/^[^\w]+/, '')}
                        </span>
                      </div>
                    ))}
                    {cell.events.length > 2 && (
                      <div className="text-[8px] sm:text-[9px] font-mono text-neutral-400 pl-0.5 sm:pl-1">
                        +{cell.events.length - 2} mais...
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Agenda / List View */
        <div className="bg-[#141414] border border-neutral-800 rounded-2xl overflow-hidden shadow-xl">
          <div className="p-4 border-b border-neutral-800 bg-[#181818] flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">
              Agenda Cronológica ({monthNames[currentMonth]} {currentYear})
            </h3>
            <span className="text-xs text-neutral-400 font-mono">
              {filteredEvents.length} eventos no período
            </span>
          </div>

          <div className="divide-y divide-neutral-850 max-h-[70vh] overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <div className="py-16 text-center text-neutral-500 space-y-2">
                <CalendarIcon className="w-10 h-10 mx-auto text-neutral-600" />
                <p className="text-sm">Nenhum evento registrado com os filtros atuais.</p>
              </div>
            ) : (
              filteredEvents
                .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio))
                .map((ev) => (
                  <div
                    key={ev.id}
                    className={`p-4 hover:bg-neutral-900/50 transition-colors flex items-center justify-between gap-4 ${
                      ev.isCancelada ? 'bg-red-950/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={`p-2.5 rounded-xl border shrink-0 ${getEventBadgeColor(ev.tipo, ev.isCancelada)}`}>
                        {getEventIcon(ev.tipo, ev.isCancelada)}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`font-bold text-sm truncate ${ev.isCancelada ? 'text-red-400 line-through' : 'text-white'}`}>
                            {ev.titulo}
                          </span>
                          {ev.isCancelada ? (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/40">
                              Aula Cancelada
                            </span>
                          ) : (
                            <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border shrink-0 ${getEventBadgeColor(ev.tipo)}`}>
                              {CATEGORIAS_EVENTOS_STAFF.find((c) => c.key === ev.tipo)?.label || ev.tipo}
                            </span>
                          )}
                        </div>
                        {ev.descricao && <p className="text-xs text-neutral-400 truncate">{ev.descricao}</p>}
                        <div className="flex items-center gap-3 text-[11px] text-neutral-500 flex-wrap">
                          <span>Data: <strong className="text-neutral-300">{ev.dataInicio.split('-').reverse().join('/')}</strong></span>
                          {ev.horarioInicio && (
                            <span>Horário: <strong className="text-neutral-300">{ev.horarioInicio} {ev.horarioFim ? `às ${ev.horarioFim}` : ''}</strong></span>
                          )}
                          {ev.local && <span>Local: <strong className="text-neutral-300">{ev.local}</strong></span>}
                          {ev.professorNome && <span>Responsável: <strong className="text-neutral-300">{ev.professorNome}</strong></span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {ev.tipo === 'aula_regular' && (
                        ev.isCancelada ? (
                          canManageCancelRevert(ev.cancelamentoInfo) && (
                            <button
                              onClick={() => handleInitiateRevert(ev.cancelamentoInfo!)}
                              disabled={isGlobalAcademyRecessCancellation(ev.cancelamentoInfo)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                              title={isGlobalAcademyRecessCancellation(ev.cancelamentoInfo)
                                ? 'O recesso geral não pode ser revertido pelo calendário'
                                : 'Reverter Cancelamento'}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Restaurar</span>
                            </button>
                          )
                        ) : (
                          canManageClassCancellation(ev) && (
                            <button
                              onClick={() => handleInitiateCancel(ev)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                              title="Cancelar aula nesta data"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Cancelar</span>
                            </button>
                          )
                        )
                      )}

                      {ev.id.startsWith('custom-ev-') && (
                        <button
                          onClick={() => onDeleteCustomEvent(ev.id)}
                          className="p-1.5 rounded-lg bg-neutral-900 border border-neutral-750 text-neutral-500 hover:text-red-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* MODAL: Day Details Breakdown */}
      {selectedDayDetails && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-[#141414] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-[#181818]">
              <div className="flex items-center gap-2.5">
                <CalendarIcon className="w-5 h-5 text-orange-500" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Programação do Dia: {selectedDayDetails.split('-').reverse().join('/')}
                  </h3>
                  <p className="text-[11px] text-neutral-400 font-mono">
                    {selectedDayEventList.length} eventos programados
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedDayDetails(null)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              {selectedDayEventList.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 space-y-2">
                  <CalendarCheck className="w-10 h-10 mx-auto text-neutral-600" />
                  <p className="text-sm font-semibold">Nenhum evento registrado nesta data.</p>
                </div>
              ) : (
                selectedDayEventList.map((ev) => (
                  <div
                    key={ev.id}
                    className={`p-3.5 bg-[#181818] border rounded-xl space-y-3 ${
                      ev.isCancelada ? 'border-red-500/40 bg-red-950/10' : 'border-neutral-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className={`p-2 rounded-lg border shrink-0 mt-0.5 ${getEventBadgeColor(ev.tipo, ev.isCancelada)}`}>
                          {getEventIcon(ev.tipo, ev.isCancelada)}
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className={`font-bold text-sm ${ev.isCancelada ? 'text-red-400 line-through' : 'text-white'}`}>
                              {ev.titulo}
                            </h4>
                            {ev.isCancelada ? (
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/40">
                                Aula Cancelada
                              </span>
                            ) : (
                              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${getEventBadgeColor(ev.tipo)}`}>
                                {CATEGORIAS_EVENTOS_STAFF.find((c) => c.key === ev.tipo)?.label || ev.tipo}
                              </span>
                            )}
                          </div>
                          {ev.descricao && <p className="text-xs text-neutral-300">{ev.descricao}</p>}
                          <div className="flex items-center gap-3 text-[11px] text-neutral-400 pt-1 flex-wrap">
                            {ev.horarioInicio && (
                              <span className="flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-neutral-500" />
                                {ev.horarioInicio} {ev.horarioFim ? `- ${ev.horarioFim}` : ''}
                              </span>
                            )}
                            {ev.local && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-neutral-500" />
                                {ev.local}
                              </span>
                            )}
                            {ev.professorNome && (
                              <span className="flex items-center gap-1">
                                <User className="w-3.5 h-3.5 text-neutral-500" />
                                {ev.professorNome}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Cancellation details banner if cancelled */}
                    {ev.isCancelada && ev.cancelamentoInfo && (
                      <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl space-y-1.5 text-left">
                        <div className="flex items-center gap-2 text-red-400 font-bold text-xs">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>Esta aula foi suspensa/cancelada para este dia</span>
                        </div>
                        <p className="text-xs text-neutral-200">
                          <span className="text-neutral-400 font-semibold">Justificativa:</span> {ev.cancelamentoInfo.motivo}
                        </p>
                        {(ev.cancelamentoInfo.canceladoPorNome || ev.cancelamentoInfo.canceladoPorId) && (
                          <p className="text-[11px] text-neutral-300">
                            <span className="text-neutral-400 font-semibold">Registrado por:</span>{' '}
                            <strong className="text-white font-bold">
                              {formatUserCompetenciaDisplayName(
                                ev.cancelamentoInfo.canceladoPorNome || ev.cancelamentoInfo.canceladoPorId,
                                usuarios
                              )}
                            </strong>
                          </p>
                        )}
                        {canManageCancelRevert(ev.cancelamentoInfo) && (
                          <div className="pt-2 flex justify-end">
                            <button
                              onClick={() => handleInitiateRevert(ev.cancelamentoInfo!)}
                              disabled={isGlobalAcademyRecessCancellation(ev.cancelamentoInfo)}
                              title={isGlobalAcademyRecessCancellation(ev.cancelamentoInfo)
                                ? 'O recesso geral não pode ser revertido pelo calendário'
                                : 'Reverter Cancelamento'}
                              className="px-3 py-1.5 bg-emerald-600/20 border border-emerald-500/40 hover:bg-emerald-600/30 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 font-bold text-xs rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reverter Cancelamento (Restaurar Aula)
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action button if not cancelled and regular class */}
                    {!ev.isCancelada && ev.tipo === 'aula_regular' && canManageClassCancellation(ev) && (
                      <div className="pt-1 flex justify-end border-t border-neutral-800/80">
                        <button
                          onClick={() => handleInitiateCancel(ev)}
                          className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 text-red-400 font-bold text-xs rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Cancelar Aula nesta Data
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-[#181818] border-t border-neutral-800 flex items-center justify-end">
              <button
                onClick={() => setSelectedDayDetails(null)}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-xs font-semibold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Cancel Class Specific Occurrence */}
      {cancellingEvent && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#141414] border border-red-500/40 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4 animate-fade-in">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2 text-red-400">
                <Ban className="w-5 h-5" />
                <h3 className="text-base font-bold text-white">Cancelar Aula Específica</h3>
              </div>
              <button
                onClick={() => setCancellingEvent(null)}
                className="text-neutral-400 hover:text-white"
                disabled={isSubmittingCancel}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-neutral-900/80 border border-neutral-800 rounded-xl space-y-1.5 text-xs text-left">
              <p className="text-white font-bold text-sm">{cancellingEvent.titulo.replace(/\s*\[CANCELADA\]$/, '')}</p>
              <div className="flex items-center gap-4 text-neutral-300 text-xs">
                <span>Data: <strong className="text-orange-400">{cancellingEvent.dataInicio.split('-').reverse().join('/')}</strong></span>
                {cancellingEvent.horarioInicio && (
                  <span>Horário: <strong className="text-neutral-200">{cancellingEvent.horarioInicio} {cancellingEvent.horarioFim ? `às ${cancellingEvent.horarioFim}` : ''}</strong></span>
                )}
              </div>
              {cancellingEvent.professorNome && (
                <p className="text-neutral-400 text-[11px]">Professor / Responsável: {cancellingEvent.professorNome}</p>
              )}
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs flex items-start gap-2.5 text-left">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <p className="font-bold">Atenção ao cancelamento:</p>
                <p className="text-[11px] text-amber-200/90 mt-0.5">
                  Ao cancelar a aula nesta data, ela ficará suspensa no calendário, o terminal de presença bloqueará check-ins com aviso explicativo e os alunos matriculados não serão penalizados com faltas.
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-left">
              <div>
                <label className="block text-neutral-300 font-bold mb-1.5">
                  Selecione o Motivo do Cancelamento *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    'Manutenção no Tatame',
                    'Feriado / Recesso',
                    'Compromisso em Campeonato ACBJJ',
                    'Atestado / Licença do Professor',
                    'Aulão / Seminário Especial',
                    'Outro Motivo'
                  ].map((motivoOpt) => (
                    <button
                      key={motivoOpt}
                      type="button"
                      onClick={() => setCancelMotivo(motivoOpt)}
                      className={`p-2 rounded-xl text-xs font-semibold border text-left transition-all ${
                        cancelMotivo === motivoOpt
                          ? 'bg-red-500/20 border-red-500 text-red-300 shadow-sm'
                          : 'bg-[#1a1a1a] border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
                      }`}
                    >
                      {motivoOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-bold mb-1.5">
                  Observações ou Justificativa Detalhada (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={cancelJustificativaCustom}
                  onChange={(e) => setCancelJustificativaCustom(e.target.value)}
                  placeholder="Ex: Dojô passará por higienização completa após reforma. Retorno normal na próxima semana."
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl p-2.5 text-xs focus:border-red-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
              <button
                type="button"
                onClick={() => setCancellingEvent(null)}
                disabled={isSubmittingCancel}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-semibold"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={isSubmittingCancel || !cancelMotivo}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-red-900/30 transition-all"
              >
                {isSubmittingCancel ? (
                  <>
                    <Clock className="w-3.5 h-3.5 animate-spin" />
                    Cancelando...
                  </>
                ) : (
                  <>
                    <Ban className="w-3.5 h-3.5" />
                    Confirmar Cancelamento
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Revert Cancellation Confirmation */}
      {revertingTarget && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#141414] border border-emerald-500/40 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4 animate-fade-in">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <RotateCcw className="w-5 h-5" />
                <h3 className="text-base font-bold text-white">Restaurar Aula Cancelada</h3>
              </div>
              <button
                onClick={() => setRevertingTarget(null)}
                className="text-neutral-400 hover:text-white"
                disabled={isSubmittingRevert}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 text-left">
              Deseja reverter o cancelamento da aula da turma <strong>{revertingTarget.turmaNome}</strong> agendada para o dia <strong>{revertingTarget.data.split('-').reverse().join('/')}</strong>?
            </p>

            <div className="p-3 bg-neutral-900/80 border border-neutral-800 rounded-xl text-xs text-left space-y-1">
              <p className="text-neutral-400">Justificativa que havia sido cadastrada:</p>
              <p className="text-neutral-200 italic font-mono text-[11px]">&quot;{revertingTarget.motivo}&quot;</p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
              <button
                type="button"
                onClick={() => setRevertingTarget(null)}
                disabled={isSubmittingRevert}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRevert}
                disabled={isSubmittingRevert}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-emerald-900/30 transition-all"
              >
                {isSubmittingRevert ? (
                  <>
                    <Clock className="w-3.5 h-3.5 animate-spin" />
                    Restaurando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Restaurar Aula
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: New Custom Event */}
      {showNewEventModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#141414] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-orange-500" />
                Cadastrar Evento Especial
              </h3>
              <button onClick={() => setShowNewEventModal(false)} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Título do Evento *</label>
                <input
                  type="text"
                  value={newEvTitulo}
                  onChange={(e) => setNewEvTitulo(e.target.value)}
                  placeholder="Ex: Seminário Técnico de Defesa Pessoal & Finalizações"
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={newEvDescricao}
                  onChange={(e) => setNewEvDescricao(e.target.value)}
                  placeholder="Detalhes, vestimenta, palestrante convidado..."
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Categoria do Evento</label>
                  <select
                    value={newEvTipo}
                    onChange={(e) => setNewEvTipo(e.target.value as any)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    <option value="seminario">Seminário / Workshop</option>
                    <option value="campeonato">Campeonato / Torneio</option>
                    <option value="prova_avaliacao">Exame de Graduação</option>
                    <option value="feriado">Feriado / Recesso</option>
                    <option value="evento_especial">Aulão Beneficente</option>
                  </select>
                </div>

                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Data *</label>
                  <input
                    type="date"
                    value={newEvDataInicio}
                    onChange={(e) => setNewEvDataInicio(e.target.value)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Horário Início</label>
                  <input
                    type="time"
                    value={newEvHorarioInicio}
                    onChange={(e) => setNewEvHorarioInicio(e.target.value)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Horário Término</label>
                  <input
                    type="time"
                    value={newEvHorarioFim}
                    onChange={(e) => setNewEvHorarioFim(e.target.value)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Local / Tatame</label>
                <input
                  type="text"
                  value={newEvLocal}
                  onChange={(e) => setNewEvLocal(e.target.value)}
                  placeholder="Ex: Arena Matriz - Tatame Principal"
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-800">
              <button
                onClick={() => setShowNewEventModal(false)}
                className="px-4 py-2 bg-neutral-900 text-neutral-400 hover:text-white rounded-xl text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveNewEvent}
                className="px-5 py-2 bg-orange-500 hover:bg-orange-600 text-black rounded-xl text-xs font-bold shadow-md shadow-orange-500/20"
              >
                Salvar Evento
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
