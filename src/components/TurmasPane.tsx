import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ClassUnit, Student, User } from '../types';
import { isStrictAdmin, canUserViewTurma, canUserDeleteTurma } from '../utils/authorizationUtils';
import { Calendar, Trash2, Plus, Clock, Shield, Check, Lock, Unlock, AlertTriangle, UserCheck } from 'lucide-react';

export function formatDiasSemana(diasStr: string): string {
  if (!diasStr) return '';
  const dias = diasStr.split(', ');
  const formattedDays = dias.map(d => d.replace('-feira', ''));
  if (formattedDays.length === 1) return diasStr; // Keep full name if only 1 day, e.g. "Segunda-feira"
  const lastDay = formattedDays[formattedDays.length - 1];
  const otherDays = formattedDays.slice(0, -1);
  return `${otherDays.join(', ')} e ${lastDay}`;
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
    instrutorNome?: string
  ) => void;
  onRemoveTurma: (id: string) => void;
  onToggleLockTurma?: (id: string) => void;
  onAprovarTurma?: (id: string) => void;
  onAddAluno: (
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
  usuarios?: User[];
  themeKey?: string;
  onAprovarUsuario?: (id: number) => void;
  onAddAuditLog?: (tipo: any, contexto: string, detalhe: string) => void;
  onUpdateAluno?: (id: number, updatedFields: Partial<Student>) => void;
  onUpdateUsuario?: (id: number, updatedFields: Partial<User>) => void;
}

export default function TurmasPane({
  user,
  turmas,
  alunos,
  onAddTurma,
  onRemoveTurma,
  onToggleLockTurma,
  onAprovarTurma,
  onAddAluno,
  onToggleStatus,
  onDeletarAluno,
  onChangePassword,
  usuarios = [],
  themeKey = 'orange',
  onAprovarUsuario,
  onAddAuditLog,
  onUpdateAluno,
  onUpdateUsuario,
}: TurmasPaneProps) {
  const [turmaToDelete, setTurmaToDelete] = useState<string | null>(null);

  // New form fields matching training schedule
  const [nomeTurma, setNomeTurma] = useState('');
  const [diaSemana, setDiaSemana] = useState('Segunda-feira');
  const [diasSelecionados, setDiasSelecionados] = useState<string[]>(['Segunda-feira']);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [horarioTurma, setHorarioTurma] = useState('');
  const [responsavelIdStr, setResponsavelIdStr] = useState('');

  const isGlobalAdmin = isStrictAdmin(user);
  const isInstructorRole = user.tipo === 'instrutor';

  const WEEKDAYS = [
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
    'Domingo'
  ];

  const toggleDia = (dia: string) => {
    setDiasSelecionados(prev => 
      prev.includes(dia) 
        ? prev.filter(d => d !== dia) 
        : [...prev, dia]
    );
  };

  const availableResponsaveis = usuarios.filter(
    (u) =>
      u.aprovado &&
      (u.tipo === 'professor' || u.tipo === 'instrutor' || u.tipo === 'admin' || u.email === 'admin@admin.com')
  );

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
    if (!nomeTurma) {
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

    let finalProfId: number | undefined = undefined;
    let finalProfNome: string | undefined = undefined;
    let finalInstId: number | undefined = undefined;
    let finalInstNome: string | undefined = undefined;

    if (isGlobalAdmin) {
      const matched = availableResponsaveis.find((p) => p.id === Number(responsavelIdStr));
      if (matched) {
        if (matched.tipo === 'instrutor') {
          finalInstId = matched.id;
          finalInstNome = matched.nome;
        } else {
          finalProfId = matched.id;
          finalProfNome = matched.nome;
        }
      }
    } else if (isInstructorRole) {
      finalInstId = typeof user.id === 'number' ? user.id : Number(user.id) || undefined;
      finalInstNome = user.nome;
    } else {
      finalProfId = typeof user.id === 'number' ? user.id : Number(user.id) || undefined;
      finalProfNome = user.nome;
    }

    // Save the combined days as a comma-separated string
    const finalDias = diasSelecionados.join(', ');

    onAddTurma(
      nomeTurma,
      horarioTurma,
      finalDias,
      finalProfId,
      finalProfNome,
      finalInstId,
      finalInstNome
    );

    setNomeTurma('');
    setHorarioTurma('');
    setResponsavelIdStr('');
    setDiasSelecionados(['Segunda-feira']);
    setDiaSemana('Segunda-feira');
    alert('Turma e horário adicionados com sucesso!');
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900 text-left">
            <Calendar className={`w-5.5 h-5.5 ${themeStyles.text}`} />
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wider">Gestão de Horários & Turmas</h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                {isGlobalAdmin
                  ? 'Controle central de turmas e horários de toda a academia (Administrador Mestre)'
                  : isInstructorRole
                  ? `Painel de turmas sob responsabilidade do Instrutor ${user.nome}`
                  : `Painel de turmas sob responsabilidade do Professor ${user.nome}`}
              </p>
            </div>
          </div>

          {/* FORMULARIO DE ADICIONAR TURMA */}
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

              {/* DIA DA SEMANA */}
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
                              className="flex items-center gap-2.5 text-xs text-neutral-300 hover:text-white cursor-pointer select-none py-1 px-1.5 rounded hover:bg-white/5 transition"
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleDia(dia)}
                                className={`rounded border-neutral-800 bg-[#1a1a1a] text-orange-500 focus:ring-0 focus:ring-offset-0 h-4.5 w-4.5 cursor-pointer accent-orange-500`}
                              />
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
                            setDiaSemana(diasSelecionados.join(', '));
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

              {/* HORARIO (FORMATADO AUTOMATICAMENTE) */}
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

              {/* RESPONSAVEL */}
              <div className="md:col-span-3 space-y-1 text-left">
                <label className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">
                  {isInstructorRole ? 'Instrutor Responsável' : 'Professor Responsável'}
                </label>
                {isGlobalAdmin ? (
                  <select
                    value={responsavelIdStr}
                    onChange={(e) => setResponsavelIdStr(e.target.value)}
                    className={`w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-lg py-2 px-3 text-xs outline-none transition cursor-pointer ${themeStyles.focus}`}
                  >
                    <option value="">Selecionar Responsável</option>
                    {availableResponsaveis.map((p) => {
                      const isUri = p.tipo === 'admin' || p.email === 'admin@admin.com' || p.nome.toLowerCase().includes('admin') || p.nome.toLowerCase().includes('uri cruz') || p.nome.toLowerCase().includes('yuri cruz');
                      const roleLabel = p.tipo === 'instrutor' ? 'Instrutor' : 'Professor';
                      return (
                        <option key={p.id} value={p.id}>
                          {isUri ? 'PROFESSOR YURI CRUZ' : `${p.nome} (${roleLabel})`}
                        </option>
                      );
                    })}
                  </select>
                ) : isInstructorRole ? (
                  <div className="w-full bg-[#161616] text-amber-400 font-bold border border-neutral-800 rounded-lg py-2 px-3 text-xs flex items-center gap-2 select-none">
                    <UserCheck className="w-3.5 h-3.5 text-amber-500" />
                    <span className="truncate">{user.nome ? `INSTR. ${user.nome.toUpperCase()}` : 'SEU PERFIL DE INSTRUTOR'}</span>
                  </div>
                ) : (
                  <div className="w-full bg-[#161616] text-orange-400 font-bold border border-neutral-800 rounded-lg py-2 px-3 text-xs flex items-center gap-2 select-none">
                    <Shield className="w-3.5 h-3.5 text-orange-500" />
                    <span className="truncate">{user.nome ? `PROF. ${user.nome.toUpperCase()}` : 'SEU PERFIL DE PROFESSOR'}</span>
                  </div>
                )}
              </div>

              {/* ADICIONAR BUTTON */}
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
          </form>

          {/* LISTA TURMAS */}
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

                return (
                  <div
                    key={t.id}
                    className="bg-[#1a1a1a] p-3 sm:p-4 rounded-xl border border-neutral-800/80 flex flex-col sm:flex-row justify-between sm:items-center text-left hover:border-neutral-700 transition gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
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
                        {t.professorNome && (
                          <span className={`flex items-center gap-1 text-[10px] uppercase font-bold ${themeStyles.text} truncate`}>
                            <Shield className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Prof: {t.professorNome.replace(/Y+URI/gi, 'YURI').replace(/\bURI\b/gi, 'YURI')}</span>
                          </span>
                        )}
                        {t.instrutorNome && (
                          <span className="flex items-center gap-1 text-[10px] uppercase font-bold text-amber-400 truncate">
                            <UserCheck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span className="truncate">Instrutor: {t.instrutorNome}</span>
                          </span>
                        )}
                      </div>
                    </div>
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

                      <button
                        onClick={() => onToggleLockTurma?.(t.id)}
                        className={`p-2 rounded-lg transition active:scale-95 cursor-pointer ${
                          t.locked
                            ? 'text-orange-500 hover:bg-orange-500/10'
                            : 'text-neutral-500 hover:text-white hover:bg-neutral-800'
                        }`}
                        title={t.locked ? 'Destravar Turma' : 'Travar Turma'}
                      >
                        {t.locked ? <Lock className="w-4.5 h-4.5" /> : <Unlock className="w-4.5 h-4.5" />}
                      </button>
                      
                      {canDelete && (
                        <button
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
                          <Trash2 className="w-4.5 h-4.5" />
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
                onClick={() => setTurmaToDelete(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Não
              </button>
              <button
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
