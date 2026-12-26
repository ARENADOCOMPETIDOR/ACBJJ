import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { updateSystemStateKey } from '../lib/systemState';
import { getAuthHeaders, getCampAdminAuthHeaders } from '../utils/authHeaders';
import { 
  Trophy, ArrowLeft, Shield, Check, CreditCard, Clock, AlertTriangle, 
  Search, Filter, RefreshCw, Layers, Copy, HelpCircle, Activity, 
  Landmark, User, Calendar, Phone, Award, Users, QrCode, Edit, Trash2,
  Menu, X, Radio, CheckCircle2, ShieldCheck, Eye, FileText, LogOut, Lock, Key,
  GraduationCap, Share2, ChevronRight, MapPin, Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ConfrontoChaveamento from './ConfrontoChaveamento';
import ConfrontoAdminCampeonatos from './ConfrontoAdminCampeonatos';
import ConfrontoAdminOrganizadores from './ConfrontoAdminOrganizadores';
import ModalCampeonatoAdminAuth, { CampeonatoAdminSession } from './ModalCampeonatoAdminAuth';
import ModalShareCampeonato from './ModalShareCampeonato';
import { findChampionshipByUrlKey, slugifyChampionshipName } from '../utils/championshipSlug';
import { OrganizadorTour, TourMenuModal } from './OrganizadorTour';
import { ExamCountdown } from './avaliacoes/ExamCountdown';
import { useServerNow } from '../hooks/useServerClock';
import { maskCPF as safeMaskCPF, validarCPF as safeValidarCPF } from '../utils/cpfUtils';
import { formatWhatsApp } from '../utils/formatters';
import { resolveThemeLogoSrc, isColorVeryLight } from '../utils/themeColorUtils';
import { CONTRATOS_INICIAIS } from '../data/contratosOficiais';
import { OfficialContract, ContractAcceptanceRecord } from '../types';
import {
  getChampionshipDocuments,
  mergeOfficialContracts,
  isOfficialDocumentAccepted,
} from '../utils/officialDocumentRequirements';

interface OConfrontoModuleProps {
  onBack: () => void;
  isAdmin: boolean;
  confrontoInscricoes: any[];
  onUpdateInscricoes: (newInscricoes: any[]) => void;
  confrontoManutencao: boolean;
  onUpdateManutencao: (val: boolean) => void;
  confrontoCampeonatos: any[];
  onUpdateCampeonatos: (newCampeonatos: any[]) => void;
  logoApp?: string;
  themeKey?: string;
  onRegisterAcceptance?: (record: any) => void;
  contratosOficiais?: OfficialContract[];
  aceitesContratos?: ContractAcceptanceRecord[];
  currentUser?: any;
  liveStreams?: any[];
  initialCampeonatoId?: string | null;
  onClearSharedCampeonatoId?: () => void;
}

// CPF validation algorithm (with provisional CPF support)
export function validarCPF(cpf: string): boolean {
  return safeValidarCPF(cpf);
}

// Masking helpers (preserves provisional CPFs)
export function maskCPF(value: string): string {
  return safeMaskCPF(value);
}

export function maskPhone(value: string): string {
  const clean = value.replace(/\D/g, '');
  if (clean.length === 0) return '';
  if (clean.length <= 2) return `(${clean}`;
  if (clean.length <= 6) return `(${clean.slice(0, 2)}) ${clean.slice(2)}`;
  if (clean.length <= 10) return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
  return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7, 11)}`;
}

function emv(id: string, value: string): string {
  const str = String(value);
  return `${id}${String(str.length).padStart(2, "0")}${str}`;
}

function crc16ccitt(str: string): string {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= (str.charCodeAt(i) << 8);
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
      else crc = (crc << 1) & 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

// Generate static Pix copy-and-paste code using exact index.html algorithm
export function generatePixPayload(key: string, amount: number, name: string, txId: string, descrip?: string): string {
  const formattedAmount = amount.toFixed(2);
  const cleanKey = key.replace(/[^a-zA-Z0-9-@.]/g, '');
  const cleanTxId = txId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 25);
  const cleanName = (name || "ACBJJ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 ]/g, "").slice(0, 25).toUpperCase();
  
  const gui = emv("00", "BR.GOV.BCB.PIX");
  const pKey = emv("01", cleanKey);
  const desc = descrip ? emv("02", descrip.substring(0, 30)) : "";
  const mai = emv("26", gui + pKey + desc);
  
  const payloadSemCRC =
    emv("00", "01") +
    mai +
    emv("52", "0000") +
    emv("53", "986") +
    emv("54", formattedAmount) +
    emv("58", "BR") +
    emv("59", cleanName) +
    emv("60", "SAO LUIS") +
    emv("62", emv("05", cleanTxId || "***")) +
    "6304";
    
  const crc = crc16ccitt(payloadSemCRC);
  return payloadSemCRC + crc;
}

export default function OConfrontoModule({
  onBack,
  isAdmin,
  confrontoInscricoes = [],
  onUpdateInscricoes,
  confrontoManutencao,
  onUpdateManutencao,
  confrontoCampeonatos = [],
  onUpdateCampeonatos,
  logoApp,
  themeKey,
  onRegisterAcceptance,
  contratosOficiais = [],
  aceitesContratos = [],
  currentUser = null,
  initialCampeonatoId = null,
  onClearSharedCampeonatoId,
}: OConfrontoModuleProps) {
  const [activeTab, setActiveTab] = useState<'home' | 'inscricao' | 'live' | 'status' | 'athletes' | 'brackets' | 'admin'>('home');
  const [sharedTargetId, setSharedTargetId] = useState<string | null>(initialCampeonatoId || null);
  const [publicChampToShare, setPublicChampToShare] = useState<any>(null);
  const [liveStreamsSnapshot, setLiveStreamsSnapshot] = useState<any[]>([]);
  const [liveStreamToPreview, setLiveStreamToPreview] = useState<any | null>(null);

  // Refresh public broadcasts independently from the championship data cache.
  useEffect(() => {
    let active = true;
    const refreshLiveStreams = async () => {
      try {
        const token = String(currentUser?.token || '').trim();
        const headers: Record<string, string> = {};
        if (token.startsWith('acbjj.v1.')) headers.Authorization = `Bearer ${token}`;
        const url = `/api/cloudsql/live-streams?_t=${Date.now()}`;
        let response = await fetch(url, { headers, cache: 'no-store' });
        if (response.status === 401 && headers.Authorization) response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) return;
        const payload = await response.json().catch(() => ({}));
        if (active && Array.isArray(payload.liveStreams)) setLiveStreamsSnapshot(payload.liveStreams);
      } catch {
        // Keep the last successful result during transient network failures.
      }
    };
    void refreshLiveStreams();
    const intervalId = window.setInterval(() => { void refreshLiveStreams(); }, 5000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [currentUser?.token]);

  const publicLiveStreams = liveStreamsSnapshot.filter((stream) =>
    stream &&
    stream.publicoAlvo === 'todos' &&
    stream.visibilidade !== 'privada' &&
    ['agendada', 'ao_vivo', 'pausada'].includes(String(stream.status))
  );
  const activePublicLiveStreams = publicLiveStreams.filter((stream) =>
    stream.status === 'ao_vivo' || stream.status === 'pausada'
  );
  const scheduledPublicLiveStreams = publicLiveStreams.filter((stream) => stream.status === 'agendada');

  const openLiveStream = (stream: any) => {
    if (stream?.tipoProvedor === 'estudio_arena') {
      window.open(`/?arenaLive=${encodeURIComponent(String(stream.id))}`, '_blank', 'noopener,noreferrer');
      return;
    }
    const externalUrl = String(stream?.meetUrl || stream?.streamUrl || '').trim();
    if (!externalUrl) {
      alert('O link desta transmissão ainda não foi configurado.');
      return;
    }
    window.open(/^https?:\/\//i.test(externalUrl) ? externalUrl : `https://${externalUrl}`, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    if (initialCampeonatoId) {
      setSharedTargetId(initialCampeonatoId);
    }
  }, [initialCampeonatoId]);

  // Sincronização do DOM (Title e Open Graph meta tags) para visualização no navegador e testes de console
  useEffect(() => {
    if (!sharedTargetId || !confrontoCampeonatos.length) return;
    const targetChamp = findChampionshipByUrlKey(sharedTargetId, confrontoCampeonatos);
    if (!targetChamp) return;

    const originalTitle = document.title;
    const titleName = targetChamp.nome || targetChamp.title || 'Campeonato ACBJJ';
    const champTitle = `${titleName} | ACBJJ Pro`;
    document.title = champTitle;

    const slug = slugifyChampionshipName(titleName);
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.arenadocompetidor.com.br';
    const canonicalUrl = `${origin}/campeonato/${encodeURIComponent(slug || targetChamp.id)}`;
    const bannerPath = `/campeonato-assets/${encodeURIComponent(slug || targetChamp.id)}`;
    const imageUrl = `${origin}${bannerPath}`;

    const descParts: string[] = [];
    if (targetChamp.subtitle || targetChamp.subtitulo) descParts.push(targetChamp.subtitle || targetChamp.subtitulo);
    if (targetChamp.data || targetChamp.date) descParts.push(`📅 ${targetChamp.data || targetChamp.date}${targetChamp.horario ? ` às ${targetChamp.horario}` : ''}`);
    if (targetChamp.local || targetChamp.location) descParts.push(`📍 ${[targetChamp.local || targetChamp.location, targetChamp.city].filter(Boolean).join(' - ')}`);
    descParts.push('Garanta sua vaga na arena oficial ACBJJ Pro.');
    const champDesc = descParts.join(' • ');

    const metaTags: Array<{ property?: string; name?: string; content: string }> = [
      { property: 'og:title', content: champTitle },
      { property: 'og:description', content: champDesc },
      { property: 'og:url', content: canonicalUrl },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'Arena do Competidor ACBJJ' },
      { property: 'og:locale', content: 'pt_BR' },
      { property: 'og:image', content: imageUrl },
      { property: 'og:image:url', content: imageUrl },
      { property: 'og:image:secure_url', content: imageUrl },
      { property: 'og:image:alt', content: champTitle },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: champTitle },
      { name: 'twitter:description', content: champDesc },
      { name: 'twitter:image', content: imageUrl },
    ];

    const createdElements: HTMLMetaElement[] = [];
    metaTags.forEach(({ property, name, content }) => {
      const selector = property ? `meta[property="${property}"]` : `meta[name="${name}"]`;
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        if (property) el.setAttribute('property', property);
        if (name) el.setAttribute('name', name);
        document.head.appendChild(el);
        createdElements.push(el);
      }
      el.setAttribute('content', content);
    });

    return () => {
      document.title = originalTitle;
      createdElements.forEach((el) => el.remove());
    };
  }, [sharedTargetId, confrontoCampeonatos]);
  const [mobileConfrontoMenuOpen, setMobileConfrontoMenuOpen] = useState(false);
  const [mobileAdminSubMenuOpen, setMobileAdminSubMenuOpen] = useState(false);
  const [moduleLogoError, setModuleLogoError] = useState(false);

  // [ACBJJ Oficial] Sessão e Governança do Administrador de Campeonatos (Terceiro)
  const [campAdminUser, setCampAdminUser] = useState<CampeonatoAdminSession | null>(() => {
    try {
      const raw =
        localStorage.getItem('arena_campadmin_session') ||
        sessionStorage.getItem('arena_campadmin_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.admin && parsed?.token) {
          return parsed.admin;
        }
      }
    } catch (e) {
      // ignore
    }
    return null;
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalInitialMode, setAuthModalInitialMode] = useState<'login' | 'register'>('login');

  const isGeneralAdmin = isAdmin;
  const isThirdPartyAdmin = !!campAdminUser && !isGeneralAdmin;
  const effectiveIsAdmin = isGeneralAdmin || isThirdPartyAdmin;

  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const handleLogoutCampAdmin = () => {
    setShowLogoutModal(true);
  };

  const confirmLogoutCampAdmin = async () => {
    try {
      await fetch('/api/cloudsql/campeonato-admins/logout', {
        method: 'POST',
        headers: getCampAdminAuthHeaders(),
      }).catch(() => {});
    } finally {
      localStorage.removeItem('arena_campadmin_session');
      sessionStorage.removeItem('arena_campadmin_session');
      setCampAdminUser(null);
      setOrganizerOwnedCampeonatos(null);
      setShowLogoutModal(false);
      if (!isAdmin) {
        setActiveTab('home');
      }
    }
  };

  // Tour Guiado Interativo para Organizador Terceiro
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [tourInitialStep, setTourInitialStep] = useState(0);
  const [tourStepId, setTourStepId] = useState<string | null>(null);
  const [isTourMenuOpen, setIsTourMenuOpen] = useState(false);

  // Auto-iniciar no primeiro acesso do Organizador Terceiro (nunca para Admin Geral Yuri Cruz nem usuários comuns)
  useEffect(() => {
    if (isThirdPartyAdmin && campAdminUser?.id && activeTab === 'admin') {
      try {
        const completed = localStorage.getItem(`arena_campadmin_tour_completed_${campAdminUser.id}`);
        if (!completed) {
          const timer = setTimeout(() => {
            setIsTourOpen(true);
            setTourInitialStep(0);
          }, 600);
          return () => clearTimeout(timer);
        }
      } catch (err) {
        console.error(err);
      }
    }
  }, [isThirdPartyAdmin, campAdminUser?.id, activeTab]);

  // [ACBJJ Oficial] Aceite de Documentos e Regulamentos Oficiais de Campeonato
  const [acceptedDocIds, setAcceptedDocIds] = useState<Record<string, boolean>>({});
  const [documentoParaVisualizar, setDocumentoParaVisualizar] = useState<OfficialContract | null>(null);

  useEffect(() => {
    setModuleLogoError(false);
  }, [logoApp, themeKey]);

  const getModuleLogoSrc = (theme: string) => {
    return resolveThemeLogoSrc(theme, logoApp);
  };

  const getModuleLogoContainerStyle = (theme: string) => {
    if (theme && theme.startsWith('#')) {
      const isLight = isColorVeryLight(theme);
      return isLight
        ? 'border-neutral-200 shadow-neutral-200/10'
        : 'border-white/20 shadow-lg';
    }
    switch (theme) {
      case 'blue':
        return 'bg-gradient-to-br from-blue-500 to-indigo-600 border-blue-400/20 shadow-blue-500/10';
      case 'emerald':
        return 'bg-gradient-to-br from-emerald-500 to-teal-600 border-emerald-400/20 shadow-emerald-500/10';
      case 'purple':
        return 'bg-gradient-to-br from-purple-500 to-fuchsia-600 border-purple-400/20 shadow-purple-500/10';
      case 'red':
        return 'bg-gradient-to-br from-red-500 to-rose-600 border-red-400/20 shadow-red-500/10';
      case 'yellow':
        return 'bg-gradient-to-br from-yellow-500 to-amber-600 border-yellow-400/20 shadow-yellow-500/10';
      case 'cyan':
        return 'bg-gradient-to-br from-cyan-500 to-blue-600 border-cyan-400/20 shadow-cyan-500/10';
      case 'rose':
        return 'bg-gradient-to-br from-rose-500 to-pink-600 border-rose-400/20 shadow-rose-500/10';
      case 'fuchsia':
        return 'bg-gradient-to-br from-fuchsia-500 to-purple-600 border-fuchsia-400/20 shadow-fuchsia-500/10';
      case 'lime':
        return 'bg-gradient-to-br from-lime-500 to-emerald-600 border-lime-400/20 shadow-lime-500/10';
      case 'white':
        return 'bg-white border-neutral-200 shadow-neutral-200/10';
      case 'orange':
      default:
        return 'bg-gradient-to-br from-orange-500 to-red-600 border-orange-400/20 shadow-orange-500/10';
    }
  };

  const [selectedChampionship, setSelectedChampionship] = useState<any>(null);
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);

  // Pix key setup do Administrador Geral (Yuri Cruz) - Mantém chave global padrão
  const [pixKey, setPixKey] = useState<string>(() => {
    return localStorage.getItem('arena_confronto_pix_key') || 'c68a395d-9739-47b4-a0b8-304593bd6793';
  });

  const [adminPixSaveSuccess, setAdminPixSaveSuccess] = useState(false);

  const handleSavePixKey = (key: string) => {
    setPixKey(key);
    localStorage.setItem('arena_confronto_pix_key', key);
    updateSystemStateKey('confrontoPixKey', key);
    setAdminPixSaveSuccess(true);
    setTimeout(() => setAdminPixSaveSuccess(false), 3000);
    addAuditLog('Alteração Chave Pix Geral', `Chave Pix geral alterada para: ${key}`);
  };

  // Pix key setup exclusivo do Organizador Terceiro - Inicia completamente vazio
  const [organizadorPixKey, setOrganizadorPixKey] = useState<string>(() => {
    if (!campAdminUser?.id) return '';
    const cached = localStorage.getItem(`arena_campadmin_pix_key_${campAdminUser.id}`);
    if (cached !== null) return cached;
    if (campAdminUser.pixKey) return campAdminUser.pixKey;
    return '';
  });
  const [savingOrganizadorPix, setSavingOrganizadorPix] = useState(false);
  const [organizadorPixSaveSuccess, setOrganizadorPixSaveSuccess] = useState(false);

  // Sincroniza chave Pix exclusiva do organizador terceiro ao logar ou mudar de conta
  useEffect(() => {
    if (campAdminUser?.id) {
      const localVal = localStorage.getItem(`arena_campadmin_pix_key_${campAdminUser.id}`);
      if (localVal !== null) {
        setOrganizadorPixKey(localVal);
      } else if (campAdminUser.pixKey) {
        setOrganizadorPixKey(campAdminUser.pixKey);
      } else {
        setOrganizadorPixKey('');
      }

      // Busca persistência server-side exclusiva para este organizador
      fetch(`/api/cloudsql/campeonato-admins/me/pix-key?adminId=${encodeURIComponent(campAdminUser.id)}`, {
        headers: getAuthHeaders(),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && typeof data.pixKey === 'string') {
            setOrganizadorPixKey(data.pixKey);
            localStorage.setItem(`arena_campadmin_pix_key_${campAdminUser.id}`, data.pixKey);
          }
        })
        .catch(() => {});
    } else {
      setOrganizadorPixKey('');
    }
  }, [campAdminUser?.id]);

  const handleSaveOrganizadorPixKey = async (newKey: string) => {
    const cleanKey = newKey.trim();
    setOrganizadorPixKey(cleanKey);
    if (!campAdminUser?.id) return;

    // Persiste localmente isolado por ID de organizador
    localStorage.setItem(`arena_campadmin_pix_key_${campAdminUser.id}`, cleanKey);

    // Atualiza sessão em cache
    try {
      const rawSession = localStorage.getItem('arena_campadmin_session') || sessionStorage.getItem('arena_campadmin_session');
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        if (parsed?.admin) {
          parsed.admin.pixKey = cleanKey;
          localStorage.setItem('arena_campadmin_session', JSON.stringify(parsed));
          setCampAdminUser((prev) => (prev ? { ...prev, pixKey: cleanKey } : prev));
        }
      }
    } catch (e) {
      // ignore
    }

    // Persiste no servidor (PostgreSQL)
    try {
      setSavingOrganizadorPix(true);
      const res = await fetch('/api/cloudsql/campeonato-admins/me/pix-key', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          adminId: campAdminUser.id,
          pixKey: cleanKey,
        }),
      });

      if (res.ok) {
        setOrganizadorPixSaveSuccess(true);
        setTimeout(() => setOrganizadorPixSaveSuccess(false), 3000);
        addAuditLog(
          'Alteração Chave Pix Organizador',
          `Chave Pix do organizador ${campAdminUser.nome} (ID: ${campAdminUser.id}) alterada para: ${cleanKey || '(vazia)'}.`
        );
      }
    } catch (err) {
      console.error('[OConfronto] Erro ao salvar chave Pix do organizador no servidor:', err);
    } finally {
      setSavingOrganizadorPix(false);
    }
  };

  const resolvePixKeyForRegistration = (reg: any): string => {
    if (!reg) return pixKey;
    const champId = reg.campeonatoId;
    const champ = (confrontoCampeonatos || []).find((c: any) => c.id === champId);
    if (champ) {
      if (champ.campeonatoAdminId) {
        if (campAdminUser && String(campAdminUser.id) === String(champ.campeonatoAdminId) && organizadorPixKey) {
          return organizadorPixKey;
        }
        const orgStorageKey = localStorage.getItem(`arena_campadmin_pix_key_${champ.campeonatoAdminId}`);
        if (orgStorageKey) return orgStorageKey;
      }
      if (champ.pixKey) return champ.pixKey;
    }
    return pixKey;
  };

  // Search/Tracker states
  const [searchCpf, setSearchCpf] = useState('');
  const [foundInscricoes, setFoundInscricoes] = useState<any[] | null>(null);

  // Form states
  const [formData, setFormData] = useState({
    nome: '',
    cpf: '',
    dataNascimento: '',
    faixa: 'Branca',
    categoria: 'Adulto (18-29 anos)',
    peso: 'Pena (-64kg)',
    modalidade: 'Gi',
    genero: 'Masculino',
    academia: '',
    whatsapp: '',
  });

  // [ACBJJ Oficial] Catálogo Unificado e Documentos Oficiais Exigidos para Inscrição no Campeonato
  const effectiveContratos = React.useMemo(() => mergeOfficialContracts(contratosOficiais), [contratosOficiais]);
  const requiredChampDocs = React.useMemo(() => getChampionshipDocuments(effectiveContratos), [effectiveContratos]);

  // Checa se um documento já foi aceito pelo atleta (cruzando ID, UID ou CPF do formulário/usuário logado)
  const isDocAlreadyAccepted = React.useCallback(
    (doc: OfficialContract): boolean => {
      const cleanFormCpf = formData.cpf ? formData.cpf.replace(/\D/g, '') : '';
      const userIdent = {
        id: currentUser?.id,
        uid: currentUser?.uid,
        cpf: cleanFormCpf || (currentUser?.cpf ? currentUser.cpf.replace(/\D/g, '') : ''),
      };
      return isOfficialDocumentAccepted(doc, userIdent, aceitesContratos);
    },
    [currentUser, formData.cpf, aceitesContratos]
  );

  const pendingDocs = React.useMemo(() => {
    return requiredChampDocs.filter((doc) => !isDocAlreadyAccepted(doc));
  }, [requiredChampDocs, isDocAlreadyAccepted]);

  const areAllChampDocsAccepted = React.useMemo(() => {
    if (requiredChampDocs.length === 0) return false;
    return requiredChampDocs.every((doc) => isDocAlreadyAccepted(doc) || Boolean(acceptedDocIds[doc.id]));
  }, [requiredChampDocs, isDocAlreadyAccepted, acceptedDocIds]);

  const isMasterDocsChecked = React.useMemo(() => {
    if (pendingDocs.length === 0) return true;
    return pendingDocs.every((doc) => Boolean(acceptedDocIds[doc.id]));
  }, [pendingDocs, acceptedDocIds]);

  const toggleAcceptAllChampDocs = (checked: boolean) => {
    const updated: Record<string, boolean> = { ...acceptedDocIds };
    pendingDocs.forEach((doc) => {
      updated[doc.id] = checked;
    });
    setAcceptedDocIds(updated);
  };

  const missingChampDocs = React.useMemo(() => {
    return requiredChampDocs.filter((doc) => !isDocAlreadyAccepted(doc) && !acceptedDocIds[doc.id]);
  }, [requiredChampDocs, isDocAlreadyAccepted, acceptedDocIds]);

  // Modalities management state - Isolamento por organizador (campAdminUser.id)
  const [modalidades, setModalidades] = useState<{ id: string; nome: string; ativa: boolean }[]>(() => {
    try {
      const rawUser =
        localStorage.getItem('arena_campadmin_session') ||
        sessionStorage.getItem('arena_campadmin_session');
      let initialAdminId: string | number | null = null;
      if (rawUser) {
        const parsedUser = JSON.parse(rawUser);
        initialAdminId = parsedUser?.id || parsedUser?.admin?.id || null;
      }

      if (initialAdminId) {
        const key = `arena_campadmin_modalidades_${initialAdminId}`;
        const saved = localStorage.getItem(key);
        if (saved !== null) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            return parsed;
          }
        }
        return [
          { id: '1', nome: 'Gi', ativa: true },
          { id: '2', nome: 'No-Gi', ativa: true }
        ];
      }

      const saved = localStorage.getItem('arena_confronto_modalidades');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [
      { id: '1', nome: 'Gi', ativa: true },
      { id: '2', nome: 'No-Gi', ativa: true }
    ];
  });

  const activeModalidadesOwnerRef = useRef<string | number | null>(campAdminUser?.id || null);

  useEffect(() => {
    const adminId = campAdminUser?.id || null;
    if (activeModalidadesOwnerRef.current === adminId) {
      return;
    }
    activeModalidadesOwnerRef.current = adminId;

    if (adminId) {
      const key = `arena_campadmin_modalidades_${adminId}`;
      const saved = localStorage.getItem(key);
      if (saved !== null) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setModalidades(parsed);
            return;
          }
        } catch (e) {
          console.error(e);
        }
      }
      const defaultMods = [
        { id: '1', nome: 'Gi', ativa: true },
        { id: '2', nome: 'No-Gi', ativa: true }
      ];
      localStorage.setItem(key, JSON.stringify(defaultMods));
      setModalidades(defaultMods);
    } else {
      const saved = localStorage.getItem('arena_confronto_modalidades');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setModalidades(parsed);
            return;
          }
        } catch (e) {
          console.error(e);
        }
      }
      setModalidades([
        { id: '1', nome: 'Gi', ativa: true },
        { id: '2', nome: 'No-Gi', ativa: true }
      ]);
    }
  }, [campAdminUser?.id]);

  useEffect(() => {
    const adminId = campAdminUser?.id || null;
    if (activeModalidadesOwnerRef.current !== adminId) {
      return;
    }

    if (adminId) {
      const key = `arena_campadmin_modalidades_${adminId}`;
      localStorage.setItem(key, JSON.stringify(modalidades));
    } else {
      localStorage.setItem('arena_confronto_modalidades', JSON.stringify(modalidades));
      updateSystemStateKey('confrontoModalidades', modalidades);
    }
  }, [modalidades, campAdminUser?.id]);

  // Helper para identificar os cupons-semente automáticos antigos
  const isSeedCoupon = (c: any) =>
    Boolean(c && (
      (c.id === '1' && c.code === 'ACBJJ10') ||
      (c.id === '2' && c.code === 'CONFRONTO20') ||
      (c.id === '3' && c.code === 'PRO30')
    ));

  // Coupons management state - Isolamento estrito por organizador (campAdminUser.id)
  const [cupons, setCupons] = useState<{ id: string; code: string; discount: number; active: boolean }[]>(() => {
    try {
      const rawUser =
        localStorage.getItem('arena_campadmin_session') ||
        sessionStorage.getItem('arena_campadmin_session');
      let initialAdminId: string | number | null = null;
      if (rawUser) {
        const parsedUser = JSON.parse(rawUser);
        initialAdminId = parsedUser?.id || parsedUser?.admin?.id || null;
      }

      if (initialAdminId) {
        const key = `arena_campadmin_cupons_${initialAdminId}`;
        const saved = localStorage.getItem(key);
        if (saved !== null) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            return parsed.filter(c => !isSeedCoupon(c));
          }
        }
        // Novo organizador começa sempre com lista vazia isolada
        localStorage.setItem(key, JSON.stringify([]));
        return [];
      }

      // Contexto Geral / Admin Geral (Yuri Cruz)
      const saved = localStorage.getItem('arena_confronto_cupons');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [
      { id: '1', code: 'ACBJJ10', discount: 10, active: true },
      { id: '2', code: 'CONFRONTO20', discount: 20, active: true },
      { id: '3', code: 'PRO30', discount: 30, active: true }
    ];
  });

  // Ref para controle de sincronização e prevenção de vazamento entre organizadores
  const activeCuponsOwnerRef = useRef<string | number | null>(campAdminUser?.id || null);

  // Sincroniza e troca os cupons imediatamente ao trocar de organizador ou fazer logout
  useEffect(() => {
    const adminId = campAdminUser?.id || null;
    if (activeCuponsOwnerRef.current === adminId) {
      return;
    }
    activeCuponsOwnerRef.current = adminId;

    if (adminId) {
      const key = `arena_campadmin_cupons_${adminId}`;
      const saved = localStorage.getItem(key);
      if (saved !== null) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setCupons(parsed.filter(c => !isSeedCoupon(c)));
            return;
          }
        } catch (e) {
          console.error(e);
        }
      }
      // Novo organizador começa sempre com lista vazia isolada
      localStorage.setItem(key, JSON.stringify([]));
      setCupons([]);
    } else {
      // Quando não houver campAdminUser (Admin Geral ou deslogado):
      const saved = localStorage.getItem('arena_confronto_cupons');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setCupons(parsed);
            return;
          }
        } catch (e) {
          console.error(e);
        }
      }
      setCupons([
        { id: '1', code: 'ACBJJ10', discount: 10, active: true },
        { id: '2', code: 'CONFRONTO20', discount: 20, active: true },
        { id: '3', code: 'PRO30', discount: 30, active: true }
      ]);
    }
  }, [campAdminUser?.id]);

  // Persistência segura isolada por organizador
  useEffect(() => {
    const adminId = campAdminUser?.id || null;
    if (activeCuponsOwnerRef.current !== adminId) {
      return;
    }

    if (adminId) {
      const key = `arena_campadmin_cupons_${adminId}`;
      localStorage.setItem(key, JSON.stringify(cupons));
    } else {
      localStorage.setItem('arena_confronto_cupons', JSON.stringify(cupons));
      updateSystemStateKey('confrontoCupons', cupons);
    }
  }, [cupons, campAdminUser?.id]);

  const [couponCodeForm, setCouponCodeForm] = useState('');
  const [couponDiscountForm, setCouponDiscountForm] = useState(10);
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);

  // Applied Coupon in the registration form
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponErrorMessage, setCouponErrorMessage] = useState('');
  const [couponSuccessMessage, setCouponSuccessMessage] = useState('');

  const [modalityName, setModalityName] = useState('');
  const [editingModalityId, setEditingModalityId] = useState<string | null>(null);
  const [modalityToDelete, setModalityToDelete] = useState<{ id: string; nome: string } | null>(null);
  const [couponToDelete, setCouponToDelete] = useState<{ id: string; code: string } | null>(null);

  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  const [currentRegistration, setCurrentRegistration] = useState<any>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [showPixQrCode, setShowPixQrCode] = useState(false);
  const serverNow = useServerNow();
  const paymentExpiryAttemptRef = useRef<Map<string, number>>(new Map());
  const effectivePixKey = currentRegistration ? resolvePixKeyForRegistration(currentRegistration) : pixKey;
  const isPaymentPending = currentRegistration?.status === 'Pendente de Pagamento';
  const isQrCodeAnalysis = currentRegistration?.status === 'Em Análise'
    && currentRegistration?.paymentIntentMethod === 'qr_code'
    && Boolean(currentRegistration?.paymentAnalysisExpiresAt);

  useEffect(() => {
    if (!currentRegistration) {
      setShowPixQrCode(false);
      return;
    }

    if (
      currentRegistration.status === 'Em Análise' &&
      currentRegistration.paymentIntentMethod === 'qr_code' &&
      currentRegistration.paymentAnalysisExpiresAt
    ) {
      setShowPixQrCode(true);
    } else if (currentRegistration.status === 'Pendente de Pagamento') {
      setShowPixQrCode(false);
    }
  }, [
    currentRegistration?.id,
    currentRegistration?.status,
    currentRegistration?.paymentIntentMethod,
    currentRegistration?.paymentAnalysisExpiresAt,
  ]);

  useEffect(() => {
    const candidates = [
      ...(Array.isArray(confrontoInscricoes) ? confrontoInscricoes : []),
      ...(currentRegistration ? [currentRegistration] : []),
      ...(Array.isArray(foundInscricoes) ? foundInscricoes : []),
    ];

    const uniqueCandidates = new Map<string, any>();
    candidates.forEach((reg) => {
      if (reg?.id) uniqueCandidates.set(String(reg.id), reg);
    });

    uniqueCandidates.forEach((reg, id) => {
      if (reg.status !== 'Em Análise' || !reg.paymentAnalysisExpiresAt) return;

      const expiresAtMs = Date.parse(String(reg.paymentAnalysisExpiresAt));
      if (!Number.isFinite(expiresAtMs) || expiresAtMs > serverNow) return;

      const lastAttempt = paymentExpiryAttemptRef.current.get(id) || 0;
      if (serverNow - lastAttempt < 30000) return;

      paymentExpiryAttemptRef.current.set(id, serverNow);

      fetch('/api/cloudsql/inscricoes/' + encodeURIComponent(id) + '/reconcile-payment-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: reg.cpf }),
      })
        .then(async (response) => {
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || !payload?.inscricao) return;

          const updatedReg = payload.inscricao;
          onUpdateInscricoes(
            (confrontoInscricoes || []).map((item) => String(item.id) === id ? updatedReg : item)
          );

          if (currentRegistration && String(currentRegistration.id) === id) {
            setCurrentRegistration(updatedReg);
          }

          if (foundInscricoes) {
            setFoundInscricoes(
              foundInscricoes.map((item) => String(item.id) === id ? updatedReg : item)
            );
          }
        })
        .catch(() => {
          // A reconciliação também é feita no backend nas próximas consultas.
        });
    });
  }, [serverNow, confrontoInscricoes, currentRegistration, foundInscricoes, onUpdateInscricoes]);

  useEffect(() => {
    const activeKey = currentRegistration ? resolvePixKeyForRegistration(currentRegistration) : pixKey;
    if (activeKey && currentRegistration && showPixQrCode) {
      const payload = generatePixPayload(
        activeKey,
        currentRegistration.valor || 0,
        currentRegistration.nome || 'ACBJJ',
        currentRegistration.id || '***',
        currentRegistration.campeonatoTitulo || ''
      );
      QRCode.toDataURL(payload, { width: 300, margin: 2 })
        .then((url) => setQrCodeUrl(url))
        .catch((err) => console.error('Erro ao gerar QR Code local', err));
    } else {
      setQrCodeUrl('');
    }
  }, [pixKey, organizadorPixKey, currentRegistration, confrontoCampeonatos, showPixQrCode]);

  useEffect(() => {
    const activeKey = currentRegistration ? resolvePixKeyForRegistration(currentRegistration) : pixKey;
    if (activeKey && currentRegistration) {
      const payload = generatePixPayload(
        activeKey,
        currentRegistration.valor || 0,
        currentRegistration.nome || 'ACBJJ',
        currentRegistration.id || '***',
        currentRegistration.campeonatoTitulo || ''
      );
      QRCode.toDataURL(payload, { width: 300, margin: 2 })
        .then((url) => setQrCodeUrl(url))
        .catch((err) => console.error('Erro ao gerar QR Code local', err));
    } else {
      setQrCodeUrl('');
    }
  }, [pixKey, organizadorPixKey, currentRegistration, confrontoCampeonatos]);
  const [showManutencaoModal, setShowManutencaoModal] = useState(false);
  const [adminFilterStatus, setAdminFilterStatus] = useState<string>('todos');
  const [adminSearch, setAdminSearch] = useState<string>('');
  const [adminSubTab, setAdminSubTab] = useState<'inscricoes' | 'campeonatos' | 'chaveamento' | 'modalidades' | 'cupons' | 'organizadores'>('inscricoes');

  // [ACBJJ Oficial] Fonte Administrativa Própria e Isolada do Organizador Terceiro
  const [organizerOwnedCampeonatos, setOrganizerOwnedCampeonatos] = useState<any[] | null>(null);
  const [isLoadingOrganizerCampeonatos, setIsLoadingOrganizerCampeonatos] = useState<boolean>(false);
  const [organizerCampeonatosError, setOrganizerCampeonatosError] = useState<string | null>(null);

  const fetchOrganizerCampeonatos = React.useCallback(async () => {
    if (!campAdminUser?.id) return;
    setIsLoadingOrganizerCampeonatos(true);
    setOrganizerCampeonatosError(null);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/me/campeonatos', {
        headers: getCampAdminAuthHeaders(),
      });
      if (!res.ok) {
        if (res.status === 401) {
          localStorage.removeItem('arena_campadmin_session');
          sessionStorage.removeItem('arena_campadmin_session');
          setCampAdminUser(null);
          setOrganizerOwnedCampeonatos(null);
          setAuthModalOpen(true);
          throw new Error('Sua sessão foi encerrada ou expirou. Por favor, efetue login novamente.');
        }
        throw new Error(`Servidor retornou status HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.success && Array.isArray(data.campeonatos)) {
        setOrganizerOwnedCampeonatos(data.campeonatos);
      } else {
        throw new Error(data.error || 'Falha ao carregar campeonatos');
      }
    } catch (err: any) {
      console.error('[OConfrontoModule] Erro ao carregar campeonatos exclusivos do organizador:', err);
      setOrganizerCampeonatosError('Não foi possível carregar seus eventos autorizados. Verifique sua conexão.');
      // FAIL-CLOSED: Nunca faz fallback para coleção global!
      setOrganizerOwnedCampeonatos([]);
    } finally {
      setIsLoadingOrganizerCampeonatos(false);
    }
  }, [campAdminUser?.id]);

  useEffect(() => {
    if (campAdminUser?.id) {
      fetchOrganizerCampeonatos();
    } else {
      setOrganizerOwnedCampeonatos(null);
      setOrganizerCampeonatosError(null);
    }
  }, [campAdminUser?.id, fetchOrganizerCampeonatos]);

  // Coleção Canônica de Campeonatos Administrativos
  // FAIL-CLOSED: Para Organizador Terceiro, NUNCA usa confrontoCampeonatos global.
  const effectiveAdminCampeonatos = React.useMemo(() => {
    if (campAdminUser) {
      // Se já carregou pela rota me/campeonatos, usa exclusivamente essa coleção autorizada
      if (organizerOwnedCampeonatos !== null) {
        return organizerOwnedCampeonatos;
      }
      // Se ainda estiver carregando ou em erro, retorna array vazio [] (FAIL-CLOSED)
      return [];
    }
    // Administrador Geral Yuri Cruz: todos os campeonatos
    return confrontoCampeonatos || [];
  }, [campAdminUser, organizerOwnedCampeonatos, confrontoCampeonatos]);

  const handleUpdateAdminCampeonatos = (updatedListForThisAdmin: any[]) => {
    if (!campAdminUser) {
      onUpdateCampeonatos(updatedListForThisAdmin);
      return;
    }
    // Atualiza o estado administrativo isolado do organizador
    setOrganizerOwnedCampeonatos(updatedListForThisAdmin);
    // Preserva os outros campeonatos que NÃO pertencem a este organizador e mescla a lista atualizada dele
    const others = (confrontoCampeonatos || []).filter((c: any) => {
      const isGeral = c.criadoPorAdminGeral === true || c.rawCampeonato?.criadoPorAdminGeral === true;
      if (isGeral) return true;
      const ownerId = c.campeonatoAdminId || c.rawCampeonato?.campeonatoAdminId;
      return !ownerId || String(ownerId) !== String(campAdminUser.id);
    });
    onUpdateCampeonatos([...others, ...updatedListForThisAdmin]);
  };

  const effectiveAdminChampIds = React.useMemo(() => {
    return new Set(effectiveAdminCampeonatos.map((c: any) => String(c.id)));
  }, [effectiveAdminCampeonatos]);

  const effectiveAdminInscricoes = React.useMemo(() => {
    if (campAdminUser) {
      return (confrontoInscricoes || []).filter(
        (ins: any) => ins.campeonatoId && effectiveAdminChampIds.has(String(ins.campeonatoId))
      );
    }
    return confrontoInscricoes || [];
  }, [confrontoInscricoes, effectiveAdminChampIds, campAdminUser]);

  // Search/Filter for public athletes tab
  const [publicSelectedChampId, setPublicSelectedChampId] = useState<string>('');
  const [publicSearchQuery, setPublicSearchQuery] = useState<string>('');

  // Search/Filter for public brackets tab
  const [publicBracketChampId, setPublicBracketChampId] = useState<string>('');

  // Refresh state for Brackets & Fights
  const [isRefreshingBrackets, setIsRefreshingBrackets] = useState(false);
  const [refreshBracketsError, setRefreshBracketsError] = useState<string | null>(null);

  const handleRefreshBracketsData = async () => {
    if (isRefreshingBrackets) return;
    setIsRefreshingBrackets(true);
    setRefreshBracketsError(null);

    try {
      if (campAdminUser) {
        // REFRESH SEGURO DO ORGANIZADOR TERCEIRO:
        // 1. Atualiza campeonatos do organizador exclusivamente pela rota autenticada me/campeonatos
        await fetchOrganizerCampeonatos();

        // 2. Atualiza inscrições filtradas estritamente pelos campeonatos do organizador
        const response = await fetch('/api/data', {
          headers: getCampAdminAuthHeaders({
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
          }),
        });
        if (response.ok) {
          const data = await response.json();
          if (Array.isArray(data?.confrontoInscricoes)) {
            const currentOwnedIds = effectiveAdminChampIds;
            const updatedOwnedInscricoes = data.confrontoInscricoes.filter(
              (ins: any) => ins.campeonatoId && currentOwnedIds.has(String(ins.campeonatoId))
            );
            const othersInscricoes = (confrontoInscricoes || []).filter(
              (ins: any) => !ins.campeonatoId || !currentOwnedIds.has(String(ins.campeonatoId))
            );
            onUpdateInscricoes([...othersInscricoes, ...updatedOwnedInscricoes]);
          }
        }
      } else {
        // Administrador Geral: comportamento global padrão
        const response = await fetch('/api/data', {
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
          },
        });

        if (!response.ok) {
          throw new Error(`Servidor retornou status HTTP ${response.status}`);
        }

        const data = await response.json();

        if (data) {
          if (Array.isArray(data.confrontoCampeonatos)) {
            onUpdateCampeonatos(data.confrontoCampeonatos);
          }
          if (Array.isArray(data.confrontoInscricoes)) {
            onUpdateInscricoes(data.confrontoInscricoes);
          }
        }
      }
    } catch (err: any) {
      console.error('Erro ao atualizar chaves e confrontos:', err);
      setRefreshBracketsError('Não foi possível atualizar as chaves no momento. Tente novamente.');
      setTimeout(() => setRefreshBracketsError(null), 5000);
    } finally {
      setIsRefreshingBrackets(false);
    }
  };

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState<any[]>(() => {
    const saved = localStorage.getItem('arena_confronto_audit_logs');
    return saved ? JSON.parse(saved) : [
      { id: '1', action: 'Inicialização do Módulo', details: 'Módulo CAMPEONATOS / INSCRIÇÕES integrado com sucesso.', timestamp: new Date().toLocaleString('pt-BR') }
    ];
  });

  useEffect(() => {
    localStorage.setItem('arena_confronto_audit_logs', JSON.stringify(auditLogs));
  }, [auditLogs]);

  const addAuditLog = (action: string, details: string) => {
    const newLog = {
      id: Math.random().toString().slice(2, 8),
      action,
      details,
      timestamp: new Date().toLocaleString('pt-BR')
    };
    setAuditLogs(prev => [newLog, ...prev]);
  };

  // Check Maintenance on entry
  useEffect(() => {
    if (confrontoManutencao && !isAdmin) {
      setShowManutencaoModal(true);
    }
  }, [confrontoManutencao, isAdmin]);

  // Check registration limit or deadline
  const isChampClosed = (champ: any) => {
    if (!champ) return { closed: false, isPrep: false, reason: '', type: 'open' };
    
    // Check Status
    if (champ.status === 'Inscrições Encerradas' || champ.status === 'Encerrado') {
      return { closed: true, isPrep: false, reason: 'Este campeonato foi encerrado.', type: 'closed' };
    }
    if (champ.status === 'Em Preparação' || champ.status === 'Em preparação' || champ.status === 'Oculto') {
      return { closed: true, isPrep: true, reason: 'Em breve', type: 'prep' };
    }

    // Check maxInscritos
    if (champ.maxInscritos) {
      const confirmedCount = confrontoInscricoes.filter(
        r => r.campeonatoId === champ.id && r.status === 'Pagamento Confirmado'
      ).length;
      if (confirmedCount >= champ.maxInscritos) {
        return { closed: true, isPrep: false, reason: 'Limite máximo de vagas esgotado!', type: 'soldout' };
      }
    }

    // Check limitDate
    if (champ.limitDate) {
      try {
        const parts = champ.limitDate.split('/');
        if (parts.length === 3) {
          const limit = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]), 23, 59, 59);
          if (new Date() > limit) {
            return { closed: true, isPrep: false, reason: 'Prazo de inscrições esgotado!', type: 'expired' };
          }
        }
      } catch (e) {
        console.error(e);
      }
    }

    return { closed: false, isPrep: false, reason: '', type: 'open' };
  };

  const handleStartInscricao = (ch: any) => {
    if (confrontoManutencao && !isAdmin) {
      setShowManutencaoModal(true);
      return;
    }
    const check = isChampClosed(ch);
    if (check.closed) {
      alert(`Inscrições Indisponíveis: ${check.reason}`);
      return;
    }
    setSelectedChampionship(ch);
    
    const faixas = ch.allowedFaixas && ch.allowedFaixas.length > 0 ? ch.allowedFaixas : ['Branca'];
    const categories = ch.allowedCategories && ch.allowedCategories.length > 0 ? ch.allowedCategories : ['Adulto (18-29 anos)'];
    const pesos = ch.allowedPesos && ch.allowedPesos.length > 0 ? ch.allowedPesos : ['Pena (-64kg)'];
    const generos = ch.allowedGeneros && ch.allowedGeneros.length > 0 ? ch.allowedGeneros : ['Masculino'];
    
    setFormData({
      nome: '',
      cpf: '',
      dataNascimento: '',
      faixa: faixas[0],
      categoria: categories[0],
      peso: pesos[0],
      modalidade: ch.modalidades && ch.modalidades.length > 0 ? ch.modalidades[0] : 'Gi (Kimono)',
      genero: generos[0],
      academia: '',
      whatsapp: '',
    });

    setActiveTab('inscricao');
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: { [key: string]: string } = {};

    // Validate completeness
    if (!formData.nome.trim()) errors.nome = 'Nome completo é obrigatório.';
    if (!formData.academia.trim()) errors.academia = 'Academia/Equipe é obrigatória.';
    if (!formData.dataNascimento) errors.dataNascimento = 'Data de nascimento é obrigatória.';
    
    // Validate CPF
    if (!formData.cpf) {
      errors.cpf = 'CPF é obrigatório.';
    } else if (!validarCPF(formData.cpf)) {
      errors.cpf = 'CPF informado é inválido.';
    }

    // Validate Phone
    const cleanPhone = formData.whatsapp.replace(/\D/g, '');
    if (!formData.whatsapp) {
      errors.whatsapp = 'Telefone de contato é obrigatório.';
    } else if (cleanPhone.length < 10 || cleanPhone.length > 11) {
      errors.whatsapp = 'Telefone inválido (deve possuir DDD + número).';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      alert('Não foi possível concluir o cadastro. Verifique os erros no formulário.');
      return;
    }

    // [ACBJJ Oficial] Validação rigorosa dos documentos e regulamentos oficiais exigidos para campeonato
    if (!areAllChampDocsAccepted) {
      const missingTitles = missingChampDocs.map((d) => `• ${d.titulo}`).join('\n');
      alert(`Atenção: É obrigatório aceitar todos os documentos e regulamentos oficiais exigidos para a inscrição no campeonato:\n\n${missingTitles || 'Documentos oficiais pendentes de aceite.'}`);
      return;
    }

    setFormErrors({});

    // Dynamic Pix Verification before finalizing
    const champPixKey = resolvePixKeyForRegistration({ campeonatoId: selectedChampionship.id });
    if (!champPixKey) {
      alert('Erro: O sistema de pagamentos Pix deste campeonato está temporariamente indisponível. Por favor, avise a administração ou organização do evento.');
      return;
    }

    // Duplicate check for same athlete + championship
    const cleanFormCpf = formData.cpf.replace(/\D/g, '');
    const isDuplicate = confrontoInscricoes.some(r => {
      if (r.campeonatoId !== selectedChampionship.id) return false;
      const rCpf = (r.cpf || '').replace(/\D/g, '');
      if (cleanFormCpf && rCpf && cleanFormCpf === rCpf && cleanFormCpf.length === 11) return true;
      return false;
    });

    if (isDuplicate) {
      alert('Atenção: Já existe uma inscrição cadastrada com este CPF para este campeonato.');
      return;
    }

    const finalPrice = appliedCoupon ? selectedChampionship.price * (1 - appliedCoupon.discount / 100) : selectedChampionship.price;
    const transactionId = `tx_${Math.random().toString(36).substring(2, 11).toUpperCase()}`;
    const newReg = {
      id: `reg-${Date.now()}`,
      campeonatoId: selectedChampionship.id,
      campeonatoTitulo: selectedChampionship.title,
      valor: finalPrice,
      cupomAplicado: appliedCoupon ? appliedCoupon.code : '',
      descontoAplicado: appliedCoupon ? `${appliedCoupon.discount}%` : '',
      ...formData,
      status: 'Pendente de Pagamento',
      dataInscricao: new Date().toLocaleString('pt-BR'),
      transactionId,
    };

    try {
      const res = await fetch('/api/cloudsql/inscricoes/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          inscricao: {
            id: newReg.id,
            campeonatoId: newReg.campeonatoId,
            atletaNome: newReg.nome,
            cpf: newReg.cpf,
            categoria: newReg.categoria,
            statusPagamento: newReg.status,
            ...newReg
          }
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Erro ao salvar inscrição no servidor');
      }

      // [ACBJJ Oficial] Registro formal e auditável de aceite de todos os documentos oficiais exigidos para campeonato
      if (onRegisterAcceptance && requiredChampDocs.length > 0) {
        const dev = typeof navigator !== 'undefined' ? (navigator.userAgent || 'Web') : 'Web';
        const athleteIdentId = currentUser?.id || `atleta_${String(formData.cpf || '').replace(/\D/g, '') || newReg.id}`;

        await Promise.allSettled(
          requiredChampDocs.map((doc) =>
            Promise.resolve(
              onRegisterAcceptance({
                subjectUserId: athleteIdentId,
                usuarioId: athleteIdentId,
                usuarioNome: formData.nome,
                usuarioCpf: formData.cpf,
                documentoId: doc.id,
                documentoTitulo: doc.id === 'doc_regulamento_campeonato'
                  ? `Regulamento Oficial do Campeonato - ${selectedChampionship.title}`
                  : doc.titulo,
                versao: doc.versao,
                dataHora: new Date().toISOString(),
                ip: 'Inscrição Web',
                dispositivo: dev,
                navegador: dev,
                hashAssinatura: doc.hashSHA256 || '',
                origem: 'campeonato',
                termoAceito: true,
              })
            ).catch((err) => {
              console.warn(`[Campeonato] Aceite do documento ${doc.id} registrado com observação:`, err?.message || err);
            })
          )
        );
      }

      const updated = [...confrontoInscricoes, newReg];
      onUpdateInscricoes(updated);
      setCurrentRegistration(newReg);
      setShowPixQrCode(false);
      addAuditLog('Nova Inscrição', `Inscrição criada para ${formData.nome} (CPF: ${formData.cpf}) no campeonato ${selectedChampionship.title}. Valor: R$ ${finalPrice.toFixed(2)}. Status: Pendente`);
      
      // Reset form & coupon states
      setFormData({
        nome: '',
        cpf: '',
        dataNascimento: '',
        faixa: 'Branca',
        categoria: 'Adulto (18-29 anos)',
        peso: 'Pena (-64kg)',
        modalidade: 'Gi',
        genero: 'Masculino',
        academia: '',
        whatsapp: '',
      });
      setAcceptedDocIds({});
      
      setAppliedCouponCode('');
      setAppliedCoupon(null);
      setCouponErrorMessage('');
      setCouponSuccessMessage('');
      
      setActiveTab('status');
    } catch (err: any) {
      alert(`Erro ao salvar inscrição: ${err?.message || err}`);
    }
  };

  const handlePaymentIntent = async (
    reg: any,
    method: 'chave_pix' | 'copia_e_cola' | 'qr_code' | 'confirmacao_manual'
  ) => {
    if (!reg?.id || !reg?.cpf || reg.status === 'Pagamento Confirmado') {
      return reg || null;
    }

    try {
      const res = await fetch('/api/cloudsql/inscricoes/payment-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: reg.id,
          cpf: reg.cpf,
          method,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.inscricao) {
        throw new Error(payload?.error || 'Não foi possível registrar a intenção de pagamento.');
      }

      const updatedReg = payload.inscricao;

      onUpdateInscricoes(
        (confrontoInscricoes || []).map((item) => String(item.id) === String(reg.id) ? updatedReg : item)
      );

      if (currentRegistration && String(currentRegistration.id) === String(reg.id)) {
        setCurrentRegistration(updatedReg);
      }

      if (foundInscricoes) {
        setFoundInscricoes(
          foundInscricoes.map((item) => String(item.id) === String(reg.id) ? updatedReg : item)
        );
      }

      return updatedReg;
    } catch (err) {
      console.warn('[OConfronto] Falha ao registrar intenção de pagamento:', err);
      return null;
    }
  };

  const handleMarkAsPaid = async (regId: string) => {
    const reg =
      confrontoInscricoes.find(r => String(r.id) === String(regId)) ||
      (foundInscricoes || []).find(r => String(r.id) === String(regId)) ||
      (currentRegistration && String(currentRegistration.id) === String(regId) ? currentRegistration : null);

    if (!reg) return;

    const updatedReg = await handlePaymentIntent(reg, 'confirmacao_manual');
    if (updatedReg) {
      addAuditLog(
        'Comprovante Enviado',
        `Competidor informou pagamento para a inscrição ${regId} (${reg.nome || reg.atletaNome}). Status: Em Análise.`
      );
      alert('Informação de pagamento enviada com sucesso! O organizador terá até 24 horas para verificar o pagamento.');
    } else {
      alert('Não foi possível registrar a informação de pagamento. Tente novamente.');
    }
  };

  const handleSearchCpf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchCpf) return;

    const digitsOnly = searchCpf.replace(/\D/g, '');
    if (digitsOnly.length !== 11) {
      alert('Por favor, informe um CPF completo e válido com 11 dígitos para consultar.');
      return;
    }

    try {
      // Não usar confrontoInscricoes para esta consulta: para visitantes, /api/data
      // sanitiza CPF por segurança e, portanto, o CPF não existe mais no estado
      // público usado pela tela. A consulta de status deve buscar diretamente
      // a inscrição no banco pelo CPF, inclusive quando o pagamento está pendente.
      const response = await fetch(`/api/cloudsql/inscricoes?cpf=${encodeURIComponent(digitsOnly)}`, {
        method: 'GET',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Não foi possível consultar a inscrição.');
      }

      const results = Array.isArray(payload?.inscricoes) ? payload.inscricoes : [];
      setFoundInscricoes(results);

      if (results.length === 0) {
        addAuditLog('Busca CPF (Sem Resultados)', `Tentativa de busca pelo CPF: ${digitsOnly}`);
      } else {
        addAuditLog('Busca CPF', `Busca pelo CPF: ${digitsOnly} retornou ${results.length} inscrição(ões).`);
      }
    } catch (err: any) {
      console.error('[OConfronto] Erro ao consultar inscrição por CPF:', err);
      setFoundInscricoes([]);
      addAuditLog('Busca CPF (Erro)', `Erro ao consultar o CPF: ${digitsOnly}`);
      alert(err?.message || 'Não foi possível consultar sua inscrição. Tente novamente.');
    }
  };

  const handleAdminApprove = async (regId: string) => {
    const reg = confrontoInscricoes.find(r => String(r.id) === String(regId));
    if (!reg) return;

    try {
      const res = await fetch(
        `/api/cloudsql/inscricoes/${encodeURIComponent(regId)}/approve-payment`,
        {
          method: 'POST',
          headers: getAuthHeaders(),
        }
      );

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.inscricao) {
        throw new Error(payload?.error || 'Erro ao aprovar pagamento');
      }

      const updatedReg = payload.inscricao;
      const updated = confrontoInscricoes.map(r => String(r.id) === String(regId) ? updatedReg : r);
      onUpdateInscricoes(updated);

      if (currentRegistration && String(currentRegistration.id) === String(regId)) {
        setCurrentRegistration(updatedReg);
      }

      if (foundInscricoes) {
        setFoundInscricoes(foundInscricoes.map(r => String(r.id) === String(regId) ? updatedReg : r));
      }

      addAuditLog(
        'Aprovação de Pagamento',
        `Administrador aprovou o pagamento da inscrição ${regId} (${reg.nome || reg.atletaNome}).`
      );
      alert('Inscrição confirmada e aprovada com sucesso!');
    } catch (err: any) {
      alert(`Erro ao aprovar inscrição: ${err?.message || err}`);
    }
  };

  // Deletion protective timer state: maps regId -> countdown number (seconds remaining)
  const [deletingRegs, setDeletingRegs] = useState<{ [id: string]: number }>({});
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const deletionIntervalsRef = useRef<{ [id: string]: any }>({});

  // Clean up deletion intervals on unmount
  useEffect(() => {
    return () => {
      Object.values(deletionIntervalsRef.current).forEach(clearInterval);
    };
  }, []);

  const startDeletionCountdown = (regId: string) => {
    // If already has an interval, do nothing
    if (deletionIntervalsRef.current[regId]) return;

    setDeletingRegs(prev => ({ ...prev, [regId]: 10 }));

    const interval = setInterval(() => {
      setDeletingRegs(prev => {
        const currentSeconds = prev[regId];
        if (currentSeconds === undefined) return prev;
        if (currentSeconds <= 1) {
          clearInterval(deletionIntervalsRef.current[regId]);
          delete deletionIntervalsRef.current[regId];
          return { ...prev, [regId]: 0 }; // Stays at 0, indicating countdown finished!
        }
        return { ...prev, [regId]: currentSeconds - 1 };
      });
    }, 1000);

    deletionIntervalsRef.current[regId] = interval;
  };

  const cancelDeletionCountdown = (regId: string) => {
    if (deletionIntervalsRef.current[regId]) {
      clearInterval(deletionIntervalsRef.current[regId]);
      delete deletionIntervalsRef.current[regId];
    }
    setDeletingRegs(prev => {
      const updated = { ...prev };
      delete updated[regId];
      return updated;
    });
  };

  const executeDeletion = async (regId: string) => {
    // Cancel any active interval
    if (deletionIntervalsRef.current[regId]) {
      clearInterval(deletionIntervalsRef.current[regId]);
      delete deletionIntervalsRef.current[regId];
    }
    setDeletingRegs(prev => {
      const updated = { ...prev };
      delete updated[regId];
      return updated;
    });

    try {
      const res = await fetch(`/api/cloudsql/inscricoes/${encodeURIComponent(regId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Erro ao excluir inscrição');
      }

      const reg = confrontoInscricoes.find(r => r.id === regId);
      const updated = confrontoInscricoes.filter(r => r.id !== regId);
      onUpdateInscricoes(updated);
      
      if (currentRegistration && currentRegistration.id === regId) {
        setCurrentRegistration(null);
      }
      if (foundInscricoes) {
        setFoundInscricoes(foundInscricoes.filter(r => r.id !== regId));
      }

      addAuditLog('Exclusão de Inscrição', `Administrador excluiu a inscrição ${regId} (${reg?.nome || reg?.atletaNome}) de status ${reg?.status}.`);
      alert('Inscrição excluída com sucesso!');
    } catch (err: any) {
      alert(`Erro ao excluir inscrição no banco: ${err?.message || err}`);
    }
  };

  const handleCopy = async (
    text: string,
    method: 'chave_pix' | 'copia_e_cola'
  ) => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setCopiedTxId(text);
      setTimeout(() => setCopiedTxId(null), 3000);
    } catch (err) {
      console.warn('[OConfronto] Não foi possível copiar para a área de transferência:', err);
    }

    if (currentRegistration) {
      await handlePaymentIntent(currentRegistration, method);
    }

    return copied;
  };

  // Filtered registrations for admin list (scoped to organizer championships)
  const filteredRegs = (effectiveAdminInscricoes || []).filter(r => {
    if (!r) return false;
    const searchLower = (adminSearch || '').toLowerCase();
    const matchesSearch = (r.nome ? r.nome.toLowerCase().includes(searchLower) : false) || 
                          (r.cpf ? r.cpf.includes(adminSearch) : false) || 
                          (r.academia ? r.academia.toLowerCase().includes(searchLower) : false);
    const matchesStatus = adminFilterStatus === 'todos' || r.status === adminFilterStatus;
    return matchesSearch && matchesStatus;
  });

  // Visible championships for public tabs (excluding hidden/Oculto)
  const visibleCampeonatos = (confrontoCampeonatos || []).filter(c => c && c.status !== 'Oculto');

  // Handle dynamic championship change inside a bracket
  const handleUpdateChampionshipFromBracket = async (updatedChamp: any) => {
    try {
      const payload = {
        id: updatedChamp.id,
        nome: updatedChamp.title || updatedChamp.nome,
        data: updatedChamp.date || updatedChamp.data,
        local: updatedChamp.location || updatedChamp.local,
        status: updatedChamp.status || 'aberto',
        bannerUrl: updatedChamp.banner || updatedChamp.bannerUrl,
        ...updatedChamp
      };
      await fetch('/api/cloudsql/campeonatos/save', {
        method: 'POST',
        headers: campAdminUser ? getCampAdminAuthHeaders() : getAuthHeaders(),
        body: JSON.stringify({ campeonato: payload })
      });
      if (campAdminUser) {
        const updatedList = effectiveAdminCampeonatos.map(c => c.id === updatedChamp.id ? updatedChamp : c);
        handleUpdateAdminCampeonatos(updatedList);
      } else {
        const updated = confrontoCampeonatos.map(c => c.id === updatedChamp.id ? updatedChamp : c);
        onUpdateCampeonatos(updated);
      }
    } catch (err) {
      console.error('Error saving championship from bracket:', err);
    }
  };

  // Initial selected public champ
  useEffect(() => {
    if (visibleCampeonatos.length > 0) {
      if (!publicSelectedChampId || !visibleCampeonatos.some(c => c.id === publicSelectedChampId)) {
        setPublicSelectedChampId(visibleCampeonatos[0].id);
      }
      if (!publicBracketChampId || !visibleCampeonatos.some(c => c.id === publicBracketChampId)) {
        setPublicBracketChampId(visibleCampeonatos[0].id);
      }
    } else {
      setPublicSelectedChampId('');
      setPublicBracketChampId('');
    }
  }, [confrontoCampeonatos]);

  // Garante que para Organizador Terceiro autenticado, o chaveamento administrativo selecione exclusivamente seus eventos
  useEffect(() => {
    if (campAdminUser && effectiveAdminCampeonatos.length > 0) {
      if (!publicBracketChampId || !effectiveAdminCampeonatos.some(c => c.id === publicBracketChampId)) {
        setPublicBracketChampId(effectiveAdminCampeonatos[0].id);
      }
    }
  }, [campAdminUser, effectiveAdminCampeonatos, publicBracketChampId]);

  // Confirmed athletes list
  const publicConfirmedAthletes = (confrontoInscricoes || []).filter(
    r => r && r.campeonatoId === publicSelectedChampId &&
    r.status === 'Pagamento Confirmado' &&
    visibleCampeonatos.some(c => c && c.id === r.campeonatoId) &&
    (publicSearchQuery === '' || 
      (r.nome ? r.nome.toLowerCase().includes(publicSearchQuery.toLowerCase()) : false) || 
      (r.academia ? r.academia.toLowerCase().includes(publicSearchQuery.toLowerCase()) : false))
  );

  const bracketActiveChamp = visibleCampeonatos.find(c => c.id === publicBracketChampId);
  const adminBracketActiveChamp = (effectiveAdminCampeonatos || []).find(c => c.id === publicBracketChampId);

  return (
    <div className="bg-[#0c0c0c] min-h-screen text-neutral-100 flex flex-col font-sans pb-12">
      {/* HEADER */}
      <header className="bg-[#111] border-b border-neutral-900 sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 min-h-[4rem] flex flex-col md:flex-row md:items-center md:justify-between py-3 md:py-0 gap-3 md:gap-0">
          <div className="flex items-center justify-between w-full md:w-auto">
            <button 
              onClick={onBack}
              className="flex items-center gap-1.5 text-[10px] sm:text-xs font-black uppercase text-neutral-400 hover:text-white bg-neutral-950/60 border border-neutral-850 py-1.5 px-3 sm:py-2 sm:px-4 rounded-xl transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar</span>
            </button>

            {isAdmin ? (
              <button
                onClick={() => {
                  setAdminSubTab('inscricoes');
                  setActiveTab(activeTab === 'admin' ? 'home' : 'admin');
                }}
                className={`md:hidden text-[10px] font-black uppercase py-1.5 px-3 border rounded-xl transition cursor-pointer ${
                  activeTab === 'admin' 
                    ? 'bg-orange-500 text-white border-transparent shadow-lg shadow-orange-500/15' 
                    : 'bg-neutral-950 border-neutral-850 text-neutral-300 hover:text-white'
                }`}
              >
                Painel Admin
              </button>
            ) : campAdminUser ? (
              <div className="md:hidden flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setAdminSubTab('campeonatos');
                    setActiveTab(activeTab === 'admin' ? 'home' : 'admin');
                  }}
                  className={`text-[10px] font-black uppercase py-1.5 px-2.5 border rounded-xl transition cursor-pointer flex items-center gap-1 ${
                    activeTab === 'admin'
                      ? 'bg-orange-500 text-white border-transparent shadow-lg shadow-orange-500/15'
                      : 'bg-neutral-950 border-orange-500/40 text-orange-400 hover:text-white'
                  }`}
                >
                  <Trophy className="w-3 h-3" />
                  <span>Organizador</span>
                </button>
                <button
                  onClick={handleLogoutCampAdmin}
                  title="Sair do painel"
                  className="p-1.5 bg-neutral-950 text-neutral-400 hover:text-red-400 border border-neutral-850 rounded-xl"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setAuthModalInitialMode('login');
                  setAuthModalOpen(true);
                }}
                className="md:hidden text-[10px] font-black uppercase py-1.5 px-2.5 border border-orange-500/30 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20 rounded-xl transition cursor-pointer flex items-center gap-1"
              >
                <Trophy className="w-3 h-3" />
                <span>Organizador</span>
              </button>
            )}
          </div>

          {/* Dynamic Theme Logo Fallback & Title */}
          <div className="flex items-center justify-center md:justify-start gap-2.5 mx-auto md:mx-0">
            <div 
              className={`w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl overflow-hidden shrink-0 p-0.5 shadow-md border transition-all duration-300 ${
                getModuleLogoContainerStyle(themeKey || 'orange')
              }`}
              style={themeKey && themeKey.startsWith('#') ? { backgroundColor: themeKey } : undefined}
            >
              {moduleLogoError ? (
                <Shield className={`w-4 h-4 sm:w-5 sm:h-5 ${isColorVeryLight(themeKey || 'orange') ? 'text-neutral-900' : 'text-white/90'}`} />
              ) : (
                <img 
                  src={getModuleLogoSrc(themeKey || 'orange')} 
                  alt="Logo" 
                  onError={() => setModuleLogoError(true)}
                  className="w-full h-full object-contain animate-fade-in" 
                />
              )}
            </div>
            <span className="text-[11px] sm:text-xs md:text-sm font-black tracking-wider sm:tracking-widest uppercase text-white font-sans whitespace-nowrap">
              CAMPEONATOS / INSCRIÇÕES
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setAdminSubTab('inscricoes');
                  setActiveTab(activeTab === 'admin' ? 'home' : 'admin');
                }}
                className={`text-[9px] sm:text-[10px] font-black uppercase py-1.5 px-2.5 sm:py-2 sm:px-3.5 border rounded-xl transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'admin' 
                    ? 'bg-orange-500 text-white border-transparent shadow-lg shadow-orange-500/15' 
                    : 'bg-neutral-950 border-neutral-850 text-neutral-300 hover:text-white'
                }`}
              >
                Painel Admin (Geral)
              </button>
            ) : campAdminUser ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAdminSubTab('campeonatos');
                    setActiveTab(activeTab === 'admin' ? 'home' : 'admin');
                  }}
                  className={`text-[9px] sm:text-[10px] font-black uppercase py-1.5 px-2.5 sm:py-2 sm:px-3.5 border rounded-xl transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === 'admin'
                      ? 'bg-orange-500 text-white border-transparent shadow-lg shadow-orange-500/15'
                      : 'bg-neutral-950 border-orange-500/40 text-orange-400 hover:text-white'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5 shrink-0" />
                  <span>Painel ({campAdminUser.nome.split(' ')[0]})</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogoutCampAdmin}
                  title="Sair da sessão do organizador"
                  className="p-1.5 sm:p-2 bg-neutral-950 hover:bg-red-500/10 text-neutral-400 hover:text-red-400 border border-neutral-850 hover:border-red-500/30 rounded-xl transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthModalInitialMode('login');
                  setAuthModalOpen(true);
                }}
                className="text-[9px] sm:text-[10px] font-black uppercase py-1.5 px-2.5 sm:py-2 sm:px-3.5 border border-orange-500/30 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20 rounded-xl transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shadow-sm"
              >
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span>Área do Organizador</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* SUB-MENU NAVIGATION FOR USERS */}
      {activeTab !== 'admin' && (
        <>
          {/* Desktop Navigation */}
          <div className="hidden md:block bg-[#141414]/40 border-b border-neutral-900 py-3">
            <div className="max-w-4xl mx-auto px-4 flex justify-start sm:justify-center items-center gap-2.5 overflow-x-auto">
              <button
                onClick={() => setActiveTab('home')}
                className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition shrink-0 cursor-pointer ${
                  activeTab === 'home' || activeTab === 'inscricao'
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'bg-neutral-950/40 text-neutral-400 hover:text-white'
                }`}
              >
                🏆 Campeonatos
              </button>
              <button
                onClick={() => setActiveTab('live')}
                className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition shrink-0 cursor-pointer ${
                  activeTab === 'live'
                    ? 'bg-red-600 text-white shadow-md'
                    : 'bg-neutral-950/40 text-neutral-400 hover:text-white'
                }`}
              >
                🔴 Transmissão ao Vivo {activePublicLiveStreams.length > 0 ? `(${activePublicLiveStreams.length})` : ''}
              </button>
              <button
                onClick={() => {
                  setFoundInscricoes(null);
                  setSearchCpf('');
                  setActiveTab('status');
                }}
                className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition shrink-0 cursor-pointer ${
                  activeTab === 'status'
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'bg-neutral-950/40 text-neutral-400 hover:text-white'
                }`}
              >
                🔍 Consultar Inscrição
              </button>
              <button
                onClick={() => setActiveTab('athletes')}
                className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition shrink-0 cursor-pointer ${
                  activeTab === 'athletes'
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'bg-neutral-950/40 text-neutral-400 hover:text-white'
                }`}
              >
                👥 Atletas Confirmados
              </button>
              <button
                onClick={() => setActiveTab('brackets')}
                className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition shrink-0 cursor-pointer ${
                  activeTab === 'brackets'
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'bg-neutral-950/40 text-neutral-400 hover:text-white'
                }`}
              >
                🥋 Chaves / Lutas
              </button>
            </div>
          </div>

          {/* Mobile/Tablet Navigation */}
          <div className="md:hidden sticky top-[64px] z-40 bg-[#0c0c0c] py-2 px-4 border-b border-neutral-900/40">
            <button
              onClick={() => setMobileConfrontoMenuOpen(true)}
              className="w-full bg-[#141414] border border-neutral-800 text-white font-bold py-3.5 px-4 rounded-2xl flex items-center justify-between shadow-lg active:scale-[0.98] transition cursor-pointer"
            >
              <Menu className="w-5 h-5 text-orange-500 shrink-0" />
              <span className="text-xs font-black uppercase tracking-wider text-center flex-1">
                {activeTab === 'home' || activeTab === 'inscricao' ? '🏆 Campeonatos' :
                 activeTab === 'live' ? '🔴 Transmissão ao Vivo' :
                 activeTab === 'status' ? '🔍 Consulta de Inscrições' :
                 activeTab === 'athletes' ? '👥 Atletas Confirmados' :
                 activeTab === 'brackets' ? '🥋 Chaves / Lutas' : 'Navegação'}
              </span>
              <div className="w-5 h-5" />
            </button>
          </div>

          {/* Mobile Fullscreen Overlay Menu */}
          {mobileConfrontoMenuOpen && createPortal(
            <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[9999] flex flex-col justify-start p-6 overflow-y-auto animate-fade-in text-left">
              <div className="flex items-center justify-between border-b border-neutral-900 pb-4 mb-6">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-orange-500" />
                  <span className="font-black text-white text-xs sm:text-sm tracking-widest uppercase font-sans">CAMPEONATOS / INSCRIÇÕES</span>
                </div>
                <button
                  onClick={() => setMobileConfrontoMenuOpen(false)}
                  className="py-1.5 px-3 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-[10px] font-black uppercase tracking-wider rounded-xl transition text-orange-500 cursor-pointer"
                >
                  Sair
                </button>
              </div>

              {/* Grid of 4 blocks, 2 columns / 2 rows */}
              <div className="grid grid-cols-2 gap-3 max-w-lg mx-auto w-full pt-4 pb-12">
                {[
                  { id: 'home', label: 'Campeonatos', icon: Trophy },
                  { id: 'live', label: 'Transmissão ao Vivo', icon: Radio },
                  { id: 'status', label: 'Consulta de Inscrições', icon: Search, onClickExtra: () => { setFoundInscricoes(null); setSearchCpf(''); } },
                  { id: 'athletes', label: 'Atletas Confirmados', icon: Users },
                  { id: 'brackets', label: 'Chaves de Lutas', icon: Layers },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id || (item.id === 'home' && activeTab === 'inscricao');
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (item.onClickExtra) item.onClickExtra();
                        setActiveTab(item.id as any);
                        setMobileConfrontoMenuOpen(false);
                      }}
                      className={`flex flex-col items-center justify-center p-5 rounded-2xl border transition-all text-center gap-2.5 group active:scale-95 cursor-pointer ${
                        active
                          ? 'bg-gradient-to-br from-orange-500 to-red-600 border-transparent text-white shadow-lg shadow-orange-500/25'
                          : 'bg-neutral-900/40 border-neutral-850 hover:border-neutral-750 text-neutral-300 hover:text-white hover:bg-neutral-900'
                      }`}
                    >
                      <div className={`p-3 rounded-xl transition ${active ? 'bg-white/10' : 'bg-[#1a1a1a] group-hover:bg-[#222]'}`}>
                        <Icon className="w-5 h-5 text-orange-500 group-hover:scale-110 transition-transform" />
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Botão Área do Organizador no Menu Mobile */}
              <div className="max-w-lg mx-auto w-full pt-1 pb-6">
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAdminSubTab('inscricoes');
                      setActiveTab('admin');
                      setMobileConfrontoMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-center gap-2 p-3.5 bg-neutral-900 border border-neutral-800 text-white font-bold text-xs uppercase tracking-wider rounded-2xl transition hover:border-orange-500/40 cursor-pointer shadow-md"
                  >
                    <Trophy className="w-4 h-4 text-orange-500" />
                    <span>Painel Admin Geral</span>
                  </button>
                ) : campAdminUser ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAdminSubTab('campeonatos');
                        setActiveTab('admin');
                        setMobileConfrontoMenuOpen(false);
                      }}
                      className="flex-1 flex items-center justify-center gap-2 p-3.5 bg-gradient-to-r from-orange-500 to-red-600 text-white font-black text-xs uppercase tracking-wider rounded-2xl transition shadow-lg cursor-pointer"
                    >
                      <Trophy className="w-4 h-4" />
                      <span>Painel do Organizador ({campAdminUser.nome.split(' ')[0]})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileConfrontoMenuOpen(false);
                        handleLogoutCampAdmin();
                      }}
                      title="Sair"
                      className="p-3.5 bg-neutral-900 border border-neutral-800 text-red-400 rounded-2xl hover:bg-red-500/10 transition cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileConfrontoMenuOpen(false);
                      setAuthModalInitialMode('login');
                      setAuthModalOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 p-3.5 bg-orange-500/10 border border-orange-500/30 hover:bg-orange-500/20 text-orange-400 hover:text-white font-black text-xs uppercase tracking-wider rounded-2xl transition cursor-pointer shadow-md"
                  >
                    <Trophy className="w-4 h-4 text-orange-500" />
                    <span>Área do Organizador (Login / Cadastro)</span>
                  </button>
                )}
              </div>
            </div>,
            document.body
          )}
        </>
      )}

      {/* BODY CONTAINER */}
      <main className={`flex-1 mx-auto px-2 sm:px-4 py-6 sm:py-8 w-full ${activeTab === 'admin' ? 'max-w-6xl' : 'max-w-4xl'}`}>
        <AnimatePresence mode="wait">
          
          {/* TAB: HOME / CHAMPIONSHIPS */}
          {activeTab === 'home' && (
            <motion.div 
              key="home"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-8 text-left"
            >
              {/* CAMPEONATO COMPARTILHADO / LINK EXCLUSIVO */}
              {sharedTargetId ? (
                (() => {
                  const sharedChamp = findChampionshipByUrlKey(sharedTargetId, confrontoCampeonatos);

                  if (sharedChamp) {
                    const limitStatus = isChampClosed(sharedChamp);
                    const linkedStream = liveStreamsSnapshot.find((s) => {
                      const matchesChamp = String(s.campeonatoId) === String(sharedChamp.id);
                      const activeStatus = s.status === 'agendada' || s.status === 'ao_vivo' || s.status === 'pausada';
                      return s.isCampeonato && matchesChamp && activeStatus;
                    });

                    return (
                      <div className="bg-[#141414] border-2 border-orange-500/50 rounded-3xl overflow-hidden shadow-2xl space-y-0 relative animate-scale-up">
                        {/* Header superior do destaque compartilhado */}
                        <div className="bg-gradient-to-r from-orange-500/20 via-orange-600/10 to-transparent p-4 sm:p-5 border-b border-orange-500/20 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-ping" />
                            <span className="text-xs sm:text-sm font-black uppercase text-orange-400 tracking-wider">
                              🏆 Link Oficial do Campeonato • Acesso Direto
                            </span>
                          </div>
                          <button
                            onClick={() => {
                              setSharedTargetId(null);
                              if (onClearSharedCampeonatoId) onClearSharedCampeonatoId();
                              try {
                                if (window.location.pathname.startsWith('/campeonato/')) {
                                  window.history.replaceState({}, '', '/');
                                }
                              } catch (e) {}
                            }}
                            className="text-xs text-neutral-400 hover:text-white transition underline cursor-pointer flex items-center gap-1.5"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Ver todos os campeonatos</span>
                          </button>
                        </div>

                        <div className="p-5 sm:p-8 space-y-6">
                          {/* Banner e Título */}
                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                            <div className="lg:col-span-5 space-y-2">
                              <div className="relative rounded-2xl overflow-hidden border border-neutral-800 shadow-xl bg-neutral-950 aspect-video sm:aspect-[16/10]">
                                <img
                                  src={sharedChamp.banner || '/jiujitsu.png'}
                                  alt={sharedChamp.title}
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = '/jiujitsu.png';
                                  }}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex justify-end">
                                <span className={`text-[10px] uppercase font-black tracking-wider py-1.5 px-3 rounded-lg text-white shadow-md ${
                                  limitStatus.type === 'prep'
                                    ? 'bg-orange-500'
                                    : limitStatus.type !== 'open'
                                    ? 'bg-red-600'
                                    : 'bg-emerald-600'
                                }`}>
                                  {limitStatus.type === 'prep'
                                    ? 'Em Preparação'
                                    : limitStatus.type === 'soldout'
                                    ? 'Vagas Esgotadas'
                                    : limitStatus.type === 'expired'
                                    ? 'Prazo Encerrado'
                                    : limitStatus.type === 'closed'
                                    ? 'Inscrições Encerradas'
                                    : 'Inscrições Abertas'}
                                </span>
                              </div>
                            </div>

                            <div className="lg:col-span-7 space-y-4">
                              <div className="space-y-1.5">
                                <h2 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-wide leading-tight">
                                  {sharedChamp.title}
                                </h2>
                                {sharedChamp.subtitle && (
                                  <p className="text-sm font-bold text-orange-500">{sharedChamp.subtitle}</p>
                                )}
                              </div>

                              {/* Grid de detalhes do evento */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-neutral-300">
                                <div className="p-3 bg-neutral-900/80 border border-neutral-850 rounded-xl space-y-1">
                                  <span className="text-[10px] uppercase font-bold text-neutral-500 block">📅 Data e Horário</span>
                                  <span className="font-semibold text-white block">{sharedChamp.date} às {sharedChamp.horario}</span>
                                </div>
                                <div className="p-3 bg-neutral-900/80 border border-neutral-850 rounded-xl space-y-1">
                                  <span className="text-[10px] uppercase font-bold text-neutral-500 block">📍 Local e Cidade</span>
                                  <span className="font-semibold text-white block truncate">{sharedChamp.location} - {sharedChamp.city}</span>
                                </div>
                                <div className="p-3 bg-neutral-900/80 border border-neutral-850 rounded-xl space-y-1">
                                  <span className="text-[10px] uppercase font-bold text-neutral-500 block">🥋 Modalidades</span>
                                  <span className="font-semibold text-white block truncate">{sharedChamp.modalidades?.join(', ') || 'Gi, No-Gi'}</span>
                                </div>
                                <div className="p-3 bg-neutral-900/80 border border-neutral-850 rounded-xl space-y-1">
                                  <span className="text-[10px] uppercase font-bold text-neutral-500 block">📊 Disputa</span>
                                  <span className="font-semibold text-white block truncate">{sharedChamp.disputa}</span>
                                </div>
                              </div>

                              {/* Transmissão ao vivo se ativa */}
                              {linkedStream && (linkedStream.status === 'ao_vivo' || linkedStream.status === 'pausada') && (
                                <button
                                  onClick={() => {
                                      if (linkedStream.tipoProvedor === 'estudio_arena') {
                                        window.open(`/?arenaLive=${encodeURIComponent(linkedStream.id)}`, '_blank', 'noopener,noreferrer');
                                        return;
                                      }
                                      const url = linkedStream.meetUrl?.trim() || linkedStream.streamUrl?.trim();
                                      if (url && url.length > 5) {
                                        window.open(/^https?:\/\//i.test(url) ? url : `https://${url}`, '_blank', 'noopener,noreferrer');
                                      } else {
                                        alert('A transmissão ao vivo ainda não foi iniciada pelo organizador.');
                                      }
                                    }}
                                  className="w-full bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white font-extrabold text-xs py-2.5 px-4 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-red-600/25 cursor-pointer animate-pulse"
                                >
                                  <Radio className="w-4 h-4 text-white" />
                                  <span>ASSISTIR TRANSMISSÃO AO VIVO</span>
                                </button>
                              )}

                              {/* Preço e Botões de Ação Imediata */}
                              <div className="pt-4 border-t border-neutral-850 flex flex-wrap items-center justify-between gap-4">
                                <div>
                                  <span className="text-[10px] text-neutral-400 block uppercase font-bold tracking-wider">Valor da Inscrição</span>
                                  <span className="text-2xl font-black text-orange-500">R$ {sharedChamp.price.toFixed(2).replace('.', ',')}</span>
                                </div>
                                <div className="flex items-center gap-2.5 flex-wrap">
                                  <button
                                    onClick={() => setPublicChampToShare(sharedChamp)}
                                    className="py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-750 text-neutral-200 hover:text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-md"
                                    title="Compartilhar este evento"
                                  >
                                    <Share2 className="w-4 h-4 text-orange-400" />
                                    <span>Compartilhar</span>
                                  </button>
                                  <button
                                    onClick={() => handleStartInscricao(sharedChamp)}
                                    disabled={limitStatus.type !== 'open'}
                                    className={`py-3 px-6 rounded-xl font-black text-xs uppercase tracking-wider transition flex items-center gap-2 shadow-lg cursor-pointer ${
                                      limitStatus.type === 'prep'
                                        ? 'bg-orange-500/10 border border-orange-500/20 text-orange-400 cursor-not-allowed'
                                        : limitStatus.type !== 'open'
                                        ? 'bg-neutral-850 text-neutral-500 cursor-not-allowed border border-neutral-800'
                                        : 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-orange-500/20 active:scale-95'
                                    }`}
                                  >
                                    <span>{limitStatus.type === 'prep' ? 'Em Preparação' : limitStatus.type !== 'open' ? 'Inscrições Encerradas' : 'Inscrever-se Agora'}</span>
                                    {limitStatus.type === 'open' && <ChevronRight className="w-4 h-4" />}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // Campeonato não localizado na lista
                  return (
                    <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-8 text-center space-y-4 max-w-md mx-auto shadow-2xl">
                      <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
                        <AlertTriangle className="w-7 h-7" />
                      </div>
                      <h3 className="text-base font-bold text-white uppercase tracking-wide">Campeonato Não Localizado</h3>
                      <p className="text-xs text-neutral-400">
                        O campeonato compartilhado pelo link não foi encontrado ou não está mais ativo na arena ACBJJ Pro.
                      </p>
                      <button
                        onClick={() => {
                          setSharedTargetId(null);
                          if (onClearSharedCampeonatoId) onClearSharedCampeonatoId();
                          try {
                            if (window.location.pathname.startsWith('/campeonato/')) {
                              window.history.replaceState({}, '', '/');
                            }
                          } catch (e) {}
                        }}
                        className="w-full py-3 bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer"
                      >
                        Ver Campeonatos Disponíveis
                      </button>
                    </div>
                  );
                })()
              ) : (
                <>
                  <div className="text-center md:text-left space-y-2">
                    <h2 className="text-2xl md:text-3xl font-black text-white tracking-wide uppercase">🏆 Grandes Confrontos</h2>
                    <p className="text-xs md:text-sm text-neutral-400">Escolha um dos campeonatos abaixo e garanta o seu lugar na arena oficial da ACBJJ Pro.</p>
                  </div>

                  {activePublicLiveStreams.length > 0 && (
                    <section className="space-y-3 rounded-2xl border border-red-500/30 bg-gradient-to-r from-red-950/40 to-neutral-950 p-4 sm:p-5 shadow-lg">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
                          <div>
                            <h3 className="text-sm font-black uppercase tracking-wide text-red-300">Transmissão ao vivo</h3>
                            <p className="mt-0.5 text-[10px] text-neutral-400">A Arena está transmitindo agora para todos os visitantes.</p>
                          </div>
                        </div>
                        <button type="button" onClick={() => setActiveTab('live')} className="rounded-lg border border-red-500/40 px-3 py-2 text-[10px] font-black uppercase text-red-200 hover:bg-red-500/10">
                          Abrir módulo ao vivo
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activePublicLiveStreams.slice(0, 2).map((stream) => (
                          <button key={stream.id} type="button" onClick={() => openLiveStream(stream)} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-950/90 p-3 text-left hover:border-red-500/50">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-white">{stream.titulo || 'Transmissão da Arena'}</p>
                              <p className="mt-1 text-[10px] text-neutral-400">{stream.professorNome || 'Arena do Competidor'} • {stream.status === 'pausada' ? 'Pausada' : 'Ao vivo agora'}</p>
                            </div>
                            <span className="shrink-0 rounded-lg bg-red-600 px-3 py-2 text-[10px] font-black text-white">VER</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Champ list */}
                  {confrontoCampeonatos.filter(c => c.status !== 'Oculto').length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {confrontoCampeonatos.filter(c => c.status !== 'Oculto').map((ch) => {
                        const limitStatus = isChampClosed(ch);
                        const linkedStream = liveStreamsSnapshot.find((s) => {
                          const matchesChamp = String(s.campeonatoId) === String(ch.id);
                          const activeStatus = s.status === 'agendada' || s.status === 'ao_vivo' || s.status === 'pausada';
                          return s.isCampeonato && matchesChamp && activeStatus;
                        });

                        return (
                          <div key={ch.id} className="bg-[#141414] rounded-3xl border border-neutral-850 overflow-hidden hover:border-neutral-700 transition duration-300 flex flex-col justify-between shadow-lg">
                            <div className="h-40 bg-cover bg-center relative bg-neutral-950" style={{ backgroundImage: `url('${ch.banner || 'https://images.unsplash.com/photo-1517649763962-0c623066013b?q=80&w=600&auto=format&fit=crop'}')` }}>
                              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                            </div>

                            <div className="px-6 pt-3 flex justify-end">
                              <span className={`text-[10px] uppercase font-black tracking-wider py-1.5 px-3 rounded-lg text-white shadow-md ${
                                limitStatus.type === 'prep'
                                  ? 'bg-orange-500'
                                  : limitStatus.type === 'soldout' || limitStatus.type === 'expired' || limitStatus.type === 'closed'
                                  ? 'bg-red-600'
                                  : 'bg-emerald-600'
                              }`}>
                                {limitStatus.type === 'prep'
                                  ? 'Em Preparação'
                                  : limitStatus.type === 'soldout'
                                  ? 'Vagas Esgotadas'
                                  : limitStatus.type === 'expired'
                                  ? 'Prazo Encerrado'
                                  : limitStatus.type === 'closed'
                                  ? 'Inscrições Encerradas'
                                  : 'Inscrições Abertas'}
                              </span>
                            </div>

                            <div className="p-6 pt-2 space-y-4 flex-1 flex flex-col justify-between">
                              <div className="space-y-2">
                                <h3 className="text-lg font-extrabold text-white leading-snug">{ch.title}</h3>
                                {ch.subtitle && <p className="text-xs text-orange-500 font-bold">{ch.subtitle}</p>}
                                <div className="text-xs text-neutral-400 space-y-1 pt-1.5">
                                  <div>📅 {ch.date} às {ch.horario}</div>
                                  <div>📍 {ch.location} - {ch.city}</div>
                                  <div>🥋 Modalidades: <strong className="text-white">{ch.modalidades?.join(', ') || 'Gi, No-Gi'}</strong></div>
                                  <div>📊 Disputa: <strong className="text-white">{ch.disputa}</strong></div>
                                </div>

                                {linkedStream && (linkedStream.status === 'ao_vivo' || linkedStream.status === 'pausada') && (
                                  <button
                                    onClick={() => {
                                      if (linkedStream.tipoProvedor === 'estudio_arena') {
                                        window.open(`/?arenaLive=${encodeURIComponent(linkedStream.id)}`, '_blank', 'noopener,noreferrer');
                                        return;
                                      }
                                      const url = linkedStream.meetUrl?.trim() || linkedStream.streamUrl?.trim();
                                      if (url && url.length > 5) {
                                        window.open(/^https?:\/\//i.test(url) ? url : `https://${url}`, '_blank', 'noopener,noreferrer');
                                      } else {
                                        alert('A transmissão ao vivo ainda não foi iniciada pelo organizador. Aguarde alguns instantes.');
                                      }
                                    }}
                                    className="w-full mt-3 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white font-extrabold text-xs py-2.5 px-4 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-red-600/25 cursor-pointer animate-pulse"
                                  >
                                    <Radio className="w-4 h-4 text-white" />
                                    <span>ASSISTIR AO VIVO</span>
                                  </button>
                                )}
                              </div>

                              <div className="pt-4 border-t border-neutral-900/60 flex items-center justify-between gap-2 mt-4">
                                <div>
                                  <span className="text-[10px] text-neutral-400 block uppercase font-bold tracking-wider">Inscrição</span>
                                  <span className="text-lg font-black text-orange-500">R$ {ch.price.toFixed(2).replace('.', ',')}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    onClick={() => setPublicChampToShare(ch)}
                                    className="p-2.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white rounded-xl transition cursor-pointer"
                                    title="Compartilhar Campeonato"
                                  >
                                    <Share2 className="w-4 h-4 text-orange-400" />
                                  </button>
                                  <button
                                    onClick={() => handleStartInscricao(ch)}
                                    disabled={limitStatus.type !== 'open'}
                                    className={`text-xs font-black uppercase py-3 px-6 rounded-xl transition cursor-pointer shadow-md ${
                                      limitStatus.type === 'prep'
                                        ? 'bg-orange-500/10 border border-orange-500/20 text-orange-400 cursor-not-allowed'
                                        : limitStatus.type !== 'open'
                                        ? 'bg-neutral-850 text-neutral-500 cursor-not-allowed border border-neutral-800'
                                        : 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-orange-500/10'
                                    }`}
                                  >
                                    {limitStatus.type === 'prep' ? 'Em Preparação' : limitStatus.type !== 'open' ? 'Inscrições Encerradas' : 'Inscrever-se'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-8 md:p-12 text-center space-y-5 shadow-2xl relative overflow-hidden my-4">
                      {/* Glowing background circles */}
                      <div className="absolute -top-24 -left-24 w-60 h-60 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
                      <div className="absolute -bottom-24 -right-24 w-60 h-60 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
                      
                      <div className="w-16 h-16 md:w-20 md:h-20 bg-gradient-to-br from-orange-500/20 to-red-600/20 border border-orange-500/30 rounded-3xl flex items-center justify-center mx-auto shadow-inner relative z-10">
                        <Trophy className="w-8 h-8 md:w-10 md:h-10 text-orange-500 animate-pulse" />
                      </div>

                      <div className="max-w-md mx-auto space-y-2 relative z-10">
                        <h3 className="text-lg md:text-xl font-black text-white uppercase tracking-wider">
                          Nenhum Campeonato Vigente no Momento
                        </h3>
                        <p className="text-xs md:text-sm text-neutral-400 leading-relaxed font-medium">
                          No momento não há nenhum campeonato ativo com inscrições abertas na arena da ACBJJ Pro.
                        </p>
                      </div>

                      <div className="inline-flex items-center gap-2 bg-neutral-900/80 border border-neutral-800 px-4 py-2.5 rounded-2xl text-[11px] font-extrabold text-orange-400 uppercase tracking-widest relative z-10 shadow-md">
                        <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-ping" />
                        Fique atento! Novas edições e confrontos serão divulgados em breve.
                      </div>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          )}

          {/* TAB: REGISTRATION FORM */}
          {activeTab === 'inscricao' && selectedChampionship && (
            <motion.div 
              key="inscricao"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-6 text-left"
            >
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setActiveTab('home')}
                  className="p-2 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-neutral-400 hover:text-white rounded-xl transition cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <h2 className="text-xl font-black text-white uppercase tracking-wider">Ficha de Inscrição</h2>
                  <p className="text-xs text-neutral-400">{selectedChampionship.title}</p>
                </div>
              </div>

              <form onSubmit={handleRegisterSubmit} className="bg-[#141414] border border-neutral-850 p-6 rounded-3xl space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  
                  {/* Nome Completo */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Nome Completo *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: CARLOS GRACIE FILHO"
                      value={formData.nome}
                      onChange={(e) => setFormData({ ...formData, nome: e.target.value.toUpperCase() })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition uppercase font-semibold"
                    />
                    {formErrors.nome && <span className="text-[10px] text-red-500 block font-semibold">{formErrors.nome}</span>}
                  </div>

                  {/* CPF */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">CPF do Competidor *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: 123.456.789-10"
                      value={formData.cpf}
                      onChange={(e) => setFormData({ ...formData, cpf: maskCPF(e.target.value) })}
                      maxLength={14}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition"
                    />
                    {formErrors.cpf && <span className="text-[10px] text-red-500 block font-semibold">{formErrors.cpf}</span>}
                  </div>

                  {/* Data de Nascimento */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Data de Nascimento *</label>
                    <input
                      type="date"
                      required
                      value={formData.dataNascimento}
                      onChange={(e) => setFormData({ ...formData, dataNascimento: e.target.value })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition cursor-pointer"
                    />
                    {formErrors.dataNascimento && <span className="text-[10px] text-red-500 block font-semibold">{formErrors.dataNascimento}</span>}
                  </div>

                  {/* WhatsApp */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">WhatsApp / Celular *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: (21) 9 9999-9999"
                      value={formData.whatsapp}
                      onChange={(e) => setFormData({ ...formData, whatsapp: formatWhatsApp(e.target.value) })}
                      maxLength={16}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition"
                    />
                    {formErrors.whatsapp && <span className="text-[10px] text-red-500 block font-semibold">{formErrors.whatsapp}</span>}
                  </div>

                  {/* Academia */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Academia / Equipe *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Alliance, Gracie Barra, etc."
                      value={formData.academia}
                      onChange={(e) => setFormData({ ...formData, academia: e.target.value })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition"
                    />
                    {formErrors.academia && <span className="text-[10px] text-red-500 block font-semibold">{formErrors.academia}</span>}
                  </div>

                  {/* Gênero */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Gênero</label>
                    <select
                      value={formData.genero}
                      onChange={(e) => setFormData({ ...formData, genero: e.target.value })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition cursor-pointer"
                    >
                      {(selectedChampionship.allowedGeneros && selectedChampionship.allowedGeneros.length > 0
                        ? selectedChampionship.allowedGeneros
                        : ['Masculino', 'Feminino']
                      ).map((gen) => (
                        <option key={gen} value={gen}>{gen}</option>
                      ))}
                    </select>
                  </div>

                  {/* Faixa */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Faixa (Graduação)</label>
                    <select
                      value={formData.faixa}
                      onChange={(e) => setFormData({ ...formData, faixa: e.target.value })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition cursor-pointer"
                    >
                      {(selectedChampionship.allowedFaixas && selectedChampionship.allowedFaixas.length > 0
                        ? selectedChampionship.allowedFaixas
                        : ["Branca", "Cinza", "Amarela", "Laranja", "Verde", "Azul", "Roxa", "Marrom", "Preta"]
                      ).map((faixa) => (
                        <option key={faixa} value={faixa}>{faixa}</option>
                      ))}
                    </select>
                  </div>

                  {/* Categoria de Idade */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Categoria de Idade</label>
                    <select
                      value={formData.categoria}
                      onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition cursor-pointer"
                    >
                      {(selectedChampionship.allowedCategories && selectedChampionship.allowedCategories.length > 0
                        ? selectedChampionship.allowedCategories
                        : [
                            "Mirim (6-7 anos)",
                            "Infantil (8-9 anos)",
                            "Infanto-Juvenil (10-14 anos)",
                            "Juvenil (15-17 anos)",
                            "Adulto (18-29 anos)",
                            "Master 1 (30-35 anos)",
                            "Master 2 (Acima de 36)"
                          ]
                      ).map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  {/* Peso Limite */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Peso Limite</label>
                    <select
                      value={formData.peso}
                      onChange={(e) => setFormData({ ...formData, peso: e.target.value })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition cursor-pointer"
                    >
                      {(selectedChampionship.allowedPesos && selectedChampionship.allowedPesos.length > 0
                        ? selectedChampionship.allowedPesos
                        : [
                            "Pena (-64kg)",
                            "Leve (-70kg)",
                            "Médio (-76kg)",
                            "Meio-Pesado (-82.3kg)",
                            "Pesado (-88.3kg)",
                            "Super-Pesado (-94.3kg)",
                            "Pesadíssimo (+94.3kg)",
                            "Absoluto"
                          ]
                      ).map((peso) => (
                        <option key={peso} value={peso}>{peso}</option>
                      ))}
                    </select>
                  </div>

                  {/* Modalidade */}
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider">Modalidade *</label>
                    <select
                      value={formData.modalidade || ''}
                      onChange={(e) => setFormData({ ...formData, modalidade: e.target.value })}
                      className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition cursor-pointer"
                    >
                      {(selectedChampionship.modalidades && selectedChampionship.modalidades.length > 0
                        ? selectedChampionship.modalidades
                        : ['Gi (Kimono)', 'No-Gi']
                      ).map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Promo Coupon Section */}
                <div className="bg-[#1c1c1c]/50 p-5 rounded-2xl border border-neutral-850 space-y-3">
                  <span className="text-[10px] uppercase font-black text-orange-500 tracking-wider block font-sans">Cupom Promocional</span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Insira o cupom de desconto (Ex: CONFRONTO20)"
                      value={appliedCouponCode}
                      onChange={(e) => {
                        setAppliedCouponCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                        setCouponErrorMessage('');
                        setCouponSuccessMessage('');
                      }}
                      className="flex-1 bg-[#0c0c0c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition uppercase"
                      disabled={!!appliedCoupon}
                    />
                    {appliedCoupon ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setAppliedCouponCode('');
                          setCouponSuccessMessage('');
                          setCouponErrorMessage('');
                        }}
                        className="px-4 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-xl py-3 transition cursor-pointer shrink-0"
                      >
                        Remover Cupom
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const codeClean = appliedCouponCode.trim().toUpperCase();
                          if (!codeClean) return;
                          
                          // Busca os cupons válidos do organizador responsável pelo campeonato (ou cupons gerais)
                          const champOwnerId = selectedChampionship?.campeonatoAdminId;
                          let availableCupons = cupons;
                          if (champOwnerId) {
                            try {
                              const rawOwner = localStorage.getItem(`arena_campadmin_cupons_${champOwnerId}`);
                              if (rawOwner) {
                                availableCupons = JSON.parse(rawOwner);
                              }
                            } catch (e) {
                              console.error(e);
                            }
                          }

                          const found = availableCupons.find(c => c.code === codeClean);
                          if (!found) {
                            setCouponErrorMessage('Cupom inválido ou inexistente.');
                            setCouponSuccessMessage('');
                          } else if (!found.active) {
                            setCouponErrorMessage('Este cupom está inativo no momento.');
                            setCouponSuccessMessage('');
                          } else {
                            setAppliedCoupon({ code: found.code, discount: found.discount });
                            setCouponSuccessMessage(`Cupom "${found.code}" aplicado! ${found.discount}% de desconto.`);
                            setCouponErrorMessage('');
                          }
                        }}
                        className="px-5 bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs rounded-xl py-3 transition cursor-pointer shrink-0"
                      >
                        Aplicar
                      </button>
                    )}
                  </div>
                  {couponErrorMessage && (
                    <p className="text-[10px] text-red-500 font-bold block mt-1">❌ {couponErrorMessage}</p>
                  )}
                  {couponSuccessMessage && (
                    <p className="text-[10px] text-emerald-400 font-bold block mt-1">✅ {couponSuccessMessage}</p>
                  )}
                </div>

                <div className="p-4 bg-gradient-to-r from-orange-950/50 via-amber-950/40 to-orange-950/50 border-2 border-orange-500/70 shadow-lg shadow-orange-500/20 rounded-2xl flex items-start gap-3 animate-pulse">
                  <AlertTriangle className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="text-orange-400 text-xs font-black uppercase tracking-wide block">Regras importantes</span>
                    <p className="text-[10px] sm:text-xs text-neutral-200 font-medium leading-relaxed">
                      A pesagem ocorrerá no dia do evento. Caso o atleta não bata o peso da categoria inscrita, será imediatamente desclassificado sem direito a reembolso. Confira seus dados antes de enviar.
                    </p>
                  </div>
                </div>

                {/* [ACBJJ OFICIAL] BLOCO DE TERMOS E REGULAMENTOS OFICIAIS DO CAMPEONATO */}
                <div className="space-y-3 pt-3 border-t border-neutral-850 text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-orange-400 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5" />
                      Documentos e Regulamentos Oficiais do Campeonato *
                    </span>
                    <span className="text-[10px] text-neutral-400">
                      {requiredChampDocs.filter((d) => isDocAlreadyAccepted(d) || acceptedDocIds[d.id]).length} de {requiredChampDocs.length} aceitos
                    </span>
                  </div>

                  {/* MASTER ACEITE UNIFICADO */}
                  <div className="p-3.5 bg-orange-950/20 border-2 border-orange-500/40 hover:border-orange-500/70 rounded-2xl flex items-start gap-3 transition">
                    <input
                      type="checkbox"
                      id="chk-master-champ-docs"
                      checked={isMasterDocsChecked}
                      onChange={(e) => toggleAcceptAllChampDocs(e.target.checked)}
                      className="mt-1 w-4.5 h-4.5 accent-orange-500 rounded cursor-pointer shrink-0"
                    />
                    <label htmlFor="chk-master-champ-docs" className="cursor-pointer text-xs select-none">
                      <span className="font-extrabold text-white block">
                        Aceite Unificado de Todos os Termos e Regulamentos Oficiais
                      </span>
                      <span className="text-[11px] text-neutral-300 block mt-0.5 leading-snug">
                        Declaro que li, compreendi e concordo integralmente com todas as normas esportivas, regulamentos oficiais, cessão de imagem e política de privacidade listados abaixo para participar deste campeonato.
                      </span>
                    </label>
                  </div>

                  {/* Renderização dinâmica dos documentos oficiais (.map) */}
                  <div className="space-y-2.5">
                    {requiredChampDocs.map((doc, idx) => {
                      const alreadyAccepted = isDocAlreadyAccepted(doc);
                      const isChecked = alreadyAccepted || Boolean(acceptedDocIds[doc.id]);

                      return (
                        <div
                          key={doc.id}
                          className={`p-3 rounded-xl border transition-all ${
                            alreadyAccepted
                              ? 'bg-emerald-950/20 border-emerald-800/40'
                              : isChecked
                              ? 'bg-neutral-900/90 border-orange-500/40'
                              : 'bg-[#1c1c1c] border-neutral-800'
                          } space-y-2`}
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              id={`chk-champ-${doc.id}`}
                              required={!alreadyAccepted}
                              checked={isChecked}
                              disabled={alreadyAccepted}
                              onChange={(e) => {
                                if (alreadyAccepted) return;
                                setAcceptedDocIds((prev) => ({ ...prev, [doc.id]: e.target.checked }));
                              }}
                              className={`mt-1 w-4 h-4 rounded shrink-0 ${
                                alreadyAccepted
                                  ? 'accent-emerald-500 cursor-not-allowed opacity-90'
                                  : 'accent-orange-500 cursor-pointer'
                              }`}
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                <span className="inline-block text-[10px] font-black uppercase tracking-wider text-neutral-400 bg-neutral-800 px-1.5 py-0.5 rounded border border-neutral-700">
                                  Doc {idx + 1}
                                </span>
                                {alreadyAccepted ? (
                                  <div className="space-y-0.5">
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                      Aceite Válido Registrado (v{doc.versao})
                                    </span>
                                    <span className="text-[10px] text-neutral-400 block font-normal">
                                      Termo já previamente homologado em seu cadastro oficial ACBJJ.
                                    </span>
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-full border border-orange-500/20">
                                    <ShieldCheck className="w-3 h-3 text-orange-400" />
                                    Obrigatório (v{doc.versao})
                                  </span>
                                )}
                              </div>
                              <label
                                htmlFor={`chk-champ-${doc.id}`}
                                className={`text-xs leading-snug font-medium block ${
                                  alreadyAccepted ? 'text-neutral-300 cursor-default' : 'text-neutral-200 cursor-pointer'
                                }`}
                              >
                                Li e aceito integralmente o <strong className="text-white">{doc.titulo}</strong>.
                              </label>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pl-6.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => setDocumentoParaVisualizar(doc)}
                              className="text-[11px] font-bold text-orange-400 hover:text-orange-300 underline flex items-center gap-1 transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Visualizar Documento Completo
                            </button>
                            <span className="text-[9px] font-mono text-neutral-500">
                              HASH: {doc.hashSHA256 ? `${doc.hashSHA256.substring(0, 10)}...` : 'Canônico'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!areAllChampDocsAccepted}
                  className="w-full bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-xs py-4 rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-orange-500/15"
                >
                  <CreditCard className="w-4.5 h-4.5" />
                  {appliedCoupon ? (
                    <>
                      Prosseguir para o Pagamento (
                      <span className="line-through text-neutral-400 mr-1.5">R$ {selectedChampionship.price.toFixed(2).replace('.', ',')}</span>
                      <span className="text-emerald-400">R$ {(selectedChampionship.price * (1 - appliedCoupon.discount / 100)).toFixed(2).replace('.', ',')}</span>
                      )
                    </>
                  ) : (
                    `Prosseguir para o Pagamento (R$ ${selectedChampionship.price.toFixed(2).replace('.', ',')})`
                  )}
                </button>
              </form>
            </motion.div>
          )}

          {/* TAB: PUBLIC LIVE TRANSMISSIONS */}
          {activeTab === 'live' && (
            <motion.div
              key="live"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-6 text-left"
            >
              <div className="rounded-3xl border border-red-500/30 bg-gradient-to-br from-red-950/40 via-[#141414] to-neutral-950 p-5 sm:p-7 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10">
                      <Radio className="h-6 w-6 text-red-400" />
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-red-300">Arena do Competidor</p>
                      <h2 className="text-xl sm:text-2xl font-black uppercase text-white">Transmissão ao vivo</h2>
                      <p className="mt-1 text-xs text-neutral-400">Aulas públicas e chat ao vivo, disponíveis em qualquer dispositivo.</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-[10px] font-black uppercase text-red-300">
                    {activePublicLiveStreams.length} {activePublicLiveStreams.length === 1 ? 'transmissão ativa' : 'transmissões ativas'}
                  </span>
                </div>
              </div>

              {activePublicLiveStreams.length > 0 ? (
                <section className="space-y-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-red-300">Ao vivo agora</h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {activePublicLiveStreams.map((stream) => (
                      <article key={stream.id} className="overflow-hidden rounded-3xl border border-red-500/40 bg-gradient-to-br from-red-950/25 via-[#141414] to-neutral-950 shadow-xl">
                        <div className="flex items-center justify-between border-b border-neutral-800 bg-red-950/30 px-4 py-3">
                          <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-300">
                            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                            {stream.status === 'pausada' ? 'Transmissão pausada' : 'Ao vivo'}
                          </span>
                          <span className="text-[10px] font-bold uppercase text-neutral-500">Público</span>
                        </div>
                        <div className="space-y-4 p-5 sm:p-6">
                          <h3 className="text-xl font-black text-white sm:text-2xl">{stream.titulo || 'Transmissão da Arena'}</h3>
                          <p className="text-sm text-neutral-300">Professor: <strong className="text-white">{stream.professorNome || 'Arena do Competidor'}</strong></p>
                          {stream.descricao && <p className="text-sm leading-relaxed text-neutral-300">{stream.descricao}</p>}
                          <button type="button" onClick={() => openLiveStream(stream)} className="w-full rounded-xl bg-red-600 px-5 py-4 text-sm font-black uppercase text-white shadow-lg shadow-red-950/40 transition hover:bg-red-500">
                            Ver transmissão e chat
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ) : (
                <div className="rounded-2xl border border-neutral-800 bg-[#141414] p-8 text-center">
                  <Radio className="mx-auto h-9 w-9 text-neutral-600" />
                  <h3 className="mt-3 text-sm font-black uppercase text-white">Nenhuma transmissão ao vivo neste momento</h3>
                  <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-400">
                    Quando o professor iniciar uma aula pública, ela aparecerá automaticamente aqui, sem precisar vincular a um campeonato.
                  </p>
                </div>
              )}

              {scheduledPublicLiveStreams.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-neutral-300">Próximas transmissões</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {scheduledPublicLiveStreams.map((stream) => (
                      <article key={stream.id} className="relative overflow-hidden rounded-3xl border border-orange-500/30 bg-gradient-to-br from-orange-950/35 via-[#151515] to-neutral-950 p-5 shadow-xl sm:p-6">
                        <div className="absolute right-0 top-0 h-28 w-28 rounded-full bg-orange-500/10 blur-2xl" />
                        <div className="relative space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2"><span className="inline-flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-orange-200"><Calendar className="h-4 w-4" /> Próxima transmissão agendada</span>{stream.duracaoMinutos && <span className="rounded-full border border-neutral-700 bg-black/30 px-3 py-1.5 text-[10px] font-bold text-neutral-300">{stream.duracaoMinutos} minutos</span>}</div>
                          <h3 className="text-xl font-black leading-tight text-white sm:text-2xl">{stream.titulo || 'Aula ao vivo'}</h3>
                          <p className="text-sm text-neutral-300">Professor responsável: <strong className="text-white">{stream.professorNome || 'Arena do Competidor'}</strong></p>
                          {stream.descricao && <p className="text-sm leading-relaxed text-neutral-400">{stream.descricao}</p>}
                          {stream.dataHoraAgendada && <div className="rounded-2xl border border-orange-500/20 bg-black/35 p-4"><p className="text-[10px] font-black uppercase tracking-wider text-orange-300">Data e horário previstos</p><p className="mt-1 text-base font-black text-white sm:text-lg">{new Date(stream.dataHoraAgendada).toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short' })}</p></div>}
                          <button type="button" onClick={() => setLiveStreamToPreview(stream)} className="w-full rounded-xl border border-orange-400/50 bg-orange-500/10 px-4 py-3.5 text-xs font-black uppercase tracking-wide text-orange-100 transition hover:bg-orange-500/20">Ver informações da transmissão</button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {liveStreamToPreview && (
                <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/85 px-4 py-6 backdrop-blur-md">
                  <button aria-label="Fechar modal" className="absolute inset-0 h-full w-full cursor-default" onClick={() => setLiveStreamToPreview(null)} />
                  <div role="dialog" aria-modal="true" aria-labelledby="live-stream-preview-title" className="relative z-10 w-full max-w-lg overflow-hidden rounded-3xl border border-red-500/30 bg-[#141414] shadow-2xl">
                    <div className="flex items-center justify-between border-b border-neutral-800 bg-red-950/30 px-5 py-4">
                      <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-300">
                        <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                        {liveStreamToPreview.status === 'ao_vivo' ? 'AO VIVO AGORA' : liveStreamToPreview.status === 'pausada' ? 'TRANSMISSÃO PAUSADA' : 'TRANSMISSÃO AGENDADA'}
                      </span>
                      <button type="button" onClick={() => setLiveStreamToPreview(null)} className="rounded-lg border border-neutral-700 px-3 py-1.5 text-[10px] font-bold uppercase text-neutral-300 hover:text-white">Fechar</button>
                    </div>
                    <div className="space-y-3 p-5 sm:p-6">
                      <h3 id="live-stream-preview-title" className="text-xl font-black text-white">{liveStreamToPreview.titulo || 'Transmissão da Arena'}</h3>
                      <p className="text-xs text-neutral-400">Professor: {liveStreamToPreview.professorNome || 'Arena do Competidor'}</p>
                      {liveStreamToPreview.descricao && <p className="text-sm leading-relaxed text-neutral-300">{liveStreamToPreview.descricao}</p>}
                      {liveStreamToPreview.status === 'ao_vivo' ? (
                        <button type="button" onClick={() => openLiveStream(liveStreamToPreview)} className="w-full rounded-xl bg-red-600 px-5 py-4 text-sm font-black uppercase text-white hover:bg-red-500">
                          Assistir agora e abrir o chat
                        </button>
                      ) : (
                        <p className="rounded-xl border border-neutral-800 bg-neutral-950 p-3 text-xs text-neutral-400">
                          {liveStreamToPreview.status === 'pausada' ? 'O professor pausou a transmissão. Aguarde a retomada.' : 'A transmissão ainda está agendada e aparecerá aqui quando o professor iniciar.'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* TAB: STATUS CHECKER & PIX FLOW */}
          {activeTab === 'status' && (
            <motion.div 
              key="status"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-6 text-left"
            >
              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    setCurrentRegistration(null);
                    setFoundInscricoes(null);
                    setSearchCpf('');
                    setActiveTab('home');
                  }}
                  className="p-2 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-neutral-400 hover:text-white rounded-xl transition cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <h2 className="text-xl font-black text-white uppercase tracking-wider">Consultar Status de Inscrição</h2>
                  <p className="text-xs text-neutral-400">Verifique sua inscrição ou efetue o pagamento Pix</p>
                </div>
              </div>

              {/* SEARCH INPUT BAR */}
              <form onSubmit={handleSearchCpf} className="bg-[#141414] border border-neutral-850 p-5 rounded-2xl flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    placeholder="Digite seu CPF cadastrado"
                    value={searchCpf}
                    onChange={(e) => setSearchCpf(maskCPF(e.target.value))}
                    maxLength={14}
                    className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3.5 pl-10 pr-4 outline-none transition"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-orange-500 hover:bg-orange-600 text-white text-xs font-black uppercase py-3.5 px-6 rounded-xl transition cursor-pointer"
                >
                  Pesquisar
                </button>
              </form>

              {/* PIX FLOW FOR NEWLY REGISTERED / HIGHLIGHTED REGISTRATION */}
              {currentRegistration && (
                <div className="bg-[#141414] border border-orange-500/25 p-6 rounded-3xl space-y-6">
                  <div className="border-b border-neutral-900 pb-4">
                    <span className="text-[10px] uppercase font-black text-orange-500 tracking-wider">Inscrição Recente</span>
                    <h3 className="text-lg font-black text-white">{currentRegistration.nome}</h3>
                    <p className="text-xs text-neutral-400">{currentRegistration.campeonatoTitulo}</p>
                  </div>

                  {(isPaymentPending || isQrCodeAnalysis) && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                      {/* Pix QR Code — oculto até o atleta escolher este método */}
                      <div className="bg-white p-4 rounded-2xl flex flex-col items-center justify-center shrink-0 w-44 mx-auto border border-neutral-200">
                        {showPixQrCode ? (
                          qrCodeUrl ? (
                            <img
                              src={qrCodeUrl}
                              alt="QR Code Pix"
                              className="w-36 h-36 object-contain animate-fade-in"
                            />
                          ) : (
                            <div className="w-36 h-36 flex flex-col items-center justify-center text-center p-3 text-neutral-500 bg-neutral-100 rounded-xl">
                              <Loader2 className="w-8 h-8 mb-2 animate-spin" />
                              <span className="text-[9px] font-bold">Gerando QR Code Pix...</span>
                            </div>
                          )
                        ) : (
                          <div className="w-36 h-36 rounded-xl bg-orange-50 border border-orange-200 text-orange-700 flex flex-col items-center justify-center gap-2">
                            <QrCode className="w-10 h-10" />
                            <span className="text-[10px] font-black uppercase leading-tight text-center">QR Code oculto</span>
                          </div>
                        )}

                        <span className="text-[9px] font-black uppercase tracking-wider text-black mt-2 leading-tight flex items-center gap-1 text-center">
                          <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                          {isQrCodeAnalysis ? 'QR Code em análise' : showPixQrCode ? 'QR Code para pagamento' : 'QR Code oculto'}
                        </span>
                      </div>

                      {/* Pix Info Options */}
                      <div className="md:col-span-2 space-y-4">
                        <div className="bg-[#1c1c1c]/50 p-4 rounded-xl border border-neutral-850 space-y-3">
                          <span className="text-[11px] text-orange-500 uppercase font-black tracking-widest block">
                            Opção 1 — Copiar chave Pix
                          </span>
                          <p className="text-[10px] text-neutral-400">
                            Copie a chave Pix abaixo para realizar o pagamento manualmente no aplicativo do seu banco.
                          </p>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              readOnly
                              value={effectivePixKey}
                              className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 outline-none font-mono"
                            />
                            <button
                              onClick={() => handleCopy(effectivePixKey, 'chave_pix')}
                              className="px-4 bg-orange-600 hover:bg-orange-500 rounded-xl text-white text-xs font-bold transition cursor-pointer shrink-0 flex items-center gap-1.5"
                              title="Copiar chave Pix"
                            >
                              <Copy className="w-4 h-4" />
                              Copiar chave Pix
                            </button>
                          </div>
                          {copiedTxId === effectivePixKey && (
                            <span className="text-[10px] text-emerald-400 font-bold block">Chave Pix copiada com sucesso!</span>
                          )}
                        </div>

                        <div className="bg-[#1c1c1c]/50 p-4 rounded-xl border border-neutral-850 space-y-3">
                          <span className="text-[11px] text-orange-500 uppercase font-black tracking-widest block">
                            Opção 2 — QR Code Pix
                          </span>
                          <p className="text-[10px] text-neutral-400">
                            O QR Code fica oculto inicialmente. Clique abaixo para iniciar o pagamento por QR Code e exibi-lo.
                          </p>
                          {!showPixQrCode ? (
                            <button
                              type="button"
                              onClick={async () => {
                                setShowPixQrCode(true);
                                await handlePaymentIntent(currentRegistration, 'qr_code');
                              }}
                              className="w-full bg-orange-600 hover:bg-orange-500 text-white text-xs font-black py-3 rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
                            >
                              <QrCode className="w-4 h-4" />
                              Pagar com QR Code
                            </button>
                          ) : (
                            <div className="text-[10px] text-emerald-400 font-bold">
                              QR Code exibido. Aponte a câmera do aplicativo do seu banco para realizar o pagamento.
                            </div>
                          )}
                        </div>

                        <div className="bg-[#1c1c1c]/50 p-4 rounded-xl border border-neutral-850 space-y-3">
                          <span className="text-[11px] text-orange-500 uppercase font-black tracking-widest block">
                            Opção 3 — Copiar Código Pix Copia e Cola
                          </span>
                          <p className="text-[10px] text-neutral-400">
                            Copie o código Pix Copia e Cola abaixo para realizar o pagamento no aplicativo do seu banco.
                          </p>
                          {(() => {
                            const activeRegPixKey = resolvePixKeyForRegistration(currentRegistration);
                            const activePayload = generatePixPayload(
                              activeRegPixKey,
                              currentRegistration.valor || 0,
                              currentRegistration.nome || 'ACBJJ',
                              currentRegistration.id || '***',
                              currentRegistration.campeonatoTitulo || ''
                            );
                            return (
                              <>
                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    readOnly
                                    value={activePayload}
                                    className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 outline-none font-mono truncate"
                                  />
                                  <button
                                    onClick={() => handleCopy(activePayload, 'copia_e_cola')}
                                    className="px-4 bg-orange-600 hover:bg-orange-500 rounded-xl text-white text-xs font-bold transition cursor-pointer shrink-0 flex items-center gap-1.5"
                                    title="Copiar Pix Copia e Cola"
                                  >
                                    <Copy className="w-4 h-4" />
                                    Copiar Código
                                  </button>
                                </div>
                                {copiedTxId === activePayload && (
                                  <span className="text-[10px] text-emerald-400 font-bold block">
                                    Código Pix Copia e Cola copiado com sucesso!
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>

                        <div className="text-xs text-neutral-400 leading-relaxed space-y-2">
                          <p>
                            Para concluir sua inscrição, efetue o pagamento de <strong>R$ {currentRegistration.valor.toFixed(2).replace('.', ',')}</strong> utilizando uma das opções acima.
                          </p>
                          <p>
                            Qualquer uma das opções de pagamento registra automaticamente o início da análise. O organizador terá <strong>24 horas</strong> para verificar o pagamento.
                          </p>
                        </div>

                        {isQrCodeAnalysis && (
                          <div className="space-y-3">
                            <ExamCountdown
                              deadlineMs={Date.parse(currentRegistration.paymentAnalysisExpiresAt)}
                              variant="banner"
                              className="w-full"
                            />
                            <p className="text-[10px] text-neutral-400 leading-relaxed">
                              O prazo acima é para a verificação do pagamento pelo organizador. Ele ainda poderá confirmar pelo botão abaixo.
                            </p>
                          </div>
                        )}

                        <div className="pt-2">
                          <button
                            onClick={() => handleMarkAsPaid(currentRegistration.id)}
                            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs py-3 rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-md shadow-emerald-500/15"
                          >
                            <Check className="w-4 h-4" />
                            Já realizei o Pagamento
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {currentRegistration.status === 'Em Análise' && !isQrCodeAnalysis && (
                    <div className="space-y-4">
                      <div className="bg-yellow-500/10 border border-yellow-500/25 p-5 rounded-2xl flex items-center gap-4">
                        <Clock className="w-8 h-8 text-yellow-500 shrink-0" />
                        <div className="space-y-1 text-left">
                          <span className="text-white text-xs font-black uppercase block">Aguardando Confirmação de Pagamento</span>
                          <p className="text-[11px] text-neutral-400 leading-relaxed">
                            O organizador está verificando o pagamento referente à transação <strong>{currentRegistration.transactionId}</strong>. Ele terá até <strong>24 horas</strong> para confirmar a inscrição. Se não houver confirmação dentro do prazo, o status retornará para Pendente de Pagamento.
                          </p>
                          {currentRegistration.paymentAnalysisExpiresAt && (
                            <ExamCountdown
                              deadlineMs={Date.parse(currentRegistration.paymentAnalysisExpiresAt)}
                              variant="banner"
                              className="w-full mt-3"
                            />
                          )}
                        </div>
                      </div>
                      <div className="pt-2 flex justify-start">
                        <button
                          onClick={() => {
                            setCurrentRegistration({ ...currentRegistration, status: 'Pendente de Pagamento' });
                            setShowPixQrCode(false);
                            window.scrollTo({ top: 100, behavior: 'smooth' });
                          }}
                          className="bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase py-2.5 px-4 rounded-lg transition cursor-pointer"
                        >
                          Realizar pagamento novamente
                        </button>
                      </div>
                    </div>
                  )}

                  {currentRegistration.status === 'Pagamento Confirmado' && (
                    <div className="bg-emerald-500/10 border border-emerald-500/25 p-5 rounded-2xl flex items-center gap-4">
                      <div className="w-10 h-10 bg-emerald-500/20 text-emerald-500 rounded-full flex items-center justify-center shrink-0">
                        <Check className="w-6 h-6" />
                      </div>
                      <div className="space-y-1 text-left">
                        <span className="text-white text-xs font-black uppercase block">Inscrição Confirmada</span>
                        <p className="text-[11px] text-neutral-400 leading-relaxed">
                          Seu pagamento foi validado com sucesso! Sua vaga no campeonato está totalmente assegurada. ID de Transação: <strong>{currentRegistration.transactionId}</strong>.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SEARCH RESULTS LIST */}
              {foundInscricoes !== null && (
                <div className="space-y-4 pt-4 border-t border-neutral-900/60">
                  <h3 className="text-xs font-black text-white uppercase tracking-wider">Resultados Encontrados ({foundInscricoes.length})</h3>
                  {foundInscricoes.length > 0 ? (
                    foundInscricoes.map((reg) => (
                      <div key={reg.id} className="bg-[#141414] border border-neutral-850 p-5 rounded-2xl space-y-4 hover:border-neutral-750 transition text-left">
                        <div className="flex justify-between items-start flex-wrap gap-2 border-b border-neutral-900/40 pb-3">
                          <div>
                            <strong className="text-white text-sm block">👤 {reg.nome}</strong>
                            <span className="text-[10px] text-neutral-400 block">CPF: {reg.cpf} • Academia: {reg.academia}</span>
                          </div>
                          <span className={`text-[10px] font-black uppercase py-1 px-2.5 rounded-lg text-white shadow-md tracking-wider shrink-0 ${
                            reg.status === 'Pagamento Confirmado'
                              ? 'bg-emerald-600'
                              : reg.status === 'Em Análise'
                              ? 'bg-yellow-500 text-black'
                              : 'bg-red-600'
                          }`}>
                            {reg.status}
                          </span>
                          {reg.status === 'Em Análise' && reg.paymentAnalysisExpiresAt && (
                            <div className="flex flex-col gap-1 items-end">
                              <span className="text-[8px] font-black uppercase tracking-wider text-yellow-400">
                                {({
                                  chave_pix: 'Chave Pix',
                                  copia_e_cola: 'Pix Copia e Cola',
                                  qr_code: 'QR Code',
                                  confirmacao_manual: 'Confirmação manual',
                                } as Record<string, string>)[reg.paymentIntentMethod || 'confirmacao_manual'] || 'Pagamento'}
                              </span>
                              <ExamCountdown
                                deadlineMs={Date.parse(reg.paymentAnalysisExpiresAt)}
                                variant="card"
                              />
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[11px] text-neutral-400">
                          <div>🥋 Faixa: <strong className="text-white">{reg.faixa}</strong></div>
                          <div>⚖️ Categoria: <strong className="text-white">{reg.categoria}</strong></div>
                          <div>📏 Peso: <strong className="text-white">{reg.peso}</strong></div>
                          <div>🏅 Modalidade: <strong className="text-orange-500 font-bold">{reg.modalidade || 'Gi'}</strong></div>
                          <div>📞 WhatsApp: <strong className="text-white">{reg.whatsapp}</strong></div>
                        </div>

                        <div className="bg-[#0f0f0f] p-3 rounded-xl border border-neutral-900 flex justify-between items-center text-[10px] text-neutral-400">
                          <span>📅 Campeonato: <strong className="text-white">{reg.campeonatoTitulo}</strong></span>
                          <span>Chave: <strong className="text-orange-500 font-mono">{reg.transactionId}</strong></span>
                        </div>

                        {(reg.status === 'Pendente de Pagamento' || reg.status === 'Em Análise' || reg.status === 'Aguardando confirmação' || reg.status === 'Aguardando pagamento') && (
                          <div className="pt-2 flex justify-end">
                            <button
                              onClick={() => {
                                setCurrentRegistration({ ...reg, status: 'Pendente de Pagamento' });
                                setShowPixQrCode(false);
                                window.scrollTo({ top: 100, behavior: 'smooth' });
                              }}
                              className="bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase py-2.5 px-4 rounded-lg transition cursor-pointer"
                            >
                              Realizar pagamento novamente
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-12 bg-neutral-900/20 border border-dashed border-neutral-850 rounded-2xl">
                      <HelpCircle className="w-10 h-10 text-neutral-600 mx-auto mb-2" />
                      <p className="text-xs text-neutral-400 font-bold uppercase">Nenhuma inscrição localizada</p>
                      <p className="text-[11px] text-neutral-500 mt-1">Nenhum competidor cadastrado sob o CPF inserido. Certifique-se de preencher corretamente.</p>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {/* TAB: PUBLIC CONFIRMED ATHLETES */}
          {activeTab === 'athletes' && (
            <motion.div 
              key="athletes"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-6 text-left"
            >
              <div className="space-y-2">
                <h2 className="text-xl font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Users className="w-5.5 h-5.5 text-orange-500" />
                  Lista de Atletas Confirmados
                </h2>
                <p className="text-xs text-neutral-400">Pesquise atletas com vagas garantidas e homologadas por campeonato.</p>
              </div>

              {visibleCampeonatos.length > 0 ? (
                <div className="bg-[#141414] border border-neutral-850 p-5 rounded-3xl space-y-4">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="flex-1">
                      <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider block mb-1">Selecione o Campeonato</label>
                      <select
                        value={publicSelectedChampId}
                        onChange={(e) => setPublicSelectedChampId(e.target.value)}
                        className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 rounded-xl py-3 px-3 outline-none cursor-pointer"
                      >
                        {visibleCampeonatos.map(c => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1">
                      <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider block mb-1">Pesquisar por Nome/Academia</label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-3.5" />
                        <input
                          type="text"
                          placeholder="Ex: Carlos Gracie"
                          value={publicSearchQuery}
                          onChange={(e) => setPublicSearchQuery(e.target.value)}
                          className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 rounded-xl py-3 pl-9 pr-3 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {publicConfirmedAthletes.length > 0 ? (
                    <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                      {publicConfirmedAthletes.map((ath) => (
                        <div key={ath.id} className="bg-neutral-900/40 border border-neutral-850 p-3.5 rounded-xl flex justify-between items-center text-left">
                          <div>
                            <strong className="text-white text-xs block">{ath.nome}</strong>
                            <span className="text-[10px] text-neutral-400 block mt-0.5">🛡️ {ath.academia}</span>
                            <span className="text-[9px] text-neutral-500 block mt-0.5">{ath.genero} • {ath.categoria}</span>
                          </div>
                          <div className="text-right">
                            <span className="bg-orange-500/10 border border-orange-500/20 text-orange-400 text-[9px] font-black uppercase py-1 px-2.5 rounded-lg">
                              🥋 {ath.faixa}
                            </span>
                            <span className="text-[9px] text-neutral-400 block mt-1.5 font-bold">{ath.peso} • {ath.modalidade || 'Gi'}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-12 text-neutral-500 text-xs">
                      Nenhum atleta confirmado encontrado com os filtros selecionados.
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-[#141414] border border-neutral-850 rounded-3xl p-8 md:p-12 text-center space-y-5 shadow-2xl relative overflow-hidden my-4">
                  <div className="w-16 h-16 md:w-20 md:h-20 bg-gradient-to-br from-orange-500/20 to-red-600/20 border border-orange-500/30 rounded-3xl flex items-center justify-center mx-auto shadow-inner relative z-10">
                    <Users className="w-8 h-8 md:w-10 md:h-10 text-orange-500" />
                  </div>
                  <div className="max-w-md mx-auto space-y-2 relative z-10">
                    <h3 className="text-lg md:text-xl font-black text-white uppercase tracking-wider">
                      Nenhum Campeonato Vigente
                    </h3>
                    <p className="text-xs md:text-sm text-neutral-400 leading-relaxed font-medium">
                      Não há campeonatos ativos no momento para exibição de atletas confirmados.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* TAB: PUBLIC BRACKETS */}
          {activeTab === 'brackets' && (
            <motion.div 
              key="brackets"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-6 text-left"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-900 pb-4">
                <div className="space-y-1">
                  <h2 className="text-xl font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <Trophy className="w-5.5 h-5.5 text-orange-500" />
                    Chaves de Lutas e Confrontos
                  </h2>
                  <p className="text-xs text-neutral-400">Acompanhe as chaves, combates em andamento e campeões de cada divisão.</p>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshBracketsData}
                  disabled={isRefreshingBrackets}
                  className="self-start sm:self-auto bg-neutral-900 hover:bg-neutral-850 border border-neutral-750 text-white font-black text-xs uppercase py-2.5 px-4 rounded-xl transition cursor-pointer flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-md active:scale-95 shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 text-orange-500 ${isRefreshingBrackets ? 'animate-spin' : ''}`} />
                  <span>{isRefreshingBrackets ? 'ATUALIZANDO...' : 'ATUALIZAR'}</span>
                </button>
              </div>

              {refreshBracketsError && (
                <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs py-3 px-4 rounded-xl flex items-center gap-2 animate-fade-in">
                  <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                  <span>{refreshBracketsError}</span>
                </div>
              )}

              {visibleCampeonatos.length > 0 ? (
                <>
                  <div className="bg-[#141414] border border-neutral-850 p-4 rounded-3xl">
                    <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider block mb-1">Escolha o Campeonato</label>
                    <select
                      value={publicBracketChampId}
                      onChange={(e) => setPublicBracketChampId(e.target.value)}
                      className="w-full sm:max-w-md bg-[#1c1c1c] text-white text-xs border border-neutral-850 rounded-xl py-3 px-3 outline-none cursor-pointer"
                    >
                      {visibleCampeonatos.map(c => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                  </div>

                  {bracketActiveChamp && (
                    <ConfrontoChaveamento
                      championship={bracketActiveChamp}
                      onUpdateChampionship={handleUpdateChampionshipFromBracket}
                      isAdmin={false}
                      registrations={confrontoInscricoes}
                      onUpdateInscricoes={onUpdateInscricoes}
                      onRefreshData={handleRefreshBracketsData}
                      isRefreshingData={isRefreshingBrackets}
                    />
                  )}
                </>
              ) : (
                <div className="bg-[#141414] border border-neutral-850 rounded-3xl p-8 md:p-12 text-center space-y-5 shadow-2xl relative overflow-hidden my-4">
                  <div className="w-16 h-16 md:w-20 md:h-20 bg-gradient-to-br from-orange-500/20 to-red-600/20 border border-orange-500/30 rounded-3xl flex items-center justify-center mx-auto shadow-inner relative z-10">
                    <Trophy className="w-8 h-8 md:w-10 md:h-10 text-orange-500" />
                  </div>
                  <div className="max-w-md mx-auto space-y-2 relative z-10">
                    <h3 className="text-lg md:text-xl font-black text-white uppercase tracking-wider">
                      Nenhum Campeonato Vigente
                    </h3>
                    <p className="text-xs md:text-sm text-neutral-400 leading-relaxed font-medium">
                      Não há campeonatos ativos no momento para exibição de chaves de lutas.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* TAB: ADMIN PANELS (CONTROLS & APPROVALS) */}
          {activeTab === 'admin' && effectiveIsAdmin && (
            <motion.div 
              key="admin"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-6 text-left"
            >
              <div className="flex justify-between items-center border-b border-neutral-900 pb-4 flex-wrap gap-4">
                <div>
                  <h2 className="text-xl font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <Shield className="w-5.5 h-5.5 text-orange-500" />
                    Painel de Controle CAMPEONATOS / INSCRIÇÕES
                  </h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    {campAdminUser
                      ? `Área de Gestão de Eventos do Organizador: ${campAdminUser.nome}`
                      : 'Central de homologação de pagamentos, gestão de campeonatos e governança de eventos.'}
                  </p>
                </div>
              </div>

              {/* ORGANIZER PROFILE BANNER FOR THIRD-PARTY ADMIN */}
              {campAdminUser && (
                <div data-tour="organizer-header" className="bg-gradient-to-r from-orange-500/10 via-neutral-900 to-neutral-900 border border-orange-500/30 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-orange-500 text-white rounded-xl shadow-md">
                      <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-white text-sm">{campAdminUser.nome}</span>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30">
                          Organizador Parceiro
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        {campAdminUser.projetoNome ? `Equipe / Projeto: ${campAdminUser.projetoNome} • ` : ''}
                        Cota de Campeonatos: <strong className="text-white">{effectiveAdminCampeonatos.length} / {campAdminUser.limiteCampeonatos}</strong> evento(s)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    <button
                      type="button"
                      onClick={() => setIsTourMenuOpen(true)}
                      className="px-3.5 py-1.5 bg-orange-500/20 hover:bg-orange-500/30 text-orange-400 hover:text-orange-300 border border-orange-500/40 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                      title="Abrir guia interativo do painel"
                    >
                      <GraduationCap className="w-4 h-4 text-orange-400" />
                      <span>🎓 Como usar este painel</span>
                    </button>
                    <button
                      onClick={handleLogoutCampAdmin}
                      className="px-3.5 py-1.5 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 hover:text-red-400 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Sair do Painel
                    </button>
                  </div>
                </div>
              )}

              {/* Sub-tab Selection */}
              {/* Desktop Sub-tabs */}
              <div className="hidden md:flex gap-2 border-b border-neutral-900 pb-2 flex-wrap">
                <button
                  data-tour="tab-homologacao"
                  onClick={() => setAdminSubTab('inscricoes')}
                  className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition cursor-pointer ${
                    adminSubTab === 'inscricoes'
                      ? 'bg-neutral-850 text-white border border-neutral-750'
                      : 'bg-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  👥 Homologação ({filteredRegs.length})
                </button>
                <button
                  data-tour="tab-campeonatos"
                  onClick={() => setAdminSubTab('campeonatos')}
                  className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition cursor-pointer ${
                    adminSubTab === 'campeonatos'
                      ? 'bg-neutral-850 text-white border border-neutral-750'
                      : 'bg-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  🏆 Campeonatos ({effectiveAdminCampeonatos.length})
                </button>
                <button
                  data-tour="tab-chaveamento"
                  onClick={() => setAdminSubTab('chaveamento')}
                  className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition cursor-pointer ${
                    adminSubTab === 'chaveamento'
                      ? 'bg-neutral-850 text-white border border-neutral-750'
                      : 'bg-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  🥋 Chaveamento de Lutas
                </button>
                <button
                  data-tour="tab-modalidades"
                  onClick={() => setAdminSubTab('modalidades')}
                  className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition cursor-pointer ${
                    adminSubTab === 'modalidades'
                      ? 'bg-neutral-850 text-white border border-neutral-750'
                      : 'bg-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  ⚙️ Modalidades ({modalidades.length})
                </button>
                <button
                  data-tour="tab-cupons"
                  onClick={() => setAdminSubTab('cupons')}
                  className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition cursor-pointer ${
                    adminSubTab === 'cupons'
                      ? 'bg-neutral-850 text-white border border-neutral-750'
                      : 'bg-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  🎟️ Cupons ({cupons.length})
                </button>
                {isAdmin && (
                  <button
                    onClick={() => setAdminSubTab('organizadores')}
                    className={`text-[10px] uppercase font-black py-2 px-4 rounded-xl transition cursor-pointer ${
                      adminSubTab === 'organizadores'
                        ? 'bg-neutral-850 text-white border border-neutral-750'
                        : 'bg-transparent text-neutral-400 hover:text-white'
                    }`}
                  >
                    👥 Organizadores Terceiros
                  </button>
                )}
              </div>

              {/* Mobile/Tablet Sub-tabs Button */}
              {/* Mobile/Tablet Sub-tabs Button */}
              <div className="md:hidden sticky top-[64px] z-40 bg-[#0c0c0c] py-2">
                <button
                  onClick={() => setMobileAdminSubMenuOpen(true)}
                  className="w-full bg-[#141414] border border-neutral-800 text-white font-bold py-3.5 px-4 rounded-2xl flex items-center justify-between shadow-lg active:scale-[0.98] transition cursor-pointer"
                >
                  <Menu className="w-5 h-5 text-orange-500 shrink-0" />
                  <span className="text-xs font-black uppercase tracking-wider text-center flex-1">
                    {adminSubTab === 'inscricoes' ? `👥 Homologação (${filteredRegs.length})` :
                     adminSubTab === 'campeonatos' ? `🏆 Campeonatos (${effectiveAdminCampeonatos.length})` :
                     adminSubTab === 'chaveamento' ? '🥋 Chaveamento de Lutas' :
                     adminSubTab === 'modalidades' ? `⚙️ Modalidades (${modalidades.length})` :
                     adminSubTab === 'cupons' ? `🎟️ Cupons (${cupons.length})` :
                     adminSubTab === 'organizadores' ? '👥 Organizadores Terceiros' : 'Opções Admin'}
                  </span>
                  <div className="w-5 h-5" />
                </button>
              </div>

              {/* Mobile Admin Fullscreen Overlay Menu */}
              {mobileAdminSubMenuOpen && createPortal(
                <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[9999] flex flex-col justify-start p-6 overflow-y-auto animate-fade-in text-left">
                  <div className="flex items-center justify-between border-b border-neutral-900 pb-4 mb-6">
                    <div className="flex items-center gap-2">
                      <Shield className="w-5 h-5 text-orange-500" />
                      <span className="font-black text-white text-xs sm:text-sm tracking-widest uppercase">MÓDULO ADMIN CONFRONTOS</span>
                    </div>
                    <button
                      onClick={() => setMobileAdminSubMenuOpen(false)}
                      className="py-1.5 px-3 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-[10px] font-black uppercase tracking-wider rounded-xl transition text-orange-500 cursor-pointer"
                    >
                      Sair
                    </button>
                  </div>

                  {/* Botão de Tour Guiado no Menu Mobile */}
                  {campAdminUser && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileAdminSubMenuOpen(false);
                        setIsTourMenuOpen(true);
                      }}
                      className="w-full mb-3 p-3.5 bg-gradient-to-r from-orange-500/20 to-red-500/20 hover:from-orange-500/30 hover:to-red-500/30 border border-orange-500/40 rounded-2xl flex items-center justify-center gap-2 text-orange-400 font-black text-xs uppercase tracking-wider transition active:scale-95 cursor-pointer shadow-md"
                    >
                      <GraduationCap className="w-4 h-4" /> 🎓 Como usar este painel
                    </button>
                  )}

                  {/* Grid of options, organized as cards */}
                  <div className="grid grid-cols-2 gap-3 max-w-lg mx-auto w-full pt-2 pb-12">
                    {[
                      { id: 'inscricoes', label: 'Homologação', count: filteredRegs.length, icon: Users },
                      { id: 'campeonatos', label: 'Campeonatos', count: effectiveAdminCampeonatos.length, icon: Trophy },
                      { id: 'chaveamento', label: 'Chaveamento de Lutas', icon: Layers },
                      { id: 'modalidades', label: 'Modalidades', count: modalidades.length, icon: Activity },
                      { id: 'cupons', label: 'Cupons', count: cupons.length, icon: Landmark },
                      ...(isAdmin ? [{ id: 'organizadores', label: 'Organizadores Terceiros', icon: Users }] : []),
                    ].map((item) => {
                      const Icon = item.icon;
                      const active = adminSubTab === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setAdminSubTab(item.id as any);
                            setMobileAdminSubMenuOpen(false);
                          }}
                          className={`flex flex-col items-center justify-center p-5 rounded-2xl border transition-all text-center gap-2.5 group active:scale-95 cursor-pointer ${
                            active
                              ? 'bg-gradient-to-br from-orange-500 to-red-600 border-transparent text-white shadow-lg shadow-orange-500/25'
                              : 'bg-neutral-900/40 border-neutral-850 hover:border-neutral-750 text-neutral-300 hover:text-white hover:bg-neutral-900'
                          }`}
                        >
                          <div className={`p-3 rounded-xl transition ${active ? 'bg-white/10' : 'bg-[#1a1a1a] group-hover:bg-[#222]'}`}>
                            <Icon className="w-5 h-5 text-orange-500 group-hover:scale-110 transition-transform" />
                          </div>
                          <span className="text-[10px] font-bold uppercase tracking-wider">
                            {item.label} {item.count !== undefined ? `(${item.count})` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>,
                document.body
              )}

              {adminSubTab === 'campeonatos' && (
                <div className="space-y-4">
                  {campAdminUser && isLoadingOrganizerCampeonatos && (
                    <div className="p-4 bg-[#141414] border border-neutral-850 rounded-2xl flex items-center justify-center gap-2 text-neutral-400 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                      <span>Carregando seus campeonatos autorizados...</span>
                    </div>
                  )}
                  {campAdminUser && !isLoadingOrganizerCampeonatos && organizerCampeonatosError && (
                    <div className="p-4 bg-red-950/40 border border-red-800/60 rounded-2xl flex items-center justify-between gap-3 text-red-300 text-xs">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        <span>{organizerCampeonatosError}</span>
                      </div>
                      <button
                        onClick={fetchOrganizerCampeonatos}
                        className="px-3 py-1 bg-red-850 hover:bg-red-800 text-white rounded-lg font-bold text-[11px] transition cursor-pointer"
                      >
                        Tentar novamente
                      </button>
                    </div>
                  )}
                  <ConfrontoAdminCampeonatos
                    confrontoCampeonatos={effectiveAdminCampeonatos}
                    onUpdateCampeonatos={handleUpdateAdminCampeonatos}
                    addAuditLog={addAuditLog}
                    confrontoInscricoes={effectiveAdminInscricoes}
                    campAdminUser={campAdminUser}
                    isTourOpen={isTourOpen}
                    tourStepId={tourStepId}
                  />
                </div>
              )}

              {adminSubTab === 'organizadores' && isAdmin && (
                <ConfrontoAdminOrganizadores
                  addAuditLog={addAuditLog}
                />
              )}

              {adminSubTab === 'chaveamento' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-900 pb-3">
                    <div>
                      <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                        <Trophy className="w-5 h-5 text-orange-500" />
                        Chaves de Lutas e Confrontos (Gestão Admin)
                      </h3>
                      <p className="text-xs text-neutral-400">Gerencie, atualize e acompanhe as chaves e os resultados dos combates.</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRefreshBracketsData}
                      disabled={isRefreshingBrackets}
                      className="self-start sm:self-auto bg-neutral-900 hover:bg-neutral-850 border border-neutral-750 text-white font-black text-xs uppercase py-2.5 px-4 rounded-xl transition cursor-pointer flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-md active:scale-95 shrink-0"
                    >
                      <RefreshCw className={`w-4 h-4 text-orange-500 ${isRefreshingBrackets ? 'animate-spin' : ''}`} />
                      <span>{isRefreshingBrackets ? 'ATUALIZANDO...' : 'ATUALIZAR'}</span>
                    </button>
                  </div>

                  {refreshBracketsError && (
                    <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs py-3 px-4 rounded-xl flex items-center gap-2 animate-fade-in">
                      <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                      <span>{refreshBracketsError}</span>
                    </div>
                  )}

                  <div data-tour="chaveamento-select" className="bg-[#141414] border border-neutral-850 p-4 rounded-3xl">
                    <label className="text-[10px] uppercase font-black text-neutral-400 tracking-wider block mb-1">Selecione o Campeonato para Gerar/Ver Chaves</label>
                    {effectiveAdminCampeonatos.length === 0 ? (
                      <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-xl text-neutral-400 text-xs">
                        {campAdminUser
                          ? 'Nenhum campeonato cadastrado para este organizador. Crie um campeonato para gerar as chaves de lutas.'
                          : 'Nenhum campeonato cadastrado na plataforma.'}
                      </div>
                    ) : (
                      <select
                        value={publicBracketChampId}
                        onChange={(e) => setPublicBracketChampId(e.target.value)}
                        className="w-full sm:max-w-md bg-[#1c1c1c] text-white text-xs border border-neutral-850 rounded-xl py-3 px-3 outline-none cursor-pointer"
                      >
                        {effectiveAdminCampeonatos.map(c => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  {adminBracketActiveChamp && (
                    <ConfrontoChaveamento
                      championship={adminBracketActiveChamp}
                      onUpdateChampionship={handleUpdateChampionshipFromBracket}
                      isAdmin={true}
                      registrations={effectiveAdminInscricoes}
                      onUpdateInscricoes={onUpdateInscricoes}
                      onRefreshData={handleRefreshBracketsData}
                      isRefreshingData={isRefreshingBrackets}
                    />
                  )}
                </div>
              )}

              {adminSubTab === 'modalidades' && (
                <div data-tour="modalidades-card" className="bg-[#141414] border border-neutral-850 rounded-3xl p-6 space-y-6 animate-fade-in text-left">
                  <div className="flex justify-between items-center border-b border-neutral-900 pb-3">
                    <div>
                      <span className="text-xs font-black text-white uppercase tracking-widest block">Cadastrar & Gerenciar Modalidades</span>
                      <p className="text-[10px] text-neutral-400 mt-0.5">Adicione as modalidades que estarão disponíveis no formulário de inscrição (Ex: Gi, No-Gi).</p>
                    </div>
                  </div>

                  {/* FORM TO ADD/EDIT MODALITY */}
                  <div className="bg-[#0c0c0c] border border-neutral-850 rounded-2xl p-4 space-y-4">
                    <h4 className="text-xs font-black text-orange-500 uppercase tracking-wider">
                      {editingModalityId ? 'Editar Modalidade' : 'Nova Modalidade'}
                    </h4>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!modalityName.trim()) {
                          alert('Por favor, informe o nome da modalidade.');
                          return;
                        }

                        if (editingModalityId) {
                          // Edit existing
                          const updated = modalidades.map(m => 
                            m.id === editingModalityId ? { ...m, nome: modalityName.trim() } : m
                          );
                          setModalidades(updated);
                          addAuditLog('Edição de Modalidade', `Modalidade editada para: ${modalityName}`);
                          setEditingModalityId(null);
                        } else {
                          // Add new
                          const newMod = {
                            id: `mod-${Date.now()}`,
                            nome: modalityName.trim(),
                            ativa: true
                          };
                          setModalidades([...modalidades, newMod]);
                          addAuditLog('Cadastro de Modalidade', `Nova modalidade cadastrada: ${modalityName}`);
                        }
                        setModalityName('');
                      }}
                      className="flex flex-col sm:flex-row gap-3"
                    >
                      <input
                        type="text"
                        required
                        placeholder="Nome da modalidade (Ex: Gi, No-Gi, Absolute)"
                        value={modalityName}
                        onChange={(e) => setModalityName(e.target.value)}
                        className="flex-1 bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition"
                      />
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="submit"
                          className="px-5 bg-orange-600 hover:bg-orange-500 text-white font-black text-xs rounded-xl py-3 transition cursor-pointer"
                        >
                          {editingModalityId ? 'Salvar Alteração' : 'Adicionar Modalidade'}
                        </button>
                        {editingModalityId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingModalityId(null);
                              setModalityName('');
                            }}
                            className="px-4 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-400 font-bold text-xs rounded-xl py-3 transition cursor-pointer"
                          >
                            Cancelar
                          </button>
                        )}
                      </div>
                    </form>
                  </div>

                  {/* MODALITIES LIST */}
                  <div className="space-y-2">
                    <span className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">Lista de Modalidades</span>
                    {modalidades.length === 0 ? (
                      <div className="text-center py-6 text-xs text-neutral-500 bg-[#0c0c0c] border border-neutral-850 rounded-2xl">
                        Nenhuma modalidade cadastrada.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2">
                        {modalidades.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between p-3 bg-[#0c0c0c] border border-neutral-850 rounded-xl hover:border-neutral-800 transition"
                          >
                            <div className="flex items-center gap-3">
                              <span className="font-extrabold text-sm text-white">{m.nome}</span>
                              <span className={`text-[9px] font-black uppercase py-0.5 px-2 rounded-full ${m.ativa ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                                {m.ativa ? 'Ativa' : 'Inativa'}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              {/* Toggle active/inactive */}
                              <button
                                onClick={() => {
                                  const updated = modalidades.map(mod =>
                                    mod.id === m.id ? { ...mod, ativa: !mod.ativa } : mod
                                  );
                                  setModalidades(updated);
                                  addAuditLog('Status Modalidade', `Modalidade ${m.nome} alterada para: ${!m.ativa ? 'Ativa' : 'Inativa'}`);
                                }}
                                className={`text-[10px] font-bold py-1.5 px-3 rounded-lg border transition cursor-pointer ${
                                  m.ativa
                                    ? 'bg-neutral-900/60 hover:bg-neutral-800/80 text-neutral-400 border-neutral-800'
                                    : 'bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-400 border-emerald-500/20'
                                }`}
                              >
                                {m.ativa ? 'Desativar' : 'Ativar'}
                              </button>

                              {/* Edit */}
                              <button
                                onClick={() => {
                                  setEditingModalityId(m.id);
                                  setModalityName(m.nome);
                                }}
                                className="p-1.5 hover:bg-neutral-850 text-neutral-400 hover:text-white rounded-lg transition border border-neutral-850 cursor-pointer"
                                title="Editar"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>

                              {/* Remove */}
                              <button
                                onClick={() => setModalityToDelete({ id: m.id, nome: m.nome })}
                                className="p-1.5 hover:bg-red-950/20 text-neutral-400 hover:text-red-400 rounded-lg transition border border-neutral-850 hover:border-red-900/50 cursor-pointer"
                                title="Excluir"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {adminSubTab === 'cupons' && (
                <div data-tour="cupons-card" className="bg-[#141414] border border-neutral-850 rounded-3xl p-6 space-y-6 animate-fade-in text-left">
                  <div className="flex justify-between items-center border-b border-neutral-900 pb-3">
                    <div>
                      <span className="text-xs font-black text-white uppercase tracking-widest block">🎟️ Cadastrar & Gerenciar Cupons Promocionais</span>
                      <p className="text-[10px] text-neutral-400 mt-0.5">Adicione e gerencie os cupons de desconto percentuais utilizados pelos competidores.</p>
                    </div>
                  </div>

                  {/* FORM TO ADD/EDIT COUPON */}
                  <div className="bg-[#0c0c0c] border border-neutral-850 rounded-2xl p-4 space-y-4">
                    <h4 className="text-xs font-black text-orange-500 uppercase tracking-wider">
                      {editingCouponId ? 'Editar Cupom' : 'Novo Cupom'}
                    </h4>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const codeUpper = couponCodeForm.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
                        if (!codeUpper) {
                          alert('Por favor, insira um código de cupom válido.');
                          return;
                        }
                        if (couponDiscountForm < 1 || couponDiscountForm > 100) {
                          alert('O desconto deve ser entre 1% e 100%.');
                          return;
                        }

                        if (editingCouponId) {
                          // Edit existing
                          const updated = cupons.map(c => 
                            c.id === editingCouponId ? { ...c, code: codeUpper, discount: couponDiscountForm } : c
                          );
                          setCupons(updated);
                          addAuditLog('Edição de Cupom', `Cupom ${codeUpper} editado com desconto de ${couponDiscountForm}%`);
                          setEditingCouponId(null);
                        } else {
                          // Check duplicate
                          if (cupons.some(c => c.code === codeUpper)) {
                            alert(`O cupom "${codeUpper}" já existe.`);
                            return;
                          }
                          // Add new
                          const newCoupon = {
                            id: `coupon-${Date.now()}`,
                            code: codeUpper,
                            discount: couponDiscountForm,
                            active: true
                          };
                          setCupons([...cupons, newCoupon]);
                          addAuditLog('Cadastro de Cupom', `Novo cupom cadastrado: ${codeUpper} com ${couponDiscountForm}% de desconto`);
                        }
                        setCouponCodeForm('');
                        setCouponDiscountForm(10);
                      }}
                      className="flex flex-col sm:flex-row gap-3 items-end"
                    >
                      <div className="flex-1 space-y-1 w-full">
                        <label className="text-[9px] uppercase font-black text-neutral-400 font-sans">Código do Cupom</label>
                        <input
                          type="text"
                          required
                          placeholder="Ex: ACBJJ20"
                          value={couponCodeForm}
                          onChange={(e) => setCouponCodeForm(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                          className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition uppercase"
                        />
                      </div>
                      <div className="w-full sm:w-32 space-y-1 shrink-0">
                        <label className="text-[9px] uppercase font-black text-neutral-400 font-sans">Desconto (%)</label>
                        <input
                          type="number"
                          required
                          min={1}
                          max={100}
                          value={couponDiscountForm}
                          onChange={(e) => setCouponDiscountForm(parseInt(e.target.value) || 0)}
                          className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-3 px-4 outline-none transition"
                        />
                      </div>
                      <div className="flex gap-2 shrink-0 w-full sm:w-auto">
                        <button
                          type="submit"
                          className="w-full sm:w-auto px-5 bg-orange-600 hover:bg-orange-500 text-white font-black text-xs rounded-xl py-3.5 transition cursor-pointer"
                        >
                          {editingCouponId ? 'Salvar' : 'Criar Cupom'}
                        </button>
                        {editingCouponId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCouponId(null);
                              setCouponCodeForm('');
                              setCouponDiscountForm(10);
                            }}
                            className="px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white font-black text-xs rounded-xl py-3.5 transition cursor-pointer"
                          >
                            Cancelar
                          </button>
                        )}
                      </div>
                    </form>
                  </div>

                  {/* COUPON LIST */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-black text-neutral-400 uppercase tracking-wider">
                      Cupons Ativos ({cupons.length > 0 ? cupons.length : (isTourOpen && tourStepId === 'cupons-modulo' ? 3 : 0)})
                    </h4>
                    {cupons.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {cupons.map((c) => (
                          <div key={c.id} className="bg-[#0c0c0c] border border-neutral-850 p-4 rounded-2xl flex justify-between items-center">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-black text-white bg-neutral-800 px-2 py-0.5 rounded-md border border-neutral-700 uppercase tracking-wider">
                                  {c.code}
                                </span>
                                <span className={`text-[8px] font-black uppercase py-0.5 px-1.5 rounded text-white ${c.active ? 'bg-emerald-600' : 'bg-red-600'}`}>
                                  {c.active ? 'Ativo' : 'Inativo'}
                                </span>
                              </div>
                              <span className="text-[10px] text-neutral-400 block font-bold">Desconto: <strong className="text-orange-500 text-sm">{c.discount}%</strong></span>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => {
                                  const updated = cupons.map(item => 
                                    item.id === c.id ? { ...item, active: !item.active } : item
                                  );
                                  setCupons(updated);
                                  addAuditLog('Status Cupom Alterado', `Cupom ${c.code} alterado para: ${!c.active ? 'Ativo' : 'Inativo'}`);
                                }}
                                className={`p-1.5 rounded-lg border transition ${
                                  c.active 
                                    ? 'bg-emerald-600/10 text-emerald-400 border-emerald-500/25 hover:bg-emerald-600/25' 
                                    : 'bg-red-600/10 text-red-400 border-red-500/25 hover:bg-red-600/25'
                                }`}
                                title={c.active ? "Desativar" : "Ativar"}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  setEditingCouponId(c.id);
                                  setCouponCodeForm(c.code);
                                  setCouponDiscountForm(c.discount);
                                }}
                                className="p-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-300 rounded-lg transition"
                                title="Editar"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setCouponToDelete({ id: c.id, code: c.code })}
                                className="p-1.5 bg-red-600/10 hover:bg-red-600/25 border border-red-500/20 text-red-400 rounded-lg transition cursor-pointer"
                                title="Excluir"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : isTourOpen && tourStepId === 'cupons-modulo' ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {[
                          { id: 'demo-cupom-1', code: 'ACBJJ10', discount: 10, active: true },
                          { id: 'demo-cupom-2', code: 'CONFRONTO20', discount: 20, active: true },
                          { id: 'demo-cupom-3', code: 'PRO30', discount: 30, active: true }
                        ].map((c) => (
                          <div key={c.id} className="bg-[#0c0c0c] border border-neutral-850 p-4 rounded-2xl flex justify-between items-center">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-black text-white bg-neutral-800 px-2 py-0.5 rounded-md border border-neutral-700 uppercase tracking-wider">
                                  {c.code}
                                </span>
                                <span className="text-[8px] font-black uppercase py-0.5 px-1.5 rounded text-white bg-emerald-600">
                                  Ativo
                                </span>
                              </div>
                              <span className="text-[10px] text-neutral-400 block font-bold">
                                Desconto: <strong className="text-orange-500 text-sm">{c.discount}%</strong>
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                className="p-1.5 rounded-lg border bg-emerald-600/10 text-emerald-400 border-emerald-500/25 cursor-default"
                                title="Ativo"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                className="p-1.5 bg-neutral-800 border border-neutral-700 text-neutral-300 rounded-lg cursor-default"
                                title="Editar"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                className="p-1.5 bg-red-600/10 border border-red-500/20 text-red-400 rounded-lg cursor-default"
                                title="Excluir"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 bg-[#0c0c0c] border border-dashed border-neutral-850 rounded-2xl">
                        <p className="text-xs text-neutral-400 uppercase font-black">Nenhum cupom cadastrado</p>
                        <p className="text-[10px] text-neutral-500 mt-1">Utilize o formulário acima para criar o seu primeiro cupom promocional.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {adminSubTab === 'inscricoes' && (
                <>
                  {/* CONTROLLER SECTION: MAINTENANCE TOGGLE & PIX SETTINGS */}
                  {isGeneralAdmin ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Maintenance Mode Selector - EXCLUSIVO ADMINISTRADOR GERAL (YURI CRUZ) */}
                      <div className="bg-[#141414] border border-neutral-850 p-5 rounded-3xl space-y-4">
                        <div className="space-y-1">
                          <span className="text-white text-xs font-black uppercase tracking-wider block">⚠️ Modo Manutenção Geral</span>
                          <p className="text-[10px] text-neutral-400 leading-relaxed">
                            Ative para bloquear temporariamente o cadastro e a navegação no módulo CAMPEONATOS / INSCRIÇÕES. Administradores continuam com acesso livre.
                          </p>
                        </div>
                        <div className="pt-2 flex items-center gap-3">
                          <button
                            onClick={() => {
                              onUpdateManutencao(!confrontoManutencao);
                              addAuditLog('Alteração de Manutenção', `Modo manutenção de CAMPEONATOS / INSCRIÇÕES alterado para: ${!confrontoManutencao ? 'ATIVADO' : 'DESATIVADO'}.`);
                            }}
                            className={`font-black text-xs uppercase py-3 px-6 rounded-xl transition cursor-pointer flex-1 text-center border ${
                              confrontoManutencao
                                ? 'bg-red-600/20 text-red-500 border-red-500/30 hover:bg-red-600/30'
                                : 'bg-emerald-600/20 text-emerald-500 border-emerald-500/30 hover:bg-emerald-600/30'
                            }`}
                          >
                            {confrontoManutencao ? 'Manutenção: Ativa' : 'Manutenção: Inativa'}
                          </button>
                        </div>
                      </div>

                      {/* Dynamic Pix Configuration Key (Administrador Geral Yuri Cruz) */}
                      <div data-tour="homologacao-pix" className="bg-[#141414] border border-neutral-850 p-5 rounded-3xl space-y-4 text-xs">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="space-y-1">
                            <span className="text-white font-black uppercase tracking-wider block flex items-center gap-1.5">
                              <Landmark className="w-4 h-4 text-orange-500" />
                              Configuração de Recebimento Pix
                            </span>
                            <p className="text-[10px] text-neutral-400 leading-relaxed">
                              Defina a chave Pix principal utilizada para o recebimento das inscrições dos competidores nos eventos oficiais.
                            </p>
                          </div>
                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-400 border border-orange-500/20">
                            Administrador Geral
                          </span>
                        </div>
                        <div className="space-y-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={pixKey}
                              onChange={(e) => handleSavePixKey(e.target.value)}
                              placeholder="Chave Pix (Ex: CNPJ, Email, etc.)"
                              className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-2.5 px-3 outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSavePixKey(pixKey)}
                              className="px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shrink-0"
                            >
                              Salvar
                            </button>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[9px] text-neutral-500 font-bold block">
                              Chave atual: <strong className="text-orange-500 font-mono">{pixKey || 'Nenhuma'}</strong>
                            </span>
                            {adminPixSaveSuccess && (
                              <span className="text-[9px] text-emerald-400 font-bold flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Chave salva com sucesso!
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Configuração de Recebimento Pix do Organizador Parceiro em largura total */
                    <div data-tour="homologacao-pix" className="w-full bg-[#141414] border border-neutral-850 p-5 sm:p-6 rounded-3xl space-y-4 text-xs">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="space-y-1">
                          <span className="text-white font-black uppercase tracking-wider block flex items-center gap-1.5">
                            <Landmark className="w-4 h-4 text-orange-500" />
                            Configuração de Recebimento Pix
                          </span>
                          <p className="text-[10px] sm:text-xs text-neutral-400 leading-relaxed">
                            Defina a sua chave Pix para o recebimento das inscrições dos competidores nos seus eventos.
                          </p>
                        </div>
                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          Organizador Parceiro
                        </span>
                      </div>
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={organizadorPixKey}
                            onChange={(e) => setOrganizadorPixKey(e.target.value)}
                            placeholder="Informe sua chave Pix (Ex: CNPJ, Email, Celular ou Aleatória)"
                            className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-800 focus:border-orange-500 rounded-xl py-2.5 px-3 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveOrganizadorPixKey(organizadorPixKey)}
                            disabled={savingOrganizadorPix}
                            className="px-5 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            {savingOrganizadorPix ? 'Salvando...' : 'Salvar'}
                          </button>
                        </div>
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-[9px] sm:text-[10px] text-neutral-400 font-bold block">
                            Chave atual da sua conta: <strong className="text-orange-500 font-mono text-[11px]">{organizadorPixKey || 'Nenhuma'}</strong>
                          </span>
                          {organizadorPixSaveSuccess && (
                            <span className="text-[9px] sm:text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Chave salva com sucesso!
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* REGISTRATIONS FILTERING & LISTING */}
                  <div data-tour="homologacao-inscricoes" className="bg-[#141414] border border-neutral-850 rounded-3xl p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-neutral-900 pb-3">
                      <span className="text-xs font-black text-white uppercase tracking-widest">Inscrições de Competidores ({filteredRegs.length})</span>
                      
                      <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto">
                        <select
                          value={adminFilterStatus}
                          onChange={(e) => setAdminFilterStatus(e.target.value)}
                          className="w-full sm:w-auto bg-[#1c1c1c] text-white text-[10px] font-bold border border-neutral-850 rounded-lg py-2 px-3 outline-none cursor-pointer"
                        >
                          <option value="todos">Todos os Status</option>
                          <option value="Pendente de Pagamento">Pendente</option>
                          <option value="Em Análise">Em Análise</option>
                          <option value="Pagamento Confirmado">Confirmado</option>
                        </select>

                        <input
                          type="text"
                          placeholder="Pesquisar..."
                          value={adminSearch}
                          onChange={(e) => setAdminSearch(e.target.value)}
                          className="w-full sm:w-auto bg-[#1c1c1c] text-white text-[10px] border border-neutral-850 rounded-lg py-2 px-3 outline-none flex-1 sm:max-w-xs"
                        />
                      </div>
                    </div>

                    {filteredRegs.length > 0 ? (
                      <div className="space-y-3.5 max-h-[450px] overflow-y-auto pr-1">
                        {filteredRegs.map((reg) => (
                          <div key={reg.id} className="bg-neutral-900/60 border border-neutral-850 p-4 rounded-2xl flex flex-col sm:flex-row justify-between sm:items-center gap-4 text-left">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <strong className="text-white text-xs block">👤 {reg.nome}</strong>
                                <span className="text-[8px] font-black uppercase py-0.5 px-1.5 bg-orange-500/10 text-orange-500 border border-orange-500/20 rounded">
                                  {reg.faixa}
                                </span>
                              </div>
                              <span className="text-[10px] text-neutral-400 block">CPF: {reg.cpf} • Academia: {reg.academia} • WhatsApp: {reg.whatsapp}</span>
                              <span className="text-[10px] text-neutral-500 block">Chave: <strong className="text-orange-500 font-mono text-[9px]">{reg.transactionId}</strong> • Camp: {reg.campeonatoTitulo}</span>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 w-full">
                              <span className={`text-[9px] font-black uppercase py-1 px-2.5 rounded-lg text-white shadow-md self-start ${
                                reg.status === 'Pagamento Confirmado'
                                  ? 'bg-emerald-600'
                                  : reg.status === 'Em Análise'
                                  ? 'bg-yellow-500 text-black'
                                  : 'bg-red-600'
                              }`}>
                                {reg.status}
                              </span>

                              {reg.status === 'Em Análise' && reg.paymentAnalysisExpiresAt && (
                                <div className="flex flex-col items-start gap-1 min-w-[190px]">
                                  <span className="text-[8px] font-black uppercase tracking-wider text-yellow-400">
                                    Método: {{
                                      chave_pix: 'Chave Pix',
                                      copia_e_cola: 'Pix Copia e Cola',
                                      qr_code: 'QR Code',
                                      confirmacao_manual: 'Confirmação manual',
                                    }[reg.paymentIntentMethod || 'confirmacao_manual'] || 'Pagamento'}
                                  </span>
                                  <ExamCountdown
                                    deadlineMs={Date.parse(reg.paymentAnalysisExpiresAt)}
                                    variant="card"
                                  />
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 items-center w-full sm:w-auto">
                                {reg.status === 'Em Análise' && (
                                  <button
                                    onClick={() => handleAdminApprove(reg.id)}
                                    className="w-full sm:w-auto justify-center bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[9px] uppercase py-1.5 px-3 rounded-lg transition cursor-pointer shadow-sm text-center"
                                  >
                                    Aprovar Inscrição
                                  </button>
                                )}

                                {confirmingDeleteId === reg.id ? (
                                  <div className="bg-neutral-950 border border-neutral-850 p-3 rounded-xl space-y-2 w-full sm:max-w-[240px] text-left animate-fade-in">
                                    <p className="text-[9px] text-neutral-300 font-medium leading-normal">
                                      Tem certeza que deseja excluir este inscrito? Esta ação não poderá ser desfeita.
                                    </p>
                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        onClick={() => {
                                          setConfirmingDeleteId(null);
                                          startDeletionCountdown(reg.id);
                                        }}
                                        className="w-full justify-center bg-red-600 hover:bg-red-500 text-white font-extrabold text-[8px] uppercase py-1 px-2.5 rounded-md transition cursor-pointer text-center"
                                      >
                                        Sim
                                      </button>
                                      <button
                                        onClick={() => setConfirmingDeleteId(null)}
                                        className="w-full justify-center bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-white font-extrabold text-[8px] uppercase py-1 px-2.5 rounded-md transition cursor-pointer text-center"
                                      >
                                        Não
                                      </button>
                                    </div>
                                  </div>
                                ) : deletingRegs[reg.id] !== undefined ? (
                                  <div className="grid grid-cols-2 sm:flex gap-1.5 items-center w-full sm:w-auto">
                                    {deletingRegs[reg.id] > 0 ? (
                                      <button
                                        disabled
                                        className="w-full sm:w-auto bg-neutral-900 text-neutral-600 font-black text-[9px] uppercase py-1.5 px-3 rounded-lg cursor-not-allowed border border-neutral-850 text-center"
                                      >
                                        Aguarde ({deletingRegs[reg.id]}s)
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => executeDeletion(reg.id)}
                                        className="w-full sm:w-auto bg-red-700 hover:bg-red-600 text-white font-black text-[9px] uppercase py-1.5 px-3 rounded-lg transition cursor-pointer shadow-sm animate-pulse text-center"
                                      >
                                        Confirmar exclusão
                                      </button>
                                    )}
                                    <button
                                      onClick={() => cancelDeletionCountdown(reg.id)}
                                      className="w-full sm:w-auto bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-white font-black text-[9px] uppercase py-1.5 px-2 rounded-lg transition cursor-pointer text-center"
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setConfirmingDeleteId(reg.id)}
                                    className="w-full sm:w-auto justify-center bg-red-600/10 hover:bg-red-600 text-red-400 hover:text-white font-black text-[9px] uppercase py-1.5 px-3 rounded-lg border border-red-500/20 hover:border-red-600 transition cursor-pointer text-center"
                                  >
                                    Excluir Inscrição
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-10 opacity-50 text-xs">Nenhuma inscrição localizada com os filtros selecionados.</div>
                    )}
                  </div>

                  {/* AUDIT LOGS DISPLAY */}
                  <div data-tour="homologacao-auditoria" className="bg-[#141414] border border-neutral-850 rounded-3xl p-5 space-y-4">
                    <div className="flex justify-between items-center border-b border-neutral-900 pb-2">
                      <span className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-1.5">
                        <Activity className="w-4 h-4 text-orange-500" />
                        Registros de Auditoria (Logs do Sistema)
                      </span>
                      <button
                        onClick={() => {
                          setAuditLogs([
                            { id: '1', action: 'Limpeza de Logs', details: 'Fila de auditoria reiniciada manualmente.', timestamp: new Date().toLocaleString('pt-BR') }
                          ]);
                        }}
                        className="text-[9px] font-bold text-neutral-500 hover:text-white uppercase transition"
                      >
                        Limpar
                      </button>
                    </div>
                    <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                      {auditLogs.map((log) => (
                        <div key={log.id} className="bg-[#0f0f0f] p-2.5 rounded-xl border border-neutral-850/60 flex justify-between items-start text-[9px] gap-2.5">
                          <div className="space-y-0.5">
                            <span className="text-orange-500 font-extrabold uppercase">{log.action}</span>
                            <p className="text-neutral-400 leading-relaxed font-sans">{log.details}</p>
                          </div>
                          <span className="text-neutral-500 shrink-0 select-none">{log.timestamp}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          )}

        </AnimatePresence>
      </main>

      {/* MODAL DE VISUALIZAÇÃO DE DOCUMENTO DE CAMPEONATO */}
      {documentoParaVisualizar && createPortal(
        <div className="fixed inset-0 z-[1200] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-3xl w-full p-6 space-y-6 shadow-2xl relative max-h-[88vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
              <div className="flex items-center gap-3">
                <Trophy className="w-6 h-6 text-orange-500" />
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wider">{documentoParaVisualizar.titulo}</h3>
                  <span className="text-xs text-neutral-400">Versão {documentoParaVisualizar.versao || '1.0'} — Arena do Competidor</span>
                </div>
              </div>

              <button
                onClick={() => setDocumentoParaVisualizar(null)}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white text-neutral-900 p-6 sm:p-8 rounded-2xl space-y-6 text-xs font-sans leading-relaxed border border-neutral-300">
              <div className="border-b border-neutral-300 pb-4 text-center space-y-1">
                <h2 className="font-black text-base uppercase text-neutral-900">{documentoParaVisualizar.titulo}</h2>
                <p className="text-[10px] text-neutral-600">{documentoParaVisualizar.descricao}</p>
                <p className="text-[9px] font-mono text-neutral-500">Versão: {documentoParaVisualizar.versao || '1.0'} | Atualizado em: {documentoParaVisualizar.dataAtualizacao || new Date().toLocaleDateString('pt-BR')}</p>
              </div>

              <div className="space-y-4">
                {documentoParaVisualizar.capitulos?.map((cap: any, i: number) => (
                  <div key={i} className="space-y-1.5 border-b border-neutral-200 pb-3 last:border-none">
                    <h3 className="font-black text-xs text-neutral-900 uppercase">{cap.titulo}</h3>
                    {cap.subtitulo && <h4 className="font-bold text-[11px] text-orange-600 uppercase">{cap.subtitulo}</h4>}
                    <p className="text-[11px] text-neutral-800 whitespace-pre-line text-justify">{cap.conteudo}</p>
                  </div>
                ))}
              </div>

              {documentoParaVisualizar.hashSHA256 && (
                <div className="pt-4 border-t border-neutral-300 font-mono text-[9px] text-neutral-500 text-center">
                  HASH SHA-256: {documentoParaVisualizar.hashSHA256}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-neutral-800">
              <button
                onClick={() => setDocumentoParaVisualizar(null)}
                className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs py-2 px-5 rounded-xl transition cursor-pointer"
              >
                Ciente / Fechar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL DE CONFIRMAÇÃO DE LOGOUT DO ORGANIZADOR */}
      {showLogoutModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 sm:p-7 max-w-sm w-full border border-neutral-800 shadow-2xl relative text-center space-y-4">
            <div className="w-14 h-14 bg-red-500/10 text-red-500 border border-red-500/20 rounded-full flex items-center justify-center mx-auto">
              <LogOut className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-white uppercase tracking-wider">
                Sair do Painel
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Deseja realmente sair do painel do organizador? Você precisará entrar novamente com seu login para gerenciar seus campeonatos.
              </p>
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="flex-1 py-2.5 px-4 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmLogoutCampAdmin}
                className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg shadow-red-600/20"
              >
                Sim, Sair
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* WARNING POPUP IF MAINTENANCE IS ACTIVE */}
      {showManutencaoModal && createPortal(
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[10000] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-8 max-w-sm w-full border border-neutral-800 shadow-2xl relative text-center">
            <div className="w-16 h-16 bg-red-600/10 text-red-500 border border-red-500/20 rounded-full flex items-center justify-center mx-auto mb-5 animate-bounce">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-black text-white uppercase mb-3">MÓDULO EM MANUTENÇÃO</h3>
            <p className="text-neutral-300 text-xs leading-relaxed mb-6">
              CAMPEONATOS / INSCRIÇÕES está temporariamente em manutenção. Estamos realizando melhorias e ajustes no sistema. Tente novamente mais tarde.
            </p>
            <button
              onClick={() => {
                setShowManutencaoModal(false);
                onBack();
              }}
              className="w-full bg-neutral-900 border border-neutral-800 hover:border-neutral-750 text-neutral-300 hover:text-white font-extrabold text-xs py-3.5 rounded-xl transition cursor-pointer"
            >
              Retornar à Arena
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Confirmation Modal for Deleting Modality */}
      {modalityToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto animate-fade-in">
            <div
              className="bg-neutral-900 border border-neutral-700/90 rounded-2xl w-full max-w-md p-6 shadow-2xl shadow-black/90 flex flex-col gap-5 relative z-[1000000]"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-red-950/80 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0 shadow-lg shadow-red-950/50">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-neutral-100 leading-snug">
                    Remover Modalidade
                  </h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Tem certeza de que deseja remover a modalidade{' '}
                    <strong className="text-white font-bold">"{modalityToDelete.nome}"</strong>?
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-neutral-950/90 border border-neutral-800/90 rounded-xl text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-400 font-semibold text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Aviso de Configuração:
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  Esta modalidade deixará de ser uma opção de escolha nos formulários de inscrição de novos campeonatos.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setModalityToDelete(null)}
                  className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl border border-neutral-700 transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const updated = modalidades.filter(mod => mod.id !== modalityToDelete.id);
                    setModalidades(updated);
                    addAuditLog('Remover Modalidade', `Modalidade removida: ${modalityToDelete.nome}`);
                    if (editingModalityId === modalityToDelete.id) {
                      setEditingModalityId(null);
                      setModalityName('');
                    }
                    setModalityToDelete(null);
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-red-950/50 transition active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmar Remoção</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Confirmation Modal for Deleting Coupon */}
      {couponToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto animate-fade-in">
            <div
              className="bg-neutral-900 border border-neutral-700/90 rounded-2xl w-full max-w-md p-6 shadow-2xl shadow-black/90 flex flex-col gap-5 relative z-[1000000]"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-red-950/80 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0 shadow-lg shadow-red-950/50">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-neutral-100 leading-snug">
                    Excluir Cupom Promocional
                  </h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Deseja realmente excluir o cupom{' '}
                    <strong className="text-amber-400 font-bold">"{couponToDelete.code}"</strong>?
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-neutral-950/90 border border-neutral-800/90 rounded-xl text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-400 font-semibold text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Aviso:
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  Este cupom será invalidado e não concederá mais desconto aos atletas.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setCouponToDelete(null)}
                  className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl border border-neutral-700 transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const filtered = cupons.filter(item => item.id !== couponToDelete.id);
                    setCupons(filtered);
                    addAuditLog('Exclusão de Cupom', `Excluiu o cupom: ${couponToDelete.code}`);
                    setCouponToDelete(null);
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-red-950/50 transition active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal de Autenticação do Administrador de Campeonatos (Terceiro) */}
      <ModalCampeonatoAdminAuth
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalInitialMode}
        logoApp={logoApp}
        themeKey={themeKey}
        contratosOficiais={contratosOficiais}
        onSuccess={(admin) => {
          setCampAdminUser(admin);
          setAuthModalOpen(false);
          setActiveTab('admin');
          setAdminSubTab('campeonatos');
        }}
      />

      {/* Tour Guiado Interativo para Organizadores Terceiros */}
      <OrganizadorTour
        isOpen={isTourOpen}
        onClose={() => {
          setIsTourOpen(false);
          setTourStepId(null);
        }}
        currentSubTab={adminSubTab as any}
        onNavigateSubTab={(tab) => setAdminSubTab(tab)}
        organizadorId={campAdminUser?.id}
        initialStepIndex={tourInitialStep}
        onStepChange={(_stepIndex, stepId) => setTourStepId(stepId)}
      />

      {/* Menu do Tour Guiado */}
      <TourMenuModal
        isOpen={isTourMenuOpen}
        onClose={() => setIsTourMenuOpen(false)}
        organizadorId={campAdminUser?.id}
        onStartFullTour={() => {
          setIsTourMenuOpen(false);
          setTourInitialStep(0);
          setIsTourOpen(true);
        }}
        onStartModuleTour={(stepIdx) => {
          setIsTourMenuOpen(false);
          setTourInitialStep(stepIdx);
          setIsTourOpen(true);
        }}
      />

      {/* Modal de Compartilhamento do Campeonato (Área Pública de Campeonatos - Somente Compartilhamento) */}
      <ModalShareCampeonato
        isOpen={!!publicChampToShare}
        onClose={() => setPublicChampToShare(null)}
        campeonato={publicChampToShare}
        allChampionships={confrontoCampeonatos}
        accountKey={publicChampToShare?.campeonatoAdminId ? String(publicChampToShare.campeonatoAdminId) : 'admin_geral'}
        shareContext="public"
        canCustomize={false}
      />
    </div>
  );
}
