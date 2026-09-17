import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ScanLine,
  UserCheck,
  Search,
  Filter,
  Calendar,
  Clock,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  User,
  Check,
  Settings,
  X,
  FileText,
  BarChart2,
  Users,
  Award,
  Plus,
  ChevronRight,
  Shield,
  CreditCard,
  Volume2,
  VolumeX,
  Eye,
  Trash2,
  Download,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  LogOut,
  Building,
  Layout,
} from 'lucide-react';
import { PresencaRecord, User as UserType, Student, ProfessorCheckinRecord } from '../types';
import { verifyCredentialQuery, getCarteirinhaCredentialsMap, formatFaixaDisplay } from '../utils/carteirinhaUtils';
import { getTurmaOperationalResponsible } from '../utils/professorUtils';
import { getAuthHeaders } from '../utils/authHeaders';
import { getContractLogoConfig } from '../utils/contractLogoUtils';
import { getCurrentUserPosition, validateLocationProximity, fetchActiveCheckinLocations } from '../utils/geoUtils';
import { getSaoPauloDateInfo, getStudentClassesForToday, validateStudentCheckinWindow, validateProfessorCheckinWindow } from '../utils/scheduleUtils';
import EditorTerminalPresenca from './EditorTerminalPresenca';

interface RegistroPresencaPaneProps {
  usuarioLogado: UserType;
  usuarios?: UserType[];
  alunos?: Student[];
  onClose?: () => void;
}

const STORAGE_KEY_PRESENCAS = 'arena_registro_presencas';
const STORAGE_KEY_SETTINGS = 'arena_presenca_settings';

interface TerminalSettings {
  cooldownSeconds: number; // default 3
  autoResetSeconds: number; // default 3.5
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
  autoSyncIntervalSeconds: 60,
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

export default function RegistroPresencaPane({
  usuarioLogado,
  usuarios = [],
  alunos = [],
  onClose,
}: RegistroPresencaPaneProps) {
  // Strict Admin Privilege Check
  const isAdmin = useMemo(() => {
    if (!usuarioLogado) return false;
    const tipo = (usuarioLogado.tipo || '').toLowerCase();
    if (tipo === 'admin' || tipo === 'administrador' || tipo === 'master') return true;
    const email = (usuarioLogado.email || '').toLowerCase();
    if (
      email === 'admin@admin.com' ||
      email === 'acbjj@acbjj.com.br' ||
      email.includes('admin') ||
      email.includes('unicruz') ||
      email.includes('yuricruz')
    ) return true;
    const nome = (usuarioLogado.nome || '').toUpperCase();
    if (nome.includes('ADMIN') || nome.includes('URI CRUZ') || nome.includes('YURI CRUZ')) return true;
    return false;
  }, [usuarioLogado]);

  const [activeTab, setActiveTab] = useState<'terminal' | 'dashboard' | 'historico' | 'manual'>('dashboard');

  // Terminal State
  const [barcodeInput, setBarcodeInput] = useState('');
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
      windowInfo?: any;
      janelaPermitida?: string;
      tentativaHorario?: string;
      isProfessional?: boolean;
      perfilLabel?: string;
      roleType?: string;
      motivoRecusa?: string;
      aulaHorario?: string;
    };
  }>({ status: 'WAITING' });

  // Fullscreen, Kiosk Terminal & Visual Layout Editor States
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [modoKiosk, setModoKiosk] = useState(false);
  const [editingLayout, setEditingLayout] = useState(false);
  const [showPopupBlockedModal, setShowPopupBlockedModal] = useState(false);
  const isProcessingScanRef = useRef<boolean>(false);

  const handleOpenTerminalWindow = () => {
    const url = `${window.location.origin}${window.location.pathname}?mode=terminal`;
    try {
      const win = window.open(
        url,
        'ArenaTerminalPortaria',
        'width=1280,height=800,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
      );
      if (!win || win.closed || typeof win.closed === 'undefined') {
        setShowPopupBlockedModal(true);
      }
    } catch (e) {
      setShowPopupBlockedModal(true);
    }
  };

  // Logo Config State
  const [logoConfig, setLogoConfig] = useState(getContractLogoConfig());
  useEffect(() => {
    const handleLogoUpdate = () => setLogoConfig(getContractLogoConfig());
    window.addEventListener('arena_contract_logo_updated', handleLogoUpdate);
    window.addEventListener('storage', handleLogoUpdate);
    return () => {
      window.removeEventListener('arena_contract_logo_updated', handleLogoUpdate);
      window.removeEventListener('storage', handleLogoUpdate);
    };
  }, []);

  // Real-Time Digital Clock State (Updated every second - Visual display only)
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

  // Settings State
  const [settings, setSettings] = useState<TerminalSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch (e) {}
    return DEFAULT_SETTINGS;
  });
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Attendance Records
  const [presencas, setPresencas] = useState<PresencaRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PRESENCAS);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  // Filters & Search for History Table
  const [searchTerm, setSearchTerm] = useState('');
  const [filterPeriod, setFilterPeriod] = useState<'hoje' | 'semana' | 'mes' | 'custom' | 'todos'>('hoje');
  const [customDateInicio, setCustomDateInicio] = useState<string>('');
  const [customDateFim, setCustomDateFim] = useState<string>('');
  const [filterTipo, setFilterTipo] = useState<string>('todos');
  const [filterStatus, setFilterStatus] = useState<string>('todos');
  const [selectedRecordDetails, setSelectedRecordDetails] = useState<PresencaRecord | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<PresencaRecord | null>(null);
  const [isDeletingRecord, setIsDeletingRecord] = useState(false);
  const [deleteRecordError, setDeleteRecordError] = useState<string | null>(null);
  const [selectedPersonHistory, setSelectedPersonHistory] = useState<{
    nome: string;
    cpf?: string;
    carteirinhaCode?: string;
    alunoId?: string;
    userId?: string;
  } | null>(null);

  // Refreshing State
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  // Manual Registration State
  const [manualUserSearch, setManualUserSearch] = useState('');
  const [selectedManualEntity, setSelectedManualEntity] = useState<{
    id: string | number;
    userId?: string | number;
    uid?: string;
    nome: string;
    tipo: string;
    cpf?: string;
    faixaCargo?: string;
    turma?: string;
    foto?: string;
  } | null>(null);
  const [manualSuccessMsg, setManualSuccessMsg] = useState<string | null>(null);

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

  // Save Settings
  const handleSaveSettings = (newSet: TerminalSettings) => {
    setSettings(newSet);
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(newSet));
  };

  // Helper to fetch Attendance records from Cloud SQL
  const fetchPresencasFromCloudSql = async (isManual = false) => {
    if (isManual) {
      setIsRefreshing(true);
      setRefreshError(null);
    }
    try {
      const res = await fetch('/api/cloudsql/presencas?limit=1000', { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.presencas)) {
          const parsedList: PresencaRecord[] = json.presencas
            .filter((item: any) => item.origem !== 'portal' && item.rawPresenca?.origem !== 'portal')
            .map((item: any) => {
              const raw = item.rawPresenca || {};
            return {
              id: item.id || raw.id,
              userId: item.userId || raw.userId,
              uid: item.uid || raw.uid,
              alunoId: item.alunoId || raw.alunoId,
              nome: item.nome || raw.nome || 'Usuário',
              tipo: item.tipo || raw.tipo || 'aluno',
              cpf: item.cpf || raw.cpf || '',
              carteirinhaCode: item.carteirinhaCode || raw.carteirinhaCode || '',
              data: item.data || raw.data || getSaoPauloDateInfo().dateStr,
              horario: item.horario || raw.horario || '00:00:00',
              timestamp: item.timestamp || raw.timestamp || Date.now(),
              origem: item.origem || raw.origem || 'leitor',
              status: item.status || raw.status || 'confirmada',
              faixaCargo: item.faixaCargo || raw.faixaCargo || '',
              turma: item.turma || raw.turma || '',
              createdAt: item.createdAt || raw.createdAt,
            };
          });

          // Sort newest first
          const sorted = parsedList.sort(
            (a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)
          );

          setPresencas(sorted);
          try {
            localStorage.setItem(STORAGE_KEY_PRESENCAS, JSON.stringify(sorted));
          } catch (e) {}
        } else if (isManual) {
          setRefreshError('Não foi possível carregar os registros.');
        }
      } else if (isManual) {
        setRefreshError(`Erro ao atualizar: HTTP ${res.status}`);
      }
    } catch (err) {
      console.warn('Notice fetching Cloud SQL presencas:', err);
      if (isManual) {
        setRefreshError('Falha de rede ao tentar conectar ao servidor.');
      }
    } finally {
      if (isManual) {
        setIsRefreshing(false);
      }
    }
  };

  // Fetch Attendance records from Cloud SQL on mount
  useEffect(() => {
    fetchPresencasFromCloudSql(false);
  }, []);

  // Continuous Auto-Focus in Terminal Mode
  useEffect(() => {
    if ((activeTab === 'terminal' || modoKiosk) && !showSettingsModal) {
      inputRef.current?.focus();
    }
  }, [activeTab, modoKiosk, showSettingsModal, scanResult.status]);

  // Robust Global Keyboard / USB HID Barcode Scanner Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((activeTab !== 'terminal' && !modoKiosk) || showSettingsModal) return;

      const target = e.target as HTMLElement | null;
      const isModalInput = target && (
        target.closest('.modal') ||
        (target.tagName === 'INPUT' && target !== inputRef.current) ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      );

      if (isModalInput) return;

      const now = Date.now();
      const timeSinceLastKey = now - lastScannerKeyTimeRef.current;
      lastScannerKeyTimeRef.current = now;

      // Handle Enter / Tab from scanner
      if (e.key === 'Enter' || e.key === 'Tab') {
        const buffer = scannerBufferRef.current.trim();
        if (buffer.length >= 3) {
          e.preventDefault();
          e.stopPropagation();

          if (
            lastProcessedCodeRef.current.code === buffer &&
            now - lastProcessedCodeRef.current.timestamp < 1500
          ) {
            scannerBufferRef.current = '';
            scannerKeyTimestampsRef.current = [];
            return;
          }

          lastProcessedCodeRef.current = { code: buffer, timestamp: now };
          const codeToExecute = buffer;
          scannerBufferRef.current = '';
          scannerKeyTimestampsRef.current = [];
          handleProcessScan(codeToExecute);
          return;
        }

        scannerBufferRef.current = '';
        scannerKeyTimestampsRef.current = [];
        return;
      }

      // Single printable character
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (timeSinceLastKey > 120) {
          scannerBufferRef.current = e.key;
          scannerKeyTimestampsRef.current = [now];
        } else {
          scannerBufferRef.current += e.key;
          scannerKeyTimestampsRef.current.push(now);
        }

        if (scannerTimerRef.current) {
          clearTimeout(scannerTimerRef.current);
        }

        scannerTimerRef.current = setTimeout(() => {
          const trailingBuffer = scannerBufferRef.current.trim();
          const trailingTimestamps = scannerKeyTimestampsRef.current;

          if (trailingBuffer.length >= 6 && trailingTimestamps.length >= 5) {
            const totalDuration = trailingTimestamps[trailingTimestamps.length - 1] - trailingTimestamps[0];
            const avgInterval = totalDuration / (trailingTimestamps.length - 1);

            if (avgInterval <= 65) {
              if (
                lastProcessedCodeRef.current.code !== trailingBuffer ||
                Date.now() - lastProcessedCodeRef.current.timestamp >= 1500
              ) {
                lastProcessedCodeRef.current = { code: trailingBuffer, timestamp: Date.now() };
                scannerBufferRef.current = '';
                scannerKeyTimestampsRef.current = [];
                handleProcessScan(trailingBuffer);
              }
            }
          }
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
  }, [activeTab, modoKiosk, showSettingsModal]);

  const handleInputBlur = () => {
    if ((activeTab === 'terminal' || modoKiosk) && !showSettingsModal) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  };

  // Helper to persist a new attendance record (Cloud SQL first, then local state/localStorage)
  const persistPresenca = async (record: PresencaRecord): Promise<PresencaRecord> => {
    // 1. Persist to Cloud SQL first
    const response = await fetch('/api/cloudsql/presencas/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(record),
    });

    if (!response.ok) {
      let errMsg = `Erro na requisição: HTTP ${response.status}`;
      let errCode = '';
      try {
        const errJson = await response.json();
        if (errJson) {
          if (errJson.message) errMsg = errJson.message;
          else if (errJson.error) errMsg = errJson.error;
          if (errJson.code) errCode = errJson.code;
          if (errJson.reason) errCode = errJson.reason;
        }
      } catch (e) {
        const errText = await response.text().catch(() => '');
        if (errText) errMsg = errText;
      }
      const customErr = new Error(errMsg);
      (customErr as any).code = errCode;
      throw customErr;
    }

    const result = await response.json();

    if (!result || !result.success) {
      const err = new Error(result?.message || result?.error || 'Não foi possível registrar a presença no banco de dados.');
      if (result?.code) (err as any).code = result.code;
      throw err;
    }

    const savedRecord = (result.presenca as PresencaRecord) || record;

    // 2. ONLY AFTER CLOUD SQL SUCCESS: Update local state & localStorage
    setPresencas((prev) => {
      const exists = prev.some((p) => p.id === savedRecord.id);
      const updated = exists ? prev : [savedRecord, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY_PRESENCAS, JSON.stringify(updated));
      } catch (e) {
        console.warn('LocalStorage save error:', e);
      }
      return updated;
    });

    return savedRecord;
  };

  // Process Barcode Scan Input (HID Emulation / Enter Key)
  const handleProcessScan = async (codeToProcess?: string) => {
    const rawCode = (codeToProcess || barcodeInput).trim();
    setBarcodeInput('');

    if (!rawCode) return;

    // Protection against duplicate ENTER or multi-scan triggers
    if (isProcessingScanRef.current) return;
    isProcessingScanRef.current = true;

    if (autoResetTimeoutRef.current) {
      clearTimeout(autoResetTimeoutRef.current);
    }

    const now = new Date();
    const nowMs = now.getTime();
    const spInfo = getSaoPauloDateInfo(now);
    const dataStr = spInfo.dateStr;
    const horarioStr = spInfo.timeStr;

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

    // Brief async delay for visual state transition
    await new Promise((resolve) => setTimeout(resolve, 100));

    // 1. Verify credential through carteirinhaUtils logic
    const verification = verifyCredentialQuery(
      rawCode,
      'codigo_manual',
      usuarioLogado.nome || 'Terminal Portaria',
      usuarios,
      alunos,
      usuarioLogado
    );

    if (!verification.success || !verification.credential) {
      if (settings.soundEnabled) playAudioFeedback('error');

      setScanResult({
        status: 'NOT_FOUND',
        message: 'Não foi possível identificar esta carteirinha.',
        details: {
          nome: verification.holderNome || 'CARTEIRINHA NÃO ENCONTRADA',
          tipo: 'DESCONHECIDO',
          cpf: '---.***.***.--',
          horario: horarioStr,
          data: dataStr,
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
    const resolvedHolderStatus = verification.holderStatus === 'ativo' ? 'CONTA ATIVA' : (verification.holderStatus === 'revogado' ? 'REVOGADA' : 'INATIVA');

    // Find student details if available
    const isStudent = cred.entityType === 'student' || String(cred.userTipo || '').toLowerCase() === 'aluno';
    const studentObj = isStudent
      ? (alunos.find((a: any) => String(a.id) === String(cred.entityId || cred.userId) || String(a.carteirinhaCode || a.codigoCarteirinha) === String(rawCode) || (resolvedHolderCpf && a.cpf?.replace(/\D/g, '') === resolvedHolderCpf.replace(/\D/g, ''))) || cred.rawCarteirinha?.student || null)
      : null;
    const userObj = !isStudent || !studentObj
      ? (usuarios.find((u: any) => String(u.id) === String(cred.entityId || cred.userId) || (resolvedHolderCpf && u.cpf?.replace(/\D/g, '') === resolvedHolderCpf.replace(/\D/g, ''))) || cred.rawCarteirinha?.user || null)
      : null;

    // Load turmas and training schedules
    let cachedTurmas: any[] = [];
    let cachedSchedules: any[] = [];
    try {
      cachedTurmas = JSON.parse(localStorage.getItem('arena_turmas') || '[]');
      cachedSchedules = JSON.parse(localStorage.getItem('arena_training_schedules') || '[]');
    } catch (e) {}

    // Resolve real scheduled class for today
    const scheduleResult = getStudentClassesForToday(studentObj, userObj, cachedSchedules, cachedTurmas);
    let resolvedTurma = '';
    let resolvedProfessor = '';

    if (scheduleResult.classesToday && scheduleResult.classesToday.length > 0) {
      const targetClass = scheduleResult.classesToday[0] as any;
      resolvedTurma = targetClass.nomeTurma || targetClass.turmaNome || targetClass.turma || '';
      resolvedProfessor = targetClass.instrutorNome
        ? (targetClass.instrutorNome.toUpperCase().startsWith('INSTRUTOR') ? targetClass.instrutorNome.toUpperCase() : `INSTRUTOR ${targetClass.instrutorNome.toUpperCase()}`)
        : (targetClass.professorNome || '');
    }

    if (!resolvedTurma) {
      resolvedTurma = studentObj?.turma || (studentObj as any)?.turmas?.[0] || verification.holderTurma || (cred as any).turma || '';
      if (!resolvedTurma) {
        resolvedTurma = isStudent ? 'Sem Turma Hoje' : 'Geral';
      }
    }

    if (!resolvedProfessor) {
      resolvedProfessor = studentObj?.professorResponsavelNome || studentObj?.professorResponsavel || studentObj?.professor || (cred as any).professor || '';
      if (!resolvedProfessor && resolvedTurma) {
        const matchedTurma = cachedTurmas.find((t) => t.nome === resolvedTurma || String(t.id) === String(resolvedTurma));
        const opResp = matchedTurma ? getTurmaOperationalResponsible(matchedTurma, usuarios) : null;
        if (opResp) {
          resolvedProfessor = opResp.label || opResp.nome;
        } else {
          const matchProf = usuarios.find((u) => (u.tipo === 'professor' || u.tipo === 'instrutor') && ((u as any).turmas?.includes(resolvedTurma) || (u as any).turma === resolvedTurma));
          if (matchProf) resolvedProfessor = matchProf.nome;
        }
      }
      if (!resolvedProfessor) {
        resolvedProfessor = isStudent ? '' : resolvedHolderNome;
      }
    }

    const rawFaixa = studentObj?.faixa || (userObj as any)?.faixa || verification.holderPerfilLabel || cred.userTipo || '';
    const resolvedHolderPerfil = isStudent ? formatFaixaDisplay(rawFaixa) : (verification.holderPerfilLabel || cred.userTipo || 'Usuário');
    const resolvedDiaSemana = formattedClockDate.split(',')[0] || 'Hoje';

    // Helper to format original scan time
    const formatOriginalDateTime = (dateStrOrObj?: string | null, timeStr?: string | null) => {
      if (timeStr && timeStr.length >= 5) return timeStr.substring(0, 5);
      if (dateStrOrObj && typeof dateStrOrObj === 'string') {
        if (dateStrOrObj.includes('T')) {
          const parts = dateStrOrObj.split('T');
          if (parts[1]) return parts[1].substring(0, 5);
        }
        if (dateStrOrObj.includes(' ')) {
          const parts = dateStrOrObj.split(' ');
          if (parts[1]) return parts[1].substring(0, 5);
        }
      }
      return horarioStr;
    };

    // 2. Canonical Attendance / Check-in Window Validation
    if (isStudent) {
      const windowCheck = validateStudentCheckinWindow(
        studentObj,
        userObj,
        cachedSchedules,
        cachedTurmas,
        nowMs
      );

      if (!windowCheck.allowed) {
        if (settings.soundEnabled) playAudioFeedback('warning');

        let customMsg = 'PRESENÇA NÃO REGISTRADA';
        let statusConta = 'SEM AULA HOJE';

        if (windowCheck.status === 'CANCELADA') {
          customMsg = 'AULA SUSPENSA / CANCELADA HOJE';
          statusConta = windowCheck.motivoCancelamento
            ? `MOTIVO: ${windowCheck.motivoCancelamento.toUpperCase()}`
            : 'AULA SUSPENSA NESTA DATA';
        } else if (windowCheck.status === 'BEFORE_WINDOW') {
          customMsg = 'CHECK-IN AINDA NÃO LIBERADO';
          statusConta = `DISPONÍVEL A PARTIR DAS ${windowCheck.windowStartStr} (15 MIN ANTES)`;
        } else if (windowCheck.status === 'AFTER_WINDOW') {
          customMsg = 'CHECK-IN ENCERRADO PARA ESTA AULA';
          statusConta = `JANELA ENCERROU ÀS ${windowCheck.windowEndStr}`;
        }

        setScanResult({
          status: 'NOT_FOUND' as any,
          message: customMsg,
          details: {
            nome: resolvedHolderNome,
            tipo: 'ALUNO / ATLETA',
            cpf: maskCpf(resolvedHolderCpf),
            turma: resolvedTurma,
            professorResponsavel: resolvedProfessor,
            diaSemana: resolvedDiaSemana,
            faixaCargo: resolvedHolderPerfil,
            statusConta,
            horario: horarioStr,
            data: dataStr,
            foto: resolvedHolderFoto,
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
      // 2.2 Professional (Professor / Instrutor) Attendance Window Validation
      const userTipoStr = String(
        cred.userTipo ||
        userObj?.tipo ||
        (userObj as any)?.cargo ||
        (userObj as any)?.perfil ||
        verification.holderPerfilLabel ||
        ''
      ).toLowerCase();

      const isInstrutor = userTipoStr.includes('instrutor');
      const perfilLabel = isInstrutor ? 'Instrutor' : 'Professor';
      const tentativaTime = horarioStr.substring(0, 5);

      let profObj: any = null;
      try {
        const cachedProfs = JSON.parse(localStorage.getItem('arena_professores') || '[]');
        profObj = cachedProfs.find((p: any) =>
          String(p.usuarioId || p.id) === String(userObj?.id || cred.userId || cred.entityId) ||
          (p.nome && resolvedHolderNome && p.nome.toLowerCase() === resolvedHolderNome.toLowerCase())
        );
      } catch (e) {}

      const profWindowCheck = validateProfessorCheckinWindow(
        profObj || { id: String(userObj?.id || cred.userId || cred.entityId || ''), nome: resolvedHolderNome, usuarioId: String(userObj?.id || '') } as any,
        userObj,
        cachedSchedules,
        cachedTurmas,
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
              diaSemana: resolvedDiaSemana,
              statusConta: 'REGISTRO NÃO DISPONÍVEL',
              horario: tentativaTime,
              data: dataStr,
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
              diaSemana: resolvedDiaSemana,
              statusConta: 'REGISTRO ENCERRADO',
              horario: tentativaTime,
              data: dataStr,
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
              diaSemana: resolvedDiaSemana,
              statusConta: 'REGISTRO RECUSADO — SEM AULA HOJE',
              horario: tentativaTime,
              data: dataStr,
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

    // 3. Check Duplicate / Cooldown Protection
    const lastScanTime = lastScanMapRef.current[targetKey] || 0;
    const cooldownMs = settings.cooldownSeconds * 1000;
    const studentIdStr = String(cred.entityId || cred.userId || '');

    // Check confirmed or pending checkins in local storage
    let jaConfirmado: any = null;
    let jaPendente: any = null;
    let hasFalta: any = null;

    try {
      const allConfirmados = JSON.parse(localStorage.getItem('arena_checkinsConfirmados') || '[]');
      jaConfirmado = allConfirmados.find((c: any) =>
        (String(c.alunoId) === studentIdStr || String(c.userId) === studentIdStr || c.carteirinhaCode === rawCode) &&
        c.data === dataStr
      );

      const allPendentes = JSON.parse(localStorage.getItem('arena_checkinsPendentes') || '[]');
      jaPendente = allPendentes.find((c: any) =>
        (String(c.alunoId) === studentIdStr || String(c.userId) === studentIdStr || c.carteirinhaCode === rawCode) &&
        c.data === dataStr
      );

      const allProfCheckins = JSON.parse(localStorage.getItem('arena_professorCheckins') || '[]');
      const profCheckin = allProfCheckins.find((c: any) =>
        (String(c.usuarioId) === studentIdStr || String(c.id).includes(`chk-prof-${studentIdStr}`)) &&
        c.data === dataStr
      );
      if (profCheckin) {
        if (profCheckin.status === 'CONFIRMADO' || profCheckin.status === 'confirmada' || profCheckin.status === 'confirmado') jaConfirmado = profCheckin;
        else if (profCheckin.status === 'REJEITADO' || profCheckin.status === 'rejeitada' || profCheckin.status === 'rejeitado') hasFalta = profCheckin;
        else if (profCheckin.status === 'PENDENTE' || profCheckin.status === 'pendente') jaPendente = profCheckin;
      }

      const allPresencas = JSON.parse(localStorage.getItem(STORAGE_KEY_PRESENCAS) || '[]');
      const todayPresenca = allPresencas.find((p: any) =>
        (String(p.alunoId) === studentIdStr || String(p.userId) === studentIdStr || p.carteirinhaCode === rawCode) &&
        p.data === dataStr
      );

      if (todayPresenca) {
        if (todayPresenca.status === 'falta') hasFalta = todayPresenca;
        else if ((todayPresenca.status === 'confirmada' || todayPresenca.status === 'confirmado') && !jaConfirmado) jaConfirmado = todayPresenca;
        else if ((todayPresenca.status === 'pendente' || todayPresenca.status === 'aguardando') && !jaPendente) jaPendente = todayPresenca;
      }
    } catch (e) {}

    const isDuplicate = (nowMs - lastScanTime < cooldownMs) || !!jaConfirmado || !!jaPendente || !!hasFalta;

    if (isDuplicate) {
      if (settings.soundEnabled) playAudioFeedback('warning');

      let duplicateType: 'pendente' | 'confirmada' | 'falta' | 'cooldown' = 'cooldown';
      let originalTime = horarioStr;
      let originalDate = dataStr;

      if (hasFalta) {
        duplicateType = 'falta';
        originalTime = formatOriginalDateTime(hasFalta.dataHora, hasFalta.horario);
        originalDate = hasFalta.data || dataStr;
      } else if (jaConfirmado) {
        duplicateType = 'confirmada';
        originalTime = formatOriginalDateTime(jaConfirmado.dataHora, jaConfirmado.horario);
        originalDate = jaConfirmado.data || dataStr;
      } else if (jaPendente) {
        duplicateType = 'pendente';
        originalTime = formatOriginalDateTime(jaPendente.dataHora, jaPendente.horario);
        originalDate = jaPendente.data || dataStr;
      }

      const isProfOrInstr = !isStudent || String(cred.userTipo || '').toLowerCase().includes('instrutor') || String(cred.userTipo || '').toLowerCase().includes('professor');
      const dupStatusText = isProfOrInstr
        ? (duplicateType === 'confirmada'
            ? 'PRESENÇA JÁ CONFIRMADA PELO ADMINISTRADOR'
            : (duplicateType === 'pendente' ? 'PRESENÇA JÁ REGISTRADA — AGUARDANDO APROVAÇÃO DO ADMINISTRADOR' : 'PRESENÇA JÁ REGISTRADA'))
        : (duplicateType === 'confirmada'
            ? 'PRESENÇA JÁ CONFIRMADA PELO PROFESSOR'
            : (duplicateType === 'pendente' ? 'PRESENÇA JÁ REGISTRADA — AGUARDANDO CONFIRMAÇÃO DO PROFESSOR' : 'PRESENÇA JÁ REGISTRADA'));

      setScanResult({
        status: 'DUPLICATE',
        message: 'A presença desta pessoa já foi registrada para hoje.',
        details: {
          nome: resolvedHolderNome,
          tipo: String(cred.userTipo || 'aluno').toUpperCase(),
          cpf: maskCpf(resolvedHolderCpf),
          turma: resolvedTurma,
          professorResponsavel: resolvedProfessor,
          diaSemana: resolvedDiaSemana,
          faixaCargo: resolvedHolderPerfil,
          statusConta: dupStatusText,
          horario: originalTime,
          data: originalDate,
          foto: resolvedHolderFoto,
          duplicateType,
        },
      });

      isProcessingScanRef.current = false;
      autoResetTimeoutRef.current = setTimeout(() => {
        setScanResult({ status: 'WAITING' });
        inputRef.current?.focus();
      }, settings.autoResetSeconds * 1000);
      return;
    }

    // 2.3 Geolocation Proximity Validation (trava de localização no navegador/app)
    try {
      const locations = await fetchActiveCheckinLocations();
      const activeLocations = (locations || []).filter((l) => l.ativo);
      if (activeLocations.length > 0) {
        let pos: GeolocationPosition;
        try {
          pos = await getCurrentUserPosition();
        } catch (geoErr: any) {
          if (settings.soundEnabled) playAudioFeedback('warning');
          setScanResult({
            status: 'NOT_FOUND' as any,
            message: 'LOCALIZAÇÃO NECESSÁRIA',
            details: {
              nome: resolvedHolderNome,
              tipo: String(cred.userTipo || 'aluno').toUpperCase(),
              cpf: maskCpf(resolvedHolderCpf),
              turma: resolvedTurma,
              professorResponsavel: resolvedProfessor,
              diaSemana: resolvedDiaSemana,
              faixaCargo: resolvedHolderPerfil,
              statusConta: 'Ative a permissão de localização no navegador para confirmar presença.',
              horario: horarioStr,
              data: dataStr,
              foto: resolvedHolderFoto,
            },
          });
          isProcessingScanRef.current = false;
          autoResetTimeoutRef.current = setTimeout(() => {
            setScanResult({ status: 'WAITING' });
            inputRef.current?.focus();
          }, settings.autoResetSeconds * 1000);
          return;
        }

        const proxCheck = validateLocationProximity(
          pos.coords.latitude,
          pos.coords.longitude,
          activeLocations
        );

        if (!proxCheck.allowed) {
          if (settings.soundEnabled) playAudioFeedback('warning');
          setScanResult({
            status: 'NOT_FOUND' as any,
            message: 'FORA DA ÁREA DA ACADEMIA',
            details: {
              nome: resolvedHolderNome,
              tipo: String(cred.userTipo || 'aluno').toUpperCase(),
              cpf: maskCpf(resolvedHolderCpf),
              turma: resolvedTurma,
              professorResponsavel: resolvedProfessor,
              diaSemana: resolvedDiaSemana,
              faixaCargo: resolvedHolderPerfil,
              statusConta: proxCheck.message || 'Você precisa estar no local para confirmar presença.',
              horario: horarioStr,
              data: dataStr,
              foto: resolvedHolderFoto,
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
    } catch (geoErr) {
      console.warn('Geolocation check bypassed on error:', geoErr);
    }

    // STATE 2: REGISTRANDO PRESENÇA...
    setScanResult({
      status: 'REGISTERING',
      message: 'REGISTRANDO PRESENÇA...',
      details: {
        nome: resolvedHolderNome,
        tipo: String(cred.userTipo || 'aluno').toUpperCase(),
        cpf: maskCpf(resolvedHolderCpf),
        faixaCargo: resolvedHolderPerfil,
        turma: resolvedTurma,
        professorResponsavel: resolvedProfessor,
        diaSemana: resolvedDiaSemana,
        statusConta: 'SALVANDO...',
        horario: horarioStr,
        data: dataStr,
        foto: resolvedHolderFoto,
      },
    });

    // 3. Create Attendance Record: All initial check-ins start as 'pendente'
    const targetInitialStatus = 'pendente';
    const profUserId = String(cred.userId || cred.entityId || 'prof');

    const validationMethodLabel = rawCode.toUpperCase().startsWith('ACBJJ') || rawCode.toUpperCase().startsWith('CARD') || rawCode.length >= 8
      ? 'Leitor Físico (Portaria)'
      : 'Código Manual';

    const newRecord: PresencaRecord = {
      id: isStudent ? `pres-${studentIdStr || nowMs}-${dataStr}` : `pres-prof-${profUserId}-${dataStr}`,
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
      professorResponsavel: resolvedProfessor,
      data: dataStr,
      horario: horarioStr,
      timestamp: nowMs,
      origem: 'leitor',
      status: targetInitialStatus,
      faixaCargo: resolvedHolderPerfil,
      turma: resolvedTurma,
    };

    try {
      // Send to Cloud SQL FIRST before showing success
      const savedRecord = await persistPresenca(newRecord);

      // If it's a student, also create canonical CheckinRequest in checkins table and update checkinsPendentes
      if (isStudent && (cred.entityId || cred.userId)) {
        const studentId = String(cred.entityId || cred.userId);
        const checkinId = `chk-aluno-${studentId}-${dataStr}`;
        const newCheckin = {
          id: checkinId,
          alunoId: Number(studentId),
          alunoNome: resolvedHolderNome,
          data: dataStr,
          dataHora: `${dataStr}T${horarioStr}`,
          status: 'pendente',
          tipoCheckin: 'aluno',
          turma: resolvedTurma || '',
          userId: String(cred.userId || studentId),
          origem: 'leitor',
          carteirinhaCode: cred.authCode || cred.credentialId || rawCode,
        };

        try {
          await fetch('/api/cloudsql/checkins/save', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...getAuthHeaders(),
            },
            body: JSON.stringify(newCheckin),
          });
        } catch (chkErr) {
          console.warn('Notice saving checkin in RegistroPresencaPane:', chkErr);
        }

        try {
          const curPending = JSON.parse(localStorage.getItem('arena_checkinsPendentes') || '[]');
          if (!curPending.some((c: any) => c.id === checkinId || (Number(c.alunoId) === Number(studentId) && c.data === dataStr))) {
            const updated = [...curPending, newCheckin];
            localStorage.setItem('arena_checkinsPendentes', JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('arena_firestore_sync', { detail: { key: 'checkinsPendentes', value: updated } }));
            window.dispatchEvent(new Event('storage'));
          }
        } catch (e) {}
      } else if (!isStudent) {
        // Professor or Instructor checkin local cache sync
        const profCheckinId = `chk-prof-${profUserId}-${dataStr}`;
        const newProfCheckin: ProfessorCheckinRecord = {
          id: profCheckinId,
          usuarioId: profUserId,
          nome: resolvedHolderNome,
          cargo: cred.userTipo || resolvedHolderPerfil || 'professor',
          data: dataStr,
          hora: horarioStr,
          timestamp: nowMs,
          status: 'PENDENTE',
          turma: resolvedTurma || 'Turma Regular',
          origem: 'leitor',
          carteirinhaCode: cred.authCode || cred.credentialId || rawCode,
          cpf: resolvedHolderCpf,
          tipoCheckin: cred.userTipo || 'professor',
        };

        try {
          const curProfCheckins = JSON.parse(localStorage.getItem('arena_professorCheckins') || '[]');
          if (!curProfCheckins.some((c: any) => c.id === profCheckinId || (String(c.usuarioId) === String(profUserId) && c.data === dataStr))) {
            const updated = [newProfCheckin, ...curProfCheckins];
            localStorage.setItem('arena_professorCheckins', JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('arena_firestore_sync', { detail: { key: 'professorCheckins', value: updated } }));
            window.dispatchEvent(new Event('storage'));
          }
        } catch (e) {}
      }

      // ONLY AFTER CLOUD SQL SUCCESS: Update cooldown timestamp
      lastScanMapRef.current[targetKey] = nowMs;

      if (settings.soundEnabled) playAudioFeedback('success');

      // STATE 3: PRESENÇA CONFIRMADA OU REGISTRO PENDENTE
      const isSavedPendente = savedRecord.status === 'pendente' || targetInitialStatus === 'pendente';
      const isProfOrInst = !isStudent || String(cred.userTipo || '').toLowerCase().includes('instrutor') || String(cred.userTipo || '').toLowerCase().includes('professor');

      setScanResult({
        status: 'SUCCESS',
        record: savedRecord,
        message: isSavedPendente ? 'REGISTRO DE PRESENÇA RECEBIDO' : 'PRESENÇA CONFIRMADA',
        details: {
          nome: savedRecord.nome || resolvedHolderNome,
          tipo: (savedRecord.tipo || cred.userTipo || (isStudent ? 'aluno' : 'professor')).toUpperCase(),
          cpf: maskCpf(savedRecord.cpf || resolvedHolderCpf),
          faixaCargo: savedRecord.faixaCargo || resolvedHolderPerfil,
          turma: resolvedTurma,
          professorResponsavel: resolvedProfessor,
          diaSemana: resolvedDiaSemana,
          isPendente: isSavedPendente,
          statusConta: isSavedPendente
            ? (isProfOrInst ? 'AGUARDANDO APROVAÇÃO DO ADMINISTRADOR' : 'AGUARDANDO CONFIRMAÇÃO DO PROFESSOR')
            : (isProfOrInst ? 'PRESENÇA HOMOLOGADA PELO ADMINISTRADOR' : 'PRESENÇA HOMOLOGADA'),
          horario: horarioStr,
          data: dataStr,
          foto: resolvedHolderFoto,
        },
      });
    } catch (err: any) {
      console.error('Erro ao salvar presença no Cloud SQL:', err);

      const errCode = err?.code;
      if (errCode === 'DUPLICATE_ATTENDANCE' || errCode === 'DUPLICATE_PENDING_ATTENDANCE') {
        if (settings.soundEnabled) playAudioFeedback('warning');
        const isDuplicatePending = errCode === 'DUPLICATE_PENDING_ATTENDANCE';
        const isConfirmed = !isDuplicatePending;
        const isProfOrInst = !isStudent || String(cred.userTipo || '').toLowerCase().includes('instrutor') || String(cred.userTipo || '').toLowerCase().includes('professor');

        setScanResult({
          status: 'DUPLICATE',
          message: isConfirmed ? 'PRESENÇA JÁ CONFIRMADA' : 'PRESENÇA JÁ REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || (isStudent ? 'aluno' : 'professor')).toUpperCase(),
            cpf: maskCpf(resolvedHolderCpf),
            faixaCargo: resolvedHolderPerfil,
            turma: resolvedTurma,
            professorResponsavel: resolvedProfessor,
            diaSemana: resolvedDiaSemana,
            statusConta: isProfOrInst
              ? (isConfirmed ? 'PRESENÇA JÁ CONFIRMADA PELO ADMINISTRADOR' : 'PRESENÇA JÁ REGISTRADA — AGUARDANDO APROVAÇÃO DO ADMINISTRADOR')
              : (isConfirmed ? 'PRESENÇA JÁ CONFIRMADA PELO PROFESSOR' : 'PRESENÇA JÁ REGISTRADA — AGUARDANDO CONFIRMAÇÃO DO PROFESSOR'),
            horario: horarioStr,
            data: dataStr,
            foto: resolvedHolderFoto,
            duplicateType: isConfirmed ? 'confirmada' : 'pendente',
          },
        });
      } else if (errCode === 'NO_CLASS_TODAY') {
        if (settings.soundEnabled) playAudioFeedback('warning');

        setScanResult({
          status: 'NO_CLASS',
          message: 'PRESENÇA NÃO REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || 'aluno').toUpperCase(),
            cpf: maskCpf(resolvedHolderCpf),
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'CARTEIRINHA VÁLIDA — SEM AULA HOJE',
            horario: horarioStr,
            data: dataStr,
            foto: resolvedHolderFoto,
            customSubMessage: 'Você não possui aula cadastrada para hoje.',
          },
        });
      } else if (errCode === 'CLASS_SCHEDULE_UNAVAILABLE') {
        if (settings.soundEnabled) playAudioFeedback('error');

        setScanResult({
          status: 'ERROR',
          message: 'PRESENÇA NÃO REGISTRADA',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || 'aluno').toUpperCase(),
            cpf: maskCpf(resolvedHolderCpf),
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'NÃO FOI POSSÍVEL VERIFICAR A AULA',
            horario: horarioStr,
            data: dataStr,
            foto: resolvedHolderFoto,
            customSubMessage: 'Não foi possível verificar a aula de hoje. Tente novamente.',
          },
        });
      } else {
        if (settings.soundEnabled) playAudioFeedback('error');

        setScanResult({
          status: 'ERROR',
          message: err.message || 'Não foi possível registrar a presença. Tente novamente.',
          details: {
            nome: resolvedHolderNome,
            tipo: String(cred.userTipo || 'aluno').toUpperCase(),
            cpf: maskCpf(resolvedHolderCpf),
            faixaCargo: resolvedHolderPerfil,
            statusConta: 'FALHA DE PROCESSAMENTO',
            horario: horarioStr,
            data: dataStr,
            foto: resolvedHolderFoto,
          },
        });
      }
    } finally {
      isProcessingScanRef.current = false;
      autoResetTimeoutRef.current = setTimeout(() => {
        setScanResult({ status: 'WAITING' });
        inputRef.current?.focus();
      }, settings.autoResetSeconds * 1000);
    }
  };

  // Handle Manual Attendance Submission (Admin Only)
  const handleConfirmManualAttendance = async () => {
    if (!selectedManualEntity || !isAdmin) return;

    const now = new Date();
    const nowMs = now.getTime();
    const spInfo = getSaoPauloDateInfo(now);
    const dataStr = spInfo.dateStr;
    const horarioStr = spInfo.timeStr;

    const manualRecord: PresencaRecord & { isAdminOverride?: boolean; overrideAdministrativo?: boolean } = {
      id: `pres-man-${nowMs}-${Math.random().toString(36).substring(2, 6)}`,
      userId: selectedManualEntity.userId || selectedManualEntity.id,
      uid: selectedManualEntity.uid,
      alunoId: selectedManualEntity.tipo === 'aluno' ? String(selectedManualEntity.id) : undefined,
      nome: selectedManualEntity.nome,
      tipo: selectedManualEntity.tipo,
      cpf: selectedManualEntity.cpf || '',
      carteirinhaCode: 'REGISTRO_MANUAL_ADMIN',
      data: dataStr,
      horario: horarioStr,
      timestamp: nowMs,
      origem: 'manual',
      status: 'confirmada',
      faixaCargo: selectedManualEntity.faixaCargo || selectedManualEntity.tipo,
      turma: selectedManualEntity.turma || '',
      isAdminOverride: true,
      overrideAdministrativo: true,
    };

    try {
      await persistPresenca(manualRecord);
      setManualSuccessMsg(`Presença de ${selectedManualEntity.nome} registrada com sucesso!`);
      setSelectedManualEntity(null);
      setManualUserSearch('');
      setTimeout(() => setManualSuccessMsg(null), 4000);
    } catch (e: any) {
      alert(`Erro ao registrar presença manual: ${e?.message || 'Falha de comunicação'}`);
    }
  };

  // Admin Deletion Handlers
  const handleOpenDeleteConfirm = (record: PresencaRecord) => {
    if (!isAdmin) return;
    setDeleteRecordError(null);
    setRecordToDelete(record);
  };

  const handleConfirmDelete = async () => {
    if (!recordToDelete || !isAdmin) return;

    const recordId = recordToDelete.id;
    setIsDeletingRecord(true);
    setDeleteRecordError(null);

    try {
      const res = await fetch(`/api/cloudsql/presencas/delete?id=${recordId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setPresencas((prev) => {
          const updated = prev.filter((p) => String(p.id) !== String(recordId));
          try {
            localStorage.setItem(STORAGE_KEY_PRESENCAS, JSON.stringify(updated));
          } catch (e) {}
          return updated;
        });

        // Also clean up from checkins storage if it was linked
        try {
          const rawConf = JSON.parse(localStorage.getItem('arena_checkinsConfirmados') || '[]');
          const updatedConf = rawConf.filter((c: any) => String(c.id) !== String(recordId) && `checkin_${c.id}` !== String(recordId));
          localStorage.setItem('arena_checkinsConfirmados', JSON.stringify(updatedConf));
        } catch (e) {}

        // Global synchronization event for all listeners and student area
        try {
          window.dispatchEvent(new Event('arena_firestore_sync'));
        } catch (e) {}

        setRecordToDelete(null);
      } else {
        const errMessage = data?.error || data?.message || 'Não foi possível excluir o registro no servidor.';
        setDeleteRecordError(errMessage);
      }
    } catch (err) {
      setDeleteRecordError('Erro de conexão ao tentar excluir registro.');
    } finally {
      setIsDeletingRecord(false);
    }
  };

  // Export CSV Handler
  const handleExportCsv = () => {
    if (!isAdmin || presencas.length === 0) return;

    const headers = ['ID', 'Nome', 'Tipo', 'CPF', 'Graduacao_Cargo', 'Data', 'Horario', 'Origem', 'Carteirinha'];
    const rows = presencas.map((p) => [
      p.id,
      `"${p.nome.replace(/"/g, '""')}"`,
      p.tipo,
      p.cpf ? `"${p.cpf}"` : '',
      `"${(p.faixaCargo || '').replace(/"/g, '""')}"`,
      p.data,
      p.horario,
      p.origem,
      p.carteirinhaCode || '',
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `arena_presencas_export_${getSaoPauloDateInfo().dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Metrics Calculations for Dashboard
  const metrics = useMemo(() => {
    const todayStr = getSaoPauloDateInfo().dateStr;
    const presencasHoje = presencas.filter((p) => p.data === todayStr);

    const totalHoje = presencasHoje.length;
    const alunosHoje = presencasHoje.filter((p) => p.tipo === 'aluno').length;
    const profsHoje = presencasHoje.filter((p) => p.tipo !== 'aluno').length;
    const ultimasCinco = presencas.slice(0, 5);

    return { totalHoje, alunosHoje, profsHoje, ultimasCinco };
  }, [presencas]);

  // Filtered Presencas for History Table
  const filteredPresencas = useMemo(() => {
    const spInfo = getSaoPauloDateInfo();
    const todayStr = spInfo.dateStr;
    const currentMonth = spInfo.month;
    const currentYear = spInfo.year;

    const [tYear, tMonth, tDay] = todayStr.split('-').map(Number);
    const d7 = new Date(tYear, tMonth - 1, tDay, 12, 0, 0);
    d7.setDate(d7.getDate() - 7);
    const sevenDaysAgoStr = getSaoPauloDateInfo(d7).dateStr;

    return presencas.filter((item) => {
      // 1. Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const matchNome = item.nome.toLowerCase().includes(term);
        const matchCpf = item.cpf && item.cpf.replace(/\D/g, '').includes(term.replace(/\D/g, ''));
        const matchCode = item.carteirinhaCode && item.carteirinhaCode.toLowerCase().includes(term);
        if (!matchNome && !matchCpf && !matchCode) return false;
      }

      // 2. Period filter
      if (filterPeriod === 'hoje') {
        if (item.data !== todayStr) return false;
      } else if (filterPeriod === 'semana') {
        if (item.data < sevenDaysAgoStr || item.data > todayStr) return false;
      } else if (filterPeriod === 'mes') {
        const itemMonth = parseInt(item.data.slice(5, 7), 10);
        const itemYear = parseInt(item.data.slice(0, 4), 10);
        if (itemMonth !== currentMonth || itemYear !== currentYear) return false;
      } else if (filterPeriod === 'custom') {
        if (customDateInicio && item.data < customDateInicio) return false;
        if (customDateFim && item.data > customDateFim) return false;
      }

      // 3. Tipo filter
      if (filterTipo !== 'todos') {
        if (item.tipo !== filterTipo) return false;
      }

      // 4. Status filter
      if (filterStatus !== 'todos') {
        if (item.status !== filterStatus) return false;
      }

      return true;
    });
  }, [presencas, searchTerm, filterPeriod, customDateInicio, customDateFim, filterTipo, filterStatus]);

  // Individual History Records for Modal
  const individualHistoryRecords = useMemo(() => {
    if (!selectedPersonHistory) return [];
    const { nome, cpf, carteirinhaCode, alunoId, userId } = selectedPersonHistory;
    const cpfClean = cpf ? cpf.replace(/\D/g, '') : '';

    return presencas
      .filter((p) => {
        if (alunoId && p.alunoId && String(p.alunoId) === String(alunoId)) return true;
        if (userId && p.userId && String(p.userId) === String(userId)) return true;
        if (carteirinhaCode && p.carteirinhaCode && p.carteirinhaCode === carteirinhaCode) return true;
        if (cpfClean && p.cpf && p.cpf.replace(/\D/g, '') === cpfClean) return true;
        if (p.nome.toLowerCase().trim() === nome.toLowerCase().trim()) return true;
        return false;
      })
      .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
  }, [presencas, selectedPersonHistory]);

  // Available Candidates for Manual Search
  const manualCandidates = useMemo(() => {
    if (!manualUserSearch.trim()) return [];
    const term = manualUserSearch.toLowerCase().trim();
    const list: {
      id: string | number;
      userId?: string | number;
      uid?: string;
      nome: string;
      tipo: string;
      cpf?: string;
      faixaCargo?: string;
      turma?: string;
      foto?: string;
    }[] = [];

    alunos.forEach((a) => {
      if (
        a.nome.toLowerCase().includes(term) ||
        (a.cpf && a.cpf.replace(/\D/g, '').includes(term.replace(/\D/g, ''))) ||
        (a.turma && a.turma.toLowerCase().includes(term))
      ) {
        list.push({
          id: a.id,
          userId: a.usuarioId || a.id,
          nome: a.nome,
          tipo: 'aluno',
          cpf: a.cpf,
          faixaCargo: a.faixa || 'Aluno',
          turma: a.turma || '',
          foto: a.fotoPerfil,
        });
      }
    });

    usuarios.forEach((u) => {
      if (
        u.nome.toLowerCase().includes(term) ||
        (u.cpf && u.cpf.replace(/\D/g, '').includes(term.replace(/\D/g, '')))
      ) {
        if (!list.some((existing) => String(existing.id) === String(u.id))) {
          list.push({
            id: u.id,
            userId: u.id,
            uid: String(u.id),
            nome: u.nome,
            tipo: u.tipo || 'usuario',
            cpf: u.cpf,
            faixaCargo: u.perfilLabel || u.faixa || u.tipo,
            foto: u.fotoPerfil,
          });
        }
      }
    });

    return list.slice(0, 10);
  }, [manualUserSearch, alunos, usuarios]);

  // ----------------------------------------------------------------------
  // NON-ADMIN RESTRICTED ACCESS SCREEN
  // ----------------------------------------------------------------------
  if (!isAdmin) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-8 sm:p-12 bg-[#121212] border-2 border-red-500/40 rounded-3xl text-center space-y-6 shadow-2xl animate-fade-in">
        <div className="w-20 h-20 mx-auto rounded-full bg-red-500/10 border-2 border-red-500 flex items-center justify-center text-red-500">
          <Shield className="w-10 h-10 animate-pulse" />
        </div>
        <div className="space-y-2">
          <span className="text-xs font-black uppercase tracking-widest text-red-400 bg-red-500/10 px-3.5 py-1 rounded-full border border-red-500/20">
            Acesso Exclusivo Administrativo
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-wider">
            ACESSO RESTRITO AO TERMINAL
          </h2>
          <p className="text-xs sm:text-sm text-neutral-300 max-w-lg mx-auto">
            O módulo de Registro de Presença, Controle do Terminal Kiosk e Dashboard de Frequência são de uso restrito do Administrador da Arena do Competidor.
          </p>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="px-8 py-3 bg-neutral-800 hover:bg-neutral-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer border border-neutral-700"
          >
            Voltar ao Painel
          </button>
        )}
      </div>
    );
  }

  // ----------------------------------------------------------------------
  // VISUAL TERMINAL LAYOUT EDITOR (ACTIVATED VIA "EDITAR LAYOUT")
  // ----------------------------------------------------------------------
  if (editingLayout) {
    return (
      <EditorTerminalPresenca
        onClose={() => setEditingLayout(false)}
      />
    );
  }

  // ----------------------------------------------------------------------
  // KIOSK OPERATIONAL TERMINAL OVERLAY (ACTIVATED VIA "ATIVAR TERMINAL")
  // ----------------------------------------------------------------------
  if (modoKiosk) {
    return (
      <div className="fixed inset-0 z-[99999] bg-[#0a0a0a] flex flex-col justify-between p-4 sm:p-8 select-none text-white overflow-y-auto font-sans animate-fade-in">
        {/* KIOSK HEADER */}
        <div className="flex flex-wrap items-center justify-between border-b border-neutral-800 pb-4 mb-4 gap-4">
          {/* LOGO & ACADEMY UNIT */}
          <div className="flex items-center gap-4">
            {logoConfig.imageUrl ? (
              <img src={logoConfig.imageUrl} alt="Logo" className="h-10 sm:h-14 object-contain" />
            ) : (
              <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-2xl bg-orange-600 flex items-center justify-center text-white font-black text-xl shadow-lg border border-orange-400 shrink-0">
                AC
              </div>
            )}
            <div>
              <h2 className="text-lg sm:text-2xl font-black tracking-wider text-white uppercase">
                ARENA DO COMPETIDOR
              </h2>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] sm:text-xs font-extrabold text-orange-400 uppercase tracking-widest bg-orange-500/10 px-2.5 py-0.5 rounded-full border border-orange-500/20 flex items-center gap-1">
                  <Building className="w-3 h-3 text-orange-400" />
                  <span>{settings.unitName}</span>
                </span>
                <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  ONLINE
                </span>
              </div>
            </div>
          </div>

          {/* REAL-TIME DIGITAL CLOCK */}
          <div className="text-center sm:text-right">
            <div className="text-3xl sm:text-5xl font-black font-mono text-orange-500 tracking-tight drop-shadow-[0_0_20px_rgba(249,115,22,0.35)]">
              {formattedClockTime}
            </div>
            <div className="text-[11px] sm:text-xs font-bold text-neutral-400 tracking-wider uppercase mt-0.5">
              {formattedClockDate}
            </div>
          </div>

          {/* DISCREET ADMIN CONTROLS: SAIR DO TERMINAL & TELA CHEIA */}
          <div className="flex items-center gap-2">
            <button
              onClick={toggleFullscreen}
              title="Tela Cheia"
              className="p-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-xl border border-neutral-800 text-xs font-bold transition cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                setModoKiosk(false);
                setActiveTab('dashboard');
              }}
              className="px-3.5 py-2.5 bg-neutral-900/90 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-xl border border-neutral-800 text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-2"
              title="Sair do Modo Terminal e Voltar ao Painel Administrativo"
            >
              <LogOut className="w-4 h-4 text-orange-500" />
              <span>SAIR DO TERMINAL</span>
            </button>
          </div>
        </div>

        {/* KIOSK MAIN CENTRAL DISPLAY */}
        <div className="flex-1 flex flex-col items-center justify-center max-w-4xl mx-auto w-full py-4 space-y-6">
          {/* STATE 1: AGUARDANDO LEITURA */}
          {scanResult.status === 'WAITING' && (
            <div className="bg-[#121212] border-2 border-orange-500/40 rounded-3xl p-8 sm:p-14 text-center space-y-6 shadow-[0_0_60px_rgba(249,115,22,0.15)] w-full relative overflow-hidden animate-fade-in">
              <div className="w-24 h-24 sm:w-32 sm:h-32 mx-auto rounded-full bg-neutral-900 border-4 border-orange-500/40 flex items-center justify-center text-orange-500 animate-pulse shadow-[0_0_40px_rgba(249,115,22,0.25)]">
                <ScanLine className="w-12 h-12 sm:w-16 sm:h-16" />
              </div>
              <div className="space-y-2">
                <h1 className="text-3xl sm:text-5xl font-black text-white uppercase tracking-widest">
                  AGUARDANDO LEITURA
                </h1>
                <p className="text-base sm:text-xl font-bold text-orange-400 uppercase tracking-wider">
                  APROXIME SUA CARTEIRINHA DO LEITOR
                </p>
              </div>
              <p className="text-xs sm:text-sm text-neutral-400 max-w-lg mx-auto">
                Passe o código de barras da carteirinha virtual no leitor ótico para registrar a entrada física. A confirmação e gravação no Neon PostgreSQL ocorrem em tempo real.
              </p>
            </div>
          )}

          {/* STATE 2: IDENTIFICANDO CARTEIRINHA... */}
          {scanResult.status === 'IDENTIFYING' && (
            <div className="bg-[#1c150a] border-2 border-amber-500 rounded-3xl p-10 sm:p-14 text-center space-y-6 shadow-[0_0_60px_rgba(245,158,11,0.25)] w-full animate-scale-in">
              <div className="w-20 h-20 sm:w-24 sm:h-24 mx-auto rounded-full bg-amber-500/20 border-4 border-amber-500 flex items-center justify-center text-amber-400">
                <Loader2 className="w-10 h-10 sm:w-12 sm:h-12 animate-spin" />
              </div>
              <div className="space-y-2">
                <span className="text-xs font-black uppercase tracking-widest text-amber-400 bg-amber-500/20 px-4 py-1.5 rounded-full border border-amber-500/40">
                  CÓDIGO DETECTADO
                </span>
                <h1 className="text-2xl sm:text-4xl font-black text-white uppercase tracking-wider">
                  IDENTIFICANDO CARTEIRINHA...
                </h1>
                <p className="text-sm text-neutral-300">Localizando cadastro no banco de dados...</p>
              </div>
            </div>
          )}

          {/* STATE 3: REGISTRANDO PRESENÇA... */}
          {scanResult.status === 'REGISTERING' && scanResult.details && (
            <div className="bg-[#0b241e] border-2 border-emerald-500 rounded-3xl p-10 sm:p-14 text-center space-y-6 shadow-[0_0_60px_rgba(16,185,129,0.25)] w-full animate-scale-in">
              <div className="w-20 h-20 sm:w-24 sm:h-24 mx-auto rounded-full bg-emerald-500/20 border-4 border-emerald-500 flex items-center justify-center text-emerald-400">
                <RefreshCw className="w-10 h-10 sm:w-12 sm:h-12 animate-spin" />
              </div>
              <div className="space-y-2">
                <span className="text-xs font-black uppercase tracking-widest text-emerald-400 bg-emerald-500/20 px-4 py-1.5 rounded-full border border-emerald-500/40">
                  CARTEIRINHA: {scanResult.details.nome}
                </span>
                <h1 className="text-2xl sm:text-4xl font-black text-white uppercase tracking-wider">
                  REGISTRANDO PRESENÇA...
                </h1>
                <p className="text-sm text-emerald-300 font-bold">Enviando confirmação ao Neon PostgreSQL...</p>
              </div>
            </div>
          )}

          {/* STATE 4: PRESENÇA CONFIRMADA OU REGISTRO PENDENTE */}
          {scanResult.status === 'SUCCESS' && scanResult.details && (
            <div className="border-4 rounded-3xl p-6 sm:p-10 text-center space-y-5 sm:space-y-6 shadow-[0_0_80px_rgba(16,185,129,0.35)] w-full animate-scale-in relative overflow-hidden bg-[#0d2217] border-emerald-500">
              <div className="absolute top-0 right-0 w-96 h-96 rounded-full blur-3xl pointer-events-none bg-emerald-500/10" />

              <div className="flex items-center justify-center gap-3 border-2 py-2.5 px-8 rounded-full w-max mx-auto shadow-xl bg-emerald-500/20 border-emerald-500 text-emerald-300">
                <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                <span className="font-black text-base sm:text-2xl uppercase tracking-widest">
                  {scanResult.details.isPendente ? 'REGISTRO DE PRESENÇA RECEBIDO' : 'PRESENÇA CONFIRMADA'}
                </span>
              </div>

              <div className="flex flex-col md:flex-row items-center justify-center gap-6 sm:gap-8 max-w-3xl mx-auto border p-6 sm:p-8 rounded-3xl shadow-2xl bg-[#122e1f]/90 border-emerald-500/40">
                {scanResult.details.foto ? (
                  <img
                    src={scanResult.details.foto}
                    alt={scanResult.details.nome}
                    className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl object-cover border-4 shadow-2xl shrink-0 border-emerald-400"
                  />
                ) : (
                  <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl border-4 flex items-center justify-center shrink-0 shadow-2xl bg-emerald-950 border-emerald-500/50 text-emerald-400">
                    <User className="w-16 h-16" />
                  </div>
                )}

                <div className="text-center md:text-left space-y-3 flex-1">
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                    <span className="text-xs font-black uppercase tracking-widest px-3.5 py-1 rounded-md border inline-block text-emerald-300 bg-emerald-500/20 border-emerald-500/40">
                      PERFIL: {scanResult.details.tipo}
                    </span>
                    {scanResult.details.faixaCargo && (
                      <span className="text-xs font-black uppercase tracking-widest text-neutral-300 bg-black/40 px-3 py-1 rounded-md border border-neutral-700">
                        {scanResult.details.faixaCargo}
                      </span>
                    )}
                  </div>

                  <h2 className="text-2xl sm:text-4xl font-black text-white uppercase tracking-tight leading-none">
                    {scanResult.details.nome}
                  </h2>

                  {/* Status Banner */}
                  <div className="py-0.5">
                    {scanResult.details.isPendente ? (
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-950/90 border border-emerald-500/60 text-emerald-200 text-xs font-black uppercase tracking-wider">
                        <Clock className="w-4 h-4 text-emerald-400" />
                        <span>{scanResult.details.statusConta || 'AGUARDANDO CONFIRMAÇÃO DO PROFESSOR'}</span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black uppercase tracking-wider">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span>{scanResult.details.statusConta || 'PRESENÇA CONFIRMADA'}</span>
                      </div>
                    )}
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-3 text-xs text-neutral-200 pt-3 border-t border-white/10">
                    <div>
                      <span className="text-neutral-400 block text-[11px] uppercase font-semibold">Turma:</span>
                      <span className="font-bold text-white text-sm truncate block">{scanResult.details.turma || 'Turma Regular'}</span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[11px] uppercase font-semibold">Professor / Instrutor:</span>
                      <span className="font-bold text-white text-sm truncate block">{scanResult.details.professorResponsavel || 'Prof. Responsável'}</span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[11px] uppercase font-semibold">CPF:</span>
                      <span className="font-mono font-bold text-neutral-300 text-sm">{scanResult.details.cpf}</span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[11px] uppercase font-semibold">Data:</span>
                      <span className="font-mono font-bold text-neutral-300 text-sm">{scanResult.details.data}</span>
                    </div>
                    <div className="col-span-2 pt-1">
                      <span className="text-neutral-400 block text-[11px] uppercase font-semibold">Horário do Registro:</span>
                      <span className="font-mono font-black text-base sm:text-lg text-emerald-400">
                        Registrado às {scanResult.details.horario}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className={`text-sm font-extrabold tracking-wider ${
                scanResult.details.isPendente ? 'text-amber-300' : 'text-emerald-300'
              }`}>
                {scanResult.details.isPendente
                  ? 'Registro efetuado com sucesso. Aguardando validação do professor.'
                  : 'Entrada registrada e confirmada com sucesso.'}
              </div>
            </div>
          )}

          {/* STATE 5: CARTEIRINHA NÃO ENCONTRADA */}
          {scanResult.status === 'NOT_FOUND' && (
            <div className="bg-[#290e0e] border-4 border-red-500 rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-[0_0_60px_rgba(239,68,68,0.3)] w-full animate-scale-in">
              <div className="flex items-center justify-center gap-3 bg-red-500/20 border-2 border-red-500 text-red-300 py-3 px-8 rounded-full w-max mx-auto shadow-xl">
                <XCircle className="w-8 h-8 text-red-400 animate-bounce" />
                <span className="font-black text-base sm:text-2xl uppercase tracking-widest">CARTEIRINHA NÃO ENCONTRADA</span>
              </div>
              <div className="max-w-xl mx-auto bg-[#361313] border border-red-500/40 p-6 sm:p-8 rounded-2xl space-y-3">
                <h3 className="text-xl sm:text-2xl font-black text-white uppercase">CÓDIGO INVÁLIDO OU NÃO CADASTRADO</h3>
                <p className="text-sm text-neutral-300">Não foi possível identificar esta carteirinha.</p>
              </div>
            </div>
          )}

          {/* STATE 5.1: BEFORE WINDOW */}
          {scanResult.status === 'BEFORE_WINDOW' && scanResult.details && (
            <div className="bg-[#2a1e0b] border-4 border-amber-500 rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-[0_0_60px_rgba(245,158,11,0.35)] w-full animate-scale-in">
              <div className="flex items-center justify-center gap-3 bg-amber-500/20 border-2 border-amber-500 text-amber-300 py-3 px-8 rounded-full w-max mx-auto shadow-xl">
                <Clock className="w-8 h-8 text-amber-400" />
                <span className="font-black text-base sm:text-2xl uppercase tracking-widest">
                  {scanResult.details.isProfessional ? 'REGISTRO NÃO DISPONÍVEL' : 'CHECK-IN AINDA NÃO LIBERADO'}
                </span>
              </div>

              {scanResult.details.isProfessional ? (
                <div className="max-w-xl mx-auto bg-[#38280f] border-2 border-amber-500/50 p-6 sm:p-7 rounded-2xl space-y-4 text-left shadow-2xl">
                  <div className="border-b border-amber-500/20 pb-3">
                    <span className="text-xs font-black uppercase tracking-widest text-amber-400 block">
                      {scanResult.details.perfilLabel || 'Professor'}:
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide mt-0.5">
                      {scanResult.details.nome}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-black/40 p-3.5 rounded-xl border border-amber-500/20 text-xs">
                    <div>
                      <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Aula:</span>
                      <span className="text-white font-mono font-bold text-sm">
                        {scanResult.details.aulaHorario || scanResult.details.windowInfo?.classTime || '---'}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Janela permitida:</span>
                      <span className="text-amber-300 font-mono font-bold text-xs">
                        {scanResult.details.janelaPermitida || `${scanResult.details.windowInfo?.windowStart || '---'} às ${scanResult.details.windowInfo?.windowEnd || '---'}`}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Tentativa:</span>
                      <span className="text-white font-mono font-bold text-sm">
                        {scanResult.details.tentativaHorario || scanResult.details.horario}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2">
                    <p className="text-sm font-extrabold text-amber-300 uppercase tracking-wide">
                      {scanResult.details.customSubMessage || 'O registro ainda não está disponível para esta aula.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="max-w-xl mx-auto bg-[#38280f] border border-amber-500/40 p-6 sm:p-8 rounded-2xl space-y-3">
                  <h3 className="text-xl sm:text-2xl font-black text-white uppercase">{scanResult.details.nome}</h3>
                  <p className="text-base sm:text-lg font-extrabold text-amber-400 uppercase">
                    {scanResult.details.customSubMessage || 'O registro de presença ainda não foi iniciado para esta aula.'}
                  </p>
                  <div className="text-xs text-neutral-400 font-mono pt-1">
                    Horário: {scanResult.details.horario} | Data: {scanResult.details.data}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STATE 5.2: AFTER WINDOW */}
          {scanResult.status === 'AFTER_WINDOW' && scanResult.details && (
            <div className="bg-[#2a0f0f] border-4 border-rose-500 rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-[0_0_60px_rgba(244,63,94,0.35)] w-full animate-scale-in">
              <div className="flex items-center justify-center gap-3 bg-rose-500/20 border-2 border-rose-500 text-rose-300 py-3 px-8 rounded-full w-max mx-auto shadow-xl">
                <AlertCircle className="w-8 h-8 text-rose-400" />
                <span className="font-black text-base sm:text-2xl uppercase tracking-widest">
                  {scanResult.details.isProfessional ? 'REGISTRO ENCERRADO' : 'CHECK-IN ENCERRADO'}
                </span>
              </div>

              {scanResult.details.isProfessional ? (
                <div className="max-w-xl mx-auto bg-[#381515] border-2 border-rose-500/50 p-6 sm:p-7 rounded-2xl space-y-4 text-left shadow-2xl">
                  <div className="border-b border-rose-500/20 pb-3">
                    <span className="text-xs font-black uppercase tracking-widest text-rose-400 block">
                      {scanResult.details.perfilLabel || 'Professor'}:
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide mt-0.5">
                      {scanResult.details.nome}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-black/40 p-3.5 rounded-xl border border-rose-500/20 text-xs">
                    <div>
                      <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Aula:</span>
                      <span className="text-white font-mono font-bold text-sm">
                        {scanResult.details.aulaHorario || scanResult.details.windowInfo?.classTime || '---'}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Janela permitida:</span>
                      <span className="text-rose-300 font-mono font-bold text-xs">
                        {scanResult.details.janelaPermitida || `${scanResult.details.windowInfo?.windowStart || '---'} às ${scanResult.details.windowInfo?.windowEnd || '---'}`}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">Tentativa:</span>
                      <span className="text-white font-mono font-bold text-sm">
                        {scanResult.details.tentativaHorario || scanResult.details.horario}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2">
                    <p className="text-sm font-extrabold text-rose-300 uppercase tracking-wide">
                      {scanResult.details.customSubMessage || 'O período de registro para esta aula foi encerrado.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="max-w-xl mx-auto bg-[#381515] border border-rose-500/40 p-6 sm:p-8 rounded-2xl space-y-3">
                  <h3 className="text-xl sm:text-2xl font-black text-white uppercase">{scanResult.details.nome}</h3>
                  <p className="text-base sm:text-lg font-extrabold text-rose-400 uppercase">
                    {scanResult.details.customSubMessage || 'O período de registro de presença para esta aula encerrou.'}
                  </p>
                  <div className="text-xs text-neutral-400 font-mono pt-1">
                    Horário: {scanResult.details.horario} | Data: {scanResult.details.data}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STATE 6: PRESENÇA NÃO REGISTRADA (SEM AULA HOJE) */}
          {scanResult.status === 'NO_CLASS' && scanResult.details && (
            <div className="bg-[#2a1e0b] border-4 border-amber-500 rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-[0_0_60px_rgba(245,158,11,0.35)] w-full animate-scale-in">
              <div className="flex items-center justify-center gap-3 bg-amber-500/20 border-2 border-amber-500 text-amber-300 py-3 px-8 rounded-full w-max mx-auto shadow-xl">
                <AlertCircle className="w-8 h-8 text-amber-400" />
                <span className="font-black text-base sm:text-2xl uppercase tracking-widest">
                  {scanResult.details.isProfessional ? 'REGISTRO RECUSADO — SEM AULA HOJE' : 'PRESENÇA NÃO REGISTRADA'}
                </span>
              </div>

              {scanResult.details.isProfessional ? (
                <div className="max-w-xl mx-auto bg-[#38280f] border-2 border-amber-500/50 p-6 sm:p-7 rounded-2xl space-y-4 text-left shadow-2xl">
                  <div className="border-b border-amber-500/20 pb-3">
                    <span className="text-xs font-black uppercase tracking-widest text-amber-400 block">
                      {scanResult.details.perfilLabel || 'Professor'}:
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide mt-0.5">
                      {scanResult.details.nome}
                    </h3>
                  </div>

                  <div className="space-y-2 py-1">
                    <p className="text-sm sm:text-base font-bold text-neutral-200 leading-relaxed">
                      Você não possui aula programada hoje.
                    </p>
                    <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
                      O registro de presença de professores só é permitido em dias de aula.
                    </p>
                  </div>

                  <div className="pt-3 border-t border-amber-500/20 flex items-center justify-between text-xs font-mono">
                    <span className="text-neutral-400 uppercase font-semibold">Tentativa:</span>
                    <span className="text-amber-300 font-bold font-mono">{scanResult.details.horario}</span>
                  </div>
                </div>
              ) : (
                <div className="max-w-xl mx-auto bg-[#38280f] border border-amber-500/40 p-6 sm:p-8 rounded-2xl space-y-3">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 font-black text-xs uppercase tracking-wider mb-1">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>CARTEIRINHA VÁLIDA</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-white uppercase">{scanResult.details.nome}</h3>
                  <p className="text-base sm:text-lg font-extrabold text-amber-400 uppercase">
                    {scanResult.details.customSubMessage || 'Você não possui aula cadastrada para hoje.'}
                  </p>
                  <div className="text-xs text-neutral-400 font-mono pt-1">
                    Horário: {scanResult.details.horario} | Data: {scanResult.details.data}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STATE 6B: PRESENÇA JÁ REGISTRADA */}
          {scanResult.status === 'DUPLICATE' && scanResult.details && (
            <div className="bg-[#2a1e0b] border-4 border-amber-500 rounded-3xl p-6 sm:p-10 text-center space-y-5 shadow-[0_0_60px_rgba(245,158,11,0.3)] w-full animate-scale-in">
              <div className="flex items-center justify-center gap-3 bg-amber-500/20 border-2 border-amber-500 text-amber-300 py-2.5 px-8 rounded-full w-max mx-auto shadow-xl">
                <AlertCircle className="w-7 h-7 text-amber-400" />
                <span className="font-black text-base sm:text-2xl uppercase tracking-widest">PRESENÇA JÁ REGISTRADA</span>
              </div>

              <p className="text-xs sm:text-sm text-neutral-300">
                Você já possui registro de presença para esta aula.
              </p>

              <div className="max-w-2xl mx-auto bg-[#38280f] border border-amber-500/40 p-5 sm:p-7 rounded-2xl space-y-4 text-left">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-500/20 pb-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 block">Titular</span>
                    <h3 className="text-xl sm:text-2xl font-black text-white uppercase">{scanResult.details.nome}</h3>
                  </div>
                  {scanResult.details.faixaCargo && (
                    <span className="text-xs text-amber-300 font-extrabold uppercase self-start sm:self-center bg-amber-500/10 px-2.5 py-1 rounded border border-amber-500/30">
                      {scanResult.details.faixaCargo}
                    </span>
                  )}
                </div>

                {/* Status Badge of the Duplicate */}
                <div className="py-0.5">
                  {scanResult.details.duplicateType === 'falta' ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-black uppercase tracking-wider">
                      <XCircle className="w-4 h-4 text-red-400" />
                      <span>REGISTRO EXISTENTE — FALTA LANÇADA PELO PROFESSOR</span>
                    </div>
                  ) : scanResult.details.duplicateType === 'confirmada' ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black uppercase tracking-wider">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>{scanResult.details.statusConta || 'PRESENÇA JÁ CONFIRMADA'}</span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-black uppercase tracking-wider">
                      <Clock className="w-4 h-4 text-amber-400" />
                      <span>{scanResult.details.statusConta || 'PRESENÇA JÁ REGISTRADA — AGUARDANDO CONFIRMAÇÃO DO PROFESSOR'}</span>
                    </div>
                  )}
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 gap-3 bg-black/40 p-4 rounded-xl border border-amber-500/20 text-xs">
                  <div>
                    <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">TURMA</span>
                    <span className="text-white font-semibold truncate block">{scanResult.details.turma || 'Turma Regular'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">PROFESSOR / INSTRUTOR</span>
                    <span className="text-white font-semibold truncate block">{scanResult.details.professorResponsavel || 'Prof. Responsável'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">DATA DO REGISTRO</span>
                    <span className="text-white font-mono font-semibold block">{scanResult.details.data}</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px] font-bold uppercase tracking-wider">HORÁRIO ORIGINAL</span>
                    <span className="text-amber-300 font-mono font-bold block">
                      Registrado hoje às {scanResult.details.horario}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STATE 7: ERRO AO REGISTRAR PRESENÇA */}
          {scanResult.status === 'ERROR' && (
            <div className="bg-[#2c0b0b] border-4 border-red-600 rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-[0_0_60px_rgba(220,38,38,0.35)] w-full animate-scale-in">
              <div className="flex items-center justify-center gap-3 bg-red-600/20 border-2 border-red-500 text-red-300 py-3 px-8 rounded-full w-max mx-auto shadow-xl">
                <XCircle className="w-8 h-8 text-red-400" />
                <span className="font-black text-base sm:text-2xl uppercase tracking-widest">ERRO AO REGISTRAR PRESENÇA</span>
              </div>
              <div className="max-w-xl mx-auto bg-[#3d1010] border border-red-500/40 p-6 sm:p-8 rounded-2xl space-y-3">
                <h3 className="text-lg sm:text-xl font-black text-red-300 uppercase">FALHA DE COMUNICAÇÃO</h3>
                <p className="text-sm text-neutral-300">Não foi possível registrar a presença. Tente novamente.</p>
              </div>
            </div>
          )}

          {/* HID BARCODE INPUT FIELD FORM (Maintains Focus Continuously) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleProcessScan();
            }}
            className="w-full max-w-2xl pt-2"
          >
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onBlur={handleInputBlur}
                placeholder="Aguardando leitor HID (código + ENTER)..."
                className="w-full bg-[#141414] border-2 border-orange-500/60 focus:border-orange-400 text-white font-mono text-center text-base sm:text-xl py-4 rounded-2xl outline-none shadow-2xl tracking-wider transition placeholder:text-neutral-600"
                autoFocus
              />
              <ScanLine className="w-6 h-6 text-orange-500 absolute left-4 top-1/2 -translate-y-1/2 animate-pulse" />
            </div>
          </form>
        </div>

        {/* KIOSK FOOTER */}
        <div className="border-t border-neutral-900 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>TERMINAL OPERACIONAL DA RECEPÇÃO — FOCO AUTOMÁTICO ATIVO</span>
          </div>
          <div>
            <span>NEON SYNC OK</span>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------------------
  // ADMINISTRATIVE DASHBOARD VIEW (WHEN KIOSK IS OFF)
  // ----------------------------------------------------------------------
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-fade-in text-left">
      {/* MODULE HEADER BAR */}
      <div className="bg-[#121212] border border-neutral-800 rounded-3xl p-6 shadow-2xl relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-bl from-orange-500/10 via-amber-500/5 to-transparent rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center gap-4 z-10">
          {logoConfig.imageUrl ? (
            <img src={logoConfig.imageUrl} alt="Logo Oficial" className="h-12 w-auto object-contain shrink-0" />
          ) : (
            <div className="p-3.5 bg-gradient-to-br from-orange-500 to-amber-600 rounded-2xl text-white shadow-lg shadow-orange-500/20 shrink-0">
              <ScanLine className="w-8 h-8" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-500/10 px-2.5 py-0.5 rounded-full border border-orange-500/20">
                Portaria & Controle de Acesso
              </span>
              <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                Neon PostgreSQL Conectado
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wider mt-1">
              REGISTRO DE PRESENÇA
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              Gestão administrativa de acessos e ativação do Terminal de Entrada da Recepção
            </p>
          </div>
        </div>

        {/* PROMINENT "ATIVAR TERMINAL" BUTTON & TOP CONTROLS */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 z-10 w-full md:w-auto">
          <div className="grid grid-cols-2 sm:flex sm:flex-row gap-2 w-full sm:w-auto">
            <button
              onClick={handleOpenTerminalWindow}
              className="w-full sm:w-auto justify-center px-4 py-3 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-black font-black text-xs uppercase tracking-wider rounded-2xl shadow-xl shadow-orange-500/25 flex items-center gap-2 transition transform hover:scale-105 cursor-pointer border-2 border-orange-400"
              title="Abrir a Janela Operacional Independente do Terminal de Portaria"
            >
              <Monitor className="w-4.5 h-4.5 text-black shrink-0" />
              <span className="truncate">ATIVAR TERMINAL</span>
            </button>

            <button
              onClick={() => setEditingLayout(true)}
              className="w-full sm:w-auto justify-center px-3.5 py-3 bg-neutral-900 hover:bg-neutral-800 text-orange-400 border border-orange-500/40 font-extrabold text-xs uppercase tracking-wider rounded-2xl flex items-center gap-2 transition cursor-pointer shadow-lg"
              title="Abrir o Editor Visual de Layout do Terminal de Presença"
            >
              <Layout className="w-4 h-4 text-orange-500 shrink-0" />
              <span className="truncate">EDITAR LAYOUT</span>
            </button>
          </div>

          <div className="h-8 w-px bg-neutral-800 hidden sm:block" />

          <div className="grid grid-cols-3 sm:flex sm:flex-row items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full sm:w-auto justify-center px-3 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-neutral-800 text-orange-400 border border-orange-500/40 shadow-md'
                  : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800'
              }`}
            >
              <BarChart2 className="w-4 h-4 shrink-0" />
              <span className="truncate">Dashboard</span>
            </button>

            <button
              onClick={() => setActiveTab('historico')}
              className={`w-full sm:w-auto justify-center px-3 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'historico'
                  ? 'bg-neutral-800 text-orange-400 border border-orange-500/40 shadow-md'
                  : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span className="truncate">Histórico</span>
            </button>

            <button
              onClick={() => setActiveTab('manual')}
              className={`w-full sm:w-auto justify-center px-3 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'manual'
                  ? 'bg-neutral-800 text-amber-400 border border-amber-500/40 shadow-md'
                  : 'bg-neutral-900 hover:bg-neutral-800 text-amber-400 border border-amber-500/30'
              }`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="truncate">Manual</span>
            </button>
          </div>

          <div className="flex items-center gap-2 justify-end sm:justify-start">
            <button
              onClick={() => setShowSettingsModal(true)}
              title="Configurações do Terminal"
              className="p-2.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-white rounded-xl transition cursor-pointer flex-1 sm:flex-initial flex items-center justify-center"
            >
              <Settings className="w-4 h-4" />
            </button>

            {onClose && (
              <button
                onClick={onClose}
                className="p-2.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-white rounded-xl transition cursor-pointer flex-1 sm:flex-initial flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 1. DASHBOARD VIEW (ESTATÍSTICAS DA PORTARIA)                      */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6 animate-fade-in">
          {/* DASHBOARD TOP ACTIONS & TITLE */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#141414] border border-neutral-800 p-5 rounded-2xl shadow-lg">
            <div>
              <h2 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <BarChart2 className="w-5 h-5 text-orange-500" />
                <span>Indicadores de Frequência da Portaria</span>
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Resumo em tempo real dos acessos gravados no Neon PostgreSQL
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => fetchPresencasFromCloudSql(true)}
                disabled={isRefreshing}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 text-orange-500 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>ATUALIZAR</span>
              </button>
            </div>
          </div>

          {refreshError && (
            <div className="bg-red-500/10 border border-red-500/30 p-3 rounded-xl text-red-400 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{refreshError}</span>
            </div>
          )}

          {/* METRICS CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#141414] border border-neutral-800 p-6 rounded-2xl space-y-2 relative overflow-hidden shadow-lg">
              <div className="flex items-center justify-between text-neutral-400">
                <span className="text-xs font-black uppercase tracking-wider">Acessos Hoje</span>
                <Users className="w-5 h-5 text-orange-500" />
              </div>
              <div className="text-3xl font-black text-white font-mono">{metrics.totalHoje}</div>
              <div className="text-[10px] text-neutral-500 uppercase font-semibold">Total de presenças hoje no Neon PostgreSQL</div>
            </div>

            <div className="bg-[#141414] border border-neutral-800 p-6 rounded-2xl space-y-2 relative overflow-hidden shadow-lg">
              <div className="flex items-center justify-between text-neutral-400">
                <span className="text-xs font-black uppercase tracking-wider">Alunos Registrados</span>
                <Award className="w-5 h-5 text-emerald-500" />
              </div>
              <div className="text-3xl font-black text-emerald-400 font-mono">{metrics.alunosHoje}</div>
              <div className="text-[10px] text-neutral-500 uppercase font-semibold">Acessos de alunos na data atual</div>
            </div>

            <div className="bg-[#141414] border border-neutral-800 p-6 rounded-2xl space-y-2 relative overflow-hidden shadow-lg">
              <div className="flex items-center justify-between text-neutral-400">
                <span className="text-xs font-black uppercase tracking-wider">Professores / Equipe</span>
                <ShieldCheck className="w-5 h-5 text-blue-500" />
              </div>
              <div className="text-3xl font-black text-blue-400 font-mono">{metrics.profsHoje}</div>
              <div className="text-[10px] text-neutral-500 uppercase font-semibold">Professores e administradores hoje</div>
            </div>
          </div>

          {/* RECENT ACCESSES TABLE */}
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-4">
              <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-4 h-4 text-orange-500" />
                <span>Últimas Presenças Registradas em Tempo Real</span>
              </h3>
              <button
                onClick={() => setActiveTab('historico')}
                className="text-xs font-bold text-orange-400 hover:text-orange-300 flex items-center gap-1 cursor-pointer"
              >
                <span>Ver Histórico Completo</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-neutral-850">
              {metrics.ultimasCinco.map((p) => (
                <div key={p.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-neutral-900/40 px-2 rounded-xl transition">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400 font-black text-sm uppercase">
                      {p.nome.charAt(0)}
                    </div>
                    <div>
                      <div className="text-sm font-black text-white uppercase tracking-wide">{p.nome}</div>
                      <div className="text-[11px] text-neutral-400 flex items-center gap-2">
                        <span className="uppercase text-orange-400 font-bold">{p.tipo}</span>
                        <span>•</span>
                        <span>CPF: {maskCpf(p.cpf)}</span>
                        {p.faixaCargo && (
                          <>
                            <span>•</span>
                            <span className="text-amber-400">{p.faixaCargo}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs font-mono font-bold text-emerald-400">{p.horario}</div>
                    <div className="text-[10px] text-neutral-500 font-mono">{p.data}</div>
                  </div>
                </div>
              ))}

              {metrics.ultimasCinco.length === 0 && (
                <div className="py-12 text-center text-neutral-500 text-xs font-bold">
                  Nenhum registro de presença encontrado hoje no Neon PostgreSQL.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 2. HISTÓRICO VIEW (TABELA COMPLETA COM FILTROS, BUSCA E EXCLUSÃO) */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'historico' && (
        <div className="space-y-6 animate-fade-in">
          {/* SEARCH AND FILTERS BAR */}
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-5 space-y-4 shadow-xl">
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por nome, CPF ou código da carteirinha..."
                  className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs pl-10 pr-4 py-2.5 rounded-xl outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-row items-center gap-2 w-full md:w-auto">
                <button
                  onClick={handleExportCsv}
                  disabled={presencas.length === 0}
                  className="w-full sm:w-auto justify-center px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-600/20"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span className="truncate">EXPORTAR CSV</span>
                </button>

                <button
                  onClick={() => fetchPresencasFromCloudSql(true)}
                  disabled={isRefreshing}
                  className="w-full sm:w-auto justify-center px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 text-orange-500 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span className="truncate">ATUALIZAR</span>
                </button>
              </div>
            </div>

            {/* FILTER DROPDOWNS */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-neutral-850">
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Período:</label>
                <select
                  value={filterPeriod}
                  onChange={(e: any) => setFilterPeriod(e.target.value)}
                  className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs p-2 rounded-xl outline-none focus:border-orange-500"
                >
                  <option value="hoje">Hoje</option>
                  <option value="semana">Últimos 7 dias</option>
                  <option value="mes">Este Mês</option>
                  <option value="todos">Todo o Histórico</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Perfil / Tipo:</label>
                <select
                  value={filterTipo}
                  onChange={(e) => setFilterTipo(e.target.value)}
                  className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs p-2 rounded-xl outline-none focus:border-orange-500"
                >
                  <option value="todos">Todos os Perfis</option>
                  <option value="aluno">Alunos</option>
                  <option value="professor">Professores</option>
                  <option value="instrutor">Instrutores</option>
                  <option value="admin">Administradores</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Origem do Registro:</label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs p-2 rounded-xl outline-none focus:border-orange-500"
                >
                  <option value="todos">Todas as Origens</option>
                  <option value="confirmada">Confirmada</option>
                </select>
              </div>
            </div>
          </div>

          {/* HISTORICAL TABLE */}
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-neutral-850 flex items-center justify-between text-xs font-bold text-neutral-400">
              <span>Registros Encontrados: {filteredPresencas.length}</span>
              <span>Servidor: Neon PostgreSQL</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#0e0e0e] text-[10px] font-black uppercase text-neutral-400 border-b border-neutral-850 tracking-wider">
                    <th className="p-4">Nome / Atleta</th>
                    <th className="p-4">Perfil</th>
                    <th className="p-4">Graduação / Cargo</th>
                    <th className="p-4">CPF</th>
                    <th className="p-4">Data & Horário</th>
                    <th className="p-4">Origem</th>
                    <th className="p-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-850 text-xs text-neutral-200">
                  {filteredPresencas.map((item) => (
                    <tr
                      key={item.id}
                      className={`transition ${
                        recordToDelete?.id === item.id
                          ? 'bg-red-950/40 border-l-4 border-red-500'
                          : 'hover:bg-neutral-900/60'
                      }`}
                    >
                      <td className="p-4 font-bold text-white uppercase">
                        <button
                          onClick={() => setSelectedPersonHistory({
                            nome: item.nome,
                            cpf: item.cpf,
                            carteirinhaCode: item.carteirinhaCode,
                            alunoId: item.alunoId !== undefined && item.alunoId !== null ? String(item.alunoId) : undefined,
                            userId: item.userId !== undefined && item.userId !== null ? String(item.userId) : undefined,
                          })}
                          className="hover:text-orange-400 cursor-pointer text-left transition underline decoration-orange-500/30 underline-offset-4"
                        >
                          {item.nome}
                        </button>
                      </td>
                      <td className="p-4">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-orange-500/10 text-orange-400 border border-orange-500/20">
                          {item.tipo}
                        </span>
                      </td>
                      <td className="p-4 text-amber-400 font-semibold">{item.faixaCargo || '---'}</td>
                      <td className="p-4 font-mono text-neutral-400">{maskCpf(item.cpf)}</td>
                      <td className="p-4 font-mono">
                        <span className="text-white font-bold">{item.data}</span>
                        <span className="text-emerald-400 font-bold ml-2">{item.horario}</span>
                      </td>
                      <td className="p-4 uppercase text-[10px] font-bold text-neutral-400">{item.origem}</td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setSelectedRecordDetails(item)}
                            title="Ver detalhes da presença"
                            className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-lg border border-neutral-800 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenDeleteConfirm(item)}
                            title="Excluir registro do Neon PostgreSQL"
                            className={`p-1.5 rounded-lg border transition cursor-pointer ${
                              recordToDelete?.id === item.id
                                ? 'bg-red-600 text-white border-red-500 shadow-md shadow-red-950/60'
                                : 'bg-red-950/40 hover:bg-red-900/60 text-red-400 border-red-500/30'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredPresencas.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-neutral-500 text-xs font-bold">
                        Nenhum registro de presença atende aos filtros selecionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 3. REGISTRAR MANUAL VIEW (EXCLUSIVO ADMINISTRATIVO)               */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'manual' && (
        <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-6 space-y-6 shadow-xl max-w-2xl mx-auto animate-fade-in">
          <div className="border-b border-neutral-850 pb-4">
            <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
              <Plus className="w-5 h-5 text-amber-500" />
              <span>Registrar Presença Manualmente</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-1">
              Localize o aluno ou professor pelo nome ou CPF para lançar presença manual diretamente no Neon PostgreSQL.
            </p>
          </div>

          {manualSuccessMsg && (
            <div className="bg-emerald-500/10 border border-emerald-500/40 p-4 rounded-xl text-emerald-400 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{manualSuccessMsg}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-xs font-bold text-neutral-300 block uppercase">Buscar Pessoa:</label>
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualUserSearch}
                onChange={(e) => setManualUserSearch(e.target.value)}
                placeholder="Digite o nome ou CPF para pesquisar..."
                className="w-full bg-[#0a0a0a] border border-neutral-800 text-white text-xs pl-10 pr-4 py-3 rounded-xl outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* CANDIDATES LIST */}
          {manualCandidates.length > 0 && !selectedManualEntity && (
            <div className="border border-neutral-800 rounded-xl overflow-hidden divide-y divide-neutral-850 bg-[#0c0c0c]">
              {manualCandidates.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelectedManualEntity(c)}
                  className="p-3.5 hover:bg-neutral-850 flex items-center justify-between cursor-pointer transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-neutral-800 flex items-center justify-center text-amber-400 font-bold text-xs">
                      {c.nome.charAt(0)}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white uppercase">{c.nome}</div>
                      <div className="text-[10px] text-neutral-500">
                        {c.tipo.toUpperCase()} | {c.faixaCargo || 'Geral'} | CPF: {maskCpf(c.cpf)}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-600" />
                </div>
              ))}
            </div>
          )}

          {/* SELECTED ENTITY PREVIEW & CONFIRMATION */}
          {selectedManualEntity && (
            <div className="bg-[#1a1710] border border-amber-500/40 p-5 rounded-2xl space-y-4">
              <div className="text-xs font-black text-amber-400 uppercase tracking-wider">
                CONFIRMAÇÃO DE REGISTRO MANUAL:
              </div>

              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-lg">
                  {selectedManualEntity.nome.charAt(0)}
                </div>
                <div>
                  <h4 className="text-sm font-black text-white uppercase">{selectedManualEntity.nome}</h4>
                  <p className="text-xs text-neutral-300 font-semibold">
                    Perfil: {selectedManualEntity.tipo.toUpperCase()} — {selectedManualEntity.faixaCargo}
                  </p>
                  <p className="text-[10px] text-neutral-400 font-mono">
                    CPF: {maskCpf(selectedManualEntity.cpf)}
                  </p>
                </div>
              </div>

              <button
                onClick={handleConfirmManualAttendance}
                className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-black font-extrabold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>CONFIRMAR PRESENÇA MANUAL AGORA</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* RECORD DETAILS MODAL                                              */}
      {/* ------------------------------------------------------------------ */}
      {selectedRecordDetails && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-2xl relative text-left">
            <button
              onClick={() => setSelectedRecordDetails(null)}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white bg-neutral-900 rounded-xl cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="border-b border-neutral-850 pb-4">
              <span className="text-[10px] font-black uppercase text-orange-400 tracking-widest bg-orange-500/10 px-2.5 py-0.5 rounded-full border border-orange-500/20">
                Ficha do Registro de Presença
              </span>
              <h3 className="text-xl font-black text-white uppercase tracking-wider mt-2">
                {selectedRecordDetails.nome}
              </h3>
            </div>

            <div className="space-y-3 text-xs text-neutral-300">
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">ID do Registro:</span>
                <span className="font-mono font-bold text-white">{selectedRecordDetails.id}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">Data & Horário:</span>
                <span className="font-mono font-bold text-emerald-400">
                  {selectedRecordDetails.data} às {selectedRecordDetails.horario}
                </span>
              </div>
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">Perfil:</span>
                <span className="font-bold text-white uppercase">{selectedRecordDetails.tipo}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">Faixa / Cargo:</span>
                <span className="font-bold text-amber-400">{selectedRecordDetails.faixaCargo || 'N/A'}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">CPF:</span>
                <span className="font-mono text-white">{maskCpf(selectedRecordDetails.cpf)}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">Código Utilizado:</span>
                <span className="font-mono text-orange-400 font-bold">{selectedRecordDetails.carteirinhaCode}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">Origem do Registro:</span>
                <span className="uppercase font-black text-blue-400">{selectedRecordDetails.origem}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-850 pb-2">
                <span className="text-neutral-500">Status:</span>
                <span className="font-black text-emerald-400 uppercase">{selectedRecordDetails.status}</span>
              </div>
            </div>

            <button
              onClick={() => setSelectedRecordDetails(null)}
              className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer"
            >
              Fechar Detalhes
            </button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* DELETE RECORD CONFIRMATION MODAL / POPOVER                         */}
      {/* ------------------------------------------------------------------ */}
      {recordToDelete && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border-2 border-red-500/50 rounded-2xl p-6 max-w-md w-full space-y-5 shadow-[0_0_60px_rgba(239,68,68,0.3)] relative text-left animate-scale-in">
            <button
              onClick={() => {
                if (!isDeletingRecord) setRecordToDelete(null);
              }}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white bg-neutral-900 rounded-xl transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 border-b border-neutral-850 pb-4">
              <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-500 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="pr-6">
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  EXCLUIR REGISTRO?
                </h3>
                <p className="text-[11px] text-red-400 font-bold uppercase tracking-wide">
                  Confirmação de Exclusão do Neon PostgreSQL
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs sm:text-sm text-neutral-300 font-medium leading-relaxed">
                Tem certeza que deseja excluir esta presença do Neon PostgreSQL?
              </p>

              <div className="bg-[#0a0a0a] border border-neutral-800 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 font-bold uppercase text-[10px]">Atleta / Nome:</span>
                  <span className="font-black text-white uppercase">{recordToDelete.nome}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 font-bold uppercase text-[10px]">Data & Horário:</span>
                  <span className="font-mono text-amber-400 font-bold">
                    {recordToDelete.data} às {recordToDelete.horario}
                  </span>
                </div>
                {recordToDelete.cpf && (
                  <div className="flex justify-between items-center">
                    <span className="text-neutral-500 font-bold uppercase text-[10px]">CPF:</span>
                    <span className="font-mono text-neutral-300">{maskCpf(recordToDelete.cpf)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 font-bold uppercase text-[10px]">Origem:</span>
                  <span className="font-bold text-blue-400 uppercase">{recordToDelete.origem}</span>
                </div>
              </div>

              {deleteRecordError && (
                <div className="p-3 bg-red-950/80 border border-red-500/50 rounded-xl text-xs text-red-200 font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{deleteRecordError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => {
                  if (!isDeletingRecord) setRecordToDelete(null);
                }}
                disabled={isDeletingRecord}
                className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 text-xs font-bold uppercase tracking-wider rounded-xl border border-neutral-800 transition cursor-pointer"
              >
                CANCELAR
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeletingRecord}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-950/60 transition cursor-pointer flex items-center gap-2"
              >
                {isDeletingRecord ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>EXCLUINDO...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>EXCLUIR</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* INDIVIDUAL PERSON HISTORY MODAL                                   */}
      {/* ------------------------------------------------------------------ */}
      {selectedPersonHistory && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-5 shadow-2xl relative text-left max-h-[85vh] flex flex-col">
            <button
              onClick={() => setSelectedPersonHistory(null)}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white bg-neutral-900 rounded-xl cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="border-b border-neutral-850 pb-4">
              <span className="text-[10px] font-black uppercase text-orange-400 tracking-widest bg-orange-500/10 px-2.5 py-0.5 rounded-full border border-orange-500/20 flex items-center gap-1.5 w-max">
                <History className="w-3 h-3" />
                <span>Histórico Individual de Frequência</span>
              </span>
              <h3 className="text-xl font-black text-white uppercase tracking-wider mt-2">
                {selectedPersonHistory.nome}
              </h3>
              <div className="flex items-center gap-3 text-xs text-neutral-400 mt-1 font-mono">
                <span>CPF: {maskCpf(selectedPersonHistory.cpf)}</span>
                <span>•</span>
                <span className="text-emerald-400 font-bold">{individualHistoryRecords.length} presença(s) no total</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 divide-y divide-neutral-850">
              {individualHistoryRecords.map((rec) => (
                <div key={rec.id} className="pt-2.5 first:pt-0 flex items-center justify-between text-xs">
                  <div className="space-y-0.5">
                    <div className="font-mono font-bold text-white flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-neutral-500" />
                      <span>{rec.data}</span>
                      <span className="text-orange-400">às {rec.horario}</span>
                    </div>
                    <div className="text-[10px] text-neutral-500 uppercase flex items-center gap-2">
                      <span>Origem: <strong className="text-neutral-300">{rec.origem}</strong></span>
                      {rec.carteirinhaCode && (
                        <>
                          <span>•</span>
                          <span>Código: <strong className="text-neutral-400">{rec.carteirinhaCode}</strong></span>
                        </>
                      )}
                    </div>
                  </div>

                  <span className="px-2.5 py-0.5 text-[10px] font-black uppercase rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {rec.status}
                  </span>
                </div>
              ))}

              {individualHistoryRecords.length === 0 && (
                <div className="p-8 text-center text-neutral-500 text-xs">
                  Nenhum registro de presença encontrado para esta pessoa.
                </div>
              )}
            </div>

            <button
              onClick={() => setSelectedPersonHistory(null)}
              className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer mt-2"
            >
              Fechar Histórico
            </button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* SETTINGS MODAL                                                    */}
      {/* ------------------------------------------------------------------ */}
      {showSettingsModal && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-2xl relative text-left">
            <button
              onClick={() => setShowSettingsModal(false)}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white bg-neutral-900 rounded-xl cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="border-b border-neutral-850 pb-3">
              <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Settings className="w-5 h-5 text-orange-500" />
                <span>Configurações do Terminal de Portaria</span>
              </h3>
            </div>

            <div className="space-y-4">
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
            </div>

            <button
              onClick={() => setShowSettingsModal(false)}
              className="w-full py-3 bg-orange-500 hover:bg-orange-600 text-black font-extrabold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer"
            >
              Salvar & Voltar
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL / ALTERNATIVA SE O POPUP FOR BLOQUEADO PELO NAVEGADOR */}
      {showPopupBlockedModal && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] border border-orange-500/40 rounded-3xl p-6 sm:p-8 max-w-lg w-full text-center space-y-6 shadow-2xl relative animate-scale-in">
            <button
              onClick={() => setShowPopupBlockedModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-16 h-16 rounded-2xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center mx-auto text-orange-500">
              <Monitor className="w-8 h-8 animate-pulse" />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-black text-white uppercase tracking-wider">
                JANELA OPERACIONAL DO TERMINAL
              </h3>
              <p className="text-xs text-neutral-300 leading-relaxed">
                O seu navegador solicitou confirmação para abrir pop-ups. Clique no botão abaixo para abrir a janela independente do Terminal de Registro de Presença da Portaria.
              </p>
            </div>

            <div className="pt-2 flex flex-col gap-3">
              <a
                href={`${window.location.origin}${window.location.pathname}?mode=terminal`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowPopupBlockedModal(false)}
                className="w-full bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 text-black font-black text-xs uppercase tracking-wider py-4 rounded-xl shadow-lg flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Monitor className="w-5 h-5" />
                <span>🖥️ ABRIR JANELA DO TERMINAL AGORA</span>
              </a>

              <button
                onClick={() => setShowPopupBlockedModal(false)}
                className="w-full bg-neutral-900 hover:bg-neutral-800 text-neutral-400 py-3 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
