import React, { useState, useEffect, useMemo } from 'react';
import {
  Share2,
  Copy,
  Check,
  X,
  QrCode,
  Download,
  Calendar,
  MapPin,
  Trophy,
  Sliders,
  Sparkles,
  Eye,
  Info,
  CheckCircle2,
  Save,
  Clock,
  Layers,
  Tag,
  DollarSign,
  Image as ImageIcon,
} from 'lucide-react';
import QRCode from 'qrcode';
import { getAuthHeaders } from '../utils/authHeaders';

export interface ChampionshipShareData {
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
  limitDate?: string;
  modalidades?: string[];
  disputa?: string;
  campeonatoAdminId?: string | null;
}

export interface ChampionshipShareConfig {
  includeSubtitle: boolean;
  includeDateTime: boolean;
  includeLocation: boolean;
  includeModalidades: boolean;
  includePrice: boolean;
  includeLimitDate: boolean;
  includeCallToAction: boolean;
  includeBannerPreview: boolean;
  customCallToAction?: string;
}

export const DEFAULT_SHARE_CONFIG: ChampionshipShareConfig = {
  includeSubtitle: true,
  includeDateTime: true,
  includeLocation: true,
  includeModalidades: true,
  includePrice: true,
  includeLimitDate: true,
  includeCallToAction: true,
  includeBannerPreview: true,
  customCallToAction: 'Garanta sua vaga na arena oficial ACBJJ Pro:',
};

export type ShareContext = 'public' | 'admin';

interface ModalShareCampeonatoProps {
  isOpen: boolean;
  onClose: () => void;
  campeonato: ChampionshipShareData | null;
  accountKey?: string;
  organizerName?: string;
  shareContext?: ShareContext;
  canCustomize?: boolean;
}

export default function ModalShareCampeonato({
  isOpen,
  onClose,
  campeonato,
  accountKey = 'admin_geral',
  organizerName,
  shareContext = 'public',
  canCustomize = false,
}: ModalShareCampeonatoProps) {
  const [copied, setCopied] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [isSharingWithImage, setIsSharingWithImage] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [showQrCode, setShowQrCode] = useState(false);
  const [activeTab, setActiveTab] = useState<'share' | 'customize'>('share');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // REGRA DEFINITIVA:
  // Se o contexto for 'public', a personalização é SEMPRE e INCONDICIONALMENTE desabilitada (false).
  // Não importa quem está logado: Organizador Terceiro, dono do campeonato, Administrador Geral ou Yuri Cruz.
  // A personalização administrativa só é permitida quando shareContext === 'admin' E canCustomize === true.
  const isCustomizationAllowed = shareContext === 'admin' && Boolean(canCustomize);
  const currentTab = isCustomizationAllowed ? activeTab : 'share';

  // Configuração personalizada de compartilhamento por conta
  const [config, setConfig] = useState<ChampionshipShareConfig>(DEFAULT_SHARE_CONFIG);

  // Determina a chave canônica da conta
  const effectiveAccountKey = useMemo(() => {
    if (accountKey && accountKey.trim()) return accountKey.trim();
    if (campeonato?.campeonatoAdminId) return String(campeonato.campeonatoAdminId).trim();
    return 'admin_geral';
  }, [accountKey, campeonato?.campeonatoAdminId]);

  // Carrega configurações salvas para esta conta de organizador
  useEffect(() => {
    if (!isOpen) return;

    // 1. Tenta carregar do localStorage imediatamente para fluidez instantânea
    const storageKey = `acbjj_share_config_${effectiveAccountKey}`;
    try {
      const cached = localStorage.getItem(storageKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        setConfig((prev) => ({ ...prev, ...parsed }));
      }
    } catch (e) {
      console.warn('Erro ao ler cache de compartilhamento:', e);
    }

    // 2. Busca configuração sincronizada do backend (systemConfigs Cloud SQL)
    let isCancelled = false;
    fetch(`/api/cloudsql/campeonato/share-config/${encodeURIComponent(effectiveAccountKey)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isCancelled && data?.success && data?.config) {
          setConfig((prev) => ({ ...prev, ...data.config }));
          try {
            localStorage.setItem(storageKey, JSON.stringify(data.config));
          } catch {}
        }
      })
      .catch((err) => {
        console.warn('Notice fetching account share config:', err);
      });

    return () => {
      isCancelled = true;
    };
  }, [isOpen, effectiveAccountKey]);

  // URL pública canônica do campeonato
  const shareUrl = useMemo(() => {
    if (!campeonato?.id) return '';
    if (typeof window !== 'undefined') {
      const origin = window.location.origin;
      return `${origin}/campeonato/${encodeURIComponent(campeonato.id)}`;
    }
    return `/campeonato/${encodeURIComponent(campeonato?.id || '')}`;
  }, [campeonato?.id]);

  // Gera o QR Code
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

  // Reseta estado transitório ao abrir
  useEffect(() => {
    if (isOpen) {
      setCopied(false);
      setShowQrCode(false);
      setSaveStatus('idle');
      setActiveTab('share');
    }
  }, [isOpen]);

  if (!isOpen || !campeonato) return null;

  // Monta a mensagem personalizada do WhatsApp respeitando rigorosamente as configurações da conta
  const generateWhatsAppMessage = () => {
    const lines: string[] = [];
    lines.push(`🏆 *${campeonato.title.toUpperCase()}*`);

    if (config.includeSubtitle && campeonato.subtitle) {
      lines.push(`_${campeonato.subtitle}_\n`);
    }

    if (config.includeDateTime && (campeonato.date || campeonato.horario)) {
      const dtParts: string[] = [];
      if (campeonato.date) dtParts.push(campeonato.date);
      if (campeonato.horario) dtParts.push(`às ${campeonato.horario}`);
      lines.push(`📅 *Data:* ${dtParts.join(' ')}`);
    }

    if (config.includeLocation && (campeonato.location || campeonato.city)) {
      const locParts: string[] = [];
      if (campeonato.location) locParts.push(campeonato.location);
      if (campeonato.city) locParts.push(campeonato.city);
      lines.push(`📍 *Local:* ${locParts.join(' - ')}`);
    }

    if (config.includeModalidades && campeonato.modalidades && campeonato.modalidades.length > 0) {
      lines.push(`🥋 *Modalidades:* ${campeonato.modalidades.join(', ')}`);
    }

    if (config.includePrice && campeonato.price !== undefined) {
      lines.push(`💰 *Inscrição:* R$ ${Number(campeonato.price).toFixed(2).replace('.', ',')}`);
    }

    if (config.includeLimitDate && campeonato.limitDate) {
      lines.push(`📝 *Prazo de Inscrição:* ${campeonato.limitDate}`);
    }

    lines.push('');

    if (config.includeCallToAction) {
      const cta = config.customCallToAction?.trim() || 'Garanta sua vaga na arena oficial ACBJJ Pro:';
      lines.push(`🔥 *${cta}*`);
    }

    // O link exclusivo do campeonato é SEMPRE incluído
    lines.push(shareUrl);

    return lines.join('\n');
  };

  const copyToClipboard = async (text: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
    }
  };

  // Copia o conteúdo completo estruturado da divulgação (título, dados, chamada e link)
  const handleCopy = async () => {
    try {
      const fullText = generateWhatsAppMessage();
      await copyToClipboard(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Falha ao copiar divulgação:', err);
      prompt('Copie o conteúdo abaixo:', generateWhatsAppMessage());
    }
  };

  // Copia a imagem real da capa/banner do campeonato diretamente para a área de transferência
  const handleCopyImage = async () => {
    if (!campeonato) return;
    try {
      const bannerSrc = campeonato.banner || '/jiujitsu.png';
      const res = await fetch(bannerSrc);
      const blob = await res.blob();

      // Converte para PNG via canvas garantindo total compatibilidade com a Clipboard API
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const objectUrl = URL.createObjectURL(blob);

      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = objectUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não foi possível obter contexto 2D');
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(objectUrl);

      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!pngBlob) throw new Error('Falha ao criar blob PNG');

      if (navigator.clipboard && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': pngBlob }),
        ]);
        setCopiedImage(true);
        setTimeout(() => setCopiedImage(false), 2500);
      } else {
        throw new Error('Clipboard de imagem não suportado.');
      }
    } catch (err) {
      console.warn('[ModalShareCampeonato] Não foi possível copiar imagem para área de transferência:', err);
      handleDownloadBanner();
    }
  };

  // Baixa o arquivo de capa/banner do campeonato diretamente no dispositivo
  const handleDownloadBanner = async () => {
    if (!campeonato) return;
    try {
      const bannerSrc = campeonato.banner || '/jiujitsu.png';
      const res = await fetch(bannerSrc);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      const safeTitle = campeonato.title.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const isPng = blob.type === 'image/png' || bannerSrc.includes('.png');
      a.download = `capa-${safeTitle}.${isPng ? 'png' : 'jpg'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.warn('Erro ao baixar banner:', err);
      const a = document.createElement('a');
      a.href = campeonato.banner || '/jiujitsu.png';
      a.target = '_blank';
      a.download = `capa-${campeonato.title.toLowerCase().replace(/[^a-z0-9]/g, '-')}.jpg`;
      a.click();
    }
  };

  // Compartilha nativamente no celular/computador com o arquivo de imagem em anexo
  const handleShareWithImage = async () => {
    if (!campeonato) return;
    setIsSharingWithImage(true);
    try {
      const text = generateWhatsAppMessage();
      const bannerSrc = campeonato.banner || '/jiujitsu.png';

      let imageFile: File | null = null;
      try {
        const res = await fetch(bannerSrc);
        const blob = await res.blob();
        const safeTitle = campeonato.title.toLowerCase().replace(/[^a-z0-9]/g, '-');
        const ext = blob.type === 'image/png' || bannerSrc.includes('.png') ? 'png' : 'jpg';
        imageFile = new File([blob], `capa-${safeTitle}.${ext}`, { type: blob.type || 'image/jpeg' });
      } catch (err) {
        console.warn('Não foi possível carregar arquivo de imagem para Web Share:', err);
      }

      if (imageFile && navigator.canShare && navigator.canShare({ files: [imageFile] })) {
        await navigator.share({
          title: campeonato.title,
          text: text,
          files: [imageFile],
        });
        return;
      }

      if (navigator.share) {
        await navigator.share({
          title: campeonato.title,
          text: text,
          url: shareUrl,
        });
        return;
      }

      handleShareWhatsApp();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        handleShareWhatsApp();
      }
    } finally {
      setIsSharingWithImage(false);
    }
  };

  const handleShareWhatsApp = () => {
    const text = generateWhatsAppMessage();
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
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

  // Salvar configuração na conta do organizador (estritamente bloqueado em contexto público)
  const handleSaveConfig = async (newConfig: ChampionshipShareConfig) => {
    if (!isCustomizationAllowed) {
      console.warn('[ModalShareCampeonato] Operação negada: tentativa de alteração em contexto público.');
      return;
    }
    setConfig(newConfig);
    setSaveStatus('saving');

    // Salva localmente
    const storageKey = `acbjj_share_config_${effectiveAccountKey}`;
    try {
      localStorage.setItem(storageKey, JSON.stringify(newConfig));
    } catch (e) {
      console.warn('Erro ao salvar no localStorage:', e);
    }

    // Salva no backend
    try {
      const res = await fetch(`/api/cloudsql/campeonato/share-config/${encodeURIComponent(effectiveAccountKey)}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ config: newConfig }),
      });
      if (res.ok) {
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 3000);
      } else {
        setSaveStatus('saved'); // Mantém salvo localmente como fallback transparente
        setTimeout(() => setSaveStatus('idle'), 3000);
      }
    } catch (err) {
      console.warn('Notice saving share config to cloud backend:', err);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 3000);
    }
  };

  const toggleOption = (key: keyof ChampionshipShareConfig) => {
    if (!isCustomizationAllowed) return;
    const updated = {
      ...config,
      [key]: !config[key],
    };
    handleSaveConfig(updated);
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in text-left">
      <div
        className="bg-[#121212] border border-neutral-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-850 flex items-center justify-between bg-neutral-900/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold text-white tracking-wide uppercase">
                  Compartilhar Campeonato
                </h3>
                {isCustomizationAllowed && saveStatus === 'saved' && (
                  <span className="flex items-center gap-1 text-[9px] font-black uppercase text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full animate-fade-in">
                    <CheckCircle2 className="w-3 h-3" />
                    Preferências Salvas
                  </span>
                )}
              </div>
              <p className="text-[10px] text-neutral-400">
                {isCustomizationAllowed
                  ? 'Link exclusivo, WhatsApp personalizado e QR Code'
                  : 'Link exclusivo oficial, WhatsApp e QR Code'}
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

        {/* Abas: Compartilhar | Personalizar (Somente para Organizadores / Administradores autenticados) */}
        {isCustomizationAllowed && (
          <div className="px-5 pt-3 border-b border-neutral-850 bg-neutral-950/40 flex items-center gap-2">
            <button
              onClick={() => setActiveTab('share')}
              className={`pb-2.5 px-3 text-xs font-extrabold tracking-wide uppercase transition border-b-2 cursor-pointer flex items-center gap-1.5 ${
                currentTab === 'share'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-neutral-400 hover:text-white'
              }`}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Compartilhar</span>
            </button>
            <button
              onClick={() => setActiveTab('customize')}
              className={`pb-2.5 px-3 text-xs font-extrabold tracking-wide uppercase transition border-b-2 cursor-pointer flex items-center gap-1.5 ${
                currentTab === 'customize'
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-neutral-400 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Personalizar Mensagem & Preview</span>
            </button>
          </div>
        )}

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          {currentTab === 'share' ? (
            <>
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
                    {config.includePrice && campeonato.price !== undefined && (
                      <span className="text-[10px] font-bold text-emerald-400">
                        R$ {Number(campeonato.price).toFixed(2).replace('.', ',')}
                      </span>
                    )}
                  </div>
                  <h4 className="text-xs font-black text-white uppercase tracking-wide truncate">
                    {campeonato.title}
                  </h4>
                  {config.includeSubtitle && campeonato.subtitle && (
                    <p className="text-[10px] text-neutral-400 truncate">
                      {campeonato.subtitle}
                    </p>
                  )}
                  {(campeonato.date || campeonato.city) && (
                    <div className="text-[10px] text-neutral-500 flex items-center gap-2 pt-0.5 truncate">
                      {config.includeDateTime && campeonato.date && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-neutral-400" />
                          {campeonato.date}
                        </span>
                      )}
                      {config.includeLocation && campeonato.city && (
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
                    Abre direto na ficha de inscrição
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      readOnly
                      tabIndex={-1}
                      value={shareUrl}
                      className="w-full bg-[#1c1c1c] text-neutral-300 text-xs border border-neutral-800 rounded-xl py-2.5 px-3.5 pr-4 outline-none font-mono select-none cursor-default pointer-events-none"
                    />
                  </div>
                  <button
                    onClick={handleCopy}
                    className={`py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 shadow-md cursor-pointer ${
                      copied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700'
                    }`}
                    title="Copiar divulgação completa com link"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              {/* Botões Principais de Compartilhamento: Com Imagem e WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  onClick={handleShareWithImage}
                  disabled={isSharingWithImage}
                  className="py-3 px-4 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-orange-950/40 cursor-pointer active:scale-95 disabled:opacity-50"
                  title="Compartilha a imagem de capa/banner oficial junto com o texto descritivo no WhatsApp, Telegram e redes"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>{isSharingWithImage ? 'Preparando...' : 'Compartilhar com Capa'}</span>
                </button>

                <button
                  onClick={handleShareWhatsApp}
                  className="py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 cursor-pointer active:scale-95"
                  title="Abre diretamente no WhatsApp com a mensagem estruturada e link de inscrição"
                >
                  <svg
                    className="w-4 h-4 fill-current shrink-0"
                    viewBox="0 0 24 24"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path d="M12.031 0C5.395 0 0 5.395 0 12.031c0 2.12.553 4.19 1.603 6.012L0 24l6.155-1.614a11.968 11.968 0 005.876 1.52h.005c6.636 0 12.031-5.395 12.031-12.031 0-3.216-1.252-6.239-3.526-8.513A11.954 11.954 0 0012.031 0zm0 22.046h-.004a10.01 10.01 0 01-5.1-1.397l-.365-.217-3.791.994 1.012-3.696-.237-.378a10.007 10.007 0 01-1.536-5.32c0-5.526 4.494-10.02 10.025-10.02 2.678 0 5.195 1.043 7.088 2.937a9.98 9.98 0 012.935 7.088c0 5.526-4.494 10.021-10.027 10.021zm5.495-7.502c-.301-.151-1.782-.88-2.059-.98-.276-.1-.477-.15-.678.151-.2.301-.779.98-.955 1.18-.176.2-.352.226-.653.076-.301-.15-1.272-.469-2.423-1.497-.896-.799-1.501-1.787-1.677-2.088-.176-.301-.019-.464.132-.614.136-.135.301-.352.452-.527.151-.176.201-.301.301-.503.101-.2.05-.377-.025-.527-.075-.151-.678-1.633-.929-2.236-.245-.588-.493-.508-.678-.517l-.578-.01c-.2 0-.527.075-.804.377-.276.301-1.054 1.03-1.054 2.511s1.079 2.913 1.23 3.114c.151.2 2.124 3.243 5.145 4.549.719.311 1.28.497 1.718.636.722.23 1.379.197 1.898.12.579-.087 1.782-.728 2.033-1.431.251-.703.251-1.306.176-1.431-.076-.126-.276-.201-.577-.352z" />
                  </svg>
                  <span>Enviar no WhatsApp</span>
                </button>
              </div>

              {/* Ações Rápidas de Imagem: Copiar Imagem e Baixar Capa */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleCopyImage}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    copiedImage
                      ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                      : 'bg-neutral-900/80 hover:bg-neutral-800 border-neutral-800 text-neutral-300 hover:text-white'
                  }`}
                  title="Copia a imagem da capa do campeonato para colar no WhatsApp Web ou redes sociais"
                >
                  {copiedImage ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <ImageIcon className="w-3.5 h-3.5 text-orange-400" />}
                  <span>{copiedImage ? 'Capa Copiada!' : 'Copiar Imagem'}</span>
                </button>

                <button
                  onClick={handleDownloadBanner}
                  className="p-2.5 rounded-xl border bg-neutral-900/80 hover:bg-neutral-800 border-neutral-800 text-neutral-300 hover:text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                  title="Baixa o arquivo da capa oficial do campeonato no seu dispositivo"
                >
                  <Download className="w-3.5 h-3.5 text-orange-400" />
                  <span>Baixar Capa</span>
                </button>
              </div>

              {/* Pré-visualização ao vivo da mensagem do WhatsApp (Somente no contexto administrativo) */}
              {isCustomizationAllowed && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-orange-400" />
                      <span>Prévia da Mensagem (WhatsApp)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleCopy}
                        className="text-[10px] text-neutral-300 hover:text-white font-bold uppercase transition flex items-center gap-1 cursor-pointer bg-neutral-800 hover:bg-neutral-700 px-2 py-1 rounded-lg border border-neutral-700"
                        title="Copiar texto completo da divulgação"
                      >
                        {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-orange-400" />}
                        <span>{copied ? 'Copiado!' : 'Copiar'}</span>
                      </button>
                      <button
                        onClick={() => setActiveTab('customize')}
                        className="text-[10px] text-orange-400 hover:text-orange-300 font-bold uppercase transition flex items-center gap-1 cursor-pointer"
                      >
                        <Sliders className="w-3 h-3" />
                        <span>Personalizar Campos</span>
                      </button>
                    </div>
                  </div>
                  <div className="p-3 bg-[#0d0d0d] border border-neutral-850 rounded-2xl text-[11px] font-mono text-neutral-300 whitespace-pre-wrap leading-relaxed select-text border-l-4 border-l-emerald-600">
                    {generateWhatsAppMessage()}
                  </div>
                </div>
              )}

              {/* Informação sobre a imagem no preview (Somente no contexto administrativo) */}
              {isCustomizationAllowed && (
                <div className="p-3 bg-neutral-900/60 border border-neutral-850 rounded-xl flex items-center justify-between gap-3 text-[11px]">
                  <div className="flex items-center gap-2 text-neutral-300">
                    <ImageIcon className="w-4 h-4 text-orange-400 shrink-0" />
                    <span>
                      Preview com imagem real:{' '}
                      <strong className={config.includeBannerPreview ? 'text-emerald-400' : 'text-neutral-500'}>
                        {config.includeBannerPreview ? 'Ativo (Banner Oficial)' : 'Desativado'}
                      </strong>
                    </span>
                  </div>
                  <button
                    onClick={() => setActiveTab('customize')}
                    className="text-[10px] text-orange-400 hover:underline font-bold uppercase cursor-pointer shrink-0"
                  >
                    Alterar
                  </button>
                </div>
              )}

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
            </>
          ) : isCustomizationAllowed ? (
            /* Painel de Personalização */
            <div className="space-y-4 animate-fade-in">
              <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-2xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-orange-400" />
                    Preferências de Compartilhamento da Conta
                  </span>
                  {organizerName && (
                    <span className="text-[10px] text-neutral-400 font-semibold truncate max-w-[180px]">
                      {organizerName}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-neutral-400">
                  Marque quais campos devem aparecer na mensagem do WhatsApp e ative a imagem no preview do link. Suas escolhas ficam salvas para todos os seus campeonatos.
                </p>
              </div>

              {/* Lista de Toggles de Campos */}
              <div className="space-y-2 bg-[#161616] p-4 rounded-2xl border border-neutral-850">
                <span className="text-[10px] uppercase font-black text-neutral-400 tracking-wider block mb-2">
                  Campos do Texto da Mensagem:
                </span>

                {/* Subtítulo */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">Subtítulo / Edição</span>
                    <span className="text-[10px] text-neutral-400 block">Exibe o subtítulo ou fase do torneio</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeSubtitle}
                    onChange={() => toggleOption('includeSubtitle')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                  />
                </label>

                {/* Data e Horário */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">📅 Data e Horário</span>
                    <span className="text-[10px] text-neutral-400 block">Ex: 15/12/2026 às 09:00</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeDateTime}
                    onChange={() => toggleOption('includeDateTime')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                  />
                </label>

                {/* Local e Cidade */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">📍 Local e Cidade</span>
                    <span className="text-[10px] text-neutral-400 block">Ex: Ginásio Poliesportivo - São Luís - MA</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeLocation}
                    onChange={() => toggleOption('includeLocation')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                  />
                </label>

                {/* Modalidades */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">🥋 Modalidades</span>
                    <span className="text-[10px] text-neutral-400 block">Ex: Gi (Kimono), No-Gi</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeModalidades}
                    onChange={() => toggleOption('includeModalidades')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                  />
                </label>

                {/* Valor da Inscrição */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">💰 Valor da Inscrição</span>
                    <span className="text-[10px] text-neutral-400 block">Exibe o preço definido do lote</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includePrice}
                    onChange={() => toggleOption('includePrice')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                  />
                </label>

                {/* Prazo de Inscrição */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">📝 Prazo Limite de Inscrição</span>
                    <span className="text-[10px] text-neutral-400 block">Ex: Inscrições até 10/12/2026</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeLimitDate}
                    onChange={() => toggleOption('includeLimitDate')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                  />
                </label>

                {/* Chamada para Ação */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-white block">🔥 Chamada para Inscrição (CTA)</span>
                    <span className="text-[10px] text-neutral-400 block">Frase convidativa antes do link</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeCallToAction}
                    onChange={() => toggleOption('includeCallToAction')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                  />
                </label>
              </div>

              {/* Imagem Real no Preview do WhatsApp (OpenGraph) */}
              <div className="p-4 bg-[#161616] rounded-2xl border border-neutral-850 space-y-2">
                <span className="text-[10px] uppercase font-black text-neutral-400 tracking-wider block">
                  Prévia Visual nas Redes Sociais:
                </span>
                <label className="flex items-center justify-between p-3 rounded-xl bg-neutral-900/80 border border-neutral-800 hover:border-neutral-700 transition cursor-pointer">
                  <div className="space-y-0.5 pr-2">
                    <div className="flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-orange-400" />
                      <span className="text-xs font-bold text-white block">
                        Imagem Real do Campeonato no Preview
                      </span>
                    </div>
                    <span className="text-[10px] text-neutral-400 block">
                      Quando ativado, o banner oficial cadastrado aparece como destaque na prévia do link no WhatsApp, Telegram e Facebook.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeBannerPreview}
                    onChange={() => toggleOption('includeBannerPreview')}
                    className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
                  />
                </label>
              </div>

              {/* Botão de Conclusão / Voltar */}
              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={() => {
                    handleSaveConfig(DEFAULT_SHARE_CONFIG);
                  }}
                  className="text-xs text-neutral-500 hover:text-neutral-300 font-semibold cursor-pointer underline"
                >
                  Restaurar Padrão
                </button>
                <button
                  onClick={() => setActiveTab('share')}
                  className="py-2.5 px-5 bg-orange-600 hover:bg-orange-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition flex items-center gap-2 cursor-pointer shadow-md shadow-orange-950/30"
                >
                  <Check className="w-4 h-4" />
                  <span>Ver Mensagem Atualizada</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-neutral-850 bg-neutral-950 flex items-center justify-between text-[11px] text-neutral-500">
          <span className="truncate">
            ACBJJ Pro • Divulgação Oficial de Campeonatos
          </span>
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
