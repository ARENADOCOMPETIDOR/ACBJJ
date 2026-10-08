import React, { useState, useEffect, useMemo } from 'react';
import {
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
  Check,
} from 'lucide-react';
import { formatCPF, isValidCPF } from '../utils/cpfUtils';
import { formatWhatsApp } from '../utils/formatters';
import { EmailInputWithSuggestions, normalizeEmail } from './EmailInputWithSuggestions';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { calculatePasswordStrength } from '../utils/passwordStrength';
import { OfficialContract } from '../types';
import {
  getChampionshipAdminDocuments,
  mergeOfficialContracts,
} from '../utils/officialDocumentRequirements';
import { resolveThemeLogoSrc } from '../utils/themeColorUtils';
import { ContractLogoHeader } from './ContractLogoHeader';
import ModalPortal from './common/ModalPortal';
import { SecureEncryptedTokenDisplay } from './SecureEncryptedTokenDisplay';

export interface CampeonatoAdminSession {
  id: string;
  nome: string;
  cpf: string;
  email: string;
  telefone?: string | null;
  projetoNome?: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado' | 'bloqueado' | 'inativo';
  limiteCampeonatos: number;
  pixKey?: string | null;
}

interface ModalCampeonatoAdminAuthProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (admin: CampeonatoAdminSession, token: string) => void;
  initialMode?: 'login' | 'register' | 'forgot';
  logoApp?: string;
  themeKey?: string;
  contratosOficiais?: OfficialContract[];
}

export default function ModalCampeonatoAdminAuth({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'login',
  logoApp,
  themeKey,
  contratosOficiais,
}: ModalCampeonatoAdminAuthProps) {
  // Controle dos modais secundários sobrepostos ao Login principal
  const [showRegisterModal, setShowRegisterModal] = useState(initialMode === 'register');
  const [showForgotModal, setShowForgotModal] = useState(initialMode === 'forgot');

  // Sincroniza abertura do modal com o modo solicitado
  useEffect(() => {
    if (isOpen) {
      setShowRegisterModal(initialMode === 'register');
      setShowForgotModal(initialMode === 'forgot');
      setLoginError(null);
      setRegError(null);
      setRegSuccess(null);
      setForgotError(null);
      setForgotSuccess(null);
      setForgotStep(1);
    }
  }, [isOpen, initialMode]);

  // -------------------------------------------------------------
  // ESTADOS DO LOGIN (TELA PRINCIPAL PERMANENTE)
  // -------------------------------------------------------------
  const [loginCpf, setLoginCpf] = useState('');
  const [loginSenha, setLoginSenha] = useState('');
  const [showLoginSenha, setShowLoginSenha] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const cleanLoginCpf = loginCpf.replace(/\D/g, '');
  const isLoginCpfInvalid = cleanLoginCpf.length === 11 && !isValidCPF(cleanLoginCpf);

  // -------------------------------------------------------------
  // ESTADOS DO CADASTRO (MODAL SOBREPOSTO)
  // -------------------------------------------------------------
  const [regNome, setRegNome] = useState('');
  const [regCpf, setRegCpf] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regTelefone, setRegTelefone] = useState('');
  const [regDataNasc, setRegDataNasc] = useState('');
  const [regProjeto, setRegProjeto] = useState('');
  const [regSenha, setRegSenha] = useState('');
  const [regConfirmSenha, setRegConfirmSenha] = useState('');
  const [showRegSenha, setShowRegSenha] = useState(false);
  const [showRegConfirmSenha, setShowRegConfirmSenha] = useState(false);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);

  // Documentos Oficiais Pertinentes ao Organizador
  const [acceptedDocIds, setAcceptedDocIds] = useState<Record<string, boolean>>({});
  const [documentoParaVisualizar, setDocumentoParaVisualizar] = useState<OfficialContract | null>(null);

  const effectiveContratos = useMemo(
    () => mergeOfficialContracts(contratosOficiais),
    [contratosOficiais]
  );
  const adminRequiredDocs = useMemo(
    () => getChampionshipAdminDocuments(effectiveContratos),
    [effectiveContratos]
  );

  const allAdminDocsAccepted = useMemo(() => {
    if (adminRequiredDocs.length === 0) return false;
    return adminRequiredDocs.every((doc) => Boolean(acceptedDocIds[doc.id]));
  }, [adminRequiredDocs, acceptedDocIds]);

  const cleanRegCpf = regCpf.replace(/\D/g, '');
  const isRegCpfInvalid = cleanRegCpf.length === 11 && !isValidCPF(cleanRegCpf);

  const regPasswordStrength = useMemo(
    () => calculatePasswordStrength(regSenha),
    [regSenha]
  );
  const passwordsMatch = regSenha.length > 0 && regSenha === regConfirmSenha;
  const passwordsMismatch = regConfirmSenha.length > 0 && regSenha !== regConfirmSenha;

  // -------------------------------------------------------------
  // ESTADOS DA RECUPERAÇÃO DE SENHA (MODAL SOBREPOSTO)
  // -------------------------------------------------------------
  const [forgotCpfOrEmail, setForgotCpfOrEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [resetNovaSenha, setResetNovaSenha] = useState('');
  const [resetConfirmarSenha, setResetConfirmarSenha] = useState('');
  const [showResetNovaSenha, setShowResetNovaSenha] = useState(false);
  const [showResetConfirmSenha, setShowResetConfirmSenha] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  const resetPasswordStrength = useMemo(
    () => calculatePasswordStrength(resetNovaSenha),
    [resetNovaSenha]
  );
  const resetPasswordsMatch = resetNovaSenha.length > 0 && resetNovaSenha === resetConfirmarSenha;
  const resetPasswordsMismatch = resetConfirmarSenha.length > 0 && resetNovaSenha !== resetConfirmarSenha;

  if (!isOpen) return null;

  // -------------------------------------------------------------
  // HANDLERS DE SUBMIT
  // -------------------------------------------------------------

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    if (!cleanLoginCpf || cleanLoginCpf.length !== 11) {
      setLoginError('Por favor, informe um CPF com 11 dígitos.');
      return;
    }
    if (!isValidCPF(cleanLoginCpf)) {
      setLoginError('CPF inválido! Verifique os dígitos verificadores digitados.');
      return;
    }
    if (!loginSenha || loginSenha.trim().length === 0) {
      setLoginError('Por favor, informe sua senha de acesso.');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: cleanLoginCpf, senha: loginSenha }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'Credenciais inválidas ou conta não autorizada.');
      }

      if (!data.token || !data.admin) {
        throw new Error('Falha ao receber autorização do servidor.');
      }

      // Persiste sessão do Administrador de Campeonatos
      localStorage.setItem(
        'arena_campadmin_session',
        JSON.stringify({
          token: data.token,
          admin: data.admin,
        })
      );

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

    // 1. Nome completo (forçado em maiúsculas)
    const normalizedNome = regNome.trim().toUpperCase();
    if (!normalizedNome || normalizedNome.length < 3) {
      setRegError('Nome completo deve ter pelo menos 3 caracteres.');
      return;
    }

    // 2. CPF com validação matemática
    if (!cleanRegCpf || cleanRegCpf.length !== 11 || !isValidCPF(cleanRegCpf)) {
      setRegError('CPF informado é inválido.');
      return;
    }

    // 3. E-mail normalizado
    const normalizedEmail = normalizeEmail(regEmail.trim());
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!normalizedEmail || !emailRegex.test(normalizedEmail)) {
      setRegError('E-mail informado é inválido.');
      return;
    }

    // 4. Telefone / WhatsApp
    const phoneDigits = regTelefone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      setRegError('Informe um telefone/WhatsApp válido (DDD + 8 ou 9 dígitos).');
      return;
    }

    // 5. Senha com critérios de força do Criar Conta
    if (!regPasswordStrength.isStrongEnough) {
      setRegError('A senha deve conter no mínimo 8 caracteres, mesclando letras e números, sem sequências previsíveis.');
      return;
    }

    if (regSenha !== regConfirmSenha) {
      setRegError('As senhas digitadas não coincidem.');
      return;
    }

    // 6. Aceite obrigatório dos documentos oficiais pertinentes
    if (!allAdminDocsAccepted) {
      setRegError('É obrigatório ler e aceitar todos os documentos oficiais do Organizador de Campeonatos antes de solicitar o cadastro.');
      return;
    }

    setRegLoading(true);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: normalizedNome,
          cpf: cleanRegCpf,
          email: normalizedEmail,
          telefone: formatWhatsApp(phoneDigits),
          dataNascimento: regDataNasc.trim() || null,
          projetoNome: regProjeto.trim() || null,
          senha: regSenha,
          documentosAceitos: adminRequiredDocs.map((doc) => ({
            documentoId: doc.id,
            versao: doc.versao,
            termoAceito: true,
          })),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'Erro ao solicitar cadastro de organizador.');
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
          : { email: normalizeEmail(cleanVal) };

        const res = await fetch('/api/cloudsql/campeonato-admins/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(data.error || 'Organizador não localizado com os dados informados.');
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
      // Step 2: Redefinição
      const cleanCpf = forgotCpfOrEmail.replace(/\D/g, '');
      if (!cleanCpf || cleanCpf.length !== 11) {
        setForgotError('Por favor, informe seu CPF de 11 dígitos para confirmar a alteração.');
        return;
      }
      if (!resetTokenInput.trim()) {
        setForgotError('Código de recuperação é obrigatório.');
        return;
      }

      if (!resetPasswordStrength.isStrongEnough) {
        setForgotError('A nova senha deve possuir no mínimo 8 caracteres mesclando letras e números, sem sequências previsíveis.');
        return;
      }

      if (resetNovaSenha !== resetConfirmarSenha) {
        setForgotError('As senhas digitadas não coincidem.');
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

        alert(
          data.message ||
            'Solicitação de nova senha enviada com sucesso! Por segurança, a alteração aguarda aprovação do Administrador Geral (Yuri Cruz). Sua senha anterior continuará ativa até a validação.'
        );
        setShowForgotModal(false);
        setForgotStep(1);
        setForgotCpfOrEmail('');
        setResetNovaSenha('');
        setResetConfirmarSenha('');
        setResetTokenInput('');
      } catch (err: any) {
        setForgotError(err?.message || 'Erro ao redefinir senha.');
      } finally {
        setForgotLoading(false);
      }
    }
  };

  return (
    <>
      {/* ============================================================= */}
      {/* 1. TELA PRINCIPAL E PERMANENTE: LOGIN DO PORTAL DO ORGANIZADOR */}
      {/* ============================================================= */}
      <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-6 text-left shadow-2xl animate-scale-in relative">
            {/* BOTÃO FECHAR PRINCIPAL */}
            <button
              type="button"
              onClick={onClose}
              className="absolute top-5 right-5 text-neutral-400 hover:text-white p-1.5 rounded-xl hover:bg-neutral-800 transition cursor-pointer"
              title="Fechar Portal"
            >
              <X className="w-5 h-5" />
            </button>

            {/* HEADER COM A LOGO BRANCA OFICIAL DA ARENA DO COMPETIDOR */}
            <div className="flex items-center gap-3.5 pr-8">
              <div className="w-12 h-12 rounded-2xl bg-neutral-900 border border-neutral-800 p-2 flex items-center justify-center shrink-0 shadow-lg">
                <img
                  src={resolveThemeLogoSrc('dark', logoApp)}
                  alt="Arena do Competidor"
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/logo-branca.webp';
                  }}
                />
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

            {/* FEEDBACK DE ERRO NO LOGIN */}
            {loginError && (
              <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-start gap-2.5 text-xs text-red-400 animate-shake">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{loginError}</span>
              </div>
            )}

            {/* FORMULÁRIO DE LOGIN */}
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {/* CAMPO CPF */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                  CPF do Organizador *
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                  <input
                    type="text"
                    required
                    placeholder="000.000.000-00"
                    value={loginCpf}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, '').slice(0, 11);
                      setLoginCpf(formatCPF(raw));
                    }}
                    className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-10 pr-3 text-xs outline-none font-mono transition ${
                      isLoginCpfInvalid
                        ? 'border-red-500/80 bg-red-500/10 focus:border-red-500'
                        : 'border-neutral-800 focus:border-orange-500'
                    }`}
                  />
                </div>
                {isLoginCpfInvalid && (
                  <span className="text-[10px] text-red-500 font-semibold block">
                    CPF inválido
                  </span>
                )}
              </div>

              {/* CAMPO SENHA */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                    Senha de Acesso *
                  </label>
                  {/* LINK ESQUECI MINHA SENHA (ABRE MODAL SOBREPOSTO) */}
                  <button
                    type="button"
                    onClick={() => {
                      setForgotError(null);
                      setForgotSuccess(null);
                      setForgotStep(1);
                      setShowForgotModal(true);
                    }}
                    className="text-[11px] text-orange-400 hover:text-orange-300 font-bold underline cursor-pointer"
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                  <input
                    type={showLoginSenha ? 'text' : 'password'}
                    required
                    placeholder="Sua senha cadastrada"
                    value={loginSenha}
                    onChange={(e) => setLoginSenha(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-10 text-xs focus:border-orange-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginSenha(!showLoginSenha)}
                    className="absolute right-3 top-2.5 text-neutral-500 hover:text-white p-1 transition cursor-pointer"
                  >
                    {showLoginSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* BOTÃO ENTRAR NO PAINEL */}
              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3.5 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black uppercase tracking-wider text-xs rounded-xl shadow-lg shadow-orange-500/20 transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                {loginLoading ? (
                  <>
                    <Clock className="w-4 h-4 animate-spin" />
                    <span>Autenticando...</span>
                  </>
                ) : (
                  <>
                    <span>Entrar no Painel</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* SEPARADOR & LINK PARA CADASTRO DE NOVO PROJETO (ABRE MODAL SOBREPOSTO) */}
            <div className="pt-2 border-t border-neutral-800/80 text-center space-y-2">
              <p className="text-xs text-neutral-400">
                É organizador ou gestor esportivo e deseja sediar competições?
              </p>
              <button
                type="button"
                onClick={() => {
                  setRegError(null);
                  setRegSuccess(null);
                  setShowRegisterModal(true);
                }}
                className="w-full py-2.5 px-4 bg-neutral-900 hover:bg-neutral-850 text-orange-400 hover:text-orange-300 border border-orange-500/30 rounded-xl font-black text-xs uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Cadastre seu projeto</span>
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* ============================================================= */}
      {/* 2. MODAL SECUNDÁRIO SOBREPOSTO: CADASTRO DO ORGANIZADOR        */}
      {/* ============================================================= */}
      {showRegisterModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in overflow-y-auto">
            <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-5 text-left shadow-2xl my-6 relative max-h-[92vh] overflow-y-auto">
              {/* BOTÃO FECHAR (RETORNA DIRETAMENTE AO LOGIN) */}
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="absolute top-5 right-5 text-neutral-400 hover:text-white p-1.5 rounded-xl hover:bg-neutral-800 transition cursor-pointer"
                title="Voltar ao Login"
              >
                <X className="w-5 h-5" />
              </button>

              {/* HEADER DO CADASTRO */}
              <div className="flex items-center gap-3 pr-8">
                <div className="p-3 bg-gradient-to-br from-orange-500 to-red-600 rounded-2xl text-white shadow-lg shadow-orange-500/20 shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wider">
                    Cadastro de Organizador
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    Solicite acesso para criar e administrar seus campeonatos e atletas
                  </p>
                </div>
              </div>

              {/* MENSAGENS DE SUCESSO OU ERRO */}
              {regSuccess && (
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl space-y-3 text-xs text-emerald-400 animate-fade-in">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400 mt-0.5" />
                    <div className="space-y-1">
                      <strong className="block text-white font-bold text-sm">
                        Solicitação Enviada!
                      </strong>
                      <p className="text-emerald-300/90 leading-relaxed">{regSuccess}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRegisterModal(false);
                      setRegSuccess(null);
                    }}
                    className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-wider text-xs rounded-xl transition cursor-pointer"
                  >
                    Voltar para o Login
                  </button>
                </div>
              )}

              {regError && (
                <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-start gap-2.5 text-xs text-red-400 animate-shake">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{regError}</span>
                </div>
              )}

              {!regSuccess && (
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  {/* CAMPO NOME COMPLETO (FORÇADO AUTOMATICAMENTE EM MAIÚSCULAS) */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                      Nome Completo do Responsável *
                    </label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                      <input
                        type="text"
                        required
                        placeholder="Ex: JOÃO DA SILVA (Somente letras maiúsculas)"
                        value={regNome}
                        onChange={(e) =>
                          setRegNome(
                            e.target.value
                              .replace(/[^a-zA-ZáàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ\s]/g, '')
                              .toUpperCase()
                          )
                        }
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-3 text-xs focus:border-orange-500 outline-none uppercase font-semibold"
                      />
                    </div>
                    <span className="text-[10px] text-neutral-500 block">
                      Aceita somente letras, convertidas automaticamente em MAIÚSCULAS.
                    </span>
                  </div>

                  {/* GRADE CPF E DATA DE NASCIMENTO */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* CPF */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                        CPF do Responsável *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="000.000.000-00"
                        value={regCpf}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '').slice(0, 11);
                          setRegCpf(formatCPF(raw));
                        }}
                        className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 px-3 text-xs outline-none font-mono transition ${
                          isRegCpfInvalid
                            ? 'border-red-500/80 bg-red-500/10 focus:border-red-500'
                            : 'border-neutral-800 focus:border-orange-500'
                        }`}
                      />
                      {isRegCpfInvalid && (
                        <span className="text-[10px] text-red-500 font-semibold block">
                          CPF inválido
                        </span>
                      )}
                    </div>

                    {/* DATA DE NASCIMENTO */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                        Data de Nascimento *
                      </label>
                      <div className="relative">
                        <Calendar className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                        <input
                          type="date"
                          required
                          value={regDataNasc}
                          onChange={(e) => setRegDataNasc(e.target.value)}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-3 text-xs focus:border-orange-500 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* CAMPO E-MAIL OFICIAL COM SUGESTÕES E NORMALIZAÇÃO */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                      E-mail Oficial do Organizador *
                    </label>
                    <EmailInputWithSuggestions
                      required
                      placeholder="seu.email@exemplo.com"
                      value={regEmail}
                      onChange={(val) => setRegEmail(val)}
                      className="text-xs"
                    />
                  </div>

                  {/* GRADE TELEFONE / WHATSAPP & NOME DO PROJETO */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* TELEFONE / WHATSAPP */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                        Telefone / WhatsApp *
                      </label>
                      <div className="relative">
                        <Phone className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                        <input
                          type="tel"
                          required
                          placeholder="(99) 9 9999-9999"
                          value={regTelefone}
                          onChange={(e) => setRegTelefone(formatWhatsApp(e.target.value))}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-3 text-xs focus:border-orange-500 outline-none font-mono"
                        />
                      </div>
                    </div>

                    {/* NOME DO PROJETO OU ACADEMIA */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                        Projeto / Circuito / Federação
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Copa Estadual ACBJJ"
                        value={regProjeto}
                        onChange={(e) => setRegProjeto(e.target.value)}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none"
                      />
                    </div>
                  </div>

                  {/* BLOCO DE SENHA COM MEDIDOR ANIMADO DO CRIAR CONTA */}
                  <div className="space-y-3 pt-2 border-t border-neutral-850">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* SENHA */}
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                          Senha de Acesso *
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                          <input
                            type={showRegSenha ? 'text' : 'password'}
                            required
                            placeholder="Mínimo 8 caracteres"
                            value={regSenha}
                            onChange={(e) => setRegSenha(e.target.value)}
                            className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-10 text-xs focus:border-orange-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegSenha(!showRegSenha)}
                            className="absolute right-3 top-2.5 text-neutral-500 hover:text-white p-1 transition cursor-pointer"
                          >
                            {showRegSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* CONFIRMAR SENHA */}
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                          Confirmar Senha *
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                          <input
                            type={showRegConfirmSenha ? 'text' : 'password'}
                            required
                            placeholder="Repita a senha"
                            value={regConfirmSenha}
                            onChange={(e) => setRegConfirmSenha(e.target.value)}
                            className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-10 pr-10 text-xs outline-none transition ${
                              passwordsMismatch
                                ? 'border-red-500 focus:border-red-500 bg-red-500/10'
                                : 'border-neutral-800 focus:border-orange-500'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegConfirmSenha(!showRegConfirmSenha)}
                            className="absolute right-3 top-2.5 text-neutral-500 hover:text-white p-1 transition cursor-pointer"
                          >
                            {showRegConfirmSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {passwordsMismatch && (
                          <span className="text-[10px] text-red-500 font-semibold block">
                            Senhas não coincidem
                          </span>
                        )}
                        {passwordsMatch && (
                          <span className="text-[10px] text-emerald-400 font-semibold block flex items-center gap-1">
                            <Check className="w-3 h-3" /> Senhas coincidem
                          </span>
                        )}
                      </div>
                    </div>

                    {/* MÓDULO ANIMADO DE FORÇA DA SENHA */}
                    <PasswordStrengthMeter password={regSenha} />
                  </div>

                  {/* BLOCO DE ACEITE OBRIGATÓRIO DE DOCUMENTOS OFICIAIS */}
                  <div className="space-y-3 pt-3 border-t border-neutral-850">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-orange-400" />
                      <span className="text-xs font-black uppercase tracking-wider text-orange-400">
                        Aceite Obrigatório de Documentos Oficiais *
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">
                      Para homologação como Organizador de Campeonatos da ACBJJ, é obrigatório ler e manifestar concordância com os termos oficiais vigentes:
                    </p>

                    <div className="space-y-2.5">
                      {adminRequiredDocs.map((doc) => {
                        const isAccepted = Boolean(acceptedDocIds[doc.id]);
                        return (
                          <div
                            key={doc.id}
                            className={`p-3 rounded-2xl border transition text-left flex items-start gap-3 ${
                              isAccepted
                                ? 'bg-orange-500/5 border-orange-500/40 text-neutral-200'
                                : 'bg-[#181818] border-neutral-850 text-neutral-400'
                            }`}
                          >
                            <input
                              type="checkbox"
                              id={`check-${doc.id}`}
                              checked={isAccepted}
                              onChange={(e) =>
                                setAcceptedDocIds((prev) => ({
                                  ...prev,
                                  [doc.id]: e.target.checked,
                                }))
                              }
                              className="w-4 h-4 mt-1 rounded border-neutral-700 bg-neutral-900 text-orange-500 focus:ring-0 cursor-pointer shrink-0 accent-orange-500"
                            />
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <label
                                  htmlFor={`check-${doc.id}`}
                                  className="text-xs font-bold text-white hover:text-orange-400 cursor-pointer"
                                >
                                  {doc.titulo}
                                </label>
                                <span className="text-[9px] font-mono uppercase py-0.5 px-1.5 bg-neutral-800 text-neutral-300 border border-neutral-700 rounded">
                                  v{doc.versao}
                                </span>
                                <span className="text-[9px] font-black uppercase py-0.5 px-1.5 bg-orange-500/10 text-orange-400 border border-orange-500/20 rounded">
                                  Oficial
                                </span>
                              </div>
                              <p className="text-[11px] text-neutral-400 leading-relaxed">
                                Declaro que li e concordo integralmente com as disposições e diretrizes deste regulamento oficial.
                              </p>
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setDocumentoParaVisualizar(doc)}
                                  className="text-[11px] text-orange-400 hover:text-orange-300 underline font-bold cursor-pointer inline-flex items-center gap-1 mt-1"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>Visualizar Documento Completo</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* BOTÕES DE AÇÃO DO CADASTRO */}
                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-850">
                    <button
                      type="button"
                      onClick={() => setShowRegisterModal(false)}
                      className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-bold text-xs rounded-xl border border-neutral-800 transition cursor-pointer"
                    >
                      Voltar ao Login
                    </button>
                    <button
                      type="submit"
                      disabled={
                        regLoading ||
                        !allAdminDocsAccepted ||
                        !passwordsMatch ||
                        !regPasswordStrength.isStrongEnough ||
                        isRegCpfInvalid
                      }
                      className="px-6 py-2.5 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-orange-500/20 transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer"
                    >
                      {regLoading ? (
                        <>
                          <Clock className="w-4 h-4 animate-spin" />
                          <span>Enviando...</span>
                        </>
                      ) : (
                        <>
                          <span>Solicitar Cadastro</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </ModalPortal>
      )}

      {/* ============================================================= */}
      {/* 3. MODAL SECUNDÁRIO SOBREPOSTO: RECUPERAÇÃO DE SENHA           */}
      {/* ============================================================= */}
      {showForgotModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in overflow-y-auto">
            <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-5 text-left shadow-2xl my-6 relative max-h-[92vh] overflow-y-auto">
              {/* BOTÃO FECHAR (RETORNA DIRETAMENTE AO LOGIN) */}
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="absolute top-5 right-5 text-neutral-400 hover:text-white p-1.5 rounded-xl hover:bg-neutral-800 transition cursor-pointer"
                title="Voltar ao Login"
              >
                <X className="w-5 h-5" />
              </button>

              {/* HEADER DA RECUPERAÇÃO */}
              <div className="flex items-center gap-3 pr-8">
                <div className="p-3 bg-gradient-to-br from-amber-500 to-orange-600 rounded-2xl text-white shadow-lg shadow-amber-500/20 shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wider">
                    Recuperação de Senha
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    Definição de nova credencial de acesso do organizador
                  </p>
                </div>
              </div>

              {/* MENSAGENS DE ERRO OU SUCESSO */}
              {forgotError && (
                <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-start gap-2.5 text-xs text-red-400 animate-shake">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{forgotError}</span>
                </div>
              )}

              {forgotSuccess && (
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-start gap-2.5 text-xs text-emerald-400 animate-fade-in">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{forgotSuccess}</span>
                </div>
              )}

              {/* FORMULÁRIO DE RECUPERAÇÃO */}
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                {forgotStep === 1 ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                        CPF ou E-mail Cadastrado *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Informe seu CPF ou E-mail"
                        value={forgotCpfOrEmail}
                        onChange={(e) => setForgotCpfOrEmail(e.target.value)}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none"
                      />
                      <span className="text-[10px] text-neutral-500 block">
                        Insira o CPF de 11 dígitos ou o e-mail oficial utilizado no cadastro.
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={forgotLoading || !forgotCpfOrEmail.trim()}
                      className="w-full py-3 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-black uppercase tracking-wider text-xs rounded-xl shadow-lg transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-2"
                    >
                      {forgotLoading ? (
                        <>
                          <Clock className="w-4 h-4 animate-spin" />
                          <span>Localizando...</span>
                        </>
                      ) : (
                        <>
                          <span>Continuar</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <>
                    {/* ETAPA 2: CÓDIGO E DEFINIÇÃO DA NOVA SENHA (TOKEN CRIPTOGRÁFICO PROTEGIDO) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between select-none">
                        <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-amber-500/90" />
                          <span>Código de Recuperação (Token)</span>
                        </label>
                        <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          SEGURO
                        </span>
                      </div>

                      {/* Display protegido com animação de criptografia em tempo real e não interatividade estrita */}
                      <SecureEncryptedTokenDisplay token={resetTokenInput} />

                      {/* Preservação funcional do token para envio da solicitação sem interação manual */}
                      <input
                        type="hidden"
                        name="resetToken"
                        value={resetTokenInput}
                      />
                    </div>

                    {/* NOVA SENHA */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                        Nova Senha *
                      </label>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                        <input
                          type={showResetNovaSenha ? 'text' : 'password'}
                          required
                          placeholder="Mínimo 8 caracteres"
                          value={resetNovaSenha}
                          onChange={(e) => setResetNovaSenha(e.target.value)}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-10 text-xs focus:border-orange-500 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetNovaSenha(!showResetNovaSenha)}
                          className="absolute right-3 top-2.5 text-neutral-500 hover:text-white p-1 transition cursor-pointer"
                        >
                          {showResetNovaSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* CONFIRMAR NOVA SENHA */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-300 block uppercase tracking-wider">
                        Confirmar Nova Senha *
                      </label>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-3 text-neutral-500 w-4 h-4" />
                        <input
                          type={showResetConfirmSenha ? 'text' : 'password'}
                          required
                          placeholder="Repita a nova senha"
                          value={resetConfirmarSenha}
                          onChange={(e) => setResetConfirmarSenha(e.target.value)}
                          className={`w-full bg-[#1a1a1a] text-white border rounded-xl py-2.5 pl-10 pr-10 text-xs outline-none transition ${
                            resetPasswordsMismatch
                              ? 'border-red-500 focus:border-red-500 bg-red-500/10'
                              : 'border-neutral-800 focus:border-orange-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetConfirmSenha(!showResetConfirmSenha)}
                          className="absolute right-3 top-2.5 text-neutral-500 hover:text-white p-1 transition cursor-pointer"
                        >
                          {showResetConfirmSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {resetPasswordsMismatch && (
                        <span className="text-[10px] text-red-500 font-semibold block">
                          Senhas não coincidem
                        </span>
                      )}
                      {resetPasswordsMatch && (
                        <span className="text-[10px] text-emerald-400 font-semibold block flex items-center gap-1">
                          <Check className="w-3 h-3" /> Senhas coincidem
                        </span>
                      )}
                    </div>

                    {/* MEDIDOR DE FORÇA NA DEFINIÇÃO DE NOVA SENHA */}
                    <PasswordStrengthMeter password={resetNovaSenha} />

                    <button
                      type="submit"
                      disabled={
                        forgotLoading ||
                        !resetPasswordsMatch ||
                        !resetPasswordStrength.isStrongEnough
                      }
                      className="w-full py-3 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-lg transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer mt-2"
                    >
                      {forgotLoading ? (
                        <>
                          <Clock className="w-4 h-4 animate-spin" />
                          <span>Redefinindo...</span>
                        </>
                      ) : (
                        <span>Concluir Redefinição de Senha</span>
                      )}
                    </button>
                  </>
                )}

                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="text-xs text-neutral-400 hover:text-white underline cursor-pointer"
                  >
                    Voltar para o Login
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* ============================================================= */}
      {/* 4. MODAL VISUALIZADOR DE DOCUMENTO OFICIAL COMPLETO           */}
      {/* ============================================================= */}
      {documentoParaVisualizar && (
        <ModalPortal>
          <div className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in overflow-y-auto">
            <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-3xl w-full p-6 sm:p-8 space-y-6 shadow-2xl relative max-h-[88vh] overflow-y-auto text-left my-6">
              <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
                <div className="flex items-center gap-3">
                  <FileText className="w-6 h-6 text-orange-500" />
                  <div>
                    <h3 className="text-base font-black text-white uppercase tracking-wider">
                      {documentoParaVisualizar.titulo}
                    </h3>
                    <span className="text-xs text-neutral-400">
                      Versão Oficial {documentoParaVisualizar.versao} — Arena do Competidor
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDocumentoParaVisualizar(null)}
                  className="text-neutral-400 hover:text-white p-1.5 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
                  title="Fechar visualizador"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-white text-neutral-900 p-6 sm:p-8 rounded-2xl space-y-6 text-xs font-sans leading-relaxed border border-neutral-300">
                <div className="border-b border-neutral-300 pb-4 text-center space-y-2">
                  <ContractLogoHeader />
                  <h2 className="font-black text-base uppercase text-neutral-900">
                    {documentoParaVisualizar.titulo}
                  </h2>
                  <p className="text-[10px] text-neutral-600">
                    {documentoParaVisualizar.descricao}
                  </p>
                  <p className="text-[9px] font-mono text-neutral-500">
                    Versão: {documentoParaVisualizar.versao} | Atualizado em:{' '}
                    {documentoParaVisualizar.dataAtualizacao}
                  </p>
                </div>

                <div className="space-y-4">
                  {documentoParaVisualizar.capitulos && documentoParaVisualizar.capitulos.length > 0 ? (
                    documentoParaVisualizar.capitulos.map((cap, i) => (
                      <div
                        key={i}
                        className="space-y-1.5 border-b border-neutral-200 pb-3 last:border-none"
                      >
                        <h3 className="font-black text-xs text-neutral-900 uppercase">
                          {cap.titulo}
                        </h3>
                        {cap.subtitulo && (
                          <h4 className="font-bold text-[11px] text-orange-600 uppercase">
                            {cap.subtitulo}
                          </h4>
                        )}
                        <p className="text-[11px] text-neutral-800 whitespace-pre-line text-justify">
                          {cap.conteudo}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="text-neutral-500 italic text-center py-4">
                      Conteúdo integral do regulamento oficial disponível no acervo da ACBJJ.
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-neutral-300 font-mono text-[9px] text-neutral-500 text-center">
                  HASH SHA-256:{' '}
                  {documentoParaVisualizar.hashSHA256 ||
                    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'}
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setDocumentoParaVisualizar(null)}
                  className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs py-2.5 px-6 rounded-xl transition cursor-pointer"
                >
                  Ciente / Fechar Visualização
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
