import React, { useState, useEffect } from 'react';
import {
  Trophy,
  Lock,
  Mail,
  User,
  Phone,
  Calendar,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  X,
  Clock,
  ShieldCheck,
  ArrowRight,
  KeyRound,
  FileText,
} from 'lucide-react';
import { formatCPF, isValidCPF } from '../utils/cpfUtils';
import ModalPortal from './common/ModalPortal';

export interface CampeonatoAdminSession {
  id: string;
  nome: string;
  cpf: string;
  email: string;
  telefone?: string | null;
  projetoNome?: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado' | 'bloqueado' | 'inativo';
  limiteCampeonatos: number;
}

interface ModalCampeonatoAdminAuthProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (admin: CampeonatoAdminSession, token: string) => void;
  initialMode?: 'login' | 'register' | 'forgot';
}

export default function ModalCampeonatoAdminAuth({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'login',
}: ModalCampeonatoAdminAuthProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setLoginError(null);
      setRegError(null);
      setRegSuccess(null);
      setForgotError(null);
      setForgotSuccess(null);
    }
  }, [isOpen, initialMode]);

  // Login states
  const [loginCpf, setLoginCpf] = useState('');
  const [loginSenha, setLoginSenha] = useState('');
  const [showLoginSenha, setShowLoginSenha] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Register states
  const [regNome, setRegNome] = useState('');
  const [regCpf, setRegCpf] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regTelefone, setRegTelefone] = useState('');
  const [regDataNasc, setRegDataNasc] = useState('');
  const [regProjeto, setRegProjeto] = useState('');
  const [regSenha, setRegSenha] = useState('');
  const [regConfirmSenha, setRegConfirmSenha] = useState('');
  const [showRegSenha, setShowRegSenha] = useState(false);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);

  // Forgot password states
  const [forgotCpfOrEmail, setForgotCpfOrEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [resetNovaSenha, setResetNovaSenha] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCpfChange = (e: React.ChangeEvent<HTMLInputElement>, setter: (val: string) => void) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 11);
    setter(formatCPF(raw));
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    const cleanCpf = loginCpf.replace(/\D/g, '');
    if (!cleanCpf || cleanCpf.length !== 11) {
      setLoginError('Por favor, informe um CPF válido.');
      return;
    }
    if (!loginSenha || loginSenha.trim().length < 6) {
      setLoginError('A senha deve conter no mínimo 6 dígitos.');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: cleanCpf, senha: loginSenha }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'Credenciais inválidas ou conta não autorizada.');
      }

      if (!data.token || !data.admin) {
        throw new Error('Falha ao receber autorização do servidor.');
      }

      // Persiste sessão do Administrador de Campeonatos
      localStorage.setItem('arena_campadmin_session', JSON.stringify({
        token: data.token,
        admin: data.admin,
      }));

      onSuccess(data.admin, data.token);
      onClose();
    } catch (err: any) {
      setLoginError(err?.message || 'Erro ao efetuar login.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);

    if (!regNome.trim() || regNome.trim().length < 3) {
      setRegError('Nome completo deve ter pelo menos 3 caracteres.');
      return;
    }

    const cleanCpf = regCpf.replace(/\D/g, '');
    if (!cleanCpf || cleanCpf.length !== 11 || !isValidCPF(cleanCpf)) {
      setRegError('CPF informado é inválido.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!regEmail.trim() || !emailRegex.test(regEmail.trim())) {
      setRegError('E-mail informado é inválido.');
      return;
    }

    if (!regSenha || regSenha.length < 6) {
      setRegError('A senha deve conter no mínimo 6 caracteres.');
      return;
    }

    if (regSenha !== regConfirmSenha) {
      setRegError('As senhas não coincidem.');
      return;
    }

    setRegLoading(true);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: regNome.trim(),
          cpf: cleanCpf,
          email: regEmail.trim().toLowerCase(),
          telefone: regTelefone.trim() || null,
          dataNascimento: regDataNasc.trim() || null,
          projetoNome: regProjeto.trim() || null,
          senha: regSenha,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'Erro ao solicitar cadastro.');
      }

      setRegSuccess(
        data.message ||
          'Solicitação de cadastro registrada com sucesso! Seu acesso está em análise pelo Administrador Geral do ACBJJ. Assim que for homologado, você poderá acessar com seu CPF e senha.'
      );
    } catch (err: any) {
      setRegError(err?.message || 'Erro ao registrar cadastro.');
    } finally {
      setRegLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    if (forgotStep === 1) {
      if (!forgotCpfOrEmail.trim()) {
        setForgotError('Informe seu CPF ou E-mail cadastrado.');
        return;
      }

      setForgotLoading(true);
      try {
        const cleanVal = forgotCpfOrEmail.trim();
        const isCpf = cleanVal.replace(/\D/g, '').length === 11;
        const payload = isCpf
          ? { cpf: cleanVal.replace(/\D/g, '') }
          : { email: cleanVal.toLowerCase() };

        const res = await fetch('/api/cloudsql/campeonato-admins/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(data.error || 'Organizador não localizado.');
        }

        setForgotSuccess(
          'Solicitação de recuperação gerada com sucesso! Utilize o código informado para definir sua nova senha.'
        );
        if (data.resetToken) {
          setResetTokenInput(data.resetToken);
        }
        setForgotStep(2);
      } catch (err: any) {
        setForgotError(err?.message || 'Erro ao solicitar recuperação.');
      } finally {
        setForgotLoading(false);
      }
    } else {
      // Step 2
      const cleanCpf = forgotCpfOrEmail.replace(/\D/g, '');
      if (!cleanCpf || cleanCpf.length !== 11) {
        setForgotError('Por favor, informe seu CPF de 11 dígitos para confirmar a alteração.');
        return;
      }
      if (!resetTokenInput.trim()) {
        setForgotError('Código de recuperação é obrigatório.');
        return;
      }
      if (!resetNovaSenha || resetNovaSenha.length < 6) {
        setForgotError('A nova senha deve possuir no mínimo 6 dígitos.');
        return;
      }

      setForgotLoading(true);
      try {
        const res = await fetch('/api/cloudsql/campeonato-admins/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cpf: cleanCpf,
            resetToken: resetTokenInput.trim(),
            novaSenha: resetNovaSenha.trim(),
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(data.error || 'Código inválido ou expirado.');
        }

        alert('Senha redefinida com sucesso! Você já pode efetuar o login com sua nova credencial.');
        setMode('login');
        setForgotStep(1);
        setForgotCpfOrEmail('');
        setResetNovaSenha('');
        setResetTokenInput('');
      } catch (err: any) {
        setForgotError(err?.message || 'Erro ao redefinir senha.');
      } finally {
        setForgotLoading(false);
      }
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in relative">
        {/* BOTÃO FECHAR */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-neutral-400 hover:text-white p-1 rounded-xl transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* HEADER COM ÍCONE DE TROFÉU */}
        <div className="flex items-center gap-3">
          <div className="p-3 bg-gradient-to-br from-orange-500 to-red-600 rounded-2xl text-white shadow-lg shadow-orange-500/20">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-black text-white uppercase tracking-wider">
              Portal do Organizador
            </h3>
            <p className="text-[11px] text-neutral-400">
              Administração de Campeonatos & Inscrições ACBJJ
            </p>
          </div>
        </div>

        {/* NAVEGAÇÃO DE ABAS */}
        <div className="flex p-1 bg-[#0c0c0c] border border-neutral-850 rounded-2xl">
          <button
            onClick={() => {
              setMode('login');
              setLoginError(null);
            }}
            className={`flex-1 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer ${
              mode === 'login'
                ? 'bg-neutral-800 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Entrar
          </button>
          <button
            onClick={() => {
              setMode('register');
              setRegError(null);
              setRegSuccess(null);
            }}
            className={`flex-1 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer ${
              mode === 'register'
                ? 'bg-neutral-800 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Cadastre-se
          </button>
          <button
            onClick={() => {
              setMode('forgot');
              setForgotError(null);
              setForgotSuccess(null);
            }}
            className={`flex-1 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer ${
              mode === 'forgot'
                ? 'bg-neutral-800 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Recuperar
          </button>
        </div>

        {/* ===================================================================== */}
        {/* ABA: LOGIN DO ORGANIZADOR */}
        {/* ===================================================================== */}
        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            {loginError && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span className="leading-relaxed">{loginError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                CPF do Organizador
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={loginCpf}
                  onChange={(e) => handleCpfChange(e, setLoginCpf)}
                  placeholder="000.000.000-00"
                  className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl pl-10 pr-3 py-2.5 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500 font-mono"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                  Senha de Acesso
                </label>
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-[10px] text-orange-400 hover:underline cursor-pointer"
                >
                  Esqueci minha senha
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showLoginSenha ? 'text' : 'password'}
                  value={loginSenha}
                  onChange={(e) => setLoginSenha(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl pl-10 pr-10 py-2.5 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowLoginSenha(!showLoginSenha)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
                >
                  {showLoginSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-400 hover:to-red-500 text-white font-black uppercase tracking-wider text-xs rounded-xl shadow-lg transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              {loginLoading ? (
                <span>Autenticando...</span>
              ) : (
                <>
                  <span>Acessar Painel do Organizador</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="text-center pt-2">
              <span className="text-[11px] text-neutral-500">
                Ainda não tem acesso?{' '}
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="text-orange-400 font-bold hover:underline cursor-pointer"
                >
                  Cadastre seu projeto
                </button>
              </span>
            </div>
          </form>
        )}

        {/* ===================================================================== */}
        {/* ABA: CADASTRO DO ORGANIZADOR */}
        {/* ===================================================================== */}
        {mode === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-3 max-h-[70vh] overflow-y-auto pr-1">
            {regError && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span className="leading-relaxed">{regError}</span>
              </div>
            )}

            {regSuccess ? (
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl text-xs space-y-3 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                <p className="leading-relaxed font-bold">{regSuccess}</p>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase text-xs rounded-xl transition cursor-pointer"
                >
                  Ir para Tela de Login
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                    Nome Completo <span className="text-orange-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={regNome}
                    onChange={(e) => setRegNome(e.target.value)}
                    placeholder="Seu nome completo"
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                      CPF <span className="text-orange-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={regCpf}
                      onChange={(e) => handleCpfChange(e, setRegCpf)}
                      placeholder="000.000.000-00"
                      className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 font-mono focus:outline-none focus:border-orange-500"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                      Data de Nascimento
                    </label>
                    <input
                      type="date"
                      value={regDataNasc}
                      onChange={(e) => setRegDataNasc(e.target.value)}
                      className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                    E-mail Oficial <span className="text-orange-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="seu.email@exemplo.com"
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={regTelefone}
                      onChange={(e) => setRegTelefone(e.target.value)}
                      placeholder="(00) 00000-0000"
                      className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                      Projeto / Equipe
                    </label>
                    <input
                      type="text"
                      value={regProjeto}
                      onChange={(e) => setRegProjeto(e.target.value)}
                      placeholder="Nome da equipe"
                      className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                      Senha <span className="text-orange-500">*</span>
                    </label>
                    <input
                      type={showRegSenha ? 'text' : 'password'}
                      value={regSenha}
                      onChange={(e) => setRegSenha(e.target.value)}
                      placeholder="Mínimo 6 dígitos"
                      className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                      Confirmar Senha <span className="text-orange-500">*</span>
                    </label>
                    <input
                      type={showRegSenha ? 'text' : 'password'}
                      value={regConfirmSenha}
                      onChange={(e) => setRegConfirmSenha(e.target.value)}
                      placeholder="Repita a senha"
                      className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-orange-500"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={regLoading}
                  className="w-full py-3 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-400 hover:to-red-500 text-white font-black uppercase tracking-wider text-xs rounded-xl shadow-lg transition active:scale-[0.98] disabled:opacity-50 cursor-pointer mt-2"
                >
                  {regLoading ? 'Enviando Solicitação...' : 'Solicitar Cadastro de Organizador'}
                </button>
              </>
            )}
          </form>
        )}

        {/* ===================================================================== */}
        {/* ABA: RECUPERAÇÃO DE SENHA */}
        {/* ===================================================================== */}
        {mode === 'forgot' && (
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            {forgotError && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span className="leading-relaxed">{forgotError}</span>
              </div>
            )}

            {forgotSuccess && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <span className="leading-relaxed">{forgotSuccess}</span>
              </div>
            )}

            {forgotStep === 1 ? (
              <>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  Informe o seu CPF ou e-mail cadastrado como organizador para solicitar a recuperação de acesso.
                </p>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                    CPF ou E-mail
                  </label>
                  <input
                    type="text"
                    value={forgotCpfOrEmail}
                    onChange={(e) => setForgotCpfOrEmail(e.target.value)}
                    placeholder="Seu CPF ou e-mail..."
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-orange-500"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="w-full py-3 bg-orange-500 hover:bg-orange-400 text-white font-black uppercase tracking-wider text-xs rounded-xl shadow-lg transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                  {forgotLoading ? 'Verificando...' : 'Solicitar Recuperação'}
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  Insira o código de validação recebido ou liberado pelo Administrador Geral e defina sua nova senha.
                </p>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                    Código de Recuperação
                  </label>
                  <input
                    type="text"
                    value={resetTokenInput}
                    onChange={(e) => setResetTokenInput(e.target.value)}
                    placeholder="Cole aqui o token/código..."
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-orange-500"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">
                    Nova Senha (mínimo 6 dígitos)
                  </label>
                  <input
                    type="password"
                    value={resetNovaSenha}
                    onChange={(e) => setResetNovaSenha(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-lg transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                  {forgotLoading ? 'Redefinindo...' : 'Concluir Redefinição de Senha'}
                </button>
              </>
            )}

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-[11px] text-neutral-400 hover:text-white underline cursor-pointer"
              >
                Voltar para o Login
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
