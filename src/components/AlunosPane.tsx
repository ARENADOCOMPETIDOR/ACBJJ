import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Student, User, UserRole, isAdultPerson, ClassUnit } from '../types';
import { isStrictAdmin, isStudentAssignedToProfessor, resolveTurmasForCadastro, getTurmaResponsaveisDisplay } from '../utils/authorizationUtils';
import { getTurmaOperationalResponsible, cleanProfessorBaseName } from '../utils/professorUtils';
import {
  Search,
  UserCheck,
  Shield,
  Phone,
  Mail,
  MessageCircle,
  AlertTriangle,
  Key,
  Users,
  Award,
  Edit,
  Trash2,
  Check,
  BookOpen,
  Calendar,
} from 'lucide-react';
import { maskPhone, formatDateBR } from '../utils/formatters';
import {
  isProvisionalCpf,
  maskCPF,
  isValidCPF,
  isSyntheticEmail,
  getCleanDisplayEmail,
  formatUserDisplayEmail,
} from '../utils/cpfUtils';
import { isAlunoOperacional, findCanonicalStudentForUser } from '../utils/operationalEligibility';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { formatFaixaDisplay, getFaixaBadgeColor } from '../utils/carteirinhaUtils';

interface AlunosPaneProps {
  currentUser?: User;
  alunos: Student[];
  turmas?: ClassUnit[];
  onAddAluno?: (
    aluno: Omit<
      Student,
      | 'id'
      | 'usuarioId'
      | 'checkins'
      | 'pontosCompeticao'
      | 'notaAvaliacao'
      | 'mediaGeral'
      | 'medalhasOuro'
      | 'medalhasPrata'
      | 'medalhasBronze'
    >,
    fotoBase64: string
  ) => void;
  onToggleStatus: (id: number) => void;
  onDeletarAluno: (id: number) => void;
  onChangePassword?: (alunoId: number, novaSenha: string) => void;
  onDeletarUsuario?: (id: number) => void;
  onChangeUserPassword?: (id: any, novaSenha: string) => Promise<boolean> | void;
  onAprovarUsuario?: (id: number) => void;
  isAdmin?: boolean;
  onUpdateAluno?: (id: number, updatedFields: Partial<Student> & { tipo?: UserRole }) => Promise<boolean> | void;
  onUpdateUsuario?: (id: number, updatedFields: Partial<User> & { turma?: string; turmaId?: string; turmaIds?: string[]; turmas?: string[]; dataInicioTreino?: string; professorResponsavelId?: number; professorResponsavelNome?: string }) => Promise<boolean> | void;
  usuarios?: User[];
  onAddAuditLog?: (
    acao: string,
    entidade: string,
    detalhes: string,
    dadosAnt?: any,
    dadosNovos?: any
  ) => void;
}

export default function AlunosPane({
  currentUser,
  alunos,
  turmas = [],
  onToggleStatus,
  onDeletarAluno,
  onChangePassword,
  onDeletarUsuario,
  onChangeUserPassword,
  onAprovarUsuario,
  isAdmin = false,
  onUpdateAluno,
  onUpdateUsuario,
  usuarios = [],
  onAddAuditLog,
}: AlunosPaneProps) {
  // Active Quadro Tab: 'alunos' | 'professores' | 'instrutores'
  const [activeQuadro, setActiveQuadro] = useState<'alunos' | 'professores' | 'instrutores'>('alunos');

  // Delete Modal State
  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    nome: string;
    tipoEntidade: 'aluno' | 'usuario';
  } | null>(null);

  // Password Reset Modal State
  const [resetTarget, setResetTarget] = useState<{
    id: number;
    alunoId?: number;
    userId?: number | string;
    nome: string;
    isAluno: boolean;
    tipoLabel?: string;
  } | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetType, setResetType] = useState<'manual' | 'padrao'>('manual');
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);

  // Edit Student Modal State
  const [studentToEdit, setStudentToEdit] = useState<Student | null>(null);
  const [editNome, setEditNome] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editNaoPossuiEmail, setEditNaoPossuiEmail] = useState(false);
  const [editCpf, setEditCpf] = useState('');
  const [editDataNascimento, setEditDataNascimento] = useState('');
  const [editFaixa, setEditFaixa] = useState('');
  const [editStudentTipo, setEditStudentTipo] = useState<UserRole>('aluno');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editNaoPossuiWhatsapp, setEditNaoPossuiWhatsapp] = useState(false);
  const [editDataInicioTreino, setEditDataInicioTreino] = useState('');
  const [editTurma, setEditTurma] = useState('');
  const [editTurmaId, setEditTurmaId] = useState('');
  const [editTurmas, setEditTurmas] = useState<string[]>([]);
  const [editTurmaIds, setEditTurmaIds] = useState<string[]>([]);
  const [editContatoEmergenciaNome, setEditContatoEmergenciaNome] = useState('');
  const [editContatoEmergenciaTelefone, setEditContatoEmergenciaTelefone] = useState('');
  const [editProfId, setEditProfId] = useState<number | ''>('');
  const [editProfNome, setEditProfNome] = useState('');

  // User/Professor/Instrutor Edit State
  const [userToEdit, setUserToEdit] = useState<User | null>(null);
  const [editUserNome, setEditUserNome] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserNaoPossuiEmail, setEditUserNaoPossuiEmail] = useState(false);
  const [editUserCpf, setEditUserCpf] = useState('');
  const [editUserDataNascimento, setEditUserDataNascimento] = useState('');
  const [editUserFaixa, setEditUserFaixa] = useState('');
  const [editUserWhatsapp, setEditUserWhatsapp] = useState('');
  const [editUserNaoPossuiWhatsapp, setEditUserNaoPossuiWhatsapp] = useState(false);
  const [editUserTipo, setEditUserTipo] = useState<UserRole>('professor');
  const [editUserTurma, setEditUserTurma] = useState('');
  const [editUserTurmaId, setEditUserTurmaId] = useState('');
  const [editUserTurmas, setEditUserTurmas] = useState<string[]>([]);
  const [editUserTurmaIds, setEditUserTurmaIds] = useState<string[]>([]);
  const [editUserDataInicioTreino, setEditUserDataInicioTreino] = useState('');
  const [editUserContatoEmergenciaNome, setEditUserContatoEmergenciaNome] = useState('');
  const [editUserContatoEmergenciaTelefone, setEditUserContatoEmergenciaTelefone] = useState('');

  const handleStartEditUser = (user: User) => {
    setUserToEdit(user);
    setEditUserNome(user.nome || '');

    const userRawEmail = user.email || '';
    const userHasNoEmail = Boolean(user.naoPossuiEmail || isSyntheticEmail(userRawEmail));
    setEditUserNaoPossuiEmail(userHasNoEmail);
    setEditUserEmail(userHasNoEmail ? '' : userRawEmail);

    setEditUserCpf(user.cpf || '');
    setEditUserDataNascimento(user.dataNascimento || '');
    setEditUserFaixa(user.faixa || 'Faixa Preta');
    setEditUserWhatsapp(user.whatsapp || '');
    setEditUserTipo(user.tipo || 'professor');
    setEditUserContatoEmergenciaNome(user.contatoEmergenciaNome || '');
    setEditUserContatoEmergenciaTelefone(user.contatoEmergenciaTelefone || '');

    const matchedStudent = findCanonicalStudentForUser(user, alunos);

    if (matchedStudent) {
      const studentRawEmail = matchedStudent.email || '';
      if (!userRawEmail && studentRawEmail) {
        const studentHasNoEmail = Boolean(matchedStudent.naoPossuiEmail || isSyntheticEmail(studentRawEmail));
        setEditUserNaoPossuiEmail(studentHasNoEmail);
        setEditUserEmail(studentHasNoEmail ? '' : studentRawEmail);
      }
    }

    setEditUserNaoPossuiWhatsapp(Boolean(user.naoPossuiWhatsapp || matchedStudent?.naoPossuiWhatsapp || (!user.whatsapp && !matchedStudent?.whatsapp)));

    // União de todas as fontes possíveis de vínculo de turma (mesmo padrão do card de exibição)
    const userTurmaIds = new Set<string>();
    if (Array.isArray((user as any).turmaIds)) {
      ((user as any).turmaIds as any[]).forEach((id) => { if (id) userTurmaIds.add(String(id).trim()); });
    }
    if (Array.isArray((matchedStudent as any)?.turmaIds)) {
      ((matchedStudent as any).turmaIds as any[]).forEach((id) => { if (id) userTurmaIds.add(String(id).trim()); });
    }
    const userTurmaNames = new Set<string>();
    if (Array.isArray((user as any).turmas)) {
      ((user as any).turmas as any[]).forEach((name) => { if (name) userTurmaNames.add(String(name).trim().toLowerCase()); });
    }
    if (Array.isArray((matchedStudent as any)?.turmas)) {
      ((matchedStudent as any).turmas as any[]).forEach((name) => { if (name) userTurmaNames.add(String(name).trim().toLowerCase()); });
    }
    if ((user as any).turmaId) userTurmaIds.add(String((user as any).turmaId).trim());
    if ((matchedStudent as any)?.turmaId) userTurmaIds.add(String((matchedStudent as any).turmaId).trim());
    if ((user as any).turma && typeof (user as any).turma === 'string') {
      (user as any).turma.split(',').forEach((s: string) => { if (s.trim()) userTurmaNames.add(s.trim().toLowerCase()); });
    }
    if ((matchedStudent as any)?.turma && typeof (matchedStudent as any).turma === 'string') {
      (matchedStudent as any).turma.split(',').forEach((s: string) => { if (s.trim()) userTurmaNames.add(s.trim().toLowerCase()); });
    }

    const enrolledUserTurmas = turmas.filter((t) =>
      userTurmaIds.has(String(t.id)) || userTurmaNames.has((t.nome || '').trim().toLowerCase())
    );

    const userValidInitIds = enrolledUserTurmas.map((t) => String(t.id));
    const userValidInitNomes = enrolledUserTurmas.map((t) => t.nome);

    setEditUserTurma(userValidInitNomes[0] || '');
    setEditUserTurmaId(userValidInitIds[0] || '');
    setEditUserTurmas(userValidInitNomes);
    setEditUserTurmaIds(userValidInitIds);
    setEditUserDataInicioTreino(matchedStudent?.dataInicioTreino || user.dataInicioTreino || '');
  };

  const handleStartEdit = (aluno: Student) => {
    setStudentToEdit(aluno);
    setEditNome(aluno.nome || '');

    const matchedUser = usuarios.find((u) => {
      if (aluno.usuarioId != null && Number(u.id) === Number(aluno.usuarioId)) return true;
      if (Number(u.id) === Number(aluno.id)) return true;
      if (aluno.cpf && u.cpf && (isProvisionalCpf(aluno.cpf) ? u.cpf.toUpperCase() === aluno.cpf.toUpperCase() : u.cpf.replace(/\D/g, '') === aluno.cpf.replace(/\D/g, ''))) return true;
      if (aluno.email && !isSyntheticEmail(aluno.email) && u.email && !isSyntheticEmail(u.email) && u.email.trim().toLowerCase() === aluno.email.trim().toLowerCase()) return true;
      return false;
    });

    const rawEmail = aluno.email || matchedUser?.email || '';
    const hasNoEmail = Boolean(aluno.naoPossuiEmail || matchedUser?.naoPossuiEmail || isSyntheticEmail(rawEmail));
    setEditNaoPossuiEmail(hasNoEmail);
    setEditEmail(hasNoEmail ? '' : rawEmail);

    setEditCpf(aluno.cpf || '');
    setEditDataNascimento(aluno.dataNascimento || '');
    setEditFaixa(aluno.faixa || 'Branca');
    setEditWhatsapp(aluno.whatsapp || '');
    setEditDataInicioTreino(aluno.dataInicioTreino || '');

    setEditNaoPossuiWhatsapp(Boolean(aluno.naoPossuiWhatsapp || matchedUser?.naoPossuiWhatsapp || (!aluno.whatsapp && !matchedUser?.whatsapp)));

    // União de todas as fontes possíveis de vínculo de turma (mesmo padrão do card de exibição)
    const studentTurmaIds = new Set<string>();
    if (Array.isArray(aluno.turmaIds)) {
      aluno.turmaIds.forEach((id) => { if (id) studentTurmaIds.add(String(id).trim()); });
    }
    if (Array.isArray(matchedUser?.turmaIds)) {
      (matchedUser.turmaIds as any[]).forEach((id) => { if (id) studentTurmaIds.add(String(id).trim()); });
    }
    const studentTurmaNames = new Set<string>();
    if (Array.isArray(aluno.turmas)) {
      aluno.turmas.forEach((name) => { if (name) studentTurmaNames.add(String(name).trim().toLowerCase()); });
    }
    if (Array.isArray(matchedUser?.turmas)) {
      (matchedUser.turmas as any[]).forEach((name) => { if (name) studentTurmaNames.add(String(name).trim().toLowerCase()); });
    }
    if ((aluno as any).turmaId) studentTurmaIds.add(String((aluno as any).turmaId).trim());
    if ((matchedUser as any)?.turmaId) studentTurmaIds.add(String((matchedUser as any).turmaId).trim());
    if ((aluno as any).turma && typeof (aluno as any).turma === 'string') {
      (aluno as any).turma.split(',').forEach((s: string) => { if (s.trim()) studentTurmaNames.add(s.trim().toLowerCase()); });
    }
    if ((matchedUser as any)?.turma && typeof (matchedUser as any).turma === 'string') {
      (matchedUser as any).turma.split(',').forEach((s: string) => { if (s.trim()) studentTurmaNames.add(s.trim().toLowerCase()); });
    }

    const enrolledTurmas = turmas.filter((t) =>
      studentTurmaIds.has(String(t.id)) || studentTurmaNames.has((t.nome || '').trim().toLowerCase())
    );

    const validInitIds = enrolledTurmas.map((t) => String(t.id));
    const validInitNomes = enrolledTurmas.map((t) => t.nome);

    let initialProfId: number | '' = aluno.professorResponsavelId ? Number(aluno.professorResponsavelId) : '';
    let initialProfNome = aluno.professorResponsavelNome || '';

    if (!initialProfId && matchedUser?.professorResponsavelId) {
      initialProfId = Number(matchedUser.professorResponsavelId);
    }
    if (!initialProfNome && (matchedUser as any)?.professorResponsavelNome) {
      initialProfNome = (matchedUser as any).professorResponsavelNome;
    }

    if (!initialProfId && initialProfNome) {
      const cleanNome = cleanProfessorBaseName(initialProfNome).toLowerCase();
      const foundU = usuarios.find((u) => cleanProfessorBaseName(u.nome).toLowerCase() === cleanNome);
      if (foundU) {
        initialProfId = foundU.id;
        initialProfNome = foundU.nome;
      }
    }

    if (!initialProfId && validInitIds.length > 0) {
      const matchedT = turmas.find((t) => validInitIds.includes(String(t.id)));
      if (matchedT) {
        const resp = getTurmaOperationalResponsible(matchedT, usuarios);
        if (resp?.user) {
          initialProfId = resp.user.id;
          initialProfNome = resp.user.nome;
        } else if (matchedT.instrutorId) {
          initialProfId = Number(matchedT.instrutorId) || '';
          initialProfNome = matchedT.instrutorNome || '';
        } else if (matchedT.professorId) {
          initialProfId = Number(matchedT.professorId) || '';
          initialProfNome = matchedT.professorNome || '';
        }
      }
    }

    setEditTurma(validInitNomes[0] || '');
    setEditTurmaId(validInitIds[0] || '');
    setEditTurmas(validInitNomes);
    setEditTurmaIds(validInitIds);
    setEditContatoEmergenciaNome(aluno.contatoEmergenciaNome || '');
    setEditContatoEmergenciaTelefone(aluno.contatoEmergenciaTelefone || '');
    setEditProfId(initialProfId);
    setEditProfNome(initialProfNome);

    setEditStudentTipo((matchedUser?.tipo as UserRole) || (aluno as any).tipo || 'aluno');
  };

  const handleEditProfChange = (selectedId: number | '') => {
    setEditProfId(selectedId);
    if (!selectedId) {
      setEditProfNome('');
      return;
    }
    const selectedUser = usuarios.find((u) => u.id === selectedId);
    setEditProfNome(selectedUser ? selectedUser.nome : '');
  };

  // Independent Filters
  const [searchAluno, setSearchAluno] = useState('');
  const [statusAlunoFilter, setStatusAlunoFilter] = useState<'todos' | 'ativo' | 'inativo'>('todos');

  const [searchProf, setSearchProf] = useState('');
  const [statusProfFilter, setStatusProfFilter] = useState<'todos' | 'ativo' | 'inativo'>('todos');

  const [searchInstr, setSearchInstr] = useState('');
  const [statusInstrFilter, setStatusInstrFilter] = useState<'todos' | 'ativo' | 'inativo'>('todos');

  // Helper for WhatsApp URL
  const getWhatsAppUrl = (phone?: string) => {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, '');
    if (!digits) return null;
    const fullDigits = digits.length <= 11 ? `55${digits}` : digits;
    return `https://wa.me/${fullDigits}`;
  };

  const isGlobalAdmin = isStrictAdmin(currentUser);

  // STRICT PROFILE DISTRIBUTION
  // 1. Quadro de Alunos: ONLY show approved operational student records (driven by canonical users.tipo)
  const competidoresAlunos = alunos.filter((a) => {
    if (!isAlunoOperacional(a, usuarios)) {
      return false;
    }

    // For Professors and Instructors: only show their own linked students
    if (!isGlobalAdmin) {
      if (!isStudentAssignedToProfessor(a, currentUser)) {
        return false;
      }
    }

    return true;
  });

  const filteredAlunos = competidoresAlunos.filter((a) => {
    const term = searchAluno.toLowerCase();
    const matchesTerm =
      a.nome.toLowerCase().includes(term) ||
      a.faixa.toLowerCase().includes(term) ||
      (a.cpf && a.cpf.includes(term));
    const matchesStatus =
      statusAlunoFilter === 'todos' ||
      (statusAlunoFilter === 'ativo' && a.ativo) ||
      (statusAlunoFilter === 'inativo' && !a.ativo);
    return matchesTerm && matchesStatus;
  });

  // 2. Quadro de Professores: ONLY approved users registered as professor or admin
  const profList = usuarios.filter((u) => {
    if (u.tipo !== 'professor' && u.tipo !== 'admin') return false;
    // Exclude explicitly unapproved accounts from Gestão
    if (u.aprovado === false) return false;

    // EXCEÇÃO ESPECÍFICA REGRA 2: Na tela Gestão de Cadastro dentro do Quadro de Professores, a conta YURI CRUZ / URI CRUZ NÃO deverá aparecer.
    const isUriCruz =
      u.email === 'uricruz@gmail.com' ||
      u.email === 'smerelatorios@gmail.com' ||
      u.email === 'admin@admin.com' ||
      u.nome.toUpperCase().includes('YURI CRUZ') ||
      u.nome.toUpperCase().includes('URI CRUZ') ||
      u.nome.toUpperCase().includes('ADMINISTRADOR') ||
      u.tipo === 'admin';
    if (isUriCruz) return false;

    // For Professors and Instructors: never show ADMINISTRADOR accounts, and only show their own profile
    if (currentUser && currentUser.tipo !== 'admin') {
      if (u.id !== currentUser.id) {
        return false;
      }
    }
    return true;
  });

  const filteredProfs = profList.filter((p) => {
    const term = searchProf.toLowerCase();
    const cleanProfEmail = getCleanDisplayEmail(p.email);
    const matchesTerm =
      p.nome.toLowerCase().includes(term) ||
      (cleanProfEmail && cleanProfEmail.toLowerCase().includes(term)) ||
      (p.faixa && p.faixa.toLowerCase().includes(term));
    const matchesStatus =
      statusProfFilter === 'todos' ||
      (statusProfFilter === 'ativo' && p.aprovado !== false) ||
      (statusProfFilter === 'inativo' && p.aprovado === false);
    return matchesTerm && matchesStatus;
  });

  // 3. Quadro de Instrutores: ONLY approved users registered as instrutor
  const instrList = usuarios.filter((u) => {
    if (u.tipo !== 'instrutor') return false;
    // Exclude explicitly unapproved accounts from Gestão
    if (u.aprovado === false) return false;

    // For Professors and Instructors: only show their own profile
    if (currentUser && currentUser.tipo !== 'admin') {
      if (u.id !== currentUser.id) {
        return false;
      }
    }
    return true;
  });
  const filteredInstrs = instrList.filter((i) => {
    const term = searchInstr.toLowerCase();
    const cleanInstrEmail = getCleanDisplayEmail(i.email);
    const matchesTerm =
      i.nome.toLowerCase().includes(term) ||
      (cleanInstrEmail && cleanInstrEmail.toLowerCase().includes(term)) ||
      (i.faixa && i.faixa.toLowerCase().includes(term));
    const matchesStatus =
      statusInstrFilter === 'todos' ||
      (statusInstrFilter === 'ativo' && i.aprovado !== false) ||
      (statusInstrFilter === 'inativo' && i.aprovado === false);
    return matchesTerm && matchesStatus;
  });

  // Metrics calculation
  const totalAlunosAtivos = competidoresAlunos.filter((a) => a.ativo).length;
  const totalAlunosInativos = competidoresAlunos.filter((a) => !a.ativo).length;
  const totalAlunosEvasao = competidoresAlunos.filter((a) => (a.checkins?.length || 0) < 2).length;
  const totalAlunosPendentes = competidoresAlunos.filter((a) => !a.ativo).length;

  const totalProfsAtivos = profList.filter((p) => p.aprovado !== false).length;
  const totalProfsInativos = profList.filter((p) => p.aprovado === false).length;

  const totalInstrsAtivos = instrList.filter((i) => i.aprovado !== false).length;
  const totalInstrsInativos = instrList.filter((i) => i.aprovado === false).length;

  return (
    <div className="space-y-6 text-left">
      {/* HEADER DAS SEÇÕES E MÓDULO */}
      <div className="bg-[#141414] p-4 sm:p-5 rounded-2xl border border-neutral-800 shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-neutral-900 pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
              <Users className="w-5 h-5 text-orange-500" />
              Gestão de Cadastrados
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Gerenciamento unificado isolado por perfis oficiais do sistema (Alunos, Professores e Instrutores).
            </p>
          </div>

          <span className="text-[10px] font-bold text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
            RBAC Sincronizado
          </span>
        </div>

        {resetSuccessMessage && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 p-3 rounded-xl text-xs font-bold flex items-center justify-between animate-fade-in">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400" />
              <span>{resetSuccessMessage}</span>
            </div>
            <button
              onClick={() => setResetSuccessMessage(null)}
              className="text-emerald-400 hover:text-white text-xs font-black cursor-pointer ml-4"
            >
              ✕
            </button>
          </div>
        )}

        {/* SUB-TABS SELECTOR FOR THE 3 QUADROS */}
        {isGlobalAdmin ? (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setActiveQuadro('alunos')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-extrabold text-xs transition cursor-pointer whitespace-nowrap border ${
                activeQuadro === 'alunos'
                  ? 'bg-orange-600 text-white border-orange-500 shadow-lg shadow-orange-600/20'
                  : 'bg-[#1a1a1a] text-neutral-400 hover:text-white border-neutral-800'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Quadro de Alunos ({competidoresAlunos.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveQuadro('professores')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-extrabold text-xs transition cursor-pointer whitespace-nowrap border ${
                activeQuadro === 'professores'
                  ? 'bg-orange-600 text-white border-orange-500 shadow-lg shadow-orange-600/20'
                  : 'bg-[#1a1a1a] text-neutral-400 hover:text-white border-neutral-800'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>Quadro de Professores ({profList.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveQuadro('instrutores')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-extrabold text-xs transition cursor-pointer whitespace-nowrap border ${
                activeQuadro === 'instrutores'
                  ? 'bg-orange-600 text-white border-orange-500 shadow-lg shadow-orange-600/20'
                  : 'bg-[#1a1a1a] text-neutral-400 hover:text-white border-neutral-800'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>Quadro de Instrutores ({instrList.length})</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between py-1 text-xs">
            <span className="flex items-center gap-2 px-4 py-2 bg-orange-500/10 border border-orange-500/20 rounded-xl text-orange-400 font-bold">
              <UserCheck className="w-4 h-4 text-orange-500" />
              Quadro de Seus Alunos ({competidoresAlunos.length})
            </span>
          </div>
        )}
      </div>

      {/* 1. QUADRO DE ALUNOS */}
      {activeQuadro === 'alunos' && (
        <div className="bg-[#141414] p-4 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-6">
          {/* INDICADORES INDIVIDUAIS */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Ativos</span>
              <span className="text-xl font-black text-emerald-400 block">{totalAlunosAtivos}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Inativos</span>
              <span className="text-xl font-black text-red-400 block">{totalAlunosInativos}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Matriculados</span>
              <span className="text-xl font-black text-white block">{competidoresAlunos.length}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-amber-400 tracking-wider block">Risco Evasão</span>
              <span className="text-xl font-black text-amber-400 block">{totalAlunosEvasao}</span>
            </div>
          </div>

          {/* FILTROS */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-neutral-900">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3.5 top-3.5 text-neutral-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Buscar por nome, faixa, CPF..."
                value={searchAluno}
                onChange={(e) => setSearchAluno(e.target.value)}
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-xs focus:border-orange-500 outline-none transition"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={statusAlunoFilter}
                onChange={(e) => setStatusAlunoFilter(e.target.value as any)}
                className="bg-[#1a1a1a] text-neutral-300 font-bold text-xs py-2 px-3 rounded-xl border border-neutral-800 outline-none cursor-pointer"
              >
                <option value="todos">Todos os Status</option>
                <option value="ativo">Somente Ativos</option>
                <option value="inativo">Somente Inativos</option>
              </select>
            </div>
          </div>

          {/* LISTA DE ALUNOS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAlunos.length > 0 ? (
              filteredAlunos.map((aluno) => {
                const matchedUser = usuarios.find((u) => {
                  if (aluno.usuarioId && Number(u.id) === Number(aluno.usuarioId)) return true;
                  if (aluno.cpf && u.cpf && !aluno.cpf.startsWith('INF-') && !u.cpf.startsWith('INF-') && aluno.cpf.replace(/\D/g, '') === u.cpf.replace(/\D/g, '')) return true;
                  return false;
                });

                const rawEmail = aluno.email || matchedUser?.email || '';
                const cleanEmail = getCleanDisplayEmail(rawEmail);
                const hasNoEmail = Boolean(aluno.naoPossuiEmail || matchedUser?.naoPossuiEmail || !cleanEmail);
                const emailDisplay = cleanEmail;
                const phoneDisplay = aluno.whatsapp || matchedUser?.whatsapp || '';
                const waUrl = getWhatsAppUrl(phoneDisplay);
                const isAdminAccount = matchedUser?.tipo === 'admin' || matchedUser?.email === 'admin@admin.com';

                return (
                  <div
                    key={aluno.id}
                    className="bg-[#1a1a1a] p-4.5 rounded-2xl border border-neutral-800 space-y-3.5 hover:border-neutral-700 transition shadow-sm text-left"
                  >
                    {/* 1. Nome & Badge Perfil & Avatar */}
                    <div className="flex items-center gap-3">
                      {aluno.fotoPerfil ? (
                        <img
                          src={aluno.fotoPerfil}
                          alt={aluno.nome}
                          className="w-12 h-12 rounded-full object-cover border-2 border-neutral-800 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-neutral-800 border-2 border-neutral-700 flex items-center justify-center text-sm font-black text-neutral-400 shrink-0 uppercase">
                          {aluno.nome.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-white text-sm truncate">{aluno.nome}</h4>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          {isAdminAccount ? (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-red-600/20 text-red-400 border border-red-500/30">
                              Mestre / Admin
                            </span>
                          ) : (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              Competidor
                            </span>
                          )}
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${getFaixaBadgeColor(aluno.faixa)}`}>
                            {formatFaixaDisplay(aluno.faixa)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 2. Status Acesso & CPF */}
                    <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-neutral-850">
                      <div>
                        <span className="text-[9px] text-neutral-500 uppercase font-bold block">Status Acesso</span>
                        <span className={`font-bold ${aluno.ativo ? 'text-emerald-400' : 'text-red-400'}`}>
                          {aluno.ativo ? 'Ativo' : 'Inativo'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 justify-between">
                          <span className="text-[9px] text-neutral-500 uppercase font-bold block">CPF</span>
                          {(aluno.cpf?.startsWith('INF-') || aluno.isCpfProvisorio) && (
                            <span className="bg-amber-500/20 text-amber-400 text-[8px] font-black px-1.5 py-0.5 rounded border border-amber-500/30 uppercase tracking-wider whitespace-nowrap shrink-0">
                              IIP Provisório
                            </span>
                          )}
                        </div>
                        {aluno.cpf?.startsWith('INF-') || aluno.isCpfProvisorio ? (
                          <span className="font-mono text-amber-300 text-[11px] font-bold truncate block mt-0.5" title={`Identificador Provisório (IIP): ${aluno.cpf}`}>
                            {aluno.cpf}
                          </span>
                        ) : (
                          <span className="font-mono text-neutral-300 text-[11px] truncate block mt-0.5">{aluno.cpf || 'Não cadastrado'}</span>
                        )}
                      </div>
                    </div>

                    {/* 3. Contatos: Telefone (Esquerda com WhatsApp) & E-mail (Direita) */}
                    <div className="bg-neutral-950/80 p-2.5 rounded-xl border border-neutral-850/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[9px] text-neutral-500 uppercase font-bold flex items-center gap-1">
                          <Phone className="w-3 h-3 text-neutral-400" />
                          Telefone / WA
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-white text-[11px] truncate">{phoneDisplay || 'N/A'}</span>
                          {waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white transition shrink-0"
                              title="Abrir WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="p-1 rounded-md bg-neutral-900 text-neutral-600 shrink-0 cursor-not-allowed" title="Sem WhatsApp">
                              <MessageCircle className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[9px] text-neutral-500 uppercase font-bold flex items-center gap-1">
                          <Mail className="w-3 h-3 text-neutral-400" />
                          E-mail
                        </span>
                        {hasNoEmail ? (
                          <span className="text-neutral-500 italic text-[11px] block">
                            Não possui e-mail
                          </span>
                        ) : (
                          <span className="font-mono text-neutral-300 text-[11px] truncate block" title={emailDisplay}>
                            {emailDisplay}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* TURMAS MATRICULADAS (MÚLTIPLAS TURMAS N:N COM PROFESSORES/INSTRUTORES DE CADA TURMA) */}
                    {(() => {
                      const studentTurmaIds = new Set<string>();
                      if (Array.isArray(aluno.turmaIds)) {
                        aluno.turmaIds.forEach((id) => { if (id) studentTurmaIds.add(String(id)); });
                      }
                      if (Array.isArray(matchedUser?.turmaIds)) {
                        matchedUser.turmaIds.forEach((id) => { if (id) studentTurmaIds.add(String(id)); });
                      }
                      const studentTurmaNames = new Set<string>();
                      if (Array.isArray(aluno.turmas)) {
                        aluno.turmas.forEach((name) => { if (name) studentTurmaNames.add(name.trim().toLowerCase()); });
                      }
                      if (Array.isArray(matchedUser?.turmas)) {
                        matchedUser.turmas.forEach((name) => { if (name) studentTurmaNames.add(name.trim().toLowerCase()); });
                      }
                      if (aluno.turmaId) studentTurmaIds.add(String(aluno.turmaId));
                      if (matchedUser?.turmaId) studentTurmaIds.add(String(matchedUser.turmaId));
                      if (aluno.turma) aluno.turma.split(',').forEach((s) => studentTurmaNames.add(s.trim().toLowerCase()));
                      if (matchedUser?.turma) matchedUser.turma.split(',').forEach((s) => studentTurmaNames.add(s.trim().toLowerCase()));

                      const enrolledTurmas = turmas.filter((t) =>
                        studentTurmaIds.has(String(t.id)) || studentTurmaNames.has((t.nome || '').trim().toLowerCase())
                      );

                      return (
                        <div className="bg-neutral-950/60 p-2.5 rounded-xl border border-neutral-850 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[9px] text-neutral-400 uppercase font-bold flex items-center gap-1">
                              <BookOpen className="w-3 h-3 text-orange-400" />
                              Turmas de Treino
                            </span>
                            <span className="text-[9px] font-bold text-orange-400">
                              {enrolledTurmas.length} vinculada{enrolledTurmas.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          {enrolledTurmas.length > 0 ? (
                            <div className="space-y-1">
                              {enrolledTurmas.map((t) => {
                                const respText = getTurmaResponsaveisDisplay(t, usuarios);
                                return (
                                  <div
                                    key={t.id}
                                    className="flex items-center justify-between gap-1.5 text-[11px] bg-neutral-900/80 px-2 py-1.5 rounded-lg border border-neutral-800"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <span className="font-bold text-white block truncate">{t.nome}</span>
                                      <span className="text-[10px] text-neutral-400 block truncate">
                                        {t.horario || 'Horário flexível'}{t.diaSemana || t.dias ? ` • ${t.diaSemana || t.dias}` : ''}
                                      </span>
                                    </div>
                                    <span className="text-[10px] text-orange-400 font-semibold bg-orange-500/10 px-1.5 py-0.5 rounded border border-orange-500/20 shrink-0">
                                      {respText}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-neutral-500 text-[11px] italic block">Nenhuma turma vinculada</span>
                          )}
                        </div>
                      );
                    })()}

                    {/* RESPONSÁVEL LEGAL (SE HOUVER E FOR MENOR DE IDADE) */}
                    {(() => {
                      const isStudentMinor = (aluno.cpf && aluno.cpf.startsWith('INF-')) || aluno.isCpfProvisorio || !isAdultPerson({
                        dataNascimento: aluno.dataNascimento || matchedUser?.dataNascimento,
                        cpf: aluno.cpf || matchedUser?.cpf,
                        tipo: matchedUser?.tipo || 'aluno',
                      });
                      const respNome = isStudentMinor ? (aluno.responsavelNome || matchedUser?.responsavelNome) : undefined;
                      if (!isStudentMinor || !respNome) return null;

                      const respCpf = aluno.responsavelCpf || matchedUser?.responsavelCpf;
                      const respTel = aluno.responsavelTelefone || matchedUser?.responsavelTelefone;
                      const respEmail = aluno.responsavelEmail || matchedUser?.responsavelEmail;

                      return (
                        <div className="bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/25 text-[11px] text-amber-300 space-y-1">
                          <span className="text-[9px] uppercase font-bold text-amber-400 block tracking-wider">Responsável Legal</span>
                          <p className="font-extrabold text-white truncate">{respNome}</p>
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-neutral-300 font-mono">
                            {respCpf && <span>CPF: {respCpf}</span>}
                            {respTel && <span>Tel: {respTel}</span>}
                            {respEmail && <span className="col-span-2 text-neutral-400 truncate">Email: {respEmail}</span>}
                          </div>
                        </div>
                      );
                    })()}

                    {/* 4. Action buttons */}
                    <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-900/60">
                      {(isAdmin || !isGlobalAdmin) && (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(aluno)}
                          className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/20 cursor-pointer transition whitespace-nowrap"
                        >
                          <Edit className="w-3 h-3" />
                          Editar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleStatus(aluno.id)}
                        className={`w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg transition whitespace-nowrap cursor-pointer ${
                          aluno.ativo
                            ? 'bg-red-500/15 hover:bg-red-600/20 text-red-400 border border-red-500/10'
                            : 'bg-emerald-500/15 hover:bg-emerald-600/20 text-emerald-400 border border-emerald-500/10'
                        }`}
                      >
                        {aluno.ativo ? 'Desativar' : 'Ativar'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const matchingUser = usuarios.find(
                            (u) =>
                              (aluno.usuarioId && Number(u.id) === Number(aluno.usuarioId)) ||
                              (aluno.cpf && u.cpf && u.cpf.replace(/\D/g, '') === aluno.cpf.replace(/\D/g, '')) ||
                              (aluno.email && u.email && u.email.trim().toLowerCase() === aluno.email.trim().toLowerCase())
                          );
                          const targetUserId = matchingUser ? matchingUser.id : (aluno.usuarioId || aluno.id);
                          setResetTarget({
                            id: aluno.id,
                            alunoId: aluno.id,
                            userId: targetUserId,
                            nome: aluno.nome,
                            isAluno: true,
                            tipoLabel: 'Aluno',
                          });
                          setResetPassword('');
                          setResetType('manual');
                        }}
                        className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-neutral-800 hover:bg-orange-500 text-neutral-300 hover:text-white border border-neutral-700 hover:border-orange-500 cursor-pointer transition whitespace-nowrap"
                        title="Reset Manual de Senha"
                      >
                        <Key className="w-3 h-3 text-orange-400" />
                        Reset Senha
                      </button>

                      {isGlobalAdmin && !isAdminAccount && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget({ id: aluno.id, nome: aluno.nome, tipoEntidade: 'aluno' });
                          }}
                          className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-red-600/10 hover:bg-red-600 text-red-400 hover:text-white border border-red-600/20 cursor-pointer transition whitespace-nowrap"
                          title="Excluir Cadastro"
                        >
                          <Trash2 className="w-3 h-3" />
                          Excluir
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full text-center py-8 text-neutral-500 text-xs italic">
                Nenhum aluno encontrado no Quadro de Alunos.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. QUADRO DE PROFESSORES */}
      {activeQuadro === 'professores' && (
        <div className="bg-[#141414] p-4 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-6">
          {/* INDICADORES */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Total Professores</span>
              <span className="text-xl font-black text-white block">{profList.length}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider block">Ativos / Aprovados</span>
              <span className="text-xl font-black text-emerald-400 block">{totalProfsAtivos}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-red-400 tracking-wider block">Inativos / Pendentes</span>
              <span className="text-xl font-black text-red-400 block">{totalProfsInativos}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Turmas Vinculadas</span>
              <span className="text-xl font-black text-orange-400 block">Todas as Turmas</span>
            </div>
            <div className="col-span-2 sm:col-span-1 bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Modalidades</span>
              <span className="text-xl font-black text-amber-400 block">Jiu-Jitsu</span>
            </div>
          </div>

          {/* FILTROS */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-neutral-900">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3.5 top-3.5 text-neutral-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Buscar professor por nome, e-mail..."
                value={searchProf}
                onChange={(e) => setSearchProf(e.target.value)}
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-xs focus:border-orange-500 outline-none transition"
              />
            </div>

            <select
              value={statusProfFilter}
              onChange={(e) => setStatusProfFilter(e.target.value as any)}
              className="bg-[#1a1a1a] text-neutral-300 font-bold text-xs py-2 px-3 rounded-xl border border-neutral-800 outline-none cursor-pointer"
            >
              <option value="todos">Todos os Status</option>
              <option value="ativo">Somente Aprovados</option>
              <option value="inativo">Somente Pendentes/Inativos</option>
            </select>
          </div>

          {/* LISTA DE PROFESSORES */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProfs.length > 0 ? (
              filteredProfs.map((prof) => {
                const isAdminAccount = prof.tipo === 'admin' || prof.email === 'admin@admin.com';
                const waUrl = getWhatsAppUrl(prof.whatsapp);

                return (
                  <div key={prof.id} className="bg-[#1a1a1a] p-4.5 rounded-2xl border border-neutral-800 space-y-3.5 hover:border-neutral-700 transition shadow-sm text-left">
                    {/* 1. Nome & Perfil Badge & Avatar */}
                    <div className="flex items-center gap-3">
                      {prof.fotoPerfil ? (
                        <img
                          src={prof.fotoPerfil}
                          alt={prof.nome}
                          className="w-12 h-12 rounded-full object-cover border-2 border-neutral-800 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className={`w-12 h-12 rounded-full flex items-center justify-center font-black text-base shrink-0 uppercase border-2 ${
                          isAdminAccount
                            ? 'bg-red-500/10 border-red-500/30 text-red-400'
                            : 'bg-orange-500/10 border-orange-500/30 text-orange-400'
                        }`}>
                          {prof.nome.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-white text-sm truncate">{prof.nome}</h4>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          {isAdminAccount ? (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-red-600/20 text-red-400 border border-red-500/30">
                              Mestre / Admin
                            </span>
                          ) : (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30">
                              Mestre / Professor
                            </span>
                          )}
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${getFaixaBadgeColor(prof.faixa || 'Faixa Preta')}`}>
                            {formatFaixaDisplay(prof.faixa || 'Faixa Preta')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 2. Status Acesso & Funçao */}
                    <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-neutral-850">
                      <div>
                        <span className="text-[9px] text-neutral-500 uppercase font-bold block">Status Acesso</span>
                        <span className={`font-bold ${prof.aprovado ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {prof.aprovado ? 'Aprovado' : 'Pendente'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] text-neutral-500 uppercase font-bold block">Perfil Sistema</span>
                        <span className="font-bold text-white text-[11px] capitalize">{isAdminAccount ? 'Admin Principal' : prof.tipo}</span>
                      </div>
                    </div>

                    {/* 3. Contatos: Telefone (Esquerda com WhatsApp) & E-mail (Direita) */}
                    <div className="bg-neutral-950/80 p-2.5 rounded-xl border border-neutral-850/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[9px] text-neutral-500 uppercase font-bold flex items-center gap-1">
                          <Phone className="w-3 h-3 text-neutral-400" />
                          Telefone / WA
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-white text-[11px] truncate">{prof.whatsapp || 'N/A'}</span>
                          {waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white transition shrink-0"
                              title="Abrir WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="p-1 rounded-md bg-neutral-900 text-neutral-600 shrink-0 cursor-not-allowed" title="Sem WhatsApp">
                              <MessageCircle className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[9px] text-neutral-500 uppercase font-bold flex items-center gap-1">
                          <Mail className="w-3 h-3 text-neutral-400" />
                          E-mail
                        </span>
                        {prof.naoPossuiEmail || isSyntheticEmail(prof.email) || !getCleanDisplayEmail(prof.email) ? (
                          <span className="text-neutral-500 italic text-[11px] block">
                            Não possui e-mail
                          </span>
                        ) : (
                          <span className="font-mono text-neutral-300 text-[11px] truncate block" title={prof.email}>
                            {prof.email}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 4. Action buttons */}
                    <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-900/60">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleStartEditUser(prof)}
                          className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/20 cursor-pointer transition whitespace-nowrap"
                        >
                          <Edit className="w-3 h-3" />
                          Editar
                        </button>
                      )}

                      {onAprovarUsuario && (
                        <button
                          type="button"
                          onClick={() => onAprovarUsuario(prof.id)}
                          className={`w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg transition whitespace-nowrap cursor-pointer ${
                            prof.aprovado
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-amber-500/15 hover:bg-amber-500 text-amber-400 hover:text-white border border-amber-500/20'
                          }`}
                        >
                          {prof.aprovado ? 'Aprovado' : 'Aprovar'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget({
                            id: prof.id,
                            alunoId: undefined,
                            userId: prof.id,
                            nome: prof.nome,
                            isAluno: false,
                            tipoLabel: 'Professor',
                          });
                          setResetPassword('');
                          setResetType('manual');
                        }}
                        className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-neutral-800 hover:bg-orange-500 text-neutral-300 hover:text-white border border-neutral-700 hover:border-orange-500 cursor-pointer transition whitespace-nowrap"
                      >
                        <Key className="w-3 h-3 text-orange-400" />
                        Reset Senha
                      </button>

                      {!isAdminAccount && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget({ id: prof.id, nome: prof.nome, tipoEntidade: 'usuario' });
                          }}
                          className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-red-600/10 hover:bg-red-600 text-red-400 hover:text-white border border-red-600/20 cursor-pointer transition whitespace-nowrap"
                        >
                          <Trash2 className="w-3 h-3" />
                          Excluir
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full text-center py-8 text-neutral-500 text-xs italic">
                Nenhum mestre ou professor cadastrado.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. QUADRO DE INSTRUTORES */}
      {activeQuadro === 'instrutores' && (
        <div className="bg-[#141414] p-4 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-6">
          {/* INDICADORES */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Total Instrutores</span>
              <span className="text-xl font-black text-white block">{instrList.length}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider block">Ativos / Aprovados</span>
              <span className="text-xl font-black text-emerald-400 block">{totalInstrsAtivos}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-red-400 tracking-wider block">Inativos / Pendentes</span>
              <span className="text-xl font-black text-red-400 block">{totalInstrsInativos}</span>
            </div>
            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Turmas Auxiliares</span>
              <span className="text-xl font-black text-orange-400 block">Infantil / Iniciantes</span>
            </div>
            <div className="col-span-2 sm:col-span-1 bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-1">
              <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Especialidades</span>
              <span className="text-xl font-black text-amber-400 block">Fundamentos</span>
            </div>
          </div>

          {/* FILTROS */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-neutral-900">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3.5 top-3.5 text-neutral-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Buscar instrutor por nome, e-mail..."
                value={searchInstr}
                onChange={(e) => setSearchInstr(e.target.value)}
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-xs focus:border-orange-500 outline-none transition"
              />
            </div>

            <select
              value={statusInstrFilter}
              onChange={(e) => setStatusInstrFilter(e.target.value as any)}
              className="bg-[#1a1a1a] text-neutral-300 font-bold text-xs py-2 px-3 rounded-xl border border-neutral-800 outline-none cursor-pointer"
            >
              <option value="todos">Todos os Status</option>
              <option value="ativo">Somente Aprovados</option>
              <option value="inativo">Somente Pendentes/Inativos</option>
            </select>
          </div>

          {/* LISTA DE INSTRUTORES */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredInstrs.length > 0 ? (
              filteredInstrs.map((instr) => {
                const isAdminAccount = instr.tipo === 'admin' || instr.email === 'admin@admin.com';
                const waUrl = getWhatsAppUrl(instr.whatsapp);

                return (
                  <div key={instr.id} className="bg-[#1a1a1a] p-4.5 rounded-2xl border border-neutral-800 space-y-3.5 hover:border-neutral-700 transition shadow-sm text-left">
                    {/* 1. Nome & Perfil Badge & Avatar */}
                    <div className="flex items-center gap-3">
                      {instr.fotoPerfil ? (
                        <img
                          src={instr.fotoPerfil}
                          alt={instr.nome}
                          className="w-12 h-12 rounded-full object-cover border-2 border-neutral-800 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-amber-500/10 border-2 border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-base shrink-0 uppercase">
                          {instr.nome.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-white text-sm truncate">{instr.nome}</h4>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          {isAdminAccount ? (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-red-600/20 text-red-400 border border-red-500/30">
                              Mestre / Admin
                            </span>
                          ) : (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              Instrutor
                            </span>
                          )}
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${getFaixaBadgeColor(instr.faixa || 'Faixa Marrom')}`}>
                            {formatFaixaDisplay(instr.faixa || 'Faixa Marrom')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 2. Status Acesso & Função */}
                    <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-neutral-850">
                      <div>
                        <span className="text-[9px] text-neutral-500 uppercase font-bold block">Status Acesso</span>
                        <span className={`font-bold ${instr.aprovado ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {instr.aprovado ? 'Aprovado' : 'Pendente'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] text-neutral-500 uppercase font-bold block">Função</span>
                        <span className="font-bold text-white text-[11px]">Auxiliar / Instrutor</span>
                      </div>
                    </div>

                    {/* 3. Contatos: Telefone (Esquerda com WhatsApp) & E-mail (Direita) */}
                    <div className="bg-neutral-950/80 p-2.5 rounded-xl border border-neutral-850/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[9px] text-neutral-500 uppercase font-bold flex items-center gap-1">
                          <Phone className="w-3 h-3 text-neutral-400" />
                          Telefone / WA
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-white text-[11px] truncate">{instr.whatsapp || 'N/A'}</span>
                          {waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white transition shrink-0"
                              title="Abrir WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="p-1 rounded-md bg-neutral-900 text-neutral-600 shrink-0 cursor-not-allowed" title="Sem WhatsApp">
                              <MessageCircle className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[9px] text-neutral-500 uppercase font-bold flex items-center gap-1">
                          <Mail className="w-3 h-3 text-neutral-400" />
                          E-mail
                        </span>
                        {instr.naoPossuiEmail || isSyntheticEmail(instr.email) || !getCleanDisplayEmail(instr.email) ? (
                          <span className="text-neutral-500 italic text-[11px] block">
                            Não possui e-mail
                          </span>
                        ) : (
                          <span className="font-mono text-neutral-300 text-[11px] truncate block" title={instr.email}>
                            {instr.email}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 4. Action buttons */}
                    <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-900/60">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleStartEditUser(instr)}
                          className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/20 cursor-pointer transition whitespace-nowrap"
                        >
                          <Edit className="w-3 h-3" />
                          Editar
                        </button>
                      )}

                      {onAprovarUsuario && (
                        <button
                          type="button"
                          onClick={() => onAprovarUsuario(instr.id)}
                          className={`w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg transition whitespace-nowrap cursor-pointer ${
                            instr.aprovado
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-amber-500/15 hover:bg-amber-500 text-amber-400 hover:text-white border border-amber-500/20'
                          }`}
                        >
                          {instr.aprovado ? 'Aprovado' : 'Aprovar'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget({
                            id: instr.id,
                            alunoId: undefined,
                            userId: instr.id,
                            nome: instr.nome,
                            isAluno: false,
                            tipoLabel: 'Instrutor',
                          });
                          setResetPassword('');
                          setResetType('manual');
                        }}
                        className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-neutral-800 hover:bg-orange-500 text-neutral-300 hover:text-white border border-neutral-700 hover:border-orange-500 cursor-pointer transition whitespace-nowrap"
                      >
                        <Key className="w-3 h-3 text-orange-400" />
                        Reset Senha
                      </button>

                      {!isAdminAccount && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget({ id: instr.id, nome: instr.nome, tipoEntidade: 'usuario' });
                          }}
                          className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-2 sm:py-1.5 px-2 rounded-lg bg-red-600/10 hover:bg-red-600 text-red-400 hover:text-white border border-red-600/20 cursor-pointer transition whitespace-nowrap"
                        >
                          <Trash2 className="w-3 h-3" />
                          Excluir
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full text-center py-8 text-neutral-500 text-xs italic">
                Nenhum instrutor cadastrado no Quadro de Instrutores.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAÇÃO DE EXCLUSÃO */}
      {deleteTarget !== null && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[99999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
            <div className="flex items-center gap-2 text-red-500">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-extrabold text-white uppercase tracking-wider">Confirmar Exclusão de Cadastro</h3>
            </div>

            <div className="space-y-2 text-xs text-neutral-300">
              <p className="font-semibold text-white">
                Deseja realmente excluir este cadastro (<strong className="text-orange-400">{deleteTarget.nome}</strong>)?
              </p>
              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-850 space-y-1 text-neutral-400">
                <p className="text-[11px]">• O usuário será removido permanentemente da plataforma;</p>
                <p className="text-[11px]">• Seus vínculos de presença, turmas e histórico poderão ser afetados;</p>
                <p className="text-[11px]">• A ação poderá ser irreversível, conforme as regras do sistema.</p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  // Guard against deleting admin account
                  if (deleteTarget.tipoEntidade === 'usuario') {
                    const targetUser = usuarios.find((u) => u.id === deleteTarget.id);
                    if (targetUser?.tipo === 'admin' || targetUser?.email === 'admin@admin.com') {
                      alert('A conta administradora é a conta base da plataforma e não pode ser excluída.');
                      setDeleteTarget(null);
                      return;
                    }
                  }

                  if (deleteTarget.tipoEntidade === 'aluno') {
                    const targetStudent = alunos.find((a) => a.id === deleteTarget.id);
                    const targetUser = usuarios.find((u) => u.id === targetStudent?.usuarioId);
                    if (targetUser?.tipo === 'admin' || targetUser?.email === 'admin@admin.com') {
                      alert('A conta administradora é a conta base da plataforma e não pode ser excluída.');
                      setDeleteTarget(null);
                      return;
                    }
                    onDeletarAluno(deleteTarget.id);
                  } else if (onDeletarUsuario) {
                    onDeletarUsuario(deleteTarget.id);
                  }

                  if (onAddAuditLog) {
                    onAddAuditLog(
                      'EXCLUSAO',
                      'Gestão de Cadastrados',
                      `Exclusão do cadastro de ${deleteTarget.nome}`
                    );
                  }
                  setDeleteTarget(null);
                }}
                className="bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-red-600/20 cursor-pointer transition"
              >
                Excluir Cadastro
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL RESET MANUAL DE SENHA */}
      {resetTarget !== null && (() => {
        const isTargetAdminOrYuri = Boolean(
          resetTarget && (
            resetTarget.nome?.toUpperCase().includes('YURI CRUZ') ||
            resetTarget.nome?.toUpperCase().includes('ADMINISTRADOR') ||
            resetTarget.userId === 349 ||
            String(resetTarget.userId) === '349' ||
            (resetTarget.tipoLabel && resetTarget.tipoLabel.toUpperCase().includes('ADMIN'))
          )
        );

        const isResetValid = (() => {
          const trimmed = (resetPassword || '').trim();
          if (!trimmed) return false;

          if (isTargetAdminOrYuri) {
            return trimmed.length >= 3;
          }

          if (trimmed === '1234567' || resetType === 'padrao') {
            return true;
          }

          const hasMinLength = trimmed.length >= 8;
          const hasLetter = /[a-zA-Z]/.test(trimmed);
          const hasNumber = /[0-9]/.test(trimmed);
          return hasMinLength && hasLetter && hasNumber;
        })();

        return createPortal(
          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[99999] flex items-center justify-center p-4">
            <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
                <div className="flex items-center gap-2 text-orange-500">
                  <Key className="w-5 h-5 shrink-0" />
                  <h3 className="text-base font-extrabold text-white uppercase tracking-wider">
                    Reset de Senha — {resetTarget.nome}
                  </h3>
                </div>
                {resetTarget.tipoLabel && (
                  <span className="text-[10px] font-bold text-orange-400 bg-orange-500/10 px-2.5 py-0.5 rounded-full border border-orange-500/20 uppercase">
                    {resetTarget.tipoLabel}
                  </span>
                )}
              </div>

              <p className="text-xs text-neutral-400 leading-relaxed">
                Informe a nova senha de acesso ou utilize a senha padrão da plataforma (<strong className="text-white">1234567</strong>).
              </p>

              <div className="space-y-3 bg-neutral-950 p-4 rounded-2xl border border-neutral-850">
                <div className="flex justify-between items-center gap-2">
                  <label className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider">
                    Nova Senha
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetPassword('1234567');
                      setResetType('padrao');
                    }}
                    className="text-[10px] font-extrabold text-orange-400 hover:text-orange-300 bg-orange-500/10 hover:bg-orange-500/20 px-2.5 py-1 rounded-lg border border-orange-500/20 transition cursor-pointer flex items-center gap-1"
                  >
                    <Key className="w-3 h-3" />
                    Usar Senha Padrão (1234567)
                  </button>
                </div>

                <input
                  type="text"
                  placeholder="Digite a nova senha..."
                  value={resetPassword}
                  onChange={(e) => {
                    setResetPassword(e.target.value);
                    setResetType(e.target.value === '1234567' ? 'padrao' : 'manual');
                  }}
                  className="w-full bg-[#1a1a1a] text-white font-mono text-xs py-2.5 px-3 rounded-xl border border-neutral-800 outline-none focus:border-orange-500 transition"
                />

                {resetType !== 'padrao' && (
                  <div className="pt-1">
                    <PasswordStrengthMeter password={resetPassword} />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-neutral-850">
                <button
                  type="button"
                  onClick={() => {
                    setResetTarget(null);
                    setResetPassword('');
                  }}
                  className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!isResetValid}
                  onClick={async () => {
                    const newPass = resetPassword.trim();
                    if (!newPass) {
                      alert('Por favor, informe a nova senha ou clique em "Usar Senha Padrão".');
                      return;
                    }

                    if (!isTargetAdminOrYuri && resetType !== 'padrao' && newPass !== '1234567') {
                      if (newPass.length < 8) {
                        alert('A nova senha deve ter no mínimo 8 caracteres!');
                        return;
                      }
                      const hasLetter = /[a-zA-Z]/.test(newPass);
                      const hasNumber = /[0-9]/.test(newPass);
                      if (!hasLetter || !hasNumber) {
                        alert('A nova senha deve conter letras e números!');
                        return;
                      }
                    }

                    if (resetTarget.isAluno && onChangePassword && resetTarget.alunoId != null) {
                      onChangePassword(resetTarget.alunoId, newPass);
                    }
                    if (onChangeUserPassword && resetTarget.userId != null) {
                      await onChangeUserPassword(resetTarget.userId, newPass);
                    }

                    if (onAddAuditLog) {
                      onAddAuditLog(
                        'ATUALIZACAO',
                        'Reset de Senha',
                        `Reset de senha para ${resetTarget.nome} (${resetTarget.tipoLabel || 'Usuário'}) (Tipo: ${resetType === 'padrao' ? 'Padrão 1234567' : 'Personalizada'})`
                      );
                    }

                    const msg = `✓ Senha de ${resetTarget.nome} (${resetTarget.tipoLabel || 'Usuário'}) redefinida com sucesso (${resetType === 'padrao' ? 'Senha Padrão: 1234567' : 'Senha Personalizada'})!`;
                    setResetSuccessMessage(msg);
                    setTimeout(() => setResetSuccessMessage(null), 5000);

                    setResetTarget(null);
                    setResetPassword('');
                  }}
                  className={`font-extrabold text-xs py-2 px-4 rounded-xl transition ${
                    !isResetValid
                      ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed opacity-60 shadow-none'
                      : 'bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-600/20 cursor-pointer active:scale-95'
                  }`}
                >
                  Confirmar Redefinição
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* MODAL EDITAR PERFIL DO ATLETA (ADMIN ONLY) */}
      {studentToEdit !== null && (() => {
        const isCurrentProvisorio = isProvisionalCpf(studentToEdit.cpf) || Boolean(studentToEdit.isCpfProvisorio);
        const newCpfTrim = editCpf.trim();
        const isNewProvisorio = isProvisionalCpf(newCpfTrim);
        const cleanedNewCpf = isNewProvisorio ? newCpfTrim.toUpperCase() : newCpfTrim.replace(/\D/g, '');

        const studentAge = (() => {
          if (!editDataNascimento) return 99;
          const bDate = new Date(editDataNascimento);
          if (isNaN(bDate.getTime())) return 99;
          const today = new Date();
          let age = today.getFullYear() - bDate.getFullYear();
          const m = today.getMonth() - bDate.getMonth();
          if (m < 0 || (m === 0 && today.getDate() < bDate.getDate())) age--;
          return age;
        })();
        const isStudentMinor = studentAge < 18 && studentAge >= 0;
        const isEditingWithProvisorio = isNewProvisorio || (isCurrentProvisorio && cleanedNewCpf.length < 11);
        const isMinorProvisorio = isStudentMinor && isEditingWithProvisorio;

        let studentCpfError = '';
        if (!isCurrentProvisorio && isNewProvisorio) {
          studentCpfError = 'Regra do Sistema: Não é permitido substituir um CPF oficial por um identificador provisório.';
        } else if (cleanedNewCpf.length > 0 && !isNewProvisorio) {
          if (cleanedNewCpf.length < 11) {
            studentCpfError = 'CPF incompleto! Digite os 11 dígitos do CPF.';
          } else if (!isValidCPF(cleanedNewCpf)) {
            studentCpfError = 'CPF inválido! Digite um CPF válido com 11 dígitos e verificadores corretos.';
          } else if (!isStudentMinor) {
            const ownStudentCpfDigits = (studentToEdit.cpf || '').replace(/\D/g, '');
            const isKeepingOwnCpf = Boolean(ownStudentCpfDigits && ownStudentCpfDigits === cleanedNewCpf);

            if (!isKeepingOwnCpf) {
              const duplicateCpf =
                alunos.some((a) => {
                  if (Number(a.id) === Number(studentToEdit.id) || String(a.id) === String(studentToEdit.id)) return false;
                  if (studentToEdit.userId && a.userId && a.userId === studentToEdit.userId) return false;
                  if (studentToEdit.uid && (a.id === studentToEdit.uid || a.userId === studentToEdit.uid)) return false;
                  if (studentToEdit.email && a.email && studentToEdit.email.trim().toLowerCase() === a.email.trim().toLowerCase() && !a.email.toLowerCase().endsWith('@arena.com')) return false;
                  return isAdultPerson(a) && a.cpf && !isProvisionalCpf(a.cpf) && a.cpf.replace(/\D/g, '') === cleanedNewCpf;
                }) ||
                usuarios.some((u) => {
                  if (studentToEdit.usuarioId != null && Number(u.id) === Number(studentToEdit.usuarioId)) return false;
                  if (studentToEdit.userId && (u.uid === studentToEdit.userId || String(u.id) === studentToEdit.userId)) return false;
                  if (studentToEdit.uid && (u.uid === studentToEdit.uid || String(u.id) === studentToEdit.uid)) return false;
                  if (String(u.id) === String(studentToEdit.id)) return false;
                  if (studentToEdit.email && u.email && studentToEdit.email.trim().toLowerCase() === u.email.trim().toLowerCase() && !u.email.toLowerCase().endsWith('@arena.com')) return false;
                  return isAdultPerson(u) && u.cpf && !isProvisionalCpf(u.cpf) && u.cpf.replace(/\D/g, '') === cleanedNewCpf;
                });
              if (duplicateCpf) {
                studentCpfError = 'Este CPF oficial já está cadastrado para outro usuário no sistema!';
              }
            }
          }
        }

        const cleanWa = editWhatsapp.replace(/\D/g, '');
        const cleanEmerg = editContatoEmergenciaTelefone.replace(/\D/g, '');
        const isPhoneEqual = Boolean(!editNaoPossuiWhatsapp && cleanWa.length > 0 && cleanEmerg.length > 0 && cleanWa === cleanEmerg);
        const showEmergencyError = !isMinorProvisorio && !editNaoPossuiWhatsapp && isPhoneEqual;

        return createPortal(
          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[99999] flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-[#141414] rounded-3xl p-6 max-w-xl w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left my-8 max-h-[90vh] overflow-y-auto">
              <h3 className="text-base font-bold text-white mb-1 uppercase tracking-wider text-orange-500 flex items-center gap-2">
                <Shield className="w-5.5 h-5.5 text-orange-500" />
                Editar Ficha do Competidor
              </h3>
              <p className="text-neutral-400 text-xs mb-3">
                Altere os dados cadastrais, técnicos e de contato de <strong className="text-white">{studentToEdit.nome}</strong>.
              </p>

              {(isProvisionalCpf(studentToEdit.cpf) || studentToEdit.isCpfProvisorio) && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-300 space-y-1 mb-4 text-left">
                  <div className="flex items-center gap-2 font-bold uppercase text-[11px] text-amber-400">
                    <Shield className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>Atleta com Identificador Provisório ({studentToEdit.cpf})</span>
                  </div>
                  <p className="text-[11px] text-neutral-300 leading-relaxed">
                    Assim que o atleta obtiver seu CPF oficial, digite o número no campo CPF abaixo para substituir o identificador provisório sem perda de dados ou histórico.
                  </p>
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!editNome.trim()) {
                    alert('Por favor, informe o nome do aluno.');
                    return;
                  }

                  if (studentCpfError || showEmergencyError) {
                    return;
                  }

                  if (isStudentMinor && !isEditingWithProvisorio) {
                    if (!editContatoEmergenciaNome.trim() || !editContatoEmergenciaTelefone.trim()) {
                      alert('Para alunos menores de idade com CPF oficial, o Contato de Emergência (Nome e Telefone) é obrigatório!');
                      return;
                    }
                  }

                  const currentUserIsProvisorio = Boolean(
                    isProvisionalCpf(studentToEdit.cpf) ||
                    studentToEdit.isCpfProvisorio
                  );
                  let updatedIsProvisorio = Boolean(studentToEdit.isCpfProvisorio);
                  let updatedSubstitutedEm = studentToEdit.cpfProvisorioSubstituidoEm;
                  let updatedSubstitutedPor = studentToEdit.cpfProvisorioSubstituidoPor;
                  let updatedAnterior = studentToEdit.cpfProvisorioAnterior;

                  if (currentUserIsProvisorio && newCpfTrim && !isProvisionalCpf(newCpfTrim) && cleanedNewCpf.length === 11) {
                    updatedIsProvisorio = false;
                    updatedSubstitutedEm = new Date().toISOString();
                    updatedSubstitutedPor = 'Mestre/Admin';
                    updatedAnterior = studentToEdit.cpf;

                    if (onAddAuditLog) {
                      onAddAuditLog(
                        'ATUALIZACAO',
                        'Substituição CPF Provisório',
                        `Substituição do CPF Provisório (${studentToEdit.cpf}) pelo CPF Oficial (${editCpf}) do aluno ${studentToEdit.nome}`
                      );
                    }
                  } else if (!currentUserIsProvisorio && cleanedNewCpf.length === 11) {
                    updatedIsProvisorio = false;
                  }

                  const finalUpperNome = editNome.trim().toUpperCase();
                  const existingTurmaIds = new Set(turmas.map((t) => String(t.id)));
                  const unverifiedIds = editTurmaIds.filter((id) => !existingTurmaIds.has(String(id)));
                  if (unverifiedIds.length > 0) {
                    console.warn('[AlunosPane] Ignorando turmaIds que não existem na lista de turmas carregada:', unverifiedIds);
                  }

                  const selectedTurmaObjs = turmas.filter((t) => editTurmaIds.includes(String(t.id)));
                  const finalTurmaIds = selectedTurmaObjs.map((t) => String(t.id));
                  const finalTurmas = selectedTurmaObjs.map((t) => t.nome);
                  const primaryTurma = selectedTurmaObjs[0];

                  let profId = editProfId ? Number(editProfId) : null;
                  let profNome = editProfNome;

                  if (!profId && primaryTurma) {
                    if (primaryTurma.professoresIds && primaryTurma.professoresIds.length > 0) {
                      profId = Number(primaryTurma.professoresIds[0]);
                      const pUser = usuarios.find((u) => u.id === profId);
                      profNome = pUser ? pUser.nome : (primaryTurma.professorNome || '');
                    } else if (primaryTurma.professorId) {
                      profId = Number(primaryTurma.professorId);
                      profNome = primaryTurma.professorNome || '';
                    } else if (primaryTurma.instrutorId) {
                      profId = Number(primaryTurma.instrutorId);
                      profNome = primaryTurma.instrutorNome || '';
                    }
                  }

                  const finalStudentEmail = editNaoPossuiEmail ? '' : editEmail.trim().toLowerCase();

                  if (onUpdateAluno) {
                    const ok = await onUpdateAluno(studentToEdit.id, {
                      nome: finalUpperNome,
                      email: finalStudentEmail,
                      naoPossuiEmail: editNaoPossuiEmail,
                      cpf: editCpf.trim(),
                      dataNascimento: editDataNascimento,
                      isCpfProvisorio: updatedIsProvisorio,
                      cpfProvisorioSubstituidoEm: updatedSubstitutedEm,
                      cpfProvisorioSubstituidoPor: updatedSubstitutedPor,
                      cpfProvisorioAnterior: updatedAnterior,
                      faixa: editFaixa,
                      tipo: editStudentTipo,
                      whatsapp: editNaoPossuiWhatsapp ? '' : editWhatsapp.trim(),
                      naoPossuiWhatsapp: editNaoPossuiWhatsapp,
                      turma: editStudentTipo === 'aluno' ? (primaryTurma?.nome || finalTurmas[0] || '') : '',
                      turmaId: editStudentTipo === 'aluno' ? (primaryTurma?.id ? String(primaryTurma.id) : (finalTurmaIds[0] || undefined)) : undefined,
                      turmas: editStudentTipo === 'aluno' ? finalTurmas : [],
                      turmaIds: editStudentTipo === 'aluno' ? finalTurmaIds : [],
                      isExplicitTurmaUpdate: true,
                      dataInicioTreino: editDataInicioTreino,
                      contatoEmergenciaNome: editContatoEmergenciaNome.trim().toUpperCase(),
                      contatoEmergenciaTelefone: editContatoEmergenciaTelefone.trim(),
                      professorResponsavelId: profId ? Number(profId) : undefined,
                      professorResponsavelNome: profNome,
                    });
                    if (ok === false) return;
                  }
                  setStudentToEdit(null);
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Nome */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Nome Completo *</label>
                    <input
                      type="text"
                      required
                      value={editNome}
                      onChange={(e) => setEditNome(e.target.value.toUpperCase())}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-semibold uppercase"
                    />
                  </div>

                  {/* CPF */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">CPF</label>
                    <input
                      type="text"
                      value={editCpf}
                      onChange={(e) => {
                        setEditCpf(maskCPF(e.target.value));
                      }}
                      placeholder="000.000.000-00"
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-medium font-mono ${
                        studentCpfError ? 'border-red-500 bg-red-500/10' : 'border-neutral-800'
                      }`}
                    />
                    {studentCpfError && (
                      <p className="text-[11px] text-red-500 font-bold mt-1 bg-red-500/10 border border-red-500/30 p-1.5 rounded-lg leading-snug">
                        {studentCpfError}
                      </p>
                    )}
                  </div>

                  {/* E-mail com checkbox Não possui E-mail */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                        E-mail {editNaoPossuiEmail && <span className="text-orange-400 font-normal lowercase">(não possui)</span>}
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer select-none text-[10px] text-neutral-400 hover:text-white">
                        <input
                          type="checkbox"
                          checked={editNaoPossuiEmail}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setEditNaoPossuiEmail(checked);
                            if (checked) setEditEmail('');
                          }}
                          className="rounded border-neutral-700 bg-neutral-800 text-orange-500 focus:ring-0 w-3 h-3 cursor-pointer"
                        />
                        <span>Não possui E-mail</span>
                      </label>
                    </div>
                    <input
                      type="email"
                      required={!editNaoPossuiEmail}
                      disabled={editNaoPossuiEmail}
                      value={editNaoPossuiEmail ? '' : editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder={editNaoPossuiEmail ? 'Sem e-mail cadastrado' : 'email@exemplo.com'}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2 px-3 text-xs outline-none font-medium font-mono ${
                        editNaoPossuiEmail
                          ? 'opacity-50 cursor-not-allowed border-neutral-800 bg-neutral-900/50 text-neutral-400'
                          : 'border-neutral-800 focus:border-orange-500'
                      }`}
                    />
                  </div>

                  {/* Data de Nascimento */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Data de Nascimento</label>
                    <input
                      type="date"
                      value={editDataNascimento}
                      onChange={(e) => setEditDataNascimento(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-medium cursor-pointer"
                    />
                  </div>

                  {/* Faixa Atual */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">🥋 Faixa Atual</label>
                    <select
                      value={editFaixa.startsWith('Faixa ') ? editFaixa : (editFaixa ? `Faixa ${editFaixa}` : 'Faixa Branca')}
                      onChange={(e) => setEditFaixa(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-medium cursor-pointer"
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

                  {/* WhatsApp */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                        WhatsApp {editNaoPossuiWhatsapp && <span className="text-orange-400 font-normal lowercase">(não possui)</span>}
                      </label>
                    </div>
                    <input
                      type="text"
                      disabled={editNaoPossuiWhatsapp}
                      value={editNaoPossuiWhatsapp ? '' : editWhatsapp}
                      onChange={(e) => {
                        const newPhone = maskPhone(e.target.value);
                        setEditWhatsapp(newPhone);
                        if (isMinorProvisorio && !editNaoPossuiWhatsapp) {
                          setEditContatoEmergenciaTelefone(newPhone);
                        }
                      }}
                      placeholder={editNaoPossuiWhatsapp ? 'Não possui WhatsApp' : '(98) 99999-9999'}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-medium font-mono ${
                        editNaoPossuiWhatsapp
                          ? 'opacity-50 cursor-not-allowed border-neutral-800 bg-neutral-900/50 text-neutral-400'
                          : showEmergencyError
                          ? 'border-red-500 bg-red-500/10'
                          : 'border-neutral-800'
                      }`}
                    />
                    <label className="flex items-center gap-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={editNaoPossuiWhatsapp}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditNaoPossuiWhatsapp(checked);
                          if (checked) {
                            setEditWhatsapp('');
                          }
                        }}
                        className="w-3.5 h-3.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 focus:ring-offset-0 cursor-pointer"
                      />
                      <span className="text-[11px] text-neutral-300 select-none">Não possui WhatsApp</span>
                    </label>
                  </div>

                  {/* Turmas (Múltiplas Turmas - TODAS as Turmas da Academia com Responsáveis) */}
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                        <span>Turmas de Treino {editStudentTipo === 'aluno' ? '(Selecione 1 ou mais turmas) *' : '(Opcional)'}</span>
                      </div>
                      {editTurmaIds.length > 0 && (
                        <span className="text-[10px] text-orange-400 font-semibold">
                          {editTurmaIds.length} turma{editTurmaIds.length === 1 ? '' : 's'} selecionada{editTurmaIds.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </label>
                    {editStudentTipo === 'aluno' ? (
                      turmas.length === 0 ? (
                        <div className="p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 text-neutral-400 text-[11px] text-center">
                          Nenhuma turma cadastrada no sistema.
                        </div>
                      ) : (
                        <div className="p-2 bg-[#1a1a1a] rounded-xl border border-neutral-800 max-h-48 overflow-y-auto space-y-1.5">
                          {turmas.map((t) => {
                            const tIdStr = String(t.id);
                            const isSelected = editTurmaIds.includes(tIdStr);
                            const responsaveisText = getTurmaResponsaveisDisplay(t, usuarios);

                            return (
                              <label
                                key={t.id}
                                className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer transition select-none ${
                                  isSelected
                                    ? 'bg-orange-500/15 border border-orange-500/30 text-white'
                                    : 'bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800/80 text-neutral-300'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      const nextIds = Array.from(new Set([...editTurmaIds, tIdStr]));
                                      setEditTurmaIds(nextIds);
                                      setEditTurmas(
                                        nextIds.map((id) => turmas.find((item) => String(item.id) === id)?.nome).filter(Boolean) as string[]
                                      );
                                    } else {
                                      const nextIds = editTurmaIds.filter((id) => id !== tIdStr);
                                      setEditTurmaIds(nextIds);
                                      setEditTurmas(
                                        nextIds.map((id) => turmas.find((item) => String(item.id) === id)?.nome).filter(Boolean) as string[]
                                      );
                                    }
                                  }}
                                  className="w-3.5 h-3.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
                                />
                                <div className="min-w-0 flex-1 text-[11px]">
                                  <div className="flex items-center justify-between gap-1 flex-wrap">
                                    <span className="font-bold text-white">{t.nome}</span>
                                    <span className="text-neutral-400 text-[10px]">
                                      {t.horario || 'Horário flexível'} {t.diaSemana ? `• ${t.diaSemana}` : ''}
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-orange-400/90 font-medium truncate mt-0.5">
                                    {responsaveisText}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )
                    ) : (
                      <div className="p-2.5 bg-neutral-900/60 rounded-xl border border-neutral-800 text-neutral-400 text-[11px]">
                        Turma gerenciada via aba Turmas
                      </div>
                    )}
                  </div>

                  {/* Data Inicio */}
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-orange-400" />
                      <span>Data de Início nos Treinos</span>
                    </label>
                    <input
                      type="date"
                      value={editDataInicioTreino}
                      onChange={(e) => setEditDataInicioTreino(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-medium cursor-pointer"
                    />
                  </div>

                  {/* Emergência Nome */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Contato de Emergência (Nome) {isStudentMinor && !isEditingWithProvisorio ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      value={editContatoEmergenciaNome}
                      onChange={(e) => setEditContatoEmergenciaNome(e.target.value.toUpperCase())}
                      placeholder="NOME DO PARENTE/AMIGO"
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-semibold uppercase"
                    />
                  </div>

                  {/* Emergência Telefone */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Contato de Emergência (Telefone) {isStudentMinor && !isEditingWithProvisorio ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      value={editContatoEmergenciaTelefone}
                      onChange={(e) => {
                        const newPhone = maskPhone(e.target.value);
                        setEditContatoEmergenciaTelefone(newPhone);
                        if (isMinorProvisorio) {
                          setEditWhatsapp(newPhone);
                        }
                      }}
                      placeholder="(98) 99999-9999"
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-medium font-mono ${
                        showEmergencyError ? 'border-red-500 bg-red-500/10' : 'border-neutral-800'
                      }`}
                    />
                    {showEmergencyError && (
                      <p className="text-[11px] text-red-500 font-bold mt-1.5 bg-red-500/10 border border-red-500/30 p-2 rounded-lg leading-snug">
                        Atenção! O número de emergência não pode ser igual ao número do WhatsApp. Informe um contato de emergência diferente.
                      </p>
                    )}
                  </div>

                  {/* Perfil de Acesso (Tipo de Usuário) - Somente Admin */}
                  {isAdmin && (
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                        Perfil de Acesso / Tipo de Cadastro (Restrito a Admins)
                      </label>
                      <select
                        value={editStudentTipo}
                        onChange={(e) => setEditStudentTipo(e.target.value as UserRole)}
                        className="w-full bg-[#1a1a1a] text-white border border-orange-500/40 rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none font-bold text-orange-400 cursor-pointer"
                      >
                        <option value="aluno">Aluno / Competidor</option>
                        <option value="professor">Professor / Mestre</option>
                        <option value="instrutor">Instrutor Auxiliar</option>
                        <option value="admin">Administrador Geral</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2.5 pt-4 border-t border-neutral-900/60 mt-6">
                  <button
                    type="button"
                    onClick={() => setStudentToEdit(null)}
                    className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2.5 px-5 rounded-xl transition cursor-pointer border border-neutral-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(studentCpfError) || showEmergencyError}
                    className={`font-extrabold text-xs py-2.5 px-5 rounded-xl transition cursor-pointer ${
                      studentCpfError || showEmergencyError
                        ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed border border-neutral-700'
                        : 'bg-orange-500 hover:bg-orange-600 text-white shadow-lg shadow-orange-500/15'
                    }`}
                  >
                    Salvar Alterações
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* MODAL EDITAR PERFIL DO USUÁRIO/PROFESSOR/INSTRUTOR (ADMIN ONLY) */}
      {userToEdit !== null && (() => {
        const isEditingAdminAccount =
          userToEdit.tipo === 'admin' ||
          userToEdit.email === 'admin@admin.com' ||
          userToEdit.id === 349 ||
          String(userToEdit.id) === '349' ||
          userToEdit.nome.toUpperCase().includes('ADMINISTRADOR');

        const editUserCpfTrim = editUserCpf.trim();
        const isUserNewProvisorio = isProvisionalCpf(editUserCpfTrim);
        const isUserCurrentProvisorio = isProvisionalCpf(userToEdit.cpf) || Boolean(userToEdit.isCpfProvisorio);
        const cleanedNewCpf = isUserNewProvisorio ? editUserCpfTrim.toUpperCase() : editUserCpfTrim.replace(/\D/g, '');

        const userToEditAge = (() => {
          if (!editUserDataNascimento) return 99;
          const bDate = new Date(editUserDataNascimento);
          if (isNaN(bDate.getTime())) return 99;
          const today = new Date();
          let age = today.getFullYear() - bDate.getFullYear();
          const m = today.getMonth() - bDate.getMonth();
          if (m < 0 || (m === 0 && today.getDate() < bDate.getDate())) age--;
          return age;
        })();
        const isUserMinor = userToEditAge < 18 && userToEditAge >= 0;
        const isUserEditingWithProvisorio = isUserNewProvisorio || (isUserCurrentProvisorio && cleanedNewCpf.length < 11);
        const isUserMinorProvisorio = isUserMinor && isUserEditingWithProvisorio;

        let userCpfError = '';
        if (!isEditingAdminAccount && cleanedNewCpf.length > 0 && !isUserNewProvisorio) {
          if (cleanedNewCpf.length < 11) {
            userCpfError = 'CPF incompleto! Digite os 11 dígitos do CPF.';
          } else if (!isValidCPF(cleanedNewCpf)) {
            userCpfError = 'CPF inválido! Digite um CPF válido com 11 dígitos e verificadores corretos.';
          } else if (!isUserMinor) {
            const ownUserCpfDigits = (userToEdit.cpf || '').replace(/\D/g, '');
            const isKeepingOwnCpf = Boolean(ownUserCpfDigits && ownUserCpfDigits === cleanedNewCpf);

            if (!isKeepingOwnCpf) {
              const duplicateCpf =
                usuarios.some((u) => {
                  if (Number(u.id) === Number(userToEdit.id) || String(u.id) === String(userToEdit.id)) return false;
                  if (userToEdit.uid && (u.uid === userToEdit.uid || String(u.id) === userToEdit.uid)) return false;
                  if (userToEdit.email && u.email && userToEdit.email.trim().toLowerCase() === u.email.trim().toLowerCase() && !isSyntheticEmail(u.email)) return false;
                  return isAdultPerson(u) && u.cpf && !isProvisionalCpf(u.cpf) && u.cpf.replace(/\D/g, '') === cleanedNewCpf;
                }) ||
                alunos.some((a) => {
                  if (a.usuarioId != null && (Number(a.usuarioId) === Number(userToEdit.id) || String(a.usuarioId) === String(userToEdit.id))) return false;
                  if (Number(a.id) === Number(userToEdit.id) || String(a.id) === String(userToEdit.id)) return false;
                  if (userToEdit.uid && (a.userId === userToEdit.uid || a.id === userToEdit.uid)) return false;
                  if (userToEdit.email && a.email && userToEdit.email.trim().toLowerCase() === a.email.trim().toLowerCase() && !isSyntheticEmail(a.email)) return false;
                  return isAdultPerson(a) && a.cpf && !isProvisionalCpf(a.cpf) && a.cpf.replace(/\D/g, '') === cleanedNewCpf;
                });
              if (duplicateCpf) {
                userCpfError = 'Este CPF já está cadastrado para outro usuário!';
              }
            }
          }
        }

        const cleanUserWa = editUserWhatsapp.replace(/\D/g, '');
        const cleanUserEmerg = editUserContatoEmergenciaTelefone.replace(/\D/g, '');
        const isUserPhoneEqual = Boolean(
          !editUserNaoPossuiWhatsapp &&
          cleanUserWa.length > 0 &&
          cleanUserEmerg.length > 0 &&
          cleanUserWa === cleanUserEmerg
        );
        const showUserEmergencyError = !isUserMinorProvisorio && !editUserNaoPossuiWhatsapp && isUserPhoneEqual;

        return createPortal(
          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[99999] flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left my-8 max-h-[90vh] overflow-y-auto">
              <h3 className="text-base font-bold text-white mb-1 uppercase tracking-wider text-orange-500 flex items-center gap-2">
                <Shield className="w-5.5 h-5.5 text-orange-500" />
                Editar Cadastro ({userToEdit.tipo.toUpperCase()})
              </h3>
              <p className="text-neutral-400 text-xs mb-4">
                Altere os dados cadastrais e perfil de <strong className="text-white">{userToEdit.nome}</strong>.
              </p>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!editUserNome.trim()) {
                    alert('Por favor, informe o nome.');
                    return;
                  }

                  if ((userCpfError && !isEditingAdminAccount) || showUserEmergencyError) {
                    return;
                  }

                  if (!isEditingAdminAccount && isUserMinor && !isUserEditingWithProvisorio) {
                    if (!editUserContatoEmergenciaNome.trim() || !editUserContatoEmergenciaTelefone.trim()) {
                      alert('Para menores de idade com CPF oficial, o Contato de Emergência (Nome e Telefone) é obrigatório!');
                      return;
                    }
                  }

                  const finalUpperNome = editUserNome.trim().toUpperCase();

                  const currentUserIsProvisorio = Boolean(
                    isProvisionalCpf(userToEdit.cpf) ||
                    userToEdit.isCpfProvisorio
                  );
                  let updatedUserIsProvisorio = Boolean(userToEdit.isCpfProvisorio);
                  let updatedUserSubstitutedEm = userToEdit.cpfProvisorioSubstituidoEm;
                  let updatedUserSubstitutedPor = userToEdit.cpfProvisorioSubstituidoPor;
                  let updatedUserAnterior = userToEdit.cpfProvisorioAnterior;

                  if (currentUserIsProvisorio && editUserCpfTrim && !isProvisionalCpf(editUserCpfTrim) && cleanedNewCpf.length === 11) {
                    updatedUserIsProvisorio = false;
                    updatedUserSubstitutedEm = new Date().toISOString();
                    updatedUserSubstitutedPor = 'Mestre/Admin';
                    updatedUserAnterior = userToEdit.cpf;
                    if (onAddAuditLog) {
                      onAddAuditLog(
                        'ATUALIZACAO',
                        'Substituição CPF Provisório',
                        `Substituição do CPF Provisório (${userToEdit.cpf}) pelo CPF Oficial (${editUserCpf}) do usuário ${userToEdit.nome}`
                      );
                    }
                  } else if (!currentUserIsProvisorio && cleanedNewCpf.length === 11) {
                    updatedUserIsProvisorio = false;
                  }

                  const existingTurmaIds = new Set(turmas.map((t) => String(t.id)));
                  const unverifiedUserIds = editUserTurmaIds.filter((id) => !existingTurmaIds.has(String(id)));
                  if (unverifiedUserIds.length > 0) {
                    console.warn('[AlunosPane] Ignorando userTurmaIds que não existem na lista de turmas carregada:', unverifiedUserIds);
                  }

                  const selectedTurmaObjs = turmas.filter((t) => editUserTurmaIds.includes(String(t.id)));
                  const finalUserTurmaIds = selectedTurmaObjs.map((t) => String(t.id));
                  const finalUserTurmas = selectedTurmaObjs.map((t) => t.nome);
                  const primaryUserTurma = selectedTurmaObjs[0];

                  const finalCpf = isEditingAdminAccount
                    ? (userToEdit.cpf || editUserCpf.trim() || '00000000000')
                    : editUserCpf.trim();
                  const finalTipo = isEditingAdminAccount ? 'admin' : editUserTipo;
                  const finalUserEmail = editUserNaoPossuiEmail ? '' : editUserEmail.trim().toLowerCase();

                  if (onUpdateUsuario) {
                    const ok = await onUpdateUsuario(Number(userToEdit.id), {
                      nome: finalUpperNome,
                      email: finalUserEmail,
                      naoPossuiEmail: editUserNaoPossuiEmail,
                      cpf: finalCpf,
                      isCpfProvisorio: updatedUserIsProvisorio,
                      cpfProvisorioSubstituidoEm: updatedUserSubstitutedEm,
                      cpfProvisorioSubstituidoPor: updatedUserSubstitutedPor,
                      cpfProvisorioAnterior: updatedUserAnterior,
                      dataNascimento: editUserDataNascimento,
                      whatsapp: editUserNaoPossuiWhatsapp ? '' : editUserWhatsapp.trim(),
                      naoPossuiWhatsapp: editUserNaoPossuiWhatsapp,
                      faixa: editUserFaixa,
                      tipo: finalTipo,
                      turma: finalTipo === 'aluno' ? (primaryUserTurma?.nome || finalUserTurmas[0] || '') : '',
                      turmaId: finalTipo === 'aluno' ? (primaryUserTurma?.id ? String(primaryUserTurma.id) : (finalUserTurmaIds[0] || undefined)) : undefined,
                      turmas: finalTipo === 'aluno' ? finalUserTurmas : [],
                      turmaIds: finalTipo === 'aluno' ? finalUserTurmaIds : [],
                      isExplicitTurmaUpdate: true,
                      dataInicioTreino: editUserDataInicioTreino,
                      contatoEmergenciaNome: editUserContatoEmergenciaNome.trim().toUpperCase(),
                      contatoEmergenciaTelefone: editUserContatoEmergenciaTelefone.trim(),
                    });
                    if (ok === false) return;
                  } else if (onUpdateAluno) {
                    const ok = await onUpdateAluno(userToEdit.id, {
                      nome: finalUpperNome,
                      email: finalUserEmail,
                      naoPossuiEmail: editUserNaoPossuiEmail,
                      cpf: finalCpf,
                      isCpfProvisorio: updatedUserIsProvisorio,
                      cpfProvisorioSubstituidoEm: updatedUserSubstitutedEm,
                      cpfProvisorioSubstituidoPor: updatedUserSubstitutedPor,
                      cpfProvisorioAnterior: updatedUserAnterior,
                      dataNascimento: editUserDataNascimento,
                      whatsapp: editUserNaoPossuiWhatsapp ? '' : editUserWhatsapp.trim(),
                      naoPossuiWhatsapp: editUserNaoPossuiWhatsapp,
                      faixa: editUserFaixa,
                      tipo: finalTipo,
                      turma: finalTipo === 'aluno' ? (primaryUserTurma?.nome || finalUserTurmas[0] || '') : '',
                      turmaId: finalTipo === 'aluno' ? (primaryUserTurma?.id ? String(primaryUserTurma.id) : (finalUserTurmaIds[0] || undefined)) : undefined,
                      turmas: finalTipo === 'aluno' ? finalUserTurmas : [],
                      turmaIds: finalTipo === 'aluno' ? finalUserTurmaIds : [],
                      isExplicitTurmaUpdate: true,
                      dataInicioTreino: editUserDataInicioTreino,
                      contatoEmergenciaNome: editUserContatoEmergenciaNome.trim().toUpperCase(),
                      contatoEmergenciaTelefone: editUserContatoEmergenciaTelefone.trim(),
                    });
                    if (ok === false) return;
                  }
                  setUserToEdit(null);
                }}
                className="space-y-4 text-xs"
              >
                <div className="space-y-1">
                  <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={editUserNome}
                    onChange={(e) => setEditUserNome(e.target.value.toUpperCase())}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-semibold uppercase"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                        E-mail {editUserNaoPossuiEmail && <span className="text-orange-400 font-normal lowercase">(não possui)</span>}
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer select-none text-[10px] text-neutral-400 hover:text-white">
                        <input
                          type="checkbox"
                          checked={editUserNaoPossuiEmail}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setEditUserNaoPossuiEmail(checked);
                            if (checked) setEditUserEmail('');
                          }}
                          className="rounded border-neutral-700 bg-neutral-800 text-orange-500 focus:ring-0 w-3 h-3 cursor-pointer"
                        />
                        <span>Não possui E-mail</span>
                      </label>
                    </div>
                    <input
                      type="email"
                      required={!editUserNaoPossuiEmail}
                      disabled={editUserNaoPossuiEmail}
                      value={editUserNaoPossuiEmail ? '' : editUserEmail}
                      onChange={(e) => setEditUserEmail(e.target.value)}
                      placeholder={editUserNaoPossuiEmail ? 'Sem e-mail cadastrado' : 'email@exemplo.com'}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-xs outline-none font-medium font-mono ${
                        editUserNaoPossuiEmail
                          ? 'opacity-50 cursor-not-allowed border-neutral-800 bg-neutral-900/50 text-neutral-400'
                          : 'border-neutral-800 focus:border-orange-500'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      CPF {isEditingAdminAccount && <span className="text-orange-400 font-normal lowercase">(identificador fixo protegido)</span>}
                    </label>
                    <input
                      type="text"
                      disabled={isEditingAdminAccount}
                      value={editUserCpf}
                      onChange={(e) => {
                        if (!isEditingAdminAccount) {
                          setEditUserCpf(maskCPF(e.target.value));
                        }
                      }}
                      placeholder="000.000.000-00"
                      className={`w-full border rounded-xl py-2.5 px-3 text-xs outline-none font-medium font-mono ${
                        isEditingAdminAccount
                          ? 'bg-[#151515] text-neutral-400 border-neutral-800 cursor-not-allowed opacity-75'
                          : userCpfError
                          ? 'border-red-500 bg-red-500/10 text-white focus:border-orange-500'
                          : 'bg-[#1a1a1a] text-white border-neutral-800 focus:border-orange-500'
                      }`}
                    />
                    {userCpfError && !isEditingAdminAccount && (
                      <p className="text-[11px] text-red-500 font-bold mt-1 bg-red-500/10 border border-red-500/30 p-1.5 rounded-lg leading-snug">
                        {userCpfError}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Data de Nascimento</label>
                    <input
                      type="date"
                      value={editUserDataNascimento}
                      onChange={(e) => setEditUserDataNascimento(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-medium cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                        WhatsApp {editUserNaoPossuiWhatsapp && <span className="text-orange-400 font-normal lowercase">(não possui)</span>}
                      </label>
                    </div>
                    <input
                      type="text"
                      disabled={editUserNaoPossuiWhatsapp}
                      value={editUserNaoPossuiWhatsapp ? '' : editUserWhatsapp}
                      onChange={(e) => {
                        const newPhone = maskPhone(e.target.value);
                        setEditUserWhatsapp(newPhone);
                        if (isUserMinorProvisorio && !editUserNaoPossuiWhatsapp) {
                          setEditUserContatoEmergenciaTelefone(newPhone);
                        }
                      }}
                      placeholder={editUserNaoPossuiWhatsapp ? 'Não possui WhatsApp' : '(98) 99999-9999'}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-medium font-mono ${
                        editUserNaoPossuiWhatsapp
                          ? 'opacity-50 cursor-not-allowed border-neutral-800 bg-neutral-900/50 text-neutral-400'
                          : showUserEmergencyError
                          ? 'border-red-500 bg-red-500/10'
                          : 'border-neutral-800'
                      }`}
                    />
                    <label className="flex items-center gap-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={editUserNaoPossuiWhatsapp}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditUserNaoPossuiWhatsapp(checked);
                          if (checked) {
                            setEditUserWhatsapp('');
                          }
                        }}
                        className="w-3.5 h-3.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 focus:ring-offset-0 cursor-pointer"
                      />
                      <span className="text-[11px] text-neutral-300 select-none">Não possui WhatsApp</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">🥋 Faixa</label>
                    <select
                      value={editUserFaixa.startsWith('Faixa ') ? editUserFaixa : (editUserFaixa ? `Faixa ${editUserFaixa}` : 'Faixa Preta')}
                      onChange={(e) => setEditUserFaixa(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-medium cursor-pointer"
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

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Perfil de Acesso {isEditingAdminAccount && <span className="text-orange-400 font-normal lowercase">(protegido)</span>}
                    </label>
                    <select
                      disabled={isEditingAdminAccount}
                      value={editUserTipo}
                      onChange={(e) => {
                        if (!isEditingAdminAccount) {
                          setEditUserTipo(e.target.value as UserRole);
                        }
                      }}
                      className={`w-full border rounded-xl py-2.5 px-3 text-xs outline-none font-bold ${
                        isEditingAdminAccount
                          ? 'bg-[#151515] text-red-400 border-neutral-800 cursor-not-allowed opacity-80'
                          : 'bg-[#1a1a1a] text-orange-400 border-orange-500/40 focus:border-orange-500 cursor-pointer'
                      }`}
                    >
                      <option value="aluno">Aluno / Competidor</option>
                      <option value="professor">Professor / Mestre</option>
                      <option value="instrutor">Instrutor Auxiliar</option>
                      <option value="admin">Administrador Geral</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                        <span>Turmas de Treino {editUserTipo === 'aluno' ? '(Selecione 1 ou mais) *' : '(Opcional)'}</span>
                      </div>
                      {editUserTurmaIds.length > 0 && (
                        <span className="text-[10px] text-orange-400 font-semibold">
                          {editUserTurmaIds.length} turma{editUserTurmaIds.length === 1 ? '' : 's'} selecionada{editUserTurmaIds.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </label>
                    {editUserTipo === 'aluno' ? (
                      turmas.length === 0 ? (
                        <div className="p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 text-neutral-400 text-[11px] text-center">
                          Nenhuma turma cadastrada no sistema.
                        </div>
                      ) : (
                        <div className="p-2 bg-[#1a1a1a] rounded-xl border border-neutral-800 max-h-40 overflow-y-auto space-y-1.5">
                          {turmas.map((t) => {
                            const tIdStr = String(t.id);
                            const isSelected = editUserTurmaIds.includes(tIdStr);
                            return (
                              <label
                                key={t.id}
                                className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer transition select-none ${
                                  isSelected
                                    ? 'bg-orange-500/15 border border-orange-500/30 text-white'
                                    : 'bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800/80 text-neutral-300'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      const nextIds = Array.from(new Set([...editUserTurmaIds, tIdStr]));
                                      setEditUserTurmaIds(nextIds);
                                      setEditUserTurmas(
                                        nextIds.map((id) => turmas.find((item) => String(item.id) === id)?.nome).filter(Boolean) as string[]
                                      );
                                    } else {
                                      const nextIds = editUserTurmaIds.filter((id) => id !== tIdStr);
                                      setEditUserTurmaIds(nextIds);
                                      setEditUserTurmas(
                                        nextIds.map((id) => turmas.find((item) => String(item.id) === id)?.nome).filter(Boolean) as string[]
                                      );
                                    }
                                  }}
                                  className="w-3.5 h-3.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
                                />
                                <div className="min-w-0 flex-1 text-[11px]">
                                  <span className="font-bold text-white">{t.nome}</span>
                                  <span className="text-neutral-400 text-[10px] ml-2">
                                    ({t.horario || 'Horário flexível'}{t.professorNome ? ` - Prof. ${t.professorNome}` : ''})
                                  </span>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )
                    ) : (
                      <div className="p-2.5 bg-neutral-900/60 rounded-xl border border-neutral-800 text-neutral-400 text-[11px]">
                        Turma gerenciada via aba Turmas
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-orange-400" />
                      <span>Data de Início nos Treinos</span>
                    </label>
                    <input
                      type="date"
                      value={editUserDataInicioTreino}
                      onChange={(e) => setEditUserDataInicioTreino(e.target.value)}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-medium cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Contato Emergência (Nome) {isUserMinor && !isUserEditingWithProvisorio ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      value={editUserContatoEmergenciaNome}
                      onChange={(e) => setEditUserContatoEmergenciaNome(e.target.value.toUpperCase())}
                      placeholder="NOME DO CONTATO"
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-semibold uppercase"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                      Contato Emergência (Telefone) {isUserMinor && !isUserEditingWithProvisorio ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      value={editUserContatoEmergenciaTelefone}
                      onChange={(e) => {
                        const newPhone = maskPhone(e.target.value);
                        setEditUserContatoEmergenciaTelefone(newPhone);
                        if (isUserMinorProvisorio) {
                          setEditUserWhatsapp(newPhone);
                        }
                      }}
                      placeholder="(98) 99999-9999"
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-medium font-mono ${
                        showUserEmergencyError ? 'border-red-500 bg-red-500/10' : 'border-neutral-800'
                      }`}
                    />
                  </div>
                </div>

                {showUserEmergencyError && (
                  <p className="text-[11px] text-red-500 font-bold bg-red-500/10 border border-red-500/30 p-2 rounded-lg leading-snug">
                    Atenção! O número de emergência não pode ser igual ao número do WhatsApp. Informe um contato diferente.
                  </p>
                )}

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setUserToEdit(null)}
                    className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(userCpfError && !isEditingAdminAccount) || showUserEmergencyError}
                    className={`px-5 py-2.5 rounded-xl font-extrabold text-xs transition cursor-pointer ${
                      (userCpfError && !isEditingAdminAccount) || showUserEmergencyError
                        ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed border border-neutral-700'
                        : 'bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-600/20'
                    }`}
                  >
                    Salvar Alterações
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
