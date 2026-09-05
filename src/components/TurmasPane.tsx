import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ClassUnit, Student, User } from '../types';
import { isStrictAdmin, canUserViewTurma, canUserDeleteTurma } from '../utils/authorizationUtils';
import { resolveCanonicalResponsibleUser } from '../utils/professorUtils';
import { Calendar, Trash2, Clock, Shield, Check, Lock, Unlock, AlertTriangle, UserCheck, Edit, Users, Crown, X } from 'lucide-react';

export function formatDiasSemana(diasStr: string): string {
  if (!diasStr) return '';
  const dias = diasStr.split(', ');
  const formattedDays = dias.map(d => d.replace('-feira', ''));
  if (formattedDays.length === 1) return diasStr;
  const lastDay = formattedDays[formattedDays.length - 1];
  const otherDays = formattedDays.slice(0, -1);
  return `${otherDays.join(', ')} e ${lastDay}`;
}

export interface TurmaResponsavelItem {
  id: number | string;
  uid?: string;
  nome: string;
  cargo: 'professor' | 'instrutor' | 'admin';
  isPrincipal: boolean;
}

export function getTurmaProfessoresList(turma: ClassUnit, usuarios: User[] = []): TurmaResponsavelItem[] {
  if (!turma) return [];
  const result: TurmaResponsavelItem[] = [];
  const seenIds = new Set<string>();

  // 1. Prioridade: array turma.professores (tabela turma_professores)
  if (Array.isArray(turma.professores) && turma.professores.length > 0) {
    turma.professores.forEach((tp: any, idx: number) => {
      const canonicalUser = resolveCanonicalResponsibleUser(tp, usuarios);
      const rawId = String(tp.professorId || tp.id || tp.userId || '').trim();
      const canonicalId = canonicalUser ? String(canonicalUser.id) : rawId;
      if (!canonicalId || seenIds.has(canonicalId)) return;
      seenIds.add(canonicalId);

      const isUri = canonicalUser && (canonicalUser.tipo === 'admin' || canonicalUser.email === 'admin@admin.com' || canonicalUser.nome?.toLowerCase().includes('uri cruz'));
      const nome = isUri ? 'PROFESSOR YURI CRUZ' : (canonicalUser?.nome || tp.nome || `Prof. #${canonicalId}`);
      const cargo = (canonicalUser?.tipo as any) || tp.cargo || 'professor';
      const isPrincipal = tp.isPrincipal !== undefined ? Boolean(tp.isPrincipal) : idx === 0;

      result.push({
        id: canonicalUser ? canonicalUser.id : (isNaN(Number(canonicalId)) ? canonicalId : Number(canonicalId)),
        uid: canonicalUser?.uid,
        nome,
        cargo: cargo === 'instrutor' ? 'instrutor' : 'professor',
        isPrincipal,
      });
    });
  } else if (Array.isArray(turma.professoresIds) && turma.professoresIds.length > 0) {
    turma.professoresIds.forEach((pIdRaw, idx) => {
      const canonicalUser = resolveCanonicalResponsibleUser(pIdRaw, usuarios);
      const rawId = String(pIdRaw).trim();
      const canonicalId = canonicalUser ? String(canonicalUser.id) : rawId;
      if (!canonicalId || seenIds.has(canonicalId)) return;
      seenIds.add(canonicalId);

      const isUri = canonicalUser && (canonicalUser.tipo === 'admin' || canonicalUser.email === 'admin@admin.com' || canonicalUser.nome?.toLowerCase().includes('uri cruz'));
      const nome = isUri ? 'PROFESSOR YURI CRUZ' : (canonicalUser?.nome || `Prof. #${canonicalId}`);
      const cargo = (canonicalUser?.tipo as any) || 'professor';

      result.push({
        id: canonicalUser ? canonicalUser.id : (isNaN(Number(canonicalId)) ? canonicalId : Number(canonicalId)),
        uid: canonicalUser?.uid,
        nome,
        cargo: cargo === 'instrutor' ? 'instrutor' : 'professor',
        isPrincipal: idx === 0,
      });
    });
  }

  // 2. Fallback: campos legados se a lista estiver vazia
  if (result.length === 0) {
    if (turma.professorId || turma.professorNome) {
      const canonicalUser = resolveCanonicalResponsibleUser({
        id: turma.professorId,
        nome: turma.professorNome,
        cargo: 'professor',
      }, usuarios);

      const rawId = turma.professorId ? String(turma.professorId) : 'prof_legado';
      const canonicalId = canonicalUser ? String(canonicalUser.id) : rawId;
      seenIds.add(canonicalId);

      const isUri = canonicalUser && (canonicalUser.tipo === 'admin' || canonicalUser.email === 'admin@admin.com' || canonicalUser.nome?.toLowerCase().includes('uri cruz'));
      const nome = isUri ? 'PROFESSOR YURI CRUZ' : (canonicalUser?.nome || turma.professorNome || 'Professor Responsável');

      result.push({
        id: canonicalUser ? canonicalUser.id : (turma.professorId || canonicalId),
        uid: canonicalUser?.uid,
        nome,
        cargo: 'professor',
        isPrincipal: true,
      });
    }

    if (turma.instrutorId || turma.instrutorNome) {
      const canonicalUser = resolveCanonicalResponsibleUser({
        id: turma.instrutorId,
        nome: turma.instrutorNome,
        cargo: 'instrutor',
      }, usuarios);

      const rawId = turma.instrutorId ? String(turma.instrutorId) : 'inst_legado';
      const canonicalId = canonicalUser ? String(canonicalUser.id) : rawId;
      if (!seenIds.has(canonicalId)) {
        seenIds.add(canonicalId);
        result.push({
          id: canonicalUser ? canonicalUser.id : (turma.instrutorId || canonicalId),
          uid: canonicalUser?.uid,
          nome: canonicalUser?.nome || turma.instrutorNome || 'Instrutor Auxiliar',
          cargo: 'instrutor',
          isPrincipal: result.length === 0,
        });
      }
    }
  }

  return result;
}

interface TurmasPaneProps {
  user: User;
  turmas: ClassUnit[];
  alunos: Student[];
  onAddTurma: (
    nome: string,
    horario: string,
    diaSemana?: string,
    professorId?: number,
    professorNome?: string,
    instrutorId?: number,
    instrutorNome?: string,
    professores?: any[]
  ) => void;
  onUpdateTurma?: (
    turmaId: string,
    updatedFields: Partial<ClassUnit> & { professores?: any[]; professoresIds?: string[] }
  ) => void;
  onRemoveTurma: (id: string) => void;
  onToggleLockTurma?: (id: string) => void;
  onAprovarTurma?: (id: string) => void;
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
  onToggleStatus?: (id: number) => void;
  onDeletarAluno?: (id: number) => void;
  onChangePassword?: (alunoId: number, novaSenha: string) => void;
  usuarios?: User[];
  themeKey?: string;
  onAprovarUsuario?: (id: number) => void;
  onAddAuditLog?: (tipo: any, contexto: string, detalhe: string) => void;
  onUpdateAluno?: (id: number, updatedFields: Partial<Student>) => void;
  onUpdateUsuario?: (id: number, updatedFields: Partial<User>) => void;
}

const WEEKDAYS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo'
];

export default function TurmasPane({
  user,
  turmas,
  alunos = [],
  onAddTurma,
  onUpdateTurma,
  onRemoveTurma,
  onToggleLockTurma,
  onAprovarTurma,
  usuarios = [],
  themeKey = 'orange',
}: TurmasPaneProps) {
  const [turmaToDelete, setTurmaToDelete] = useState<string | null>(null);

  // Estados de Criação de Turma
  const [nomeTurma, setNomeTurma] = useState('');
  const [diasSelecionados, setDiasSelecionados] = useState<string[]>(['Segunda-feira']);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [horarioTurma, setHorarioTurma] = useState('');
  
  // Seleção Múltipla de Responsáveis na Criação (N:N)
  const isGlobalAdmin = isStrictAdmin(user);
  const isInstructorRole = user.tipo === 'instrutor';

  const availableResponsaveis = usuarios.filter(
    (u) =>
      u.aprovado &&
      (u.tipo === 'professor' || u.tipo === 'instrutor' || u.tipo === 'admin' || u.email === 'admin@admin.com')
  );

  const [selectedProfIds, setSelectedProfIds] = useState<string[]>(() => {
    if (!isGlobalAdmin && user.id) {
      return [String(user.id)];
    }
    return [];
  });
  const [responsavelPrincipalId, setResponsavelPrincipalId] = useState<string>(() => {
    if (!isGlobalAdmin && user.id) {
      return String(user.id);
    }
    return '';
  });
  const [profDropdownOpen, setProfDropdownOpen] = useState(false);

  // Estados do Modal de Edição de Turma (N:N)
  const [turmaToEdit, setTurmaToEdit] = useState<ClassUnit | null>(null);
  const [editNome, setEditNome] = useState('');
  const [editHorario, setEditHorario] = useState('');
  const [editDias, setEditDias] = useState<string[]>([]);
  const [editProfIds, setEditProfIds] = useState<string[]>([]);
  const [editPrincipalId, setEditPrincipalId] = useState<string>('');

  const toggleDia = (dia: string) => {
    setDiasSelecionados(prev => 
      prev.includes(dia) 
        ? prev.filter(d => d !== dia) 
        : [...prev, dia]
    );
  };

  const toggleProfId = (pId: string) => {
    setSelectedProfIds((prev) => {
      if (prev.includes(pId)) {
        const next = prev.filter((id) => id !== pId);
        if (responsavelPrincipalId === pId) {
          setResponsavelPrincipalId(next[0] || '');
        }
        return next;
      } else {
        const next = [...prev, pId];
        if (!responsavelPrincipalId) {
          setResponsavelPrincipalId(pId);
        }
        return next;
      }
    });
  };

  const toggleEditProfId = (pId: string, pUid?: string) => {
    setEditProfIds((prev) => {
      const isAlreadyIn = prev.some(
        (id) =>
          id === pId ||
          (pUid && id === pUid) ||
          (pId === '420' && id === '24') ||
          (pId === '24' && id === '420')
      );
      if (isAlreadyIn) {
        const next = prev.filter(
          (id) =>
            id !== pId &&
            (!pUid || id !== pUid) &&
            !(pId === '420' && id === '24') &&
            !(pId === '24' && id === '420')
        );
        if (
          editPrincipalId === pId ||
          (pUid && editPrincipalId === pUid) ||
          (pId === '420' && editPrincipalId === '24') ||
          (pId === '24' && editPrincipalId === '420')
        ) {
          setEditPrincipalId(next[0] || '');
        }
        return next;
      } else {
        const next = [...prev, pId];
        if (!editPrincipalId) {
          setEditPrincipalId(pId);
        }
        return next;
      }
    });
  };

  const visibleTurmas = turmas.filter((t: ClassUnit) => canUserViewTurma(t, user));

  const getThemeColorClass = (key?: string) => {
    switch (key) {
      case 'blue': return { text: 'text-blue-500', border: 'border-blue-500/20', focus: 'focus:border-blue-500', bg: 'bg-blue-500', from: 'from-blue-500 to-indigo-600' };
      case 'emerald': return { text: 'text-emerald-500', border: 'border-emerald-500/20', focus: 'focus:border-emerald-500', bg: 'bg-emerald-500', from: 'from-emerald-500 to-teal-600' };
      case 'purple': return { text: 'text-purple-500', border: 'border-purple-500/20', focus: 'focus:border-purple-500', bg: 'bg-purple-500', from: 'from-purple-500 to-fuchsia-600' };
      case 'red': return { text: 'text-red-500', border: 'border-red-500/20', focus: 'focus:border-red-500', bg: 'bg-red-500', from: 'from-red-500 to-rose-600' };
      case 'yellow': return { text: 'text-yellow-500', border: 'border-yellow-500/20', focus: 'focus:border-yellow-500', bg: 'bg-yellow-500', from: 'from-yellow-500 to-amber-600' };
      case 'white': return { text: 'text-white', border: 'border-white/20', focus: 'focus:border-white', bg: 'bg-white', from: 'from-white to-neutral-200' };
      case 'orange':
      default: return { text: 'text-orange-500', border: 'border-orange-500/20', focus: 'focus:border-orange-500', bg: 'bg-orange-500', from: 'from-orange-500 to-red-600' };
    }
  };

  const themeStyles = getThemeColorClass(themeKey);

  const handleAddTurmaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeTurma.trim()) {
      alert('Preencha o nome da turma!');
      return;
    }
    if (!horarioTurma || horarioTurma.length < 5) {
      alert('Preencha o horário corretamente (Ex: 19:30)!');
      return;
    }
    if (diasSelecionados.length === 0) {
      alert('Selecione pelo menos um dia da semana!');
      return;
    }

    // Monta a lista completa de professores/instrutores para a tabela turma_professores
    let profsToSave: any[] = [];
    if (selectedProfIds.length > 0) {
      profsToSave = selectedProfIds.map((pId) => {
        const u = usuarios.find((usr) => String(usr.id) === String(pId));
        const isPrincipal = String(pId) === String(responsavelPrincipalId);
        const cargo = u?.tipo === 'instrutor' ? 'instrutor' : 'professor';
        return {
          id: pId,
          professorId: pId,
          nome: u?.nome || '',
          cargo,
          isPrincipal,
        };
      });
    } else if (!isGlobalAdmin && user.id) {
      profsToSave = [{
        id: user.id,
        professorId: user.id,
        nome: user.nome || '',
        cargo: user.tipo === 'instrutor' ? 'instrutor' : 'professor',
        isPrincipal: true,
      }];
    }

    // Campos legados derivados para retrocompatibilidade
    let finalProfId: number | undefined = undefined;
    let finalProfNome: string | undefined = undefined;
    let finalInstId: number | undefined = undefined;
    let finalInstNome: string | undefined = undefined;

    const primaryProfObj = profsToSave.find((p) => p.isPrincipal) || profsToSave[0];
    if (primaryProfObj) {
      const u = usuarios.find((usr) => String(usr.id) === String(primaryProfObj.id));
      if (primaryProfObj.cargo === 'instrutor') {
        finalInstId = Number(primaryProfObj.id);
        finalInstNome = u?.nome || primaryProfObj.nome;
      } else {
        finalProfId = Number(primaryProfObj.id);
        finalProfNome = u?.nome || primaryProfObj.nome;
      }
    }

    const finalDias = diasSelecionados.join(', ');

    onAddTurma(
      nomeTurma.trim().toUpperCase(),
      horarioTurma,
      finalDias,
      finalProfId,
      finalProfNome,
      finalInstId,
      finalInstNome,
      profsToSave
    );

    setNomeTurma('');
    setHorarioTurma('');
    setDiasSelecionados(['Segunda-feira']);
    if (!isGlobalAdmin && user.id) {
      setSelectedProfIds([String(user.id)]);
      setResponsavelPrincipalId(String(user.id));
    } else {
      setSelectedProfIds([]);
      setResponsavelPrincipalId('');
    }
    setProfDropdownOpen(false);
    alert('Turma criada e equipe de responsáveis vinculada com sucesso!');
  };

  const handleStartEditTurma = (t: ClassUnit) => {
    setTurmaToEdit(t);
    setEditNome(t.nome || '');
    setEditHorario(t.horario || '');
    const diasArray = t.diaSemana ? t.diaSemana.split(', ').map((s) => s.trim()) : ['Segunda-feira'];
    setEditDias(diasArray);

    const profs = getTurmaProfessoresList(t, usuarios);
    const pIds = profs.map((p) => String(p.id));
    setEditProfIds(pIds);
    const principal = profs.find((p) => p.isPrincipal) || profs[0];
    setEditPrincipalId(principal ? String(principal.id) : (pIds[0] || ''));
  };

  const handleSaveEditTurma = () => {
    if (!turmaToEdit) return;
    if (!editNome.trim()) {
      alert('Preencha o nome da turma!');
      return;
    }
    if (!editHorario.trim() || editHorario.length < 5) {
      alert('Preencha o horário corretamente (Ex: 19:30)!');
      return;
    }
    if (editDias.length === 0) {
      alert('Selecione pelo menos um dia da semana!');
      return;
    }

    // Monta lista de professores e instrutores para sincronizar na tabela turma_professores
    const finalProfList = editProfIds.map((pId) => {
      const pUser = resolveCanonicalResponsibleUser(pId, usuarios);
      const isPrincipal =
        String(pId) === String(editPrincipalId) ||
        (pUser && (String(pUser.id) === String(editPrincipalId) || String(pUser.uid) === String(editPrincipalId)));
      const cargo = pUser?.tipo === 'instrutor' ? 'instrutor' : 'professor';
      const canonicalId = pUser ? pUser.id : pId;
      return {
        id: canonicalId,
        professorId: canonicalId,
        uid: pUser?.uid,
        nome: pUser?.nome || '',
        cargo,
        isPrincipal,
      };
    });

    const principalUser =
      resolveCanonicalResponsibleUser(editPrincipalId, usuarios) ||
      (finalProfList[0] ? resolveCanonicalResponsibleUser(finalProfList[0].id, usuarios) : null);

    let legProfId: number | undefined = undefined;
    let legProfNome: string | undefined = undefined;
    let legInstId: number | undefined = undefined;
    let legInstNome: string | undefined = undefined;

    if (principalUser) {
      if (principalUser.tipo === 'instrutor') {
        legInstId = Number(principalUser.id) || undefined;
        legInstNome = principalUser.nome;
      } else {
        legProfId = Number(principalUser.id) || undefined;
        legProfNome = principalUser.nome;
      }
    }

    if (onUpdateTurma) {
      onUpdateTurma(turmaToEdit.id, {
        nome: editNome.trim().toUpperCase(),
        horario: editHorario.trim(),
        diaSemana: editDias.join(', '),
        professorId: legProfId,
        professorNome: legProfNome,
        instrutorId: legInstId,
        instrutorNome: legInstNome,
        professores: finalProfList,
        professoresIds: editProfIds,
      });
    }

    setTurmaToEdit(null);
    alert('Turma e equipe de responsáveis atualizados com sucesso!');
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
        <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900 text-left">
          <Calendar className="w-5 h-5 text-orange-500" />
          <div>
            <h3 className="text-base font-bold text-white uppercase tracking-wider">Gestão de Turmas & Horários</h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              {isGlobalAdmin
                ? 'Controle central de turmas e equipe docente (Administrador Mestre)'
                : isInstructorRole
                ? `Painel de turmas sob responsabilidade do Instrutor ${user.nome}`
                : `Painel de turmas sob responsabilidade do Professor ${user.nome}`}
            </p>
          </div>
        </div>

        {/* FORMULÁRIO DE ADICIONAR TURMA COM MÚLTIPLOS RESPONSÁVEIS */}
        <form onSubmit={handleAddTurmaSubmit} className="bg-neutral-900/40 p-4 rounded-xl border border-neutral-850/60 mb-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            
            {/* NOME DA TURMA */}
            <div className="md:col-span-3 space-y-1 text-left">
              <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">Nome da Turma</label>
              <input
                type="text"
                required
                placeholder="Adulto No-Gi Avançado"
                value={nomeTurma}
                onChange={(e) => setNomeTurma(e.target.value.toUpperCase())}
                className={`w-full bg-[#1a1a1a] text-white text-xs border border-neutral-800 rounded-lg py-2 px-3 outline-none transition uppercase placeholder:normal-case ${themeStyles.focus}`}
              />
            </div>

            {/* DIAS DA SEMANA */}
            <div className="md:col-span-3 space-y-1 text-left relative">
              <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">Dias da Semana</label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className={`w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-lg py-2 px-3 text-xs outline-none transition cursor-pointer text-left flex justify-between items-center h-[34px] ${themeStyles.focus}`}
                >
                  <span className="truncate">
                    {diasSelecionados.length > 0 
                      ? formatDiasSemana(diasSelecionados.join(', ')) 
                      : 'Selecione os dias'}
                  </span>
                  <span className="text-neutral-500 text-[10px]">▼</span>
                </button>

                {dropdownOpen && (
                  <div className="absolute left-0 right-0 mt-1 bg-[#141414] border border-neutral-800 rounded-lg shadow-xl z-[100] p-3 space-y-2.5 animate-fade-in max-h-[280px] overflow-y-auto">
                    <div className="space-y-1.5">
                      {WEEKDAYS.map((dia) => {
                        const isSelected = diasSelecionados.includes(dia);
                        return (
                          <label
                            key={dia}
                            className={`flex items-center gap-2.5 p-1.5 rounded-md cursor-pointer text-xs transition select-none ${
                              isSelected ? 'bg-neutral-800/80 text-white font-semibold' : 'text-neutral-400 hover:bg-neutral-850'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleDia(dia)}
                              className="hidden"
                            />
                            <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition ${
                              isSelected ? `${themeStyles.bg} border-transparent text-white` : 'border-neutral-700 bg-neutral-900'
                            }`}>
                              {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </div>
                            <span>{dia}</span>
                          </label>
                        );
                      })}
                    </div>
                    
                    <div className="pt-2 border-t border-neutral-850 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          if (diasSelecionados.length === 0) {
                            alert('Selecione pelo menos um dia da semana!');
                            return;
                          }
                          setDropdownOpen(false);
                        }}
                        className={`px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider text-white transition ${themeStyles.bg}`}
                      >
                        Confirmar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* HORÁRIO */}
            <div className="md:col-span-2 space-y-1 text-left">
              <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">Horário</label>
              <input
                type="text"
                required
                placeholder="Ex: 19:30"
                maxLength={5}
                value={horarioTurma}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '');
                  if (digits.length <= 2) {
                    setHorarioTurma(digits);
                  } else {
                    setHorarioTurma(`${digits.slice(0, 2)}:${digits.slice(2, 4)}`);
                  }
                }}
                className={`w-full bg-[#1a1a1a] text-white text-xs border border-neutral-800 rounded-lg py-2 px-3 outline-none transition ${themeStyles.focus}`}
              />
            </div>

            {/* PROFESSORES / INSTRUTORES (MÚLTIPLA SELEÇÃO N:N) */}
            <div className="md:col-span-3 space-y-1 text-left relative">
              <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400 flex items-center gap-1">
                <Users className="w-3 h-3 text-orange-400" />
                <span>Professores & Instrutores</span>
              </label>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfDropdownOpen(!profDropdownOpen)}
                  className={`w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-lg py-2 px-3 text-xs outline-none transition cursor-pointer text-left flex justify-between items-center h-[34px] ${themeStyles.focus}`}
                >
                  <span className="truncate">
                    {selectedProfIds.length === 0
                      ? 'Vincular responsáveis...'
                      : `${selectedProfIds.length} responsável(is)`}
                  </span>
                  <span className="text-neutral-500 text-[10px]">▼</span>
                </button>

                {profDropdownOpen && (
                  <div className="absolute left-0 right-0 mt-1 bg-[#141414] border border-neutral-800 rounded-lg shadow-2xl z-[100] p-3 space-y-2.5 animate-fade-in max-h-[300px] overflow-y-auto">
                    <p className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider pb-1 border-b border-neutral-850">
                      Marque os responsáveis e escolha o Principal:
                    </p>
                    <div className="space-y-1.5">
                      {availableResponsaveis.map((p) => {
                        const isUri = p.tipo === 'admin' || p.email === 'admin@admin.com' || p.nome?.toLowerCase().includes('uri cruz');
                        const displayName = isUri ? 'PROFESSOR YURI CRUZ' : p.nome;
                        const roleLabel = p.tipo === 'instrutor' ? 'Instrutor' : 'Professor';
                        const isChecked = selectedProfIds.includes(String(p.id));
                        const isPrincipal = String(p.id) === String(responsavelPrincipalId);

                        return (
                          <div
                            key={p.id}
                            className={`p-2 rounded-lg border transition flex items-center justify-between gap-2 ${
                              isChecked ? 'bg-neutral-850/80 border-orange-500/40 text-white' : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:bg-neutral-850'
                            }`}
                          >
                            <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleProfId(String(p.id))}
                                className="hidden"
                              />
                              <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition shrink-0 ${
                                isChecked ? 'bg-orange-500 border-transparent text-white' : 'border-neutral-700 bg-neutral-900'
                              }`}>
                                {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold truncate">{displayName}</div>
                                <div className="text-[10px] text-neutral-400">{roleLabel}</div>
                              </div>
                            </label>

                            {isChecked && (
                              <button
                                type="button"
                                onClick={() => setResponsavelPrincipalId(String(p.id))}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition ${
                                  isPrincipal
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                    : 'bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700'
                                }`}
                                title={isPrincipal ? 'Responsável Principal' : 'Tornar Responsável Principal'}
                              >
                                <Crown className="w-2.5 h-2.5" />
                                <span>{isPrincipal ? 'Principal' : 'Tornar Princ.'}</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-2 border-t border-neutral-850 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setProfDropdownOpen(false)}
                        className={`px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider text-white transition ${themeStyles.bg}`}
                      >
                        Concluído
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* BOTAO ADICIONAR */}
            <div className="md:col-span-1 flex justify-center w-full">
              <button
                type="submit"
                className="w-full md:w-9 h-11 md:h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition shadow-md shadow-emerald-500/10 cursor-pointer active:scale-95 gap-2"
                title="Confirmar e Adicionar Turma"
              >
                <Check className="w-5 h-5 stroke-[3]" />
                <span className="md:hidden text-xs font-bold uppercase tracking-wider">Adicionar Turma</span>
              </button>
            </div>

          </div>

          {/* CHIPS DE RESPONSÁVEIS SELECIONADOS NO FORMULÁRIO */}
          {selectedProfIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-neutral-850/50">
              <span className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider mr-1">Equipe Docente:</span>
              {selectedProfIds.map((pId) => {
                const u = usuarios.find((usr) => String(usr.id) === String(pId));
                const isUri = u?.tipo === 'admin' || u?.email === 'admin@admin.com' || u?.nome?.toLowerCase().includes('uri cruz');
                const displayName = isUri ? 'PROF. YURI CRUZ' : u?.nome || `Prof. #${pId}`;
                const isPrincipal = String(pId) === String(responsavelPrincipalId);
                const isInst = u?.tipo === 'instrutor';

                return (
                  <span
                    key={pId}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border ${
                      isPrincipal
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : isInst
                        ? 'bg-amber-600/10 text-amber-400 border-amber-600/30'
                        : 'bg-orange-500/10 text-orange-400 border-orange-500/30'
                    }`}
                  >
                    {isPrincipal ? <Crown className="w-2.5 h-2.5 text-amber-400" /> : isInst ? <UserCheck className="w-2.5 h-2.5" /> : <Shield className="w-2.5 h-2.5" />}
                    <span>{displayName}</span>
                    {isPrincipal && <span className="text-[9px] text-amber-400/80 font-black">(Principal)</span>}
                    <button
                      type="button"
                      onClick={() => toggleProfId(pId)}
                      className="ml-1 hover:text-white"
                      title="Remover"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </form>

        {/* LISTAGEM DE TURMAS COM MÚLTIPLOS PROFESSORES E BOTÃO EDITAR */}
        <div className="space-y-2.5">
          {visibleTurmas.length > 0 ? (
            visibleTurmas.map((t: ClassUnit) => {
              const canDelete = canUserDeleteTurma(t, user);
              const enrolledCount = (alunos || []).filter((a) => {
                if (Array.isArray(a.turmaIds) && a.turmaIds.includes(String(t.id))) return true;
                if (a.turmaId && String(a.turmaId) === String(t.id)) return true;
                if (Array.isArray(a.turmas) && a.turmas.some((tn) => tn.toLowerCase() === t.nome.toLowerCase())) return true;
                if (a.turma && a.turma.toLowerCase().includes(t.nome.toLowerCase())) return true;
                return false;
              }).length;

              const profList = getTurmaProfessoresList(t, usuarios);

              return (
                <div
                  key={t.id}
                  className="bg-[#1a1a1a] p-3 sm:p-4 rounded-xl border border-neutral-800/80 flex flex-col sm:flex-row justify-between sm:items-center text-left hover:border-neutral-700 transition gap-3"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-white text-sm block truncate" title={t.nome}>
                        🥋 {t.nome}
                      </span>
                      {t.status === 'aguardando' && (
                        <span className="text-[10px] font-bold text-amber-300 bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3 text-amber-400" />
                          Aguardando Aprovação
                        </span>
                      )}
                      <span className="text-[10px] font-bold text-neutral-300 bg-neutral-800 px-2 py-0.5 rounded-full border border-neutral-700 shrink-0">
                        {enrolledCount} {enrolledCount === 1 ? 'aluno matriculado' : 'alunos matriculados'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span className="truncate">{formatDiasSemana(t.diaSemana || 'Segunda-feira')}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span className="truncate">{t.horario}</span>
                      </span>
                    </div>

                    {/* LISTA COMPLETA DE PROFESSORES / INSTRUTORES (N:N) */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {profList.length > 0 ? (
                        profList.map((p, pIdx) => {
                          const isInst = p.cargo === 'instrutor';
                          return (
                            <span
                              key={`${p.id}-${pIdx}`}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border ${
                                p.isPrincipal
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : isInst
                                  ? 'bg-amber-600/10 text-amber-400 border-amber-600/25'
                                  : 'bg-orange-500/10 text-orange-400 border-orange-500/25'
                              }`}
                            >
                              {p.isPrincipal ? (
                                <Crown className="w-2.5 h-2.5 text-amber-400" />
                              ) : isInst ? (
                                <UserCheck className="w-2.5 h-2.5 text-amber-500" />
                              ) : (
                                <Shield className="w-2.5 h-2.5 text-orange-500" />
                              )}
                              <span>
                                {isInst ? 'Instr.' : 'Prof.'} {p.nome}
                              </span>
                              {p.isPrincipal && <span className="text-[9px] text-amber-400/80 font-black">(Principal)</span>}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-[10px] text-neutral-500 italic">Nenhum responsável vinculado</span>
                      )}
                    </div>
                  </div>

                  {/* AÇÕES DA TURMA */}
                  <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                    {t.status === 'aguardando' && isGlobalAdmin && onAprovarTurma && (
                      <button
                        type="button"
                        onClick={() => onAprovarTurma(t.id)}
                        className="p-2 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 border border-emerald-500/40 transition active:scale-95 cursor-pointer flex items-center gap-1 text-xs font-bold mr-1"
                        title="Aprovar Turma"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Aprovar</span>
                      </button>
                    )}

                    {/* BOTÃO EDITAR TURMA & RESPONSÁVEIS */}
                    <button
                      type="button"
                      onClick={() => handleStartEditTurma(t)}
                      className="p-2 rounded-lg text-neutral-400 hover:text-orange-400 hover:bg-orange-500/10 border border-neutral-800 hover:border-orange-500/30 transition active:scale-95 cursor-pointer"
                      title="Editar Turma e Responsáveis"
                    >
                      <Edit className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleLockTurma?.(t.id)}
                      className={`p-2 rounded-lg transition active:scale-95 cursor-pointer ${
                        t.locked
                          ? 'text-orange-500 hover:bg-orange-500/10'
                          : 'text-neutral-500 hover:text-white hover:bg-neutral-800'
                      }`}
                      title={t.locked ? 'Destravar Turma' : 'Travar Turma'}
                    >
                      {t.locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                    </button>
                    
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          if (t.locked) {
                            alert('Esta turma está protegida contra exclusão! Desative o cadeado para excluí-la.');
                            return;
                          }
                          setTurmaToDelete(t.id);
                        }}
                        className={`p-2 rounded-lg transition cursor-pointer active:scale-95 ${
                          t.locked
                            ? 'text-neutral-600 opacity-40 cursor-not-allowed'
                            : 'text-neutral-500 hover:text-red-500 hover:bg-red-500/10'
                        }`}
                        title="Remover Turma"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-10 opacity-50 text-sm">
              {isGlobalAdmin
                ? 'Nenhuma turma cadastrada no calendário'
                : isInstructorRole
                ? 'Nenhuma turma cadastrada para o seu perfil de instrutor'
                : 'Nenhuma turma cadastrada para o seu perfil de professor'}
            </div>
          )}
        </div>
      </div>

      {/* MODAL DE EDIÇÃO DE TURMA & RESPONSÁVEIS */}
      {turmaToEdit !== null && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[99999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-850">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Edit className="w-5 h-5 text-orange-500" />
                Editar Turma & Responsáveis
              </h3>
              <button
                type="button"
                onClick={() => setTurmaToEdit(null)}
                className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* NOME */}
            <div className="space-y-1">
              <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">Nome da Turma</label>
              <input
                type="text"
                required
                value={editNome}
                onChange={(e) => setEditNome(e.target.value.toUpperCase())}
                className="w-full bg-[#1a1a1a] text-white text-xs border border-neutral-800 rounded-lg py-2 px-3 outline-none focus:border-orange-500 transition uppercase"
              />
            </div>

            {/* HORÁRIO */}
            <div className="space-y-1">
              <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">Horário</label>
              <input
                type="text"
                required
                maxLength={5}
                placeholder="19:30"
                value={editHorario}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '');
                  if (digits.length <= 2) {
                    setEditHorario(digits);
                  } else {
                    setEditHorario(`${digits.slice(0, 2)}:${digits.slice(2, 4)}`);
                  }
                }}
                className="w-full bg-[#1a1a1a] text-white text-xs border border-neutral-800 rounded-lg py-2 px-3 outline-none focus:border-orange-500 transition"
              />
            </div>

            {/* DIAS DA SEMANA */}
            <div className="space-y-1">
              <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">Dias da Semana</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {WEEKDAYS.map((dia) => {
                  const isChecked = editDias.includes(dia);
                  return (
                    <label
                      key={dia}
                      className={`flex items-center gap-2 p-1.5 rounded-lg border cursor-pointer text-xs transition ${
                        isChecked
                          ? 'bg-orange-500/15 border-orange-500/40 text-white font-semibold'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:bg-neutral-850'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          setEditDias((prev) =>
                            prev.includes(dia) ? prev.filter((d) => d !== dia) : [...prev, dia]
                          );
                        }}
                        className="hidden"
                      />
                      <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition shrink-0 ${
                        isChecked ? 'bg-orange-500 border-transparent text-white' : 'border-neutral-700 bg-neutral-900'
                      }`}>
                        {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </div>
                      <span className="truncate">{dia.replace('-feira', '')}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* EQUIPE DE PROFESSORES / INSTRUTORES (RELAÇÃO N:N) */}
            <div className="space-y-2 pt-2 border-t border-neutral-850">
              <div className="flex items-center justify-between">
                <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-orange-400" />
                  <span>Professores & Instrutores da Turma</span>
                </label>
                <span className="text-[10px] text-neutral-500">
                  {editProfIds.length} vinculado(s)
                </span>
              </div>

              <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                {availableResponsaveis.map((p) => {
                  const isUri = p.tipo === 'admin' || p.email === 'admin@admin.com' || p.nome?.toLowerCase().includes('uri cruz');
                  const displayName = isUri ? 'PROFESSOR YURI CRUZ' : p.nome;
                  const roleLabel = p.tipo === 'instrutor' ? 'Instrutor' : 'Professor';
                  const isChecked = editProfIds.some(
                    (id) =>
                      String(id) === String(p.id) ||
                      (p.uid && String(id) === String(p.uid)) ||
                      (String(p.id) === '420' && String(id) === '24')
                  );
                  const isPrincipal =
                    String(p.id) === String(editPrincipalId) ||
                    (p.uid && String(p.uid) === String(editPrincipalId)) ||
                    (String(p.id) === '420' && String(editPrincipalId) === '24');

                  return (
                    <div
                      key={p.id}
                      className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                        isChecked
                          ? 'bg-neutral-850/90 border-orange-500/40 text-white'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:bg-neutral-850'
                      }`}
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleEditProfId(String(p.id), p.uid)}
                          className="hidden"
                        />
                        <div className={`w-4 h-4 rounded flex items-center justify-center border transition shrink-0 ${
                          isChecked ? 'bg-orange-500 border-transparent text-white' : 'border-neutral-700 bg-neutral-900'
                        }`}>
                          {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">{displayName}</div>
                          <div className="text-[10px] text-neutral-400">{roleLabel}</div>
                        </div>
                      </label>

                      {isChecked && (
                        <button
                          type="button"
                          onClick={() => setEditPrincipalId(String(p.id))}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition shrink-0 ${
                            isPrincipal
                              ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                              : 'bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700'
                          }`}
                          title={isPrincipal ? 'Responsável Principal da Turma' : 'Definir como Principal'}
                        >
                          <Crown className="w-3 h-3 text-amber-400" />
                          <span>{isPrincipal ? 'Principal' : 'Tornar Princ.'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* BOTÕES DE SALVAR / CANCELAR */}
            <div className="flex justify-end gap-2.5 pt-3 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setTurmaToEdit(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEditTurma}
                className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-orange-500/20 transition cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                Salvar Alterações
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CONFIRMAR EXCLUSÃO MODAL */}
      {turmaToDelete !== null && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2 text-red-500">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              Confirmar Exclusão
            </h3>
            <p className="text-neutral-300 text-xs leading-relaxed mb-6">
              Deseja realmente excluir este horário/turma?
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setTurmaToDelete(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Não
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveTurma(turmaToDelete);
                  setTurmaToDelete(null);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-red-600/15 transition cursor-pointer"
              >
                Sim
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
