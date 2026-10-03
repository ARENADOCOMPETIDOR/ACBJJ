import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Shield, Sparkles, Printer, RotateCw, CheckCircle2, AlertTriangle, Clock, User, QrCode } from 'lucide-react';
import { BarcodeSvg } from './BarcodeSvg';

export interface CarteirinhaCoringaData {
  id: string; // 'coringa_01' .. 'coringa_05'
  numero: number; // 1 .. 5
  codigo: string; // 'CORINGA-01'
  authCode: string; // 'ACBJJ-CORINGA-01-AUTH'
  credentialId: string; // 'CRED-CORINGA-01'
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

export function printCarteirinhaCoringaHtml(coringa: CarteirinhaCoringaData) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  const isEmUso = coringa.status === 'em_uso';
  const html = `
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <title>Credencial Coringa ${coringa.codigo} - ACBJJ</title>
      <style>
        @page { size: A4 portrait; margin: 12mm; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          background: #ffffff;
          color: #000000;
          margin: 0;
          padding: 10px;
        }
        .sheet {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
        }
        .cards-row {
          display: flex;
          gap: 24px;
          justify-content: center;
          page-break-inside: avoid;
        }
        .card {
          width: 85.6mm;
          height: 53.98mm;
          border: 1.5px solid #d4d4d8;
          border-radius: 4mm;
          position: relative;
          background: #0f172a;
          color: #ffffff;
          box-sizing: border-box;
          padding: 3.5mm;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          overflow: hidden;
          box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);
        }
        .card-front {
          background: linear-gradient(135deg, #09090b 0%, #18181b 50%, #27272a 100%);
        }
        .card-back {
          background: #18181b;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 1px solid rgba(255,255,255,0.15);
          padding-bottom: 2mm;
        }
        .logo-text {
          font-size: 11pt;
          font-weight: 900;
          letter-spacing: 0.5px;
          color: #f97316;
        }
        .sub-text {
          font-size: 6.5pt;
          color: #a1a1aa;
          text-transform: uppercase;
          font-weight: 700;
        }
        .badge {
          background: #f97316;
          color: #ffffff;
          font-size: 7pt;
          font-weight: 800;
          padding: 1mm 2.5mm;
          border-radius: 2mm;
          text-transform: uppercase;
        }
        .main-coringa {
          text-align: center;
          margin: auto 0;
        }
        .coringa-title {
          font-size: 20pt;
          font-weight: 900;
          letter-spacing: 1px;
          color: #ffffff;
          text-transform: uppercase;
        }
        .coringa-sub {
          font-size: 8pt;
          color: #f97316;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        .footer-front {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          font-size: 6.5pt;
          color: #71717a;
          border-top: 1px solid rgba(255,255,255,0.1);
          padding-top: 1.5mm;
        }
        .rules {
          font-size: 5.5pt;
          line-height: 1.3;
          color: #d4d4d8;
          text-align: justify;
        }
        .code-box {
          background: #ffffff;
          color: #000000;
          border-radius: 2mm;
          padding: 1.5mm;
          text-align: center;
          font-weight: 900;
          font-size: 8pt;
          letter-spacing: 1px;
        }
        @media print {
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="text-align: center; margin-bottom: 15px;">
        <button onclick="window.print()" style="padding: 10px 24px; background: #f97316; color: #fff; font-weight: bold; border: none; border-radius: 8px; cursor: pointer; font-size: 14px;">
          🖨️ Confirmar Impressão da Credencial Coringa
        </button>
      </div>
      <div class="sheet">
        <div class="cards-row">
          <!-- FRENTE -->
          <div class="card card-front">
            <div class="header">
              <div>
                <div class="logo-text">ACBJJ ARENA</div>
                <div class="sub-text">ARENA DO COMPETIDOR</div>
              </div>
              <div class="badge">AULA EXPERIMENTAL</div>
            </div>
            <div class="main-coringa">
              <div class="coringa-sub">CREDENCIAL CORINGA OFICIAL</div>
              <div class="coringa-title">${coringa.codigo}</div>
              <div style="font-size: 7.5pt; color: ${isEmUso ? '#fb923c' : '#4ade80'}; font-weight: bold; margin-top: 2px;">
                ${isEmUso ? `EM USO: ${coringa.currentNome || 'Competidor Vinculado'}` : 'DISPONÍVEL PARA VÍNCULO'}
              </div>
            </div>
            <div class="footer-front">
              <div>ID: ${coringa.credentialId}</div>
              <div>VALIDADE DIÁRIA ATÉ 23:59:59</div>
            </div>
          </div>

          <!-- VERSO -->
          <div class="card card-back">
            <div class="header">
              <div class="sub-text" style="color: #f97316;">REGRAS DE UTILIZAÇÃO</div>
              <div style="font-size: 6.5pt; color: #a1a1aa;">AUTH: ${coringa.authCode}</div>
            </div>
            <div class="rules">
              1. Credencial temporária de uso exclusivo no terminal físico da portaria para validação da aula experimental agendada.<br>
              2. O vínculo é desativado automaticamente à meia-noite (23:59:59) da data agendada.<br>
              3. Devolva esta credencial na recepção ao término do seu treino experimental.
            </div>
            <div class="code-box">
              ${coringa.barcodePayload}
            </div>
            <div style="display: flex; justify-content: space-between; font-size: 6pt; color: #71717a;">
              <span>SÉRIE CORINGA FIXA 0${coringa.numero}</span>
              <span>SISTEMA DE ACESSO ACBJJ</span>
            </div>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}

export default function CarteirinhaCoringaCard({ coringa, onRefresh, showPrintButton = true }: Props) {
  const [side, setSide] = useState<'frente' | 'verso'>('frente');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    QRCode.toDataURL(coringa.qrPayload || `https://arenadocompetidor.com.br/verify/coringa/${coringa.numero}`, {
      width: 140,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [coringa.qrPayload, coringa.numero]);

  const isEmUso = coringa.status === 'em_uso';

  return (
    <div className="flex flex-col items-center bg-[#111111] p-4 rounded-2xl border border-neutral-800 shadow-xl transition-all hover:border-neutral-700">
      {/* CARD FLIP WRAPPER */}
      <div className="relative w-full max-w-[340px] aspect-[85.6/53.98] select-none perspective-1000">
        <div
          className={`w-full h-full rounded-2xl p-4 transition-all duration-500 shadow-2xl flex flex-col justify-between relative overflow-hidden border ${
            isEmUso
              ? 'border-amber-500/50 bg-gradient-to-br from-neutral-950 via-neutral-900 to-amber-950/30'
              : 'border-emerald-500/40 bg-gradient-to-br from-neutral-950 via-neutral-900 to-emerald-950/20'
          }`}
        >
          {/* Marca d'água de fundo */}
          <div className="absolute inset-0 flex items-center justify-center opacity-5 pointer-events-none">
            <Shield className="w-56 h-56 text-white" />
          </div>

          {side === 'frente' ? (
            /* FRENTE */
            <>
              {/* Header */}
              <div className="flex items-center justify-between z-10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-500">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-white tracking-wider uppercase">ACBJJ ARENA</h4>
                    <span className="text-[9px] text-orange-400 font-bold block uppercase tracking-widest">
                      AULA EXPERIMENTAL
                    </span>
                  </div>
                </div>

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

              {/* Centro: Nome Coringa & Status de Vínculo */}
              <div className="my-auto text-center z-10 py-1">
                <span className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-widest block">
                  CREDENCIAL CORINGA
                </span>
                <h3 className="text-3xl font-black text-white tracking-tight uppercase drop-shadow-md">
                  {coringa.codigo}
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
                  <p className="text-[10px] text-emerald-400 font-semibold mt-1">
                    Pronta para ser vinculada na aprovação de aula experimental.
                  </p>
                )}
              </div>

              {/* Rodapé Frente */}
              <div className="flex items-center justify-between text-[9px] text-neutral-500 font-mono border-t border-neutral-800/80 pt-2 z-10">
                <span>{coringa.credentialId}</span>
                <span>EXPIRA ÀS 23:59:59</span>
              </div>
            </>
          ) : (
            /* VERSO */
            <>
              {/* Header Verso */}
              <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5 z-10">
                <span className="text-[10px] font-black text-orange-500 uppercase tracking-wider">
                  TERMOS DA CREDENCIAL CORINGA
                </span>
                <span className="text-[9px] font-mono text-neutral-400">{coringa.authCode}</span>
              </div>

              {/* Regras e Códigos */}
              <div className="grid grid-cols-3 gap-2 items-center my-auto z-10">
                <div className="col-span-2 text-[8px] text-neutral-300 space-y-1 text-left leading-tight">
                  <p>• Uso exclusivo no terminal físico de portaria da Arena.</p>
                  <p>• Vínculo diário: desvincula automaticamente às 23:59:59.</p>
                  <p>• Devolva na recepção ao término da aula experimental.</p>
                </div>

                <div className="flex flex-col items-center justify-center bg-white p-1 rounded-lg">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="QR Code" className="w-14 h-14 object-contain" />
                  ) : (
                    <QrCode className="w-14 h-14 text-neutral-800" />
                  )}
                  <span className="text-[7px] text-black font-mono font-bold mt-0.5">ESCANEAR</span>
                </div>
              </div>

              {/* Código de Barras no Verso */}
              <div className="z-10 bg-white rounded-lg p-1.5 flex flex-col items-center">
                <BarcodeSvg
                  value={coringa.barcodePayload}
                  height={24}
                  width={1.6}
                  displayValue={false}
                  margin={2}
                />
                <span className="text-[8px] font-mono font-bold text-black tracking-widest mt-0.5">
                  {coringa.barcodePayload}
                </span>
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
            onClick={() => printCarteirinhaCoringaHtml(coringa)}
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
