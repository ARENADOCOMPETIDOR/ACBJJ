import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ScanLine,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Maximize2,
  Minimize2,
  LogOut,
  Clock,
  Building,
  User,
  Volume2,
  VolumeX,
  Shield,
  Loader2,
  Check,
  Sliders,
  Eye,
  CreditCard,
  AlertTriangle,
  RotateCw,
  RefreshCw,
  Settings,
  X,
  Radio,
} from 'lucide-react';
import {
  TerminalGridMeshOverlay,
  TerminalCenterGuides,
  TerminalPixelRulers,
  TerminalResolutionBadge,
  TerminalCalibrationToolbar,
  RESOLUTION_PRESETS,
} from './TerminalCalibrationOverlay';
import { PresencaRecord, User as UserType, Student, Turma, TrainingSchedule, CheckinRequest, ProfessorCheckinRecord, AulaCancelada } from '../types';
import { verifyCredentialQuery, formatFaixaDisplay } from '../utils/carteirinhaUtils';
import { isMasterAdminCanonicalCredentialScan, MASTER_ADMIN_USER_ID, MASTER_ADMIN_UID, MASTER_ADMIN_NAME } from '../utils/masterAdminConstants';
import { TerminalAdminAttendanceMonitor } from './TerminalAdminAttendanceMonitor';
import { getAuthHeaders } from '../utils/authHeaders';
import { getGlobalAcademyRecessForDate, isAulaCancelada } from '../utils/aulasCanceladasUtils';
import { getContractLogoConfig } from '../utils/contractLogoUtils';
import { getSaoPauloDateInfo, getStudentClassesForToday, validateStudentCheckinWindow, validateProfessorCheckinWindow } from '../utils/scheduleUtils';
import {
  persistLightweightUsersCache,
  persistLightweightAlunosCache,
  getLightweightUsersCache,
  getLightweightAlunosCache,
} from '../utils/storageCache';
import {
  TerminalLayoutConfig,
  getTerminalLayoutFromLocalStorage,
  fetchTerminalLayoutFromApi,
  DEFAULT_ELEMENT_STYLES,
  maskCardId,
  isValidCardIdFormat,
} from '../utils/terminalLayoutUtils';

interface TerminalPresencaStandaloneProps {
  usuarioLogado?: UserType | null;
  usuarios?: UserType[];
  alunos?: Student[];
  turmas?: Turma[];
  trainingSchedules?: TrainingSchedule[];
  checkinsPendentes?: CheckinRequest[];
  checkinsConfirmados?: CheckinRequest[];
  professorCheckins?: ProfessorCheckinRecord[];
  aulasCanceladas?: AulaCancelada[];
  onCheckinCreated?: (checkin: CheckinRequest) => void;
  onUpdateProfessorCheckins?: (records: ProfessorCheckinRecord[]) => void;
  onClose?: () => void;
}

const STORAGE_KEY_PRESENCAS = 'arena_registro_presencas';
const STORAGE_KEY_SETTINGS = 'arena_presenca_settings';

interface TerminalSettings {
  cooldownSeconds: number;
  autoResetSeconds: number;
  soundEnabled: boolean;
  modoRestritoTerminal: boolean;
  unitName: string;
  autoSyncIntervalSeconds: number; // 0 = desativada, 30, 60 (padrão), 120, 300
}

const DEFAULT_SETTINGS: TerminalSettings = {
  cooldownSeconds: 3,
  autoResetSeconds: 3.5,
  soundEnabled: true,
  modoRestritoTerminal: false,
  unitName: 'ARENA DO COMPETIDOR — MATRIZ',
  autoSyncIntervalSeconds: 120,
};

// Mask CPF for privacy in public terminal displays
function maskCpf(cpf?: string): string {
  if (!cpf) return '---.***.***.--';
  const clean = cpf.replace(/\D/g, '');
  if (clean.length === 11) {
    return `${clean.substring(0, 3)}.***.***-${clean.substring(9)}`;
  }
  return cpf.length > 5 ? `${cpf.substring(0, 3)}***${cpf.substring(cpf.length - 2)}` : '***.***.***-**';
}

// Central status normalizer for terminal attendance reconciliation
type NormalizedPresenceStatus = 'CONFIRMED' | 'PENDING' | 'REJECTED' | 'UNKNOWN';

function normalizePresenceStatus(status?: string | null): NormalizedPresenceStatus {
  if (!status) return 'UNKNOWN';
  const s = String(status).trim().toLowerCase();
  if (['confirmado', 'confirmada', 'approved', 'aprovado', 'aprovada', 'presente', 'ok'].includes(s)) {
    return 'CONFIRMED';
  }
  if (['pendente', 'aguardando', 'waiting', 'em_analise', 'solicitado'].includes(s)) {
    return 'PENDING';
  }
  if (['rejeitado', 'rejeitada', 'falta', 'recusado', 'recusada', 'ausente', 'cancelado', 'cancelada'].includes(s)) {
    return 'REJECTED';
  }
  return 'UNKNOWN';
}

// Web Audio API feedback sounds
function playAudioFeedback(type: 'success' | 'error' | 'warning') {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();

    if (type === 'success') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      osc2.frequency.setValueAtTime(659.25, ctx.currentTime); // E5

      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(ctx.currentTime);
      osc2.start(ctx.currentTime);
      osc1.stop(ctx.currentTime + 0.4);
      osc2.stop(ctx.currentTime + 0.4);
    } else if (type === 'error') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, ctx.currentTime);
      osc.frequency.setValueAtTime(110, ctx.currentTime + 0.15);

      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);
    } else if (type === 'warning') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(330, ctx.currentTime);
      osc.frequency.setValueAtTime(330, ctx.currentTime + 0.15);

      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.3);
    }
  } catch (e) {
    // Audio context notice
  }
}

export default function TerminalPresencaStandalone({
  usuarioLogado,
  usuarios = [],
  alunos = [],
  turmas = [],
  trainingSchedules = [],
  checkinsPendentes = [],
  checkinsConfirmados = [],
  professorCheckins = [],
  aulasCanceladas = [],
  onCheckinCreated,
  onUpdateProfessorCheckins,
  onClose,
}: TerminalPresencaStandaloneProps) {
  // Ensure an active admin user context even if loaded standalone
  const activeUser = useMemo(() => {
    if (usuarioLogado) return usuarioLogado;
    try {
      const saved = localStorage.getItem('arena_session') || sessionStorage.getItem('arena_session');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {
      id: 1,
      nome: 'Administrador Portaria',
      email: 'admin@admin.com',
      tipo: 'admin',
    } as UserType;
  }, [usuarioLogado]);

  // Local synchronized state caches
  const [localProfessorCheckins, setLocalProfessorCheckins] = useState<ProfessorCheckinRecord[]>(() => {
    if (professorCheckins && professorCheckins.length > 0) return professorCheckins;
    try {
      const saved = localStorage.getItem('arena_professorCheckins');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [localCheckinsPendentes, setLocalCheckinsPendentes] = useState<CheckinRequest[]>(() => {
    if (checkinsPendentes && checkinsPendentes.length > 0) return checkinsPendentes;
    try {
      const saved = localStorage.getItem('arena_checkinsPendentes');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [localCheckinsConfirmados, setLocalCheckinsConfirmados] = useState<CheckinRequest[]>(() => {
    if (checkinsConfirmados && checkinsConfirmados.length > 0) return checkinsConfirmados;
    try {
      const saved = localStorage.getItem('arena_checkinsConfirmados');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [localPresencas, setLocalPresencas] = useState<PresencaRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PRESENCAS);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [localUsuarios, setLocalUsuarios] = useState<UserType[]>(() => {
    if (usuarios && usuarios.length > 0) return usuarios;
    const cached = getLightweightUsersCache();
    if (cached && cached.length > 0) return cached as any;
    return [];
  });

  const [localAlunos, setLocalAlunos] = useState<Student[]>(() => {
    if (alunos && alunos.length > 0) return alunos;
    const cached = getLightweightAlunosCache();
    if (cached && cached.length > 0) return cached as any;
    return [];
  });

  const [localTurmas, setLocalTurmas] = useState<Turma[]>(() => {
    if (turmas && turmas.length > 0) return turmas;
    try {
      const saved = localStorage.getItem('turmas') || localStorage.getItem('arena_turmas');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [localTrainingSchedules, setLocalTrainingSchedules] = useState<TrainingSchedule[]>(() => {
    if (trainingSchedules && trainingSchedules.length > 0) return trainingSchedules;
    try {
      const saved = localStorage.getItem('trainingSchedules') || localStorage.getItem('arena_training_schedules');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  // Background synchronization states
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const isSyncingRef = useRef<boolean>(false);

  // Derive consolidated up-to-date data
  const resolvedUsuarios = useMemo(() => {
    if (localUsuarios && localUsuarios.length > 0) return localUsuarios;
    if (usuarios && usuarios.length > 0) return usuarios;
    return [];
  }, [localUsuarios, usuarios]);

  const resolvedAlunos = useMemo(() => {
    if (localAlunos && localAlunos.length > 0) return localAlunos;
    if (alunos && alunos.length > 0) return alunos;
    return [];
  }, [localAlunos, alunos]);

  const resolvedTurmas = useMemo(() => {
    if (localTurmas && localTurmas.length > 0) return localTurmas;
    if (turmas && turmas.length > 0) return turmas;
    return [];
  }, [localTurmas, turmas]);

  const resolvedTrainingSchedules = useMemo(() => {
    if (localTrainingSchedules && localTrainingSchedules.length > 0) return localTrainingSchedules;
    if (trainingSchedules && trainingSchedules.length > 0) return trainingSchedules;
    return [];
  }, [localTrainingSchedules, trainingSchedules]);

  const resolvedCheckinsPendentes = useMemo(() => {
    if (localCheckinsPendentes && localCheckinsPendentes.length > 0) return localCheckinsPendentes;
    if (checkinsPendentes && checkinsPendentes.length > 0) return checkinsPendentes;
    return [];
  }, [localCheckinsPendentes, checkinsPendentes]);

  const resolvedCheckinsConfirmados = useMemo(() => {
    if (localCheckinsConfirmados && localCheckinsConfirmados.length > 0) return localCheckinsConfirmados;
    if (checkinsConfirmados && checkinsConfirmados.length > 0) return checkinsConfirmados;
    return [];
  }, [localCheckinsConfirmados, checkinsConfirmados]);

  const resolvedProfessorCheckins = useMemo(() => {
    if (localProfessorCheckins && localProfessorCheckins.length > 0) return localProfessorCheckins;
    if (professorCheckins && professorCheckins.length > 0) return professorCheckins;
    return [];
  }, [localProfessorCheckins, professorCheckins]);

  // Terminal State
  const [barcodeInput, setBarcodeInput] = useState('');
  const [manualCardValue, setManualCardValue] = useState('');
  const [manualCardError, setManualCardError] = useState<string | null>(null);

  const [scanResult, setScanResult] = useState<{
    status: 'WAITING' | 'IDENTIFYING' | 'REGISTERING' | 'SUCCESS' | 'NOT_FOUND' | 'DUPLICATE' | 'NO_CLASS' | 'ERROR' | 'BEFORE_WINDOW' | 'AFTER_WINDOW';
    record?: PresencaRecord;
    message?: string;
    errorMessage?: string;
    details?: {
      nome: string;
      tipo: string;
      cpf: string;
      turma?: string;
      professorResponsavel?: string;
      diaSemana?: string;
      isPendente?: boolean;
      faixaCargo?: string;
      statusConta?: string;
      horario: string;
      data: string;
      foto?: string;
      customSubMessage?: string;
      duplicateType?: 'pendente' | 'confirmada' | 'falta' | 'cooldown';
      isProfessional?: boolean;
      perfilLabel?: string;
      aulaHorario?: string;
      windowInfo?: any;
      janelaPermitida?: string;
      tentativaHorario?: string;
      roleType?: string;
      motivoRecusa?: string;
      treinosContador?: number;
    };
  }>({ status: 'WAITING' });

  // Admin Attendance Monitoring Mode (Toggled strictly by Master Admin Yuri Cruz physical card)
  const [isAdminAttendanceMonitorOpen, setIsAdminAttendanceMonitorOpen] = useState<boolean>(false);
  const isAdminAttendanceMonitorOpenRef = useRef<boolean>(false);
  isAdminAttendanceMonitorOpenRef.current = isAdminAttendanceMonitorOpen;

  const [monitorPresencas, setMonitorPresencas] = useState<PresencaRecord[]>([]);
  const [isMonitorLoading, setIsMonitorLoading] = useState<boolean>(false);
  const [monitorError, setMonitorError] = useState<string | null>(null);
  const [monitorLastUpdated, setMonitorLastUpdated] = useState<Date | null>(null);
  const [monitorNotice, setMonitorNotice] = useState<string | null>(null);

  // Mouse Auto-Hide Idle State (Hides cursor after 2s of inactivity)
  const [isMouseIdle, setIsMouseIdle] = useState<boolean>(false);
  const mouseIdleTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Function and state refs for HID scanner listener to eliminate stale closures
  const handleProcessScanRef = useRef<(code: string) => void>(() => {});
  const handleResetToWaitingRef = useRef<() => void>(() => {});
  const scanResultRef = useRef(scanResult);
  scanResultRef.current = scanResult;

  // Fullscreen state
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isProcessingScanRef = useRef<boolean>(false);

  // Calibration Tools State (Mode Calibration Mirror)
  const isPreviewUrl = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('preview') === 'true' || params.get('calibracao') === 'true';
    } catch (e) {
      return false;
    }
  }, []);

  const [showCalibrationTools, setShowCalibrationTools] = useState<boolean>(isPreviewUrl);
  const [showGridOverlay, setShowGridOverlay] = useState<boolean>(isPreviewUrl);
  const [gridSnapEnabled, setGridSnapEnabled] = useState<boolean>(true);
  const [gridSnapSize, setGridSnapSize] = useState<number>(10);
  const [showCenterGuides, setShowCenterGuides] = useState<boolean>(isPreviewUrl);
  const [showRulers, setShowRulers] = useState<boolean>(isPreviewUrl);
  const [previewZoom, setPreviewZoom] = useState<number>(0); // 0 = FIT
  const [previewResolution, setPreviewResolution] = useState<string>('1920x1080');

  const standaloneContainerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({ width: 1200, height: 800 });

  useEffect(() => {
    if (!standaloneContainerRef.current) return;
    const updateSize = () => {
      if (standaloneContainerRef.current) {
        const r = standaloneContainerRef.current.getBoundingClientRect();
        setContainerSize({ width: Math.max(320, r.width), height: Math.max(320, r.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(standaloneContainerRef.current);
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  const handleResetCalibrationView = () => {
    setPreviewZoom(0);
    setGridSnapEnabled(true);
    setGridSnapSize(10);
    setShowGridOverlay(true);
    setShowCenterGuides(true);
    setShowRulers(true);
    setPreviewResolution('1920x1080');
  };

  // Logo Config State
  const [logoConfig, setLogoConfig] = useState(getContractLogoConfig());

  // Dynamic Terminal Layout Config State
  const [layoutConfig, setLayoutConfig] = useState<TerminalLayoutConfig>(getTerminalLayoutFromLocalStorage());

  useEffect(() => {
    fetchTerminalLayoutFromApi().then((cfg) => {
      setLayoutConfig(cfg);
    });

    const handleLayoutUpdate = () => {
      setLayoutConfig(getTerminalLayoutFromLocalStorage());
    };

    window.addEventListener('arena_terminal_layout_updated', handleLayoutUpdate);
    window.addEventListener('storage', handleLayoutUpdate);

    return () => {
      window.removeEventListener('arena_terminal_layout_updated', handleLayoutUpdate);
      window.removeEventListener('storage', handleLayoutUpdate);
    };
  }, []);

  useEffect(() => {
    const handleLogoUpdate = () => setLogoConfig(getContractLogoConfig());
    window.addEventListener('arena_contract_logo_updated', handleLogoUpdate);
    window.addEventListener('storage', handleLogoUpdate);
    return () => {
      window.removeEventListener('arena_contract_logo_updated', handleLogoUpdate);
      window.removeEventListener('storage', handleLogoUpdate);
    };
  }, []);

  // Helper to retrieve element styles
  const getRenderStyle = (key: string): React.CSSProperties => {
    const el = layoutConfig.elements[key] || DEFAULT_ELEMENT_STYLES[key];
    if (!el || el.visible === false) {
      return { display: 'none' };
    }

    const scale = el.scale ?? 1;
    const rotation = el.rotation ?? 0;

    const style: React.CSSProperties = {
      position: 'relative',
      transform: `translate(${el.x || 0}${el.unitX || 'px'}, ${el.y || 0}${el.unitY || 'px'}) scale(${scale}) rotate(${rotation}deg)`,
      transformOrigin: 'center center',
      fontFamily: el.fontFamily || 'Inter, system-ui, sans-serif',
      fontSize: el.fontSize ? `${el.fontSize}px` : undefined,
      fontWeight: el.fontWeight || undefined,
      letterSpacing: el.letterSpacing || undefined,
      lineHeight: el.lineHeight || undefined,
      textTransform: el.textTransform || undefined,
      textAlign: el.alignHorizontal || undefined,
      zIndex: el.zIndex || 1,
      color: el.color || undefined,
      backgroundColor: el.bgColor || undefined,
      borderColor: el.borderColor || undefined,
      borderWidth: el.borderWidth ? `${el.borderWidth}px` : undefined,
      borderStyle: el.borderWidth ? 'solid' : undefined,
      borderRadius: el.borderRadius ? `${el.borderRadius}px` : undefined,
      padding: el.padding ? `${el.padding}px` : undefined,
      opacity: el.opacity ?? undefined,
    };

    if (el.width) style.width = `${el.width}${el.unitWidth || 'px'}`;
    if (el.height) style.height = `${el.height}${el.unitHeight || 'px'}`;
    if (el.objectFit) style.objectFit = el.objectFit;

    return style;
  };

  // Helper for single unified master card parent container across all operational states
  const getStageParentCardStyle = (status: string): React.CSSProperties => {
    const base = getRenderStyle('stage_card');
    const customWidth = layoutConfig.elements?.stage_card?.width ?? DEFAULT_ELEMENT_STYLES.stage_card?.width ?? 680;
    const customUnitW = layoutConfig.elements?.stage_card?.unitWidth || 'px';
    const customHeight = layoutConfig.elements?.stage_card?.height ?? DEFAULT_ELEMENT_STYLES.stage_card?.height ?? 520;
    const customUnitH = layoutConfig.elements?.stage_card?.unitHeight || 'px';

    const style: React.CSSProperties = {
      ...base,
      width: `${customWidth}${customUnitW}`,
      minHeight: customHeight ? `${customHeight}${customUnitH}` : undefined,
      maxWidth: '100%',
    };

    switch (status) {
      case 'SUCCESS':
        return {
          ...style,
          backgroundColor: '#092617',
          borderColor: '#10b981',
          borderWidth: '4px',
          borderStyle: 'solid',
          boxShadow: '0 0 60px rgba(16, 185, 129, 0.35)',
        };
      case 'IDENTIFYING':
        return {
          ...style,
          backgroundColor: '#181818',
          borderColor: 'rgba(59, 130, 246, 0.6)',
          borderWidth: '2px',
          borderStyle: 'solid',
          boxShadow: '0 0 50px rgba(59, 130, 246, 0.2)',
        };
      case 'REGISTERING':
        return {
          ...style,
          backgroundColor: '#181818',
          borderColor: 'rgba(245, 158, 11, 0.6)',
          borderWidth: '2px',
          borderStyle: 'solid',
          boxShadow: '0 0 50px rgba(245, 158, 11, 0.2)',
        };
      case 'NO_CLASS':
      case 'DUPLICATE':
        return {
          ...style,
          backgroundColor: '#2a1e0b',
          borderColor: '#f59e0b',
          borderWidth: '4px',
          borderStyle: 'solid',
          boxShadow: '0 0 60px rgba(245, 158, 11, 0.3)',
        };
      case 'NOT_FOUND':
      case 'ERROR':
        return {
          ...style,
          backgroundColor: '#280c0c',
          borderColor: '#ef4444',
          borderWidth: '4px',
          borderStyle: 'solid',
          boxShadow: '0 0 60px rgba(239, 68, 68, 0.3)',
        };
      case 'WAITING':
      default:
        return {
          ...style,
          boxShadow: style.boxShadow || '0 0 50px rgba(249, 115, 22, 0.15)',
        };
    }
  };

  // Real-Time Digital Clock State (Updated every second)
  const [clockTime, setClockTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setClockTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedClockTime = useMemo(() => {
    return clockTime.toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [clockTime]);

  const formattedClockDate = useMemo(() => {
    return clockTime
      .toLocaleDateString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
      .toUpperCase();
  }, [clockTime]);

  // Formatted date for Admin Attendance Monitor (e.g. 17 DE SETEMBRO DE 2026)
  const businessDateFormatted = useMemo(() => {
    const spInfo = getSaoPauloDateInfo(clockTime);
    const meses = [
      'JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO',
      'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'
    ];
    const mesNome = meses[spInfo.month - 1] || 'SETEMBRO';
    return `${spInfo.day} DE ${mesNome} DE ${spInfo.year}`;
  }, [clockTime]);

  // Mouse Auto-Hide Idle Timer (Hides cursor after 2s of inactivity)
  useEffect(() => {
    const handleMouseMove = () => {
      setIsMouseIdle(false);
      if (mouseIdleTimerRef.current) {
        clearTimeout(mouseIdleTimerRef.current);
      }
      mouseIdleTimerRef.current = setTimeout(() => {
        setIsMouseIdle(true);
      }, 2000);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('pointermove', handleMouseMove, { passive: true });

    // Initial timeout to hide cursor
    mouseIdleTimerRef.current = setTimeout(() => {
      setIsMouseIdle(true);
    }, 2000);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('pointermove', handleMouseMove);
      if (mouseIdleTimerRef.current) {
        clearTimeout(mouseIdleTimerRef.current);
      }
    };
  }, []);

  // Fetch Today's Physical Attendances for Admin Monitoring Mode
  const fetchTodayPhysicalPresencas = useCallback(async () => {
    try {
      const now = new Date();
      const spInfo = getSaoPauloDateInfo(now);
      const dataStr = spInfo.dateStr;

      setIsMonitorLoading(true);
      setMonitorError(null);

      const res = await fetch(`/api/cloudsql/presencas?data=${encodeURIComponent(dataStr)}&limit=150`, {
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      if (data && data.success && Array.isArray(data.presencas)) {
        // Exclude portal entries and Yuri special admin card scans
        const physicalRecords: PresencaRecord[] = data.presencas
          .filter((p: any) => {
            if (p.origem === 'portal') return false;
            const isYuri =
              p.userId === MASTER_ADMIN_USER_ID ||
              p.uid === MASTER_ADMIN_UID ||
              (p.nome && p.nome.trim().toUpperCase() === MASTER_ADMIN_NAME && p.tipo === 'admin');
            return !isYuri;
          })
          .sort((a: PresencaRecord, b: PresencaRecord) => {
            // Sort from most recent to oldest
            const timeA = String(a.horario || '');
            const timeB = String(b.horario || '');
            if (timeA !== timeB) {
              return timeB.localeCompare(timeA);
            }
            const dateA = a.createdAt || a.timestamp || '';
            const dateB = b.createdAt || b.timestamp || '';
            return String(dateB).localeCompare(String(dateA));
          });

        setMonitorPresencas(physicalRecords);
        setMonitorLastUpdated(new Date());
        setMonitorError(null);
      } else {
        throw new Error(data?.message || 'Falha ao processar lista de presenças.');
      }
    } catch (err: any) {
      console.warn('Erro ao atualizar presenças do monitor:', err);
      setMonitorError('NÃO FOI POSSÍVEL ATUALIZAR OS REGISTROS');
    } finally {
      setIsMonitorLoading(false);
    }
  }, []);

  // Polling for Attendance Monitor: Every 30 seconds when open (optimized to reduce origin transfer)
  useEffect(() => {
    if (!isAdminAttendanceMonitorOpen) return;

    fetchTodayPhysicalPresencas();

    const interval = setInterval(() => {
      fetchTodayPhysicalPresencas();
    }, 30000);

    return () => clearInterval(interval);
  }, [isAdminAttendanceMonitorOpen, fetchTodayPhysicalPresencas]);

  // Settings State
  const [settings, setSettings] = useState<TerminalSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch (e) {}
    return DEFAULT_SETTINGS;
  });

  const handleSaveSettings = useCallback((newSet: TerminalSettings) => {
    setSettings(newSet);
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(newSet));
    } catch (e) {}
  }, []);

  const lastTerminalSyncTimestampRef = useRef<number>(0);

  // Lightweight Background Synchronization Engine via /api/terminal/sync (payload < 2KB)
  const syncTerminalData = useCallback(async (isManual: boolean = false) => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncing(true);

    try {
      const lastSyncSince = lastTerminalSyncTimestampRef.current;
      const queryParam = lastSyncSince > 0 && !isManual ? `?since=${lastSyncSince}` : '';

      const response = await fetch(`/api/terminal/sync${queryParam}`, {
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          ...getAuthHeaders(),
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data && data.updated === false) {
          // Zero delta from server! Payload was ~40 bytes.
          setLastSyncTime(new Date());
          return;
        }

        if (data && typeof data === 'object') {
          lastTerminalSyncTimestampRef.current = Date.now();

          // 1. Update professorCheckins
          if (Array.isArray(data.professorCheckins)) {
            setLocalProfessorCheckins(data.professorCheckins);
            try {
              localStorage.setItem('arena_professorCheckins', JSON.stringify(data.professorCheckins));
            } catch (e) {}
            if (onUpdateProfessorCheckins) {
              onUpdateProfessorCheckins(data.professorCheckins);
            }
          }

          // 2. Update checkinsPendentes
          if (Array.isArray(data.checkinsPendentes)) {
            setLocalCheckinsPendentes(data.checkinsPendentes);
            try {
              localStorage.setItem('arena_checkinsPendentes', JSON.stringify(data.checkinsPendentes));
            } catch (e) {}
          }

          // 3. Update checkinsConfirmados
          if (Array.isArray(data.checkinsConfirmados)) {
            setLocalCheckinsConfirmados(data.checkinsConfirmados);
            try {
              localStorage.setItem('arena_checkinsConfirmados', JSON.stringify(data.checkinsConfirmados));
            } catch (e) {}
          }

          // 4. Update presencas
          const presList = data.presencas || data.registroPresencas;
          if (Array.isArray(presList)) {
            setLocalPresencas(presList);
            try {
              localStorage.setItem(STORAGE_KEY_PRESENCAS, JSON.stringify(presList));
            } catch (e) {}
          }

          setLastSyncTime(new Date());

          // Broadcast silent sync completion across tabs
          window.dispatchEvent(new CustomEvent('arena_firestore_sync', {
            detail: {
              source: 'terminal_auto_sync',
              timestamp: Date.now(),
            },
          }));
        }
      }
    } catch (err) {
      console.warn('[Terminal Lightweight Sync Notice]:', err);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [onUpdateProfessorCheckins]);

  // Periodic Silent Polling Hook (120s interval default)
  useEffect(() => {
    // 1. Immediate sync on initial render
    syncTerminalData(false);

    // 2. Set interval polling if enabled (minimum 120s to preserve origin transfer bandwidth)
    const intervalSec = settings.autoSyncIntervalSeconds ? Math.max(settings.autoSyncIntervalSeconds, 120) : 120;
    if (intervalSec <= 0) {
      return; // Sync desativada (apenas manual)
    }

    const intervalTimer = setInterval(() => {
      syncTerminalData(false);
    }, intervalSec * 1000);

    return () => {
      clearInterval(intervalTimer);
    };
  }, [settings.autoSyncIntervalSeconds, syncTerminalData]);

  // Cross-tab and window event listener
  useEffect(() => {
    const handleStorageOrSync = (e: any) => {
      try {
        if (e.key === 'arena_professorCheckins' || e.detail?.key === 'professorCheckins') {
          const val = e.detail?.value || JSON.parse(localStorage.getItem('arena_professorCheckins') || '[]');
          if (Array.isArray(val)) setLocalProfessorCheckins(val);
        }
        if (e.key === 'arena_checkinsPendentes' || e.detail?.key === 'checkinsPendentes') {
          const val = e.detail?.value || JSON.parse(localStorage.getItem('arena_checkinsPendentes') || '[]');
          if (Array.isArray(val)) setLocalCheckinsPendentes(val);
        }
        if (e.key === 'arena_checkinsConfirmados' || e.detail?.key === 'checkinsConfirmados') {
          const val = e.detail?.value || JSON.parse(localStorage.getItem('arena_checkinsConfirmados') || '[]');
          if (Array.isArray(val)) setLocalCheckinsConfirmados(val);
        }
        if (e.key === STORAGE_KEY_PRESENCAS || e.detail?.key === STORAGE_KEY_PRESENCAS) {
          const val = e.detail?.value || JSON.parse(localStorage.getItem(STORAGE_KEY_PRESENCAS) || '[]');
          if (Array.isArray(val)) setLocalPresencas(val);
        }
        if (e.key === STORAGE_KEY_SETTINGS) {
          const val = JSON.parse(localStorage.getItem(STORAGE_KEY_SETTINGS) || '{}');
          setSettings((prev) => ({ ...prev, ...val }));
        }
      } catch (err) {}
    };

    window.addEventListener('storage', handleStorageOrSync);
    window.addEventListener('arena_firestore_sync', handleStorageOrSync);
    return () => {
      window.removeEventListener('storage', handleStorageOrSync);
      window.removeEventListener('arena_firestore_sync', handleStorageOrSync);
    };
  }, []);

  const unitName = settings.unitName;
  const currentTime = formattedClockTime;
  const currentDate = formattedClockDate;
  const soundEnabled = settings.soundEnabled;
  const toggleSound = () => setSettings((s) => ({ ...s, soundEnabled: !s.soundEnabled }));
  const scanState = scanResult;
  const currentBarcode = barcodeInput;

  // References & Cooldown tracking
  const inputRef = useRef<HTMLInputElement>(null);
  const lastScanMapRef = useRef<Record<string, number>>({});
  const autoResetTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // USB / HID Barcode Scanner Buffer & Timing Refs
  const scannerBufferRef = useRef<string>('');
  const lastScannerKeyTimeRef = useRef<number>(0);
  const scannerKeyTimestampsRef = useRef<number[]>([]);
  const scannerTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastProcessedCodeRef = useRef<{ code: string; timestamp: number }>({ code: '', timestamp: 0 });

  const [isScanningHid, setIsScanningHid] = useState<boolean>(false);
  const [scannedPreviewCode, setScannedPreviewCode] = useState<string>('');

  // Listen for Fullscreen Changes
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  // Robust Global HID Barcode Reader Engine (Captures Keystroke Bursts from Bematech / USB Scanners)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      // If user is actively typing inside an input/textarea in calibration modal or editor, don't intercept normal typing
      const isCalibrationOrModalInput =
        showCalibrationTools ||
        (target &&
          (target.closest('.modal') ||
            target.closest('.editor-toolbar') ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable));

      if (isCalibrationOrModalInput) {
        return;
      }

      const now = Date.now();
      const timeSinceLastKey = now - lastScannerKeyTimeRef.current;
      lastScannerKeyTimeRef.current = now;

      // Check for Escape or Space to manually reset screen immediately
      if (e.key === 'Escape' || (e.key === ' ' && scanResultRef.current.status !== 'WAITING' && !target?.tagName.match(/INPUT|TEXTAREA/))) {
        if (isAdminAttendanceMonitorOpenRef.current) {
          // Do not close the admin monitor via keyboard Escape/Space
          return;
        }
        e.preventDefault();
        handleResetToWaitingRef.current();
        return;
      }

      // Check for Enter or Tab (Standard Barcode Scanner Suffix / Terminator)
      if (e.key === 'Enter' || e.key === 'Tab') {
        const buffer = scannerBufferRef.current.trim();
        const timestamps = scannerKeyTimestampsRef.current;

        // If buffer has at least 3 characters from scanner burst
        if (buffer.length >= 3) {
          e.preventDefault();
          e.stopPropagation();

          // Deduplication check: ignore duplicate scan of same code within 1500ms
          if (
            lastProcessedCodeRef.current.code === buffer &&
            now - lastProcessedCodeRef.current.timestamp < 1500
          ) {
            scannerBufferRef.current = '';
            scannerKeyTimestampsRef.current = [];
            setIsScanningHid(false);
            return;
          }

          lastProcessedCodeRef.current = { code: buffer, timestamp: now };
          const codeToExecute = buffer;

          // Clear buffer immediately to prevent re-entry
          scannerBufferRef.current = '';
          scannerKeyTimestampsRef.current = [];
          setIsScanningHid(false);
          setScannedPreviewCode(codeToExecute);

          // Route directly to standard verification pipeline
          handleProcessScanRef.current(codeToExecute);
          return;
        }

        // Reset buffer on empty Enter
        scannerBufferRef.current = '';
        scannerKeyTimestampsRef.current = [];
        setIsScanningHid(false);
        return;
      }

      // Single printable character (Letters, Numbers, Hyphens, Slashes, Colons, etc.)
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // If inter-key delay > 120ms, it is human typing or start of a new scan
        if (timeSinceLastKey > 120) {
          scannerBufferRef.current = e.key;
          scannerKeyTimestampsRef.current = [now];
        } else {
          scannerBufferRef.current += e.key;
          scannerKeyTimestampsRef.current.push(now);
        }

        // If rapid keystrokes detected, trigger UI scanner feedback
        if (scannerBufferRef.current.length >= 2 && timeSinceLastKey <= 85) {
          setIsScanningHid(true);
        }

        // Clear existing trailing timer
        if (scannerTimerRef.current) {
          clearTimeout(scannerTimerRef.current);
        }

        // Suffix-less scanner fallback: if scanner doesn't send Enter, auto-flush when rapid burst stops
        scannerTimerRef.current = setTimeout(() => {
          const trailingBuffer = scannerBufferRef.current.trim();
          const trailingTimestamps = scannerKeyTimestampsRef.current;

          if (trailingBuffer.length >= 6 && trailingTimestamps.length >= 5) {
            const totalDuration = trailingTimestamps[trailingTimestamps.length - 1] - trailingTimestamps[0];
            const avgInterval = totalDuration / (trailingTimestamps.length - 1);

            // Fast average speed typical of hardware USB scanners (<= 65ms per character)
            if (avgInterval <= 65) {
              if (
                lastProcessedCodeRef.current.code !== trailingBuffer ||
                Date.now() - lastProcessedCodeRef.current.timestamp >= 1500
              ) {
                lastProcessedCodeRef.current = { code: trailingBuffer, timestamp: Date.now() };
                scannerBufferRef.current = '';
                scannerKeyTimestampsRef.current = [];
                setIsScanningHid(false);
                setScannedPreviewCode(trailingBuffer);
                handleProcessScanRef.current(trailingBuffer);
                return;
              }
            }
          }
          setIsScanningHid(false);
        }, 140);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
      if (scannerTimerRef.current) {
        clearTimeout(scannerTimerRef.current);
      }
    };
  }, [showCalibrationTools]);

  // Helper to persist a new attendance record to Cloud SQL
  const persistPresenca = async (record: PresencaRecord): Promise<PresencaRecord> => {
    const response = await fetch('/api/cloudsql/presencas/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(record),
    });

    if (!response.ok) {
      let errMsg = `Erro na requisição: HTTP ${response.status}`;
      let errCode = '';
      let errRecesso: unknown;
      try {
        const errJson = await response.json();
        if (errJson) {
          if (errJson.message) errMsg = errJson.message;
          else if (errJson.error) errMsg = errJson.error;
          if (errJson.code) errCode = errJson.code;
          if (errJson.reason) errCode = errJson.reason;
          if (errJson.recesso) errRecesso = errJson.recesso;
        }
      } catch (e) {
        const errText = await response.text().catch(() => '');
        if (errText) errMsg = errText;
      }
      const customErr = new Error(errMsg);
      (customErr as any).code = errCode;
      if (errRecesso !== undefined) (customErr as any).recesso = errRecesso;
      throw customErr;
    }

    const result = await response.json();

    if (!result || !result.success) {
      const err = new Error(result?.message || result?.error || 'Não foi possível registrar a presença no banco de dados.');
      if (result?.code) (err as any).code = result.code;
      if (result?.recesso) (err as any).recesso = result.recesso;
      throw err;
    }

    const savedRecord = (result.presenca as PresencaRecord) || record;

    // Update LocalStorage backup
    try {
      const existingSaved = localStorage.getItem(STORAGE_KEY_PRESENCAS);
      const list: PresencaRecord[] = existingSaved ? JSON.parse(existingSaved) : [];
      const updated = [savedRecord, ...list.filter((p) => p.id !== savedRecord.id)];
      localStorage.setItem(STORAGE_KEY_PRESENCAS, JSON.stringify(updated));
    } catch (e) {}

    return savedRecord;
  };

  const showAcademyRecessBlockedResult = (startDate?: string, endDate?: string) => {
    const spInfo = getSaoPauloDateInfo();
    const start = String(startDate || spInfo.dateStr).slice(0, 10);
    const end = String(endDate || start).slice(0, 10);
    const formatDate = (value: string) => {
      const parts = value.split('-');
      return parts.length === 3 ? parts.reverse().join('/') : value;
    };
    const startDisplay = formatDate(start);
    const endDisplay = formatDate(end);

    setScanResult({
      status: 'NO_CLASS',
      message: 'PRESENÇA NÃO REGISTRADA — RECESSO DA ACADEMIA',
      details: {
        nome: 'PERÍODO DE RECESSO',
        tipo: 'COMUNICADO OFICIAL',
        cpf: 'REGISTROS SUSPENSOS',
        data: spInfo.dateStr.split('-').reverse().join('/'),
        horario: spInfo.timeStr,
        customSubMessage: `Não foi possível registrar a presença porque a Arena do Competidor está em período de recesso de ${startDisplay} até ${endDisplay}.`,
        statusConta: `RECESSO DA ACADEMIA: ${startDisplay} até ${endDisplay}. Nenhuma presença ou check-in será registrado nesse período.`,
      },
    });
  };

  // Process Barcode Scan Input (HID Emulation / Enter Key)
  const handleProcessScan = async (codeToProcess?: string) => {
    const rawCode = (codeToProcess || barcodeInput).trim();
    setBarcodeInput('');

    if (!rawCode) return;

    // Protection against duplicate ENTER or multi-scan triggers
    if (isProcessingScanRef.current) return;
    isProcessingScanRef.current = true;

    // 0. VERIFICAÇÃO DE CARTEIRINHA CORINGA (AULAS EXPERIMENTAIS - ISOLAMENTO TOTAL)
    const cleanScanCode = (rawCode || '').trim();
    const upperScanCode = cleanScanCode.toUpperCase();
    const isCoringaScan =
      upperScanCode.includes('CORINGA') ||
      cleanScanCode.toLowerCase().startsWith('coringa_') ||
      upperScanCode.startsWith('CRED-CORINGA') ||
      upperScanCode.startsWith('ACBJJ-CORINGA') ||
      upperScanCode.startsWith('ACBJJCORINGA') ||
      cleanScanCode.includes('/verify/coringa/') ||
      /^ACBJJ-0[1-5]$/.test(upperScanCode) ||
      /^CRED-ACBJJ-0[1-5]$/.test(upperScanCode) ||
      /^ACBJJ-0[1-5]-AUTH$/.test(upperScanCode);

    if (isCoringaScan) {
      const recessToday = getGlobalAcademyRecessForDate(getSaoPauloDateInfo().dateStr, aulasCanceladas);
      if (recessToday) {
        if (autoResetTimeoutRef.current) clearTimeout(autoResetTimeoutRef.current);
        if (settings.soundEnabled) playAudioFeedback('warning');
        showAcademyRecessBlockedResult(recessToday.data, recessToday.dataFim || recessToday.data);
        setBarcodeInput('');
        setManualCardValue('');
        setManualCardError(null);
        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }

      if (autoResetTimeoutRef.current) {
        clearTimeout(autoResetTimeoutRef.current);
      }

      setScanResult({
        status: 'IDENTIFYING',
        message: 'IDENTIFICANDO CREDENCIAL EXPERIMENTAL...',
        details: {
          nome: 'VERIFICANDO VÍNCULO...',
          tipo: 'AULA EXPERIMENTAL',
          cpf: '***.***.***-**',
          horario: getSaoPauloDateInfo().timeStr,
          data: getSaoPauloDateInfo().dateStr,
        },
      });

      try {
        const response = await fetch('/api/cloudsql/aulas-experimentais/terminal-checkin', {
          method: 'POST',
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleanScanCode }),
        });

        const data = await response.json().catch(() => ({}));

        if (data.code === 'ACADEMY_RECESS_ACTIVE') {
          if (settings.soundEnabled) playAudioFeedback('warning');
          showAcademyRecessBlockedResult(data.recesso?.startDate, data.recesso?.endDate);
        } else if (data.success) {
          if (settings.soundEnabled) playAudioFeedback('success');

          setScanResult({
            status: 'SUCCESS',
            message: 'CHECK-IN CONFIRMADO — AULA EXPERIMENTAL',
            details: {
              nome: data.nome || 'Visitante Experimental',
              tipo: 'AULA EXPERIMENTAL',
              cpf: data.cpf || '',
              turma: data.turma || 'Turma Regular',
              faixaCargo: `CREDENCIAL ${data.coringaCodigo || 'ACBJJ'}`,
              horario: data.horario || getSaoPauloDateInfo().timeStr,
              data: data.dataAula || getSaoPauloDateInfo().dateStr,
              treinosContador: data.totalPresencas,
              statusConta: `Aula Experimental confirmada com sucesso (${data.totalPresencas}º treino). Seja bem-vindo à Arena!`,
            },
          });
        } else if (data.code === 'CORINGA_NOT_LINKED') {
          if (settings.soundEnabled) playAudioFeedback('warning');

          setScanResult({
            status: 'NOT_FOUND',
            message: data.message || 'Esta credencial de aula experimental não está vinculada a nenhum competidor no momento.',
            details: {
              nome: 'CREDENCIAL NÃO VINCULADA',
              tipo: `AULA EXPERIMENTAL — ${data.coringaCodigo || 'ACBJJ'}`,
              cpf: 'SEM VÍNCULO ATIVO',
              horario: getSaoPauloDateInfo().timeStr,
              data: getSaoPauloDateInfo().dateStr,
              statusConta: 'Esta credencial de aula experimental não está vinculada a nenhum competidor no momento.',
            },
          });
        } else if (data.code === 'ALREADY_CHECKED_IN') {
          if (settings.soundEnabled) playAudioFeedback('warning');

          setScanResult({
            status: 'DUPLICATE',
            message: 'PRESENÇA JÁ CONFIRMADA — AULA EXPERIMENTAL',
            details: {
              nome: data.nome || 'Competidor Experimental',
              tipo: 'AULA EXPERIMENTAL',
              cpf: data.cpf || '',
              turma: data.turma || 'Turma Regular',
              faixaCargo: `CREDENCIAL ${data.coringaCodigo || 'ACBJJ'}`,
              horario: data.horario || getSaoPauloDateInfo().timeStr,
              data: getSaoPauloDateInfo().dateStr,
              statusConta: 'Presença nesta aula experimental já foi registrada hoje.',
            },
          });
        } else {
          if (settings.soundEnabled) playAudioFeedback('error');

          setScanResult({
            status: 'NOT_FOUND',
            message: data.message || 'Não foi possível validar esta carteirinha coringa.',
            details: {
              nome: 'ERRO NA VALIDAÇÃO',
              tipo: 'AULA EXPERIMENTAL',
              cpf: '---',
              horario: getSaoPauloDateInfo().timeStr,
              data: getSaoPauloDateInfo().dateStr,
            },
          });
        }
      } catch (err: any) {
        if (settings.soundEnabled) playAudioFeedback('error');
        setScanResult({
          status: 'NOT_FOUND',
          message: 'Falha de comunicação ao ler carteirinha coringa no terminal.',
        });
      } finally {
        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
      }
      return;
    }

    // 1. Verify credential through carteirinhaUtils logic
    const verification = verifyCredentialQuery(
      rawCode,
      'codigo_manual',
      activeUser.nome || 'Terminal Portaria',
      usuarios,
      alunos,
      activeUser
    );

    // Resolve target matched user for canonical Master Admin verification
    const adminCheckCred = verification.credential;
    const isStudentCred = adminCheckCred?.entityType === 'student' || String(adminCheckCred?.userTipo || '').toLowerCase() === 'aluno';
    const adminCheckCpf = verification.holderCpf || (adminCheckCred as any)?.cpf || adminCheckCred?.rawCarteirinha?.student?.cpf || adminCheckCred?.rawCarteirinha?.user?.cpf || '';
    const adminCheckMatchedUser = adminCheckCred && !isStudentCred
      ? (usuarios.find((u) => String(u.id) === String(adminCheckCred.entityId || adminCheckCred.userId) || (adminCheckCpf && u.cpf?.replace(/\D/g, '') === adminCheckCpf.replace(/\D/g, ''))) || adminCheckCred.rawCarteirinha?.user || null)
      : null;

    const isMasterAdminScan = isMasterAdminCanonicalCredentialScan(verification, adminCheckMatchedUser, usuarios);

    // =========================================================================
    // CASE A: MONITOR IS CURRENTLY OPEN
    // =========================================================================
    if (isAdminAttendanceMonitorOpenRef.current) {
      if (isMasterAdminScan) {
        // Master Admin (Yuri Cruz) scanned again -> CLOSE MONITOR MODE!
        if (settings.soundEnabled) playAudioFeedback('success');
        isAdminAttendanceMonitorOpenRef.current = false;
        setIsAdminAttendanceMonitorOpen(false);
        setScanResult({ status: 'WAITING' });
        setBarcodeInput('');
        setManualCardValue('');
        setManualCardError(null);
        setMonitorNotice(null);
        isProcessingScanRef.current = false;
        setTimeout(() => {
          inputRef.current?.focus();
        }, 50);
        return;
      } else {
        // Any other card scanned while monitor is open:
        // Must NOT register attendance, must NOT close monitor, must NOT reset by timer.
        if (settings.soundEnabled) playAudioFeedback('error');
        setMonitorNotice('MODO ADMINISTRADOR ATIVO — APROXIME A CARTEIRINHA DO PROFESSOR YURI CRUZ PARA SAIR');
        setTimeout(() => {
          setMonitorNotice(null);
        }, 3500);
        isProcessingScanRef.current = false;
        return;
      }
    }

    // =========================================================================
    // CASE B: MONITOR IS CLOSED & MASTER ADMIN SCANS -> OPEN MONITOR MODE!
    // =========================================================================
    if (isMasterAdminScan) {
      if (autoResetTimeoutRef.current) {
        clearTimeout(autoResetTimeoutRef.current);
      }
      if (settings.soundEnabled) playAudioFeedback('success');
      setScanResult({ status: 'WAITING' });
      setBarcodeInput('');
      setManualCardValue('');
      setManualCardError(null);
      isAdminAttendanceMonitorOpenRef.current = true;
      setIsAdminAttendanceMonitorOpen(true);
      // fetchTodayPhysicalPresencas is triggered immediately by useEffect on isOpen transition
      isProcessingScanRef.current = false;
      return;
    }

    // Normal attendance registration continues below:
    if (autoResetTimeoutRef.current) {
      clearTimeout(autoResetTimeoutRef.current);
    }

    const now = new Date();
    const nowMs = now.getTime();
    const spInfo = getSaoPauloDateInfo(now);
    const dataStr = spInfo.dateStr;
    const horarioStr = spInfo.timeStr;
    const formattedDataPtBr = spInfo.dateStr.split('-').reverse().join('/');

    const recessoAtivoHoje = getGlobalAcademyRecessForDate(dataStr, aulasCanceladas);
    if (recessoAtivoHoje) {
      if (settings.soundEnabled) playAudioFeedback('warning');
      showAcademyRecessBlockedResult(recessoAtivoHoje.data, recessoAtivoHoje.dataFim || recessoAtivoHoje.data);
      setBarcodeInput('');
      setManualCardValue('');
      setManualCardError(null);
      isProcessingScanRef.current = false;
      return;
    }

    // STATE 1: IDENTIFICANDO CARTEIRINHA...
    setScanResult({
      status: 'IDENTIFYING',
      message: 'IDENTIFICANDO CARTEIRINHA...',
      details: {
        nome: 'BUSCANDO CADASTRO...',
        tipo: 'LOCALIZANDO',
        cpf: '***.***.***-**',
        horario: horarioStr,
        data: dataStr,
      },
    });

    // Brief async delay for smooth visual state transition
    await new Promise((resolve) => setTimeout(resolve, 100));

    if (!verification.success || !verification.credential) {
      if (settings.soundEnabled) playAudioFeedback('error');

      const isStatusBlock = verification.holderStatus === 'inativo' || verification.holderStatus === 'cancelado' || verification.holderStatus === 'revogado';
      const failureTitle = isStatusBlock
        ? `CARTEIRINHA ${verification.holderStatus.toUpperCase()}`
        : 'CARTEIRINHA NÃO ENCONTRADA';

      setScanResult({
        status: 'NOT_FOUND',
        message: verification.message || (isStatusBlock ? `Carteirinha ${verification.holderStatus} no sistema. Registro de presença bloqueado.` : 'Não foi possível identificar esta carteirinha.'),
        details: {
          nome: verification.holderNome || 'CARTEIRINHA NÃO ENCONTRADA',
          tipo: isStatusBlock ? `STATUS: ${verification.holderStatus.toUpperCase()}` : 'DESCONHECIDO',
          cpf: maskCpf(verification.holderCpf),
          horario: horarioStr,
          data: dataStr,
          foto: verification.holderFoto || '',
          turma: verification.holderTurma || '',
        },
      });

      isProcessingScanRef.current = false;
      autoResetTimeoutRef.current = setTimeout(() => {
        setScanResult({ status: 'WAITING' });
        inputRef.current?.focus();
      }, settings.autoResetSeconds * 1000);
      return;
    }

    const cred = verification.credential;
    const targetKey = String(cred.id || cred.userId || cred.entityId || rawCode);
    const resolvedHolderNome = verification.holderNome || cred.userNome || 'Titular Arena';
    const resolvedHolderCpf = verification.holderCpf || (cred as any).cpf || cred.rawCarteirinha?.student?.cpf || cred.rawCarteirinha?.user?.cpf || '';
    const resolvedHolderFoto = verification.holderFoto || cred.fotoPerfil || '';
    const isStudent = cred.entityType === 'student' || String(cred.userTipo || '').toLowerCase() === 'aluno';
    const resolvedHolderStatus = verification.holderStatus === 'ativo' ? 'CONTA ATIVA' : (verification.holderStatus === 'revogado' ? 'REVOGADA' : 'INATIVA');

    // Find student or teacher for class & professor resolution
    const matchedStudentObj = isStudent
      ? (alunos.find((a) => String(a.id) === String(cred.entityId) || (resolvedHolderCpf && a.cpf?.replace(/\D/g, '') === resolvedHolderCpf.replace(/\D/g, ''))) || cred.rawCarteirinha?.student || null)
      : null;
    const matchedUserObj = !isStudent || !matchedStudentObj
      ? (usuarios.find((u) => String(u.id) === String(cred.entityId || cred.userId) || (resolvedHolderCpf && u.cpf?.replace(/\D/g, '') === resolvedHolderCpf.replace(/\D/g, ''))) || cred.rawCarteirinha?.user || null)
      : null;
    const targetStudentId = matchedStudentObj?.id || (cred.entityType === 'student' && cred.entityId ? Number(cred.entityId) : null);

    // REGRA 4 DO PROJETO ACBJJ: Validação rigorosa de aluno vs docente
    if (!isStudent) {
      if (!matchedUserObj) {
        if (settings.soundEnabled) playAudioFeedback('error');
        setScanResult({
          status: 'ERROR' as any,
          message: 'CADASTRO DOCENTE NÃO ENCONTRADO',
          details: {
            nome: resolvedHolderNome,
            tipo: 'PROFESSOR / INSTRUTOR',
            cpf: maskCpf(resolvedHolderCpf),
            statusConta: 'CONTA NÃO LOCALIZADA',
            horario: spInfo.timeStr,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            customSubMessage: 'Usuário não foi localizado na base de docentes cadastrados. Check-in rejeitado.',
          },
        });
        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }

      if (matchedUserObj.tipo === 'aluno') {
        if (settings.soundEnabled) playAudioFeedback('error');
        setScanResult({
          status: 'ERROR' as any,
          message: 'PERFIL DOCENTE INVÁLIDO',
          details: {
            nome: resolvedHolderNome,
            tipo: 'ALUNO',
            cpf: maskCpf(resolvedHolderCpf),
            statusConta: 'PERFIL ALUNO INCOMPATÍVEL',
            horario: spInfo.timeStr,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            customSubMessage: 'Este usuário está cadastrado como Aluno e não pode registrar presença no módulo de professores/instrutores.',
          },
        });
        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }
    } else {
      if (!matchedStudentObj && !matchedUserObj) {
        if (settings.soundEnabled) playAudioFeedback('error');
        setScanResult({
          status: 'ERROR' as any,
          message: 'ALUNO NÃO LOCALIZADO',
          details: {
            nome: resolvedHolderNome,
            tipo: 'ALUNO / ATLETA',
            cpf: maskCpf(resolvedHolderCpf),
            statusConta: 'CADASTRO NÃO LOCALIZADO',
            horario: spInfo.timeStr,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            customSubMessage: 'Cadastro de aluno não foi localizado na base do sistema. Check-in rejeitado.',
          },
        });
        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }
    }

    // Resolve real scheduled class for today
    const studentScheduleResult = getStudentClassesForToday(
      matchedStudentObj,
      matchedUserObj,
      resolvedTrainingSchedules,
      resolvedTurmas
    );

    let resolvedHolderTurma = '';
    let resolvedHolderProfessor = '';

    if (studentScheduleResult.classesToday && studentScheduleResult.classesToday.length > 0) {
      const chosenClass = studentScheduleResult.classesToday[0] as any;
      resolvedHolderTurma = chosenClass.nomeTurma || chosenClass.turmaNome || chosenClass.turma || '';
      resolvedHolderProfessor = chosenClass.instrutorNome
        ? (chosenClass.instrutorNome.toUpperCase().startsWith('INSTRUTOR') ? chosenClass.instrutorNome.toUpperCase() : `INSTRUTOR ${chosenClass.instrutorNome.toUpperCase()}`)
        : (chosenClass.professorNome || '');
    }

    if (!resolvedHolderTurma) {
      resolvedHolderTurma = matchedStudentObj?.turma || (matchedStudentObj as any)?.turmas?.[0] || verification.holderTurma || (cred as any).turma || '';
      if (!resolvedHolderTurma) {
        resolvedHolderTurma = isStudent ? 'Sem Turma Hoje' : 'Geral';
      }
    }

    if (!resolvedHolderProfessor) {
      resolvedHolderProfessor = (matchedStudentObj as any)?.professorResponsavelNome || (matchedStudentObj as any)?.professor || (cred as any)?.professor || '';
      if (!resolvedHolderProfessor && resolvedHolderTurma) {
        const matchProf = usuarios.find((u) => u.tipo === 'professor' && ((u as any).turmas?.includes(resolvedHolderTurma) || (u as any).turma === resolvedHolderTurma));
        if (matchProf) resolvedHolderProfessor = matchProf.nome;
      }
      if (!resolvedHolderProfessor) {
        resolvedHolderProfessor = isStudent ? 'PROFESSOR YURI CRUZ' : resolvedHolderNome;
      }
    }

    // Canonical Faixa / Perfil Display
    const rawFaixa = matchedStudentObj?.faixa || (matchedUserObj as any)?.faixa || verification.holderPerfilLabel || cred.userTipo || '';
    const resolvedFaixaDisplay = isStudent ? formatFaixaDisplay(rawFaixa) : (verification.holderPerfilLabel || cred.userTipo || 'Professor');
    const resolvedHolderPerfil = resolvedFaixaDisplay;

    // Helper to extract original time/date from existing checkin/presenca
    const formatOriginalDateTime = (recDate?: string, recDataHora?: string, recHorario?: string) => {
      let origTime = recHorario || spInfo.timeStr;
      if (recDataHora && recDataHora.includes('T')) {
        const tPart = recDataHora.split('T')[1];
        if (tPart) origTime = tPart.substring(0, 8);
      }
      let origDate = formattedDataPtBr;
      if (recDate && recDate.includes('-')) {
        const parts = recDate.split('-');
        if (parts.length === 3) origDate = `${parts[2]}/${parts[1]}/${parts[0]}`;
      } else if (recDate) {
        origDate = recDate;
      }
      return { origTime, origDate };
    };

    // 2. Canonical Attendance / Check-in Window Validation
    if (isStudent) {
      const windowCheck = validateStudentCheckinWindow(
        matchedStudentObj,
        matchedUserObj,
        resolvedTrainingSchedules,
        resolvedTurmas,
        nowMs
      );

      if (!windowCheck.allowed) {
        if (settings.soundEnabled) playAudioFeedback('warning');

        if (windowCheck.status === 'CANCELADA') {
          setScanResult({
            status: 'NO_CLASS' as any,
            message: 'AULA SUSPENSA / CANCELADA HOJE',
            details: {
              nome: resolvedHolderNome,
              tipo: 'ALUNO / ATLETA',
              cpf: maskCpf(resolvedHolderCpf),
              turma: resolvedHolderTurma,
              professorResponsavel: resolvedHolderProfessor,
              diaSemana: spInfo.dayName,
              faixaCargo: resolvedHolderPerfil,
              statusConta: `MOTIVO: ${windowCheck.motivoCancelamento || 'Aula suspensa nesta data'}`,
              horario: spInfo.timeStr,
              data: formattedDataPtBr,
              foto: resolvedHolderFoto,
              customSubMessage: `A aula desta data foi cancelada pela equipe de professores. Motivo: ${windowCheck.motivoCancelamento || 'Sem justificativa informada'}.`,
            },
          });
        } else if (windowCheck.status === 'BEFORE_WINDOW') {
          setScanResult({
            status: 'BEFORE_WINDOW' as any,
            message: 'CHECK-IN AINDA NÃO LIBERADO',
            details: {
              nome: resolvedHolderNome,
              tipo: 'ALUNO / ATLETA',
              cpf: maskCpf(resolvedHolderCpf),
              turma: resolvedHolderTurma,
              professorResponsavel: resolvedHolderProfessor,
              diaSemana: spInfo.dayName,
              faixaCargo: resolvedHolderPerfil,
              statusConta: `DISPONÍVEL A PARTIR DAS ${windowCheck.windowStartStr} (15 MIN ANTES)`,
              horario: spInfo.timeStr,
              data: formattedDataPtBr,
              foto: resolvedHolderFoto,
              customSubMessage: `A aula das ${windowCheck.classTimeStr} permite registro de presença das ${windowCheck.windowStartStr} até às ${windowCheck.windowEndStr}.`,
              windowInfo: {
                classTime: windowCheck.classTimeStr,
                windowStart: windowCheck.windowStartStr,
                windowEnd: windowCheck.windowEndStr,
              },
            },
          });
        } else if (windowCheck.status === 'AFTER_WINDOW') {
          setScanResult({
            status: 'AFTER_WINDOW' as any,
            message: 'CHECK-IN ENCERRADO',
            details: {
              nome: resolvedHolderNome,
              tipo: 'ALUNO / ATLETA',
              cpf: maskCpf(resolvedHolderCpf),
              turma: resolvedHolderTurma,
              professorResponsavel: resolvedHolderProfessor,
              diaSemana: spInfo.dayName,
              faixaCargo: resolvedHolderPerfil,
              statusConta: `JANELA ENCERROU ÀS ${windowCheck.windowEndStr}`,
              horario: spInfo.timeStr,
              data: formattedDataPtBr,
              foto: resolvedHolderFoto,
              customSubMessage: `O período de presença para a aula das ${windowCheck.classTimeStr} encerrou às ${windowCheck.windowEndStr} (limite de 3h após o início).`,
              windowInfo: {
                classTime: windowCheck.classTimeStr,
                windowStart: windowCheck.windowStartStr,
                windowEnd: windowCheck.windowEndStr,
              },
            },
          });
        } else {
          // NO_CLASS
          setScanResult({
            status: 'NO_CLASS',
            message: 'PRESENÇA NÃO REGISTRADA',
            details: {
              nome: resolvedHolderNome,
              tipo: 'ALUNO / ATLETA',
              cpf: maskCpf(resolvedHolderCpf),
              turma: resolvedHolderTurma,
              professorResponsavel: resolvedHolderProfessor,
              diaSemana: spInfo.dayName,
              faixaCargo: resolvedHolderPerfil,
              statusConta: 'CARTEIRINHA VÁLIDA — SEM AULA HOJE',
              horario: spInfo.timeStr,
              data: formattedDataPtBr,
              foto: resolvedHolderFoto,
              customSubMessage: 'Você não possui aula cadastrada para hoje na grade horária.',
            },
          });
        }

        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }
    } else {
      // 2.2 Professional (Professor / Instrutor) Attendance Window Validation
      const userTipoStr = String(
        cred.userTipo ||
        matchedUserObj?.tipo ||
        matchedUserObj?.cargo ||
        matchedUserObj?.perfil ||
        verification.holderPerfilLabel ||
        ''
      ).toLowerCase();

      const isInstrutor = userTipoStr.includes('instrutor');
      const perfilLabel = isInstrutor ? 'Instrutor' : 'Professor';
      const tentativaTime = spInfo.timeStr.substring(0, 5);

      let matchedProfessorObj: any = null;
      try {
        const cachedProfs = JSON.parse(localStorage.getItem('arena_professores') || '[]');
        matchedProfessorObj = cachedProfs.find((p: any) =>
          String(p.usuarioId || p.id) === String(matchedUserObj?.id || cred.userId || cred.entityId) ||
          (p.nome && resolvedHolderNome && p.nome.toLowerCase() === resolvedHolderNome.toLowerCase())
        );
      } catch (e) {}

      const profWindowCheck = validateProfessorCheckinWindow(
        matchedProfessorObj || { id: String(matchedUserObj?.id || cred.userId || cred.entityId || ''), nome: resolvedHolderNome, usuarioId: String(matchedUserObj?.id || '') } as any,
        matchedUserObj,
        resolvedTrainingSchedules,
        resolvedTurmas,
        nowMs
      );

      if (!profWindowCheck.allowed) {
        if (settings.soundEnabled) playAudioFeedback('warning');

        if (profWindowCheck.status === 'BEFORE_WINDOW') {
          setScanResult({
            status: 'BEFORE_WINDOW' as any,
            message: `${perfilLabel}: ${resolvedHolderNome}`,
            details: {
              nome: resolvedHolderNome,
              tipo: isInstrutor ? 'INSTRUTOR' : 'PROFESSOR',
              perfilLabel: perfilLabel,
              isProfessional: true,
              cpf: maskCpf(resolvedHolderCpf),
              faixaCargo: perfilLabel,
              turma: profWindowCheck.turmaNome || 'Turma Vinculada',
              professorResponsavel: resolvedHolderNome,
              diaSemana: spInfo.dayName,
              statusConta: 'REGISTRO NÃO DISPONÍVEL',
              horario: tentativaTime,
              data: formattedDataPtBr,
              foto: resolvedHolderFoto,
              aulaHorario: profWindowCheck.classTimeStr,
              janelaPermitida: `${profWindowCheck.windowStartStr} às ${profWindowCheck.windowEndStr}`,
              tentativaHorario: tentativaTime,
              motivoRecusa: 'O registro ainda não está disponível para esta aula.',
              customSubMessage: 'O registro ainda não está disponível para esta aula.',
              windowInfo: {
                classTime: profWindowCheck.classTimeStr || '',
                windowStart: profWindowCheck.windowStartStr || '',
                windowEnd: profWindowCheck.windowEndStr || '',
              },
            },
          });
        } else if (profWindowCheck.status === 'AFTER_WINDOW') {
          setScanResult({
            status: 'AFTER_WINDOW' as any,
            message: `${perfilLabel}: ${resolvedHolderNome}`,
            details: {
              nome: resolvedHolderNome,
              tipo: isInstrutor ? 'INSTRUTOR' : 'PROFESSOR',
              perfilLabel: perfilLabel,
              isProfessional: true,
              cpf: maskCpf(resolvedHolderCpf),
              faixaCargo: perfilLabel,
              turma: profWindowCheck.turmaNome || 'Turma Vinculada',
              professorResponsavel: resolvedHolderNome,
              diaSemana: spInfo.dayName,
              statusConta: 'REGISTRO ENCERRADO',
              horario: tentativaTime,
              data: formattedDataPtBr,
              foto: resolvedHolderFoto,
              aulaHorario: profWindowCheck.classTimeStr,
              janelaPermitida: `${profWindowCheck.windowStartStr} às ${profWindowCheck.windowEndStr}`,
              tentativaHorario: tentativaTime,
              motivoRecusa: 'O período de registro para esta aula foi encerrado.',
              customSubMessage: 'O período de registro para esta aula foi encerrado.',
              windowInfo: {
                classTime: profWindowCheck.classTimeStr || '',
                windowStart: profWindowCheck.windowStartStr || '',
                windowEnd: profWindowCheck.windowEndStr || '',
              },
            },
          });
        } else {
          // NO_CLASS for Professor
          setScanResult({
            status: 'NO_CLASS',
            message: `${perfilLabel}: ${resolvedHolderNome}`,
            details: {
              nome: resolvedHolderNome,
              tipo: isInstrutor ? 'INSTRUTOR' : 'PROFESSOR',
              perfilLabel: perfilLabel,
              isProfessional: true,
              cpf: maskCpf(resolvedHolderCpf),
              faixaCargo: perfilLabel,
              diaSemana: spInfo.dayName,
              statusConta: 'REGISTRO RECUSADO — SEM AULA HOJE',
              horario: tentativaTime,
              data: formattedDataPtBr,
              foto: resolvedHolderFoto,
              motivoRecusa: 'Você não possui aula programada hoje.\nO registro de presença de professores só é permitido em dias de aula.',
              customSubMessage: 'Você não possui aula programada hoje.\nO registro de presença de professores só é permitido em dias de aula.',
            },
          });
        }

        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }
    }

    // 3. Check Cooldown Protection
    const lastScanTime = lastScanMapRef.current[targetKey] || 0;
    const cooldownMs = settings.cooldownSeconds * 1000;

    if (nowMs - lastScanTime < cooldownMs) {
      if (settings.soundEnabled) playAudioFeedback('warning');

      setScanResult({
        status: 'DUPLICATE',
        message: 'A presença desta pessoa já foi registrada recentemente.',
        details: {
          nome: resolvedHolderNome,
          tipo: isStudent ? 'ALUNO / ATLETA' : String(cred.userTipo || 'PROFESSOR').toUpperCase(),
          cpf: maskCpf(resolvedHolderCpf),
          turma: resolvedHolderTurma || matchedStudentObj?.turma || 'Turma Regular',
          professorResponsavel: resolvedHolderProfessor,
          diaSemana: spInfo.dayName,
          faixaCargo: resolvedHolderPerfil,
          statusConta: 'PRESENÇA JÁ REGISTRADA',
          horario: spInfo.timeStr,
          data: formattedDataPtBr,
          foto: resolvedHolderFoto,
          duplicateType: 'cooldown',
        },
      });

      isProcessingScanRef.current = false;
      autoResetTimeoutRef.current = setTimeout(() => {
        setScanResult({ status: 'WAITING' });
        inputRef.current?.focus();
      }, settings.autoResetSeconds * 1000);
      return;
    }

    // Get fresh live presencas from memory and localStorage dynamically
    const livePresencas: any[] = (() => {
      try {
        return JSON.parse(localStorage.getItem('arena_presencas') || '[]');
      } catch (e) {
        return [];
      }
    })();

    // 2.1 Check if student presence or falta is ALREADY REGISTERED today
    if (isStudent && targetStudentId) {
      const liveCheckinsConfirmados: any[] = (() => {
        try {
          const saved = JSON.parse(localStorage.getItem('arena_checkinsConfirmados') || '[]');
          return [...(checkinsConfirmados || []), ...saved];
        } catch (e) {
          return checkinsConfirmados || [];
        }
      })();

      const liveCheckinsPendentes: any[] = (() => {
        try {
          const saved = JSON.parse(localStorage.getItem('arena_checkinsPendentes') || '[]');
          return [...(checkinsPendentes || []), ...saved];
        } catch (e) {
          return checkinsPendentes || [];
        }
      })();

      const matchPresencaToday = livePresencas.find(
        (p) => (String(p.alunoId) === String(targetStudentId) || p.cpf === resolvedHolderCpf || p.nome === resolvedHolderNome) && p.data === spInfo.dateStr
      );

      // Check for FALTA
      const hasFalta = Boolean(
        ((matchedStudentObj as any)?.faltas && (matchedStudentObj as any).faltas.includes(spInfo.dateStr)) ||
        (matchPresencaToday && matchPresencaToday.status === 'falta')
      );

      if (hasFalta) {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const { origTime, origDate } = formatOriginalDateTime(
          matchPresencaToday?.data || spInfo.dateStr,
          matchPresencaToday?.dataHora,
          matchPresencaToday?.horario
        );

        setScanResult({
          status: 'DUPLICATE',
          message: 'REGISTRO EXISTENTE — FALTA LANÇADA',
          details: {
            nome: resolvedHolderNome,
            tipo: 'ALUNO / ATLETA',
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || matchedStudentObj?.turma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'REGISTRO EXISTENTE — FALTA LANÇADA PELO PROFESSOR',
            horario: origTime,
            data: origDate,
            foto: resolvedHolderFoto,
            duplicateType: 'falta',
          },
        });

        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }

      // Check for ALREADY CONFIRMED today
      const matchConfirmed = liveCheckinsConfirmados.find(
        (c) => (Number(c.alunoId) === Number(targetStudentId) || String(c.id).includes(`chk-aluno-${targetStudentId}`)) && c.data === spInfo.dateStr
      ) || (matchPresencaToday && matchPresencaToday.status === 'confirmada' ? matchPresencaToday : null) || (matchedStudentObj?.checkins && matchedStudentObj.checkins.includes(spInfo.dateStr) ? { data: spInfo.dateStr } : null);

      if (matchConfirmed) {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const { origTime, origDate } = formatOriginalDateTime(
          matchConfirmed.data || spInfo.dateStr,
          (matchConfirmed as any).dataHora,
          (matchConfirmed as any).horario
        );

        setScanResult({
          status: 'DUPLICATE',
          message: 'PRESENÇA JÁ CONFIRMADA',
          details: {
            nome: resolvedHolderNome,
            tipo: 'ALUNO / ATLETA',
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || matchedStudentObj?.turma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'PRESENÇA JÁ CONFIRMADA PELO PROFESSOR',
            horario: origTime,
            data: origDate,
            foto: resolvedHolderFoto,
            duplicateType: 'confirmada',
            roleType: 'aluno',
            isProfessional: false,
          },
        });

        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }

      // Check for ALREADY PENDING today
      const matchPending = liveCheckinsPendentes.find(
        (c) => (Number(c.alunoId) === Number(targetStudentId) || String(c.id).includes(`chk-aluno-${targetStudentId}`)) && c.data === spInfo.dateStr
      ) || (matchPresencaToday && matchPresencaToday.status === 'pendente' ? matchPresencaToday : null);

      if (matchPending) {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const { origTime, origDate } = formatOriginalDateTime(
          matchPending.data || spInfo.dateStr,
          (matchPending as any).dataHora,
          (matchPending as any).horario
        );

        setScanResult({
          status: 'DUPLICATE',
          message: 'PRESENÇA JÁ REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: 'ALUNO / ATLETA',
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || matchedStudentObj?.turma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'PRESENÇA JÁ REGISTRADA — AGUARDANDO CONFIRMAÇÃO DO PROFESSOR',
            horario: origTime,
            data: origDate,
            foto: resolvedHolderFoto,
            duplicateType: 'pendente',
            roleType: 'aluno',
            isProfessional: false,
          },
        });

        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }
    } else {
      // Canonical identification for Professor / Instructor
      const canonicalProfUserId = String(
        matchedUserObj?.id ||
        cred.userId ||
        cred.entityId ||
        (cred.rawCarteirinha?.user as any)?.id ||
        'prof'
      );
      const profCheckinId = `chk-prof-${canonicalProfUserId}-${spInfo.dateStr}`;
      const profPresencaId = `pres-prof-${canonicalProfUserId}-${spInfo.dateStr}`;

      // Use active local state (kept authoritative and fresh by syncTerminalData), with props as fallback
      const liveProfCheckins: ProfessorCheckinRecord[] = (localProfessorCheckins && localProfessorCheckins.length > 0)
        ? localProfessorCheckins
        : (resolvedProfessorCheckins && resolvedProfessorCheckins.length > 0 ? resolvedProfessorCheckins : []);

      const currentLivePresencas: PresencaRecord[] = (localPresencas && localPresencas.length > 0)
        ? localPresencas
        : (livePresencas && livePresencas.length > 0 ? livePresencas : []);

      const cleanCpf = resolvedHolderCpf ? resolvedHolderCpf.replace(/\D/g, '') : '';
      const cleanNome = resolvedHolderNome.trim().toLowerCase();

      // Find all checkin and presence matches for this professor today
      const matchedProfCheckins = liveProfCheckins.filter((c: any) => {
        if (!c) return false;
        const cData = c.data || (c.dataHora ? (c.dataHora.includes('T') ? c.dataHora.split('T')[0] : c.dataHora.split(' ')[0]) : '');
        if (cData !== spInfo.dateStr) return false;

        const cId = String(c.id || '');
        const cUserId = String(c.usuarioId || c.userId || c.professorId || '');
        const cCpf = c.cpf ? String(c.cpf).replace(/\D/g, '') : '';
        const cNome = c.nome ? String(c.nome).trim().toLowerCase() : '';

        if (cId === profCheckinId) return true;
        if (cUserId && cUserId === canonicalProfUserId) return true;
        if (cleanCpf && cCpf && cCpf === cleanCpf) return true;
        if (cleanNome && cNome && cNome === cleanNome) return true;
        return false;
      });

      const matchedProfPresencas = currentLivePresencas.filter((p: any) => {
        if (!p) return false;
        if (p.data !== spInfo.dateStr) return false;

        const pId = String(p.id || '');
        const pUserId = String(p.userId || p.uid || '');
        const pCpf = p.cpf ? String(p.cpf).replace(/\D/g, '') : '';
        const pNome = p.nome ? String(p.nome).trim().toLowerCase() : '';

        if (pId === profPresencaId) return true;
        if (pUserId && pUserId === canonicalProfUserId) return true;
        if (cleanCpf && pCpf && pCpf === cleanCpf) return true;
        if (cleanNome && pNome && pNome === cleanNome && (p.tipo === 'professor' || p.tipo === 'instrutor')) return true;
        return false;
      });

      const allMatchedProfRecords: any[] = [...matchedProfCheckins, ...matchedProfPresencas];

      // CONFIRMADO SEMPRE VENCE PENDENTE:
      // If ANY record is CONFIRMED, isConfirmed = true and isPending = false.
      // Otherwise, if ANY record is PENDING, isPending = true and isConfirmed = false.
      const hasConfirmed = allMatchedProfRecords.some((r) => normalizePresenceStatus(r.status) === 'CONFIRMED');
      const hasPending = !hasConfirmed && allMatchedProfRecords.some((r) => normalizePresenceStatus(r.status) === 'PENDING');

      const isConfirmed = hasConfirmed;
      const isPending = hasPending;

      const resolvedRoleLabel = cred.userTipo === 'instrutor' || resolvedHolderPerfil?.toLowerCase().includes('instrutor') ? 'INSTRUTOR' : 'PROFESSOR';

      if (isConfirmed) {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const origRecord = allMatchedProfRecords.find((r) => normalizePresenceStatus(r.status) === 'CONFIRMED') || allMatchedProfRecords[0];
        const { origTime, origDate } = formatOriginalDateTime(
          origRecord?.data || spInfo.dateStr,
          (origRecord as any)?.dataHora,
          (origRecord as any)?.hora || (origRecord as any)?.horario
        );

        setScanResult({
          status: 'DUPLICATE',
          message: 'PRESENÇA JÁ CONFIRMADA',
          details: {
            nome: resolvedHolderNome,
            tipo: resolvedRoleLabel,
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'PRESENÇA JÁ CONFIRMADA PELO ADMINISTRADOR',
            horario: origTime,
            data: origDate,
            foto: resolvedHolderFoto,
            duplicateType: 'confirmada',
            roleType: 'professor',
            isProfessional: true,
          },
        });

        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }

      if (isPending) {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const origRecord = allMatchedProfRecords.find((r) => normalizePresenceStatus(r.status) === 'PENDING') || allMatchedProfRecords[0];
        const { origTime, origDate } = formatOriginalDateTime(
          origRecord?.data || spInfo.dateStr,
          (origRecord as any)?.dataHora,
          (origRecord as any)?.hora || (origRecord as any)?.horario
        );

        setScanResult({
          status: 'DUPLICATE',
          message: 'PRESENÇA JÁ REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: resolvedRoleLabel,
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'PRESENÇA JÁ REGISTRADA — AGUARDANDO APROVAÇÃO DO ADMINISTRADOR',
            horario: origTime,
            data: origDate,
            foto: resolvedHolderFoto,
            duplicateType: 'pendente',
            roleType: 'professor',
            isProfessional: true,
          },
        });

        isProcessingScanRef.current = false;
        autoResetTimeoutRef.current = setTimeout(() => {
          setScanResult({ status: 'WAITING' });
          inputRef.current?.focus();
        }, settings.autoResetSeconds * 1000);
        return;
      }
    }

    // STATE 2: REGISTRANDO PRESENÇA...
    setScanResult({
      status: 'REGISTERING',
      message: 'REGISTRANDO PRESENÇA...',
      details: {
        nome: resolvedHolderNome,
        tipo: String(cred.userTipo || (isStudent ? 'Aluno' : 'Professor')).toUpperCase(),
        cpf: maskCpf(resolvedHolderCpf),
        turma: resolvedHolderTurma || 'Turma Regular',
        professorResponsavel: resolvedHolderProfessor,
        diaSemana: spInfo.dayName,
        faixaCargo: resolvedHolderPerfil,
        statusConta: 'SALVANDO...',
        horario: spInfo.timeStr,
        data: formattedDataPtBr,
        foto: resolvedHolderFoto,
      },
    });

    // 3. Create Attendance Record: All initial check-ins start as 'pendente'
    const targetInitialStatus = 'pendente';
    const profUserId = String(cred.userId || cred.entityId || matchedUserObj?.id || 'prof');

    const validationMethodLabel = rawCode.toUpperCase().startsWith('ACBJJ') || rawCode.toUpperCase().startsWith('CARD') || rawCode.length >= 8
      ? 'Leitor Físico (Portaria)'
      : 'Código Manual';

    const newRecord: PresencaRecord = {
      id: isStudent
        ? `pres-${targetStudentId || cred.entityId || nowMs}-${spInfo.dateStr}`
        : `pres-prof-${profUserId}-${spInfo.dateStr}`,
      userId: cred.userId || cred.entityId || '',
      uid: cred.entityType === 'user' ? String(cred.entityId) : undefined,
      alunoId: cred.entityType === 'student' ? String(cred.entityId) : undefined,
      nome: resolvedHolderNome,
      tipo: cred.userTipo || (isStudent ? 'aluno' : 'professor'),
      cpf: resolvedHolderCpf,
      carteirinhaCode: cred.authCode || cred.credentialId || rawCode,
      rawCode: rawCode,
      authCode: cred.authCode,
      credentialId: cred.credentialId,
      metodoValidacao: validationMethodLabel,
      professorResponsavel: resolvedHolderProfessor,
      data: spInfo.dateStr,
      horario: spInfo.timeStr,
      timestamp: nowMs,
      origem: 'leitor',
      status: targetInitialStatus,
      faixaCargo: resolvedHolderPerfil,
      turma: resolvedHolderTurma,
    };

    try {
      // Send to Cloud SQL FIRST before showing success
      const savedRecord = await persistPresenca(newRecord);

      // If it's a student, also create canonical CheckinRequest in checkins table and update checkinsPendentes
      if (isStudent && targetStudentId) {
        const checkinId = `chk-aluno-${targetStudentId}-${spInfo.dateStr}`;
        const newCheckin: CheckinRequest = {
          id: checkinId,
          alunoId: Number(targetStudentId),
          alunoNome: resolvedHolderNome,
          data: spInfo.dateStr,
          dataHora: `${spInfo.dateStr}T${spInfo.timeStr}`,
          status: 'pendente',
          tipoCheckin: 'aluno',
          turma: resolvedHolderTurma || matchedStudentObj?.turma || '',
          turmaId: matchedStudentObj?.turmaId || undefined,
          userId: String(cred.userId || matchedStudentObj?.usuarioId || targetStudentId),
        };

        try {
          await fetch('/api/cloudsql/checkins/save', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...getAuthHeaders(),
            },
            body: JSON.stringify({
              ...newCheckin,
              origem: 'leitor',
              carteirinhaCode: cred.authCode || cred.credentialId || rawCode,
            }),
          });
        } catch (chkErr) {
          console.warn('Notice saving checkin to checkins table:', chkErr);
        }

        // Update localStorage and broadcast
        try {
          const curPending = JSON.parse(localStorage.getItem('arena_checkinsPendentes') || '[]');
          if (!curPending.some((c: any) => c.id === checkinId || (Number(c.alunoId) === Number(targetStudentId) && c.data === spInfo.dateStr))) {
            const updated = [...curPending, newCheckin];
            localStorage.setItem('arena_checkinsPendentes', JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('arena_firestore_sync', { detail: { key: 'checkinsPendentes', value: updated } }));
            window.dispatchEvent(new Event('storage'));
          }
        } catch (e) {}

        if (onCheckinCreated) {
          onCheckinCreated(newCheckin);
        }
      } else if (!isStudent) {
        // Professor or Instructor checkin record synchronization (presencas/save backend endpoint automatically creates/syncs the record in checkins table)
        const profCheckinId = `chk-prof-${profUserId}-${spInfo.dateStr}`;
        const newProfCheckin: ProfessorCheckinRecord = {
          id: profCheckinId,
          usuarioId: profUserId,
          nome: resolvedHolderNome,
          cargo: cred.userTipo || resolvedHolderPerfil || 'professor',
          data: spInfo.dateStr,
          hora: spInfo.timeStr,
          timestamp: nowMs,
          status: 'PENDENTE',
          turma: resolvedHolderTurma || 'Turma Regular',
          origem: 'leitor',
          carteirinhaCode: cred.authCode || cred.credentialId || rawCode,
          cpf: resolvedHolderCpf,
          tipoCheckin: cred.userTipo || 'professor',
        };

        try {
          const curProfCheckins = JSON.parse(localStorage.getItem('arena_professorCheckins') || '[]');
          if (!curProfCheckins.some((c: any) => c.id === profCheckinId || (String(c.usuarioId) === String(profUserId) && c.data === spInfo.dateStr))) {
            const updated = [newProfCheckin, ...curProfCheckins];
            localStorage.setItem('arena_professorCheckins', JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('arena_firestore_sync', { detail: { key: 'professorCheckins', value: updated } }));
            window.dispatchEvent(new Event('storage'));
          }
        } catch (e) {}
      }

      // Update cooldown timestamp
      lastScanMapRef.current[targetKey] = nowMs;

      if (settings.soundEnabled) playAudioFeedback('success');

      // STATE 3: SUCESSO / PENDENTE OU CONFIRMADA
      const isSavedPendente = savedRecord.status === 'pendente' || targetInitialStatus === 'pendente';
      const isProfOrInstSuccess = !isStudent || String(cred.userTipo || '').toLowerCase().includes('instrutor') || String(cred.userTipo || '').toLowerCase().includes('professor');

      setScanResult({
        status: 'SUCCESS',
        record: savedRecord,
        message: isSavedPendente ? 'REGISTRO DE PRESENÇA RECEBIDO' : 'PRESENÇA CONFIRMADA',
        details: {
          nome: savedRecord.nome || resolvedHolderNome,
          tipo: isStudent ? 'ALUNO / ATLETA' : String(savedRecord.tipo || cred.userTipo || 'PROFESSOR').toUpperCase(),
          cpf: maskCpf(savedRecord.cpf || resolvedHolderCpf),
          turma: savedRecord.turma || resolvedHolderTurma || 'Turma Regular',
          professorResponsavel: resolvedHolderProfessor,
          diaSemana: spInfo.dayName,
          isPendente: isSavedPendente,
          faixaCargo: savedRecord.faixaCargo || resolvedHolderPerfil,
          statusConta: isSavedPendente
            ? (isProfOrInstSuccess ? 'AGUARDANDO APROVAÇÃO DO ADMINISTRADOR' : 'AGUARDANDO CONFIRMAÇÃO DO PROFESSOR')
            : (isProfOrInstSuccess ? 'PRESENÇA HOMOLOGADA PELO ADMINISTRADOR' : 'PRESENÇA HOMOLOGADA'),
          horario: savedRecord.horario || spInfo.timeStr,
          data: formattedDataPtBr,
          foto: resolvedHolderFoto,
          roleType: isProfOrInstSuccess ? 'professor' : 'aluno',
          isProfessional: isProfOrInstSuccess,
        },
      });
    } catch (err: any) {
      console.error('Erro ao salvar presença no Cloud SQL:', err);

      const errCode = err?.code;
      const userTipoStr = String(cred.userTipo || (isStudent ? 'Aluno' : 'Professor')).toLowerCase();
      const isInstrutor = userTipoStr.includes('instrutor');
      const isProfOrInst = !isStudent || isInstrutor;
      const perfilLabel = isInstrutor ? 'Instrutor' : (isStudent ? 'Aluno / Atleta' : 'Professor');
      const tentativaTime = spInfo.timeStr.substring(0, 5);

      if (errCode === 'ACADEMY_RECESS_ACTIVE') {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const localRecess = getGlobalAcademyRecessForDate(spInfo.dateStr, aulasCanceladas);
        showAcademyRecessBlockedResult(
          err?.recesso?.startDate || localRecess?.data || spInfo.dateStr,
          err?.recesso?.endDate || localRecess?.dataFim || localRecess?.data || spInfo.dateStr
        );
      } else if (errCode === 'CHECKIN_WINDOW_BEFORE') {
        if (settings.soundEnabled) playAudioFeedback('warning');

        setScanResult({
          status: 'BEFORE_WINDOW' as any,
          message: isProfOrInst ? `${perfilLabel}: ${resolvedHolderNome}` : 'CHECK-IN AINDA NÃO LIBERADO',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || (isStudent ? 'Aluno' : 'Professor')).toUpperCase(),
            perfilLabel: perfilLabel,
            isProfessional: isProfOrInst,
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'REGISTRO NÃO DISPONÍVEL',
            horario: tentativaTime,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            aulaHorario: err?.classTime,
            janelaPermitida: err?.windowStart ? `${err.windowStart} às ${err.windowEnd || '---'}` : undefined,
            tentativaHorario: tentativaTime,
            motivoRecusa: 'O registro ainda não está disponível para esta aula.',
            customSubMessage: isProfOrInst
              ? 'O registro ainda não está disponível para esta aula.'
              : `A aula das ${err?.classTime || '---'} permite registro de presença a partir das ${err?.windowStart || '---'}.`,
            windowInfo: {
              classTime: err?.classTime || '',
              windowStart: err?.windowStart || '',
              windowEnd: err?.windowEnd || '',
            },
          },
        });
      } else if (errCode === 'CHECKIN_WINDOW_EXPIRED') {
        if (settings.soundEnabled) playAudioFeedback('warning');

        setScanResult({
          status: 'AFTER_WINDOW' as any,
          message: isProfOrInst ? `${perfilLabel}: ${resolvedHolderNome}` : 'CHECK-IN ENCERRADO',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || (isStudent ? 'Aluno' : 'Professor')).toUpperCase(),
            perfilLabel: perfilLabel,
            isProfessional: isProfOrInst,
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'REGISTRO ENCERRADO',
            horario: tentativaTime,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            aulaHorario: err?.classTime,
            janelaPermitida: err?.windowStart ? `${err.windowStart} às ${err.windowEnd || '---'}` : undefined,
            tentativaHorario: tentativaTime,
            motivoRecusa: 'O período de registro para esta aula foi encerrado.',
            customSubMessage: isProfOrInst
              ? 'O período de registro para esta aula foi encerrado.'
              : `O período de presença para a aula das ${err?.classTime || '---'} encerrou às ${err?.windowEnd || '---'}.`,
            windowInfo: {
              classTime: err?.classTime || '',
              windowStart: err?.windowStart || '',
              windowEnd: err?.windowEnd || '',
            },
          },
        });
      } else if (errCode === 'NO_CLASS_TODAY') {
        if (settings.soundEnabled) playAudioFeedback('warning');

        setScanResult({
          status: 'NO_CLASS',
          message: isProfOrInst ? `${perfilLabel}: ${resolvedHolderNome}` : 'PRESENÇA NÃO REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || (isStudent ? 'Aluno' : 'Professor')).toUpperCase(),
            perfilLabel: perfilLabel,
            isProfessional: isProfOrInst,
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Sem turma',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: isProfOrInst ? 'REGISTRO RECUSADO — SEM AULA HOJE' : 'CARTEIRINHA VÁLIDA — SEM AULA HOJE',
            horario: tentativaTime,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            motivoRecusa: isProfOrInst
              ? 'Você não possui aula programada hoje.\nO registro de presença de professores só é permitido em dias de aula.'
              : `Não há aula cadastrada para ${spInfo.dayName}.`,
            customSubMessage: isProfOrInst
              ? 'Você não possui aula programada hoje.\nO registro de presença de professores só é permitido em dias de aula.'
              : `Não há aula cadastrada para ${spInfo.dayName}.`,
          },
        });
      } else if (errCode === 'CLASS_SCHEDULE_UNAVAILABLE') {
        if (settings.soundEnabled) playAudioFeedback('error');

        setScanResult({
          status: 'ERROR',
          message: 'PRESENÇA NÃO REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || (isStudent ? 'Aluno' : 'Professor')).toUpperCase(),
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'NÃO FOI POSSÍVEL VERIFICAR A AULA',
            horario: spInfo.timeStr,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            customSubMessage: 'Falha temporária ao consultar horários. Tente novamente.',
          },
        });
      } else if (errCode === 'DUPLICATE_ATTENDANCE' || errCode === 'DUPLICATE_PENDING_ATTENDANCE') {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const isDuplicatePending = errCode === 'DUPLICATE_PENDING_ATTENDANCE';
        const isConfirmed = !isDuplicatePending;

        setScanResult({
          status: 'DUPLICATE',
          message: isConfirmed ? 'PRESENÇA JÁ CONFIRMADA' : 'PRESENÇA JÁ REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: isStudent ? 'ALUNO / ATLETA' : String(cred.userTipo || 'PROFESSOR').toUpperCase(),
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: isProfOrInst
              ? (isConfirmed ? 'PRESENÇA JÁ CONFIRMADA PELO ADMINISTRADOR' : 'PRESENÇA JÁ REGISTRADA — AGUARDANDO APROVAÇÃO DO ADMINISTRADOR')
              : (isConfirmed ? 'PRESENÇA JÁ CONFIRMADA PELO PROFESSOR' : 'PRESENÇA JÁ REGISTRADA — AGUARDANDO CONFIRMAÇÃO DO PROFESSOR'),
            horario: spInfo.timeStr,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            duplicateType: isConfirmed ? 'confirmada' : 'pendente',
            roleType: isProfOrInst ? 'professor' : 'aluno',
            isProfessional: isProfOrInst,
          },
        });
      } else {
        if (settings.soundEnabled) playAudioFeedback('error');

        setScanResult({
          status: 'ERROR',
          message: err?.message || 'Não foi possível registrar a presença. Tente novamente.',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || (isStudent ? 'Aluno' : 'Professor')).toUpperCase(),
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedHolderTurma || 'Turma Regular',
            professorResponsavel: resolvedHolderProfessor,
            diaSemana: spInfo.dayName,
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'FALHA DE PROCESSAMENTO',
            horario: spInfo.timeStr,
            data: formattedDataPtBr,
            foto: resolvedHolderFoto,
            customSubMessage: err?.message || 'Por favor, tente passar a credencial novamente.',
          },
        });
      }
    } finally {
      isProcessingScanRef.current = false;
      if (!isAdminAttendanceMonitorOpenRef.current) {
        autoResetTimeoutRef.current = setTimeout(() => {
          if (!isAdminAttendanceMonitorOpenRef.current) {
            setScanResult({ status: 'WAITING' });
            inputRef.current?.focus();
          }
        }, settings.autoResetSeconds * 1000);
      }
    }
  };
  handleProcessScanRef.current = handleProcessScan;

  // Direct Reset to WAITING (Permite nova leitura imediata)
  const handleResetToWaiting = () => {
    if (isAdminAttendanceMonitorOpenRef.current) {
      return;
    }
    if (autoResetTimeoutRef.current) {
      clearTimeout(autoResetTimeoutRef.current);
    }
    isProcessingScanRef.current = false;
    setScanResult({ status: 'WAITING' });
    setBarcodeInput('');
    setManualCardValue('');
    setManualCardError(null);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  };
  handleResetToWaitingRef.current = handleResetToWaiting;

  // Handle Real-Time Manual Card Mask Input
  const handleManualCardChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = maskCardId(e.target.value);
    setManualCardValue(masked);
    if (manualCardError) {
      setManualCardError(null);
    }
  };

  // Process Manual Card ID Validation & Attendance Registration
  const handleProcessManualCard = () => {
    const raw = manualCardValue.trim();
    if (!raw) {
      setManualCardError('Digite o CARD ID, Código de Autenticação, CPF ou Registro.');
      if (settings.soundEnabled) playAudioFeedback('error');
      return;
    }

    if (!isValidCardIdFormat(raw)) {
      setManualCardError('IDENTIFICADOR INVÁLIDO — Digite um identificador válido (CARD ID, Código, CPF ou Registro).');
      if (settings.soundEnabled) playAudioFeedback('error');
      return;
    }

    setManualCardError(null);
    handleProcessScan(raw);
    setManualCardValue('');
  };

  const handleCloseWindow = () => {
    if (onClose) {
      onClose();
    } else {
      try {
        window.close();
      } catch (e) {}
    }
  };
  const handleCloseTerminal = handleCloseWindow;

  const activeResPreset = RESOLUTION_PRESETS[previewResolution] || RESOLUTION_PRESETS['1920x1080'];
  const stageWidthPx = typeof activeResPreset.width === 'number' ? activeResPreset.width : 1920;
  const stageHeightPx = typeof activeResPreset.height === 'number' ? activeResPreset.height : 1080;

  const autoFitScale = useMemo(() => {
    const pad = 48;
    const availW = Math.max(200, containerSize.width - pad);
    const availH = Math.max(200, containerSize.height - pad);
    const sX = availW / stageWidthPx;
    const sY = availH / stageHeightPx;
    return Math.max(0.1, Math.min(1.0, sX, sY));
  }, [containerSize, stageWidthPx, stageHeightPx]);

  const effectiveZoom = previewZoom === 0 ? autoFitScale : previewZoom;

  return (
    <div className="w-screen h-screen bg-[#050505] text-white flex flex-col fixed inset-0 z-[999999] overflow-hidden font-sans select-none">
      {/* TOP CALIBRATION TOOLBAR (When Calibration Mode is Active) */}
      {showCalibrationTools ? (
        <TerminalCalibrationToolbar
          showGrid={showGridOverlay}
          onToggleGrid={() => setShowGridOverlay((g) => !g)}
          snapEnabled={gridSnapEnabled}
          onToggleSnap={() => setGridSnapEnabled((s) => !s)}
          gridSize={gridSnapSize}
          onChangeGridSize={(sz) => setGridSnapSize(sz)}
          showCenterGuides={showCenterGuides}
          onToggleCenterGuides={() => setShowCenterGuides((cg) => !cg)}
          showRulers={showRulers}
          onToggleRulers={() => setShowRulers((r) => !r)}
          previewZoom={previewZoom}
          onChangePreviewZoom={(z) => setPreviewZoom(z)}
          resolutionKey={previewResolution}
          onChangeResolutionKey={(rk) => setPreviewResolution(rk)}
          onResetView={handleResetCalibrationView}
          isStandalonePreview={true}
          toolsVisible={showCalibrationTools}
          onToggleToolsVisible={() => setShowCalibrationTools(false)}
        />
      ) : (
        /* DISCRETE FLOATING CALIBRATION TOGGLE FOR ADMINS IN CLEAN TERMINAL */
        (layoutConfig.elements?.terminalCalibrationButton?.visible ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.visible ?? true) !== false && (
          <button
            onClick={() => setShowCalibrationTools(true)}
            style={{
              position: 'fixed',
              left: `${(layoutConfig.elements?.terminalCalibrationButton?.x ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.x ?? 24)}${layoutConfig.elements?.terminalCalibrationButton?.unitX ?? 'px'}`,
              top: `${(layoutConfig.elements?.terminalCalibrationButton?.y ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.y ?? 24)}${layoutConfig.elements?.terminalCalibrationButton?.unitY ?? 'px'}`,
              width: (layoutConfig.elements?.terminalCalibrationButton?.width ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.width)
                ? `${layoutConfig.elements?.terminalCalibrationButton?.width ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.width}${layoutConfig.elements?.terminalCalibrationButton?.unitWidth ?? 'px'}`
                : '120px',
              height: (layoutConfig.elements?.terminalCalibrationButton?.height ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.height)
                ? `${layoutConfig.elements?.terminalCalibrationButton?.height ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.height}${layoutConfig.elements?.terminalCalibrationButton?.unitHeight ?? 'px'}`
                : '40px',
              transform: `scale(${layoutConfig.elements?.terminalCalibrationButton?.scale ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.scale ?? 1})`,
              transformOrigin: 'top left',
              zIndex: layoutConfig.elements?.terminalCalibrationButton?.zIndex ?? DEFAULT_ELEMENT_STYLES.terminalCalibrationButton?.zIndex ?? 100,
              backgroundColor: layoutConfig.elements?.terminalCalibrationButton?.bgColor || undefined,
              borderColor: layoutConfig.elements?.terminalCalibrationButton?.borderColor || undefined,
              borderWidth: layoutConfig.elements?.terminalCalibrationButton?.borderWidth !== undefined ? `${layoutConfig.elements.terminalCalibrationButton.borderWidth}px` : undefined,
              borderRadius: layoutConfig.elements?.terminalCalibrationButton?.borderRadius !== undefined ? `${layoutConfig.elements.terminalCalibrationButton.borderRadius}px` : undefined,
              color: layoutConfig.elements?.terminalCalibrationButton?.color || undefined,
              fontSize: layoutConfig.elements?.terminalCalibrationButton?.fontSize !== undefined ? `${layoutConfig.elements.terminalCalibrationButton.fontSize}px` : undefined,
              fontWeight: layoutConfig.elements?.terminalCalibrationButton?.fontWeight || undefined,
              fontFamily: layoutConfig.elements?.terminalCalibrationButton?.fontFamily || undefined,
              padding: layoutConfig.elements?.terminalCalibrationButton?.padding !== undefined ? `${layoutConfig.elements.terminalCalibrationButton.padding}px` : undefined,
            }}
            className="p-2 bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-700/60 text-orange-400 hover:text-orange-300 rounded-xl transition shadow-xl backdrop-blur-md cursor-pointer flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase"
            title="Ativar Ferramentas de Calibração (Grid, Zoom, Guias)"
          >
            <Sliders className="w-4 h-4 text-orange-500 shrink-0" />
            <span>{layoutConfig.elements?.terminalCalibrationButton?.customText || 'CALIBRAÇÃO'}</span>
          </button>
        )
      )}

      {/* STAGE CONTAINER WITH CALIBRATION OVERLAYS */}
      <div
        ref={standaloneContainerRef}
        className={`flex-1 w-full h-full min-h-[500px] bg-[#0a0a0a] text-white p-4 sm:p-8 flex flex-col justify-between relative overflow-visible select-none ${isMouseIdle ? 'cursor-none' : ''}`}
      >
        {/* CALIBRATION OVERLAYS (FLOATING ON TOP OF CONTENT WITHOUT AFFECTING GEOMETRY) */}
        {showCalibrationTools && (
          <>
            {showGridOverlay && <TerminalGridMeshOverlay gridSize={gridSnapSize} />}
            {showCenterGuides && <TerminalCenterGuides />}
            {showRulers && (
              <TerminalPixelRulers widthPx={containerSize.width} heightPx={containerSize.height} />
            )}
            <TerminalResolutionBadge resolutionKey={previewResolution} zoom={1} />
          </>
        )}

              {/* KIOSK HEADER BAR */}
              <div className="flex flex-wrap items-center justify-between border-b border-neutral-900 pb-4 gap-4 relative">
                {/* LOGO + BRANDING */}
                <div className="flex items-center gap-4">
                  <div style={getRenderStyle('header_logo')}>
                    {logoConfig.imageUrl ? (
                      <img src={logoConfig.imageUrl} alt="Logo" className="h-12 sm:h-16 w-auto object-contain shrink-0" />
                    ) : (
                      <div className="p-3 bg-orange-500 rounded-2xl text-black shadow-lg shadow-orange-500/20 shrink-0">
                        <ScanLine className="w-8 h-8" />
                      </div>
                    )}
                  </div>

                  <div>
                    <h1
                      style={getRenderStyle('header_academyName')}
                      className="text-xl sm:text-2xl font-black tracking-widest text-white uppercase"
                    >
                      ARENA DO COMPETIDOR
                    </h1>

                    <p
                      style={getRenderStyle('header_unitName')}
                      className="text-xs text-orange-400 font-extrabold uppercase tracking-widest flex items-center gap-2"
                    >
                      <Building className="w-3.5 h-3.5 text-orange-500" />
                      <span>{unitName || 'ARENA DO COMPETIDOR — MATRIZ'}</span>
                    </p>
                  </div>
                </div>

                {/* CLOCK CONTAINER BOX & TIME (HIDDEN IN ADMIN ATTENDANCE MONITOR MODE) */}
                {!isAdminAttendanceMonitorOpen && (
                  <div
                    style={getRenderStyle('header_clockBox')}
                    className="text-center bg-[#141414] border border-neutral-800 py-2.5 px-6 rounded-2xl shadow-xl flex flex-col items-center justify-center"
                  >
                    <div
                      style={getRenderStyle('header_clock')}
                      className="text-2xl sm:text-3xl font-black font-mono text-orange-400 tracking-wider"
                    >
                      {currentTime}
                    </div>

                    <div
                      style={getRenderStyle('header_date')}
                      className="text-[10px] sm:text-xs text-neutral-400 font-extrabold tracking-widest uppercase mt-0.5"
                    >
                      {currentDate}
                    </div>
                  </div>
                )}

                {/* SYSTEM CONTROLS */}
                <div style={getRenderStyle('header_controls')} className="flex flex-wrap items-center gap-1.5 sm:gap-2 justify-end">
                  {/* Atualizar Agora (Manual & Indicator) */}
                  <button
                    onClick={() => syncTerminalData(true)}
                    disabled={isSyncing}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-wider transition ${
                      isSyncing
                        ? 'bg-orange-500/20 border-orange-500/40 text-orange-300 animate-pulse'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-orange-400 hover:bg-neutral-800'
                    }`}
                    title={lastSyncTime ? `Última sincronização: ${lastSyncTime.toLocaleTimeString('pt-BR')}` : 'Sincronizar dados agora com Neon PostgreSQL'}
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-orange-400' : 'text-neutral-400'}`} />
                    <span className="hidden sm:inline">{isSyncing ? 'SINCRONIZANDO...' : 'ATUALIZAR AGORA'}</span>
                  </button>

                  {/* Configurações do Terminal */}
                  <button
                    onClick={() => setShowSettingsModal(true)}
                    className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-orange-400 hover:bg-neutral-800 transition"
                    title="Configurações de Sincronização e Operação"
                  >
                    <Settings className="w-4 h-4" />
                  </button>

                  <button
                    onClick={toggleSound}
                    className={`p-2.5 rounded-xl border transition ${
                      soundEnabled
                        ? 'bg-neutral-900 border-neutral-800 text-orange-400 hover:bg-neutral-800'
                        : 'bg-red-500/10 border-red-500/30 text-red-400'
                    }`}
                    title={soundEnabled ? 'Silenciar Áudio' : 'Ativar Áudio'}
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>

                  <button
                    onClick={toggleFullscreen}
                    className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white hover:bg-neutral-800 transition"
                    title={isFullscreen ? 'Sair da Tela Cheia (Esc)' : 'Tela Cheia (F11)'}
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>

                  <button
                    onClick={handleCloseTerminal}
                    className="flex items-center gap-1.5 px-3 py-2 bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 rounded-xl text-[10px] font-black uppercase tracking-wider transition"
                    title="Encerrar Terminal"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>ENCERRAR</span>
                  </button>
                </div>
              </div>

              {/* MAIN CONTENT: NORMAL REGISTRATION STAGES */}
              <div className="my-auto py-6 flex flex-col items-center justify-center text-center space-y-5">
                    {/* MASTER STAGE CARD CONTAINER (SINGLE UNIFIED PARENT BOX) */}
                    <div
                  id="terminal-stage-card-parent"
                  style={getStageParentCardStyle(scanState.status)}
                  className="w-full flex flex-col items-center justify-center text-center transition-all"
                >
                  {/* 1. WAITING */}
                  {scanState.status === 'WAITING' && (
                    <div className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center transition-all">
                      <div className="flex items-center justify-center gap-2">
                        <span
                          style={getRenderStyle('stage_badge')}
                          className="text-xs font-black uppercase tracking-[0.3em] text-orange-500 bg-orange-500/10 px-4 py-1 rounded-full border border-orange-500/20 inline-flex items-center gap-2"
                        >
                          <span className={`w-2 h-2 rounded-full ${isScanningHid ? 'bg-amber-400 animate-ping' : 'bg-emerald-500 animate-pulse'}`} />
                          <span>{isScanningHid ? 'LEITURA HID DETECTADA' : 'TERMINAL DE ENTRADA — PORTARIA'}</span>
                        </span>
                      </div>

                      <h2
                        style={getRenderStyle('stage_title')}
                        className="text-2xl sm:text-3xl font-black text-white uppercase tracking-wider"
                      >
                        REGISTRO DE PRESENÇA
                      </h2>

                      <div
                        style={getRenderStyle('stage_scannerIcon')}
                        className={`w-20 h-20 sm:w-24 sm:h-24 rounded-3xl ${
                          isScanningHid
                            ? 'bg-amber-500/20 border-2 border-amber-500 text-amber-400 scale-105 shadow-[0_0_30px_rgba(245,158,11,0.4)]'
                            : 'bg-orange-500/10 border-2 border-orange-500/30 text-orange-500 shadow-xl'
                        } flex items-center justify-center mx-auto transition-all`}
                      >
                        <ScanLine className={`w-10 h-10 sm:w-12 sm:h-12 ${isScanningHid ? 'animate-pulse text-amber-400' : 'animate-bounce'}`} />
                      </div>

                      <h3
                        style={getRenderStyle('stage_waitingTitle')}
                        className="text-lg sm:text-2xl font-black text-white uppercase tracking-wider"
                      >
                        {isScanningHid ? 'LENDO CARTEIRINHA...' : 'APROXIME SUA CARTEIRINHA DO LEITOR'}
                      </h3>

                      <p
                        style={getRenderStyle('stage_subtitle')}
                        className="text-xs sm:text-sm text-neutral-400 max-w-md mx-auto"
                      >
                        {isScanningHid
                          ? 'Recebendo código de barras do leitor USB...'
                          : 'Posicione o código de barras da sua carteirinha em frente ao leitor da portaria.'}
                      </p>

                      <div
                        style={getRenderStyle('stage_scannerInput')}
                        className="w-full bg-[#0d0d0d] border border-orange-500/60 text-orange-400 font-mono text-center text-xs sm:text-sm py-3 px-4 sm:px-6 rounded-2xl flex items-center justify-center gap-2.5 shadow-inner"
                      >
                        <span className="relative flex h-2 w-2 shrink-0">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                        <span>
                          {isScanningHid
                            ? 'Recebendo caracteres do leitor...'
                            : scannedPreviewCode
                            ? `Leitor pronto | Último código: ${scannedPreviewCode}`
                            : 'Leitor USB / HID ativo — Aguardando aproximação da carteirinha...'}
                        </span>
                      </div>

                      {/* ENTRADA MANUAL DO CARD ID */}
                      {layoutConfig.elements?.manualCardInput?.visible !== false && (
                        <div
                          style={getRenderStyle('manualCardInput')}
                          className="bg-[#141414] border border-neutral-800 rounded-2xl p-3.5 sm:p-4 text-left space-y-2.5 w-full shadow-lg transition select-none mt-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-black uppercase tracking-widest text-orange-400 flex items-center gap-2">
                              <CreditCard className="w-4 h-4 text-orange-500" />
                              <span>{layoutConfig.elements?.manualCardInput?.customText || 'DIGITAÇÃO MANUAL DO CARD ID'}</span>
                            </span>
                            <span className="text-[10px] text-neutral-500 font-mono">
                              FORMATO: CARD-0000-0000 (LETRAS OU NÚMEROS)
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                            <div className="relative flex-1">
                              <input
                                type="text"
                                value={manualCardValue}
                                onChange={handleManualCardChange}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleProcessManualCard();
                                  }
                                }}
                                maxLength={14}
                                placeholder="CARD-0000-0000"
                                className={`w-full bg-[#0a0a0a] border ${
                                  manualCardError ? 'border-red-500 text-red-400 focus:border-red-500' : 'border-neutral-700 text-orange-400 focus:border-orange-500'
                                } rounded-xl px-4 py-3 font-mono text-sm sm:text-base font-bold tracking-widest placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-orange-500/50 uppercase transition shadow-inner`}
                              />
                              {manualCardValue && (
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-neutral-500 font-mono">
                                  {manualCardValue.length}/14
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={handleProcessManualCard}
                              disabled={isProcessingScanRef.current}
                              className="px-6 py-3 bg-orange-500 hover:bg-orange-600 active:scale-95 disabled:opacity-50 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-orange-500/20 transition flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                            >
                              <Check className="w-4 h-4 stroke-[3]" />
                              <span>PROCESSAR</span>
                            </button>
                          </div>

                          {manualCardError && (
                            <div className="text-xs text-red-400 bg-red-950/40 border border-red-500/40 rounded-xl px-3 py-2 flex items-center gap-2 animate-in fade-in duration-200">
                              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                              <span className="font-semibold">{manualCardError}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 2. IDENTIFYING */}
                  {scanState.status === 'IDENTIFYING' && (
                    <div className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div className="w-16 h-16 rounded-2xl bg-blue-500/20 border-2 border-blue-500/40 flex items-center justify-center mx-auto text-blue-400">
                        <Loader2 className="w-8 h-8 animate-spin" />
                      </div>
                      <h3
                        style={getRenderStyle('ident_title')}
                        className="text-xl sm:text-2xl font-black text-blue-400 uppercase tracking-wider"
                      >
                        IDENTIFICANDO CARTEIRINHA...
                      </h3>
                      <p
                        style={getRenderStyle('ident_subtitle')}
                        className="text-xs sm:text-sm text-neutral-400"
                      >
                        Consultando credenciais do atleta no sistema...
                      </p>
                    </div>
                  )}

                  {/* 3. REGISTERING */}
                  {scanState.status === 'REGISTERING' && (
                    <div className="w-full h-full text-center space-y-5 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border-2 border-amber-500/40 flex items-center justify-center mx-auto text-amber-400">
                        <Loader2 className="w-8 h-8 animate-spin" />
                      </div>
                      <h3
                        style={getRenderStyle('reg_title')}
                        className="text-xl sm:text-2xl font-black text-amber-400 uppercase tracking-wider"
                      >
                        REGISTRANDO PRESENÇA...
                      </h3>
                      <p
                        style={getRenderStyle('reg_subtitle')}
                        className="text-xs sm:text-sm text-neutral-400"
                      >
                        Gravando presença no banco de dados Neon PostgreSQL...
                      </p>
                    </div>
                  )}

                  {/* 4. SUCCESS */}
                  {scanState.status === 'SUCCESS' && (
                    <div className="w-full h-full text-center space-y-4 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div
                        style={getRenderStyle('success_badge')}
                        className="flex items-center justify-center gap-2 bg-emerald-500/20 border-2 border-emerald-500 text-emerald-300 py-2 px-5 rounded-full w-max mx-auto shadow-xl"
                      >
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        <span className="font-black text-sm sm:text-lg uppercase tracking-widest">
                          {scanState.details?.isPendente ? 'REGISTRO DE PRESENÇA RECEBIDO' : 'PRESENÇA CONFIRMADA PELO PROFESSOR'}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-5 bg-[#0f3822] border border-emerald-500/40 p-4 sm:p-5 rounded-2xl text-left w-full max-w-xl mx-auto">
                        <div
                          style={getRenderStyle('success_photo')}
                          className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-emerald-400/60 bg-neutral-900 shrink-0 shadow-lg flex items-center justify-center"
                        >
                          {scanState.details?.foto ? (
                            <img
                              src={scanState.details.foto}
                              alt={scanState.details?.nome}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-neutral-400 font-black text-2xl">
                              <User className="w-10 h-10 text-emerald-400/60" />
                            </div>
                          )}
                        </div>

                        <div className="space-y-1 flex-1 text-center sm:text-left">
                          <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                            <span
                              style={getRenderStyle('success_role')}
                              className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded bg-emerald-500 text-black inline-block"
                            >
                              {scanState.details?.tipo || 'ALUNO / ATLETA'}
                            </span>
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${
                                scanState.details?.isPendente
                                  ? 'bg-emerald-950/90 text-emerald-200 border-emerald-500/60'
                                  : 'bg-emerald-950/90 text-emerald-300 border-emerald-500/60'
                              }`}
                            >
                              {scanState.details?.statusConta ||
                                (scanState.details?.isPendente
                                  ? (scanState.details?.isProfessional || scanState.details?.roleType === 'professor'
                                      ? 'AGUARDANDO APROVAÇÃO DO ADMINISTRADOR'
                                      : 'AGUARDANDO CONFIRMAÇÃO DO PROFESSOR')
                                  : (scanState.details?.isProfessional || scanState.details?.roleType === 'professor'
                                      ? 'PRESENÇA HOMOLOGADA PELO ADMINISTRADOR'
                                      : 'PRESENÇA HOMOLOGADA'))}
                            </span>
                          </div>

                          <h3
                            style={getRenderStyle('success_userName')}
                            className="text-lg sm:text-xl font-black text-white uppercase"
                          >
                            {scanState.details?.nome || scanState.record?.nome || 'ATLETA ARENA'}
                          </h3>

                          {scanState.details?.faixaCargo && (
                            <p
                              style={getRenderStyle('success_belt')}
                              className="text-xs text-amber-300 font-extrabold uppercase tracking-wider"
                            >
                              {scanState.details.faixaCargo}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Detailed Metadata Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left w-full max-w-xl mx-auto bg-black/40 p-3 rounded-xl border border-white/10 text-[11px]">
                        <div>
                          <span className="text-neutral-400 block text-[9px] font-bold uppercase tracking-wider">CPF</span>
                          <span className="text-white font-mono font-semibold">{scanState.details?.cpf || '---'}</span>
                        </div>
                        <div>
                          <span className="text-neutral-400 block text-[9px] font-bold uppercase tracking-wider">TURMA</span>
                          <span className="text-white font-semibold truncate block">{scanState.details?.turma || 'Regular'}</span>
                        </div>
                        <div>
                          <span className="text-neutral-400 block text-[9px] font-bold uppercase tracking-wider">PROFESSOR / INSTRUTOR</span>
                          <span className="text-white font-semibold truncate block">{scanState.details?.professorResponsavel || 'Prof. Responsável'}</span>
                        </div>
                        <div>
                          <span className="text-neutral-400 block text-[9px] font-bold uppercase tracking-wider">DATA / DIA</span>
                          <span className="text-white font-semibold truncate block">
                            {scanState.details?.data || currentDate}{scanState.details?.diaSemana ? ` — ${scanState.details.diaSemana}` : ''}
                          </span>
                        </div>
                        <div className="col-span-2 sm:col-span-2">
                          <span className="text-neutral-400 block text-[9px] font-bold uppercase tracking-wider">HORÁRIO DA BATIDA</span>
                          <span className="font-mono font-bold text-sm text-emerald-400">
                            {scanState.details?.horario || currentTime}
                          </span>
                        </div>
                        <div className="col-span-2 sm:col-span-2">
                          <span className="text-neutral-400 block text-[9px] font-bold uppercase tracking-wider">STATUS</span>
                          <span className="font-semibold text-xs truncate block text-emerald-300">
                            {scanState.details?.statusConta ||
                              (scanState.details?.isPendente
                                ? (scanState.details?.isProfessional || scanState.details?.roleType === 'professor'
                                    ? 'Aguardando aprovação do administrador'
                                    : 'Aguardando confirmação do professor')
                                : (scanState.details?.isProfessional || scanState.details?.roleType === 'professor'
                                    ? 'Presença confirmada pelo administrador'
                                    : 'Presença confirmada pelo professor'))}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={handleResetToWaiting}
                        className="mt-2 inline-flex items-center justify-center gap-2 px-6 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-bold text-xs uppercase tracking-wider border border-emerald-500/40 shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ScanLine className="w-4 h-4 text-emerald-400" />
                        <span>NOVA LEITURA (OU APROXIME O PRÓXIMO CARTÃO)</span>
                      </button>
                    </div>
                  )}

                  {/* 4.1 BEFORE WINDOW */}
                  {scanState.status === 'BEFORE_WINDOW' && (
                    <div className="w-full h-full text-center space-y-4 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div
                        style={getRenderStyle('error_badge')}
                        className="flex items-center justify-center gap-2 bg-amber-500/20 border-2 border-amber-500 text-amber-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl"
                      >
                        <Clock className="w-6 h-6 text-amber-400" />
                        <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                          {scanState.details?.isProfessional ? 'REGISTRO NÃO DISPONÍVEL' : 'CHECK-IN AINDA NÃO LIBERADO'}
                        </span>
                      </div>

                      {scanState.details?.isProfessional ? (
                        <div className="w-full max-w-xl mx-auto bg-[#38280f] border-2 border-amber-500/50 p-6 sm:p-7 rounded-2xl space-y-4 text-left shadow-2xl">
                          <div className="border-b border-amber-500/20 pb-3">
                            <span className="text-xs font-black uppercase tracking-widest text-amber-400 block">
                              {scanState.details.perfilLabel || 'Professor'}:
                            </span>
                            <h3
                              style={getRenderStyle('error_title')}
                              className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide mt-0.5"
                            >
                              {scanState.details.nome}
                            </h3>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-black/40 p-3.5 rounded-xl border border-amber-500/20 text-xs">
                            <div>
                              <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Aula:</span>
                              <span className="text-white font-mono font-bold text-sm">
                                {scanState.details.aulaHorario || scanState.details.windowInfo?.classTime || '---'}
                              </span>
                            </div>
                            <div>
                              <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Janela permitida:</span>
                              <span className="text-amber-300 font-mono font-bold text-xs">
                                {scanState.details.janelaPermitida || `${scanState.details.windowInfo?.windowStart || '---'} às ${scanState.details.windowInfo?.windowEnd || '---'}`}
                              </span>
                            </div>
                            <div>
                              <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Tentativa:</span>
                              <span className="text-white font-mono font-bold text-sm">
                                {scanState.details.tentativaHorario || scanState.details.horario}
                              </span>
                            </div>
                          </div>

                          <div className="pt-2">
                            <p
                              style={getRenderStyle('error_message')}
                              className="text-sm font-extrabold text-amber-300 uppercase tracking-wide"
                            >
                              {scanState.details.customSubMessage || 'O registro ainda não está disponível para esta aula.'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="w-full max-w-xl mx-auto bg-[#38280f] border border-amber-500/40 p-6 rounded-2xl space-y-3">
                          <h3
                            style={getRenderStyle('error_title')}
                            className="text-lg sm:text-xl font-black text-amber-400 uppercase"
                          >
                            {scanState.details?.nome || 'ATLETA'}
                          </h3>
                          <p
                            style={getRenderStyle('error_message')}
                            className="text-xs sm:text-sm text-neutral-200"
                          >
                            {scanState.details?.customSubMessage || 'O registro de presença ainda não foi iniciado para esta aula.'}
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                            <span className="px-3 py-1 bg-black/40 border border-amber-500/30 rounded-lg text-xs font-mono text-amber-300">
                              Turma: {scanState.details?.turma || 'Turma Regular'}
                            </span>
                            <span className="px-3 py-1 bg-black/40 border border-amber-500/30 rounded-lg text-xs font-mono text-amber-300">
                              Prof: {scanState.details?.professorResponsavel || 'Equipe'}
                            </span>
                          </div>
                          <div className="text-[12px] font-mono font-bold text-amber-300 pt-2 border-t border-amber-500/20">
                            {scanState.details?.statusConta || 'AGUARDE O HORÁRIO DA JANELA DE PRESENÇA'}
                          </div>
                        </div>
                      )}

                      <button
                        onClick={handleResetToWaiting}
                        className="mt-2 inline-flex items-center justify-center gap-2 px-6 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold text-xs uppercase tracking-wider border border-amber-500/40 shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ScanLine className="w-4 h-4 text-amber-400" />
                        <span>NOVA LEITURA (OU APROXIME O PRÓXIMO CARTÃO)</span>
                      </button>
                    </div>
                  )}

                  {/* 4.2 AFTER WINDOW (EXPIRED) */}
                  {scanState.status === 'AFTER_WINDOW' && (
                    <div className="w-full h-full text-center space-y-4 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div
                        style={getRenderStyle('error_badge')}
                        className="flex items-center justify-center gap-2 bg-rose-500/20 border-2 border-rose-500 text-rose-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl"
                      >
                        <AlertCircle className="w-6 h-6 text-rose-400" />
                        <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                          {scanState.details?.isProfessional ? 'REGISTRO ENCERRADO' : 'CHECK-IN ENCERRADO'}
                        </span>
                      </div>

                      {scanState.details?.isProfessional ? (
                        <div className="w-full max-w-xl mx-auto bg-[#381515] border-2 border-rose-500/50 p-6 sm:p-7 rounded-2xl space-y-4 text-left shadow-2xl">
                          <div className="border-b border-rose-500/20 pb-3">
                            <span className="text-xs font-black uppercase tracking-widest text-rose-400 block">
                              {scanState.details.perfilLabel || 'Professor'}:
                            </span>
                            <h3
                              style={getRenderStyle('error_title')}
                              className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide mt-0.5"
                            >
                              {scanState.details.nome}
                            </h3>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-black/40 p-3.5 rounded-xl border border-rose-500/20 text-xs">
                            <div>
                              <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Aula:</span>
                              <span className="text-white font-mono font-bold text-sm">
                                {scanState.details.aulaHorario || scanState.details.windowInfo?.classTime || '---'}
                              </span>
                            </div>
                            <div>
                              <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Janela permitida:</span>
                              <span className="text-rose-300 font-mono font-bold text-xs">
                                {scanState.details.janelaPermitida || `${scanState.details.windowInfo?.windowStart || '---'} às ${scanState.details.windowInfo?.windowEnd || '---'}`}
                              </span>
                            </div>
                            <div>
                              <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Tentativa:</span>
                              <span className="text-white font-mono font-bold text-sm">
                                {scanState.details.tentativaHorario || scanState.details.horario}
                              </span>
                            </div>
                          </div>

                          <div className="pt-2">
                            <p
                              style={getRenderStyle('error_message')}
                              className="text-sm font-extrabold text-rose-300 uppercase tracking-wide"
                            >
                              {scanState.details.customSubMessage || 'O período de registro para esta aula foi encerrado.'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="w-full max-w-xl mx-auto bg-[#381515] border border-rose-500/40 p-6 rounded-2xl space-y-3">
                          <h3
                            style={getRenderStyle('error_title')}
                            className="text-lg sm:text-xl font-black text-rose-400 uppercase"
                          >
                            {scanState.details?.nome || 'ATLETA'}
                          </h3>
                          <p
                            style={getRenderStyle('error_message')}
                            className="text-xs sm:text-sm text-neutral-200"
                          >
                            {scanState.details?.customSubMessage || 'O período de registro de presença para esta aula encerrou.'}
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                            <span className="px-3 py-1 bg-black/40 border border-rose-500/30 rounded-lg text-xs font-mono text-rose-300">
                              Turma: {scanState.details?.turma || 'Turma Regular'}
                            </span>
                            <span className="px-3 py-1 bg-black/40 border border-rose-500/30 rounded-lg text-xs font-mono text-rose-300">
                              Prof: {scanState.details?.professorResponsavel || 'Equipe'}
                            </span>
                          </div>
                          <div className="text-[12px] font-mono font-bold text-rose-300 pt-2 border-t border-rose-500/20">
                            {scanState.details?.statusConta || 'JANELA DE PRESENÇA ENCERRADA (H + 3H)'}
                          </div>
                        </div>
                      )}

                      <button
                        onClick={handleResetToWaiting}
                        className="mt-2 inline-flex items-center justify-center gap-2 px-6 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-bold text-xs uppercase tracking-wider border border-rose-500/40 shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ScanLine className="w-4 h-4 text-rose-400" />
                        <span>NOVA LEITURA (OU APROXIME O PRÓXIMO CARTÃO)</span>
                      </button>
                    </div>
                  )}

                  {/* 5. NO CLASS TODAY */}
                  {scanState.status === 'NO_CLASS' && (
                    <div className="w-full h-full text-center space-y-4 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div
                        style={getRenderStyle('error_badge')}
                        className="flex items-center justify-center gap-2 bg-amber-500/20 border-2 border-amber-500 text-amber-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl"
                      >
                        <AlertCircle className="w-6 h-6 text-amber-400" />
                        <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                          {scanState.details?.isProfessional ? 'REGISTRO RECUSADO — SEM AULA HOJE' : (scanState.message || 'PRESENÇA NÃO REGISTRADA')}
                        </span>
                      </div>

                      {scanState.details?.isProfessional ? (
                        <div className="w-full max-w-xl mx-auto bg-[#38280f] border-2 border-amber-500/50 p-6 sm:p-7 rounded-2xl space-y-4 text-left shadow-2xl">
                          <div className="border-b border-amber-500/20 pb-3">
                            <span className="text-xs font-black uppercase tracking-widest text-amber-400 block">
                              {scanState.details.perfilLabel || 'Professor'}:
                            </span>
                            <h3
                              style={getRenderStyle('error_title')}
                              className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide mt-0.5"
                            >
                              {scanState.details.nome}
                            </h3>
                          </div>

                          <div className="space-y-2 py-1">
                            <p
                              style={getRenderStyle('error_message')}
                              className="text-sm sm:text-base font-bold text-neutral-200 leading-relaxed"
                            >
                              Você não possui aula programada hoje.
                            </p>
                            <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
                              O registro de presença de professores só é permitido em dias de aula.
                            </p>
                          </div>

                          <div className="pt-3 border-t border-amber-500/20 flex items-center justify-between text-xs font-mono">
                            <span className="text-neutral-400 uppercase font-semibold">Tentativa:</span>
                            <span className="text-amber-300 font-bold font-mono">{scanState.details.horario}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="w-full max-w-xl mx-auto bg-[#38280f] border border-amber-500/40 p-6 rounded-2xl space-y-3">
                          <h3
                            style={getRenderStyle('error_title')}
                            className="text-lg sm:text-xl font-black text-amber-400 uppercase"
                          >
                            {scanState.details?.nome || 'ATLETA'}
                          </h3>
                          <p
                            style={getRenderStyle('error_message')}
                            className="text-xs sm:text-sm text-neutral-200"
                          >
                            {scanState.details?.customSubMessage || 'Você não possui aula cadastrada para hoje.'}
                          </p>
                          <div className="text-[11px] font-mono text-amber-300/80 pt-1">
                            {scanState.details?.statusConta || 'CARTEIRINHA VÁLIDA — SEM AULA HOJE'}
                          </div>
                        </div>
                      )}

                      <button
                        onClick={handleResetToWaiting}
                        className="mt-2 inline-flex items-center justify-center gap-2 px-6 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold text-xs uppercase tracking-wider border border-amber-500/40 shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ScanLine className="w-4 h-4 text-amber-400" />
                        <span>NOVA LEITURA (OU APROXIME O PRÓXIMO CARTÃO)</span>
                      </button>
                    </div>
                  )}

                  {/* 6. NOT FOUND */}
                  {scanState.status === 'NOT_FOUND' && (
                    <div className="w-full h-full text-center space-y-4 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div
                        style={getRenderStyle('error_badge')}
                        className="flex items-center justify-center gap-2 bg-red-500/20 border-2 border-red-500 text-red-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl"
                      >
                        <XCircle className="w-6 h-6 text-red-400" />
                        <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                          CARTEIRINHA NÃO ENCONTRADA
                        </span>
                      </div>

                      <div className="w-full max-w-xl mx-auto bg-[#381010] border border-red-500/40 p-6 rounded-2xl space-y-2">
                        <h3
                          style={getRenderStyle('error_title')}
                          className="text-lg sm:text-xl font-black text-white uppercase"
                        >
                          CÓDIGO INVÁLIDO OU NÃO CADASTRADO
                        </h3>
                        <p
                          style={getRenderStyle('error_message')}
                          className="text-xs sm:text-sm text-neutral-300"
                        >
                          {scanState.message || scanState.errorMessage || 'Não foi possível identificar esta carteirinha. Verifique o cadastro do atleta.'}
                        </p>
                      </div>

                      <button
                        onClick={handleResetToWaiting}
                        className="mt-2 inline-flex items-center justify-center gap-2 px-6 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 font-bold text-xs uppercase tracking-wider border border-red-500/40 shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ScanLine className="w-4 h-4 text-red-400" />
                        <span>TENTAR NOVAMENTE / PRÓXIMO CARTÃO</span>
                      </button>
                    </div>
                  )}

                  {/* 7. DUPLICATE */}
                  {scanState.status === 'DUPLICATE' && (
                    <div className="w-full h-full text-center space-y-4 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div
                        style={getRenderStyle('dup_badge')}
                        className={`flex items-center justify-center gap-2 py-2 px-5 rounded-full w-max mx-auto shadow-xl ${
                          scanState.details?.duplicateType === 'confirmada'
                            ? 'bg-emerald-500/20 border-2 border-emerald-500 text-emerald-300'
                            : scanState.details?.duplicateType === 'falta'
                            ? 'bg-red-500/20 border-2 border-red-500 text-red-300'
                            : 'bg-amber-500/20 border-2 border-amber-500 text-amber-300'
                        }`}
                      >
                        {scanState.details?.duplicateType === 'confirmada' ? (
                          <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
                        ) : scanState.details?.duplicateType === 'falta' ? (
                          <XCircle className="w-5 h-5 sm:w-6 sm:h-6 text-red-400" />
                        ) : (
                          <AlertCircle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" />
                        )}
                        <span className="font-black text-sm sm:text-lg uppercase tracking-widest">
                          {scanState.details?.duplicateType === 'confirmada'
                            ? 'PRESENÇA JÁ CONFIRMADA'
                            : scanState.details?.duplicateType === 'falta'
                            ? 'REGISTRO EXISTENTE — FALTA LANÇADA'
                            : 'PRESENÇA JÁ REGISTRADA'}
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm text-neutral-300">
                        {scanState.details?.duplicateType === 'confirmada'
                          ? 'Sua presença para hoje já foi confirmada e homologada.'
                          : scanState.details?.isProfessional
                          ? 'Sua presença já foi registrada hoje e está aguardando aprovação do administrador.'
                          : 'Sua presença já foi registrada hoje e está aguardando confirmação do professor.'}
                      </p>

                      <div
                        className={`w-full max-w-xl mx-auto p-4 sm:p-6 rounded-2xl space-y-3 text-left ${
                          scanState.details?.duplicateType === 'confirmada'
                            ? 'bg-[#092617] border border-emerald-500/40 shadow-[0_0_40px_rgba(16,185,129,0.15)]'
                            : scanState.details?.duplicateType === 'falta'
                            ? 'bg-[#3d1010] border border-red-500/40 shadow-[0_0_40px_rgba(239,68,68,0.15)]'
                            : 'bg-[#38280f] border border-amber-500/40 shadow-[0_0_40px_rgba(245,158,11,0.15)]'
                        }`}
                      >
                        <div
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3 ${
                            scanState.details?.duplicateType === 'confirmada'
                              ? 'border-emerald-500/20'
                              : scanState.details?.duplicateType === 'falta'
                              ? 'border-red-500/20'
                              : 'border-amber-500/20'
                          }`}
                        >
                          <div>
                            <span
                              className={`text-[10px] font-black uppercase tracking-widest block ${
                                scanState.details?.duplicateType === 'confirmada'
                                  ? 'text-emerald-400'
                                  : scanState.details?.duplicateType === 'falta'
                                  ? 'text-red-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              Titular
                            </span>
                            <h3
                              style={getRenderStyle('dup_userName')}
                              className="text-lg sm:text-xl font-black text-white uppercase"
                            >
                              {scanState.details?.nome || 'USUÁRIO ARENA'}
                            </h3>
                          </div>
                          {scanState.details?.faixaCargo && (
                            <span
                              className={`text-xs font-extrabold uppercase self-start sm:self-center px-2.5 py-1 rounded border ${
                                scanState.details?.duplicateType === 'confirmada'
                                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                  : scanState.details?.duplicateType === 'falta'
                                  ? 'bg-red-500/10 text-red-300 border-red-500/30'
                                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {scanState.details.faixaCargo}
                            </span>
                          )}
                        </div>

                        {/* Status Badge of the Duplicate */}
                        <div className="py-1">
                          {scanState.details?.duplicateType === 'falta' ? (
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-black uppercase tracking-wider">
                              <XCircle className="w-4 h-4 text-red-400" />
                              <span>REGISTRO EXISTENTE — FALTA LANÇADA</span>
                            </div>
                          ) : scanState.details?.duplicateType === 'confirmada' ? (
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black uppercase tracking-wider">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              <span>
                                {scanState.details?.isProfessional || scanState.details?.roleType === 'professor'
                                  ? 'PRESENÇA JÁ CONFIRMADA PELO ADMINISTRADOR'
                                  : 'PRESENÇA JÁ CONFIRMADA PELO PROFESSOR'}
                              </span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-black uppercase tracking-wider">
                              <Clock className="w-4 h-4 text-amber-400" />
                              <span>
                                {scanState.details?.isProfessional || scanState.details?.roleType === 'professor'
                                  ? 'PRESENÇA JÁ REGISTRADA — AGUARDANDO APROVAÇÃO DO ADMINISTRADOR'
                                  : 'PRESENÇA JÁ REGISTRADA — AGUARDANDO CONFIRMAÇÃO DO PROFESSOR'}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Metadata Grid */}
                        <div
                          className={`grid grid-cols-2 gap-2.5 bg-black/40 p-3 rounded-xl border text-xs ${
                            scanState.details?.duplicateType === 'confirmada'
                              ? 'border-emerald-500/20'
                              : scanState.details?.duplicateType === 'falta'
                              ? 'border-red-500/20'
                              : 'border-amber-500/20'
                          }`}
                        >
                          <div>
                            <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">TURMA</span>
                            <span className="text-white font-semibold truncate block">{scanState.details?.turma || 'Turma Regular'}</span>
                          </div>
                          <div>
                            <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">PROFESSOR / INSTRUTOR</span>
                            <span className="text-white font-semibold truncate block">{scanState.details?.professorResponsavel || 'Prof. Responsável'}</span>
                          </div>
                          <div>
                            <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">DATA DO REGISTRO</span>
                            <span className="text-white font-mono font-semibold block">{scanState.details?.data || currentDate}</span>
                          </div>
                          <div>
                            <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">HORÁRIO ORIGINAL</span>
                            <span
                              className={`font-mono font-bold block ${
                                scanState.details?.duplicateType === 'confirmada'
                                  ? 'text-emerald-300'
                                  : scanState.details?.duplicateType === 'falta'
                                  ? 'text-red-300'
                                  : 'text-amber-300'
                              }`}
                            >
                              Registrado hoje às {scanState.details?.horario || currentTime}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={handleResetToWaiting}
                        className={`mt-2 inline-flex items-center justify-center gap-2 px-6 py-2 rounded-xl font-bold text-xs uppercase tracking-wider border shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95 ${
                          scanState.details?.duplicateType === 'confirmada'
                            ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                            : scanState.details?.duplicateType === 'falta'
                            ? 'bg-red-500/20 hover:bg-red-500/30 text-red-300 border-red-500/40'
                            : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        <ScanLine className="w-4 h-4" />
                        <span>NOVA LEITURA (OU APROXIME O PRÓXIMO CARTÃO)</span>
                      </button>
                    </div>
                  )}

                  {/* 8. ERROR */}
                  {scanState.status === 'ERROR' && (
                    <div className="w-full h-full text-center space-y-4 flex flex-col items-center justify-center animate-in zoom-in-95 duration-200">
                      <div
                        style={getRenderStyle('dberror_badge')}
                        className="flex items-center justify-center gap-2 bg-red-600/20 border-2 border-red-500 text-red-300 py-2.5 px-6 rounded-full w-max mx-auto shadow-xl"
                      >
                        <XCircle className="w-6 h-6 text-red-400" />
                        <span className="font-black text-base sm:text-xl uppercase tracking-widest">
                          ERRO AO REGISTRAR PRESENÇA
                        </span>
                      </div>

                      <div className="w-full max-w-xl mx-auto bg-[#3d1010] border border-red-500/40 p-6 rounded-2xl space-y-2">
                        <h3
                          style={getRenderStyle('dberror_title')}
                          className="text-base sm:text-lg font-black text-red-300 uppercase"
                        >
                          FALHA DE COMUNICAÇÃO
                        </h3>
                        <p
                          style={getRenderStyle('dberror_message')}
                          className="text-xs sm:text-sm text-neutral-300"
                        >
                          {scanState.message || scanState.errorMessage || 'Não foi possível registrar a presença no servidor. Tente novamente.'}
                        </p>
                      </div>

                      <button
                        onClick={handleResetToWaiting}
                        className="mt-2 inline-flex items-center justify-center gap-2 px-6 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 font-bold text-xs uppercase tracking-wider border border-red-500/40 shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ScanLine className="w-4 h-4 text-red-400" />
                        <span>TENTAR NOVAMENTE / PRÓXIMO CARTÃO</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* FOOTER BAR */}
              <div className="border-t border-neutral-900 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-500 relative">
                <div style={getRenderStyle('footer_terminalBadge')} className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span>TERMINAL OPERACIONAL — LEITOR HID / USB ATIVO</span>
                </div>

                <div style={getRenderStyle('footer_connectionBadge')} className="flex items-center gap-3">
                  {lastSyncTime && (
                    <span className="text-neutral-400">
                      Sincronizado: <strong className="text-neutral-200">{lastSyncTime.toLocaleTimeString('pt-BR')}</strong>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    <span>NEON SYNC OK</span>
                  </span>
                </div>
              </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* SETTINGS MODAL — CONFIGURAÇÕES DO TERMINAL DE PORTARIA             */}
      {/* ------------------------------------------------------------------ */}
      {showSettingsModal && createPortal(
        <div className="fixed inset-0 z-[9999999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-2xl relative text-left animate-in zoom-in-95 duration-150">
            <button
              onClick={() => setShowSettingsModal(false)}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white bg-neutral-900 rounded-xl cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="border-b border-neutral-850 pb-3">
              <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Settings className="w-5 h-5 text-orange-500" />
                <span>Configurações do Terminal de Portaria</span>
              </h3>
            </div>

            <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">
                  Nome da Unidade / Local:
                </label>
                <input
                  type="text"
                  value={settings.unitName}
                  onChange={(e) =>
                    handleSaveSettings({ ...settings, unitName: e.target.value || 'ARENA DO COMPETIDOR — MATRIZ' })
                  }
                  className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs p-3 rounded-xl outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">
                  Proteção de Cooldown de Leitura Repetida (Segundos):
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={settings.cooldownSeconds}
                  onChange={(e) =>
                    handleSaveSettings({ ...settings, cooldownSeconds: parseInt(e.target.value) || 3 })
                  }
                  className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs p-3 rounded-xl outline-none focus:border-orange-500"
                />
                <span className="text-[10px] text-neutral-500">
                  Evita registros duplicados se a mesma carteirinha for lida seguidamente.
                </span>
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">
                  Tempo de Exibição do Cartão de Confirmação (Segundos):
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={15}
                  value={settings.autoResetSeconds}
                  onChange={(e) =>
                    handleSaveSettings({ ...settings, autoResetSeconds: parseFloat(e.target.value) || 3.5 })
                  }
                  className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs p-3 rounded-xl outline-none focus:border-orange-500"
                />
              </div>

              {/* Frequência de Sincronização Automática */}
              <div className="space-y-2 pt-2 border-t border-neutral-850">
                <label className="text-xs font-bold text-neutral-300 block">
                  Frequência de sincronização automática:
                </label>
                <span className="text-[10px] text-neutral-500 block -mt-1">
                  Atualiza confirmações de presença do Neon PostgreSQL silenciosamente sem recarregar a tela.
                </span>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {[
                    { label: 'Desativada', value: 0 },
                    { label: '30 segundos', value: 30 },
                    { label: '60 segundos (Padrão)', value: 60 },
                    { label: '120 segundos (2 minutos)', value: 120 },
                    { label: '300 segundos (5 minutos)', value: 300 },
                  ].map((opt) => {
                    const isSelected = (settings.autoSyncIntervalSeconds ?? 60) === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          handleSaveSettings({ ...settings, autoSyncIntervalSeconds: opt.value });
                        }}
                        className={`p-2.5 rounded-xl border text-left font-bold text-xs transition flex items-center justify-between cursor-pointer ${
                          isSelected
                            ? 'bg-orange-500/20 border-orange-500 text-orange-300 shadow-md'
                            : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                        } ${opt.value === 300 ? 'col-span-2' : ''}`}
                      >
                        <span>{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-orange-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-neutral-850">
                <span className="text-xs font-bold text-neutral-300">Efeitos Sonoros na Leitura:</span>
                <button
                  type="button"
                  onClick={() => handleSaveSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
                  className={`p-2.5 rounded-xl border font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
                    settings.soundEnabled
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-neutral-900 text-neutral-500 border-neutral-800'
                  }`}
                >
                  {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span>{settings.soundEnabled ? 'Ativado' : 'Mudo'}</span>
                </button>
              </div>

              {lastSyncTime && (
                <div className="p-2.5 bg-black/40 rounded-xl border border-neutral-800/80 text-[11px] text-neutral-400 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span>Última sincronização:</span>
                  </div>
                  <span className="font-mono text-white font-bold">
                    {lastSyncTime.toLocaleTimeString('pt-BR')}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
                syncTerminalData(false);
                setShowSettingsModal(false);
              }}
              className="w-full py-3 bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-black font-extrabold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>Salvar & Voltar</span>
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* ------------------------------------------------------------------ */}
      {/* EXCLUSIVE FULLSCREEN ADMIN MONITOR LAYER (PORTAL OVERLAY)          */}
      {/* COVERS 100% OF SCREEN ABOVE CLOCK, LOGO, HEADER, CALIBRATION & UI */}
      {/* ------------------------------------------------------------------ */}
      {isAdminAttendanceMonitorOpen && typeof document !== 'undefined' && createPortal(
        <div
          id="terminal-admin-monitor-portal-root"
          className={`fixed inset-0 w-screen h-screen bg-[#0a0a0a] overflow-hidden flex flex-col select-none ${isMouseIdle ? 'cursor-none' : ''}`}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            zIndex: 99999999,
          }}
        >
          <TerminalAdminAttendanceMonitor
            presencas={monitorPresencas}
            isLoading={isMonitorLoading}
            error={monitorError}
            lastUpdated={monitorLastUpdated}
            notice={monitorNotice}
            businessDateFormatted={businessDateFormatted}
          />
        </div>,
        document.body
      )}
    </div>
  );
}
