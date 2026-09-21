import React, { useEffect, useState, useMemo } from 'react';
import QRCode from 'qrcode';
import { User, Student, CarteirinhaConfig, UserCarteirinhaData, CarteirinhaCredential } from '../types';
import { Shield, QrCode as QrIcon, CheckCircle, AlertTriangle, Lock, Crown } from 'lucide-react';
import {
  getUserCredential,
  getOrCreateUserCredential,
  getCarteirinhaConfig,
  formatPraticanteDesde,
  isCarteirinhaGoldActive,
  isAdminCarteirinhaGoldActive,
  isValidCredentialId,
  isValidAuthCode,
  isValidRegistro,
} from '../utils/carteirinhaUtils';
import BarcodeSvg from './BarcodeSvg';

interface CarteirinhaBackProps {
  user: User;
  student?: Student | null;
  config: CarteirinhaConfig;
  userCardData?: UserCarteirinhaData | null;
  credential?: CarteirinhaCredential | null;
  isGoldEdition?: boolean;
}

export default function CarteirinhaBack({
  user,
  student,
  config: initialConfig,
  userCardData,
  credential: initialCredential,
  isGoldEdition,
}: CarteirinhaBackProps) {
  const [currentConfig, setCurrentConfig] = useState<CarteirinhaConfig>(() => ({
    ...getCarteirinhaConfig(),
    ...initialConfig,
  }));

  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    const handleUpdate = () => {
      setCurrentConfig(getCarteirinhaConfig());
    };
    window.addEventListener('arena_carteirinha_config_updated', handleUpdate);
    window.addEventListener('arena_carteirinha_usuarios_updated', handleUpdate);
    return () => {
      window.removeEventListener('arena_carteirinha_config_updated', handleUpdate);
      window.removeEventListener('arena_carteirinha_usuarios_updated', handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (initialConfig) {
      setCurrentConfig((prev) => ({ ...getCarteirinhaConfig(), ...initialConfig }));
    }
  }, [initialConfig]);

  const config = currentConfig;
  const credential = useMemo(() => {
    const raw = initialCredential;
    const computed = getUserCredential(
      student ? 'student' : 'user',
      student ? student.id : user?.id,
      user,
      student
    );

    if (raw && isValidCredentialId(raw.credentialId) && isValidAuthCode(raw.authCode)) {
      return {
        ...raw,
        registro: isValidRegistro(raw.registro) ? raw.registro : computed.registro,
      };
    }
    return computed;
  }, [initialCredential, student, user]);
  const status = userCardData?.status || credential.status || 'ativo';
  const validadeStr = userCardData?.validade || credential.validade || 'DEZ/2027';
  const rawDataInicioTreino = student?.dataInicioTreino || user?.dataInicioTreino || '';
  const praticanteDesdeStr = formatPraticanteDesde(rawDataInicioTreino);

  // Logo URL: Dark background strictly requires white logo
  const logoUrl = config.logoPrincipalUrl || '/logo-branca.webp';

  useEffect(() => {
    let active = true;
    if (credential?.qrToken) {
      QRCode.toDataURL(credential.qrToken, { width: 300, margin: 1 })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) {
            setQrDataUrl(
              `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(
                credential.qrToken
              )}`
            );
          }
        });
    }
    return () => {
      active = false;
    };
  }, [credential?.qrToken]);

  const isGold = isGoldEdition ?? isCarteirinhaGoldActive(user, student, credential);

  const bgStyle = isGold
    ? {
        background: 'linear-gradient(135deg, #18150f 0%, #0d0c0a 50%, #1f1a10 100%)',
        borderColor: 'rgba(245, 158, 11, 0.7)',
      }
    : config.versoUsarGradient !== false
    ? { background: `linear-gradient(135deg, ${config.versoCorPrincipal || '#0f0f0f'} 0%, ${config.versoCorSecundaria || '#1c1c1c'} 100%)` }
    : { backgroundColor: config.versoCorPrincipal || '#0f0f0f' };

  return (
    <div
      style={bgStyle}
      className={`relative w-full aspect-[1.58/1] rounded-2xl p-4 sm:p-5 flex flex-col justify-between overflow-hidden group transition-all duration-300 text-left ${
        isGold
          ? 'border-2 border-amber-500/70 shadow-[0_0_30px_rgba(245,158,11,0.22)]'
          : 'border border-neutral-800 shadow-2xl'
      }`}
    >
      {/* Glowing border frame & Ornaments */}
      <div
        className={`absolute inset-0 border-2 rounded-2xl pointer-events-none transition-colors duration-500 ${
          isGold
            ? 'border-amber-400/60 group-hover:border-amber-300/90 shadow-[inset_0_0_20px_rgba(245,158,11,0.2)]'
            : 'border-orange-500/15 group-hover:border-orange-500/30'
        }`}
      />

      {/* Gold Edition Double Fillet & Ornate Corners */}
      {isGold && (
        <>
          <div className="absolute inset-[6px] border border-amber-400/40 rounded-[12px] pointer-events-none z-[1]" />
          <div className="absolute top-2 left-2 w-3.5 h-3.5 border-t-2 border-l-2 border-amber-400/90 rounded-tl-[3px] pointer-events-none z-10" />
          <div className="absolute top-2 right-2 w-3.5 h-3.5 border-t-2 border-r-2 border-amber-400/90 rounded-tr-[3px] pointer-events-none z-10" />
          <div className="absolute bottom-2 left-2 w-3.5 h-3.5 border-b-2 border-l-2 border-amber-400/90 rounded-bl-[3px] pointer-events-none z-10" />
          <div className="absolute bottom-2 right-2 w-3.5 h-3.5 border-b-2 border-r-2 border-amber-400/90 rounded-br-[3px] pointer-events-none z-10" />
        </>
      )}

      {/* Institutional Watermark for Verso */}
      {config.versoMarcaDaguaExibir !== false && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
          style={{ opacity: isGold ? 0.12 : (config.versoMarcaDaguaOpacidade ?? 0.08) }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="Watermark Logo"
              style={{
                width: `${config.versoMarcaDaguaTamanho && config.versoMarcaDaguaTamanho !== 100 ? config.versoMarcaDaguaTamanho : 240}px`,
                transform: `translate(${config.versoMarcaDaguaOffsetX ?? 0}px, ${config.versoMarcaDaguaOffsetY ?? 0}px) rotate(${config.versoMarcaDaguaRotacao ?? -10}deg)`,
                filter: config.logoUsarBranca ? 'brightness(0) invert(1)' : 'none',
              }}
            />
          ) : (
            <span
              className={`font-black tracking-tighter uppercase transition-all duration-150 ${
                isGold ? 'text-amber-500' : 'text-orange-500'
              }`}
              style={{
                fontFamily: `'${config.fonteMarcaDagua || 'JetBrains Mono'}', monospace, sans-serif`,
                fontSize: `${config.versoMarcaDaguaTamanho && config.versoMarcaDaguaTamanho !== 100 ? config.versoMarcaDaguaTamanho : 240}px`,
                transform: `translate(${config.versoMarcaDaguaOffsetX ?? 0}px, ${config.versoMarcaDaguaOffsetY ?? 0}px) rotate(${config.versoMarcaDaguaRotacao ?? -10}deg)`,
                whiteSpace: 'nowrap',
              }}
            >
              {config.textoMarcaDagua || 'ACBJJ'}
            </span>
          )}
        </div>
      )}

      {/* Header */}
      <div className="flex justify-between items-center z-10">
        {config.versoLogoExibir !== false && (
          <div className="flex items-center gap-2.5">
            <div
              className={`rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-1 shadow-md ${
                isGold
                  ? 'bg-gradient-to-br from-amber-400 via-yellow-500 to-amber-600 shadow-amber-500/30'
                  : 'bg-gradient-to-br from-orange-500 to-red-600 shadow-orange-500/20'
              }`}
              style={{ width: `${config.versoLogoTamanho || 32}px`, height: `${config.versoLogoTamanho || 32}px` }}
            >
              <img
                src={logoUrl}
                alt="Logo Branca Oficial"
                className="max-w-full max-h-full object-contain"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            </div>
            <div>
              <h4 className="text-white text-[10px] font-black tracking-widest uppercase leading-tight">
                {config.nomeInstituicao || 'ARENA DO COMPETIDOR'}
              </h4>
              <span className="text-[7px] text-neutral-400 font-bold uppercase tracking-wider block">
                SISTEMA OFICIAL DE IDENTIFICAÇÃO VIRTUAL
              </span>
            </div>
          </div>
        )}

        {isGold ? (
          <span className="inline-flex items-center gap-1.5 text-[8px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-widest border bg-gradient-to-r from-amber-500/20 via-yellow-500/30 to-amber-600/20 text-amber-300 border-amber-400/70 shadow-[0_0_12px_rgba(245,158,11,0.25)]">
            <Crown className="w-2.5 h-2.5 text-amber-300 fill-amber-300/40" />
            <span>● EDIÇÃO GOLD</span>
          </span>
        ) : config.versoExibirStatus !== false ? (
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
        ) : null}
      </div>

      {/* Main Body - QR Code & Details */}
      <div className="my-auto z-10 flex items-center justify-between gap-3 py-1">
        {/* Individual QR Code */}
        <div
          className={
            isGold
              ? 'flex flex-col items-center p-[2px] rounded-xl bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 shadow-[0_0_12px_rgba(245,158,11,0.35)] shrink-0'
              : 'flex flex-col items-center bg-white/95 p-1 rounded-xl border border-neutral-700 shadow-xl shrink-0'
          }
        >
          <div className="bg-white p-1 rounded-[10px] flex flex-col items-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR Code de Autenticação"
                style={{ width: `${config.versoQrTamanho || 75}px`, height: `${config.versoQrTamanho || 75}px` }}
                className="rounded-lg object-contain"
              />
            ) : (
              <div
                style={{ width: `${config.versoQrTamanho || 75}px`, height: `${config.versoQrTamanho || 75}px` }}
                className="bg-neutral-100 flex items-center justify-center rounded-lg"
              >
                <QrIcon className="w-8 h-8 text-neutral-400 animate-pulse" />
              </div>
            )}
            <span className="text-[6px] font-mono font-bold text-neutral-800 tracking-tighter mt-0.5 uppercase">
              VERIFICAÇÃO QR
            </span>
          </div>
        </div>

        {/* Individual Authentication Details & Barcode */}
        <div className="flex-1 min-w-0 space-y-1 pl-1">
          <div className="flex justify-between items-start">
            <div className="min-w-0 flex-1">
              <span className="text-[6.5px] text-neutral-400 font-extrabold uppercase tracking-widest block">
                CÓDIGO DE AUTENTICAÇÃO
              </span>
              <span
                className={`font-black block tracking-wider truncate ${isGold ? 'text-amber-400' : 'text-orange-400'}`}
                style={{
                  fontFamily: `'${config.versoCodigoFonte || 'JetBrains Mono'}', monospace`,
                  fontSize: `${config.versoCodigoTamanho || 11}px`,
                }}
              >
                {credential.authCode}
              </span>
            </div>

            {config.versoExibirRegistro !== false && (
              <div className="text-right pl-2 shrink-0">
                <span className="text-[6.5px] text-neutral-400 font-extrabold uppercase tracking-widest block">
                  REGISTRO
                </span>
                <span className="text-white font-mono text-[9px] font-black block tracking-wider">
                  {credential.registro}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            {config.versoExibirValidade !== false ? (
              <div>
                <span className="text-[6px] text-neutral-400 font-bold uppercase tracking-wider block">
                  VALIDADE
                </span>
                <span className="text-white font-black text-[9px] block truncate">
                  {validadeStr}
                </span>
              </div>
            ) : (
              <div />
            )}

            <div>
              <span className="text-[6px] text-neutral-400 font-bold uppercase tracking-wider block">
                PRATICANTE DESDE
              </span>
              <span className="text-white font-mono text-[9px] font-black block truncate">
                {praticanteDesdeStr}
              </span>
            </div>

            <div>
              <span className="text-[6px] text-neutral-400 font-bold uppercase tracking-wider block">
                EMISSÃO
              </span>
              <span className="text-amber-400 font-mono text-[9px] font-black block truncate">
                {String(userCardData?.viasEmitidas || credential?.viasEmitidas || 1).padStart(2, '0')}ª VIA
              </span>
            </div>
          </div>

          {/* Barcode representing Credencial ID */}
          <div className={`pt-1.5 ${isGold ? 'border-t border-amber-500/40' : 'border-t border-neutral-800/80'}`}>
            <BarcodeSvg
              value={credential.credentialId}
              height={42}
              width={2.2}
              displayValue={true}
              background="#ffffff"
              lineColor="#000000"
              textColor="#000000"
              margin={6}
            />
          </div>
        </div>
      </div>

      {/* Footer Security Message - Full width, no truncation */}
      {config.versoExibirMensagem !== false && (
        <div className={`z-10 pt-1 flex items-center gap-1.5 w-full ${isGold ? 'border-t border-amber-500/30' : 'border-t border-neutral-800/80'}`}>
          {isGold ? (
            <Crown className="w-2.5 h-2.5 text-amber-400 shrink-0" />
          ) : (
            <Lock className="w-2.5 h-2.5 text-orange-500 shrink-0" />
          )}
          <p className={`text-[6.5px] font-medium leading-tight ${isGold ? 'text-amber-300/80' : 'text-neutral-400'}`}>
            {config.versoMensagemSeguranca ||
              'Carteirinha oficial. Autentique esta identificação através do QR Code ou código de autenticação no sistema Arena do Competidor.'}
          </p>
        </div>
      )}
    </div>
  );
}
