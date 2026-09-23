import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { User, UserRole, isAdultPerson, TituloTratamento, ClassUnit, Student } from '../types';
import { Users, Search, Phone, Mail, MessageCircle, Key, Trash2, CheckCircle, Edit, Shield, Award, Calendar, BookOpen, ShieldAlert } from 'lucide-react';
import { ModalAuditoriaTurmas } from './ModalAuditoriaTurmas';
import { maskPhone } from '../utils/formatters';
import {
  isProvisionalCpf,
  maskCPF,
  isValidCPF,
  isSyntheticEmail,
  getCleanDisplayEmail,
  formatUserDisplayEmail,
} from '../utils/cpfUtils';
import {
  TRATAMENTOS_PROFESSORES_DISPONIVEIS,
  getProfessorTratamento,
  formatProfessorDisplayName,
  getTurmasDoProfessor,
} from '../utils/professorUtils';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { findCanonicalStudentForUser } from '../utils/operationalEligibility';

interface ProfessoresPaneProps {
  currentUser: User;
  usuarios: User[];
  alunos?: Student[];
  turmas?: ClassUnit[];
  onAprovarUsuario: (id: number) => void;
  onDeletarUsuario: (id: number) => void;
  onChangeUserPassword: (id: any, novaSenha: string) => Promise<boolean> | void;
  onUpdateUsuario?: (
    id: number,
    updatedFields: Partial<User> & {
      turma?: string;
      turmaId?: string;
      turmaIds?: string[];
      turmas?: string[];
      dataInicioTreino?: string;
      professorResponsavelId?: number;
      professorResponsavelNome?: string;
    }
  ) => Promise<boolean> | void;
}

export default function ProfessoresPane({
  currentUser,
  usuarios,
  alunos = [],
  turmas = [],
  onAprovarUsuario,
  onDeletarUsuario,
  onChangeUserPassword,
  onUpdateUsuario,
}: ProfessoresPaneProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showDedupModal, setShowDedupModal] = useState(false);
  
  // Password Change Modal State
  const [profToChangePassword, setProfToChangePassword] = useState<number | null>(null);
  const [profNameToChangePassword, setProfNameToChangePassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState('');

  // Delete Confirmation State
  const [profToDelete, setProfToDelete] = useState<number | null>(null);
  const [profNameToDelete, setProfNameToDelete] = useState<string>('');

  // Edit User Modal State
  const [userToEdit, setUserToEdit] = useState<User | null>(null);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [editUserNome, setEditUserNome] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserNaoPossuiEmail, setEditUserNaoPossuiEmail] = useState(false);
  const [editUserCpf, setEditUserCpf] = useState('');
  const [editUserDataNascimento, setEditUserDataNascimento] = useState('');
  const [editUserFaixa, setEditUserFaixa] = useState('');
  const [editUserWhatsapp, setEditUserWhatsapp] = useState('');
  const [editUserNaoPossuiWhatsapp, setEditUserNaoPossuiWhatsapp] = useState(false);
  const [editUserTipo, setEditUserTipo] = useState<UserRole>('professor');
  const [editUserTratamento, setEditUserTratamento] = useState<TituloTratamento>('Professor');
  const [editUserTurmaIds, setEditUserTurmaIds] = useState<string[]>([]);
  const [editUserTurmas, setEditUserTurmas] = useState<string[]>([]);
  const [editUserDataInicioTreino, setEditUserDataInicioTreino] = useState('');

  const handleStartEditUser = (user: User) => {
    setUserToEdit(user);
    setEditUserNome(user.nome || '');

    const hasNoEmail = Boolean(user.naoPossuiEmail || isSyntheticEmail(user.email));
    setEditUserNaoPossuiEmail(hasNoEmail);
    setEditUserEmail(hasNoEmail ? '' : (user.email || ''));

    setEditUserCpf(user.cpf || '');
    setEditUserDataNascimento(user.dataNascimento || '');
    setEditUserFaixa(user.faixa || 'Faixa Preta');
    setEditUserWhatsapp(user.whatsapp || '');
    setEditUserTipo(user.tipo || 'professor');
    setEditUserTratamento(getProfessorTratamento(user));

    const matchedStudent = findCanonicalStudentForUser(user, alunos);

    setEditUserNaoPossuiWhatsapp(Boolean(user.naoPossuiWhatsapp || matchedStudent?.naoPossuiWhatsapp || (!user.whatsapp && !matchedStudent?.whatsapp)));

    // Fonte canônica de turmas: turmaIds. Nunca fazer merge com turmas antigas ou strings legadas.
    let rawTurmaIds: string[] = [];
    if (Array.isArray((user as any).turmaIds)) {
      rawTurmaIds = (user as any).turmaIds.map((tid: any) => String(tid).trim()).filter(Boolean);
    } else if (matchedStudent && Array.isArray((matchedStudent as any).turmaIds)) {
      rawTurmaIds = (matchedStudent as any).turmaIds.map((tid: any) => String(tid).trim()).filter(Boolean);
    } else if ((user as any).turmaId) {
      rawTurmaIds = [String((user as any).turmaId).trim()];
    } else if ((matchedStudent as any)?.turmaId) {
      rawTurmaIds = [String((matchedStudent as any).turmaId).trim()];
    }

    const existingTurmaIds = new Set(turmas.map((t) => String(t.id)));
    const validInitIds = Array.from(new Set(rawTurmaIds.filter((id) => existingTurmaIds.has(id))));
    const resolvedNames = validInitIds
      .map((id) => turmas.find((t) => String(t.id) === id)?.nome)
      .filter(Boolean) as string[];

    setEditUserTurmaIds(validInitIds);
    setEditUserTurmas(resolvedNames);
    setEditUserDataInicioTreino(matchedStudent?.dataInicioTreino || user.dataInicioTreino || '');
  };

  // Helper for WhatsApp link
  const getWhatsAppUrl = (phone?: string) => {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, '');
    if (!digits) return null;
    const fullDigits = digits.length <= 11 ? `55${digits}` : digits;
    return `https://wa.me/${fullDigits}`;
  };

  // Canonical filter for professor/instructor turmas
  const getTurmasDoProf = (profOrId: User | number | string) => {
    return getTurmasDoProfessor(profOrId, turmas, usuarios);
  };

  const filteredProfs = usuarios.filter((u) => {
    if (u.tipo === 'aluno') return false;
    // Exclude unapproved/pending accounts from Gestão
    if (!u.aprovado) return false;

    // For Professors and Instructors: never show ADMINISTRADOR accounts, and only show their own profile
    if (currentUser && currentUser.tipo !== 'admin') {
      if (u.tipo === 'admin' || u.email === 'admin@admin.com' || u.nome.toUpperCase().includes('ADMINISTRADOR')) {
        return false;
      }
      if (u.id !== currentUser.id) {
        return false;
      }
    }

    const term = searchTerm.toLowerCase();
    return (
      u.nome.toLowerCase().includes(term) ||
      (u.email && !isSyntheticEmail(u.email) && !u.naoPossuiEmail && u.email.toLowerCase().includes(term)) ||
      (u.whatsapp && u.whatsapp.includes(term))
    );
  });

  const getRoleBadgeColor = (tipo: string) => {
    switch (tipo) {
      case 'admin':
        return 'bg-red-600/20 text-red-400 border border-red-500/30';
      case 'professor':
        return 'bg-orange-500/20 text-orange-400 border border-orange-500/30';
      case 'instrutor':
        return 'bg-amber-500/20 text-amber-300 border border-amber-500/30';
      default:
        return 'bg-neutral-800 text-neutral-400';
    }
  };

  const getRoleLabel = (tipo: string) => {
    switch (tipo) {
      case 'admin':
        return 'Administrador';
      case 'professor':
        return 'Professor';
      case 'instrutor':
        return 'Instrutor';
      default:
        return tipo;
    }
  };

  return (
    <div className="space-y-6 text-left">
      {/* HEADER E FILTRO */}
      <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
        <div className="flex justify-between items-center pb-3 border-b border-neutral-900 flex-wrap gap-4">
          <div className="flex items-center gap-2 text-orange-500">
            <Users className="w-5.5 h-5.5" />
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wider">Corpo Docente & Administração</h3>
              <p className="text-xs text-neutral-400 mt-0.5">Mestres, Professores, Instrutores e Administradores da plataforma</p>
            </div>
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            {currentUser?.tipo === 'admin' && (
              <button
                type="button"
                onClick={() => setShowDedupModal(true)}
                className="flex items-center gap-2 px-3.5 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-xl text-xs font-bold transition shrink-0"
                title="Auditar e reconciliar turmas duplicadas"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Auditar Turmas Duplicadas</span>
              </button>
            )}
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-3 top-3 text-neutral-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Filtrar por nome, email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 pl-9 pr-4 text-xs focus:border-orange-500 outline-none transition"
              />
            </div>
          </div>
        </div>

        {/* DESKTOP TABLE VIEW */}
        <div className="hidden md:block overflow-hidden border border-neutral-800/80 rounded-2xl mt-6 bg-[#161616]">
          <table className="w-full table-fixed border-collapse text-left">
            <colgroup>
              <col className="w-12" />
              <col className="w-[20%]" />
              <col className="w-[11%]" />
              <col className="w-[25%]" />
              <col className="w-[18%]" />
              <col className="w-[13%]" />
              <col className="w-[8%]" />
              <col className="w-[110px]" />
            </colgroup>
            <thead>
              <tr className="bg-[#1c1c1c] border-b border-neutral-800 text-neutral-400 text-[10px] uppercase font-bold tracking-wider">
                <th className="py-3 px-2 text-center">Foto</th>
                <th className="py-3 px-2">Nome</th>
                <th className="py-3 px-2">Perfil</th>
                <th className="py-3 px-2">Turmas Ministradas</th>
                <th className="py-3 px-2">E-mail</th>
                <th className="py-3 px-2">Telefone / WA</th>
                <th className="py-3 px-2 text-center">Status</th>
                <th className="py-3 px-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-900">
              {filteredProfs.length > 0 ? (
                filteredProfs.map((prof) => {
                  const isAdminAccount = prof.tipo === 'admin' || prof.email === 'admin@admin.com';
                  const waUrl = getWhatsAppUrl(prof.whatsapp);
                  const profTurmas = getTurmasDoProf(prof);

                  return (
                    <tr key={prof.id} className="hover:bg-neutral-800/20 transition-colors">
                      <td className="py-2.5 px-2 text-center">
                        {prof.fotoPerfil ? (
                          <img
                            src={prof.fotoPerfil}
                            alt={prof.nome}
                            className="w-8 h-8 rounded-full object-cover border border-neutral-700 mx-auto"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border mx-auto ${
                            isAdminAccount
                              ? 'bg-red-500/10 border-red-500/30 text-red-400'
                              : 'bg-neutral-800 border-neutral-700 text-neutral-400'
                          }`}>
                            {prof.nome.charAt(0).toUpperCase()}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 font-semibold text-white text-xs min-w-0">
                        <div className="truncate text-white text-xs font-semibold" title={prof.nome}>{prof.nome}</div>
                        <div className="flex items-center gap-1 mt-0.5 min-w-0">
                          <span className="text-[10px] text-orange-400 font-semibold flex items-center gap-0.5 truncate" title={formatProfessorDisplayName(prof)}>
                            <Award className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{formatProfessorDisplayName(prof)}</span>
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-xs">
                        <span className={`inline-block text-[9px] font-extrabold uppercase tracking-wider py-0.5 px-2 rounded-md ${getRoleBadgeColor(prof.tipo)}`}>
                          {getRoleLabel(prof.tipo)}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-xs min-w-0">
                        {profTurmas.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1">
                            {profTurmas.slice(0, 2).map((t) => (
                              <span
                                key={t.id}
                                className="inline-block text-[10px] bg-neutral-900 border border-neutral-750 text-neutral-200 px-1.5 py-0.5 rounded font-medium truncate max-w-[110px]"
                                title={`${t.nome}${t.horario ? ` (${t.horario})` : ''}`}
                              >
                                {t.nome}
                              </span>
                            ))}
                            {profTurmas.length > 2 && (
                              <span
                                className="inline-block text-[9px] bg-neutral-800 border border-neutral-700 text-neutral-300 px-1.5 py-0.5 rounded font-bold cursor-help"
                                title={profTurmas.map((t) => `${t.nome}${t.horario ? ` (${t.horario})` : ''}`).join('\n')}
                              >
                                +{profTurmas.length - 2}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-neutral-500 italic">Sem turmas</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-xs text-neutral-300 font-mono min-w-0">
                        {isSyntheticEmail(prof.email) || prof.naoPossuiEmail ? (
                          <span className="text-[11px] text-neutral-500 italic">Não possui e-mail</span>
                        ) : (
                          <span className="flex items-center gap-1 truncate" title={prof.email}>
                            <Mail className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                            <span className="truncate text-[11px]">{prof.email}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-xs text-neutral-300">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-neutral-300 text-[11px] truncate" title={prof.whatsapp || 'Não cadastrado'}>
                            {prof.whatsapp ? maskPhone(prof.whatsapp) : <span className="text-neutral-500 italic text-[10px]">Não cadastrado</span>}
                          </span>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white transition shrink-0"
                              title="Abrir WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center text-xs">
                        {prof.aprovado ? (
                          <span className="inline-flex items-center gap-0.5 text-[9px] text-emerald-400 bg-emerald-500/10 py-0.5 px-1.5 rounded font-bold uppercase tracking-wider">
                            <CheckCircle className="w-2.5 h-2.5" />
                            Ativo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-[9px] text-amber-400 bg-amber-500/10 py-0.5 px-1.5 rounded font-bold uppercase tracking-wider animate-pulse">
                            Pendente
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right text-xs">
                        <div className="flex items-center justify-end gap-1">
                          {/* APPROVE ACTION BUTTON */}
                          {!prof.aprovado && currentUser.tipo === 'admin' && (
                            <button
                              onClick={() => {
                                onAprovarUsuario(prof.id);
                                alert(`Perfil de "${prof.nome}" aprovado!`);
                              }}
                              className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer"
                              title="Homologar perfil"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* EDIT USER BUTTON */}
                          {currentUser.tipo === 'admin' && (
                            <button
                              onClick={() => handleStartEditUser(prof)}
                              className="p-1.5 rounded-lg transition bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/20 cursor-pointer"
                              title="Editar Cadastro"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* CHANGE PASSWORD BUTTON */}
                          {currentUser.tipo === 'admin' && (
                            <button
                              onClick={() => {
                                setProfToChangePassword(prof.id);
                                setProfNameToChangePassword(prof.nome);
                                setNewPassword('');
                              }}
                              className="p-1.5 rounded-lg transition bg-neutral-800 hover:bg-amber-500 text-neutral-300 hover:text-white border border-neutral-700 hover:border-amber-500 cursor-pointer"
                              title="Alterar Senha"
                            >
                              <Key className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* EXCLUIR BUTTON - COMPLETELY HIDDEN FOR ADMIN ACCOUNTS */}
                          {!isAdminAccount && currentUser.tipo === 'admin' && (
                            <button
                              onClick={() => {
                                setProfToDelete(prof.id);
                                setProfNameToDelete(prof.nome);
                              }}
                              className="p-1.5 rounded-lg transition bg-neutral-800 hover:bg-red-600 hover:text-white text-neutral-400 border border-neutral-700 hover:border-red-600 cursor-pointer"
                              title="Excluir cadastro"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-neutral-500 text-xs">
                    Nenhum profissional localizado com este termo de busca.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* MOBILE CARDS VIEW */}
        <div className="md:hidden space-y-3 mt-6">
          {filteredProfs.length > 0 ? (
            filteredProfs.map((prof) => {
              const isAdminAccount = prof.tipo === 'admin' || prof.email === 'admin@admin.com';
              const waUrl = getWhatsAppUrl(prof.whatsapp);

              return (
                <div key={prof.id} className="bg-[#1a1a1a] p-4 rounded-xl border border-neutral-800/80 text-left space-y-3">
                  <div className="flex items-center gap-3">
                    {prof.fotoPerfil ? (
                      <img
                        src={prof.fotoPerfil}
                        alt={prof.nome}
                        className="w-12 h-12 rounded-full object-cover border-2 border-neutral-800 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold shrink-0 uppercase border-2 ${
                        isAdminAccount
                          ? 'bg-red-500/10 border-red-500/30 text-red-400'
                          : 'bg-neutral-800 border-neutral-700 text-neutral-400'
                      }`}>
                        {prof.nome.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-white text-sm truncate">{prof.nome}</h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-lg inline-block ${getRoleBadgeColor(prof.tipo)}`}>
                          {getRoleLabel(prof.tipo)}
                        </span>
                        <span className="text-[9px] text-orange-400 font-semibold flex items-center gap-0.5 bg-orange-500/10 px-1.5 py-0.5 rounded-md border border-orange-500/20">
                          <Award className="w-2.5 h-2.5" />
                          {formatProfessorDisplayName(prof)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Contatos: Telefone (Esquerda) & E-mail (Direita) */}
                  <div className="bg-neutral-950 p-2.5 rounded-xl border border-neutral-850 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="text-[9px] uppercase font-bold text-neutral-500 block">Telefone / WA</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono text-white text-[11px] truncate">{prof.whatsapp || 'N/A'}</span>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1 rounded bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white transition shrink-0"
                            title="Abrir WhatsApp"
                          >
                            <MessageCircle className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[9px] uppercase font-bold text-neutral-500 block">E-mail</span>
                      {isSyntheticEmail(prof.email) || prof.naoPossuiEmail ? (
                        <span className="text-[11px] text-neutral-500 italic block mt-0.5">Não possui e-mail</span>
                      ) : (
                        <span className="font-mono text-neutral-300 text-[11px] truncate block mt-0.5" title={prof.email}>
                          {prof.email}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Turmas sob responsabilidade */}
                  {(() => {
                    const profTurmas = getTurmasDoProf(prof);
                    return (
                      <div className="pt-1">
                        <span className="text-[9px] uppercase font-bold text-neutral-500 block mb-1">
                          Turmas sob responsabilidade:
                        </span>
                        {profTurmas.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {profTurmas.map((t) => (
                              <span
                                key={t.id}
                                className="text-[10px] bg-neutral-900 border border-neutral-800 text-neutral-300 px-2 py-0.5 rounded-md font-medium"
                              >
                                🥋 {t.nome} ({t.horario || ''})
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[10px] text-neutral-500 italic">Nenhuma turma vinculada</span>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex items-center gap-1.5 pt-2 border-t border-neutral-900 justify-end flex-wrap">
                    {!prof.aprovado && currentUser.tipo === 'admin' && (
                      <button
                        onClick={() => {
                          onAprovarUsuario(prof.id);
                          alert(`Perfil de "${prof.nome}" aprovado!`);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition whitespace-nowrap"
                      >
                        Homologar
                      </button>
                    )}
                    {currentUser.tipo === 'admin' && (
                      <button
                        onClick={() => handleStartEditUser(prof)}
                        className="flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-1.5 px-2 rounded-lg bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/20 cursor-pointer whitespace-nowrap"
                        title="Editar Cadastro"
                      >
                        <Edit className="w-3 h-3" />
                        Editar
                      </button>
                    )}
                    {currentUser.tipo === 'admin' && (
                      <button
                        onClick={() => {
                          setProfToChangePassword(prof.id);
                          setProfNameToChangePassword(prof.nome);
                          setNewPassword('');
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-1.5 px-2 rounded-lg bg-neutral-850 hover:bg-orange-500 text-neutral-300 hover:text-white border border-neutral-700 hover:border-orange-500 cursor-pointer whitespace-nowrap"
                      >
                        Alterar Senha
                      </button>
                    )}
                    {!isAdminAccount && currentUser.tipo === 'admin' && (
                      <button
                        onClick={() => {
                          setProfToDelete(prof.id);
                          setProfNameToDelete(prof.nome);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 font-bold text-[10px] py-1.5 px-2 rounded-lg bg-neutral-850 text-neutral-400 border border-neutral-700 hover:bg-red-600 hover:text-white hover:border-red-600 cursor-pointer whitespace-nowrap"
                      >
                        Excluir
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-6 opacity-50 text-xs">Nenhum profissional encontrado.</div>
          )}
        </div>
      </div>

      {/* CONFIRM DELETE MODAL */}
      {profToDelete !== null && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[99999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-lg font-bold text-white mb-2 text-red-500 flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              Remover Profissional
            </h3>
            <p className="text-neutral-300 text-xs leading-relaxed mb-6">
              Você tem certeza de que deseja excluir o perfil de <strong className="text-white">{profNameToDelete}</strong>? Esta ação é irreversível e removerá sua conta de acesso ao sistema.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => {
                  setProfToDelete(null);
                  setProfNameToDelete('');
                }}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  const targetUser = usuarios.find((u) => u.id === profToDelete);
                  if (targetUser?.tipo === 'admin' || targetUser?.email === 'admin@admin.com') {
                    alert('A conta administradora é a conta base da plataforma e não pode ser excluída.');
                    setProfToDelete(null);
                    setProfNameToDelete('');
                    return;
                  }

                  onDeletarUsuario(profToDelete);
                  setProfToDelete(null);
                  setProfNameToDelete('');
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-red-500/15 transition cursor-pointer"
              >
                Sim, Excluir
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CHANGE PASSWORD MODAL */}
      {profToChangePassword !== null && (() => {
        const isProfTargetAdminOrYuri = Boolean(
          profNameToChangePassword.toUpperCase().includes('YURI CRUZ') ||
          profNameToChangePassword.toUpperCase().includes('ADMINISTRADOR') ||
          profToChangePassword === 349 ||
          String(profToChangePassword) === '349'
        );

        const isNewPasswordValid = (() => {
          const trimmed = (newPassword || '').trim();
          if (!trimmed) return false;

          if (isProfTargetAdminOrYuri) {
            return trimmed.length >= 3;
          }

          if (trimmed === '1234567') {
            return true;
          }

          const hasMinLength = trimmed.length >= 8;
          const hasLetter = /[a-zA-Z]/.test(trimmed);
          const hasNumber = /[0-9]/.test(trimmed);
          return hasMinLength && hasLetter && hasNumber;
        })();

        return createPortal(
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[99999] flex items-center justify-center p-4">
            <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
              <h3 className="text-lg font-bold text-white mb-2 text-orange-500 flex items-center gap-2">
                <Key className="w-5 h-5" />
                Alterar Senha
              </h3>
              <p className="text-neutral-300 text-xs leading-relaxed mb-4">
                Digite a nova senha para <strong className="text-white">{profNameToChangePassword}</strong>:
              </p>
              
              <div className="space-y-3 mb-6">
                <input
                  type="text"
                  placeholder={
                    isProfTargetAdminOrYuri
                      ? "Insira a nova senha (mín. 3 caracteres)"
                      : "Insira a nova senha (mín. 8 caracteres, letras e números)"
                  }
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-orange-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setNewPassword('1234567')}
                  className="text-[10px] text-neutral-400 hover:text-orange-500 font-semibold transition uppercase tracking-wider block cursor-pointer"
                >
                  Usar Senha Padrão (1234567)
                </button>

                {newPassword.trim() !== '1234567' && (
                  <div className="pt-1">
                    <PasswordStrengthMeter password={newPassword} />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  onClick={() => {
                    setProfToChangePassword(null);
                    setProfNameToChangePassword('');
                    setNewPassword('');
                  }}
                  className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
                >
                  Cancelar
                </button>
                <button
                  disabled={!isNewPasswordValid}
                  onClick={async () => {
                    const trimmedPass = newPassword.trim();
                    if (!trimmedPass) {
                      alert('Por favor, informe a nova senha ou clique em "Usar Senha Padrão".');
                      return;
                    }

                    if (!isProfTargetAdminOrYuri && trimmedPass !== '1234567') {
                      if (trimmedPass.length < 8) {
                        alert('A nova senha deve ter no mínimo 8 caracteres!');
                        return;
                      }
                      const hasLetter = /[a-zA-Z]/.test(trimmedPass);
                      const hasNumber = /[0-9]/.test(trimmedPass);
                      if (!hasLetter || !hasNumber) {
                        alert('A nova senha deve conter letras e números!');
                        return;
                      }
                    }

                    await onChangeUserPassword(profToChangePassword, trimmedPass);
                    setProfToChangePassword(null);
                    setProfNameToChangePassword('');
                    setNewPassword('');
                  }}
                  className={`font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg transition ${
                    !isNewPasswordValid
                      ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed opacity-60 shadow-none'
                      : 'bg-orange-600 hover:bg-orange-500 text-white shadow-orange-500/15 cursor-pointer active:scale-95'
                  }`}
                >
                  Salvar Nova Senha
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* MODAL EDITAR PERFIL DO USUÁRIO/PROFESSOR/INSTRUTOR */}
      {userToEdit !== null && (() => {
        const isEditingAdminAccount =
          userToEdit.tipo === 'admin' ||
          userToEdit.email === 'admin@admin.com' ||
          userToEdit.id === 349 ||
          String(userToEdit.id) === '349' ||
          userToEdit.nome.toUpperCase().includes('ADMINISTRADOR');

        const isProvisional = isProvisionalCpf(editUserCpf);
        const cleanedNewCpf = isProvisional ? editUserCpf.trim().toUpperCase() : editUserCpf.trim().replace(/\D/g, '');
        let userCpfError = '';

        // Administrator account is exempted from personal CPF validation rules
        if (!isEditingAdminAccount && cleanedNewCpf.length > 0 && !isProvisional) {
          if (cleanedNewCpf.length < 11) {
            userCpfError = 'CPF incompleto! Digite os 11 dígitos do CPF.';
          } else if (!isValidCPF(cleanedNewCpf)) {
            userCpfError = 'CPF inválido! Digite um CPF válido com 11 dígitos e verificadores corretos.';
          } else {
            const ownUserCpfDigits = (userToEdit.cpf || '').replace(/\D/g, '');
            const isKeepingOwnCpf = Boolean(ownUserCpfDigits && ownUserCpfDigits === cleanedNewCpf);

            if (!isKeepingOwnCpf) {
              const duplicateCpf =
                usuarios.some(
                  (u) =>
                    Number(u.id) !== Number(userToEdit.id) &&
                    String(u.id) !== String(userToEdit.id) &&
                    !(userToEdit.uid && u.uid === userToEdit.uid) &&
                    !(userToEdit.email && u.email && userToEdit.email.trim().toLowerCase() === u.email.trim().toLowerCase() && !u.email.toLowerCase().endsWith('@arena.com')) &&
                    isAdultPerson(u) &&
                    u.cpf &&
                    !isProvisionalCpf(u.cpf) &&
                    u.cpf.replace(/\D/g, '') === cleanedNewCpf
                ) ||
                alunos.some(
                  (a) =>
                    (a.usuarioId == null || Number(a.usuarioId) !== Number(userToEdit.id)) &&
                    Number(a.id) !== Number(userToEdit.id) &&
                    !(userToEdit.uid && (a.userId === userToEdit.uid || String(a.id) === String(userToEdit.uid))) &&
                    !(userToEdit.email && a.email && userToEdit.email.trim().toLowerCase() === a.email.trim().toLowerCase() && !a.email.toLowerCase().endsWith('@arena.com')) &&
                    isAdultPerson(a) &&
                    a.cpf &&
                    !isProvisionalCpf(a.cpf) &&
                    a.cpf.replace(/\D/g, '') === cleanedNewCpf
                );
              if (duplicateCpf) {
                userCpfError = 'Este CPF já está cadastrado para outro usuário!';
              }
            }
          }
        }

        return createPortal(
          <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[99999] flex items-center justify-center p-4 overflow-y-auto">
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

                  if (userCpfError && !isEditingAdminAccount) {
                    return;
                  }

                  // Strict validation: if role is 'aluno', at least one turma is mandatory!
                  if (!isEditingAdminAccount && editUserTipo === 'aluno' && editUserTurmaIds.length === 0 && turmas.length > 0) {
                    alert('Para cadastrar ou migrar este usuário para o perfil de Aluno / Competidor, é obrigatório selecionar ao menos uma Turma.');
                    return;
                  }

                  const finalUpperNome = editUserNome.trim().toUpperCase();
                  const selectedTurmaObjs = turmas.filter((t) => editUserTurmaIds.includes(String(t.id)));
                  const finalTurmaIds = selectedTurmaObjs.map((t) => String(t.id));
                  const finalTurmas = selectedTurmaObjs.map((t) => t.nome);
                  const primaryTurma = selectedTurmaObjs[0];

                  const profId = primaryTurma?.professorId || undefined;
                  const profNome =
                    primaryTurma?.professorNome ||
                    (editUserTipo === 'instrutor' ? 'PROFESSOR YURI CRUZ' : undefined);

                  const finalCpf = isEditingAdminAccount
                    ? (userToEdit.cpf || editUserCpf.trim() || '00000000000')
                    : editUserCpf.trim();

                  const finalTipo = isEditingAdminAccount ? 'admin' : editUserTipo;
                  const finalEmail = editUserNaoPossuiEmail ? '' : editUserEmail.trim().toLowerCase();

                  if (isSavingUser) return;
                  setIsSavingUser(true);
                  try {
                    if (onUpdateUsuario) {
                      const ok = await onUpdateUsuario(Number(userToEdit.id), {
                        nome: finalUpperNome,
                        email: finalEmail,
                        naoPossuiEmail: editUserNaoPossuiEmail,
                        cpf: finalCpf,
                        dataNascimento: editUserDataNascimento,
                        whatsapp: editUserNaoPossuiWhatsapp ? '' : editUserWhatsapp.trim(),
                        naoPossuiWhatsapp: editUserNaoPossuiWhatsapp,
                        faixa: editUserFaixa,
                        tipo: finalTipo,
                        tratamento: editUserTratamento,
                        turma: finalTipo === 'aluno' ? (finalTurmas.join(', ') || primaryTurma?.nome || '') : '',
                        turmaId: finalTipo === 'aluno' ? (primaryTurma?.id ? String(primaryTurma.id) : (finalTurmaIds[0] || undefined)) : undefined,
                        turmaIds: finalTipo === 'aluno' ? finalTurmaIds : [],
                        turmas: finalTipo === 'aluno' ? finalTurmas : [],
                        dataInicioTreino: editUserDataInicioTreino || undefined,
                        professorResponsavelId: profId ? Number(profId) : undefined,
                        professorResponsavelNome: profNome,
                      });
                      if (ok === false) return;
                    }
                    setUserToEdit(null);
                  } finally {
                    setIsSavingUser(false);
                  }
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
                      className={`w-full border rounded-xl py-2.5 px-3 text-xs outline-none font-medium font-mono ${
                        editUserNaoPossuiEmail
                          ? 'bg-[#151515] text-neutral-400 border-neutral-800 cursor-not-allowed opacity-75'
                          : 'bg-[#1a1a1a] text-white border-neutral-800 focus:border-orange-500'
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
                      onChange={(e) => setEditUserWhatsapp(maskPhone(e.target.value))}
                      placeholder={editUserNaoPossuiWhatsapp ? 'Não possui WhatsApp' : '(98) 99999-9999'}
                      className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-medium font-mono ${
                        editUserNaoPossuiWhatsapp
                          ? 'opacity-50 cursor-not-allowed border-neutral-800 bg-neutral-900/50 text-neutral-400'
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
                      Perfil de Acesso / Cargo {isEditingAdminAccount && <span className="text-orange-400 font-normal lowercase">(protegido)</span>}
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

                {/* TURMAS (Múltiplas Turmas) E DATA DE INÍCIO */}
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                        <span>Turmas de Treino {editUserTipo === 'aluno' ? '(Selecione 1 ou mais turmas) *' : '(Opcional)'}</span>
                      </div>
                      {editUserTipo === 'aluno' && editUserTurmaIds.length > 0 && (
                        <span className="text-[10px] text-orange-400 font-semibold">
                          {editUserTurmaIds.length} turma{editUserTurmaIds.length === 1 ? '' : 's'} selecionada{editUserTurmaIds.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </label>

                    {editUserTipo === 'aluno' ? (
                      turmas.length === 0 ? (
                        <div className="p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 text-neutral-400 text-[11px] text-center">
                          Nenhuma turma cadastrada no sistema. Crie turmas na aba "Turmas".
                        </div>
                      ) : (
                        <div className="p-2 bg-[#1a1a1a] rounded-xl border border-neutral-800 max-h-48 overflow-y-auto space-y-1.5">
                          {turmas.map((t) => {
                            const tIdStr = String(t.id);
                            const isSelected = editUserTurmaIds.includes(tIdStr);
                            const profDisplay = t.professorNome
                              ? `Prof. ${t.professorNome}`
                              : (t.instrutorNome ? `Inst. ${t.instrutorNome}` : (t.professor ? `Prof. ${t.professor}` : ''));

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
                                      setEditUserTurmaIds((prev) => Array.from(new Set([...prev, tIdStr])));
                                      setEditUserTurmas((prev) => Array.from(new Set([...prev, t.nome])));
                                    } else {
                                      setEditUserTurmaIds((prev) => prev.filter((id) => id !== tIdStr));
                                      setEditUserTurmas((prev) => prev.filter((nome) => nome !== t.nome));
                                    }
                                  }}
                                  className="w-3.5 h-3.5 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
                                />
                                <div className="min-w-0 flex-1 text-[11px]">
                                  <div className="flex items-center justify-between gap-1 flex-wrap">
                                    <span className="font-bold text-white">{t.nome}</span>
                                    <span className="text-neutral-400 text-[10px]">
                                      {t.horario || 'Horário flexível'} {t.diaSemana || t.dias ? `• ${t.diaSemana || t.dias}` : ''}
                                    </span>
                                  </div>
                                  {profDisplay && (
                                    <div className="text-[10px] text-orange-400/90 font-medium truncate mt-0.5">
                                      {profDisplay}
                                    </div>
                                  )}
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

                  <div className="space-y-1">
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

                {editUserTipo !== 'aluno' && (
                  <div className="p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 space-y-2">
                    <div className="flex items-center gap-2 text-orange-400 text-[11px] font-bold uppercase tracking-wider">
                      <Award className="w-4 h-4" />
                      <span>Tratamento & Título de Exibição</span>
                    </div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">
                      Define o tratamento institucional usado em notificações, mensagens, WhatsApp, certificados e no placeholder <code className="text-orange-400 font-mono text-[10px] bg-neutral-950 px-1 py-0.5 rounded">{'{{professor}}'}</code>.
                    </p>
                    <div className="space-y-1 pt-1">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Título de Tratamento</label>
                      <select
                        value={editUserTratamento}
                        onChange={(e) => setEditUserTratamento(e.target.value as TituloTratamento)}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-700 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none font-semibold cursor-pointer"
                      >
                        {TRATAMENTOS_PROFESSORES_DISPONIVEIS.map((t) => (
                          <option key={t.valor} value={t.valor}>
                            {t.label} (ex: {t.label} {editUserNome || 'Nome'})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-800">
                  <button
                    type="button"
                    disabled={isSavingUser}
                    onClick={() => setUserToEdit(null)}
                    className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean((userCpfError && !isEditingAdminAccount) || isSavingUser)}
                    className={`px-5 py-2.5 rounded-xl font-extrabold text-xs transition cursor-pointer flex items-center gap-2 ${
                      (userCpfError && !isEditingAdminAccount) || isSavingUser
                        ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed border border-neutral-700'
                        : 'bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-600/20'
                    }`}
                  >
                    {isSavingUser ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <span>Salvar Alterações</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        );
      })()}
      {/* Modal Auditoria de Turmas Duplicadas */}
      <ModalAuditoriaTurmas
        isOpen={showDedupModal}
        onClose={() => setShowDedupModal(false)}
        currentUser={currentUser}
        onSuccessRefresh={() => {
          window.location.reload();
        }}
      />
    </div>
  );
}
