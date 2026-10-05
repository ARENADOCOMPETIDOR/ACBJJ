import React, { useState, useEffect } from 'react';
import {
  Share2,
  Copy,
  Check,
  X,
  QrCode,
  Download,
  Smartphone,
  Calendar,
  MapPin,
  Trophy,
  ExternalLink,
} from 'lucide-react';
import QRCode from 'qrcode';

interface ChampionshipShareData {
  id: string;
  title: string;
  subtitle?: string;
  date?: string;
  horario?: string;
  location?: string;
  city?: string;
  price?: number;
  banner?: string;
  status?: string;
  modalidades?: string[];
}

interface ModalShareCampeonatoProps {
  isOpen: boolean;
  onClose: () => void;
  campeonato: ChampionshipShareData | null;
}

export default function ModalShareCampeonato({
  isOpen,
  onClose,
  campeonato,
}: ModalShareCampeonatoProps) {
  const [copied, setCopied] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [showQrCode, setShowQrCode] = useState(false);

  // Determina a URL pública canônica do campeonato
  const shareUrl = React.useMemo(() => {
    if (!campeonato?.id) return '';
    if (typeof window !== 'undefined') {
      const origin = window.location.origin;
      return `${origin}/campeonato/${encodeURIComponent(campeonato.id)}`;
    }
    return `/campeonato/${encodeURIComponent(campeonato?.id || '')}`;
  }, [campeonato?.id]);

  // Gera o QR Code quando a URL estiver pronta ou quando abrir o modal
  useEffect(() => {
    if (!isOpen || !shareUrl) {
      setQrCodeDataUrl(null);
      return;
    }

    let isMounted = true;
    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (isMounted) setQrCodeDataUrl(url);
      })
      .catch((err) => {
        console.error('Erro ao gerar QR Code do campeonato:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, shareUrl]);

  // Reseta estado de cópia ao reabrir
  useEffect(() => {
    if (isOpen) {
      setCopied(false);
      setShowQrCode(false);
    }
  }, [isOpen]);

  if (!isOpen || !campeonato) return null;

  // Monta a mensagem formatada para WhatsApp
  const generateWhatsAppMessage = () => {
    const lines = [
      `🥋 *${campeonato.title.toUpperCase()}*`,
      campeonato.subtitle ? `_${campeonato.subtitle}_\n` : '',
      campeonato.date ? `📅 *Data:* ${campeonato.date}${campeonato.horario ? ` às ${campeonato.horario}` : ''}` : '',
      campeonato.location ? `📍 *Local:* ${campeonato.location}${campeonato.city ? ` - ${campeonato.city}` : ''}` : '',
      campeonato.modalidades && campeonato.modalidades.length > 0
        ? `🥋 *Modalidades:* ${campeonato.modalidades.join(', ')}`
        : '',
      campeonato.price !== undefined
        ? `💰 *Inscrição:* R$ ${Number(campeonato.price).toFixed(2).replace('.', ',')}`
        : '',
      '',
      '🔥 *Garanta sua vaga na arena oficial ACBJJ Pro:*',
      shareUrl,
    ].filter(Boolean);

    return lines.join('\n');
  };

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = shareUrl;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Falha ao copiar link:', err);
      prompt('Copie o link abaixo:', shareUrl);
    }
  };

  const handleShareWhatsApp = () => {
    const text = generateWhatsAppMessage();
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: campeonato.title,
          text: `Inscrições para o campeonato ${campeonato.title} na Arena ACBJJ Pro!`,
          url: shareUrl,
        });
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.error('Erro no compartilhamento nativo:', err);
        }
      }
    } else {
      handleCopyLink();
    }
  };

  const handleDownloadQrCode = () => {
    if (!qrCodeDataUrl) return;
    const a = document.createElement('a');
    a.href = qrCodeDataUrl;
    a.download = `qrcode-${campeonato.title.toLowerCase().replace(/[^a-z0-9]/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div 
        className="bg-[#121212] border border-neutral-800 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-850 flex items-center justify-between bg-neutral-900/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white tracking-wide uppercase">
                Compartilhar Campeonato
              </h3>
              <p className="text-[10px] text-neutral-400">
                Divulgue o link oficial para atletas e equipes
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-neutral-800/80 hover:bg-neutral-700 text-neutral-400 hover:text-white transition cursor-pointer"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-left">
          {/* Resumo visual do campeonato */}
          <div className="bg-[#181818] border border-neutral-800/80 rounded-2xl p-3.5 flex gap-3.5 items-start">
            <img
              src={campeonato.banner || '/jiujitsu.png'}
              alt={campeonato.title}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/jiujitsu.png';
              }}
              className="w-16 h-16 rounded-xl object-cover border border-neutral-750 shrink-0 bg-neutral-900"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[9px] font-black uppercase py-0.5 px-2 rounded bg-orange-500/20 text-orange-400 border border-orange-500/30">
                  {campeonato.status || 'Ativo'}
                </span>
                {campeonato.price !== undefined && (
                  <span className="text-[10px] font-bold text-emerald-400">
                    R$ {Number(campeonato.price).toFixed(2).replace('.', ',')}
                  </span>
                )}
              </div>
              <h4 className="text-xs font-black text-white uppercase tracking-wide truncate">
                {campeonato.title}
              </h4>
              {campeonato.subtitle && (
                <p className="text-[10px] text-neutral-400 truncate">
                  {campeonato.subtitle}
                </p>
              )}
              {(campeonato.date || campeonato.city) && (
                <div className="text-[10px] text-neutral-500 flex items-center gap-2 pt-0.5 truncate">
                  {campeonato.date && (
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-neutral-400" />
                      {campeonato.date}
                    </span>
                  )}
                  {campeonato.city && (
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 text-neutral-400 shrink-0" />
                      {campeonato.city}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Campo com Link Exclusivo para Copiar */}
          <div className="space-y-1.5">
            <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider flex items-center justify-between">
              <span>Link Exclusivo do Campeonato</span>
              <span className="text-neutral-500 font-normal normal-case text-[10px]">
                Acesso direto à ficha de inscrição
              </span>
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-2.5 px-3.5 pr-8 outline-none font-mono selection:bg-orange-500 selection:text-white"
                />
              </div>
              <button
                onClick={handleCopyLink}
                className={`py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 shadow-md cursor-pointer ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700'
                }`}
                title="Copiar link"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado!' : 'Copiar'}</span>
              </button>
            </div>
          </div>

          {/* Botões de Ação de Compartilhamento */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {/* WhatsApp */}
            <button
              onClick={handleShareWhatsApp}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 cursor-pointer active:scale-95"
            >
              <svg
                className="w-4 h-4 fill-current shrink-0"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path d="M12.031 0C5.395 0 0 5.395 0 12.031c0 2.12.553 4.19 1.603 6.012L0 24l6.155-1.614a11.968 11.968 0 005.876 1.52h.005c6.636 0 12.031-5.395 12.031-12.031 0-3.216-1.252-6.239-3.526-8.513A11.954 11.954 0 0012.031 0zm0 22.046h-.004a10.01 10.01 0 01-5.1-1.397l-.365-.217-3.791.994 1.012-3.696-.237-.378a10.007 10.007 0 01-1.536-5.32c0-5.526 4.494-10.02 10.025-10.02 2.678 0 5.195 1.043 7.088 2.937a9.98 9.98 0 012.935 7.088c0 5.526-4.494 10.021-10.027 10.021zm5.495-7.502c-.301-.151-1.782-.88-2.059-.98-.276-.1-.477-.15-.678.151-.2.301-.779.98-.955 1.18-.176.2-.352.226-.653.076-.301-.15-1.272-.469-2.423-1.497-.896-.799-1.501-1.787-1.677-2.088-.176-.301-.019-.464.132-.614.136-.135.301-.352.452-.527.151-.176.201-.301.301-.503.101-.2.05-.377-.025-.527-.075-.151-.678-1.633-.929-2.236-.245-.588-.493-.508-.678-.517l-.578-.01c-.2 0-.527.075-.804.377-.276.301-1.054 1.03-1.054 2.511s1.079 2.913 1.23 3.114c.151.2 2.124 3.243 5.145 4.549.719.311 1.28.497 1.718.636.722.23 1.379.197 1.898.12.579-.087 1.782-.728 2.033-1.431.251-.703.251-1.306.176-1.431-.076-.126-.276-.201-.577-.352z" />
              </svg>
              <span>WhatsApp</span>
            </button>

            {/* Recurso Nativo / Outros Apps */}
            <button
              onClick={handleNativeShare}
              className="w-full py-3 px-4 bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-orange-950/40 cursor-pointer active:scale-95"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Compartilhar App</span>
            </button>
          </div>

          {/* Seção retrátil de QR Code para impressão / banners */}
          <div className="pt-2 border-t border-neutral-850">
            <button
              onClick={() => setShowQrCode(!showQrCode)}
              className="w-full flex items-center justify-between text-xs text-neutral-400 hover:text-white py-1 transition cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <QrCode className="w-3.5 h-3.5 text-orange-500" />
                <span className="font-semibold">QR Code do Campeonato (Flyers e Banners)</span>
              </span>
              <span className="text-[10px] text-orange-500 font-bold uppercase">
                {showQrCode ? 'Ocultar' : 'Exibir QR Code'}
              </span>
            </button>

            {showQrCode && (
              <div className="mt-3 p-4 bg-neutral-950 border border-neutral-800 rounded-2xl flex flex-col items-center text-center space-y-3 animate-fade-in">
                {qrCodeDataUrl ? (
                  <div className="bg-white p-3 rounded-2xl shadow-xl inline-block">
                    <img
                      src={qrCodeDataUrl}
                      alt={`QR Code ${campeonato.title}`}
                      className="w-44 h-44 object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center bg-neutral-900 rounded-2xl text-neutral-500 text-xs">
                    Gerando QR Code...
                  </div>
                )}
                <p className="text-[11px] text-neutral-400 max-w-xs">
                  Aponte a câmera do celular para abrir a página de inscrição diretamente.
                </p>
                {qrCodeDataUrl && (
                  <button
                    onClick={handleDownloadQrCode}
                    className="py-2 px-4 bg-neutral-850 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-neutral-750 text-xs font-bold rounded-xl transition flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Baixar Imagem do QR Code</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-neutral-850 bg-neutral-950 flex items-center justify-between text-[11px] text-neutral-500">
          <span className="truncate">ACBJJ Pro • Divulgação Oficial</span>
          <button
            onClick={onClose}
            className="text-xs text-neutral-400 hover:text-white font-semibold transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
