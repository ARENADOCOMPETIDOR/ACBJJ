import React, { useState } from 'react';
import { User, Student, UserRole, ClassUnit, OfficialContract, ContractAcceptanceRecord, isAdultPerson } from '../types';
import { Shield, UserPlus, Calendar, Mail, Lock, Phone, User as UserIcon, CalendarDays, Clipboard, Eye, EyeOff, KeyRound, Trophy, ArrowUp, Bot, FileText, CheckCircle2, ShieldCheck, Printer, X, Copy, Check, Download, Smartphone, GraduationCap, BookOpen } from 'lucide-react';
import AiCentralModal from './AiCentralModal';
import { maskPhone, formatWhatsApp } from '../utils/formatters';
import { CONTRATOS_INICIAIS } from '../data/contratosOficiais';
import {
  getBaseAccountDocuments,
  getLegalRepresentativeDocument,
  mergeOfficialContracts,
} from '../utils/officialDocumentRequirements';
import { ContractLogoHeader } from './ContractLogoHeader';
import { updateSystemStateKey } from '../lib/systemState';
import { getSaoPauloDateInfo } from '../utils/scheduleUtils';
import { resolveTurmasForCadastro, getTurmaResponsaveisDisplay } from '../utils/authorizationUtils';
import { EmailInputWithSuggestions, normalizeEmail } from './EmailInputWithSuggestions';
import { getTurmaOperationalResponsible } from '../utils/professorUtils';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

import { isProvisionalCpf, formatCPF, isValidCPF, generateProvisionalCPF } from '../utils/cpfUtils';
import { resolveThemeLogoSrc, isColorVeryLight } from '../utils/themeColorUtils';

interface LoginScreenProps {
  usuarios: User[];
  alunos: Student[];
  logoApp: string;
  onLoginSuccess: (user: User) => void;
  onRegister: (newUser: User, newStudent?: Student) => void;
  activeTheme?: any;
  turmas?: ClassUnit[];
  onMandatoryPasswordChange?: (userId: any, newSenha: string, authToken?: string) => Promise<boolean> | void;
  onSubmitRecuperacao?: (cpf: string) => boolean | void;
  onOpenConfronto?: () => void;
  onRegisterAcceptance?: (record: Omit<ContractAcceptanceRecord, 'id'>) => void;
  contratosOficiais?: OfficialContract[];
  onAgendarExperimental?: (aula: any, notif: any) => void;
  hasActiveChampionshipLive?: boolean;
}

const calculateAge = (birthDateString: string): number => {
  if (!birthDateString) return 0;
  const birth = new Date(birthDateString);
  if (isNaN(birth.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
};


export default function LoginScreen({
  usuarios,
  alunos,
  logoApp,
  onLoginSuccess,
  onRegister,
  activeTheme,
  turmas,
  onMandatoryPasswordChange,
  onSubmitRecuperacao,
  onOpenConfronto,
  onRegisterAcceptance,
  contratosOficiais = CONTRATOS_INICIAIS,
  onAgendarExperimental,
  hasActiveChampionshipLive = false,
}: LoginScreenProps) {
  const [logoError, setLogoError] = useState(false);

  React.useEffect(() => {
    setLogoError(false);
  }, [logoApp, activeTheme]);

  const getLogoSrc = (theme: string) => {
    return resolveThemeLogoSrc(theme, logoApp);
  };

  const getLogoContainerStyle = (theme: string) => {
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

  const [loginCpf, setLoginCpf] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showCadPassword, setShowCadPassword] = useState(false);

  // Recovery State
  const [showRecuperarAcesso, setShowRecuperarAcesso] = useState(false);
  const [recuperarCpf, setRecuperarCpf] = useState('');
  const [showAiModal, setShowAiModal] = useState(false);

  // APK Download Modal State
  const [showDownloadApkModal, setShowDownloadApkModal] = useState(false);

  const handleDownloadApk = () => {
    const link = document.createElement('a');
    link.href = '/ACBJJ.apk';
    link.setAttribute('download', 'ACBJJ.apk');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Mandatory Reset State
  const [showMandatoryReset, setShowMandatoryReset] = useState(false);
  const [userToReset, setUserToReset] = useState<User | null>(null);
  const [novaSenhaMandataria, setNovaSenhaMandataria] = useState('');
  const [confirmacaoSenhaMandataria, setConfirmacaoSenhaMandataria] = useState('');
  const [showNovaSenhaMandataria, setShowNovaSenhaMandataria] = useState(false);
  const [showConfirmacaoSenhaMandataria, setShowConfirmacaoSenhaMandataria] = useState(false);

  // Validação em tempo real para liberação do botão de Alteração Obrigatória de Senha
  const isMandatoryPasswordValid = React.useMemo(() => {
    const trimmedNova = novaSenhaMandataria.trim();
    const trimmedConfirm = confirmacaoSenhaMandataria.trim();
    if (!trimmedNova || !trimmedConfirm) return false;
    if (trimmedNova !== trimmedConfirm) return false;
    if (trimmedNova === '1234567') return false;

    const isAdminUser = userToReset?.tipo === 'admin';
    if (isAdminUser) {
      return trimmedNova.length >= 3;
    }

    const hasMinLength = trimmedNova.length >= 8;
    const hasLetter = /[a-zA-Z]/.test(trimmedNova);
    const hasNumber = /[0-9]/.test(trimmedNova);

    return hasMinLength && hasLetter && hasNumber;
  }, [novaSenhaMandataria, confirmacaoSenhaMandataria, userToReset]);

  // Cadastro State
  const [showCadastro, setShowCadastro] = useState(false);
  const [cadEmail, setCadEmail] = useState('');
  const [cadSenha, setCadSenha] = useState('');
  const [cadConfirmarSenha, setCadConfirmarSenha] = useState('');
  const [cadNome, setCadNome] = useState('');
  const [cadCpf, setCadCpf] = useState('');
  const [cadMenorSemCpf, setCadMenorSemCpf] = useState(false);
  const [cadMenorSemPhone, setCadMenorSemPhone] = useState(false);
  const [cadMenorSemEmail, setCadMenorSemEmail] = useState(false);
  const [cadNascimento, setCadNascimento] = useState('');
  const [cadGenero, setCadGenero] = useState('');
  const [cadWhatsapp, setCadWhatsapp] = useState('');
  const [cadTipo, setCadTipo] = useState<UserRole | ''>('');
  const [cadFaixa, setCadFaixa] = useState('');
  const [cadAcademia, setCadAcademia] = useState('');
  const [cadProfessorId, setCadProfessorId] = useState<number | ''>('');
  const [cadPrimaryProfId, setCadPrimaryProfId] = useState<number | ''>('');
  const [wantOtherProfessors, setWantOtherProfessors] = useState(false);
  const [cadSecondaryProfIds, setCadSecondaryProfIds] = useState<number[]>([]);
  const [cadProfessorIds, setCadProfessorIds] = useState<number[]>([]);
  const [showAllTurmasInCad, setShowAllTurmasInCad] = useState(false);
  const [cadTurmaId, setCadTurmaId] = useState('');
  const [cadTurmaNome, setCadTurmaNome] = useState('');
  const [cadTurmaIds, setCadTurmaIds] = useState<string[]>([]);
  const [cadTurmaNomes, setCadTurmaNomes] = useState<string[]>([]);
  const [cadDataInicio, setCadDataInicio] = useState(() => getSaoPauloDateInfo().dateStr);
  const [cadContatoEmergenciaNome, setCadContatoEmergenciaNome] = useState('');
  const [cadContatoEmergenciaTelefone, setCadContatoEmergenciaTelefone] = useState('');
  const [cadResponsavelNome, setCadResponsavelNome] = useState('');
  const [cadResponsavelCpf, setCadResponsavelCpf] = useState('');
  const [cadResponsavelTelefone, setCadResponsavelTelefone] = useState('');
  const [cadResponsavelEmail, setCadResponsavelEmail] = useState('');

  // Aceite dos Documentos Oficiais da Conta (4 Documentos-Base Canônicos)
  const [acceptedDocIds, setAcceptedDocIds] = useState<Record<string, boolean>>({});
  const [documentoParaVisualizar, setDocumentoParaVisualizar] = useState<OfficialContract | null>(null);

  const effectiveContratos = React.useMemo(() => mergeOfficialContracts(contratosOficiais), [contratosOficiais]);
  const baseAccountDocs = React.useMemo(() => getBaseAccountDocuments(effectiveContratos), [effectiveContratos]);
  const docResponsavel = React.useMemo(() => getLegalRepresentativeDocument(effectiveContratos), [effectiveContratos]);

  const toggleAcceptedDoc = (docId: string, accepted: boolean) => {
    setAcceptedDocIds((prev) => ({ ...prev, [docId]: accepted }));
  };

  const allBaseDocsAccepted = React.useMemo(() => {
    if (baseAccountDocs.length === 0) return false;
    return baseAccountDocs.every((doc) => Boolean(acceptedDocIds[doc.id]));
  }, [baseAccountDocs, acceptedDocIds]);

  // Modal para avisar aprovação pendente
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [registeredInfo, setRegisteredInfo] = useState<{ nome: string; perfil: string; responsavel: string; cpf?: string; isCpfProvisorio?: boolean }>({ nome: '', perfil: '', responsavel: '' });
  const [copiedCpfSuccess, setCopiedCpfSuccess] = useState(false);

  // Aula Experimental State
  const [showExperimental, setShowExperimental] = useState(false);
  const [expNome, setExpNome] = useState('');
  const [expCpf, setExpCpf] = useState('');
  const [expWhatsapp, setExpWhatsapp] = useState('');
  const [expHorario, setExpHorario] = useState('');
  const [expTurma, setExpTurma] = useState('');
  const [expDataAula, setExpDataAula] = useState(() => getSaoPauloDateInfo().dateStr);
  const [expIsMenor, setExpIsMenor] = useState(false);
  const [expMenorSemCpf, setExpMenorSemCpf] = useState(false);
  const [expMenorSemTelefone, setExpMenorSemTelefone] = useState(false);
  const [expResponsavelNome, setExpResponsavelNome] = useState('');
  const [expResponsavelCpf, setExpResponsavelCpf] = useState('');
  const [expResponsavelTelefone, setExpResponsavelTelefone] = useState('');
  const [expError, setExpError] = useState<string | null>(null);
  const [expLoading, setExpLoading] = useState(false);

  // Extract unique horários available in registered turmas
  const availableHorarios = React.useMemo(() => {
    if (!turmas || turmas.length === 0) return [];
    const times = turmas.map((t) => t.horario).filter(Boolean);
    return Array.from(new Set(times)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [turmas]);

  // Extract turmas matching selected expHorario
  const turmasForSelectedHorario = React.useMemo(() => {
    if (!expHorario || !turmas) return [];
    return turmas.filter((t) => t.horario === expHorario);
  }, [expHorario, turmas]);

  // Objeto Turma selecionado ou determinado para o agendamento experimental
  const selectedExpTurmaObj = React.useMemo(() => {
    if (!expHorario || !turmas || turmas.length === 0) return null;
    const matching = turmas.filter((t) => t.horario === expHorario);
    if (matching.length === 0) return null;
    if (expTurma) {
      return matching.find((t) => t.nome === expTurma) || null;
    }
    if (matching.length === 1) {
      return matching[0];
    }
    return null;
  }, [expHorario, expTurma, turmas]);

  // Responsável operacional identificado (Instrutor ou Professor)
  const expTurmaResponsible = React.useMemo(() => {
    if (!selectedExpTurmaObj) return null;
    return getTurmaOperationalResponsible(selectedExpTurmaObj, usuarios);
  }, [selectedExpTurmaObj, usuarios]);

  // Handler para troca de horário com auto-seleção inteligente
  const handleExpHorarioChange = (novoHorario: string) => {
    setExpHorario(novoHorario);
    if (!novoHorario) {
      setExpTurma('');
      return;
    }
    const matching = (turmas || []).filter((t) => t.horario === novoHorario);
    if (matching.length === 1) {
      setExpTurma(matching[0].nome);
    } else {
      const stillValid = matching.some((t) => t.nome === expTurma);
      if (!stillValid) {
        setExpTurma('');
      }
    }
  };

  const handleOpenExperimental = () => {
    setExpNome('');
    setExpCpf('');
    setExpWhatsapp('');
    setExpHorario('');
    setExpTurma('');
    setExpDataAula(getSaoPauloDateInfo().dateStr);
    setExpIsMenor(false);
    setExpMenorSemCpf(false);
    setExpMenorSemTelefone(false);
    setExpResponsavelNome('');
    setExpResponsavelCpf('');
    setExpResponsavelTelefone('');
    setExpError(null);
    setExpLoading(false);
    setShowExperimental(true);
  };

  const handleCloseExperimental = () => {
    setShowExperimental(false);
    setExpNome('');
    setExpCpf('');
    setExpWhatsapp('');
    setExpHorario('');
    setExpTurma('');
    setExpIsMenor(false);
    setExpMenorSemCpf(false);
    setExpMenorSemTelefone(false);
    setExpResponsavelNome('');
    setExpResponsavelCpf('');
    setExpResponsavelTelefone('');
    setExpError(null);
    setExpLoading(false);
  };

  // Professores e Instrutores disponíveis para vínculo
  const availableProfessores = React.useMemo(() => {
    return usuarios.filter(
      (u) =>
        u.aprovado &&
        (u.tipo === 'professor' || u.tipo === 'instrutor' || u.tipo === 'admin' || u.email === 'admin@admin.com')
    );
  }, [usuarios]);

  // Retorna as turmas sob responsabilidade direta de um professor/instrutor específico
  const getTurmasForProf = React.useCallback(
    (profId: number | '') => {
      if (!profId || !turmas || turmas.length === 0) return [];
      const profUser = usuarios.find((u) => u.id === Number(profId));
      const profNameNorm = profUser ? profUser.nome.trim().toLowerCase() : '';
      return turmas.filter((t) => {
        if (t.professorId && Number(t.professorId) === Number(profId)) return true;
        if (t.instrutorId && Number(t.instrutorId) === Number(profId)) return true;
        if (profNameNorm) {
          const tProf = (t.professorNome || t.professor || '').trim().toLowerCase();
          const tInst = (t.instrutorNome || t.instrutor || '').trim().toLowerCase();
          if (tProf && (tProf === profNameNorm || tProf.includes(profNameNorm) || profNameNorm.includes(tProf))) return true;
          if (tInst && (tInst === profNameNorm || tInst.includes(profNameNorm) || profNameNorm.includes(tInst))) return true;
        }
        return false;
      });
    },
    [turmas, usuarios]
  );

  // Turmas filtradas para o professor/instrutor selecionado no cadastro de Competidor
  const turmasForCadProfessor = React.useMemo(() => {
    if (showAllTurmasInCad) {
      return turmas || [];
    }
    const targetIds = cadProfessorIds.length > 0
      ? cadProfessorIds
      : (cadProfessorId ? [Number(cadProfessorId)] : []);
    if (targetIds.length === 0) {
      return turmas || [];
    }
    return resolveTurmasForCadastro(targetIds, turmas, usuarios);
  }, [turmas, cadProfessorIds, cadProfessorId, showAllTurmasInCad, usuarios]);

  // Manter consistência sem descartar turmas de outros professores
  React.useEffect(() => {
    if (cadTurmaIds.length > 0 && Array.isArray(turmas) && turmas.length > 0) {
      const existingTurmaIds = new Set(turmas.map((t) => String(t.id)));
      const existingTurmaNomes = new Set(turmas.map((t) => t.nome));
      const validIds = cadTurmaIds.filter((id) => existingTurmaIds.has(id));
      const validNomes = cadTurmaNomes.filter((nome) => existingTurmaNomes.has(nome));
      if (validIds.length !== cadTurmaIds.length) {
        setCadTurmaIds(validIds);
        setCadTurmaNomes(validNomes);
        setCadTurmaId(validIds[0] || '');
        setCadTurmaNome(validNomes[0] || '');
      }
    }
  }, [turmas, cadTurmaIds, cadTurmaNomes]);

  // Auto-select turma if only 1 exists for chosen time, or reset invalid selection
  React.useEffect(() => {
    if (!expHorario) {
      setExpTurma('');
      return;
    }
    if (turmasForSelectedHorario.length === 1) {
      setExpTurma(turmasForSelectedHorario[0].nome);
    } else if (turmasForSelectedHorario.length > 1) {
      if (!turmasForSelectedHorario.some((t) => t.nome === expTurma)) {
        setExpTurma('');
      }
    } else {
      setExpTurma('');
    }
  }, [expHorario, turmasForSelectedHorario]);

  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });

  React.useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const { innerWidth, innerHeight } = window;
      const x = (e.clientX - innerWidth / 2) / (innerWidth / 2); // range -1 to 1
      const y = (e.clientY - innerHeight / 2) / (innerHeight / 2); // range -1 to 1
      setMouseOffset({ x: x * 18, y: y * 18 }); // moves up to 18px smoothly
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawCpfInput = loginCpf ? loginCpf.trim() : '';
    const rawSenhaInput = senha ? senha.trim() : '';
    
    if (!rawCpfInput || !rawSenhaInput) {
      alert('Por favor, informe o CPF e a senha de acesso.');
      return;
    }

    setIsLoggingIn(true);
    try {
      const response = await fetch('/api/cloudsql/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpf: rawCpfInput,
          senha: rawSenhaInput,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      let data: any = null;

      if (contentType.includes('application/json')) {
        try {
          data = await response.json();
        } catch (jsonErr) {
          console.warn('[LoginScreen] Failed to parse JSON response:', jsonErr);
          data = null;
        }
      } else {
        const textResp = await response.text().catch(() => '');
        console.warn(`[LoginScreen] Non-JSON response received (HTTP ${response.status}):`, textResp.slice(0, 150));
      }

      if (response.ok && data && (data.ok || data.success) && data.user) {
        if (typeof data.token !== 'string' || !data.token.startsWith('acbjj.v1.')) {
          alert('O servidor não emitiu uma sessão válida. Tente entrar novamente.');
          return;
        }

        if (data.requiresReset) {
          const resetUser = {
            ...data.user,
            token: data.token,
          };
          setUserToReset(resetUser);
          setShowMandatoryReset(true);
          return;
        }

        onLoginSuccess(data.token ? { ...data.user, token: data.token } : data.user);
        return;
      }

      // Handle specific status codes with user-friendly Portuguese error messages
      if (response.status === 400) {
        alert(data?.message || data?.error || 'Dados de entrada inválidos. Por favor, informe o CPF e a senha.');
      } else if (response.status === 401) {
        alert(data?.message || data?.error || 'CPF ou senha inválidos.');
      } else if (response.status === 403) {
        alert(data?.message || data?.error || 'Seu cadastro foi realizado com sucesso, porém sua conta ainda está aguardando aprovação do administrador. Aguarde a liberação para acessar o sistema.');
      } else if (response.status === 500 || response.status === 502 || response.status === 503) {
        alert(data?.message || data?.error || 'Erro interno de autenticação. Tente novamente.');
      } else {
        alert(data?.message || data?.error || 'Erro de conexão ao autenticar. Tente novamente.');
      }
    } catch (err) {
      console.error('[LoginScreen] Connection error during login request:', err);
      alert('Erro de conexão ao autenticar. Tente novamente.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const clearCadastroFields = () => {
    setCadEmail('');
    setCadSenha('');
    setCadConfirmarSenha('');
    setCadNome('');
    setCadCpf('');
    setCadMenorSemCpf(false);
    setCadMenorSemPhone(false);
    setCadMenorSemEmail(false);
    setCadNascimento('');
    setCadGenero('');
    setCadWhatsapp('');
    setCadTipo('');
    setCadProfessorId('');
    setCadPrimaryProfId('');
    setWantOtherProfessors(false);
    setCadSecondaryProfIds([]);
    setCadProfessorIds([]);
    setShowAllTurmasInCad(false);
    setCadTurmaId('');
    setCadTurmaNome('');
    setCadTurmaIds([]);
    setCadTurmaNomes([]);
    setCadDataInicio(getSaoPauloDateInfo().dateStr);
    setCadFaixa('');
    setCadAcademia('');
    setCadContatoEmergenciaNome('');
    setCadContatoEmergenciaTelefone('');
    setCadResponsavelNome('');
    setCadResponsavelCpf('');
    setCadResponsavelTelefone('');
    setCadResponsavelEmail('');
    setAcceptedDocIds({});
  };

  const handleCadastro = async (e: React.FormEvent) => {
    e.preventDefault();

    // 1. Calculate age to determine if user is a minor
    const userAge = calculateAge(cadNascimento);
    const birthDate = new Date(cadNascimento);
    const today = new Date();
    if (isNaN(birthDate.getTime()) || birthDate > today) {
      alert('Data de nascimento inválida! A data de nascimento não pode ser em uma data futura.');
      return;
    }

    const isMinor = userAge < 18 && userAge >= 0;

    // 1.1 Validate required fields
    const missingFields: string[] = [];
    if (!cadNome.trim()) missingFields.push('Nome completo');
    if (!(isMinor && cadMenorSemEmail) && !cadEmail.trim()) missingFields.push('E-mail');
    if (!cadSenha.trim()) missingFields.push('Senha de acesso');
    if (!cadConfirmarSenha.trim()) missingFields.push('Confirmação de senha');
    if (!cadNascimento.trim()) missingFields.push('Data de nascimento');
    if (!isMinor && !cadMenorSemCpf && !cadCpf.trim()) missingFields.push('CPF');
    if (!(isMinor && cadMenorSemPhone) && !cadWhatsapp.trim()) missingFields.push('Número de contato');
    if (!cadTipo) missingFields.push('Tipo de Perfil');
    if (!cadFaixa.trim()) missingFields.push('Graduação');
    if (!cadDataInicio.trim()) missingFields.push('Data inicial do treino');

    if (missingFields.length > 0) {
      alert(`Por favor, preencha os seguintes campos obrigatórios:\n- ${missingFields.join('\n- ')}`);
      return;
    }

    // Password match check
    if (cadSenha !== cadConfirmarSenha) {
      alert('As senhas digitadas não coincidem! Por favor, digite a mesma senha no campo de confirmação.');
      return;
    }

    // Regra 14.6: Opção exclusiva para menores de idade
    if (cadMenorSemCpf && !isMinor) {
      alert('A opção "O menor não possui CPF" é permitida exclusivamente para menores de 18 anos.');
      return;
    }

    // 1.2.1 Regra Inteligente: Validação do Responsável Legal para Menores de 18 Anos
    if (isMinor) {
      const missingRespFields: string[] = [];
      if (!cadResponsavelNome.trim()) missingRespFields.push('Nome completo do responsável legal');
      if (!cadResponsavelCpf.trim()) missingRespFields.push('CPF do responsável legal');
      if (!cadResponsavelTelefone.trim()) missingRespFields.push('Telefone do responsável legal');
      if (!cadResponsavelEmail.trim()) missingRespFields.push('E-mail do responsável legal');

      if (missingRespFields.length > 0) {
        alert(`Atleta menor de 18 anos detectado (${userAge} anos).\nO preenchimento do Responsável Legal é OBRIGATÓRIO! Faltam:\n- ${missingRespFields.join('\n- ')}`);
        return;
      }

      const cleanedRespCpf = cadResponsavelCpf.replace(/\D/g, '');
      if (!isValidCPF(cleanedRespCpf)) {
        alert('CPF do Responsável Legal inválido! Insira um CPF de responsável com dígitos verificadores matematicamente corretos.');
        return;
      }

      if (!cadResponsavelEmail.includes('@')) {
        alert('E-mail do Responsável Legal inválido! Insira um e-mail válido contendo @.');
        return;
      }
    }

    // Compute final contact information
    const finalWhatsapp = (isMinor && cadMenorSemPhone) ? cadResponsavelTelefone.trim() : cadWhatsapp.trim();
    // E-mail de acesso do usuário. Se for menor sem e-mail próprio, fica vazio (não copia e-mail do responsável)
    const finalEmail = (isMinor && cadMenorSemEmail) ? '' : normalizeEmail(cadEmail.trim());
    const finalEmergNome = isMinor ? cadResponsavelNome.trim() : cadContatoEmergenciaNome.trim();
    const finalEmergPhone = isMinor ? cadResponsavelTelefone.trim() : cadContatoEmergenciaTelefone.trim();

    // Regra 1: Validação de Telefone de Emergência vs WhatsApp (somente para maiores de idade)
    if (!isMinor) {
      const cleanWa = finalWhatsapp.replace(/\D/g, '');
      const cleanEmerg = finalEmergPhone.replace(/\D/g, '');
      if (cleanWa.length > 0 && cleanEmerg.length > 0 && cleanWa === cleanEmerg) {
        alert('Atenção! O número de emergência não pode ser igual ao número do WhatsApp. Informe um contato de emergência diferente.');
        return;
      }
    }

    // Regra 1b: Validação de Telefone do Menor vs Telefone do Responsável (menores de idade,
    // só quando o menor tem telefone próprio preenchido)
    if (isMinor && !cadMenorSemPhone) {
      const cleanMenorPhone = cadWhatsapp.replace(/\D/g, '');
      const cleanRespPhone = cadResponsavelTelefone.replace(/\D/g, '');
      if (cleanMenorPhone.length > 0 && cleanRespPhone.length > 0 && cleanMenorPhone === cleanRespPhone) {
        alert('Atenção! O telefone/WhatsApp do menor não pode ser igual ao telefone do responsável legal. Informe um número diferente, ou marque a opção "O menor não possui telefone/WhatsApp próprio".');
        return;
      }
    }

    // Regra 1c: Validação de CPF do Menor vs CPF do Responsável (menores de idade,
    // só quando o menor tem CPF próprio preenchido)
    if (isMinor && !cadMenorSemCpf) {
      const cleanMenorCpf = cadCpf.replace(/\D/g, '');
      const cleanRespCpf = cadResponsavelCpf.replace(/\D/g, '');
      if (cleanMenorCpf.length > 0 && cleanRespCpf.length > 0 && cleanMenorCpf === cleanRespCpf) {
        alert('Atenção! O CPF do menor não pode ser igual ao CPF do responsável legal. Informe um CPF diferente, ou marque a opção "O menor não possui CPF".');
        return;
      }
    }

    // 1.3 Document acceptances validation (4 Documentos-Base Canônicos)
    if (!allBaseDocsAccepted) {
      alert('Você deve ler e aceitar obrigatoriamente todos os 4 documentos oficiais da conta: Contrato de Matrícula, Regulamento Geral e Disciplinar, Política de Privacidade (LGPD) e Termo de Autorização de Imagem e Voz para criar a sua conta.');
      return;
    }

    if (finalEmail) {
      const emailParts = finalEmail.split('@');
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (
        emailParts.length !== 2 ||
        !emailParts[0] ||
        !emailParts[1] ||
        !emailParts[1].includes('.') ||
        !emailRegex.test(finalEmail)
      ) {
        alert('Por favor, digite um e-mail válido contendo @ e um domínio válido (ex: seu.nome@gmail.com)!');
        return;
      }
    }

    // 2. CPF Processing (Rule 14: Provisional vs Official)
    let finalCpf = '';
    let isCpfProvisorio = false;

    const cleanedCpf = cadCpf.replace(/\D/g, '');
    if (isMinor && (cadMenorSemCpf || !cadCpf.trim() || !isValidCPF(cleanedCpf))) {
      finalCpf = generateProvisionalCPF(usuarios, alunos);
      isCpfProvisorio = true;
    } else {
      if (!isValidCPF(cleanedCpf)) {
        alert('CPF inválido! Por favor, insira um CPF matematicamente válido com dígitos verificadores corretos.');
        return;
      }

      if (!isMinor && cleanedCpf && cleanedCpf.length === 11) {
        const cpfExists =
          usuarios.some((u) => u.cpf && !u.cpf.startsWith('INF-') && !u.cpf.startsWith('IIP-') && u.cpf.replace(/\D/g, '') === cleanedCpf) ||
          alunos.some((a) => a.cpf && !a.cpf.startsWith('INF-') && !a.cpf.startsWith('IIP-') && a.cpf.replace(/\D/g, '') === cleanedCpf);
        if (cpfExists) {
          alert('Este CPF já está cadastrado no sistema!');
          return;
        }
      }
      finalCpf = formatCPF(cleanedCpf);
    }

    // 3. Password complexity check
    if (cadSenha.length < 8) {
      alert('A senha deve ter no mínimo 8 caracteres!');
      return;
    }
    const hasLetter = /[a-zA-Z]/.test(cadSenha);
    const hasNumber = /[0-9]/.test(cadSenha);
    if (!hasLetter || !hasNumber) {
      alert('A senha de acesso deve conter letras e números!');
      return;
    }

    // 4. Email uniqueness check (valida APENAS no E-mail de Acesso, nunca no E-mail do Responsável Legal)
    if (finalEmail && finalEmail.trim() !== '') {
      const emailTaken = usuarios.some((u) => {
        const uEmail = (u.email || '').trim().toLowerCase();
        if (!uEmail) return false;
        if (uEmail === finalEmail) {
          // Se for um registro legado de menor cuja cópia do e-mail do responsável estava no u.email, ignora
          const uRespEmail = (u.responsavelEmail || '').trim().toLowerCase();
          const isMinorUser = u.dataNascimento ? calculateAge(u.dataNascimento) < 18 : false;
          if (isMinorUser && uRespEmail && uRespEmail === uEmail) {
            return false;
          }
          return true;
        }
        return false;
      });
      if (emailTaken) {
        alert('Este e-mail já está cadastrado!');
        return;
      }
    }

    const novoId = Math.max(...usuarios.map((u) => u.id), 0) + 1;
    const todayStr = getSaoPauloDateInfo().dateStr;

    const selectedTurmaObjs = (turmas || []).filter(
      (t) => cadTurmaIds.includes(String(t.id)) || (cadTurmaId && String(t.id) === String(cadTurmaId)) || cadTurmaNomes.includes(t.nome)
    );
    const finalTurmaIds = selectedTurmaObjs.map((t) => String(t.id));
    const finalTurmaNomes = selectedTurmaObjs.map((t) => t.nome);
    const primaryTurma = selectedTurmaObjs[0];
    const finalTurmaNome = primaryTurma?.nome || cadTurmaNome || (finalTurmaNomes[0] || '');
    const finalTurmaId = primaryTurma?.id != null ? String(primaryTurma.id) : (finalTurmaIds[0] || undefined);
    const finalHorario = primaryTurma?.horario || '';

    const effectiveProfId = cadPrimaryProfId || cadProfessorId || cadProfessorIds[0] || (primaryTurma?.professorId ? Number(primaryTurma.professorId) : null);
    const selectedProf = usuarios.find((u) => u.id === effectiveProfId);
    const effectiveProfNome = selectedProf?.nome || primaryTurma?.professorNome || '';

    if (cadTipo === 'aluno') {
      if (turmas && turmas.length > 0 && finalTurmaIds.length === 0) {
        alert('Por favor, selecione ao menos uma Turma de Treino!');
        return;
      }
    }

    const novoUsuario: User = {
      id: novoId,
      email: finalEmail,
      senha: cadSenha,
      nome: cadNome,
      tipo: cadTipo as UserRole,
      aprovado: false, // Todos necessitam de aprovação
      fotoPerfil: '',
      whatsapp: finalWhatsapp,
      endereco: '',
      tipoSangue: '',
      alergico: '',
      dataNascimento: cadNascimento,
      genero: cadGenero || '',
      responsavelNome: isMinor ? cadResponsavelNome.trim() : '',
      responsavelCpf: isMinor ? cadResponsavelCpf.trim() : '',
      responsavelTelefone: isMinor ? cadResponsavelTelefone.trim() : '',
      responsavelEmail: isMinor ? cadResponsavelEmail.trim() : '',
      academia: cadAcademia || '',
      professorResponsavelId: effectiveProfId ? Number(effectiveProfId) : null,
      professorResponsavelNome: effectiveProfNome,
      turma: finalTurmaNome,
      turmaId: finalTurmaId,
      turmas: finalTurmaNomes,
      turmaIds: finalTurmaIds,
      horario: finalHorario,
      dataInicioTreino: cadDataInicio || todayStr,
      dataCadastro: todayStr,
      createdAt: new Date().toISOString(),
      contatoEmergenciaNome: finalEmergNome,
      contatoEmergenciaTelefone: finalEmergPhone,
      cpf: finalCpf,
      isCpfProvisorio,
      cpfProvisorioDataCriacao: isCpfProvisorio ? new Date().toISOString() : '',
      faixa: cadFaixa,
    };

    let novoAluno: Student | undefined;
    if (cadTipo === 'aluno') {
      const alunoId = Math.max(...alunos.map((a) => a.id), 0) + 1;
      novoAluno = {
        id: alunoId,
        usuarioId: novoId,
        nome: cadNome,
        cpf: finalCpf,
        isCpfProvisorio,
        cpfProvisorioDataCriacao: isCpfProvisorio ? new Date().toISOString() : '',
        dataNascimento: cadNascimento,
        idade: userAge,
        genero: cadGenero || '',
        responsavelNome: isMinor ? cadResponsavelNome.trim() : '',
        responsavelCpf: isMinor ? cadResponsavelCpf.trim() : '',
        responsavelTelefone: isMinor ? cadResponsavelTelefone.trim() : '',
        responsavelEmail: isMinor ? cadResponsavelEmail.trim() : '',
        academia: cadAcademia || '',
        endereco: '',
        whatsapp: finalWhatsapp,
        tipoSangue: '',
        alergico: '',
        faixa: cadFaixa,
        fotoPerfil: '',
        ativo: false, // Inativo até ser aprovado
        checkins: [],
        pontosCompeticao: 0,
        notaAvaliacao: null,
        mediaGeral: 0,
        medalhasOuro: 0,
        medalhasPrata: 0,
        medalhasBronze: 0,
        professorResponsavelId: effectiveProfId ? Number(effectiveProfId) : undefined,
        professorResponsavelNome: effectiveProfNome || undefined,
        turma: finalTurmaNome,
        turmaId: finalTurmaId,
        turmas: finalTurmaNomes,
        turmaIds: finalTurmaIds,
        horario: finalHorario,
        dataInicioTreino: cadDataInicio || todayStr,
        dataCadastro: todayStr,
        createdAt: new Date().toISOString(),
        contatoEmergenciaNome: finalEmergNome,
        contatoEmergenciaTelefone: finalEmergPhone,
      };
    }

    const acceptancesList: any[] = [];

    // Registra o aceite oficial para cada um dos 4 documentos-base canônicos
    for (const doc of baseAccountDocs) {
      if (acceptedDocIds[doc.id]) {
        acceptancesList.push({
          usuarioId: novoId,
          usuarioNome: cadNome,
          usuarioCpf: finalCpf,
          documentoId: doc.id,
          documentoTitulo: doc.titulo,
          versao: doc.versao,
          hashAssinatura: doc.hashSHA256 || '',
          origem: 'cadastro',
          termoAceito: true,
        });
      }
    }

    // Mantém o tratamento especial do doc_responsavel_legal para menores de idade
    if (isMinor && docResponsavel) {
      acceptancesList.push({
        usuarioId: novoId,
        usuarioNome: `${cadNome} (Resp: ${cadResponsavelNome.trim()})`,
        usuarioCpf: finalCpf,
        documentoId: docResponsavel.id,
        documentoTitulo: docResponsavel.titulo,
        versao: docResponsavel.versao,
        hashAssinatura: docResponsavel.hashSHA256 || '',
        origem: 'cadastro',
        termoAceito: true,
      });
    }

    try {
      const res = await fetch('/api/cloudsql/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user: novoUsuario,
          student: novoAluno,
          acceptances: acceptancesList,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.success === false) {
        const errorMsg = data.error || data.message || data.details || `Erro ${res.status} ao realizar cadastro.`;
        alert(`⚠️ Erro ao realizar cadastro: ${errorMsg}`);
        return;
      }

      // Propagate registered contract acceptances to local state
      if (onRegisterAcceptance && acceptancesList.length > 0) {
        for (const acc of acceptancesList) {
          onRegisterAcceptance(acc);
        }
      }

      // Set registration info and open the pending modal
      setRegisteredInfo({
        nome: cadNome,
        perfil: cadTipo === 'aluno' ? 'Competidor' : cadTipo === 'professor' ? 'Professor(a)' : 'Instrutor(a)',
        responsavel: selectedProf?.nome || 'Administrador',
        cpf: finalCpf,
        isCpfProvisorio: isCpfProvisorio,
      });

      setShowCadastro(false);
      setShowApprovalModal(true);

      // Clear registration fields completely
      clearCadastroFields();
      setLoginCpf('');
      setSenha('');
    } catch (err: any) {
      alert(`⚠️ Erro de rede ao conectar com o servidor: ${err?.message || String(err)}`);
    }
  };

  const handleExperimental = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpError(null);

    const finalTurmaNome = expTurma || selectedExpTurmaObj?.nome || '';
    if (!expNome.trim() || !expHorario || !finalTurmaNome) {
      setExpError('Por favor, preencha o Nome Completo, Horário Desejado e selecione a Turma.');
      return;
    }

    // 1. Validação de CPF (Próprio ou do Responsável se for menor)
    let effectiveCpf = '';
    if (expIsMenor && expMenorSemCpf) {
      if (!expResponsavelNome.trim()) {
        setExpError('Informe o Nome do Responsável legal pelo menor.');
        return;
      }
      const cleanRespCpf = expResponsavelCpf.replace(/\D/g, '');
      if (cleanRespCpf.length !== 11 || !isValidCPF(cleanRespCpf)) {
        setExpError('Informe um CPF válido (11 dígitos) para o Responsável legal.');
        return;
      }
      if (expMenorSemTelefone && !expResponsavelTelefone.trim()) {
        setExpError('Informe o WhatsApp/Telefone do Responsável legal.');
        return;
      }
      effectiveCpf = generateProvisionalCPF(usuarios, alunos);
    } else {
      const cleanCpf = expCpf.replace(/\D/g, '');
      if (cleanCpf.length !== 11 || !isValidCPF(cleanCpf)) {
        setExpError('CPF informado é inválido. Digite um CPF válido com 11 dígitos.');
        return;
      }
      effectiveCpf = formatCPF(cleanCpf);
    }

    // 2. Telefone/WhatsApp de contato
    const effectivePhone = (expIsMenor && expMenorSemTelefone)
      ? maskPhone(expResponsavelTelefone.trim())
      : maskPhone(expWhatsapp.trim());

    if (!effectivePhone || effectivePhone.replace(/\D/g, '').length < 10) {
      setExpError('Informe um número de WhatsApp/Telefone válido (DDD + número).');
      return;
    }

    const formattedName = expNome
      .replace(/[^a-zA-ZáàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ\s]/g, '')
      .toUpperCase()
      .trim();

    setExpLoading(true);

    try {
      const res = await fetch('/api/cloudsql/aulas-experimentais/agendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: formattedName,
          cpf: effectiveCpf,
          whatsapp: effectivePhone,
          telefone: effectivePhone,
          turmaId: selectedExpTurmaObj?.id || null,
          turmaNome: finalTurmaNome,
          horario: expHorario,
          dataAula: expDataAula || getSaoPauloDateInfo().dateStr,
          isMenor: expIsMenor,
          responsavelNome: expIsMenor ? expResponsavelNome.trim() : null,
          responsavelCpf: expIsMenor ? expResponsavelCpf.trim() : null,
          responsavelTelefone: expIsMenor ? expResponsavelTelefone.trim() : null,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'Erro ao agendar aula experimental.');
      }

      const newAula = data.aula || {
        id: data.aulaId || 'exp_' + Date.now().toString(),
        nome: formattedName,
        cpf: effectiveCpf,
        whatsapp: effectivePhone,
        telefone: effectivePhone,
        turma: finalTurmaNome,
        horario: expHorario,
        responsavel: expTurmaResponsible?.label || '',
        dataAula: expDataAula || getSaoPauloDateInfo().dateStr,
        status: 'pendente',
        isMenor: expIsMenor,
        responsavelNome: expIsMenor ? expResponsavelNome.trim() : null,
        responsavelCpf: expIsMenor ? expResponsavelCpf.trim() : null,
        responsavelTelefone: expIsMenor ? expResponsavelTelefone.trim() : null,
        createdAt: new Date().toISOString(),
      };

      const responsavelInfo = expTurmaResponsible?.label ? `\nResponsável: ${expTurmaResponsible.label}` : '';
      const msg = `📅 NOVA AULA EXPERIMENTAL\nNome: ${formattedName}\nCPF: ${effectiveCpf}\nWhatsApp: ${effectivePhone}\nHorário Desejado: ${expHorario}\nTurma: ${finalTurmaNome}${responsavelInfo}`;

      const newNotif = {
        id: Date.now().toString(),
        texto: msg,
        data: new Date().toLocaleString('pt-BR'),
        para: 'Administrador',
        de: 'Visitante (Experimental)',
      };

      if (onAgendarExperimental) {
        onAgendarExperimental(newAula, newNotif);
      } else {
        const pendingNotif = JSON.parse(localStorage.getItem('arena_notificacoes') || '[]');
        pendingNotif.unshift(newNotif);
        localStorage.setItem('arena_notificacoes', JSON.stringify(pendingNotif));
        updateSystemStateKey('notificacoes', pendingNotif);

        try {
          const existingAulas = JSON.parse(localStorage.getItem('arena_aulas_experimentais') || '[]');
          existingAulas.unshift(newAula);
          localStorage.setItem('arena_aulas_experimentais', JSON.stringify(existingAulas));
          updateSystemStateKey('aulasExperimentais', existingAulas);
        } catch (e) {
          console.warn(e);
        }
      }

      alert(
        `🎉 Solicitação de Aula Experimental Registrada!\n\nAtleta: ${formattedName}\nIdentificador: ${effectiveCpf}\nTurma: ${finalTurmaNome} às ${expHorario}\nData: ${expDataAula || getSaoPauloDateInfo().dateStr}\n\nSua credencial Coringa de acesso será vinculada no terminal da recepção no dia do treino.`
      );
      handleCloseExperimental();
    } catch (err: any) {
      setExpError(err?.message || 'Falha de comunicação ao agendar. Tente novamente.');
    } finally {
      setExpLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#0f0f0f] z-[1000] overflow-y-auto">
      <style>{`
        @keyframes acbjj-championship-live-button {
          0%, 100% { transform: translateY(0) scale(1); box-shadow: 0 0 12px rgba(239,68,68,.2), inset 0 0 0 1px rgba(248,113,113,.12); }
          50% { transform: translateY(-1px) scale(1.025); box-shadow: 0 0 25px rgba(239,68,68,.55), inset 0 0 0 1px rgba(254,202,202,.28); }
        }
        @keyframes acbjj-championship-live-halo {
          0%, 100% { opacity: .35; transform: scale(.98); }
          50% { opacity: .9; transform: scale(1.035); }
        }
        @keyframes acbjj-championship-live-dot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: .55; transform: scale(.78); }
        }
        @keyframes acbjj-live-arrow {
          0%, 100% { transform: translateY(1px); }
          50% { transform: translateY(-5px); }
        }
        @keyframes acbjj-live-sheen {
          0% { transform: translateX(-130%); }
          65%, 100% { transform: translateX(350%); }
        }
        @keyframes acbjj-live-banner {
          0%, 100% { box-shadow: 0 0 12px rgba(220,38,38,.18); filter: saturate(1); }
          50% { box-shadow: 0 0 24px rgba(220,38,38,.42); filter: saturate(1.25); }
        }
        .acbjj-championship-live-button { animation: acbjj-championship-live-button 2.1s ease-in-out infinite; }
        .acbjj-championship-live-halo { animation: acbjj-championship-live-halo 2.1s ease-in-out infinite; }
        .acbjj-championship-live-glow { animation: acbjj-championship-live-halo 2.1s ease-in-out infinite reverse; }
        .acbjj-championship-live-dot { animation: acbjj-championship-live-dot 1.15s ease-in-out infinite; }
        .acbjj-live-arrow { animation: acbjj-live-arrow .9s ease-in-out infinite; }
        .acbjj-live-ping { animation: acbjj-championship-live-dot 1.15s ease-in-out infinite; }
        .acbjj-live-sheen { animation: acbjj-live-sheen 3s ease-in-out infinite; }
        .acbjj-live-banner { animation: acbjj-live-banner 2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .acbjj-championship-live-button, .acbjj-championship-live-halo, .acbjj-championship-live-glow,
          .acbjj-championship-live-dot, .acbjj-live-arrow, .acbjj-live-ping, .acbjj-live-sheen, .acbjj-live-banner { animation: none !important; }
        }
      `}</style>
      <div className="min-h-full w-full flex flex-col items-center justify-center p-4 py-6 sm:py-8 relative">
        <div className="absolute inset-0 bg-radial-at-t from-orange-950/20 via-transparent to-transparent pointer-events-none login-bg-glow" />

        <div className="bg-[#141414] rounded-3xl p-5 sm:p-8 max-w-md w-full border border-neutral-800 shadow-2xl relative z-10 animate-fade-in my-4">
          <div 
            className={`w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center mx-auto mb-4 sm:mb-6 rounded-3xl overflow-hidden p-1 shadow-lg border transition-all duration-300 ${
              getLogoContainerStyle(activeTheme || 'orange')
            }`}
            style={activeTheme && activeTheme.startsWith('#') ? { backgroundColor: activeTheme } : undefined}
          >
            {logoError ? (
              <Shield className={`w-12 h-12 sm:w-16 sm:h-16 ${isColorVeryLight(activeTheme || 'orange') ? 'text-neutral-900' : 'text-white/90'}`} />
            ) : (
              <img 
                src={getLogoSrc(activeTheme || 'orange')} 
                alt="Arena do Competidor" 
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain animate-fade-in" 
              />
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white text-center tracking-tight">
            ARENA DO COMPETIDOR
          </h1>
          <p className="text-neutral-400 text-xs sm:text-sm text-center mt-1 sm:mt-1.5 mb-6 sm:mb-8">
            ACBJJ PRO - GESTÃO DE EQUIPE
          </p>

        <form onSubmit={handleLogin} className="space-y-5">
          <div className="space-y-1.5 text-left">
            <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block">CPF</label>
            <div className="relative">
              <span className="absolute left-3.5 top-3.5 text-neutral-500">
                <UserIcon className="w-4 h-4" />
              </span>
              <input
                type="text"
                value={loginCpf}
                onChange={(e) => setLoginCpf(formatCPF(e.target.value))}
                placeholder="000.000.000-00"
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-3 pl-11 pr-4 text-sm focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none transition"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5 text-left">
            <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block">Senha</label>
            <div className="relative">
              <span className="absolute left-3.5 top-3.5 text-neutral-500">
                <Lock className="w-4 h-4" />
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-3 pl-11 pr-11 text-sm focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none transition"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-3 text-neutral-500 hover:text-white transition"
              >
                {showPassword ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-orange-500/20 active:scale-[0.98] transition cursor-pointer"
          >
            Acessar Área
          </button>
          <div className="text-center">
            <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-widest">( acesso restrito )</span>
          </div>
        </form>

        <div className="grid grid-cols-2 items-start gap-2.5 mt-4">
          <button
            onClick={() => setShowCadastro(true)}
            className="flex items-center justify-center gap-1.5 border border-neutral-800 hover:border-orange-500 hover:text-orange-500 text-neutral-300 bg-transparent py-2.5 px-2.5 rounded-xl text-xs font-semibold transition cursor-pointer text-center"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span className="truncate">Criar Conta</span>
          </button>
          <button
            onClick={handleOpenExperimental}
            className="flex items-center justify-center gap-1.5 border border-neutral-800 hover:border-orange-500 hover:text-orange-500 text-neutral-300 bg-transparent py-2.5 px-2.5 rounded-xl text-xs font-semibold transition cursor-pointer text-center"
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <span className="truncate">Aula Experimental</span>
          </button>
          <div className="flex flex-col gap-1.5">
            <button
              onClick={() => onOpenConfronto?.()}
              className={`relative isolate flex items-center justify-center gap-1.5 overflow-visible rounded-xl border px-2.5 py-2.5 text-center text-xs font-semibold transition active:scale-[0.98] ${
                hasActiveChampionshipLive
                  ? 'acbjj-championship-live-button border-red-400 bg-red-950/60 text-red-50 shadow-[0_0_24px_rgba(239,68,68,0.34)]'
                  : 'border-neutral-800 bg-transparent text-neutral-300 hover:border-orange-500 hover:text-orange-500'
              }`}
              aria-label={hasActiveChampionshipLive ? 'Campeonatos — transmissão ao vivo' : 'Campeonatos'}
            >
              {hasActiveChampionshipLive && (
                <>
                  <span aria-hidden="true" className="pointer-events-none absolute -inset-1 z-10 rounded-xl border border-red-400/70 acbjj-championship-live-halo" />
                  <span aria-hidden="true" className="pointer-events-none absolute -inset-2 z-0 rounded-2xl bg-red-600/15 blur-lg acbjj-championship-live-glow" />
                </>
              )}
              <Trophy className={`relative z-20 w-4 h-4 shrink-0 ${hasActiveChampionshipLive ? 'text-red-300' : 'text-amber-500'}`} />
              <span className="relative z-20 truncate">Campeonatos</span>
              {hasActiveChampionshipLive && <span aria-hidden="true" className="relative z-20 ml-0.5 h-2 w-2 shrink-0 rounded-full bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.95)] acbjj-championship-live-dot" />}
            </button>
            {hasActiveChampionshipLive && (
              <div className="relative flex w-full flex-col items-center pt-1" role="status" aria-live="polite">
                <ArrowUp className="relative z-10 -mb-0.5 h-4 w-4 text-red-400 acbjj-live-arrow" aria-hidden="true" />
                <div className="acbjj-live-banner relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-lg border border-red-400/80 bg-gradient-to-r from-red-950 via-red-700 to-red-950 px-2 py-2.5 text-[10px] font-black uppercase tracking-[0.18em] text-white">
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1/3 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent acbjj-live-sheen" />
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-red-200 acbjj-live-ping" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-300 shadow-[0_0_10px_rgba(252,165,165,0.95)]" />
                  </span>
                  <span className="relative">AO VIVO</span>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowDownloadApkModal(true)}
            className="flex items-center justify-center gap-1.5 border border-neutral-800 hover:border-orange-500 hover:text-orange-500 text-neutral-300 bg-transparent py-2.5 px-2.5 rounded-xl text-xs font-semibold transition cursor-pointer active:scale-[0.98] text-center"
          >
            <Download className="w-4 h-4 shrink-0 text-emerald-500" />
            <span className="truncate">Baixar APK</span>
          </button>
        </div>



        <div className="mt-6 pt-4 border-t border-neutral-900 text-center space-y-3">
          <button
            type="button"
            onClick={() => setShowRecuperarAcesso(true)}
            className="text-xs text-neutral-400 font-bold hover:text-orange-500 hover:underline transition cursor-pointer flex items-center justify-center gap-1.5 mx-auto"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Esqueci minha Senha / Recuperar Acesso
          </button>
          <div className="pt-4 border-t border-neutral-900/40 text-center text-xs text-neutral-500 leading-relaxed font-sans">
            <p className="font-medium text-neutral-400">Desenvolvido e Elaborado por:</p>
            <p className="font-extrabold text-orange-500 text-sm tracking-wide">YURI CRUZ ©</p>
            <p className="text-[10px] uppercase font-bold tracking-widest text-neutral-600 mt-0.5">Versão Atualizada 2026</p>
          </div>
        </div>
      </div>

      {/* MODAL CADASTRO */}
      {showCadastro && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in max-h-[90vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900 mb-5">
              <div className="flex items-center gap-3 text-orange-500">
                <UserPlus className="w-6 h-6" />
                <div>
                  <h2 className="text-lg font-bold text-white">Criar Nova Conta</h2>
                  <p className="text-[11px] text-neutral-400">Arena do Competidor — Ficha Oficial de Inscrição</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCadastro(false)}
                className="text-neutral-500 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCadastro} className="space-y-6">
              {/* BLOCO 1: DADOS PESSOAIS */}
              <div className="space-y-3.5">
                <div className="flex items-center gap-2 pb-1 border-b border-neutral-800/80">
                  <UserIcon className="w-4 h-4 text-orange-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">1. Dados Pessoais</span>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Nome Completo *</label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
                    <input
                      type="text"
                      required
                      placeholder="Ex: JOÃO DA SILVA (Somente letras)"
                      value={cadNome}
                      onChange={(e) => setCadNome(e.target.value.replace(/[^a-zA-ZáàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ\s]/g, '').toUpperCase())}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:border-orange-500 outline-none uppercase font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">
                      CPF {cadMenorSemCpf ? '(Provisório INF-)' : '*'}
                    </label>
                    <input
                      type="text"
                      required={!cadMenorSemCpf}
                      disabled={cadMenorSemCpf}
                      placeholder={cadMenorSemCpf ? 'INF-00000000001 (CPF Provisório Autogerado)' : '000.000.000-00'}
                      value={cadMenorSemCpf ? 'Provisório (Gerado ao Salvar)' : cadCpf}
                      onChange={(e) => setCadCpf(formatCPF(e.target.value))}
                      className={`w-full text-white border rounded-xl py-2.5 px-4 text-sm outline-none transition ${
                        cadMenorSemCpf
                          ? 'bg-amber-500/10 text-amber-300 font-mono border-amber-500/40 cursor-not-allowed font-bold'
                          : 'bg-[#1a1a1a] focus:border-orange-500 ' +
                            (!cadMenorSemCpf && cadNascimento && calculateAge(cadNascimento) < 18 && cadResponsavelCpf && cadCpf && cadCpf.replace(/\D/g, '') === cadResponsavelCpf.replace(/\D/g, '')
                              ? 'border-red-500 bg-red-500/10 focus:border-red-500'
                              : cadCpf.replace(/\D/g, '').length === 11 && !isValidCPF(cadCpf)
                              ? 'border-red-500/80 focus:border-red-500'
                              : 'border-neutral-800')
                      }`}
                    />
                    {!cadMenorSemCpf && cadCpf.replace(/\D/g, '').length === 11 && !isValidCPF(cadCpf) && (
                      <span className="text-[10px] text-red-500 font-semibold block">CPF inválido</span>
                    )}
                    {!cadMenorSemCpf && cadNascimento && calculateAge(cadNascimento) < 18 && cadResponsavelCpf && cadCpf && cadCpf.replace(/\D/g, '') === cadResponsavelCpf.replace(/\D/g, '') && (
                      <span className="text-[10px] text-red-400 font-semibold block">CPF idêntico ao do Responsável Legal</span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Data Nascimento *</label>
                    <input
                      type="date"
                      required
                      max="9999-12-31"
                      value={cadNascimento}
                      onChange={(e) => {
                        let newDate = e.target.value;
                        if (newDate) {
                          const parts = newDate.split('-');
                          if (parts[0] && parts[0].length > 4) {
                            parts[0] = parts[0].slice(0, 4);
                            newDate = parts.join('-');
                          }
                        }
                        setCadNascimento(newDate);
                        if (newDate && calculateAge(newDate) >= 18) {
                          setCadMenorSemCpf(false);
                        }
                      }}
                      onInput={(e: React.FormEvent<HTMLInputElement>) => {
                        const target = e.currentTarget;
                        if (target.value) {
                          const parts = target.value.split('-');
                          if (parts[0] && parts[0].length > 4) {
                            parts[0] = parts[0].slice(0, 4);
                            target.value = parts.join('-');
                            setCadNascimento(target.value);
                          }
                        }
                      }}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none"
                    />
                  </div>
                </div>

                {/* REGRA 14.1: OPÇÃO CONDICIONAL PARA MENORES DE IDADE SEM CPF */}
                {cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/35 rounded-2xl text-left animate-fade-in space-y-1">
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-amber-300 font-bold select-none">
                      <input
                        type="checkbox"
                        checked={cadMenorSemCpf}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCadMenorSemCpf(checked);
                          if (checked) {
                            setCadCpf('');
                          }
                        }}
                        className="w-4 h-4 rounded border-amber-500/50 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500"
                      />
                      <span>O menor não possui CPF</span>
                    </label>
                    <p className="text-[10px] text-amber-400/90 pl-6 leading-relaxed">
                      Atleta menor de 18 anos sem CPF oficial. Será gerado um <strong>CPF Provisório</strong> exclusivo com 11 dígitos no padrão <span className="font-mono font-bold text-amber-300">INF-00000000001</span>, que poderá ser atualizado posteriormente pelo Mestre/Admin.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Gênero</label>
                    <select
                      value={cadGenero}
                      onChange={(e) => setCadGenero(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none cursor-pointer"
                    >
                      <option value="">Selecione o gênero...</option>
                      <option value="Masculino">Masculino</option>
                      <option value="Feminino">Feminino</option>
                      <option value="Outro">Outro</option>
                      <option value="Prefiro não informar">Prefiro não informar</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">
                      Telefone / WhatsApp {cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemPhone ? '' : '*'}
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
                      <input
                        type="tel"
                        disabled={!!(cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemPhone)}
                        required={!(cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemPhone)}
                        placeholder={cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemPhone ? 'Utilizará Tel. do Responsável' : '(11) 99999-9999'}
                        value={cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemPhone ? (cadResponsavelTelefone ? `${cadResponsavelTelefone} (Resp.)` : 'Utilizará Tel. do Responsável') : cadWhatsapp}
                        onChange={(e) => setCadWhatsapp(formatWhatsApp(e.target.value))}
                        className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-10 pr-3 text-sm focus:border-orange-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed ${
                          ((!cadNascimento || calculateAge(cadNascimento) >= 18) && cadWhatsapp && cadContatoEmergenciaTelefone && cadWhatsapp.replace(/\D/g, '') === cadContatoEmergenciaTelefone.replace(/\D/g, '')) ||
                          (cadNascimento && calculateAge(cadNascimento) < 18 && !cadMenorSemPhone && cadWhatsapp && cadResponsavelTelefone && cadWhatsapp.replace(/\D/g, '') === cadResponsavelTelefone.replace(/\D/g, ''))
                            ? 'border-red-500 bg-red-500/10 focus:border-red-500'
                            : 'border-neutral-800'
                        }`}
                      />
                    </div>
                    {cadNascimento && calculateAge(cadNascimento) < 18 && !cadMenorSemPhone && cadWhatsapp && cadResponsavelTelefone && cadWhatsapp.replace(/\D/g, '') === cadResponsavelTelefone.replace(/\D/g, '') && (
                      <span className="text-[10px] text-red-400 font-semibold block">Telefone idêntico ao do Responsável Legal</span>
                    )}
                  </div>
                </div>

                {cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && (
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-amber-300 font-bold select-none p-1.5 bg-amber-500/5 border border-amber-500/20 rounded-xl">
                    <input
                      type="checkbox"
                      checked={cadMenorSemPhone}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setCadMenorSemPhone(checked);
                        if (checked) {
                          setCadWhatsapp('');
                        }
                      }}
                      className="w-4 h-4 rounded border-amber-500/50 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500"
                    />
                    <span>O menor não possui telefone / WhatsApp próprio</span>
                  </label>
                )}

                <div className="space-y-1">
                  <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">
                    E-mail de Acesso {cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemEmail ? '' : '*'}
                  </label>
                  <EmailInputWithSuggestions
                    disabled={!!(cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemEmail)}
                    required={!(cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemEmail)}
                    placeholder={cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemEmail ? 'Utilizará E-mail do Responsável' : 'Ex: joao@email.com'}
                    value={cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && cadMenorSemEmail ? (cadResponsavelEmail ? `${cadResponsavelEmail} (Resp.)` : 'Utilizará E-mail do Responsável') : cadEmail}
                    onChange={(val) => setCadEmail(val)}
                  />
                  {cadNascimento && calculateAge(cadNascimento) < 18 && calculateAge(cadNascimento) >= 0 && (
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-amber-300 font-bold select-none p-1.5 bg-amber-500/5 border border-amber-500/20 rounded-xl mt-1.5">
                      <input
                        type="checkbox"
                        checked={cadMenorSemEmail}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCadMenorSemEmail(checked);
                          if (checked) {
                            setCadEmail('');
                          }
                        }}
                        className="w-4 h-4 rounded border-amber-500/50 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500"
                      />
                      <span>O menor não possui e-mail próprio</span>
                    </label>
                  )}
                </div>
              </div>

              {/* BLOCO 2: DADOS ESPORTIVOS */}
              <div className="space-y-3.5 pt-2 border-t border-neutral-900">
                <div className="flex items-center gap-2 pb-1 border-b border-neutral-800/80">
                  <Trophy className="w-4 h-4 text-orange-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">2. Dados Esportivos</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Tipo de Perfil *</label>
                    <select
                      required
                      value={cadTipo}
                      onChange={(e) => {
                        const val = e.target.value as any;
                        setCadTipo(val);
                        if (val === 'professor' || val === 'instrutor') {
                          setCadProfessorId('');
                        }
                      }}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none cursor-pointer ${
                        !cadTipo ? 'border-orange-500/50' : 'border-neutral-800'
                      }`}
                    >
                      <option value="">Selecione o perfil *</option>
                      <option value="aluno">Competidor</option>
                      <option value="professor">Professor(a)</option>
                      <option value="instrutor">Instrutor(a)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Graduação (Faixa) *</label>
                    <select
                      required
                      value={cadFaixa}
                      onChange={(e) => setCadFaixa(e.target.value)}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none cursor-pointer ${
                        !cadFaixa ? 'border-orange-500/50' : 'border-neutral-800'
                      }`}
                    >
                      <option value="">Selecione sua graduação *</option>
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

                <div className="space-y-1">
                  <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Academia / Equipe / Unidade</label>
                  <input
                    type="text"
                    placeholder="Ex: Arena Matriz - Centro"
                    value={cadAcademia}
                    onChange={(e) => setCadAcademia(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-4 text-sm focus:border-orange-500 outline-none uppercase font-medium"
                  />
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Data Início Treino *</label>
                    <input
                      type="date"
                      required
                      max="9999-12-31"
                      value={cadDataInicio}
                      onChange={(e) => {
                        let newDate = e.target.value;
                        if (newDate) {
                          const parts = newDate.split('-');
                          if (parts[0] && parts[0].length > 4) {
                            parts[0] = parts[0].slice(0, 4);
                            newDate = parts.join('-');
                          }
                        }
                        setCadDataInicio(newDate);
                      }}
                      onInput={(e: React.FormEvent<HTMLInputElement>) => {
                        const target = e.currentTarget;
                        if (target.value) {
                          const parts = target.value.split('-');
                          if (parts[0] && parts[0].length > 4) {
                            parts[0] = parts[0].slice(0, 4);
                            target.value = parts.join('-');
                            setCadDataInicio(target.value);
                          }
                        }
                      }}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none"
                    />
                  </div>

                  {/* FLUXO DE SELEÇÃO DE TURMAS DO ALUNO (MÚLTIPLAS TURMAS N:N) */}
                  {cadTipo === 'aluno' && (
                    <div className="space-y-3 p-3.5 bg-neutral-900/60 rounded-2xl border border-neutral-800">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-xs text-neutral-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                          <span>Turmas de Treino (1 ou mais turmas) *</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowAllTurmasInCad(!showAllTurmasInCad)}
                          className={`text-[11px] px-2.5 py-1 rounded-lg transition font-medium cursor-pointer ${
                            showAllTurmasInCad
                              ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                              : 'text-neutral-400 hover:text-white border border-neutral-800 bg-neutral-900'
                          }`}
                        >
                          {showAllTurmasInCad ? '✓ Ver por Professor' : 'Ver todas as turmas da academia'}
                        </button>
                      </div>

                      {showAllTurmasInCad ? (
                        /* MODO LISTA COMPLETA DE TODAS AS TURMAS */
                        <div className="space-y-2">
                          <div className="text-[11px] text-neutral-400">
                            Mostrando todas as turmas da academia. Marque qualquer combinação desejada:
                          </div>
                          {turmas.length === 0 ? (
                            <div className="p-3 bg-neutral-950/60 rounded-xl border border-neutral-850 text-neutral-500 text-xs text-center">
                              Nenhuma turma cadastrada no sistema.
                            </div>
                          ) : (
                            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                              {turmas.map((t) => {
                                const tIdStr = String(t.id);
                                const isSelected = cadTurmaIds.includes(tIdStr) || cadTurmaNomes.includes(t.nome);
                                const responsaveisText = getTurmaResponsaveisDisplay(t, usuarios);
                                return (
                                  <label
                                    key={t.id}
                                    className={`flex items-start gap-2.5 p-2.5 rounded-xl cursor-pointer transition select-none ${
                                      isSelected
                                        ? 'bg-orange-500/15 border border-orange-500/40 text-white shadow-sm'
                                        : 'bg-[#181818] hover:bg-neutral-900 border border-neutral-800 text-neutral-300'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          const nextIds = Array.from(new Set([...cadTurmaIds, tIdStr]));
                                          const nextNomes = Array.from(new Set([...cadTurmaNomes, t.nome]));
                                          setCadTurmaIds(nextIds);
                                          setCadTurmaNomes(nextNomes);
                                          setCadTurmaId(nextIds[0] || '');
                                          setCadTurmaNome(nextNomes[0] || '');
                                        } else {
                                          const nextIds = cadTurmaIds.filter((id) => id !== tIdStr);
                                          const nextNomes = cadTurmaNomes.filter((nome) => nome !== t.nome);
                                          setCadTurmaIds(nextIds);
                                          setCadTurmaNomes(nextNomes);
                                          setCadTurmaId(nextIds[0] || '');
                                          setCadTurmaNome(nextNomes[0] || '');
                                        }
                                      }}
                                      className="w-4 h-4 mt-0.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
                                    />
                                    <div className="min-w-0 flex-1 text-xs">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-white text-sm">{t.nome}</span>
                                        <span className="text-neutral-400 text-[11px] shrink-0">
                                          {t.horario || 'Horário flexível'}{t.dias || t.diaSemana ? ` • ${t.dias || t.diaSemana}` : ''}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-orange-400 font-medium mt-0.5">
                                        {responsaveisText}
                                      </div>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        /* FLUXO POR PROFESSOR CONFORME ESPECIFICAÇÃO */
                        <div className="space-y-3">
                          {/* 1. SELECIONAR PROFESSOR PRINCIPAL */}
                          <div className="space-y-1">
                            <label className="text-[11px] text-neutral-400 font-semibold uppercase tracking-wider block">
                              1. Selecione o Professor / Instrutor:
                            </label>
                            <select
                              value={cadPrimaryProfId}
                              onChange={(e) => {
                                const val = Number(e.target.value) || '';
                                setCadPrimaryProfId(val);
                                setCadProfessorId(val);
                                if (val) {
                                  setCadProfessorIds((prev) => Array.from(new Set([val, ...prev.filter((id) => id !== val)])));
                                } else {
                                  setCadProfessorIds((prev) => prev.filter((id) => id !== Number(cadPrimaryProfId)));
                                }
                              }}
                              className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none cursor-pointer"
                            >
                              <option value="">Selecione o Professor ou Instrutor...</option>
                              {availableProfessores.map((p) => {
                                const isUri = p.tipo === 'admin' || p.email === 'admin@admin.com' || p.nome.toLowerCase().includes('admin') || p.nome.toLowerCase().includes('uri cruz') || p.nome.toLowerCase().includes('yuri cruz');
                                return (
                                  <option key={p.id} value={p.id}>
                                    {isUri ? 'PROFESSOR YURI CRUZ' : `${p.nome} (${p.tipo === 'instrutor' ? 'Instrutor' : 'Professor'})`}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          {/* 2. MOSTRAR TURMAS DESSE PROFESSOR */}
                          {cadPrimaryProfId ? (
                            <div className="space-y-2 p-3 bg-neutral-950/60 rounded-xl border border-neutral-800/80">
                              <div className="flex items-center justify-between text-xs font-bold text-orange-400">
                                <span>Turmas de {usuarios.find((u) => u.id === Number(cadPrimaryProfId))?.nome || 'Professor'}</span>
                                <span className="text-[10px] text-neutral-400 font-normal">
                                  {getTurmasForProf(cadPrimaryProfId).length} turma(s)
                                </span>
                              </div>
                              {getTurmasForProf(cadPrimaryProfId).length === 0 ? (
                                <p className="text-xs text-neutral-500 italic">Nenhuma turma cadastrada para este professor.</p>
                              ) : (
                                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                  {getTurmasForProf(cadPrimaryProfId).map((t) => {
                                    const tIdStr = String(t.id);
                                    const isSelected = cadTurmaIds.includes(tIdStr) || cadTurmaNomes.includes(t.nome);
                                    const responsaveisText = getTurmaResponsaveisDisplay(t, usuarios);
                                    return (
                                      <label
                                        key={t.id}
                                        className={`flex items-start gap-2.5 p-2 rounded-xl cursor-pointer transition select-none ${
                                          isSelected
                                            ? 'bg-orange-500/15 border border-orange-500/40 text-white'
                                            : 'bg-[#181818] hover:bg-neutral-900 border border-neutral-800 text-neutral-300'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={isSelected}
                                          onChange={(e) => {
                                            if (e.target.checked) {
                                              const nextIds = Array.from(new Set([...cadTurmaIds, tIdStr]));
                                              const nextNomes = Array.from(new Set([...cadTurmaNomes, t.nome]));
                                              setCadTurmaIds(nextIds);
                                              setCadTurmaNomes(nextNomes);
                                              setCadTurmaId(nextIds[0] || '');
                                              setCadTurmaNome(nextNomes[0] || '');
                                            } else {
                                              const nextIds = cadTurmaIds.filter((id) => id !== tIdStr);
                                              const nextNomes = cadTurmaNomes.filter((nome) => nome !== t.nome);
                                              setCadTurmaIds(nextIds);
                                              setCadTurmaNomes(nextNomes);
                                              setCadTurmaId(nextIds[0] || '');
                                              setCadTurmaNome(nextNomes[0] || '');
                                            }
                                          }}
                                          className="w-4 h-4 mt-0.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
                                        />
                                        <div className="min-w-0 flex-1 text-xs">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="font-bold text-white text-sm">{t.nome}</span>
                                            <span className="text-neutral-400 text-[10px] shrink-0">
                                              {t.horario || 'Horário flexível'}{t.dias || t.diaSemana ? ` • ${t.dias || t.diaSemana}` : ''}
                                            </span>
                                          </div>
                                          <div className="text-[10px] text-orange-400 font-medium mt-0.5">
                                            {responsaveisText}
                                          </div>
                                        </div>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="p-3 bg-neutral-950/40 rounded-xl border border-neutral-850 text-neutral-500 text-xs text-center">
                              Selecione um professor acima para ver as turmas dele.
                            </div>
                          )}

                          {/* 4. OPÇÃO: QUERO TAMBÉM TREINAR EM TURMAS DE OUTRO PROFESSOR */}
                          <div className="pt-1">
                            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#181818] border border-neutral-800 hover:border-neutral-700 cursor-pointer transition select-none">
                              <input
                                type="checkbox"
                                checked={wantOtherProfessors}
                                onChange={(e) => {
                                  setWantOtherProfessors(e.target.checked);
                                  if (!e.target.checked) setCadSecondaryProfIds([]);
                                }}
                                className="w-4 h-4 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
                              />
                              <span className="text-xs font-medium text-neutral-200">
                                Quero também treinar em turmas de outro professor/instrutor
                              </span>
                            </label>
                          </div>

                          {/* 5 & 6. SELEÇÃO DE OUTRO PROFESSOR E SUAS TURMAS */}
                          {wantOtherProfessors && (
                            <div className="space-y-3 p-3 bg-neutral-950/80 rounded-xl border border-neutral-800 animate-fade-in">
                              <div className="space-y-1">
                                <label className="text-[11px] text-neutral-400 font-semibold uppercase tracking-wider block">
                                  Selecione outro Professor / Instrutor:
                                </label>
                                <select
                                  value=""
                                  onChange={(e) => {
                                    const id = Number(e.target.value);
                                    if (id && !cadSecondaryProfIds.includes(id)) {
                                      setCadSecondaryProfIds((prev) => [...prev, id]);
                                      setCadProfessorIds((prev) => Array.from(new Set([...prev, id])));
                                    }
                                  }}
                                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none cursor-pointer"
                                >
                                  <option value="">+ Adicionar outro Professor ou Instrutor...</option>
                                  {availableProfessores
                                    .filter((p) => p.id !== Number(cadPrimaryProfId) && !cadSecondaryProfIds.includes(p.id))
                                    .map((p) => {
                                      const isUri = p.tipo === 'admin' || p.email === 'admin@admin.com' || p.nome.toLowerCase().includes('admin') || p.nome.toLowerCase().includes('uri cruz') || p.nome.toLowerCase().includes('yuri cruz');
                                      return (
                                        <option key={p.id} value={p.id}>
                                          {isUri ? 'PROFESSOR YURI CRUZ' : `${p.nome} (${p.tipo === 'instrutor' ? 'Instrutor' : 'Professor'})`}
                                        </option>
                                      );
                                    })}
                                </select>
                              </div>

                              {cadSecondaryProfIds.map((secId) => {
                                const secProf = usuarios.find((u) => u.id === secId);
                                const secTurmas = getTurmasForProf(secId);
                                return (
                                  <div key={secId} className="space-y-2 p-3 bg-[#161616] rounded-xl border border-neutral-800">
                                    <div className="flex items-center justify-between text-xs font-bold text-amber-400">
                                      <span>Turmas de {secProf?.nome || 'Outro Professor'}</span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCadSecondaryProfIds((prev) => prev.filter((id) => id !== secId));
                                          setCadProfessorIds((prev) => prev.filter((id) => id !== secId));
                                        }}
                                        className="text-[10px] text-red-400 hover:text-red-300 font-semibold cursor-pointer"
                                      >
                                        ✕ Remover
                                      </button>
                                    </div>
                                    {secTurmas.length === 0 ? (
                                      <p className="text-xs text-neutral-500 italic">Nenhuma turma cadastrada para este professor.</p>
                                    ) : (
                                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                        {secTurmas.map((t) => {
                                          const tIdStr = String(t.id);
                                          const isSelected = cadTurmaIds.includes(tIdStr) || cadTurmaNomes.includes(t.nome);
                                          const responsaveisText = getTurmaResponsaveisDisplay(t, usuarios);
                                          return (
                                            <label
                                              key={t.id}
                                              className={`flex items-start gap-2.5 p-2 rounded-xl cursor-pointer transition select-none ${
                                                isSelected
                                                  ? 'bg-orange-500/15 border border-orange-500/40 text-white'
                                                  : 'bg-[#181818] hover:bg-neutral-900 border border-neutral-800 text-neutral-300'
                                              }`}
                                            >
                                              <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={(e) => {
                                                  if (e.target.checked) {
                                                    const nextIds = Array.from(new Set([...cadTurmaIds, tIdStr]));
                                                    const nextNomes = Array.from(new Set([...cadTurmaNomes, t.nome]));
                                                    setCadTurmaIds(nextIds);
                                                    setCadTurmaNomes(nextNomes);
                                                    setCadTurmaId(nextIds[0] || '');
                                                    setCadTurmaNome(nextNomes[0] || '');
                                                  } else {
                                                    const nextIds = cadTurmaIds.filter((id) => id !== tIdStr);
                                                    const nextNomes = cadTurmaNomes.filter((nome) => nome !== t.nome);
                                                    setCadTurmaIds(nextIds);
                                                    setCadTurmaNomes(nextNomes);
                                                    setCadTurmaId(nextIds[0] || '');
                                                    setCadTurmaNome(nextNomes[0] || '');
                                                  }
                                                }}
                                                className="w-4 h-4 mt-0.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
                                              />
                                              <div className="min-w-0 flex-1 text-xs">
                                                <div className="flex items-center justify-between gap-2">
                                                  <span className="font-bold text-white text-sm">{t.nome}</span>
                                                  <span className="text-neutral-400 text-[10px] shrink-0">
                                                    {t.horario || 'Horário flexível'}{t.dias || t.diaSemana ? ` • ${t.dias || t.diaSemana}` : ''}
                                                  </span>
                                                </div>
                                                <div className="text-[10px] text-orange-400 font-medium mt-0.5">
                                                  {responsaveisText}
                                                </div>
                                              </div>
                                            </label>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* RESUMO DE TURMAS SELECIONADAS */}
                      <div className="pt-2 border-t border-neutral-850 flex items-center justify-between text-xs">
                        <span className="text-neutral-400">Total de turmas selecionadas:</span>
                        <span className={`font-bold ${cadTurmaIds.length > 0 ? 'text-orange-400' : 'text-neutral-500'}`}>
                          {cadTurmaIds.length > 0 ? `✓ ${cadTurmaIds.length} turma(s)` : 'Nenhuma turma marcada'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* BLOCO 3: DADOS DE EMERGÊNCIA E RESPONSÁVEL LEGAL */}
              <div className="space-y-3.5 pt-2 border-t border-neutral-900">
                <div className="flex items-center gap-2 pb-1 border-b border-neutral-800/80">
                  <Phone className="w-4 h-4 text-orange-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">3. Responsável Legal e Contatos</span>
                </div>

                {/* REGRA INTELIGENTE RESPONSÁVEL LEGAL */}
                {cadNascimento ? (
                  (() => {
                    const userAge = calculateAge(cadNascimento);
                    const isMinor = userAge < 18 && userAge >= 0;

                    if (isMinor) {
                      return (
                        <div className="space-y-3 p-3.5 bg-amber-500/10 border border-amber-500/35 rounded-2xl animate-fade-in text-left">
                          <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
                            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                            <span>Atleta Menor de Idade ({userAge} anos) - Dados do Responsável Obrigatórios *</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            {/* Nome do Responsável */}
                            <div className="space-y-1">
                              <label className="text-[11px] text-neutral-300 font-semibold uppercase tracking-wider block flex items-center justify-between">
                                <span>Nome do Resp. Legal *</span>
                                <span className="text-[10px] text-amber-400 font-normal">(Pai/Mãe/Tutor)</span>
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="NOME COMPLETO DO RESPONSÁVEL"
                                value={cadResponsavelNome}
                                onChange={(e) => setCadResponsavelNome(e.target.value.toUpperCase())}
                                className="w-full bg-[#141414] text-white border border-amber-500/40 focus:border-amber-400 rounded-xl py-2 px-3 text-xs outline-none uppercase font-medium"
                              />
                            </div>

                            {/* CPF do Responsável */}
                            <div className="space-y-1">
                              <label className="text-[11px] text-neutral-300 font-semibold uppercase tracking-wider block">
                                CPF do Resp. Legal *
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="000.000.000-00"
                                value={cadResponsavelCpf}
                                onChange={(e) => setCadResponsavelCpf(formatCPF(e.target.value))}
                                className={`w-full bg-[#141414] text-white border rounded-xl py-2 px-3 text-xs outline-none font-mono ${
                                  !cadMenorSemCpf && cadCpf && cadResponsavelCpf && cadCpf.replace(/\D/g, '') === cadResponsavelCpf.replace(/\D/g, '')
                                    ? 'border-red-500 bg-red-500/10 focus:border-red-500'
                                    : 'border-amber-500/40 focus:border-amber-400'
                                }`}
                              />
                              {cadResponsavelCpf.replace(/\D/g, '').length === 11 && !isValidCPF(cadResponsavelCpf.replace(/\D/g, '')) && (
                                <span className="text-[10px] text-red-400 block font-semibold">CPF do responsável inválido!</span>
                              )}
                              {!cadMenorSemCpf && cadCpf && cadResponsavelCpf && cadCpf.replace(/\D/g, '') === cadResponsavelCpf.replace(/\D/g, '') && (
                                <p className="text-[11px] text-red-500 font-bold mt-1.5 bg-red-500/10 border border-red-500/30 p-2 rounded-lg leading-snug">
                                  Atenção! O CPF do responsável legal não pode ser igual ao CPF do menor. Informe um CPF diferente, ou marque a opção &quot;O menor não possui CPF&quot;.
                                </p>
                              )}
                            </div>

                            {/* Telefone do Responsável */}
                            <div className="space-y-1">
                              <label className="text-[11px] text-neutral-300 font-semibold uppercase tracking-wider block">
                                Tel. do Responsável *
                              </label>
                              <input
                                type="tel"
                                required
                                placeholder="(98) 99999-9999"
                                value={cadResponsavelTelefone}
                                onChange={(e) => setCadResponsavelTelefone(maskPhone(e.target.value))}
                                className={`w-full bg-[#141414] text-white border rounded-xl py-2 px-3 text-xs outline-none font-mono ${
                                  !cadMenorSemPhone && cadWhatsapp && cadResponsavelTelefone && cadWhatsapp.replace(/\D/g, '') === cadResponsavelTelefone.replace(/\D/g, '')
                                    ? 'border-red-500 bg-red-500/10 focus:border-red-500'
                                    : 'border-amber-500/40 focus:border-amber-400'
                                }`}
                              />
                              {!cadMenorSemPhone && cadWhatsapp && cadResponsavelTelefone && cadWhatsapp.replace(/\D/g, '') === cadResponsavelTelefone.replace(/\D/g, '') && (
                                <p className="text-[11px] text-red-500 font-bold mt-1.5 bg-red-500/10 border border-red-500/30 p-2 rounded-lg leading-snug">
                                  Atenção! O telefone do responsável legal não pode ser igual ao telefone do menor. Informe um número diferente, ou marque a opção &quot;O menor não possui telefone/WhatsApp próprio&quot;.
                                </p>
                              )}
                            </div>

                            {/* E-mail do Responsável */}
                            <div className="space-y-1">
                              <label className="text-[11px] text-neutral-300 font-semibold uppercase tracking-wider block">
                                E-mail do Resp. Legal *
                              </label>
                              <input
                                type="email"
                                required
                                placeholder="responsavel@email.com"
                                value={cadResponsavelEmail}
                                onChange={(e) => setCadResponsavelEmail(e.target.value.toLowerCase())}
                                className="w-full bg-[#141414] text-white border border-amber-500/40 focus:border-amber-400 rounded-xl py-2 px-3 text-xs outline-none"
                              />
                              {cadResponsavelEmail && !cadResponsavelEmail.includes('@') && (
                                <span className="text-[10px] text-red-400 block font-semibold">E-mail inválido</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    } else {
                      return (
                        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-300 text-xs flex items-center gap-2 font-medium text-left">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>Atleta Maior de Idade ({userAge} anos) — Isento da seção de Responsável Legal.</span>
                        </div>
                      );
                    }
                  })()
                ) : (
                  <div className="p-2.5 bg-neutral-800/40 border border-neutral-800 rounded-xl text-neutral-400 text-xs flex items-center gap-2 text-left">
                    <UserIcon className="w-4 h-4 shrink-0 text-neutral-500" />
                    <span>Informe a Data de Nascimento para aplicar as regras de Responsável Legal.</span>
                  </div>
                )}

                {/* Contatos de Emergência - Ocultos para menores de idade pois os dados do Responsável Legal já são preenchidos obrigatoriamente */}
                {(!cadNascimento || calculateAge(cadNascimento) >= 18) && (
                  <div className="grid grid-cols-2 gap-3 text-left">
                    <div className="space-y-1">
                      <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Contato Emergência (Falar com)</label>
                      <input
                        type="text"
                        placeholder="Ex: MÃE, PAI, CÔNJUGE"
                        value={cadContatoEmergenciaNome}
                        onChange={(e) => setCadContatoEmergenciaNome(e.target.value.toUpperCase())}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none uppercase font-medium"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Tel. Emergência</label>
                      <input
                        type="tel"
                        placeholder="(98) 99999-9999"
                        value={cadContatoEmergenciaTelefone}
                        onChange={(e) => setCadContatoEmergenciaTelefone(maskPhone(e.target.value))}
                        className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none font-mono ${
                          cadWhatsapp && cadContatoEmergenciaTelefone && cadWhatsapp.replace(/\D/g, '') === cadContatoEmergenciaTelefone.replace(/\D/g, '')
                            ? 'border-red-500 bg-red-500/10'
                            : 'border-neutral-800'
                        }`}
                      />
                      {cadWhatsapp && cadContatoEmergenciaTelefone && cadWhatsapp.replace(/\D/g, '') === cadContatoEmergenciaTelefone.replace(/\D/g, '') && (
                        <p className="text-[11px] text-red-500 font-bold mt-1.5 bg-red-500/10 border border-red-500/30 p-2 rounded-lg leading-snug">
                          Atenção! O número de emergência não pode ser igual ao número do WhatsApp. Informe um contato de emergência diferente.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* BLOCO 4: SEGURANÇA E ACESSO */}
              <div className="space-y-3.5 pt-2 border-t border-neutral-900">
                <div className="flex items-center gap-2 pb-1 border-b border-neutral-800/80">
                  <Lock className="w-4 h-4 text-orange-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">4. Segurança de Acesso</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Senha de Acesso *</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
                      <input
                        type={showCadPassword ? 'text' : 'password'}
                        required
                        placeholder="Letras e números"
                        value={cadSenha}
                        onChange={(e) => setCadSenha(e.target.value)}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-9 pr-8 text-xs focus:border-orange-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCadPassword(!showCadPassword)}
                        className="absolute right-2.5 top-2.5 text-neutral-500 hover:text-white transition"
                      >
                        {showCadPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Confirmar Senha *</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
                      <input
                        type={showCadPassword ? 'text' : 'password'}
                        required
                        placeholder="Repita a senha"
                        value={cadConfirmarSenha}
                        onChange={(e) => setCadConfirmarSenha(e.target.value)}
                        className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-9 pr-8 text-xs focus:border-orange-500 outline-none ${
                          cadConfirmarSenha && cadSenha !== cadConfirmarSenha
                            ? 'border-red-500 focus:border-red-500'
                            : 'border-neutral-800'
                        }`}
                      />
                    </div>
                    {cadConfirmarSenha && cadSenha !== cadConfirmarSenha && (
                      <span className="text-[10px] text-red-500 font-semibold block">Senhas não coincidem</span>
                    )}
                  </div>
                </div>

                {/* Animated Password Strength Meter */}
                <PasswordStrengthMeter password={cadSenha} />
              </div>

              {/* BLOCO 5: TERMOS OBRIGATÓRIOS E ACEITE */}
              <div className="space-y-3 pt-3 border-t border-neutral-900 text-left">
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-400 block flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  5. Aceite Obrigatório de Documentos Oficiais *
                </span>

                {/* RESOLUÇÃO DINÂMICA DOS 4 DOCUMENTOS-BASE OFICIAIS VIGENTES (.map) */}
                {(() => {
                  const userAge = cadNascimento ? calculateAge(cadNascimento) : null;
                  const isMinor = userAge !== null && userAge < 18;

                  return (
                    <div className="space-y-3">
                      {baseAccountDocs.map((doc, idx) => {
                        const isChecked = Boolean(acceptedDocIds[doc.id]);
                        return (
                          <div key={doc.id} className="bg-[#1c1c1c] p-3 rounded-xl border border-neutral-800 space-y-2">
                            <div className="flex items-start gap-2.5">
                              <input
                                type="checkbox"
                                id={`chk-doc-${doc.id}`}
                                required
                                checked={isChecked}
                                onChange={(e) => toggleAcceptedDoc(doc.id, e.target.checked)}
                                className="mt-1 w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
                              />
                              <label htmlFor={`chk-doc-${doc.id}`} className="text-xs text-neutral-200 leading-snug cursor-pointer font-medium">
                                <span className="inline-block text-[10px] font-black uppercase tracking-wider text-orange-400 bg-orange-500/10 px-1.5 py-0.5 rounded border border-orange-500/20 mr-1.5">
                                  Documento Oficial {idx + 1}
                                </span>
                                Li e aceito o <strong className="text-white">{doc.titulo} (v{doc.versao})</strong>.
                              </label>
                            </div>

                            <button
                              type="button"
                              onClick={() => setDocumentoParaVisualizar(doc)}
                              className="text-[11px] font-bold text-orange-400 hover:text-orange-300 underline flex items-center gap-1 ml-6 transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Visualizar Documento Completo
                            </button>
                          </div>
                        );
                      })}

                      {/* TERMO DE RESPONSABILIDADE DO RESPONSÁVEL LEGAL (QUANDO ATLETA MENOR DE IDADE) */}
                      {isMinor && docResponsavel && (
                        <div className="bg-amber-500/10 p-3 rounded-xl border border-amber-500/30 space-y-1.5 text-left animate-fade-in">
                          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold">
                            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                            <span>Atleta Menor de Idade — Representação Legal</span>
                          </div>
                          <p className="text-[11px] text-neutral-300 leading-relaxed">
                            Ao prosseguir com o cadastro, o Responsável Legal qualificado declara ciência e concordância integral com o{' '}
                            <strong className="text-white">{docResponsavel.titulo} (v{docResponsavel.versao})</strong> em nome do menor.
                          </p>
                          <button
                            type="button"
                            onClick={() => setDocumentoParaVisualizar(docResponsavel)}
                            className="text-[11px] font-bold text-amber-400 hover:text-amber-300 underline flex items-center gap-1 transition cursor-pointer pt-0.5"
                          >
                            <Eye className="w-3.5 h-3.5" /> Visualizar Termo do Responsável Legal
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="text-left text-xs bg-orange-500/5 border border-orange-500/15 rounded-xl p-3 text-neutral-400 leading-relaxed font-medium animate-fade-in">
                <span className="text-orange-500 font-extrabold mr-1">*</span>
                Campos marcados com asterisco são de preenchimento obrigatório.
              </div>

              <div className="flex gap-3 pt-4 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={() => {
                    setShowCadastro(false);
                    setAcceptedDocIds({});
                  }}
                  className="flex-1 border border-neutral-800 text-neutral-400 py-3 rounded-xl hover:text-white hover:border-neutral-700 transition font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    !allBaseDocsAccepted ||
                    !cadTipo ||
                    !cadFaixa ||
                    !cadNascimento ||
                    (!(Boolean(cadNascimento) && calculateAge(cadNascimento) < 18) && !cadMenorSemCpf && !cadCpf) ||
                    cadSenha !== cadConfirmarSenha ||
                    (Boolean(cadNascimento) && calculateAge(cadNascimento) < 18 && (
                      !cadResponsavelNome.trim() ||
                      !cadResponsavelCpf.trim() ||
                      !cadResponsavelTelefone.trim() ||
                      !cadResponsavelEmail.trim()
                    ))
                  }
                  className="flex-1 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition cursor-pointer"
                >
                  Solicitar Cadastro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE VISUALIZAÇÃO DE DOCUMENTO PARA CADASTRO */}
      {documentoParaVisualizar && (
        <div className="fixed inset-0 z-[1200] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-3xl w-full p-6 space-y-6 shadow-2xl relative max-h-[88vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
              <div className="flex items-center gap-3">
                <FileText className="w-6 h-6 text-orange-500" />
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wider">{documentoParaVisualizar.titulo}</h3>
                  <span className="text-xs text-neutral-400">Versão Oficial {documentoParaVisualizar.versao} — Arena do Competidor</span>
                </div>
              </div>

              <button
                onClick={() => setDocumentoParaVisualizar(null)}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white text-neutral-900 p-6 sm:p-8 rounded-2xl space-y-6 text-xs font-sans leading-relaxed border border-neutral-300">
              <div className="border-b border-neutral-300 pb-4 text-center space-y-2">
                <ContractLogoHeader />
                <h2 className="font-black text-base uppercase text-neutral-900">{documentoParaVisualizar.titulo}</h2>
                <p className="text-[10px] text-neutral-600">{documentoParaVisualizar.descricao}</p>
                <p className="text-[9px] font-mono text-neutral-500">Versão: {documentoParaVisualizar.versao} | Atualizado em: {documentoParaVisualizar.dataAtualizacao}</p>
              </div>

              <div className="space-y-4">
                {documentoParaVisualizar.capitulos.map((cap, i) => (
                  <div key={i} className="space-y-1.5 border-b border-neutral-200 pb-3 last:border-none">
                    <h3 className="font-black text-xs text-neutral-900 uppercase">{cap.titulo}</h3>
                    {cap.subtitulo && <h4 className="font-bold text-[11px] text-orange-600 uppercase">{cap.subtitulo}</h4>}
                    <p className="text-[11px] text-neutral-800 whitespace-pre-line text-justify">{cap.conteudo}</p>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-neutral-300 font-mono text-[9px] text-neutral-500 text-center">
                HASH SHA-256: {documentoParaVisualizar.hashSHA256 || 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-neutral-800">
              <button
                onClick={() => setDocumentoParaVisualizar(null)}
                className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs py-2 px-5 rounded-xl transition cursor-pointer"
              >
                Ciente / Voltar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EXPERIMENTAL */}
      {showExperimental && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900 mb-5">
              <div className="flex items-center gap-3 text-orange-500">
                <CalendarDays className="w-6 h-6" />
                <h2 className="text-xl font-bold text-white">Agendar Aula Experimental</h2>
              </div>
              <button
                type="button"
                onClick={handleCloseExperimental}
                className="text-neutral-500 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExperimental} className="space-y-3.5 max-h-[80vh] overflow-y-auto pr-1">
              {expError && (
                <div className="p-3 bg-red-500/10 border border-red-500/40 rounded-xl text-xs text-red-400 font-semibold text-left flex items-start gap-2">
                  <span className="text-red-500 font-bold">⚠️</span>
                  <span>{expError}</span>
                </div>
              )}

              {/* NOME COMPLETO */}
              <div className="space-y-1 text-left">
                <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">
                  Nome Completo do Competidor *
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
                  <input
                    type="text"
                    required
                    placeholder="DIGITE O NOME COMPLETO"
                    value={expNome}
                    onChange={(e) =>
                      setExpNome(
                        e.target.value
                          .replace(/[^a-zA-ZáàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ\s]/g, '')
                          .toUpperCase()
                      )
                    }
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:border-orange-500 outline-none font-semibold uppercase"
                  />
                </div>
              </div>

              {/* OPÇÃO MENOR DE IDADE */}
              <div className="bg-[#181818] p-3 rounded-xl border border-neutral-850 space-y-2 text-left">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-neutral-300 font-semibold">
                  <input
                    type="checkbox"
                    checked={expIsMenor}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setExpIsMenor(checked);
                      if (!checked) {
                        setExpMenorSemCpf(false);
                        setExpMenorSemTelefone(false);
                      }
                    }}
                    className="w-4 h-4 rounded text-orange-500 focus:ring-0 bg-neutral-900 border-neutral-700"
                  />
                  <span>Competidor é menor de idade</span>
                </label>

                {expIsMenor && (
                  <div className="pl-6 pt-1 space-y-2 border-t border-neutral-800/60 mt-1.5 text-xs text-neutral-400">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={expMenorSemCpf}
                        onChange={(e) => setExpMenorSemCpf(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-orange-500 bg-neutral-900 border-neutral-700"
                      />
                      <span>Não possui CPF próprio (Gerar CPF Provisório INF-)</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={expMenorSemTelefone}
                        onChange={(e) => setExpMenorSemTelefone(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-orange-500 bg-neutral-900 border-neutral-700"
                      />
                      <span>Não possui WhatsApp/telefone próprio (Usar do responsável)</span>
                    </label>
                  </div>
                )}
              </div>

              {/* CPF DO COMPETIDOR */}
              <div className="space-y-1 text-left">
                <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">
                  CPF do Competidor {expIsMenor && expMenorSemCpf ? '(Provisório INF-)' : '*'}
                </label>
                <input
                  type="text"
                  required={!expMenorSemCpf}
                  disabled={expIsMenor && expMenorSemCpf}
                  placeholder={expIsMenor && expMenorSemCpf ? 'INF-... (Gerado automaticamente)' : '000.000.000-00'}
                  value={expIsMenor && expMenorSemCpf ? 'INF- (Provisório autogerado)' : expCpf}
                  onChange={(e) => setExpCpf(formatCPF(e.target.value))}
                  className={`w-full text-white border rounded-xl py-2.5 px-4 text-sm outline-none transition font-mono ${
                    expIsMenor && expMenorSemCpf
                      ? 'bg-amber-500/10 text-amber-300 border-amber-500/40 cursor-not-allowed font-bold'
                      : expCpf.replace(/\D/g, '').length === 11
                      ? isValidCPF(expCpf)
                        ? 'border-emerald-500 bg-emerald-500/10 focus:border-emerald-500'
                        : 'border-red-500/80 bg-red-500/10 focus:border-red-500'
                      : 'bg-[#1a1a1a] border-neutral-800 focus:border-orange-500'
                  }`}
                />
                {!expMenorSemCpf && expCpf.replace(/\D/g, '').length === 11 && (
                  <span
                    className={`text-[10px] font-semibold block ${
                      isValidCPF(expCpf) ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {isValidCPF(expCpf) ? '✓ CPF Válido' : '✗ CPF Inválido'}
                  </span>
                )}
              </div>

              {/* CAMPOS DO RESPONSÁVEL (SE MENOR) */}
              {expIsMenor && (
                <div className="p-3 bg-neutral-900/60 border border-neutral-800 rounded-xl space-y-3 text-left animate-fade-in">
                  <div className="text-[11px] font-bold text-orange-400 uppercase tracking-wider">
                    Dados Obrigatórios do Responsável Legal
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-semibold uppercase block">
                      Nome do Responsável *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Nome do Pai/Mãe/Responsável"
                      value={expResponsavelNome}
                      onChange={(e) => setExpResponsavelNome(e.target.value.toUpperCase())}
                      className="w-full bg-[#141414] text-white border border-neutral-700 rounded-xl py-2 px-3 text-xs uppercase outline-none focus:border-orange-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] text-neutral-400 font-semibold uppercase block">
                        CPF do Responsável *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="000.000.000-00"
                        value={expResponsavelCpf}
                        onChange={(e) => setExpResponsavelCpf(formatCPF(e.target.value))}
                        className={`w-full bg-[#141414] text-white border rounded-xl py-2 px-3 text-xs font-mono outline-none ${
                          expResponsavelCpf.replace(/\D/g, '').length === 11
                            ? isValidCPF(expResponsavelCpf)
                              ? 'border-emerald-500 text-emerald-300'
                              : 'border-red-500 text-red-300'
                            : 'border-neutral-700 focus:border-orange-500'
                        }`}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-neutral-400 font-semibold uppercase block">
                        WhatsApp do Responsável *
                      </label>
                      <input
                        type="tel"
                        required={expMenorSemTelefone}
                        placeholder="(98) 99999-9999"
                        value={expResponsavelTelefone}
                        onChange={(e) => setExpResponsavelTelefone(maskPhone(e.target.value))}
                        className="w-full bg-[#141414] text-white border border-neutral-700 rounded-xl py-2 px-3 text-xs font-mono outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* DATA DA AULA EXPERIMENTAL */}
              <div className="space-y-1 text-left">
                <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">
                  Data da Aula Experimental *
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
                  <input
                    type="date"
                    required
                    value={expDataAula}
                    onChange={(e) => setExpDataAula(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:border-orange-500 outline-none"
                  />
                </div>
              </div>

              {/* WHATSAPP DO COMPETIDOR */}
              {(!expIsMenor || !expMenorSemTelefone) && (
                <div className="space-y-1 text-left">
                  <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">
                    WhatsApp do Competidor *
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
                    <input
                      type="tel"
                      required
                      placeholder="(98) 99999-9999"
                      value={expWhatsapp}
                      onChange={(e) => setExpWhatsapp(maskPhone(e.target.value))}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:border-orange-500 outline-none font-mono"
                    />
                  </div>
                </div>
              )}

              {/* HORÁRIO E TURMA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 text-left">
                  <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Horário Desejado *</label>
                  <select
                    required
                    value={expHorario}
                    onChange={(e) => handleExpHorarioChange(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none cursor-pointer"
                  >
                    <option value="">Selecione o Horário...</option>
                    {availableHorarios.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 text-left">
                  <label className="text-xs text-neutral-400 font-semibold uppercase tracking-wider block">Turma *</label>
                  <select
                    required
                    value={expTurma}
                    onChange={(e) => setExpTurma(e.target.value)}
                    disabled={!expHorario}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {!expHorario ? (
                      <option value="">Selecione o horário 1º...</option>
                    ) : (
                      <>
                        <option value="">Selecione a Turma...</option>
                        {turmasForSelectedHorario.map((t) => (
                          <option key={t.id} value={t.nome}>
                            {t.nome}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* DESTAQUE VISUAL CENTRALIZADO: PROFESSOR OU INSTRUTOR RESPONSÁVEL */}
              {selectedExpTurmaObj && (
                <div 
                  id="card-responsavel-aula-experimental"
                  className="p-3.5 sm:p-4 bg-gradient-to-b from-[#1c1c1c] via-[#161616] to-[#121212] border border-orange-500/30 rounded-2xl text-center shadow-lg transition-all duration-300 relative overflow-hidden animate-fade-in"
                >
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-[1px] bg-gradient-to-r from-transparent via-orange-500/60 to-transparent" />
                  
                  <div className="flex flex-col items-center justify-center gap-1">
                    <div className="flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-widest text-orange-400">
                      <GraduationCap className="w-3.5 h-3.5 text-orange-500" />
                      <span>AULA COM</span>
                    </div>

                    <div className="text-sm sm:text-base font-bold text-white tracking-wide break-words max-w-full px-2">
                      {expTurmaResponsible?.label || 'Responsável da aula não informado'}
                    </div>

                    {selectedExpTurmaObj.nome && (
                      <div className="text-[11px] text-neutral-400 font-medium mt-0.5">
                        Turma: <span className="text-neutral-300 font-semibold">{selectedExpTurmaObj.nome}</span>
                        {expHorario ? ` • ${expHorario}` : ''}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {availableHorarios.length === 0 && (
                <div className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl text-left font-medium">
                  ⚠️ Nenhuma turma/horário cadastrado pelo administrador no momento.
                </div>
              )}

              <div className="flex gap-3 pt-4 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={handleCloseExperimental}
                  className="flex-1 border border-neutral-800 text-neutral-400 py-3 rounded-xl hover:text-white hover:border-neutral-700 transition font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={availableHorarios.length === 0 || expLoading}
                  className="flex-1 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
                >
                  {expLoading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Agendando...
                    </>
                  ) : (
                    'Agendar Aula'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE SINALIZAÇÃO DE APROVAÇÃO PENDENTE */}
      {showApprovalModal && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-5 sm:p-8 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-center">
            <div className="bg-emerald-500/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6">
              <Shield className="w-8 h-8 text-emerald-500" />
            </div>

            <h2 className="text-2xl font-black text-white tracking-tight">Solicitação de Cadastro Enviada!</h2>
            
            <p className="text-neutral-300 text-sm mt-4 leading-relaxed">
              Olá, <strong className="text-white">{registeredInfo.nome}</strong>! Sua solicitação de cadastro como <strong className="text-orange-500">{registeredInfo.perfil}</strong> foi registrada no sistema com sucesso.
            </p>

            <p className="text-neutral-400 text-xs mt-3 leading-relaxed">
              Para garantir a segurança da nossa equipe, todos os cadastros precisam ser liberados e homologados antes do primeiro login. 
            </p>

            <div className="mt-5 p-4 bg-[#1a1a1a] rounded-xl border border-neutral-800 text-left space-y-1 text-xs">
              <span className="text-neutral-500 block uppercase font-bold tracking-widest text-[9px]">Aprovação Necessária por</span>
              <p className="text-neutral-200 font-semibold">
                {registeredInfo.responsavel === 'Administrador' ? 'Administrador Geral da Equipe' : `Professor(a) / Instrutor(a): ${registeredInfo.responsavel}`}
              </p>
            </div>

            {registeredInfo.cpf && (
              <div className="mt-3 p-3.5 bg-[#181818] rounded-xl border border-neutral-800 flex items-center justify-between gap-3 text-xs">
                <div className="text-left space-y-0.5">
                  <span className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-wider block">
                    {registeredInfo.isCpfProvisorio ? 'CPF Provisório Atribuído' : 'CPF Cadastrado'}
                  </span>
                  <span className="text-amber-400 font-mono font-black text-sm tracking-wide block">
                    {registeredInfo.cpf}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (registeredInfo.cpf) {
                      navigator.clipboard.writeText(registeredInfo.cpf);
                      setCopiedCpfSuccess(true);
                      setTimeout(() => setCopiedCpfSuccess(false), 2000);
                    }
                  }}
                  className="px-3 py-2 bg-orange-500/15 hover:bg-orange-500/25 text-orange-400 border border-orange-500/30 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 shadow-md"
                >
                  {copiedCpfSuccess ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-400 font-black">Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>📋 Copiar</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowApprovalModal(false)}
              className="mt-6 w-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition cursor-pointer"
            >
              Entendi, Voltar para o Login
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE RECUPERAÇÃO DE ACESSO */}
      {showRecuperarAcesso && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <div className="flex items-center gap-3 text-orange-500 mb-6 pb-2 border-b border-neutral-900">
              <KeyRound className="w-6 h-6" />
              <h2 className="text-lg font-bold text-white">Recuperar Acesso</h2>
            </div>
            
            <p className="text-xs text-neutral-400 mb-4 leading-relaxed">
              Informe seu CPF cadastrado no sistema para solicitar a recuperação do seu acesso.
            </p>

            <div className="space-y-4 mb-6">
              <div className="space-y-1">
                <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">CPF *</label>
                <input
                  type="text"
                  required
                  value={recuperarCpf}
                  onChange={(e) => setRecuperarCpf(formatCPF(e.target.value))}
                  placeholder="000.000.000-00"
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs focus:border-orange-500 outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowRecuperarAcesso(false);
                  setRecuperarCpf('');
                }}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => {
                  const isProvisorio = isProvisionalCpf(recuperarCpf);
                  const cleanCpf = isProvisorio ? recuperarCpf.trim().toUpperCase() : recuperarCpf.replace(/\D/g, '');
                  if (!isProvisorio && cleanCpf.length !== 11) {
                    alert('Por favor, informe um CPF válido com 11 dígitos.');
                    return;
                  }

                  // Verify if user exists in the database
                  const userExists = usuarios.some((u) => {
                    if (!u.cpf) return false;
                    if (isProvisorio) return u.cpf.trim().toUpperCase() === cleanCpf;
                    return !isProvisionalCpf(u.cpf) && u.cpf.replace(/\D/g, '') === cleanCpf;
                  });

                  if (!userExists) {
                    alert("O CPF informado não foi encontrado em nossa base de dados. Caso ainda não possua cadastro, acesse a opção 'Criar Conta' para realizar seu cadastro.");
                    return;
                  }

                  if (onSubmitRecuperacao) {
                    const success = onSubmitRecuperacao(recuperarCpf);
                    if (success === false) {
                      return;
                    }
                  }

                  alert('Solicitação enviada com sucesso. Aguarde a análise do suporte para reativação da sua conta ou redefinição da sua senha.');
                  setShowRecuperarAcesso(false);
                  setRecuperarCpf('');
                }}
                className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-orange-500/15 transition cursor-pointer"
              >
                Enviar Solicitação
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TELA DE ALTERAÇÃO OBRIGATÓRIA DE SENHA */}
      {showMandatoryReset && userToReset && (
        <div className="fixed inset-0 bg-[#0f0f0f] z-[1100] overflow-y-auto">
          <div className="min-h-full w-full flex flex-col items-center justify-center p-4 py-6 sm:py-8 relative">
            <div className="absolute inset-0 bg-radial-at-t from-orange-950/20 via-transparent to-transparent pointer-events-none login-bg-glow" />
            
            <div className="bg-[#141414] rounded-3xl p-5 sm:p-8 max-w-md w-full border border-neutral-800 shadow-2xl relative z-10 animate-fade-in my-4 text-left">
            <div className="bg-gradient-to-br from-orange-500 to-red-600 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-orange-500/20 overflow-hidden">
              <Lock className="w-8 h-8 text-white" />
            </div>

            <h2 className="text-2xl font-extrabold text-white text-center tracking-tight mb-2 uppercase">
              Alteração Obrigatória de Senha
            </h2>
            <p className="text-neutral-400 text-xs text-center leading-relaxed mb-6">
              Detectamos que você está acessando o sistema com uma senha temporária. Para sua segurança, você deve definir uma nova senha personalizada agora.
            </p>

            <form onSubmit={async (e) => {
              e.preventDefault();
              const trimmedNova = novaSenhaMandataria.trim();
              const trimmedConfirm = confirmacaoSenhaMandataria.trim();
              const isAdminUser = userToReset?.tipo === 'admin';

              if (isAdminUser) {
                if (trimmedNova.length < 3) {
                  alert('A nova senha deve ter no mínimo 3 caracteres.');
                  return;
                }
              } else {
                if (trimmedNova.length < 8) {
                  alert('A nova senha deve ter no mínimo 8 caracteres.');
                  return;
                }
                const hasLetter = /[a-zA-Z]/.test(trimmedNova);
                const hasNumber = /[0-9]/.test(trimmedNova);
                if (!hasLetter || !hasNumber) {
                  alert('A nova senha deve conter letras e números.');
                  return;
                }
              }

              if (trimmedNova === '1234567') {
                alert('A nova senha não pode ser igual à senha temporária 1234567.');
                return;
              }
              if (trimmedNova !== trimmedConfirm) {
                alert('As senhas informadas não coincidem. Verifique a confirmação.');
                return;
              }
              
              if (onMandatoryPasswordChange) {
                const resetToken = userToReset.token || (userToReset as any)?.token;
                const res = await onMandatoryPasswordChange(userToReset.id, trimmedNova, resetToken);
                if (res === false) {
                  return; // Stop if saving to Cloud SQL failed
                }
              }
              
              alert('✓ Senha atualizada com sucesso! Seu acesso foi liberado.');
              
              // Proceed with successful login preserving token for session
              const resetToken = userToReset.token || (userToReset as any)?.token;
              onLoginSuccess({ ...userToReset, senha: trimmedNova, token: resetToken });
              
              // Reset states
              setShowMandatoryReset(false);
              setUserToReset(null);
              setNovaSenhaMandataria('');
              setConfirmacaoSenhaMandataria('');
            }} className="space-y-4">
              
              <div className="space-y-1 text-left">
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block">Nova Senha</label>
                <div className="relative">
                  <input
                    type={showNovaSenhaMandataria ? 'text' : 'password'}
                    required
                    value={novaSenhaMandataria}
                    onChange={(e) => setNovaSenhaMandataria(e.target.value)}
                    placeholder={userToReset?.tipo === 'admin' ? 'Defina sua nova senha' : 'Mínimo 8 caracteres com letras e números'}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-3.5 pr-11 text-sm focus:border-orange-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNovaSenhaMandataria(!showNovaSenhaMandataria)}
                    className="absolute right-3.5 top-2.5 text-neutral-500 hover:text-white transition"
                  >
                    {showNovaSenhaMandataria ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
                  </button>
                </div>
                {userToReset?.tipo !== 'admin' && (
                  <div className="pt-1.5">
                    <PasswordStrengthMeter password={novaSenhaMandataria} />
                  </div>
                )}
              </div>

              <div className="space-y-1 text-left">
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block">Confirmar Nova Senha</label>
                <div className="relative">
                  <input
                    type={showConfirmacaoSenhaMandataria ? 'text' : 'password'}
                    required
                    value={confirmacaoSenhaMandataria}
                    onChange={(e) => setConfirmacaoSenhaMandataria(e.target.value)}
                    placeholder="Confirme a nova senha"
                    className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-3.5 pr-11 text-sm focus:border-orange-500 outline-none ${
                      confirmacaoSenhaMandataria && novaSenhaMandataria !== confirmacaoSenhaMandataria
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-neutral-800'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmacaoSenhaMandataria(!showConfirmacaoSenhaMandataria)}
                    className="absolute right-3.5 top-2.5 text-neutral-500 hover:text-white transition"
                  >
                    {showConfirmacaoSenhaMandataria ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
                  </button>
                </div>
                {confirmacaoSenhaMandataria && novaSenhaMandataria !== confirmacaoSenhaMandataria && (
                  <span className="text-[10px] text-red-500 font-semibold block">Senhas não coincidem</span>
                )}
              </div>

              <button
                type="submit"
                disabled={!isMandatoryPasswordValid}
                className={`w-full font-bold py-3 px-4 rounded-xl shadow-lg transition mt-2 ${
                  isMandatoryPasswordValid
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white shadow-orange-500/20 active:scale-[0.98] cursor-pointer'
                    : 'bg-neutral-800 text-neutral-500 cursor-not-allowed opacity-60 shadow-none'
                }`}
              >
                Salvar Alteração & Acessar
              </button>
            </form>
          </div>
        </div>
      </div>
      )}

      {/* MODAL BAIXAR APK */}
      {showDownloadApkModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 sm:p-7 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-center">
            {/* Botão Fechar X */}
            <button
              type="button"
              onClick={() => setShowDownloadApkModal(false)}
              className="absolute top-4 right-4 text-neutral-400 hover:text-white transition p-1.5 rounded-full hover:bg-neutral-800 cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Logo do Arena do Competidor */}
            <div 
              className={`w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center mx-auto mb-4 rounded-2xl overflow-hidden p-1 shadow-lg border transition-all duration-300 ${
                getLogoContainerStyle(activeTheme || 'orange')
              }`}
              style={activeTheme && activeTheme.startsWith('#') ? { backgroundColor: activeTheme } : undefined}
            >
              {logoError ? (
                <Shield className={`w-12 h-12 ${isColorVeryLight(activeTheme || 'orange') ? 'text-neutral-900' : 'text-white/90'}`} />
              ) : (
                <img 
                  src={getLogoSrc(activeTheme || 'orange')} 
                  alt="Arena do Competidor" 
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-contain" 
                />
              )}
            </div>

            {/* Título Principal */}
            <h2 className="text-lg sm:text-xl font-extrabold text-white mb-2 leading-snug">
              Agora o Arena do Competidor também está disponível para Android!
            </h2>

            {/* Mensagem Informativa */}
            <p className="text-neutral-300 text-xs sm:text-sm leading-relaxed mb-3">
              Tenha mais praticidade e facilidade para acessar o Arena do Competidor diretamente pelo seu dispositivo Android.
            </p>

            <p className="text-neutral-400 text-xs leading-relaxed mb-6 bg-neutral-900/80 p-3 rounded-xl border border-neutral-800/80">
              Instale o aplicativo oficial do Arena do Competidor no seu dispositivo Android.
            </p>

            {/* Botões do Modal */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleDownloadApk}
                className="w-full bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-orange-500/20 active:scale-[0.98] transition cursor-pointer flex items-center justify-center gap-2 text-sm"
              >
                <Download className="w-4 h-4" />
                BAIXAR APK
              </button>

              <button
                type="button"
                onClick={() => setShowDownloadApkModal(false)}
                className="w-full bg-transparent border border-neutral-800 hover:border-neutral-700 text-neutral-300 hover:text-white font-semibold py-2.5 px-4 rounded-xl transition cursor-pointer text-xs active:scale-[0.98]"
              >
                VOLTAR
              </button>
            </div>
          </div>
        </div>
      )}

      {showAiModal && (
        <AiCentralModal onClose={() => setShowAiModal(false)} />
      )}
      </div>
    </div>
  );
}
