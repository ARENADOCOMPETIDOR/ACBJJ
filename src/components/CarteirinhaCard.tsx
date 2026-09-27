import React from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { User, Student, CarteirinhaConfig, UserCarteirinhaData } from '../types';
import { Shield, ShieldCheck, User as UserIcon, Printer, Eye, QrCode, Layers, RotateCw, Crown } from 'lucide-react';
import {
  getPerfilCarteirinhaLabel,
  getCarteirinhaConfig,
  getUserCredential,
  getOrCreateUserCredential,
  isCarteirinhaProfessorOrInstrutor,
  resolveCarteirinhaRelationship,
  formatFaixaDisplay,
  formatCarteirinhaTurmaLines,
  isUserAdminAccount,
  isCarteirinhaGoldActive,
  isAdminCarteirinhaGoldActive,
} from '../utils/carteirinhaUtils';
import { formatProfessorDisplayName } from '../utils/professorUtils';
import {
  openCarteirinhaInNewTab,
  printCarteirinhaInNewTab,
  formatIipDisplay,
} from '../utils/carteirinhaPrintDocument';
import CarteirinhaBack from './CarteirinhaBack';
import BarcodeSvg from './BarcodeSvg';

interface CarteirinhaCardProps {
  user: User;
  student?: Student | null;
  config: CarteirinhaConfig;
  userCardData?: UserCarteirinhaData | null;
  showPrintButton?: boolean;
  isSimulatedAvatar?: boolean;
  turmas?: any[];
  isGoldEdition?: boolean;
  fixedSide?: 'frente' | 'verso' | 'ambos';
  customSideTitle?: string;
}

export const BrazilFlagSvg = () => (
  <svg className="w-3.5 h-2.5 inline-block ml-1 rounded-[1px] shadow-sm shrink-0" viewBox="0 0 720 504" fill="none">
    <rect width="720" height="504" fill="#009933" />
    <polygon points="360,36 684,252 360,468 36,252" fill="#FFCC00" />
    <circle cx="360" cy="252" r="126" fill="#002776" />
    <path d="M 238,270 A 136,136 0 0,1 482,234" stroke="#FFFFFF" strokeWidth="16" />
  </svg>
);

export const LocationPinSvg = () => (
  <svg className="w-2.5 h-2.5 inline-block mr-1 shrink-0" viewBox="0 0 24 24" fill="#ef4444">
    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>
  </svg>
);

export default function CarteirinhaCard({
  user,
  student,
  config: initialConfig,
  userCardData,
  showPrintButton = true,
  isSimulatedAvatar = false,
  turmas,
  isGoldEdition: isGoldEditionProp,
  fixedSide,
  customSideTitle,
}: CarteirinhaCardProps) {
  const [currentConfig, setCurrentConfig] = React.useState<CarteirinhaConfig>(() => ({
    ...getCarteirinhaConfig(),
    ...initialConfig,
  }));

  const [activeSide, setActiveSide] = React.useState<'frente' | 'verso' | 'ambos'>(
    fixedSide || 'frente'
  );

  React.useEffect(() => {
    if (fixedSide) {
      setActiveSide(fixedSide);
    }
  }, [fixedSide]);

  const effectiveSide = fixedSide || activeSide;

  React.useEffect(() => {
    const handleConfigUpdate = () => {
      setCurrentConfig(getCarteirinhaConfig());
    };
    window.addEventListener('arena_carteirinha_config_updated', handleConfigUpdate);
    window.addEventListener('arena_carteirinha_usuarios_updated', handleConfigUpdate);
    return () => {
      window.removeEventListener('arena_carteirinha_config_updated', handleConfigUpdate);
      window.removeEventListener('arena_carteirinha_usuarios_updated', handleConfigUpdate);
    };
  }, []);

  React.useEffect(() => {
    if (initialConfig) {
      setCurrentConfig((prev) => ({ ...getCarteirinhaConfig(), ...initialConfig }));
    }
  }, [initialConfig]);

  const config = currentConfig;
  const credential = React.useMemo(() => {
    return student
      ? getUserCredential('student', student.id, null, student)
      : getUserCredential('user', user.id, user, null);
  }, [student, user]);

  const resolved = React.useMemo(() => {
    return resolveCarteirinhaRelationship(user, student, turmas);
  }, [user, student, turmas]);

  const roleLabel = resolved.perfilLabel;
  const foto = student?.fotoPerfil || user.fotoPerfil || '';
  const professorNome = resolved.professorNome;
  const showProfessorField = resolved.showProfessorField;
  const turmaNome = resolved.turmaNome;
  const showTurmaField = resolved.showTurmaField;
  const cargoTexto = resolved.cargoTexto || resolved.carteirinhaCargoTexto || '';
  const showCargoField = Boolean(resolved.showCargoField);

  const turmaLines = React.useMemo(() => {
    return formatCarteirinhaTurmaLines(turmaNome);
  }, [turmaNome]);

  const regNumber = credential.registro || (student?.id
    ? `ACBJJ2026${String(student.id).padStart(3, '0')}`
    : `ACBJJ2026${String(user.id).padStart(3, '0')}`);

  const status = userCardData?.status || credential.status || 'ativo';
  const validadeStr = userCardData?.validade || credential.validade || 'DEZ/2026';

  const isAdminAccount = isUserAdminAccount(user, student);
  const isGoldEdition = isGoldEditionProp !== undefined
    ? isGoldEditionProp
    : isCarteirinhaGoldActive(user, student, credential);

  const rawCpf = student?.cpf || user.cpf || '';
  const cleanCpfDigits = rawCpf.replace(/\D/g, '');
  // Regra: se o CPF for uma sequência de 11 dígitos repetidos (ex.: 00000000000) e for Admin/Yuri Cruz, omitir o campo
  const isAllSameDigits = cleanCpfDigits.length === 11 && /^(\d)\1{10}$/.test(cleanCpfDigits);
  const isOmittedCpf = isAllSameDigits && (isAdminAccount || cleanCpfDigits === '00000000000');
  const isCpfProvisorio = !isOmittedCpf && Boolean(user.isCpfProvisorio || student?.isCpfProvisorio || rawCpf.startsWith('INF-') || rawCpf.startsWith('IIP-'));
  const hasValidCpf = !isOmittedCpf && !isCpfProvisorio && cleanCpfDigits.length === 11;
  const formattedCpf = hasValidCpf
    ? `CPF: ${cleanCpfDigits.slice(0, 3)}.${cleanCpfDigits.slice(3, 6)}.${cleanCpfDigits.slice(6, 9)}-${cleanCpfDigits.slice(9)}`
    : '';
  const isIIPProvisorio = !isOmittedCpf && (isCpfProvisorio || !hasValidCpf);
  const iipInfo = formatIipDisplay(rawCpf);

  const rawBelt = student?.faixa || student?.graduacao || user.faixa || user.graduacao;
  const isMasterOrAdminOrProfessor =
    user.tipo === 'admin' ||
    user.tipo === 'professor' ||
    user.perfilLabel?.toLowerCase().includes('admin') ||
    user.perfilLabel?.toLowerCase().includes('professor') ||
    user.email === 'admin@admin.com' ||
    (user.nome && (user.nome.toUpperCase().includes('YURI') || user.nome.toUpperCase().includes('URI CRUZ')));

  const beltName = formatFaixaDisplay(
    (rawBelt && rawBelt.trim().length > 0 && rawBelt.toLowerCase() !== 'faixa ' && rawBelt.toLowerCase() !== 'faixa')
      ? rawBelt
      : (isMasterOrAdminOrProfessor ? 'Faixa Preta' : 'Faixa Branca')
  );

  const normBelt = beltName.toLowerCase();
  const isCoral = normBelt.includes('coral') || normBelt.includes('vermelha e preta');
  const isVermelhaBranca = normBelt.includes('vermelha e branca');
  const isVermelha = normBelt.includes('vermelha') && !isCoral && !isVermelhaBranca;
  const isPreta = normBelt.includes('preta') && !isCoral;
  const isMarrom = normBelt.includes('marrom') || normBelt.includes('brown');
  const isRoxa = normBelt.includes('roxa') || normBelt.includes('purple');
  const isAzul = normBelt.includes('azul') || normBelt.includes('blue');
  const isVerde = normBelt.includes('verde') || normBelt.includes('green');
  const isLaranja = normBelt.includes('laranja') || normBelt.includes('orange');
  const isAmarela = normBelt.includes('amarela') || normBelt.includes('yellow');
  const isCinza = normBelt.includes('cinza') || normBelt.includes('grey') || normBelt.includes('gray');
  const isBranca = normBelt.includes('branca') || normBelt.includes('white');

  let beltBg = 'bg-white border border-neutral-300';
  let beltText = 'text-black';
  let barBg = 'bg-black';

  if (isCoral) {
    beltBg = 'bg-gradient-to-r from-red-700 via-neutral-950 to-red-700 border border-neutral-700';
    beltText = 'text-white';
    barBg = 'bg-white';
  } else if (isVermelhaBranca) {
    beltBg = 'bg-red-600';
    beltText = 'text-white';
    barBg = 'bg-white';
  } else if (isVermelha) {
    beltBg = 'bg-red-600';
    beltText = 'text-white';
    barBg = 'bg-yellow-400';
  } else if (isPreta) {
    beltBg = 'bg-black border border-neutral-800';
    beltText = 'text-white';
    barBg = 'bg-red-600';
  } else if (isMarrom) {
    beltBg = 'bg-[#5c3818]';
    beltText = 'text-white';
    barBg = 'bg-black';
  } else if (isRoxa) {
    beltBg = 'bg-purple-800';
    beltText = 'text-white';
    barBg = 'bg-black';
  } else if (isAzul) {
    beltBg = 'bg-blue-700';
    beltText = 'text-white';
    barBg = 'bg-black';
  } else if (isVerde) {
    beltBg = 'bg-emerald-700';
    beltText = 'text-white';
    barBg = 'bg-black';
  } else if (isLaranja) {
    beltBg = 'bg-orange-500';
    beltText = 'text-white';
    barBg = 'bg-black';
  } else if (isAmarela) {
    beltBg = 'bg-yellow-400';
    beltText = 'text-black';
    barBg = 'bg-black';
  } else if (isCinza) {
    beltBg = 'bg-neutral-500';
    beltText = 'text-white';
    barBg = 'bg-black';
  } else if (isBranca) {
    beltBg = 'bg-white border border-neutral-400';
    beltText = 'text-black';
    barBg = 'bg-black';
  }

  const handleVerCarteirinha = async () => {
    await openCarteirinhaInNewTab({
      user,
      student,
      config,
      userCardData,
      credential,
      turmas,
      isGoldEdition,
    });
  };

  const handleImprimir = async () => {
    await printCarteirinhaInNewTab({
      user,
      student,
      config,
      userCardData,
      credential,
      turmas,
      isGoldEdition,
    });
  };

  const bgStyle = config.usarGradient
    ? { background: `linear-gradient(135deg, ${config.corPrincipal || '#0f0f0f'} 0%, ${config.corSecundaria || '#1c1c1c'} 100%)` }
    : { backgroundColor: config.corPrincipal || '#0f0f0f' };

  return (
    <div className="space-y-4">
      {/* Side Switcher Control Tabs or Fixed Institutional Header */}
      {fixedSide === 'ambos' ? (
        <div className="flex justify-center max-w-xs mx-auto">
          <div className="bg-[#111111] p-1 rounded-2xl border border-neutral-800 w-full flex items-center justify-center shadow-md">
            <div className="w-full py-1.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md text-center flex items-center justify-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 text-white" />
              <span>{customSideTitle || 'CARTEIRINHA INSTITUCIONAL'}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex bg-[#111111] p-1 rounded-2xl border border-neutral-800 max-w-xs mx-auto">
          <button
            onClick={() => setActiveSide('frente')}
            className={`flex-1 py-1.5 px-3 rounded-xl font-extrabold text-[11px] transition-all cursor-pointer ${
              effectiveSide === 'frente'
                ? 'bg-orange-500 text-white shadow-md'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Frente
          </button>
          <button
            onClick={() => setActiveSide('verso')}
            className={`flex-1 py-1.5 px-3 rounded-xl font-extrabold text-[11px] transition-all cursor-pointer ${
              effectiveSide === 'verso'
                ? 'bg-orange-500 text-white shadow-md'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Verso
          </button>
          <button
            onClick={() => setActiveSide('ambos')}
            className={`flex-1 py-1.5 px-3 rounded-xl font-extrabold text-[11px] transition-all cursor-pointer ${
              effectiveSide === 'ambos'
                ? 'bg-orange-500 text-white shadow-md'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Ambos
          </button>
        </div>
      )}

      {/* PHYSICAL DIGITAL CARDS VIEW */}
      <div className="space-y-4">
        {/* FRONT CARD */}
        {(effectiveSide === 'frente' || effectiveSide === 'ambos') && (
          <div
            style={
              isGoldEdition
                ? {
                    background: 'linear-gradient(135deg, #18150f 0%, #0d0c0a 50%, #1f1a10 100%)',
                    borderColor: 'rgba(245, 158, 11, 0.7)',
                  }
                : bgStyle
            }
            className={`relative w-full aspect-[1.58/1] rounded-2xl p-5 flex flex-col justify-between overflow-hidden group transition-all duration-300 ${
              isGoldEdition
                ? 'border-2 border-amber-500/70 shadow-[0_0_30px_rgba(245,158,11,0.22)]'
                : 'border border-neutral-800 shadow-2xl'
            }`}
          >
            {/* Glowing border frame & Ornaments */}
            <div
              className={`absolute inset-0 border-2 rounded-2xl pointer-events-none transition-colors duration-500 ${
                isGoldEdition
                  ? 'border-amber-400/60 group-hover:border-amber-300/90 shadow-[inset_0_0_20px_rgba(245,158,11,0.2)]'
                  : 'border-orange-500/15 group-hover:border-orange-500/30'
              }`}
            />

            {/* Gold Edition Double Fillet & Ornate Corners */}
            {isGoldEdition && (
              <>
                <div className="absolute inset-[6px] border border-amber-400/40 rounded-[12px] pointer-events-none z-[1]" />
                <div className="absolute top-2 left-2 w-3.5 h-3.5 border-t-2 border-l-2 border-amber-400/90 rounded-tl-[3px] pointer-events-none z-10" />
                <div className="absolute top-2 right-2 w-3.5 h-3.5 border-t-2 border-r-2 border-amber-400/90 rounded-tr-[3px] pointer-events-none z-10" />
                <div className="absolute bottom-2 left-2 w-3.5 h-3.5 border-b-2 border-l-2 border-amber-400/90 rounded-bl-[3px] pointer-events-none z-10" />
                <div className="absolute bottom-2 right-2 w-3.5 h-3.5 border-b-2 border-r-2 border-amber-400/90 rounded-br-[3px] pointer-events-none z-10" />
              </>
            )}

            {/* Institutional Watermark ACBJJ */}
            {config.exibirMarcaDagua && (
              <div
                className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
                style={{ opacity: isGoldEdition ? 0.12 : (config.opacidadeMarcaDagua ?? 0.06) }}
              >
                <span
                  className={`font-black tracking-tighter uppercase transition-all duration-150 ${
                    isGoldEdition ? 'text-amber-500' : 'text-orange-500'
                  }`}
                  style={{
                    fontFamily: `'${config.fonteMarcaDagua || 'JetBrains Mono'}', monospace, sans-serif`,
                    fontSize: `${config.tamanhoFonteMarcaDagua ?? 120}px`,
                    transform: `translate(${config.offsetXMarcaDagua ?? 0}px, ${config.offsetYMarcaDagua ?? 0}px) rotate(${config.rotacaoMarcaDagua ?? 0}deg)`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {config.textoMarcaDagua || 'ACBJJ'}
                </span>
              </div>
            )}

            {/* Card Header */}
            <div className="flex justify-between items-start z-10">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-1 shadow-lg ${
                    isGoldEdition
                      ? 'bg-gradient-to-br from-amber-400 via-yellow-500 to-amber-600 shadow-amber-500/30'
                      : 'bg-gradient-to-br from-orange-500 to-red-600 shadow-orange-500/20'
                  }`}
                >
                  {config.logoPrincipalUrl ? (
                    <img
                      src={config.logoPrincipalUrl}
                      alt="Logo da Academia"
                      className={`max-w-full max-h-full object-contain ${config.logoUsarBranca ? 'brightness-0 invert' : ''}`}
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <Shield className="w-5 h-5 text-white shrink-0" />
                  )}
                </div>
                <div>
                  <h4 className="text-white text-[11px] font-black tracking-widest uppercase leading-tight">
                    {config.nomeInstituicao || 'ARENA DO COMPETIDOR'}
                  </h4>
                  {config.exibirNumeroAcademia && (
                    <span className="text-[8px] text-neutral-400 font-bold uppercase tracking-wider block">
                      ID DA ACADEMIA: {config.numeroAcademia || '#9240'}
                    </span>
                  )}
                </div>
              </div>

              {isGoldEdition ? (
                <div className="text-right">
                  <span className="inline-flex items-center gap-1.5 text-[8px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-widest border bg-gradient-to-r from-amber-500/20 via-yellow-500/30 to-amber-600/20 text-amber-300 border-amber-400/70 shadow-[0_0_12px_rgba(245,158,11,0.25)]">
                    <Crown className="w-2.5 h-2.5 text-amber-300 fill-amber-300/40" />
                    <span>● ATIVO • EDIÇÃO GOLD</span>
                  </span>
                </div>
              ) : config.exibirStatus ? (
                <div className="text-right">
                  <span
                    className={`text-[8px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-widest border ${
                      status === 'ativo'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : status === 'inativo'
                        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                        : 'bg-red-500/15 text-red-400 border-red-500/30'
                    }`}
                  >
                    ● {status.toUpperCase()}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Card Content */}
            <div className="flex gap-4 items-center my-auto z-10">
              {config.exibirFoto && (
                <div className="flex flex-col items-center shrink-0">
                  <div
                    className={
                      isGoldEdition
                        ? 'relative p-[2px] rounded-xl bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 shadow-[0_0_14px_rgba(245,158,11,0.35)] shrink-0'
                        : 'shrink-0'
                    }
                  >
                    <div
                      className={`w-18 h-18 sm:w-20 sm:h-20 ${isGoldEdition ? 'rounded-[10px]' : 'rounded-xl'} overflow-hidden shrink-0 shadow-lg flex items-center justify-center relative ${
                        isGoldEdition
                          ? 'bg-gradient-to-b from-neutral-800 to-neutral-900 border border-neutral-900'
                          : 'bg-gradient-to-b from-neutral-800 to-neutral-900 border-2 border-neutral-700/80'
                      }`}
                    >
                      {isSimulatedAvatar ? (
                        <div className="w-full h-full flex flex-col items-center justify-between p-1 bg-neutral-900 relative">
                          <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:6px_6px] pointer-events-none" />
                          <div className="w-9 h-9 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300 shadow-inner mt-1">
                            <UserIcon className="w-5 h-5 text-neutral-400" />
                          </div>
                          <span className={`text-[7px] font-black tracking-tighter uppercase px-1 py-0.5 rounded border w-full text-center truncate z-10 ${
                            isGoldEdition
                              ? 'text-amber-300 bg-amber-500/20 border-amber-500/30'
                              : 'text-orange-400 bg-orange-500/10 border-orange-500/20'
                          }`}>
                            FOTO ATLETA
                          </span>
                        </div>
                      ) : foto ? (
                        <img src={foto} alt={user.nome} className="w-full h-full object-cover" />
                      ) : (
                        <UserIcon className="w-10 h-10 text-neutral-700" />
                      )}
                    </div>
                    {isGoldEdition && (
                      <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-600 border border-amber-100 shadow-sm flex items-center justify-center">
                        <Crown className="w-2.5 h-2.5 text-neutral-950 fill-neutral-950" />
                      </div>
                    )}
                  </div>
                  {!isOmittedCpf && (
                    <div className="mt-1 text-center w-full max-w-[84px] mx-auto">
                      {hasValidCpf && !isIIPProvisorio ? (
                        <span className="text-[7.5px] font-mono font-bold text-neutral-300 block tracking-tight">
                          {formattedCpf}
                        </span>
                      ) : (
                        <div className="flex flex-col items-center justify-center bg-amber-500/10 px-1 py-0.5 rounded border border-amber-500/20">
                          <span className="text-[6.5px] font-extrabold text-amber-400 block uppercase tracking-tight leading-tight">
                            {iipInfo.label}
                          </span>
                          <span className="text-[7px] font-mono font-black text-amber-200 block tracking-tight leading-tight">
                            {iipInfo.code}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Metadata Grid */}
              <div className="space-y-1.5 flex-1 min-w-0 text-left">
                {config.exibirNome && (
                  <div>
                    <span className="text-[7px] text-neutral-400 font-extrabold uppercase tracking-widest block">
                      {roleLabel}
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h5 className="text-white text-xs sm:text-sm font-black truncate leading-tight">{user.nome}</h5>
                      {isGoldEdition && (
                        <span className="inline-flex items-center text-amber-400 shrink-0" title="Edição Oficial Gold">
                          <Crown className="w-3.5 h-3.5 fill-amber-400/30" />
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 items-start">
                  {config.exibirRegistro && (
                    <div>
                      <span className="text-[7px] text-neutral-400 font-bold uppercase tracking-wider block">
                        Registro {config.textoMarcaDagua || 'ACBJJ'}
                      </span>
                      <span className="text-orange-500 font-mono text-[10px] font-bold block truncate">
                        {regNumber}
                      </span>
                    </div>
                  )}

                  {config.exibirProfessor && showProfessorField ? (
                    <div>
                      <span className="text-[7px] text-neutral-400 font-bold uppercase tracking-wider block">
                        Professor
                      </span>
                      <span className="text-neutral-200 text-[10px] font-bold block truncate">
                        {professorNome}
                      </span>
                    </div>
                  ) : showCargoField && cargoTexto ? (
                    <div>
                      <span className="text-[7px] text-neutral-400 font-bold uppercase tracking-wider block">
                        Cargo
                      </span>
                      <span
                        className={`text-neutral-200 font-bold block truncate ${
                          cargoTexto.length > 28
                            ? 'text-[8.5px] leading-tight'
                            : cargoTexto.length > 20
                            ? 'text-[9.5px] leading-tight'
                            : 'text-[10px]'
                        }`}
                        title={cargoTexto}
                      >
                        {cargoTexto}
                      </span>
                    </div>
                  ) : (
                    <div></div>
                  )}

                  {config.exibirTurma && showTurmaField ? (
                    <div className="min-w-0">
                      <span className="text-[7px] text-neutral-400 font-bold uppercase tracking-wider block leading-tight mb-0.5">
                        Turma
                      </span>
                      <div
                        className={`text-neutral-200 font-bold flex flex-col min-w-0 break-words ${
                          turmaLines.length >= 3 || (turmaNome && turmaNome.length > 35)
                            ? 'text-[8.5px] sm:text-[9px] leading-[1.12]'
                            : turmaLines.length === 2
                            ? 'text-[9.5px] sm:text-[10px] leading-[1.18]'
                            : 'text-[10px] leading-tight'
                        }`}
                        title={turmaNome}
                      >
                        {turmaLines.map((line, idx) => (
                          <span
                            key={idx}
                            className="block whitespace-normal break-words overflow-visible"
                            style={{ overflowWrap: 'break-word', wordBreak: 'normal' }}
                          >
                            {line}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div></div>
                  )}

                  {config.exibirGraduacao && (
                    <div>
                      <span className="text-[7px] text-neutral-400 font-bold uppercase tracking-wider block">
                        Graduação
                      </span>
                      <span className="text-neutral-200 text-[10px] font-bold block truncate uppercase">
                        {beltName.toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Card Footer */}
            <div className={`flex justify-between items-end z-10 pt-3 mt-1 ${
              isGoldEdition
                ? 'border-t border-amber-500/40 relative before:content-[\'\'] before:absolute before:top-[-1px] before:left-1/4 before:right-1/4 before:h-[1px] before:bg-gradient-to-r before:from-transparent before:via-amber-300/80 before:to-transparent'
                : 'border-t border-neutral-800/80'
            }`}>
              <div className="text-left space-y-0.5">
                {config.exibirValidade && (
                  <div>
                    <span className="text-[7px] text-neutral-400 font-bold uppercase tracking-wider block mb-0.5">
                      Validade
                    </span>
                    <span className="text-neutral-200 font-black text-[9px]">{validadeStr}</span>
                  </div>
                )}

                {config.exibirLocalizacao && (
                  <div className="flex items-center gap-1 text-[8px] font-bold text-neutral-400">
                    <span className="flex items-center">
                      <LocationPinSvg />
                      {config.localizacaoTexto || 'São Luís – Maranhão / Brasil'}
                    </span>
                    {config.exibirBandeiraBrasil && <BrazilFlagSvg />}
                  </div>
                )}
              </div>

              {config.exibirGraduacao && (
                <div
                  className={`relative h-6 rounded pl-2.5 pr-9 flex items-center justify-start font-mono font-black uppercase tracking-wider ${beltBg} ${beltText} w-fit min-w-[115px] max-w-[210px] shadow-sm`}
                >
                  <span className={`whitespace-nowrap ${beltName.replace(/^faixa\s+/i, '').length > 13 ? 'text-[7.5px]' : beltName.replace(/^faixa\s+/i, '').length > 10 ? 'text-[8px]' : 'text-[9px]'}`}>
                    {beltName.replace(/^faixa\s+/i, '').toUpperCase()}
                  </span>
                  <div className={`absolute right-0 top-0 bottom-0 w-8 flex items-center justify-center ${barBg} text-white rounded-r`}>
                    <div className="flex gap-0.5 justify-center">
                      <div className="w-0.5 h-3 bg-white" />
                      <div className="w-0.5 h-3 bg-white" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* IIP Provisório Warning Banner */}
            {isIIPProvisorio && !isOmittedCpf && (
              <div className="mt-2 text-center text-[7px] font-extrabold text-amber-300 flex items-center justify-center gap-1 tracking-tight z-10">
                <span>⚠️</span>
                <span>Este é um IIP Provisório, competidor ainda não possui um CPF válido para uso.</span>
                <span>⚠️</span>
              </div>
            )}
          </div>
        )}

        {/* BACK CARD */}
        {(effectiveSide === 'verso' || effectiveSide === 'ambos') && (
          <CarteirinhaBack
            user={user}
            student={student}
            config={config}
            userCardData={userCardData}
            credential={credential}
            isGoldEdition={isGoldEdition}
          />
        )}
      </div>

      {/* VIEW / PRINT CARTEIRINHA BUTTONS */}
      {showPrintButton && (
        <div className="flex flex-col sm:flex-row gap-3 w-full">
          <button
            onClick={handleVerCarteirinha}
            className="flex-1 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-extrabold py-3.5 px-6 rounded-2xl shadow-lg shadow-orange-500/20 hover:shadow-orange-500/30 transition-all flex items-center justify-center gap-2.5 text-xs sm:text-sm uppercase tracking-wider cursor-pointer active:scale-[0.98]"
          >
            <Eye className="w-5 h-5 text-white" />
            <span>Ver Carteirinha</span>
          </button>
          <button
            onClick={handleImprimir}
            className="sm:w-auto bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 hover:border-neutral-600 text-neutral-200 font-extrabold py-3.5 px-5 rounded-2xl transition-all flex items-center justify-center gap-2 text-xs sm:text-sm uppercase tracking-wider cursor-pointer active:scale-[0.98]"
          >
            <Printer className="w-4 h-4 text-neutral-400" />
            <span>Imprimir</span>
          </button>
        </div>
      )}
    </div>
  );
}
