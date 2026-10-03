import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Shield,
  Printer,
  RotateCw,
  CheckCircle2,
  Clock,
  User,
  QrCode,
} from 'lucide-react';
import { BarcodeSvg } from './BarcodeSvg';
import { getCarteirinhaConfig } from '../utils/carteirinhaUtils';
import { CarteirinhaConfig } from '../types';
import {
  printCarteirinhaCoringaInNewTab,
  formatCoringaCode,
  formatCoringaCredentialId,
  formatCoringaAuthCode,
  CarteirinhaCoringaPrintData,
} from '../utils/carteirinhaPrintDocument';

export interface CarteirinhaCoringaData {
  id: string; // 'coringa_01' .. 'coringa_05'
  numero: number; // 1 .. 5
  codigo: string; // 'ACBJJ-01' .. 'ACBJJ-05'
  authCode: string; // 'ACBJJ-01-AUTH'
  credentialId: string; // 'CRED-ACBJJ-01'
  qrPayload: string;
  barcodePayload: string;
  status: 'disponivel' | 'em_uso' | string;
  currentAulaId?: string | null;
  currentCpf?: string | null;
  currentNome?: string | null;
  currentTurmaNome?: string | null;
  currentHorario?: string | null;
  vinculadoEm?: string | null;
  expiraEm?: string | null;
}

interface Props {
  coringa: CarteirinhaCoringaData;
  onRefresh?: () => void;
  showPrintButton?: boolean;
}

/**
 * Delegator to the single consolidated printing pipeline in carteirinhaPrintDocument.ts.
 * Preserves backwards-compatibility for any external callers.
 */
export function printCarteirinhaCoringaHtml(
  coringa: CarteirinhaCoringaData,
  customConfig?: CarteirinhaConfig
) {
  const config = customConfig || getCarteirinhaConfig();
  printCarteirinhaCoringaInNewTab(coringa as CarteirinhaCoringaPrintData, config);
}

export default function CarteirinhaCoringaCard({ coringa, onRefresh, showPrintButton = true }: Props) {
  const [side, setSide] = useState<'frente' | 'verso'>('frente');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [config, setConfig] = useState<CarteirinhaConfig>(() => getCarteirinhaConfig());

  useEffect(() => {
    const handleUpdate = () => {
      setConfig(getCarteirinhaConfig());
    };
    window.addEventListener('arena_carteirinha_config_updated', handleUpdate);
    window.addEventListener('arena_carteirinha_usuarios_updated', handleUpdate);
    return () => {
      window.removeEventListener('arena_carteirinha_config_updated', handleUpdate);
      window.removeEventListener('arena_carteirinha_usuarios_updated', handleUpdate);
    };
  }, []);

  const displayCodigo = formatCoringaCode(coringa);
  const displayCredentialId = formatCoringaCredentialId(coringa);
  const displayAuthCode = formatCoringaAuthCode(coringa);

  const qrToken = coringa.qrPayload || `https://arenadocompetidor.com.br/verify/coringa/${coringa.numero}`;

  useEffect(() => {
    QRCode.toDataURL(qrToken, {
      width: 200,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [qrToken]);

  const isEmUso = coringa.status === 'em_uso';
  const logoUrl = config.logoPrincipalUrl || '/logo-branca.webp';

  return (
    <div className="flex flex-col items-center bg-[#111111] p-4 rounded-2xl border border-neutral-800 shadow-xl transition-all hover:border-neutral-700">
      {/* CARD FLIP WRAPPER: EXACT STANDARD ID-1 PROPORTIONS (85.60mm x 53.98mm) */}
      <div className="relative w-full max-w-[340px] aspect-[85.6/53.98] select-none perspective-1000">
        <div
          className={`w-full h-full rounded-2xl p-3.5 transition-all duration-500 shadow-2xl flex flex-col justify-between relative overflow-hidden border ${
            isEmUso
              ? 'border-amber-500/50 bg-gradient-to-br from-neutral-950 via-neutral-900 to-amber-950/20'
              : 'border-neutral-800 bg-gradient-to-br from-neutral-950 via-neutral-900 to-neutral-950'
          }`}
        >
          {/* FRENTE */}
          {side === 'frente' ? (
            <>
              {/* Marca d'água institucional oficial ACBJJ */}
              <div
                className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
                style={{ opacity: config.opacidadeMarcaDagua ?? 0.06 }}
              >
                <span
                  className="font-black tracking-tighter uppercase text-orange-500"
                  style={{
                    fontFamily: `'${config.fonteMarcaDagua || 'JetBrains Mono'}', monospace, sans-serif`,
                    fontSize: '90px',
                    transform: `translate(${config.offsetXMarcaDagua ?? 0}px, ${config.offsetYMarcaDagua ?? 0}px) rotate(${config.rotacaoMarcaDagua ?? 0}deg)`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {config.textoMarcaDagua || 'ACBJJ'}
                </span>
              </div>

              {/* Header Frente */}
              <div className="flex items-center justify-between z-10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center overflow-hidden p-1 shadow-md shrink-0">
                    <img
                      src={logoUrl}
                      alt="Logo ACBJJ"
                      className="max-w-full max-h-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black text-white tracking-widest uppercase leading-tight">
                      {config.nomeInstituicao || 'ARENA DO COMPETIDOR'}
                    </h4>
                    <span className="text-[8px] text-orange-400 font-extrabold uppercase tracking-widest block">
                      AULA EXPERIMENTAL
                    </span>
                  </div>
                </div>

                {/* Badge de status no sistema (apenas na tela de gestão) */}
                <div
                  className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider flex items-center gap-1 ${
                    isEmUso
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  }`}
                >
                  {isEmUso ? (
                    <>
                      <Clock className="w-3 h-3 animate-pulse" /> Em Uso
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3 h-3" /> Disponível
                    </>
                  )}
                </div>
              </div>

              {/* Centro: Nome Institucional & Código Oficial ACBJJ-0X */}
              <div className="my-auto text-center z-10 py-1">
                <span className="text-[9px] text-neutral-400 font-extrabold uppercase tracking-widest block">
                  ARENA DO COMPETIDOR
                </span>
                <h3 className="text-3xl font-black text-white tracking-wider uppercase drop-shadow-md font-mono my-0.5">
                  {displayCodigo}
                </h3>

                {isEmUso ? (
                  <div className="mt-1 bg-amber-950/40 border border-amber-500/30 rounded-lg p-1.5 text-left">
                    <div className="flex items-center gap-1.5 text-amber-300 font-bold text-xs truncate">
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{coringa.currentNome || 'Competidor Vinculado'}</span>
                    </div>
                    <div className="flex justify-between text-[10px] text-neutral-400 mt-0.5">
                      <span>CPF: {coringa.currentCpf || '---'}</span>
                      <span className="text-orange-400">{coringa.currentTurmaNome || 'Turma Regular'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 mt-1 rounded bg-orange-500/10 border border-orange-500/30 text-orange-300 text-[9px] font-bold uppercase tracking-wider">
                    VALIDADE DE USO: ATÉ 1 DIA
                  </div>
                )}
              </div>

              {/* Rodapé Frente */}
              <div className="flex items-center justify-between text-[9px] text-neutral-400 border-t border-neutral-800/80 pt-1.5 z-10">
                <span className="font-mono font-bold text-neutral-500">ID: {displayCredentialId}</span>
                <span className="font-bold text-[8.5px] uppercase tracking-wider text-neutral-300">
                  VALIDADE DIÁRIA — USO ÚNICO POR DIA
                </span>
              </div>
            </>
          ) : (
            /* VERSO */
            <>
              {/* Marca d'água oficial do verso (logo branca invertida) */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden opacity-5">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Watermark Logo"
                    className="w-48 h-48 object-contain -rotate-12 filter brightness-0 invert"
                  />
                ) : (
                  <Shield className="w-48 h-48 text-white" />
                )}
              </div>

              {/* Header Verso */}
              <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5 z-10">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center p-0.5 overflow-hidden">
                    <img src={logoUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
                  </div>
                  <span className="text-[9px] font-black text-orange-400 uppercase tracking-wider">
                    TERMOS DA CREDENCIAL DE ACESSO
                  </span>
                </div>
                <span className="text-[8.5px] font-mono font-bold text-neutral-400 bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded">
                  AUTH: {displayAuthCode}
                </span>
              </div>

              {/* Termos de Uso e QR Code */}
              <div className="grid grid-cols-3 gap-2 items-center my-auto z-10">
                <div className="col-span-2 text-[8px] text-neutral-300 space-y-1 text-left leading-tight">
                  <p>• Uso exclusivo no terminal físico de portaria para aula experimental.</p>
                  <p>• Validade diária: credencial desvinculada automaticamente após a data agendada.</p>
                  <p>• Devolva na recepção ao término da aula experimental.</p>
                </div>

                <div className="flex flex-col items-center justify-center bg-white p-1 rounded-lg shadow">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="QR Code" className="w-14 h-14 object-contain" />
                  ) : (
                    <QrCode className="w-14 h-14 text-neutral-800" />
                  )}
                  <span className="text-[6.5px] text-black font-mono font-black mt-0.5">ESCANEAR</span>
                </div>
              </div>

              {/* Código de Barras no Verso */}
              <div className="z-10 bg-white rounded-lg p-1 flex flex-col items-center shadow">
                <BarcodeSvg
                  value={coringa.barcodePayload}
                  height={26}
                  width={1.7}
                  displayValue={false}
                  margin={2}
                />
                <span className="text-[8.5px] font-mono font-black text-black tracking-widest mt-0.5">
                  {coringa.barcodePayload}
                </span>
              </div>

              {/* Rodapé Verso */}
              <div className="flex items-center justify-between text-[7.5px] font-mono font-bold text-neutral-500 border-t border-neutral-800/80 pt-1 z-10 uppercase">
                <span>SÉRIE FIXA 0{coringa.numero} — ARENA DO COMPETIDOR</span>
                <span>SISTEMA DE ACESSO ACBJJ</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* BOTÕES DE CONTROLE ABAIXO DO CARD */}
      <div className="flex items-center justify-between w-full max-w-[340px] mt-3 gap-2">
        <button
          type="button"
          onClick={() => setSide(side === 'frente' ? 'verso' : 'frente')}
          className="flex-1 py-1.5 px-3 bg-neutral-800/80 hover:bg-neutral-700 text-neutral-200 hover:text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5 text-orange-400" />
          Ver {side === 'frente' ? 'Verso' : 'Frente'}
        </button>

        {showPrintButton && (
          <button
            type="button"
            onClick={() => printCarteirinhaCoringaInNewTab(coringa as CarteirinhaCoringaPrintData, config)}
            className="flex-1 py-1.5 px-3 bg-orange-600/20 hover:bg-orange-600 text-orange-400 hover:text-white border border-orange-500/30 hover:border-orange-500 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
        )}
      </div>
    </div>
  );
}
