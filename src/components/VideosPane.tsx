import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { VideoItem, User, LiveStreamItem, LiveSponsor, Student, ClassUnit } from '../types';
import { getSaoPauloDateTimeLocal } from '../utils/scheduleUtils';
import { shouldRefreshArenaAdmissionLogs } from '../utils/arenaAdmissionLogPolling';
import { acceptArenaLiveTerms, publishArenaMedia, startArenaPublisherReconnect, startArenaViewerReconnect, getArenaReceivedBytes, reportArenaUsage, leaveArenaMedia, endArenaStream, getArenaStreamState, getArenaMonthlyUsage, sendArenaChatMessage, setArenaStreamOrientation, type ArenaSfuUsage, type ArenaPublisherReconnectHandle, type ArenaViewerReconnectHandle } from '../utils/arenaSfuClient';
import ArenaLiveAccessNotice from './ArenaLiveAccessNotice';
import ArenaExternalLiveGate from './ArenaExternalLiveGate';
import { getArenaOrientationVideoStyle, type ArenaVideoOrientation } from '../utils/arenaVideoOrientation';
import { createArenaScreenShareComposer, type ArenaCameraOverlayPosition, type ArenaScreenShareComposer } from '../utils/arenaScreenShareComposer';
import {
  isGoogleMeet,
  isArenaStudio,
  isExternalProvider,
  getStreamProvider,
  getProviderDisplayName,
  generateArenaRoomId,
  getArenaRoomId,
  ensureArenaRoomId,
  validateLiveStreamForm,
  isValidMeetUrl,
  getExternalStreamUrl,
  formatExternalUrl,
  hasStreamAvailableRecording,
  ARENA_STUDIO_SFU_ENABLED,
  ARENA_STUDIO_RECORDING_ENABLED,
} from '../utils/liveStreamProviderUtils';
import {
  PlayCircle,
  Video,
  Plus,
  FileVideo,
  Youtube,
  Trash2,
  Upload,
  Radio,
  Calendar,
  Clock,
  Users,
  Shield,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Pause,
  Play,
  Share2,
  Sparkles,
  Trophy,
  Award,
  AlertCircle,
  X,
  Edit2,
  Copy,
  Image as ImageIcon,
  Check,
  RefreshCw,
  Info,
  Mic,
  MicOff,
  VideoOff,
  Monitor,
  Volume2,
  VolumeX,
  MessageSquare,
  Send,
  AlertTriangle,
  RotateCcw,
  Hand,
  Terminal,
  Settings,
  Activity
} from 'lucide-react';

interface VideosPaneProps {
  user: User;
  videos: VideoItem[];
  onAddVideo: (titulo: string, descricao: string, url: string, base64Local: string | null) => void;
  onExcluirVideo: (id: number) => void;
  liveStreams?: LiveStreamItem[];
  onUpdateLiveStreams?: (streams: LiveStreamItem[]) => Promise<boolean | void> | void;
  onExcluirLiveStream?: (id: string) => Promise<boolean | void> | void;
  alunos?: Student[];
  turmas?: ClassUnit[];
  confrontoCampeonatos?: any[];
  onAddNotification?: (texto: string, para: string) => void;
  themeKey?: string;
}

export default function VideosPane({
  user,
  videos,
  onAddVideo,
  onExcluirVideo,
  liveStreams = [],
  onUpdateLiveStreams,
  onExcluirLiveStream,
  alunos = [],
  turmas = [],
  confrontoCampeonatos = [],
  onAddNotification,
  themeKey,
}: VideosPaneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sponsorFileInputRef = useRef<HTMLInputElement>(null);
  const liveRoomSponsorFileInputRef = useRef<HTMLInputElement>(null);
  const videoMediaRef = useRef<HTMLVideoElement>(null);
  const localMediaRef = useRef<MediaStream | null>(null);
  const screenShareSourceRef = useRef<MediaStream | null>(null);
  const cameraOverlayMediaRef = useRef<MediaStream | null>(null);
  const screenShareComposerRef = useRef<ArenaScreenShareComposer | null>(null);
  const screenShareEndedListenerRef = useRef<(() => void) | null>(null);
  const isStoppingScreenShareRef = useRef(false);
  const publisherPcRef = useRef<RTCPeerConnection | null>(null);
  const publisherReconnectRef = useRef<ArenaPublisherReconnectHandle | null>(null);
  const subscriberPcRef = useRef<RTCPeerConnection | null>(null);
  const remoteMediaRef = useRef<MediaStream | null>(null);
  const usageIntervalRef = useRef<number | null>(null);
  const admissionLogIdsRef = useRef<Set<string>>(new Set());
  const lastAdmissionLogsRefreshAtRef = useRef(0);

  const [selectedModuleTab, setSelectedModuleTab] = useState<'video_aulas' | 'ao_vivo'>('video_aulas');

  // Recorded Videos States
  const [selectedVideoName, setSelectedVideoName] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [url, setUrl] = useState('');
  const [localVideoBase64, setLocalVideoBase64] = useState<string | null>(null);
  const [confirmDeleteVideoId, setConfirmDeleteVideoId] = useState<number | null>(null);

  // Live Streams States
  const [isCreatingStreamModal, setIsCreatingStreamModal] = useState(false);
  const [editingStreamId, setEditingStreamId] = useState<string | null>(null);
  const [selectedActiveViewerStream, setSelectedActiveViewerStream] = useState<LiveStreamItem | null>(null);
  const [managingSponsorsStreamId, setManagingSponsorsStreamId] = useState<string | null>(null);
  const [deletingStreamConfirmItem, setDeletingStreamConfirmItem] = useState<LiveStreamItem | null>(null);
  const [isDeletingStream, setIsDeletingStream] = useState(false);

  // Live Media Room Interactive States & Mobile Camera Switching
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('user');
  const [isMicOn, setIsMicOn] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [cameraOverlayPosition, setCameraOverlayPosition] = useState<ArenaCameraOverlayPosition>('top-right');
  const [screenShareError, setScreenShareError] = useState('');
  const [activeRoomViewMode, setActiveRoomViewMode] = useState<'studio'>('studio');
  const [isLiveSponsorsDrawerOpen, setIsLiveSponsorsDrawerOpen] = useState(false);
  const [activeRoomTab, setActiveRoomTab] = useState<'chat' | 'participants' | 'logs'>('chat');
  const [streamQualityMode, setStreamQualityMode] = useState<'1080p' | '720p' | '480p'>('720p');
  const [isRecording, setIsRecording] = useState(false);
  const [isPublisher, setIsPublisher] = useState(false);
  const [isRemoteVideoActive, setIsRemoteVideoActive] = useState(false);
  const [streamVideoOrientation, setStreamVideoOrientation] = useState<ArenaVideoOrientation>('portrait');
  const [videoDimensions, setVideoDimensions] = useState({ width: 0, height: 0 });
  const [viewerConsentChecked, setViewerConsentChecked] = useState(false);
  const [viewerDisplayName, setViewerDisplayName] = useState(user.nome || '');
  const [externalLiveGateStream, setExternalLiveGateStream] = useState<LiveStreamItem | null>(null);
  const [activeParticipantEntries, setActiveParticipantEntries] = useState<{ id: string; name: string; color?: string }[]>([]);
  const [viewerAcceptanceId, setViewerAcceptanceId] = useState<string | null>(null);
  const [viewerConsentSaving, setViewerConsentSaving] = useState(false);
  const [viewerConsentError, setViewerConsentError] = useState('');
  const [viewerJoinRequested, setViewerJoinRequested] = useState(false);
  const [viewerPlaybackNeedsTap, setViewerPlaybackNeedsTap] = useState(false);
  const [sfuConnectionStatus, setSfuConnectionStatus] = useState('Aguardando conexão');
  const [arenaUsage, setArenaUsage] = useState<ArenaSfuUsage | null>(null);
  const [arenaViewerCount, setArenaViewerCount] = useState<number | null>(null);
  const [activeParticipantsList, setActiveParticipantsList] = useState<string[]>([]);
  const [handRaisedUsers, setHandRaisedUsers] = useState<string[]>([]);
  const [mutedParticipants, setMutedParticipants] = useState<string[]>([]);
  const [technicalLogs, setTechnicalLogs] = useState<{ id: string; timestamp: string; level: 'info' | 'warn' | 'error' | 'success'; message: string }[]>([]);
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    type: 'end_stream' | 'leave_room' | 'leave_viewer' | 'end_recording' | 'remove_participant' | 'mute_all' | null;
    participantName?: string;
    title?: string;
    message?: string;
    confirmAction?: () => void;
  }>({ open: false, type: null });

  const [liveChatMessages, setLiveChatMessages] = useState<
    { id: string; sender: string; text: string; time: string; color?: string | null; isAdmin?: boolean }[]
  >([
    { id: '1', sender: 'Sistema Arena', text: 'Bem-vindo ao Estúdio Arena — transmissão nativa da Arena.', time: 'Agora', isAdmin: true },
  ]);
  const [chatInputText, setChatInputText] = useState('');

  // Technical Diagnostics Logger
  const addTechnicalLog = (message: string, level: 'info' | 'warn' | 'error' | 'success' = 'info') => {
    const timestamp = new Date().toLocaleTimeString('pt-BR');
    setTechnicalLogs((prev) => [
      ...prev,
      { id: Math.random().toString(), timestamp, level, message },
    ]);
  };

  const handleAcceptViewerTerms = async () => {
    if (!selectedActiveViewerStream || !viewerConsentChecked || viewerConsentSaving) return;
    setViewerConsentSaving(true);
    setViewerConsentError('');
    try {
      const result = await acceptArenaLiveTerms(selectedActiveViewerStream.id, viewerDisplayName.trim(), user.token);
      setViewerAcceptanceId(result.acceptanceId);
      addTechnicalLog('✅ ' + (user.nome || 'Espectador') + ' confirmou a leitura das regras de acesso.', 'success');
    } catch (error) {
      setViewerConsentError((error as Error).message || 'Não foi possível registrar o aceite. Tente novamente.');
    } finally { setViewerConsentSaving(false); }
  };

  const handleSetStreamOrientation = async (orientation: ArenaVideoOrientation) => {
    if (!selectedActiveViewerStream) return;
    setStreamVideoOrientation(orientation);
    try {
      await setArenaStreamOrientation(selectedActiveViewerStream.id, orientation, user.token);
      addTechnicalLog('Orientação da transmissão alterada para ' + (orientation === 'landscape' ? 'horizontal' : 'vertical') + ' e sincronizada com os espectadores.', 'success');
    } catch (error) {
      addTechnicalLog('Não foi possível sincronizar a orientação: ' + ((error as Error).message || 'falha no servidor'), 'error');
    }
  };

  const handleActivateViewerPlayback = () => {
    const video = videoMediaRef.current;
    if (!video) return;
    void video.play().then(() => setViewerPlaybackNeedsTap(false)).catch(() => setViewerPlaybackNeedsTap(true));
  };

  // Form for Stream Creation/Editing
  const [streamForm, setStreamForm] = useState({
    titulo: '',
    descricao: '',
    dataHoraAgendada: getSaoPauloDateTimeLocal(),
    duracaoMinutos: 60,
    professorNome: user.nome || 'Mestre Responsável',
    publicoAlvo: 'todos' as LiveStreamItem['publicoAlvo'],
    visibilidade: 'publica' as 'publica' | 'privada',
    turmaTarget: '',
    categoriaTarget: '',
    usuariosTargetIds: [] as number[],
    isCampeonato: false,
    campeonatoId: '',
    tipoProvedor: 'estudio_arena' as 'google_meet' | 'estudio_arena' | 'zoom' | 'teams' | 'youtube' | 'vimeo',
    customMeetUrl: '',
  });

  // Compartilha uma URL direta somente quando a transmissão estiver configurada como pública.
  const handleCopyPublicArenaLink = async (stream: LiveStreamItem) => {
    const visibility = stream.visibilidade || (stream.publicoAlvo === 'todos' ? 'publica' : 'privada');
    if (visibility !== 'publica') {
      alert('Esta transmissão é privada e não possui link público.');
      return;
    }
    const shareUrl = `${window.location.origin}/?arenaLive=${encodeURIComponent(stream.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      alert('Link público da transmissão copiado!');
    } catch {
      alert(shareUrl);
    }
  };

  const handleEndArenaFromCard = async (stream: LiveStreamItem) => {
    try {
      await endArenaStream(stream.id, user.token);
    } catch (error) {
      alert(`Não foi possível encerrar a transmissão no servidor: ${(error as Error).message}`);
      return;
    }
    // O encerramento pelo card também precisa liberar a captura original,
    // a câmera sobreposta, o canvas e o requestAnimationFrame da composição.
    disposeScreenShareResources();
    publisherReconnectRef.current?.stop();
    publisherReconnectRef.current = null;
    publisherPcRef.current?.close();
    publisherPcRef.current = null;
    localMediaRef.current?.getTracks().forEach((track) => track.stop());
    localMediaRef.current = null;
    if (videoMediaRef.current) videoMediaRef.current.srcObject = null;
    setIsPublisher(false);
    setIsScreenSharing(false);
    setIsCameraOn(false);
    setIsMicOn(false);
    await handleChangeStreamStatus(stream.id, 'encerrada');
  };

  // Handler for Participants to Enter Stream
  const handleEnterStream = (stream: LiveStreamItem) => {
    if (isArenaStudio(stream)) {
      setSelectedActiveViewerStream(stream);
      return;
    }

    const streamUrl = getExternalStreamUrl(stream);
    if (!streamUrl) {
      if (isGoogleMeet(stream)) {
        alert('⚠️ O link do Google Meet para esta transmissão ainda não foi configurado pelo Administrador ou Professor responsável.');
      } else {
        alert(`⚠️ O link para a transmissão externa (${getProviderDisplayName(stream)}) ainda não foi configurado.`);
      }
      return;
    }

    setExternalLiveGateStream(stream);
  };

  // Handler for Admin to Edit Stream
  const handleEditStream = (stream: LiveStreamItem) => {
    setEditingStreamId(stream.id);
    setStreamForm({
      titulo: stream.titulo,
      descricao: stream.descricao,
      dataHoraAgendada: stream.dataHoraAgendada ? getSaoPauloDateTimeLocal(stream.dataHoraAgendada) : getSaoPauloDateTimeLocal(),
      duracaoMinutos: stream.duracaoMinutos || 60,
      professorNome: stream.professorNome || user.nome || 'Mestre Responsável',
      publicoAlvo: stream.publicoAlvo || 'todos',
      visibilidade: stream.visibilidade || ((stream.publicoAlvo || 'todos') === 'todos' ? 'publica' : 'privada'),
      turmaTarget: stream.turmaTarget || '',
      categoriaTarget: stream.categoriaTarget || '',
      usuariosTargetIds: stream.usuariosTargetIds || [],
      isCampeonato: !!stream.isCampeonato,
      campeonatoId: stream.campeonatoId ? String(stream.campeonatoId) : '',
      tipoProvedor: getStreamProvider(stream),
      customMeetUrl: isArenaStudio(stream) ? '' : (stream.meetUrl || ''),
    });
    setIsCreatingStreamModal(true);
  };

  // Sponsor Form State
  const [sponsorForm, setSponsorForm] = useState({
    nome: '',
    imagemUrl: '',
    localBase64: null as string | null,
    tempoExibicaoSegundos: 15,
  });

  const [copiedLink, setCopiedLink] = useState(false);

  const getThemeColorClass = (key?: string) => {
    switch (key) {
      case 'blue':
        return { text: 'text-blue-400', focusBorder: 'focus:border-blue-500', border: 'border-blue-500/20', bgGradient: 'from-blue-500 to-indigo-600' };
      case 'emerald':
        return { text: 'text-emerald-400', focusBorder: 'focus:border-emerald-500', border: 'border-emerald-500/20', bgGradient: 'from-emerald-500 to-teal-600' };
      case 'purple':
        return { text: 'text-purple-400', focusBorder: 'focus:border-purple-500', border: 'border-purple-500/20', bgGradient: 'from-purple-500 to-fuchsia-600' };
      case 'red':
        return { text: 'text-red-400', focusBorder: 'focus:border-red-500', border: 'border-red-500/20', bgGradient: 'from-red-500 to-rose-600' };
      case 'orange':
      default:
        return { text: 'text-orange-400', focusBorder: 'focus:border-orange-500', border: 'border-orange-500/20', bgGradient: 'from-orange-500 to-red-600' };
    }
  };
  const theme = getThemeColorClass(themeKey);

  // Sync selected viewer stream if liveStreams updates & emit join event
  useEffect(() => {
    if (selectedActiveViewerStream) {
      const updated = liveStreams.find((s) => s.id === selectedActiveViewerStream.id);
      if (updated) {
        setSelectedActiveViewerStream(updated);
      }

      const userName = user.nome || 'Atleta / Mestre';
      const roleLabel = user.tipo === 'admin' ? 'Administrador' : user.tipo === 'professor' ? 'Professor' : user.tipo === 'instrutor' ? 'Instrutor' : 'Aluno Spectador';

      // Nenhum indicador de mídia fica ativo sem uma faixa real capturada.
      setIsCameraOn(false);
      setIsMicOn(false);
      setIsScreenSharing(false);
      setIsRemoteVideoActive(false);
      setStreamVideoOrientation('portrait');
      setVideoDimensions({ width: 0, height: 0 });
      setViewerConsentChecked(false);
      setViewerDisplayName(user.nome || '');
      setActiveParticipantEntries([]);
      setViewerAcceptanceId(null);
      setViewerConsentSaving(false);
      setViewerConsentError('');
      setViewerJoinRequested(false);
      setViewerPlaybackNeedsTap(false);
      remoteMediaRef.current = null;
      admissionLogIdsRef.current.clear();
      setLiveChatMessages([
        { id: `welcome-${selectedActiveViewerStream.id}`, sender: 'Sistema Arena', text: 'Bem-vindo ao Estúdio Arena — transmissão nativa da Arena.', time: 'Agora', isAdmin: true },
      ]);

      setActiveParticipantsList((prev) => {
        const set = new Set([
          userName,
          selectedActiveViewerStream.professorNome || 'Mestre Responsável',
          ...prev,
        ]);
        return Array.from(set).filter(Boolean);
      });

      const arenaRoom = getArenaRoomId(selectedActiveViewerStream);
      addTechnicalLog(`📡 Ambiente do Estúdio Arena aberto (${selectedActiveViewerStream.titulo}). Sala interna: ${arenaRoom}. Usuário local: ${userName} [${roleLabel}]`, 'info');
      addTechnicalLog('🎥 Câmera local desativada até o operador autorizar o acesso ao dispositivo.', 'info');
      if (!ARENA_STUDIO_SFU_ENABLED) {
        addTechnicalLog('ℹ️ Servidor de transmissão indisponível neste ambiente.', 'warn');
      }
    }
  }, [selectedActiveViewerStream?.id]);

  // Mantém a sala selecionada sincronizada com o estado salvo no banco.
  useEffect(() => {
    if (!selectedActiveViewerStream) return;
    const updated = liveStreams.find((item) => item.id === selectedActiveViewerStream.id);
    if (updated && (updated.status !== selectedActiveViewerStream.status || updated.titulo !== selectedActiveViewerStream.titulo)) {
      setSelectedActiveViewerStream(updated);
    }
  }, [liveStreams, selectedActiveViewerStream?.id]);

  // Consulta participantes ativos e franquia do Estúdio diretamente no servidor.
  useEffect(() => {
    if (user.tipo !== 'admin' || selectedModuleTab !== 'ao_vivo') return;
    let active = true;
    const refresh = async () => {
      try {
        const usage = await getArenaMonthlyUsage(user.token);
        if (active) setArenaUsage(usage);
      } catch (error) {
        if (active) addTechnicalLog(`Não foi possível atualizar o medidor mensal: ${(error as Error).message}`, 'warn');
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user.tipo, user.token, selectedModuleTab]);

  // Atualiza a contagem real de espectadores da sala aberta.
  useEffect(() => {
    const stream = selectedActiveViewerStream;
    if (!stream || !isArenaStudio(stream)) {
      setArenaViewerCount(null);
      return;
    }
    let active = true;
    let requestInFlight = false;
    const refresh = async () => {
      if (requestInFlight) return;
      requestInFlight = true;
      try {
        const canReadAdmissionLogs = ['admin', 'professor', 'instrutor'].includes(String(user.tipo || '').toLowerCase());
        const includeAdmissionLogs = canReadAdmissionLogs
          && shouldRefreshArenaAdmissionLogs(lastAdmissionLogsRefreshAtRef.current);
        const state = await getArenaStreamState(stream.id, user.token, includeAdmissionLogs);
        if (active) {
          if (includeAdmissionLogs && Array.isArray(state.admissionLogs)) {
            lastAdmissionLogsRefreshAtRef.current = Date.now();
          }
          setArenaViewerCount(Number(state.viewers) || 0);
          setStreamVideoOrientation(state.videoOrientation === 'landscape' ? 'landscape' : 'portrait');
          if (state.usage) setArenaUsage(state.usage as ArenaSfuUsage);
          const admissionLogs = Array.isArray(state.admissionLogs) ? state.admissionLogs : [];
          admissionLogs.forEach((entry: any) => {
            const id = String(entry?.id || '');
            if (!id) return;
            const sessionHistory = Array.isArray(entry.sessionHistory) ? entry.sessionHistory : [];
            sessionHistory.forEach((session: any) => {
              const sessionId = String(session?.viewerSessionId || 'session');
              if (session?.disconnectedAt) {
                const key = `${id}:${sessionId}:disconnected`;
                if (!admissionLogIdsRef.current.has(key)) {
                  admissionLogIdsRef.current.add(key);
                  addTechnicalLog(String(entry.viewerName || 'Espectador') + ' perdeu a conexão com a transmissão.', 'warn');
                }
              } else if (session?.leftAt) {
                const key = `${id}:${sessionId}:left`;
                if (!admissionLogIdsRef.current.has(key)) {
                  admissionLogIdsRef.current.add(key);
                  addTechnicalLog(String(entry.viewerName || 'Espectador') + ' saiu da transmissão.', 'info');
                }
              }
            });
            const latestSessionHasHistory = sessionHistory.some((session: any) => String(session?.viewerSessionId || '') === String(entry?.viewerSessionId || ''));
            if (!latestSessionHasHistory) {
              const eventKey = id + (entry.disconnectedAt ? ':disconnected' : entry.leftAt ? ':left' : entry.enteredAt ? ':entered' : ':accepted');
              if (!admissionLogIdsRef.current.has(eventKey)) {
                admissionLogIdsRef.current.add(eventKey);
                const action = entry.disconnectedAt ? 'perdeu a conexão com a transmissão' : entry.leftAt ? 'saiu da transmissão' : entry.enteredAt ? 'aceitou as regras e entrou na transmissão' : 'aceitou as regras de acesso à transmissão';
                addTechnicalLog(String(entry.viewerName || 'Espectador') + ' ' + action + '.', entry.disconnectedAt ? 'warn' : entry.leftAt ? 'info' : entry.enteredAt ? 'success' : 'info');
              }
            }
          });
          const participants = Array.isArray(state.participants) ? state.participants : [];
          const participantEntries = participants.map((participant: any, index: number) => ({
            id: String(participant?.id || `viewer-${index}`),
            name: String(participant?.name || '').trim(),
            color: String(participant?.color || '#d4d4d8'),
          })).filter((participant: any) => participant.name);
          setActiveParticipantEntries([
            { id: 'arena-professor', name: stream.professorNome || 'Mestre Responsável', color: '#fb923c' },
            ...participantEntries,
            ...(isPublisher ? [{ id: 'arena-publisher', name: user.nome || 'Equipe da Arena', color: '#f97316' }] : []),
          ]);
          const participantNames = participantEntries.map((participant: any) => participant.name);
          setActiveParticipantsList(Array.from(new Set([
            stream.professorNome || 'Mestre Responsável',
            ...participantNames,
            ...(isPublisher ? [user.nome || 'Equipe da Arena'] : []),
          ])));
          const serverMessages = Array.isArray(state.chatMessages) ? state.chatMessages : [];
          setLiveChatMessages([
            { id: `welcome-${stream.id}`, sender: 'Sistema Arena', text: 'Bem-vindo ao Estúdio Arena — transmissão nativa da Arena.', time: 'Agora', isAdmin: true },
            ...serverMessages.map((message: any) => ({
              id: String(message.id),
              sender: String(message.sender || 'Espectador'),
              color: message.color || null,
              text: String(message.text || ''),
              time: message.createdAt ? new Date(message.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'Agora',
              isAdmin: Boolean(message.isAdmin),
            })),
          ]);
        }
      } catch {
        // A consulta de presença é eventual; falhas de rede não interrompem a mídia.
      } finally {
        requestInFlight = false;
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 4000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [selectedActiveViewerStream?.id, selectedActiveViewerStream?.status, user.token, user.nome, user.tipo, isPublisher]);

  // Espelha a orientação física do telefone do responsável para todos os espectadores.
  useEffect(() => {
    if (!isPublisher || !selectedActiveViewerStream) return;
    let lastOrientation: ArenaVideoOrientation | null = null;
    const syncDeviceOrientation = () => {
      if (isScreenSharing) return;
      const screenOrientation = (window.screen as any)?.orientation?.type as string | undefined;
      const landscape = screenOrientation ? screenOrientation.indexOf('landscape') >= 0 : window.matchMedia('(orientation: landscape)').matches;
      const next: ArenaVideoOrientation = landscape ? 'landscape' : 'portrait';
      if (next === lastOrientation) return;
      lastOrientation = next;
      void handleSetStreamOrientation(next);
    };
    const orientationApi = (window.screen as any)?.orientation;
    syncDeviceOrientation();
    orientationApi?.addEventListener?.('change', syncDeviceOrientation);
    window.addEventListener('orientationchange', syncDeviceOrientation);
    return () => {
      orientationApi?.removeEventListener?.('change', syncDeviceOrientation);
      window.removeEventListener('orientationchange', syncDeviceOrientation);
    };
  }, [isPublisher, isScreenSharing, selectedActiveViewerStream?.id]);

  const getPublisherVideoSender = (): RTCRtpSender | null => {
    const pc = publisherPcRef.current;
    if (!pc) return null;
    return pc.getSenders().find((sender) => sender.track?.kind === 'video')
      || pc.getTransceivers().find((transceiver) => transceiver.receiver.track?.kind === 'video')?.sender
      || null;
  };

  const replacePublishedVideoTrack = async (track: MediaStreamTrack | null): Promise<void> => {
    const pc = publisherPcRef.current;
    if (!pc) return;
    const sender = getPublisherVideoSender();
    if (!sender) throw new Error('A sala já está transmitindo sem uma faixa de vídeo disponível. Reinicie a publicação para habilitar a troca de vídeo.');
    await sender.replaceTrack(track);
  };

  const disposeScreenShareResources = () => {
    const display = screenShareSourceRef.current;
    const displayTrack = display?.getVideoTracks()[0];
    if (displayTrack && screenShareEndedListenerRef.current) {
      displayTrack.removeEventListener('ended', screenShareEndedListenerRef.current);
    }
    screenShareEndedListenerRef.current = null;
    display?.getTracks().forEach((track) => track.stop());
    cameraOverlayMediaRef.current?.getTracks().forEach((track) => track.stop());
    screenShareComposerRef.current?.stop();
    screenShareSourceRef.current = null;
    cameraOverlayMediaRef.current = null;
    screenShareComposerRef.current = null;
    isStoppingScreenShareRef.current = false;
  };

  const handleStopScreenShare = async (endedByBrowser = false) => {
    if (isStoppingScreenShareRef.current) return;
    isStoppingScreenShareRef.current = true;
    try {
      const display = screenShareSourceRef.current;
      const composer = screenShareComposerRef.current;
      const overlay = cameraOverlayMediaRef.current;
      const displayTrack = display?.getVideoTracks()[0];
      if (displayTrack && screenShareEndedListenerRef.current) displayTrack.removeEventListener('ended', screenShareEndedListenerRef.current);
      screenShareEndedListenerRef.current = null;
      const cameraTrack = overlay?.getVideoTracks().find((track) => track.readyState === 'live') || null;
      const compositeTrack = composer?.videoTrack || null;
      const media = localMediaRef.current || new MediaStream();
      try {
        await replacePublishedVideoTrack(cameraTrack);
      } catch (error) {
        addTechnicalLog('⚠️ Não foi possível trocar a faixa ao encerrar o compartilhamento: ' + ((error as Error).message || 'falha no SFU'), 'error');
      }
      if (compositeTrack && media.getTracks().some((track) => track.id === compositeTrack.id)) media.removeTrack(compositeTrack);
      if (cameraTrack && !media.getTracks().some((track) => track.id === cameraTrack.id)) media.addTrack(cameraTrack);
      composer?.stop();
      display?.getTracks().forEach((track) => track.stop());
      if (!cameraTrack) overlay?.getTracks().forEach((track) => track.stop());
      screenShareSourceRef.current = null;
      cameraOverlayMediaRef.current = null;
      screenShareComposerRef.current = null;
      localMediaRef.current = media;
      setIsScreenSharing(false);
      setIsCameraOn(Boolean(cameraTrack));
      setIsMicOn(media.getAudioTracks().some((track) => track.readyState === 'live' && track.enabled));
      if (videoMediaRef.current) {
        videoMediaRef.current.srcObject = media;
        if (cameraTrack) void videoMediaRef.current.play().catch(() => {});
      }
      addTechnicalLog(endedByBrowser
        ? '🖥️ O navegador encerrou o compartilhamento de tela.'
        : '🖥️ Compartilhamento encerrado. A câmera voltou a ser a imagem principal.',
        endedByBrowser ? 'warn' : 'success');
    } finally {
      isStoppingScreenShareRef.current = false;
    }
  };

  const handleDisableCamera = () => {
    if (isScreenSharing) {
      screenShareComposerRef.current?.setCameraStream(null);
      cameraOverlayMediaRef.current?.getTracks().forEach((track) => track.stop());
      cameraOverlayMediaRef.current = null;
      setIsCameraOn(false);
      addTechnicalLog('🎥 Câmera removida da sobreposição; a tela continua sendo transmitida.', 'info');
      return;
    }
    setIsCameraOn(false);
    addTechnicalLog('🎥 Câmera desativada.', 'info');
  };

  const handleEnableCamera = async () => {
    if (!['admin', 'professor', 'instrutor'].includes(String(user.tipo || '').toLowerCase())) {
      alert('🔒 Alunos entram na sala exclusivamente como espectadores. A câmera é reservada à equipe autorizada.');
      return;
    }
    setScreenShareError('');
    let stream: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador não disponibiliza acesso à câmera. Verifique HTTPS e atualize o navegador.');
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: cameraFacingMode },
          width: { ideal: streamQualityMode === '1080p' ? 1920 : streamQualityMode === '720p' ? 1280 : 854 },
          height: { ideal: streamQualityMode === '1080p' ? 1080 : streamQualityMode === '720p' ? 720 : 480 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      const nextTrack = stream.getVideoTracks()[0];
      if (!nextTrack) throw new Error('A câmera não retornou uma imagem disponível.');
      if (isScreenSharing) {
        const composer = screenShareComposerRef.current;
        if (!composer) throw new Error('A composição da transmissão não está disponível. Reinicie o compartilhamento.');
        const previous = cameraOverlayMediaRef.current;
        composer.setCameraStream(stream, cameraFacingMode === 'user');
        cameraOverlayMediaRef.current = stream;
        stream = null;
        previous?.getTracks().forEach((track) => track.stop());
        setIsCameraOn(true);
        addTechnicalLog('🎥 Câmera ativada como sobreposição da tela.', 'success');
        return;
      }
      const media = localMediaRef.current || new MediaStream();
      const previousTracks = media.getVideoTracks();
      await replacePublishedVideoTrack(nextTrack);
      previousTracks.forEach((track) => { media.removeTrack(track); if (track !== nextTrack) track.stop(); });
      media.addTrack(nextTrack);
      localMediaRef.current = media;
      stream = null;
      setIsCameraOn(true);
      if (videoMediaRef.current) {
        videoMediaRef.current.srcObject = media;
        void videoMediaRef.current.play().catch(() => {});
      }
      addTechnicalLog('🎥 Câmera pronta para a transmissão do Estúdio Arena.', 'success');
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      const message = (error as Error).message || 'Permissão para câmera não concedida ou dispositivo indisponível.';
      setScreenShareError(message);
      addTechnicalLog('⚠️ Falha ao ativar a câmera: ' + message, 'error');
    }
  };

  const handleFlipCamera = async () => {
    const nextFacingMode = cameraFacingMode === 'user' ? 'environment' : 'user';
    setCameraFacingMode(nextFacingMode);
    if (!isCameraOn) {
      addTechnicalLog('🔄 Próxima captura configurada para câmera ' + (nextFacingMode === 'user' ? 'frontal' : 'traseira') + '.', 'info');
      return;
    }
    let stream: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador não permite alternar a câmera.');
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { exact: nextFacingMode },
          width: { ideal: streamQualityMode === '1080p' ? 1920 : streamQualityMode === '720p' ? 1280 : 854 },
          height: { ideal: streamQualityMode === '1080p' ? 1080 : streamQualityMode === '720p' ? 720 : 480 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      const nextTrack = stream.getVideoTracks()[0];
      if (!nextTrack) throw new Error('A câmera selecionada não retornou vídeo.');
      if (isScreenSharing) {
        const composer = screenShareComposerRef.current;
        if (!composer) throw new Error('A composição de tela e câmera não está disponível.');
        const previous = cameraOverlayMediaRef.current;
        composer.setCameraStream(stream, nextFacingMode === 'user');
        cameraOverlayMediaRef.current = stream;
        stream = null;
        previous?.getTracks().forEach((track) => track.stop());
      } else {
        const media = localMediaRef.current || new MediaStream();
        const previousTracks = media.getVideoTracks();
        await replacePublishedVideoTrack(nextTrack);
        previousTracks.forEach((track) => { media.removeTrack(track); if (track !== nextTrack) track.stop(); });
        media.addTrack(nextTrack);
        localMediaRef.current = media;
        stream = null;
        if (videoMediaRef.current) videoMediaRef.current.srcObject = media;
      }
      addTechnicalLog('✅ Câmera alternada para ' + (nextFacingMode === 'user' ? 'frontal' : 'traseira') + '.', 'success');
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      addTechnicalLog('⚠️ Falha ao alternar câmera: ' + ((error as Error).message || 'dispositivo indisponível'), 'error');
      alert('Não foi possível alternar a câmera. Verifique se existe outra câmera disponível.');
    }
  };

  const handleEnableScreenShare = async () => {
    if (!['admin', 'professor', 'instrutor'].includes(String(user.tipo || '').toLowerCase())) {
      alert('🔒 Apenas a equipe autorizada pode compartilhar a tela.');
      return;
    }
    setScreenShareError('');
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      const message = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
        ? 'Este navegador móvel não oferece captura de tela pelo site. A câmera frontal continua disponível; para transmitir a tela inteira, use um dispositivo/navegador com suporte ou um aplicativo nativo com permissão do sistema.'
        : 'Este navegador não oferece captura de tela. Atualize o navegador e use uma conexão HTTPS.';
      setScreenShareError(message);
      addTechnicalLog('⚠️ Compartilhamento de tela indisponível neste navegador.', 'warn');
      return;
    }
    let display: MediaStream | null = null;
    let composer: ArenaScreenShareComposer | null = null;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 } },
        audio: false,
      });
      const displayTrack = display.getVideoTracks()[0];
      if (!displayTrack) throw new Error('O navegador não retornou vídeo da tela selecionada.');
      const media = localMediaRef.current || new MediaStream();
      const previousVideoTracks = media.getVideoTracks();
      const reusableCamera = isCameraOn
        ? previousVideoTracks.find((track) => track.readyState === 'live' && track.enabled) || null
        : null;
      const cameraStream = reusableCamera ? new MediaStream([reusableCamera]) : null;
      composer = await createArenaScreenShareComposer(display, cameraStream, cameraFacingMode === 'user', cameraOverlayPosition);
      await replacePublishedVideoTrack(composer.videoTrack);
      previousVideoTracks.forEach((track) => { media.removeTrack(track); if (track !== reusableCamera) track.stop(); });
      media.addTrack(composer.videoTrack);
      localMediaRef.current = media;
      screenShareSourceRef.current = display;
      cameraOverlayMediaRef.current = cameraStream;
      screenShareComposerRef.current = composer;
      const settings = displayTrack.getSettings();
      const width = Number(settings.width) || 1280;
      const height = Number(settings.height) || 720;
      const orientation: ArenaVideoOrientation = width >= height ? 'landscape' : 'portrait';
      setStreamVideoOrientation(orientation);
      if (selectedActiveViewerStream) void setArenaStreamOrientation(selectedActiveViewerStream.id, orientation, user.token).catch(() => {});
      const onEnded = () => { void handleStopScreenShare(true); };
      screenShareEndedListenerRef.current = onEnded;
      displayTrack.addEventListener('ended', onEnded, { once: true });
      display = null;
      composer = null;
      setIsScreenSharing(true);
      setIsCameraOn(Boolean(reusableCamera));
      if (videoMediaRef.current) {
        videoMediaRef.current.srcObject = media;
        void videoMediaRef.current.play().catch(() => {});
      }
      addTechnicalLog(reusableCamera
        ? '🖥️ Tela compartilhada com câmera sobreposta. Escolha a posição nos controles.'
        : '🖥️ Tela compartilhada. Ative a câmera para exibir seu rosto em um dos quatro cantos.',
        'success');
    } catch (error) {
      composer?.stop();
      display?.getTracks().forEach((track) => track.stop());
      const name = (error as Error).name;
      const message = name === 'NotAllowedError'
        ? 'Compartilhamento cancelado ou permissão não concedida.'
        : (error as Error).message || 'Não foi possível compartilhar a tela neste dispositivo.';
      setScreenShareError(message);
      addTechnicalLog('⚠️ Falha ao compartilhar tela: ' + message, 'error');
    }
  };

  const handleSetCameraOverlayPosition = (position: ArenaCameraOverlayPosition) => {
    setCameraOverlayPosition(position);
    screenShareComposerRef.current?.setPosition(position);
  };

  // Student Raise Hand / Request Mic
  const handleToggleRaiseHand = () => {
    const userName = user.nome || 'Aluno';
    const isHandUp = handRaisedUsers.includes(userName);
    if (isHandUp) {
      setHandRaisedUsers((prev) => prev.filter((u) => u !== userName));
      addTechnicalLog(`✋ ${userName} baixou a mão.`, 'info');
    } else {
      setHandRaisedUsers((prev) => [...prev, userName]);
      setLiveChatMessages((prev) => [
        ...prev,
        {
          id: `hand-${Date.now()}`,
          sender: 'Sistema Arena',
          text: `✋ ${userName} levantou a mão e solicitou permissão de fala no Estúdio Arena!`,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
          isAdmin: true,
        },
      ]);
      addTechnicalLog(`✋ ${userName} levantou a mão.`, 'warn');
    }
  };

  // Confirmation Trigger Functions for Critical Actions
  const triggerConfirmEndStream = () => {
    setConfirmModal({
      open: true,
      type: 'end_stream',
      title: '🔴 Encerrar Sessão do Estúdio Arena?',
      message: 'Esta ação encerrará a transmissão para todos os espectadores.',
      confirmAction: () => {
        void (async () => {
          if (selectedActiveViewerStream) {
            try {
              await endArenaStream(selectedActiveViewerStream.id, user.token);
            } catch (error) {
              addTechnicalLog(`Aviso ao encerrar a sessão no SFU: ${(error as Error).message}`, 'warn');
            }
            disposeScreenShareResources();
            publisherReconnectRef.current?.stop();
            publisherReconnectRef.current = null;
            publisherPcRef.current?.close();
            publisherPcRef.current = null;
            localMediaRef.current?.getTracks().forEach((track) => track.stop());
            localMediaRef.current = null;
            setIsPublisher(false);
            setIsCameraOn(false);
            setIsMicOn(false);
            await handleChangeStreamStatus(selectedActiveViewerStream.id, 'encerrada');
            addTechnicalLog('🔴 Transmissão do Estúdio Arena encerrada.', 'warn');
          }
          setConfirmModal({ open: false, type: null });
        })();
      },
    });
  };

  const triggerConfirmLeaveRoom = () => {
    setConfirmModal({
      open: true,
      type: 'leave_room',
      title: '🚪 Sair do Estúdio Arena?',
      message: 'Você será desconectado da chamada ao vivo e retornará ao catálogo de vídeo aulas.',
      confirmAction: () => {
        void (async () => {
          if (isPublisher && selectedActiveViewerStream) {
            try { await endArenaStream(selectedActiveViewerStream.id, user.token); } catch {}
            await handleChangeStreamStatus(selectedActiveViewerStream.id, 'encerrada');
          }
          disposeScreenShareResources();
          publisherReconnectRef.current?.stop();
          publisherReconnectRef.current = null;
          publisherPcRef.current?.close();
          publisherPcRef.current = null;
          localMediaRef.current?.getTracks().forEach((track) => track.stop());
          localMediaRef.current = null;
          setIsPublisher(false);
          addTechnicalLog(`🚪 ${user.nome} desconectou-se do Estúdio Arena.`, 'info');
          setSelectedActiveViewerStream(null);
          setConfirmModal({ open: false, type: null });
        })();
      },
    });
  };

  const triggerConfirmLeaveViewer = () => {
    setConfirmModal({
      open: true,
      type: 'leave_viewer',
      title: '🚪 Sair da transmissão?',
      message: 'Deseja realmente sair desta transmissão ao vivo? A conexão será encerrada e esta visualização será fechada ou retornará à tela anterior.',
      confirmAction: () => {
        setConfirmModal({ open: false, type: null });
        setViewerJoinRequested(false);
        setSelectedActiveViewerStream(null);
        setViewerAcceptanceId(null);
        setIsRemoteVideoActive(false);
        setViewerPlaybackNeedsTap(false);
        remoteMediaRef.current = null;
        if (videoMediaRef.current) videoMediaRef.current.srcObject = null;

        // Fecha a aba/janela quando o navegador permite. No APK/PWA ou em abas
        // que bloqueiam window.close(), usa o histórico para voltar à tela anterior.
        const hasPreviousPage = window.history.length > 1;
        window.close();
        window.setTimeout(() => {
          if (window.closed) return;
          if (hasPreviousPage) window.history.back();
        }, 180);
      },
    });
  };

  const triggerConfirmRemoveParticipant = (pName: string) => {
    setConfirmModal({
      open: true,
      type: 'remove_participant',
      participantName: pName,
      title: `🚫 Remover ${pName} da Sala?`,
      message: `Tem certeza que deseja remover "${pName}" do Estúdio Arena? O participante será desconectado imediatamente.`,
      confirmAction: () => {
        setActiveParticipantsList((prev) => prev.filter((n) => n !== pName));
        setLiveChatMessages((prev) => [
          ...prev,
          {
            id: `remove-${Date.now()}`,
            sender: 'Sistema Arena',
            text: `🚫 ${pName} foi removido da sala pelo Administrador.`,
            time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
            isAdmin: true,
          },
        ]);
        addTechnicalLog(`🚫 Participante "${pName}" removido pelo Administrador.`, 'warn');
        setConfirmModal({ open: false, type: null });
      },
    });
  };

  const triggerConfirmMuteAll = () => {
    setConfirmModal({
      open: true,
      type: 'mute_all',
      title: '🎙️ Silenciar Todos os Alunos?',
      message: 'Esta ação irá desativar imediatamente o microfone de todos os alunos e espectadores na sala.',
      confirmAction: () => {
        const studentNames = activeParticipantsList.filter(
          (n) => n !== user.nome && n !== selectedActiveViewerStream?.professorNome
        );
        setMutedParticipants((prev) => Array.from(new Set([...prev, ...studentNames])));
        setLiveChatMessages((prev) => [
          ...prev,
          {
            id: `muteall-${Date.now()}`,
            sender: 'Sistema Arena',
            text: '🎙️ O Administrador silenciou o microfone de todos os alunos.',
            time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
            isAdmin: true,
          },
        ]);
        addTechnicalLog('🎙️ Todos os alunos silenciados pelo Administrador.', 'warn');
        setConfirmModal({ open: false, type: null });
      },
    });
  };

  const handleChangeStreamQuality = async (quality: '1080p' | '720p' | '480p') => {
    setStreamQualityMode(quality);
    const preset = {
      '1080p': { width: 1920, height: 1080, bitrate: 2_500_000 },
      '720p': { width: 1280, height: 720, bitrate: 1_250_000 },
      '480p': { width: 854, height: 480, bitrate: 650_000 },
    }[quality];

    try {
      const videoTrack = localMediaRef.current?.getVideoTracks().find((track) => track.readyState === 'live');
      if (videoTrack) {
        await videoTrack.applyConstraints({
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: 24, max: 30 },
        });
      }
      const sender = publisherPcRef.current?.getSenders().find((item) => item.track?.kind === 'video');
      if (sender) {
        const parameters = sender.getParameters();
        parameters.encodings = parameters.encodings?.length ? parameters.encodings : [{}];
        parameters.encodings[0].maxBitrate = preset.bitrate;
        await sender.setParameters(parameters);
        addTechnicalLog(`Qualidade ${quality} aplicada à faixa e ao envio da transmissão.`, 'success');
      } else if (videoTrack) {
        addTechnicalLog(`Resolução da câmera ajustada para ${quality}; o limite de envio será aplicado ao iniciar a transmissão.`, 'success');
      } else {
        addTechnicalLog(`Qualidade ${quality} selecionada para a próxima captura de vídeo.`, 'info');
      }
    } catch (error) {
      addTechnicalLog(`Não foi possível aplicar totalmente ${quality}: ${(error as Error).message}`, 'warn');
    }
  };

  const handleStartArenaTransmission = async () => {
    if (!selectedActiveViewerStream) return;
    if (!['admin', 'professor', 'instrutor'].includes(user.tipo)) {
      alert('Apenas a equipe autorizada pode iniciar uma transmissão.');
      return;
    }

    setSfuConnectionStatus('Preparando câmera, microfone e conexão...');
    try {
      let media = localMediaRef.current;
      const liveTracks = media?.getTracks().filter((track) => track.readyState === 'live') || [];
      const hasVideo = liveTracks.some((track) => track.kind === 'video');
      const hasAudio = liveTracks.some((track) => track.kind === 'audio');
      if (!hasVideo || !hasAudio) {
        const additionalMedia = await navigator.mediaDevices.getUserMedia({
          video: !hasVideo ? {
            facingMode: cameraFacingMode,
            width: { ideal: streamQualityMode === '1080p' ? 1920 : streamQualityMode === '720p' ? 1280 : 854 },
            height: { ideal: streamQualityMode === '1080p' ? 1080 : streamQualityMode === '720p' ? 720 : 480 },
            frameRate: { ideal: 24, max: 30 },
          } : false,
          audio: !hasAudio ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true } : false,
        });
        media = new MediaStream([...liveTracks, ...additionalMedia.getTracks()]);
        localMediaRef.current = media;
        if (!hasVideo) setIsCameraOn(true);
        media.getAudioTracks().forEach((track) => { track.enabled = isMicOn; });
      }
      if (!media) throw new Error('Não foi possível capturar áudio ou vídeo para iniciar a transmissão.');
      if (videoMediaRef.current) videoMediaRef.current.srcObject = media;

      const connection = await publishArenaMedia(selectedActiveViewerStream.id, media, user.token, streamQualityMode);
      publisherPcRef.current?.close();
      publisherPcRef.current = connection.pc;
      setIsPublisher(true);
      setIsCameraOn(isScreenSharing ? Boolean(cameraOverlayMediaRef.current?.getVideoTracks().some((track) => track.readyState === 'live')) : media.getVideoTracks().some((track) => track.readyState === 'live' && track.enabled));
      setIsMicOn(media.getAudioTracks().some((track) => track.readyState === 'live' && track.enabled));
      setSfuConnectionStatus('Transmissão conectada');
      const sharedDisplayTrack = screenShareSourceRef.current?.getVideoTracks().find((track) => track.readyState === 'live') || null;
      const sharedDisplaySettings = sharedDisplayTrack?.getSettings();
      const sharedWidth = Number(sharedDisplaySettings?.width);
      const sharedHeight = Number(sharedDisplaySettings?.height);
      const screenOrientation = (window.screen as any)?.orientation?.type as string | undefined;
      const initialOrientation: ArenaVideoOrientation = sharedDisplayTrack
        ? (sharedWidth > 0 && sharedHeight > 0
          ? (sharedWidth >= sharedHeight ? 'landscape' : 'portrait')
          : streamVideoOrientation)
        : (screenOrientation
          ? (screenOrientation.indexOf('landscape') >= 0 ? 'landscape' : 'portrait')
          : (window.matchMedia('(orientation: landscape)').matches ? 'landscape' : 'portrait'));
      setStreamVideoOrientation(initialOrientation);
      await setArenaStreamOrientation(selectedActiveViewerStream.id, initialOrientation, user.token).catch(() => {});
      let statusPersisted = await handleChangeStreamStatus(selectedActiveViewerStream.id, 'ao_vivo');
      for (let attempt = 2; !statusPersisted && attempt <= 3; attempt += 1) {
        addTechnicalLog(`A transmissão está conectada. Tentando sincronizar o status AO VIVO no servidor (tentativa ${attempt}/3)...`, 'warn');
        await new Promise<void>((resolve) => window.setTimeout(resolve, 700));
        statusPersisted = await handleChangeStreamStatus(selectedActiveViewerStream.id, 'ao_vivo');
      }
      if (!statusPersisted) {
        setSfuConnectionStatus('Transmissão conectada — sincronização do status pendente');
        addTechnicalLog('⚠️ A mídia está sendo transmitida, mas o servidor ainda não confirmou o status AO VIVO. O destaque público da tela de login só será ativado após essa sincronização.', 'error');
      } else {
        setSfuConnectionStatus('Transmissão conectada');
      }
      publisherReconnectRef.current?.stop();
      publisherReconnectRef.current = startArenaPublisherReconnect(
        selectedActiveViewerStream.id,
        media,
        user.token,
        streamQualityMode,
        connection,
        (status) => setSfuConnectionStatus(status),
        (recoveredConnection) => {
          publisherPcRef.current = recoveredConnection.pc;
          setSfuConnectionStatus('Transmissão reconectada e sincronizada.');
          addTechnicalLog('✅ A live recuperou o sinal automaticamente, sem encerrar ou recriar a sala.', 'success');
        },
      );
      addTechnicalLog('✅ Estúdio Arena conectado ao Cloudflare Realtime SFU. Áudio e vídeo publicados.', 'success');
    } catch (error) {
      setSfuConnectionStatus('Falha ao iniciar');
      addTechnicalLog(`⚠️ Falha ao iniciar o Estúdio Arena: ${(error as Error).message}`, 'error');
      alert((error as Error).message || 'Não foi possível iniciar a transmissão.');
    }
  };

  // Conecta espectadores ao SFU e reconecta automaticamente após oscilações de rede.
  useEffect(() => {
    const stream = selectedActiveViewerStream;
    if (!stream || !isArenaStudio(stream) || stream.status !== 'ao_vivo' || isPublisher || !viewerAcceptanceId || !viewerJoinRequested) return;
    let cancelled = false;
    let manager: ArenaViewerReconnectHandle | null = null;
    manager = startArenaViewerReconnect(
      stream.id,
      (remoteStream) => {
        if (cancelled) return;
        remoteMediaRef.current = remoteStream;
        if (videoMediaRef.current) {
          videoMediaRef.current.srcObject = remoteStream;
          void videoMediaRef.current.play().then(() => setViewerPlaybackNeedsTap(false)).catch(() => setViewerPlaybackNeedsTap(true));
        }
        setIsRemoteVideoActive(remoteStream.getVideoTracks().some((track) => track.readyState === 'live'));
      },
      user.token,
      viewerAcceptanceId,
      (status) => {
        if (!cancelled) {
          setSfuConnectionStatus(status);
          if (status.includes('instável') || status.includes('Reconectando') || status.includes('Sinal perdido') || status.startsWith('Conexão perdida')) setIsRemoteVideoActive(false);
          if (status.startsWith('Conexão perdida')) addTechnicalLog('A reconexão automática chegou ao limite. Use tentar novamente para voltar à transmissão.', 'warn');
        }
      },
      (connection) => {
        if (cancelled) return;
        subscriberPcRef.current = connection.pc;
        setSfuConnectionStatus('Assistindo ao vivo');
        addTechnicalLog('✅ Conectado à transmissão nativa do Estúdio Arena.', 'success');
        if (usageIntervalRef.current !== null) window.clearInterval(usageIntervalRef.current);
        usageIntervalRef.current = window.setInterval(async () => {
          if (cancelled) return;
          try {
            const cumulativeBytes = await getArenaReceivedBytes(connection.pc);
            const result = await reportArenaUsage(stream.id, connection.sessionId, connection.viewerKey, cumulativeBytes, user.token);
            setArenaUsage(result.usage);
            if (result.shouldEndStream) {
              setSfuConnectionStatus('Transmissão encerrada para proteger a franquia mensal');
              alert('A transmissão foi encerrada automaticamente para proteger a franquia mensal do Estúdio Arena.');
            }
            if (result.usage.warning !== 'normal') setSfuConnectionStatus(`Consumo mensal: ${result.usage.percent.toFixed(1)}%`);
          } catch (error) {
            addTechnicalLog(`Aviso ao contabilizar tráfego do Estúdio Arena: ${(error as Error).message}`, 'warn');
          }
        }, 15000);
      },
    );
    return () => {
      cancelled = true;
      manager?.stop();
      if (usageIntervalRef.current !== null) {
        window.clearInterval(usageIntervalRef.current);
        usageIntervalRef.current = null;
      }
      subscriberPcRef.current = null;
      setIsRemoteVideoActive(false);
    };
  }, [selectedActiveViewerStream?.id, selectedActiveViewerStream?.status, isPublisher, user.token, viewerAcceptanceId, viewerJoinRequested]);

  useEffect(() => {
    return () => {
      disposeScreenShareResources();
      localMediaRef.current?.getTracks().forEach((track) => track.stop());
      localMediaRef.current = null;
    };
  }, [selectedActiveViewerStream?.id]);

  useEffect(() => {
    if (!selectedActiveViewerStream) {
      publisherReconnectRef.current?.stop();
      publisherReconnectRef.current = null;
      publisherPcRef.current?.close();
      publisherPcRef.current = null;
      localMediaRef.current?.getTracks().forEach((track) => track.stop());
      localMediaRef.current = null;
      setIsPublisher(false);
      setIsCameraOn(false);
      setIsMicOn(false);
      setIsRemoteVideoActive(false);
      setViewerJoinRequested(false);
      remoteMediaRef.current = null;
      setSfuConnectionStatus('Aguardando conexão');
      if (videoMediaRef.current) videoMediaRef.current.srcObject = null;
    }
  }, [selectedActiveViewerStream?.id]);

  useEffect(() => {
    localMediaRef.current?.getAudioTracks().forEach((track) => { track.enabled = isMicOn; });
    // A faixa publicada durante o compartilhamento é o canvas composto; não a desative junto com a câmera.
    if (!isScreenSharing) localMediaRef.current?.getVideoTracks().forEach((track) => { track.enabled = isCameraOn; });
  }, [isMicOn, isCameraOn, isScreenSharing]);

  // Não abrir câmera automaticamente: quem transmite autoriza o dispositivo ao iniciar a live.

  const handleLocalVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 25 * 1024 * 1024) {
        alert('⚠️ O arquivo de vídeo é muito grande (limite de 25MB para armazenamento local). Considere usar link do YouTube.');
        return;
      }
      setSelectedVideoName(file.name);
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setLocalVideoBase64(event.target.result as string);
          setUrl('');
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAddVideoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo) {
      alert('Preencha o título do vídeo!');
      return;
    }
    if (!url && !localVideoBase64) {
      alert('Insira uma URL do YouTube ou selecione um arquivo de vídeo local!');
      return;
    }

    onAddVideo(titulo, descricao, url, localVideoBase64);
    alert('Vídeo aula adicionada à biblioteca com sucesso!');
    setTitulo('');
    setDescricao('');
    setUrl('');
    setLocalVideoBase64(null);
  };

  // Helper to save live streams
  const saveLiveStreams = (newList: LiveStreamItem[]) => {
    return onUpdateLiveStreams?.(newList);
  };

  // Create / Edit Live Stream
  const handleSaveStreamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const provider = getStreamProvider(streamForm.tipoProvedor);
    const validation = validateLiveStreamForm(provider, {
      titulo: streamForm.titulo,
      customMeetUrl: streamForm.customMeetUrl,
    });

    if (!validation.valid) {
      alert(validation.error || 'Por favor, revise os dados da transmissão.');
      return;
    }

    const targetChamp = confrontoCampeonatos.find((c) => String(c.id) === String(streamForm.campeonatoId));
    if (streamForm.isCampeonato && !targetChamp) {
      alert('Selecione o Campeonato Oficial correspondente. Esse vínculo é necessário para o destaque AO VIVO aparecer no botão Campeonatos da tela de login.');
      return;
    }
    const isArena = isArenaStudio(provider);
    const externalUrl = isArena ? '' : formatExternalUrl(streamForm.customMeetUrl);

    if (editingStreamId) {
      // Edit existing
      const updatedList = liveStreams.map((s) => {
        if (s.id === editingStreamId) {
          // Keep existing arenaRoomId stable if arena studio, or assign one if missing
          const stableArenaRoomId = isArena ? ensureArenaRoomId(s) : s.arenaRoomId;

          return {
            ...s,
            titulo: streamForm.titulo,
            descricao: streamForm.descricao,
            dataHoraAgendada: new Date(streamForm.dataHoraAgendada).toISOString(),
            duracaoMinutos: Number(streamForm.duracaoMinutos) || 60,
            professorNome: streamForm.professorNome,
            publicoAlvo: streamForm.publicoAlvo,
            visibilidade: streamForm.visibilidade,
            turmaTarget: streamForm.turmaTarget,
            categoriaTarget: streamForm.categoriaTarget,
            usuariosTargetIds: streamForm.usuariosTargetIds,
            isCampeonato: streamForm.isCampeonato,
            campeonatoId: streamForm.campeonatoId,
            campeonatoNome: targetChamp?.title || '',
            tipoProvedor: provider,
            arenaRoomId: stableArenaRoomId,
            meetUrl: isArena ? '' : (externalUrl || s.meetUrl || ''),
          };
        }
        return s;
      });
      const saved = await saveLiveStreams(updatedList);
      if (saved === false) return;
      alert('Transmissão atualizada com sucesso!');
    } else {
      // Create new
      const newStream: LiveStreamItem = {
        id: `stream-${Date.now()}`,
        titulo: streamForm.titulo,
        descricao: streamForm.descricao,
        dataHoraAgendada: new Date(streamForm.dataHoraAgendada).toISOString(),
        duracaoMinutos: Number(streamForm.duracaoMinutos) || 60,
        professorNome: streamForm.professorNome,
        status: 'agendada',
        publicoAlvo: streamForm.publicoAlvo,
        visibilidade: streamForm.visibilidade,
        turmaTarget: streamForm.turmaTarget,
        categoriaTarget: streamForm.categoriaTarget,
        usuariosTargetIds: streamForm.usuariosTargetIds,
        tipoProvedor: provider,
        arenaRoomId: isArena ? generateArenaRoomId() : undefined,
        meetUrl: isArena ? '' : externalUrl,
        meetSpaceName: isArena ? undefined : `spaces/arena-${Date.now()}`,
        diasRetencao: 15,
        isCampeonato: streamForm.isCampeonato,
        campeonatoId: streamForm.campeonatoId,
        campeonatoNome: targetChamp?.title || '',
        patrocinadores: [],
        createdAt: new Date().toISOString(),
      };

      const updatedList = [newStream, ...liveStreams];
      const saved = await saveLiveStreams(updatedList);
      if (saved === false) return;

      // Trigger automatic notification for targeted audience
      if (onAddNotification) {
        const providerName = getProviderDisplayName(newStream);
        const notifText = `🔴 NOVA TRANSMISSÃO AGENDADA (${providerName}): "${newStream.titulo}" para ${new Date(newStream.dataHoraAgendada).toLocaleString('pt-BR')} com ${newStream.professorNome}.`;
        const targetAudienceLabel =
          newStream.publicoAlvo === 'todos'
            ? 'Todos os alunos'
            : newStream.publicoAlvo === 'turma'
            ? `Turma ${newStream.turmaTarget}`
            : newStream.publicoAlvo === 'professores'
            ? 'Professores'
            : 'Membros autorizados';
        onAddNotification(notifText, targetAudienceLabel);
      }

      alert('🔴 Nova Transmissão agendada com sucesso!');
    }

    setIsCreatingStreamModal(false);
    setEditingStreamId(null);
    setStreamForm({
      titulo: '',
      descricao: '',
      dataHoraAgendada: getSaoPauloDateTimeLocal(),
      duracaoMinutos: 60,
      professorNome: user.nome || 'Mestre Responsável',
      publicoAlvo: 'todos',
      visibilidade: 'publica',
      turmaTarget: '',
      categoriaTarget: '',
      usuariosTargetIds: [],
      isCampeonato: false,
      campeonatoId: '',
      tipoProvedor: 'estudio_arena',
      customMeetUrl: '',
    });
  };

  // Change status of live stream (Iniciar, Pausar, Encerrar, Cancelar)
  const handleChangeStreamStatus = async (streamId: string, newStatus: LiveStreamItem['status']): Promise<boolean> => {
    const stream = liveStreams.find((s) => s.id === streamId);
    if (!stream) return false;

    const isArena = isArenaStudio(stream);

    const updatedList = liveStreams.map((s) => {
      if (s.id === streamId) {
        let gravacaoStatus = s.gravacaoStatus;
        let dataExpiracaoGravacao = s.dataExpiracaoGravacao;

        // Na Etapa 0, o Estúdio Arena NÃO possui gravação real (ARENA_STUDIO_RECORDING_ENABLED = false).
        // Apenas fluxos com integração real ou provedores com gravação de fato recebem status.
        if (newStatus === 'encerrada') {
          if (isArena && !ARENA_STUDIO_RECORDING_ENABLED) {
            // Estúdio Arena com gravação desativada na Etapa 0: não gerar gravação falsa nem data de expiração fictícia
            gravacaoStatus = undefined;
            dataExpiracaoGravacao = undefined;
          } else if (s.driveFileId || s.gravacaoUrl) {
            // Provedores externos com arquivo real no Drive ou URL de gravação existente
            gravacaoStatus = 'disponivel';
            if (!dataExpiracaoGravacao) {
              const expirationDate = new Date();
              expirationDate.setDate(expirationDate.getDate() + (s.diasRetencao || 15));
              dataExpiracaoGravacao = expirationDate.toISOString();
            }
          }
        }

        return {
          ...s,
          status: newStatus,
          gravacaoStatus,
          dataExpiracaoGravacao,
        };
      }
      return s;
    });

    const saved = await saveLiveStreams(updatedList);
    if (saved === false) {
      addTechnicalLog('Não foi possível confirmar a alteração do status no servidor.', 'error');
      return false;
    }

    // Notify users when started
    if (newStatus === 'ao_vivo' && onAddNotification) {
      const notifText = `🔴 AULA AO VIVO INICIADA AGORA: "${stream.titulo}" com ${stream.professorNome}. Clique em VÍDEO AULAS / AO VIVO para entrar na transmissão!`;
      onAddNotification(notifText, 'Todos os alunos');
    }
    return true;
  };

  // Extend Google Drive retention policy by +15 days
  const handleProrrogarRetencao = async (streamId: string): Promise<boolean> => {
    const updatedList = liveStreams.map((s) => {
      if (s.id === streamId) {
        const currentExp = s.dataExpiracaoGravacao ? new Date(s.dataExpiracaoGravacao) : new Date();
        currentExp.setDate(currentExp.getDate() + 15);
        return {
          ...s,
          dataExpiracaoGravacao: currentExp.toISOString(),
          diasRetencao: (s.diasRetencao || 15) + 15,
        };
      }
      return s;
    });
    const saved = await saveLiveStreams(updatedList);
    if (saved === false) return false;
    alert('⏳ Retenção no Google Drive prorrogada com sucesso por mais 15 dias!');
    return true;
  };

  // Delete live stream modal trigger
  const handleDeleteStream = (streamId: string) => {
    const item = liveStreams.find((s) => s.id === streamId);
    if (item) {
      setDeletingStreamConfirmItem(item);
    }
  };

  // Confirm Vehement Deletion from Drive and System
  const handleConfirmDeleteStreamVehemently = async () => {
    if (!deletingStreamConfirmItem || isDeletingStream) return;
    const targetItem = deletingStreamConfirmItem;
    setIsDeletingStream(true);

    try {
      const updatedList = liveStreams.filter((s) => String(s.id) !== String(targetItem.id));
      
      // Execute dedicated deletion / update handler
      if (onExcluirLiveStream) {
        const deleted = await onExcluirLiveStream(String(targetItem.id));
        if (deleted === false) throw new Error('O servidor não confirmou a exclusão da transmissão.');
      } else if (onUpdateLiveStreams) {
        const saved = await onUpdateLiveStreams(updatedList);
        if (saved === false) throw new Error('O servidor não confirmou a atualização da lista.');
      }

      if (selectedActiveViewerStream?.id === targetItem.id) {
        setSelectedActiveViewerStream(null);
      }

      setDeletingStreamConfirmItem(null);
      alert('✅ Transmissão e registros/arquivos vinculados no Google Drive foram excluídos veementemente com sucesso!');
    } catch (err) {
      console.error('Erro ao excluir transmissão:', err);
      alert('⚠️ Ocorreu um erro ao excluir a transmissão. Verifique a conexão com o servidor.');
    } finally {
      setIsDeletingStream(false);
    }
  };

  // Sponsor File Upload Handler (Base64)
  const handleSponsorFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('⚠️ A imagem do patrocinador deve ter até 5MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setSponsorForm((prev) => ({
            ...prev,
            localBase64: event.target?.result as string,
            imagemUrl: '',
          }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Live Sponsor Manager Handlers
  const handleAddSponsor = (e: React.FormEvent, targetStreamId?: string) => {
    e.preventDefault();
    const streamId = targetStreamId || managingSponsorsStreamId;
    if (!streamId || !sponsorForm.nome) return;

    const sponsorImg =
      sponsorForm.localBase64 ||
      sponsorForm.imagemUrl ||
      'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=800&auto=format&fit=crop&q=80';

    const newSponsor: LiveSponsor = {
      id: `patro-${Date.now()}`,
      nome: sponsorForm.nome,
      imagemUrl: sponsorImg,
      tempoExibicaoSegundos: Number(sponsorForm.tempoExibicaoSegundos) || 15,
      ativo: false,
    };

    const updatedList = liveStreams.map((s) => {
      if (s.id === streamId) {
        return {
          ...s,
          patrocinadores: [...(s.patrocinadores || []), newSponsor],
        };
      }
      return s;
    });

    saveLiveStreams(updatedList);
    setSponsorForm({ nome: '', imagemUrl: '', localBase64: null, tempoExibicaoSegundos: 15 });
  };

  const handleSendLiveChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInputText.trim();
    if (!text || !selectedActiveViewerStream) return;

    setChatInputText('');
    try {
      const result = await sendArenaChatMessage(selectedActiveViewerStream.id, text, user.token, viewerAcceptanceId);
      const message = result.message;
      setLiveChatMessages((prev) => prev.some((item) => item.id === message.id) ? prev : [
        ...prev,
        {
          id: message.id,
          sender: message.sender,
          color: message.color || null,
          text: message.text,
          time: new Date(message.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
          isAdmin: Boolean(message.isAdmin),
        },
      ]);
    } catch (error) {
      setChatInputText(text);
      addTechnicalLog(`Falha ao enviar mensagem no chat: ${(error as Error).message}`, 'error');
      alert((error as Error).message || 'Não foi possível enviar a mensagem.');
    }
  };

  const handleToggleSponsorActive = (streamId: string, sponsorId: string) => {
    const updatedList = liveStreams.map((s) => {
      if (s.id === streamId) {
        const currentActiveId = s.patrocinadorAtivoId;
        const newActiveId = currentActiveId === sponsorId ? null : sponsorId;

        const updatedSponsors = (s.patrocinadores || []).map((p) => ({
          ...p,
          ativo: p.id === newActiveId,
        }));

        return {
          ...s,
          patrocinadorAtivoId: newActiveId,
          patrocinadores: updatedSponsors,
        };
      }
      return s;
    });

    saveLiveStreams(updatedList);
  };

  // Filter streams authorized for logged in user
  const userAuthorizedStreams = liveStreams.filter((stream) => {
    if (user.tipo === 'admin') return true;
    if (stream.publicoAlvo === 'todos') return true;
    if (stream.publicoAlvo === 'professores' && user.tipo === 'professor') return true;
    if (stream.publicoAlvo === 'instrutores' && (user.tipo === 'instrutor' || user.tipo === 'professor')) return true;
    if (stream.publicoAlvo === 'competidores') return true;
    if (stream.publicoAlvo === 'turma' && stream.turmaTarget) return true;
    if (stream.publicoAlvo === 'usuarios' && stream.usuariosTargetIds?.includes(user.id)) return true;
    return true;
  });

  const activeLiveStreamsCount = userAuthorizedStreams.filter((s) => s.status === 'ao_vivo').length;

  return (
    <div className="space-y-6">
      {externalLiveGateStream && <ArenaExternalLiveGate streamId={externalLiveGateStream.id} streamTitle={externalLiveGateStream.titulo} targetUrl={getExternalStreamUrl(externalLiveGateStream)} userName={user.nome || ''} token={user.token} onClose={() => setExternalLiveGateStream(null)} />}
      {/* MODULE MAIN HEADER */}
      <div className="bg-[#141414] p-6 rounded-3xl border border-neutral-800 shadow-xl relative overflow-hidden">
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 text-left relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-gradient-to-br from-orange-500 to-red-600 rounded-2xl shadow-lg shadow-orange-500/20 text-white">
              <Video className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-black text-white uppercase tracking-wider">VÍDEO AULAS / AO VIVO</h2>
                {activeLiveStreamsCount > 0 && (
                  <span className="flex items-center gap-1.5 bg-red-600/20 border border-red-500/40 text-red-400 text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full animate-pulse">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                    {activeLiveStreamsCount} Transmissão Ao Vivo
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                Plataforma oficial de conteúdos gravados e transmissões em tempo real integradas ao Estúdio Arena e Gravações em Nuvem
              </p>
            </div>
          </div>

          {/* SUB-TABS SELECTOR */}
          <div className="grid grid-cols-2 sm:flex items-center gap-2 bg-neutral-950 p-1.5 rounded-2xl border border-neutral-850 w-full sm:w-auto">
            <button
              onClick={() => setSelectedModuleTab('video_aulas')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-xl text-xs font-extrabold transition cursor-pointer select-none text-center ${
                selectedModuleTab === 'video_aulas'
                  ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <PlayCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">Vídeo Aulas</span>
            </button>
            <button
              onClick={() => setSelectedModuleTab('ao_vivo')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-xl text-xs font-extrabold transition cursor-pointer select-none relative text-center ${
                selectedModuleTab === 'ao_vivo'
                  ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Radio className="w-4 h-4 text-red-400 animate-pulse shrink-0" />
              <span className="truncate">Transmissões Ao Vivo</span>
              {activeLiveStreamsCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-red-500 absolute top-1.5 right-1.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {user.tipo === 'admin' && selectedModuleTab === 'ao_vivo' && (
        <div className="rounded-2xl border border-neutral-800 bg-[#111315] p-4 sm:p-5 space-y-3 text-left">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-orange-400" />
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-white">Consumo mensal do Estúdio Arena</p>
                <p className="text-[10px] text-neutral-500">Estimativa de tráfego recebido pelos espectadores • franquia de 1.000 GB</p>
              </div>
            </div>
            {arenaUsage && (
              <span className={`rounded-full px-3 py-1 text-[10px] font-black ${arenaUsage.warning === 'critical' ? 'bg-red-500/10 text-red-300' : arenaUsage.warning === 'normal' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}`}>
                {arenaUsage.percent.toFixed(1)}% utilizado
              </span>
            )}
          </div>
          {arenaUsage ? (
            <>
              <div className="flex items-end justify-between gap-3 text-xs">
                <strong className="text-white tabular-nums">{(arenaUsage.usedBytes / 1_000_000_000).toFixed(1)} GB</strong>
                <span className="text-neutral-500">Bloqueio preventivo em 970 GB</span>
              </div>
              <div className="h-2.5 rounded-full bg-neutral-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${arenaUsage.warning === 'critical' ? 'bg-red-500' : arenaUsage.warning === 'normal' ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  style={{ width: `${Math.min(100, arenaUsage.percent)}%` }}
                />
              </div>
              <p className={`text-[11px] leading-relaxed ${arenaUsage.warning === 'critical' ? 'text-red-300' : arenaUsage.warning === 'normal' ? 'text-neutral-400' : 'text-amber-300'}`}>
                {arenaUsage.warning === 'critical'
                  ? 'A franquia está no limite preventivo. Novas transmissões serão bloqueadas e uma live em andamento será encerrada ao atingir 970 GB.'
                  : arenaUsage.warning === 'high'
                  ? 'Atenção: o consumo já passou de 85%. Acompanhe a utilização antes de iniciar outra transmissão.'
                  : arenaUsage.warning === 'attention'
                  ? 'Aviso: o consumo já passou de 70% da franquia mensal.'
                  : 'Consumo abaixo da faixa de alerta. O Google Meet continua disponível e não utiliza esta franquia.'}
              </p>
            </>
          ) : (
            <p className="text-[11px] text-neutral-500">Carregando o medidor mensal...</p>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 1: VÍDEO AULAS GRAVADAS                                           */}
      {/* ========================================================================= */}
      {selectedModuleTab === 'video_aulas' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ADICIONAR VÍDEO (Admin / Professor) */}
          {(user.tipo === 'admin' || user.tipo === 'professor') && (
            <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md h-fit">
              <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900 text-left">
                <Video className="w-5.5 h-5.5 text-orange-500" />
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider">Adicionar Vídeo Aula</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">Disponibilize treinos, técnicas e rolas gravados</p>
                </div>
              </div>

              <form onSubmit={handleAddVideoSubmit} className="space-y-4">
                <div className="space-y-1 text-left">
                  <label className="text-xs font-semibold text-neutral-400 uppercase block">Título da Vídeo Aula *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Defesa de Single Leg e Contra-ataque"
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    className={`w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-4 text-xs ${theme.focusBorder} outline-none transition`}
                  />
                </div>

                <div className="space-y-1 text-left">
                  <label className="text-xs font-semibold text-neutral-400 uppercase block">Breve Descrição Técnica</label>
                  <textarea
                    rows={2}
                    placeholder="Explique detalhes da posição..."
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    className={`w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs ${theme.focusBorder} outline-none transition resize-none`}
                  />
                </div>

                <div className="space-y-3.5 pt-1 text-left">
                  <div className="p-3 bg-neutral-950/40 rounded-xl border border-neutral-900 space-y-2">
                    <span className={`text-[10px] ${theme.text} font-bold uppercase tracking-wider block flex items-center gap-1`}>
                      <Youtube className="w-4 h-4" /> Opção A: URL do YouTube
                    </span>
                    <input
                      type="text"
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={url}
                      onChange={(e) => {
                        setUrl(e.target.value);
                        setLocalVideoBase64(null);
                      }}
                      className={`w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-lg py-1.5 px-3 text-xs ${theme.focusBorder} outline-none transition`}
                    />
                  </div>

                  <div className="p-3 bg-neutral-950/40 rounded-xl border border-neutral-900 space-y-2">
                    <span className={`text-[10px] ${theme.text} font-bold uppercase tracking-wider block flex items-center gap-1`}>
                      <FileVideo className="w-4 h-4" /> Opção B: Upload de Arquivo Local
                    </span>
                    <div className="flex items-center gap-3 bg-[#1a1a1a] p-2.5 rounded-lg border border-neutral-800">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`bg-gradient-to-r ${theme.bgGradient} hover:brightness-110 text-white font-extrabold text-[9px] uppercase tracking-wider py-1.5 px-3.5 rounded-md transition shadow-md flex items-center gap-1.5 cursor-pointer shrink-0`}
                      >
                        <Upload className="w-3 h-3" /> Escolher Arquivo
                      </button>
                      <span className="text-[11px] text-neutral-400 truncate flex-1 font-medium">
                        {selectedVideoName || 'Nenhum vídeo selecionado'}
                      </span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="video/*"
                        onChange={handleLocalVideoUpload}
                        className="hidden"
                      />
                    </div>
                    {localVideoBase64 && (
                      <p className="text-[10px] text-emerald-400 font-medium">✅ Vídeo carregado localmente na memória!</p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  className={`w-full flex items-center justify-center gap-2 bg-gradient-to-r ${theme.bgGradient} hover:brightness-110 text-white font-extrabold text-xs py-3 rounded-xl transition cursor-pointer shadow-lg shadow-orange-500/15`}
                >
                  <Plus className="w-4 h-4" />
                  Disponibilizar Vídeo Aula
                </button>
              </form>
            </div>
          )}

          {/* LISTA DE VÍDEOS GRAVADOS */}
          <div className={`${user.tipo === 'admin' || user.tipo === 'professor' ? 'lg:col-span-2' : 'lg:col-span-3'} bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md`}>
            <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900 text-left">
              <PlayCircle className="w-5.5 h-5.5 text-orange-500" />
              <div>
                <h3 className="text-base font-bold text-white uppercase tracking-wider">Biblioteca de Vídeo Aulas Gravadas</h3>
                <p className="text-xs text-neutral-400 mt-0.5">Estude posições, regras e assista treinos e rolas gravados</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {videos.length > 0 ? (
                videos.map((item) => (
                  <div
                    key={item.id}
                    className="bg-neutral-950/40 rounded-2xl overflow-hidden border border-neutral-850 hover:border-neutral-700 transition flex flex-col h-full shadow-sm"
                  >
                    {/* VIDEO PLAYER PREVIEW */}
                    <div className="relative aspect-video bg-black flex items-center justify-center group overflow-hidden">
                      {item.tipoFonte === 'local' && item.arquivoLocal ? (
                        <video src={item.arquivoLocal} controls className="w-full h-full object-cover" />
                      ) : item.videoId ? (
                        <iframe
                          className="w-full h-full"
                          src={`https://www.youtube.com/embed/${item.videoId}`}
                          title={item.titulo}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <div className="p-4 text-center text-neutral-500 text-xs">
                          <PlayCircle className="w-12 h-12 text-neutral-700 mx-auto mb-2" />
                          <a href={item.url} target="_blank" rel="noreferrer" className="text-orange-500 hover:underline font-bold">
                            Assistir no Canal Externo 🌐
                          </a>
                        </div>
                      )}
                    </div>

                    {/* INFO */}
                    <div className="p-4 flex-1 flex flex-col justify-between text-left">
                      <div>
                        <h4 className="font-bold text-white text-sm line-clamp-1">{item.titulo}</h4>
                        <p className="text-neutral-400 text-xs mt-1.5 line-clamp-2 leading-relaxed">{item.descricao}</p>
                      </div>

                      <div className="mt-4 pt-2.5 border-t border-neutral-900 flex justify-between items-center text-[10px] text-neutral-500">
                        <span>
                          Instrutor: <strong className="text-neutral-400">{item.autor}</strong>
                        </span>
                        <span className="bg-neutral-900 px-2 py-0.5 rounded-md font-bold uppercase tracking-wider">
                          {item.tipoFonte === 'local' ? '📁 Arquivo' : '🎬 YouTube'}
                        </span>
                      </div>

                      {(user.tipo === 'admin' || user.tipo === 'professor') && (
                        <div className="mt-3 pt-2.5 border-t border-neutral-900 flex justify-end">
                          {confirmDeleteVideoId === item.id ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] text-amber-500 font-bold uppercase font-sans">Excluir?</span>
                              <button
                                onClick={() => {
                                  onExcluirVideo(item.id);
                                  setConfirmDeleteVideoId(null);
                                }}
                                className="bg-red-600 hover:bg-red-700 text-white font-bold text-[9px] py-0.5 px-2 rounded transition cursor-pointer"
                              >
                                Sim
                              </button>
                              <button
                                onClick={() => setConfirmDeleteVideoId(null)}
                                className="bg-[#1a1a1a] hover:bg-neutral-800 border border-neutral-800 text-neutral-300 font-bold text-[9px] py-0.5 px-2 rounded transition cursor-pointer"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteVideoId(item.id)}
                              className="flex items-center gap-1 text-red-500 hover:text-red-400 font-bold text-[9px] py-0.5 px-2 rounded bg-red-500/10 hover:bg-red-500/20 transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Excluir Vídeo
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-full text-center py-12 opacity-50 text-sm">Nenhum vídeo disponível no catálogo.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 2: TRANSMISSÕES AO VIVO — GOOGLE MEET & ESTÚDIO ARENA            */}
      {/* ========================================================================= */}
      {selectedModuleTab === 'ao_vivo' && (
        <div className="space-y-6">
          {/* TOP ADMIN ACTION BAR */}
          {user.tipo === 'admin' && (
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4 text-left">
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Shield className="w-4.5 h-4.5 text-orange-500" />
                  Painel de Transmissões Ao Vivo — Estúdio Arena
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Agende e gerencie vídeo aulas ao vivo pela transmissão nativa do Estúdio Arena. Google Meet continua disponível como alternativa externa.
                </p>
              </div>

              <button
                onClick={() => {
                  setEditingStreamId(null);
                  setStreamForm({
                    titulo: '',
                    descricao: '',
                    dataHoraAgendada: getSaoPauloDateTimeLocal(),
                    duracaoMinutos: 60,
                    professorNome: user.nome || 'Mestre Responsável',
                    publicoAlvo: 'todos',
                    visibilidade: 'publica',
                    turmaTarget: '',
                    categoriaTarget: '',
                    usuariosTargetIds: [],
                    isCampeonato: false,
                    campeonatoId: '',
                    tipoProvedor: 'estudio_arena',
                    customMeetUrl: '',
                  });
                  setIsCreatingStreamModal(true);
                }}
                className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white font-extrabold text-xs py-3 px-5 rounded-xl transition shadow-lg shadow-emerald-600/20 cursor-pointer flex items-center gap-2 shrink-0"
              >
                <Plus className="w-4.5 h-4.5" />
                Agendar Nova Transmissão
              </button>
            </div>
          )}

          {/* LIVE STREAMS LIST */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3 text-left">
              <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Radio className="w-4 h-4 text-red-500 animate-pulse" />
                Transmissões Disponíveis ({userAuthorizedStreams.length})
              </h3>
              <span className="text-[10px] text-orange-300 font-bold uppercase tracking-wider bg-orange-500/10 px-2.5 py-1 rounded-full border border-orange-500/30">
                Estúdio Arena Nativo (Oficial)
              </span>
            </div>

            {userAuthorizedStreams.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {userAuthorizedStreams.map((stream) => {
                  const isLive = stream.status === 'ao_vivo';
                  const isEnded = stream.status === 'encerrada';
                  const isScheduled = stream.status === 'agendada';
                  const isPaused = stream.status === 'pausada';
                  const provider = getStreamProvider(stream);

                  return (
                    <div
                      key={stream.id}
                      className={`bg-[#141414] rounded-2xl border p-6 sm:p-7 transition-all text-left flex flex-col justify-between relative overflow-hidden shadow-md ${
                        isLive
                          ? 'border-red-500/60 shadow-[0_0_30px_rgba(239,68,68,0.15)] bg-gradient-to-b from-red-950/20 to-[#141414]'
                          : isEnded
                          ? 'border-neutral-800 opacity-90'
                          : 'border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      <div>
                        {/* CARD BADGES HEADER */}
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 ${
                                isLive
                                  ? 'bg-red-600 text-white shadow-md shadow-red-600/30 animate-pulse'
                                  : isPaused
                                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                  : isEnded
                                  ? 'bg-neutral-800 text-neutral-400'
                                  : 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                              }`}
                            >
                              {isLive && <span className="w-2 h-2 rounded-full bg-white animate-ping" />}
                              {isLive
                                ? '🔴 AO VIVO AGORA'
                                : isPaused
                                ? '⏸️ PAUSADA'
                                : isEnded
                                ? '🏁 ENCERRADA'
                                : '📅 AGENDADA'}
                            </span>

                            {/* PROVIDER BADGE */}
                            {isGoogleMeet(stream) ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                                <Video className="w-3 h-3 text-emerald-400" /> Google Meet
                              </span>
                            ) : isArenaStudio(stream) ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-300 border border-orange-500/30 flex items-center gap-1">
                                <Radio className="w-3 h-3 text-orange-400" /> Estúdio Arena
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1">
                                <ExternalLink className="w-3 h-3 text-blue-400" /> {getProviderDisplayName(stream)}
                              </span>
                            )}
                          </div>

                          {stream.isCampeonato && (
                            <span className="bg-amber-500/20 border border-amber-500/40 text-amber-400 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Trophy className="w-3 h-3 text-amber-400" />
                              Campeonato
                            </span>
                          )}
                        </div>

                        {/* TITLE & DESCRIPTION */}
                        <h4 className="text-base font-black text-white leading-snug">{stream.titulo}</h4>
                        <p className="text-xs text-neutral-400 mt-1.5 line-clamp-2 leading-relaxed">{stream.descricao}</p>

                        {/* STREAM METADATA */}
                        <div className="mt-4 pt-3 border-t border-neutral-900 space-y-2 text-xs text-neutral-300 font-medium">
                          <div className="flex items-center gap-2 text-neutral-400">
                            <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            <span>
                              Agendado: <strong className="text-white">{new Date(stream.dataHoraAgendada).toLocaleString('pt-BR')}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-neutral-400">
                            <Users className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            <span>
                              Professor: <strong className="text-white">{stream.professorNome}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-neutral-400">
                            <Shield className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            <span>
                              Acesso: <strong className="text-orange-400 uppercase text-[10px]">{stream.publicoAlvo}</strong>
                            </span>
                          </div>

                          {/* LINK PREVIEW BOX (GOOGLE MEET OU EXTERNO) */}
                          {isGoogleMeet(stream) && (
                            <div className="mt-2.5 p-3 bg-neutral-950/80 rounded-xl border border-neutral-850 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 truncate">
                                <Video className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span className="text-xs text-neutral-300 font-mono truncate">{stream.meetUrl || 'Link não configurado'}</span>
                              </div>
                              {stream.meetUrl && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigator.clipboard.writeText(stream.meetUrl!);
                                    alert('✅ Link do Google Meet copiado para a área de transferência!');
                                  }}
                                  className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-lg transition shrink-0 cursor-pointer border border-neutral-800"
                                  title="Copiar Link do Google Meet"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}

                          {/* ARENA STUDIO INTERNAL ROOM BOX (ESTÚDIO ARENA) */}
                          {isArenaStudio(stream) && (
                            <div className="mt-2.5 p-3 bg-neutral-950/80 rounded-xl border border-orange-500/20 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 truncate">
                                <Radio className="w-4 h-4 text-orange-400 shrink-0" />
                                <span className="text-xs text-neutral-300 font-mono truncate">
                                  Sala Interna: <strong className="text-orange-400">{getArenaRoomId(stream)}</strong>
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-orange-500/10 text-orange-400 px-2 py-0.5 rounded border border-orange-500/20">
                                  WebRTC
                                </span>
                                {(stream.visibilidade || (stream.publicoAlvo === 'todos' ? 'publica' : 'privada')) === 'publica' && (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); void handleCopyPublicArenaLink(stream); }}
                                    className="text-[10px] font-bold text-neutral-200 bg-neutral-900 hover:bg-neutral-800 px-2 py-1 rounded border border-neutral-700"
                                    title="Copiar link público"
                                  >
                                    <Copy className="w-3 h-3 inline mr-1" /> Link público
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {/* EXTERNAL PROVIDER LINK BOX */}
                          {isExternalProvider(stream) && stream.meetUrl && (
                            <div className="mt-2.5 p-3 bg-neutral-950/80 rounded-xl border border-neutral-850 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 truncate">
                                <ExternalLink className="w-4 h-4 text-blue-400 shrink-0" />
                                <span className="text-xs text-neutral-300 font-mono truncate">{stream.meetUrl}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(stream.meetUrl!);
                                  alert('✅ Link de transmissão copiado para a área de transferência!');
                                }}
                                className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-lg transition shrink-0 cursor-pointer border border-neutral-800"
                                title="Copiar Link Externo"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {/* GOOGLE DRIVE RECORDING METADATA (APENAS SE PROVEDOR SUPORTAR GRAVAÇÃO REAL) */}
                          {isEnded && hasStreamAvailableRecording(stream) && (
                            <div className="mt-3 p-3 bg-neutral-950 rounded-xl border border-neutral-850 space-y-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-emerald-400 font-bold flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Gravação Salva no Google Drive
                                </span>
                                <span className="text-[10px] text-neutral-500 font-mono">15 Dias Retenção</span>
                              </div>
                              {stream.dataExpiracaoGravacao && (
                                <p className="text-[10px] text-neutral-400">
                                  ⏳ Expira em: <strong>{new Date(stream.dataExpiracaoGravacao).toLocaleDateString('pt-BR')}</strong>
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* CARD ACTIONS */}
                      <div className="mt-5 pt-4 border-t border-neutral-900 flex flex-wrap items-center justify-between gap-2">
                        {/* USER MAIN LAUNCH / ENTER BUTTON */}
                        {isGoogleMeet(stream) ? (
                          <button
                            type="button"
                            onClick={() => handleEnterStream(stream)}
                            className="flex-1 font-black text-xs py-3 px-4 rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white shadow-emerald-600/20"
                          >
                            <ExternalLink className="w-4 h-4" />
                            <span>{isLive ? 'ENTRAR NA AULA NO GOOGLE MEET ↗' : 'ABRIR GOOGLE MEET ↗'}</span>
                          </button>
                        ) : isArenaStudio(stream) ? (
                          <button
                            type="button"
                            onClick={() => handleEnterStream(stream)}
                            className="flex-1 font-black text-xs py-3 px-4 rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-lg bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-orange-500/20"
                          >
                            <Radio className="w-4 h-4" />
                            <span>{isLive ? 'ASSISTIR NO ESTÚDIO ARENA' : 'ACESSAR ESTÚDIO ARENA'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleEnterStream(stream)}
                            className="flex-1 font-black text-xs py-3 px-4 rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110 text-white shadow-blue-600/20"
                          >
                            <ExternalLink className="w-4 h-4" />
                            <span>ACESSAR VIA {getProviderDisplayName(stream).toUpperCase()} ↗</span>
                          </button>
                        )}

                        {/* ADMIN LIVE CONTROLS */}
                        {user.tipo === 'admin' && (
                          <div className="grid grid-cols-2 sm:flex sm:flex-row items-center gap-1.5 w-full pt-2">
                            <button
                              type="button"
                              onClick={() => handleEditStream(stream)}
                              className="bg-neutral-800 hover:bg-neutral-750 text-neutral-200 font-extrabold text-[10px] py-2 px-2 rounded-lg transition cursor-pointer flex items-center justify-center gap-1 border border-neutral-700 text-center"
                              title="Editar Link / Dados da Transmissão"
                            >
                              <Edit2 className="w-3 h-3 text-orange-400 shrink-0" />
                              <span className="truncate">Editar</span>
                            </button>

                            {isScheduled && (
                              <button
                                type="button"
                                onClick={() => isArenaStudio(stream) ? handleEnterStream(stream) : handleChangeStreamStatus(stream.id, 'ao_vivo')}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[10px] py-2 px-2.5 rounded-lg transition cursor-pointer flex items-center justify-center gap-1 text-center"
                              >
                                <Play className="w-3 h-3 shrink-0" />
                                <span className="truncate">Iniciar Ao Vivo</span>
                              </button>
                            )}

                            {isLive && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleChangeStreamStatus(stream.id, 'pausada')}
                                  className="bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-[10px] py-2 px-2.5 rounded-lg transition cursor-pointer flex items-center justify-center gap-1 text-center"
                                >
                                  <Pause className="w-3 h-3 shrink-0" />
                                  <span className="truncate">Pausar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleChangeStreamStatus(stream.id, 'encerrada')}
                                  className="bg-red-700 hover:bg-red-800 text-white font-extrabold text-[10px] py-2 px-2.5 rounded-lg transition cursor-pointer flex items-center justify-center gap-1 text-center"
                                >
                                  <XCircle className="w-3 h-3 shrink-0" />
                                  <span className="truncate">Encerrar</span>
                                </button>
                              </>
                            )}

                            {isPaused && (
                              <button
                                type="button"
                                onClick={() => handleChangeStreamStatus(stream.id, 'ao_vivo')}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[10px] py-2 px-2.5 rounded-lg transition cursor-pointer flex items-center justify-center gap-1 text-center"
                              >
                                <Play className="w-3 h-3 shrink-0" />
                                <span className="truncate">Retomar</span>
                              </button>
                            )}

                            {/* SPONSOR MANAGER BUTTON */}
                            <button
                              type="button"
                              onClick={() => setManagingSponsorsStreamId(stream.id)}
                              className="bg-neutral-800 hover:bg-neutral-750 text-neutral-300 font-extrabold text-[10px] py-2 px-2 rounded-lg transition cursor-pointer flex items-center justify-center gap-1 border border-neutral-700 text-center"
                              title="Gerenciar Patrocinadores"
                            >
                              <Award className="w-3 h-3 text-amber-400 shrink-0" />
                              <span className="truncate">Patrocínio</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteStream(stream.id)}
                              className="p-2 text-neutral-500 hover:text-red-400 bg-neutral-900 hover:bg-red-500/10 rounded-lg transition cursor-pointer border border-neutral-800 flex items-center justify-center text-center col-span-2 sm:col-span-1"
                              title="Excluir Transmissão"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="sm:hidden text-[10px] font-bold ml-1">Excluir</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-20 bg-[#141414] rounded-3xl border border-dashed border-neutral-800 flex flex-col items-center">
                <Radio className="w-12 h-12 text-neutral-700 mb-3" />
                <p className="text-sm text-neutral-400 font-bold uppercase">Nenhuma transmissão agendada no momento.</p>
                <p className="text-xs text-neutral-500 max-w-sm mt-1">
                  O Administrador pode agendar e iniciar novas vídeo aulas ao vivo pelo Estúdio Arena nativo.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CRIAR / EDITAR TRANSMISSÃO AO VIVO (ADMIN)                        */}
      {/* ========================================================================= */}
      {isCreatingStreamModal && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[9999] flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-fade-in text-left">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-5 sm:p-8 max-w-5xl lg:max-w-6xl w-full shadow-2xl relative my-auto max-h-[92vh] flex flex-col justify-between">
            {/* HEADER */}
            <div className="flex items-center justify-between pb-4 border-b border-neutral-850 mb-5 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 rounded-2xl border border-emerald-500/30 text-emerald-400">
                  <Video className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base md:text-lg font-black text-white uppercase tracking-wider">
                    {editingStreamId ? 'Editar Transmissão Ao Vivo' : 'Agendar Nova Transmissão Ao Vivo'}
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Configure os detalhes da transmissão. O Estúdio Arena nativo já vem selecionado; Google Meet permanece como alternativa.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreatingStreamModal(false)}
                className="p-2 text-neutral-400 hover:text-white rounded-xl bg-neutral-900 cursor-pointer transition border border-neutral-800 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* FORM BODY WITH RESPONSIVE 2-COLUMN GRID */}
            <form onSubmit={handleSaveStreamSubmit} className="flex-1 flex flex-col justify-between overflow-y-auto pr-1 space-y-6">
              {/* SECTION 1: PROVEDOR DE TRANSMISSÃO */}
              <div className="bg-neutral-950 p-4 sm:p-5 rounded-2xl border border-neutral-850 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <Video className="w-4 h-4 text-emerald-400" />
                    Método de Transmissão (Provedor)
                  </label>
                  <span className="text-[10px] bg-orange-500/20 text-orange-300 font-bold px-2.5 py-0.5 rounded-full border border-orange-500/30">
                    Estúdio Arena = Oficial
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* CARD 1: ESTÚDIO ARENA (NATIVO — OFICIAL E PADRÃO) */}
                  <div
                    onClick={() => setStreamForm({ ...streamForm, tipoProvedor: 'estudio_arena' })}
                    className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      streamForm.tipoProvedor === 'estudio_arena'
                        ? 'bg-orange-950/25 border-orange-500 text-white shadow-md shadow-orange-500/10'
                        : 'bg-[#181818] border-neutral-800 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 font-black text-sm text-white">
                        <Radio className="w-4.5 h-4.5 text-orange-400" />
                        Estúdio Arena
                      </div>
                      <span className="bg-orange-500/20 text-orange-300 font-extrabold text-[9px] uppercase px-2 py-0.5 rounded border border-orange-500/30">
                        Principal (Padrão)
                      </span>
                    </div>
                    <p className="text-xs text-neutral-300 leading-relaxed">
                      Transmissão nativa WebRTC da Arena, com até 50 espectadores e controle de consumo mensal. Não precisa de link externo.
                    </p>
                  </div>

                  {/* CARD 2: GOOGLE MEET (ALTERNATIVA) */}
                  <div
                    onClick={() => setStreamForm({ ...streamForm, tipoProvedor: 'google_meet' })}
                    className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      streamForm.tipoProvedor === 'google_meet'
                        ? 'bg-emerald-950/25 border-emerald-500 text-white shadow-md shadow-emerald-500/10'
                        : 'bg-[#181818] border-neutral-800 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 font-black text-sm text-white">
                        <Video className="w-4.5 h-4.5 text-emerald-400" />
                        Google Meet
                      </div>
                      <span className="bg-emerald-500/20 text-emerald-300 font-extrabold text-[9px] uppercase px-2 py-0.5 rounded border border-emerald-500/30">
                        Alternativa
                      </span>
                    </div>
                    <p className="text-xs text-neutral-300 leading-relaxed">
                      Reunião externa do Google Meet. Pode ser selecionada manualmente quando necessário.
                    </p>
                  </div>
                </div>

                {/* CONDITIONAL PROVIDER FIELDS */}
                {streamForm.tipoProvedor === 'google_meet' ? (
                  <div className="mt-3 p-4 bg-[#181818] rounded-xl border border-emerald-500/30 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                        Link da Reunião do Google Meet *
                      </label>
                      {/* LINK VALIDITY BADGE */}
                      {isValidMeetUrl(streamForm.customMeetUrl) ? (
                        <span className="text-[11px] text-emerald-400 font-bold flex items-center gap-1 bg-emerald-500/10 px-2.5 py-0.5 rounded-md border border-emerald-500/20">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Link Válido do Google Meet
                        </span>
                      ) : streamForm.customMeetUrl.trim().length === 0 ? (
                        <span className="text-[11px] text-amber-400 font-bold flex items-center gap-1 bg-amber-500/10 px-2.5 py-0.5 rounded-md border border-amber-500/20">
                          <AlertCircle className="w-3.5 h-3.5" /> Campo Obrigatório
                        </span>
                      ) : (
                        <span className="text-[11px] text-red-400 font-bold flex items-center gap-1 bg-red-500/10 px-2.5 py-0.5 rounded-md border border-red-500/20">
                          <XCircle className="w-3.5 h-3.5" /> Formato Inválido
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch gap-2">
                      <input
                        type="url"
                        placeholder="Ex: https://meet.google.com/xxx-xxxx-xxx"
                        value={streamForm.customMeetUrl}
                        onChange={(e) => setStreamForm({ ...streamForm, customMeetUrl: e.target.value })}
                        className="flex-1 bg-[#121212] text-white border border-neutral-700 rounded-xl py-2.5 px-3.5 text-xs focus:border-emerald-500 outline-none transition font-mono"
                      />

                      <button
                        type="button"
                        onClick={() => window.open('https://meet.new', '_blank', 'noopener,noreferrer')}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0 shadow-md"
                        title="Criar uma sala de reunião nova instantaneamente no Google Meet"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Criar Sala (meet.new) ↗</span>
                      </button>

                      {streamForm.customMeetUrl.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isValidMeetUrl(streamForm.customMeetUrl)) {
                              let urlToOpen = streamForm.customMeetUrl.trim();
                              if (!urlToOpen.startsWith('http://') && !urlToOpen.startsWith('https://')) {
                                urlToOpen = 'https://' + urlToOpen;
                              }
                              window.open(urlToOpen, '_blank', 'noopener,noreferrer');
                            } else {
                              alert('Insira um link de reunião válido antes de testar!');
                            }
                          }}
                          className="bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-extrabold text-xs py-2.5 px-3 rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0 border border-neutral-700"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-orange-400" />
                          <span>Testar Link</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">
                      💡 Cole aqui o link da sua reunião do Google Meet ou clique em <strong>"Criar Sala (meet.new)"</strong> para abrir o Google Meet e gerar um novo link de sala.
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 p-4 bg-[#181818] rounded-xl border border-orange-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-orange-300 font-bold flex items-center gap-2">
                        <Radio className="w-4 h-4 text-orange-400 shrink-0" />
                        Estúdio Arena selecionado — transmissão nativa
                      </p>
                      <span className="text-[10px] bg-orange-500/20 text-orange-300 font-bold px-2 py-0.5 rounded border border-orange-500/30">
                        Sala Exclusiva
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">
                      A aula será transmitida pela sala interna dedicada da Arena. <strong>Não requer link do Google Meet</strong> — o identificador seguro da sala é gerenciado automaticamente pela plataforma.
                    </p>
                    {editingStreamId && (
                      <p className="text-[10px] text-neutral-500 font-mono pt-1">
                        🔒 Identificador da sala: {getArenaRoomId(liveStreams.find((s) => s.id === editingStreamId))}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* SECTION 2: GRID FOR DATES, TITLES & AUDIENCE */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* LEFT COLUMN: BASIC INFORMATIONS */}
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-widest block">Título da Transmissão *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Aulão Ao Vivo — Passagens de Guarda & Finalizações"
                      value={streamForm.titulo}
                      onChange={(e) => setStreamForm({ ...streamForm, titulo: e.target.value })}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs focus:border-orange-500 outline-none transition"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-widest block">Descrição / Conteúdo Técnico</label>
                    <textarea
                      rows={3}
                      placeholder="Descreva os tópicos que serão abordados na vídeo aula..."
                      value={streamForm.descricao}
                      onChange={(e) => setStreamForm({ ...streamForm, descricao: e.target.value })}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs focus:border-orange-500 outline-none transition resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-widest block">Data e Horário *</label>
                      <input
                        type="datetime-local"
                        required
                        value={streamForm.dataHoraAgendada}
                        onChange={(e) => setStreamForm({ ...streamForm, dataHoraAgendada: e.target.value })}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none transition"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-widest block">Professor Responsável</label>
                      <input
                        type="text"
                        required
                        placeholder="Nome do Mestre"
                        value={streamForm.professorNome}
                        onChange={(e) => setStreamForm({ ...streamForm, professorNome: e.target.value })}
                        className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs focus:border-orange-500 outline-none transition"
                      />
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: ACCESS RULES & CAMPEONATO */}
                <div className="space-y-4">
                  {/* VISIBILIDADE DO EVENTO */}
                  <div className="p-4 bg-neutral-950/60 rounded-2xl border border-neutral-850 space-y-2">
                    <span className="text-[11px] font-black text-orange-400 uppercase tracking-wider block flex items-center gap-1.5">
                      <Shield className="w-4 h-4 shrink-0" />
                      Visibilidade da transmissão
                    </span>
                    <select
                      value={streamForm.visibilidade}
                      onChange={(e) => setStreamForm({ ...streamForm, visibilidade: e.target.value as 'publica' | 'privada' })}
                      className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none transition cursor-pointer font-medium"
                    >
                      <option value="publica">🌐 Pública — acesso pelo link conforme o público-alvo</option>
                      <option value="privada">🔒 Privada — exige login e respeita o público-alvo</option>
                    </select>
                    <p className="text-[10px] text-neutral-500 leading-relaxed">
                      A visibilidade define se o evento pode ser compartilhado pelo link. O público-alvo continua valendo; no Google Meet, a permissão final também depende das configurações do próprio Google.
                    </p>
                  </div>

                  {/* LIBERAÇÃO INTELIGENTE DE PARTICIPANTES */}
                  <div className="p-4 bg-neutral-950/60 rounded-2xl border border-neutral-850 space-y-2.5">
                    <span className="text-[11px] font-black text-orange-400 uppercase tracking-wider block flex items-center gap-1.5">
                      <Shield className="w-4 h-4 shrink-0" />
                      Público-Alvo da Transmissão
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <select
                          value={streamForm.publicoAlvo}
                          onChange={(e) => setStreamForm({ ...streamForm, publicoAlvo: e.target.value as any })}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none transition cursor-pointer font-medium"
                        >
                          <option value="todos">🌐 Todos os Usuários e Visitantes</option>
                          <option value="professores">🥋 Apenas Professores</option>
                          <option value="instrutores">🥋 Apenas Instrutores</option>
                          <option value="competidores">🏆 Apenas Competidores</option>
                          <option value="turma">🏫 Apenas Uma Turma Específica</option>
                        </select>
                      </div>

                      {streamForm.publicoAlvo === 'turma' && (
                        <div className="space-y-1">
                          <select
                            value={streamForm.turmaTarget}
                            onChange={(e) => setStreamForm({ ...streamForm, turmaTarget: e.target.value })}
                            className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none transition cursor-pointer font-medium"
                          >
                            <option value="">Selecione uma turma...</option>
                            {turmas.map((t) => (
                              <option key={t.id} value={t.nome}>
                                {t.nome} ({t.horario})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* INTEGRAÇÃO COM CAMPEONATOS */}
                  <div className="p-4 bg-neutral-950/60 rounded-2xl border border-neutral-850 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="isCampeonatoCheckbox"
                        checked={streamForm.isCampeonato}
                        onChange={(e) => {
                          const isChecked = e.target.checked;
                          setStreamForm({
                            ...streamForm,
                            isCampeonato: isChecked,
                            campeonatoId: isChecked ? streamForm.campeonatoId : '',
                          });
                        }}
                        className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
                      />
                      <label htmlFor="isCampeonatoCheckbox" className="text-xs font-black text-white cursor-pointer flex items-center gap-1.5">
                        <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                        Vincular a Campeonato Oficial
                      </label>
                    </div>
                    <p className="text-[10px] text-neutral-400 leading-relaxed">
                      O destaque AO VIVO na tela inicial só aparece quando esta transmissão estiver ao vivo, vinculada ao campeonato e liberada para todos. Se escolher público restrito ou visibilidade privada, ela continuará disponível apenas ao público autorizado e não aparecerá no botão público de Campeonatos.
                    </p>

                    {streamForm.isCampeonato && (
                      <div className="space-y-1 pt-1">
                        <select
                          value={streamForm.campeonatoId}
                          onChange={(e) => setStreamForm({ ...streamForm, campeonatoId: e.target.value })}
                          className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-orange-500 outline-none transition cursor-pointer font-medium"
                        >
                          <option value="">Selecione um campeonato ativo...</option>
                          {confrontoCampeonatos.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title} ({c.date})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* FOOTER BUTTONS */}
              <div className="pt-4 border-t border-neutral-850 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsCreatingStreamModal(false)}
                  className="bg-neutral-800 hover:bg-neutral-750 text-neutral-300 font-extrabold text-xs py-3 px-6 rounded-xl transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white font-extrabold text-xs py-3 px-7 rounded-xl transition shadow-lg shadow-emerald-600/20 cursor-pointer flex items-center gap-2 whitespace-nowrap"
                >
                  <Video className="w-4 h-4" />
                  Salvar e Disponibilizar Transmissão
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
      {selectedActiveViewerStream && createPortal(
        <div className="fixed inset-0 bg-black/95 backdrop-blur-2xl z-[99999] flex flex-col items-center justify-between p-3 md:p-6 overflow-y-auto text-left animate-fade-in">
          {selectedActiveViewerStream.status === 'ao_vivo' && !isPublisher && !viewerAcceptanceId && <ArenaLiveAccessNotice streamTitle={selectedActiveViewerStream.titulo} userName={viewerDisplayName} requiresName onUserNameChange={setViewerDisplayName} checked={viewerConsentChecked} onCheckedChange={setViewerConsentChecked} onAccept={() => void handleAcceptViewerTerms()} onCancel={() => setSelectedActiveViewerStream(null)} accepting={viewerConsentSaving} error={viewerConsentError} />}
          {/* HEADER TOP BAR */}
          <div className="w-full max-w-6xl flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-850">
            <div className="flex items-center gap-3">
              <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm md:text-base font-black text-white tracking-wider uppercase">
                    {selectedActiveViewerStream.titulo}
                  </h3>
                  <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-red-600/20 text-red-400 border border-red-500/30">
                    SALA AO VIVO
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Mestre Responsável: <strong className="text-white">{selectedActiveViewerStream.professorNome}</strong>
                </p>
              </div>
            </div>

            {/* ROOM VIEW BADGE */}
            <div className="flex items-center gap-2">
              <div className="flex items-center bg-orange-500/10 px-3 py-1.5 rounded-xl border border-orange-500/30 text-orange-400 font-black text-xs gap-2">
                <Video className="w-4 h-4 text-orange-400" />
                <span>Estúdio Arena — Nativo</span>
                <span className="text-[10px] text-neutral-400 font-mono hidden sm:inline border-l border-orange-500/20 pl-2">
                  {getArenaRoomId(selectedActiveViewerStream)}
                </span>
              </div>

              {/* ADMIN PATROCINADORES TOGGLE */}
              {user.tipo === 'admin' && (
                <button
                  onClick={() => setIsLiveSponsorsDrawerOpen(!isLiveSponsorsDrawerOpen)}
                  className={`py-1.5 px-3 rounded-xl font-black text-xs transition cursor-pointer flex items-center gap-1.5 border ${
                    isLiveSponsorsDrawerOpen
                      ? 'bg-amber-500 text-black border-amber-400'
                      : 'bg-neutral-900 hover:bg-neutral-800 text-amber-400 border-amber-500/30'
                  }`}
                >
                  <Award className="w-4 h-4" /> Anúncios / Patrocinadores
                </button>
              )}

              <button
                type="button"
                onClick={isPublisher ? triggerConfirmLeaveRoom : triggerConfirmLeaveViewer}
                className="py-1.5 px-3 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-bold text-xs rounded-xl border border-neutral-800 transition cursor-pointer flex items-center gap-1.5"
              >
                <X className="w-4 h-4" /> Sair da Sala
              </button>
            </div>
          </div>

          {/* MAIN PLAYER CONTAINER */}
          <div className="w-full max-w-6xl my-auto py-4 grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* STREAM CONTAINER (SPAN 3 COLUMNS OR FULL) */}
            <div className="lg:col-span-3 space-y-4">
              {/* STATE 1: WELCOME SCREEN (AGENDADA) */}
              {selectedActiveViewerStream.status === 'agendada' && (
                <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-8 text-center space-y-6 shadow-2xl relative overflow-hidden my-auto">
                  <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-orange-500 via-red-500 to-amber-500" />
                  <div className="w-20 h-20 bg-neutral-950 rounded-2xl border border-neutral-800 flex items-center justify-center mx-auto p-3 shadow-lg">
                    <Shield className="w-12 h-12 text-orange-500" />
                  </div>
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-500/10 py-1 px-3 rounded-full border border-orange-500/20">
                      TRANSMISSÃO AGENDADA
                    </span>
                    <h3 className="text-xl font-black text-white uppercase tracking-wider">ARENA DO COMPETIDOR</h3>
                    <p className="text-sm font-bold text-neutral-300">{selectedActiveViewerStream.titulo}</p>
                  </div>
                  <div className="p-5 bg-neutral-950 rounded-2xl border border-neutral-850 space-y-2 text-xs text-neutral-400 max-w-lg mx-auto">
                    <p className="text-base font-bold text-white">Bem-vindo(a)! 👋</p>
                    <p className="leading-relaxed">Sua transmissão será iniciada em instantes pelo professor responsável.</p>
                    <p className="text-orange-400 font-mono pt-2 font-bold">
                      📅 Início previsto: {new Date(selectedActiveViewerStream.dataHoraAgendada).toLocaleString('pt-BR')}
                    </p>
                  </div>

                  {['admin', 'professor', 'instrutor'].includes(user.tipo) ? (
                    <button
                      onClick={() => void handleStartArenaTransmission()}
                      className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-white font-black text-sm py-4 px-8 rounded-2xl transition shadow-xl shadow-emerald-500/20 cursor-pointer"
                    >
                      <Play className="w-5 h-5" />
                      INICIAR TRANSMISSÃO AO VIVO
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-2 bg-neutral-900 border border-neutral-800 text-orange-400 font-black text-xs py-3.5 px-6 rounded-xl">
                      <Radio className="w-4 h-4 text-orange-500 animate-pulse" />
                      Aguardando Início do Sinal pelo Professor Responsável
                    </div>
                  )}
                </div>
              )}

              {/* STATE 2: LIVE PLAYER (AO VIVO OR PAUSED) */}
              {(selectedActiveViewerStream.status === 'ao_vivo' || selectedActiveViewerStream.status === 'pausada') && (
                <div className="space-y-4">
                  {/* REAL-TIME ACTIVE SPONSOR FRAME OVERLAY */}
                  {(() => {
                    const activeSponsor = selectedActiveViewerStream.patrocinadores?.find(
                      (p) => p.id === selectedActiveViewerStream.patrocinadorAtivoId
                    );

                    return (
                      <div
                        className={`relative w-full rounded-3xl overflow-hidden transition-all duration-500 ease-in-out border ${
                          activeSponsor
                            ? 'border-amber-500/80 shadow-[0_0_50px_rgba(245,158,11,0.25)] p-3 md:p-4 bg-gradient-to-b from-amber-950/40 via-[#141414] to-black'
                            : 'border-neutral-800 bg-black'
                        }`}
                      >
                        {/* ACTIVE SPONSOR TOP BANNER */}
                        {activeSponsor && (
                          <div className="mb-3 p-3 bg-gradient-to-r from-amber-500/20 via-neutral-900 to-amber-500/20 border border-amber-500/40 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-3 text-left animate-fade-in">
                            <div className="flex items-center gap-3">
                              <img
                                src={activeSponsor.imagemUrl}
                                alt={activeSponsor.nome}
                                className="h-10 w-24 object-contain rounded-lg bg-black/50 p-1 border border-amber-500/30 shrink-0"
                              />
                              <div>
                                <span className="text-[9px] font-black text-amber-400 uppercase tracking-widest block">
                                  PATROCINADOR OFICIAL EM TEMPO REAL
                                </span>
                                <strong className="text-sm font-black text-white">{activeSponsor.nome}</strong>
                              </div>
                            </div>
                            <span className="text-[10px] text-amber-300 font-mono font-bold bg-amber-500/20 border border-amber-500/40 px-3 py-1 rounded-full animate-pulse">
                              Exibindo Ao Vivo na Arena 🔴
                            </span>
                          </div>
                        )}

                        {/* STUDIO SCREEN */}
                        <div className={(streamVideoOrientation === 'landscape' ? 'aspect-video w-full' : 'aspect-[9/16] w-full max-h-[70vh] max-w-[28rem] mx-auto') + ' bg-neutral-950 rounded-2xl overflow-hidden relative border border-neutral-850 flex items-center justify-center shadow-2xl'}>
                            {/* PUBLICAÇÃO LOCAL OU VÍDEO RECEBIDO DO SFU */}
                            {isCameraOn || isScreenSharing || isRemoteVideoActive ? (
                              <video
                                ref={(el) => {
                                  videoMediaRef.current = el;
                                  if (el && (isPublisher || isCameraOn || isScreenSharing) && localMediaRef.current) {
                                    if (el.srcObject !== localMediaRef.current) el.srcObject = localMediaRef.current;
                                  } else if (el && remoteMediaRef.current && el.srcObject !== remoteMediaRef.current) {
                                    el.srcObject = remoteMediaRef.current;
                                  }
                                  if (el && el.srcObject) {
                                    void el.play().then(() => setViewerPlaybackNeedsTap(false)).catch(() => setViewerPlaybackNeedsTap(true));
                                  }
                                }}
                                autoPlay
                                playsInline
                                muted={isPublisher}
                                controls={!isPublisher}
                                onLoadedMetadata={(event) => setVideoDimensions({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })}
                                onResize={(event) => setVideoDimensions({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })}
                                className="absolute inset-0 h-full w-full bg-black"
                                style={getArenaOrientationVideoStyle(videoDimensions.width, videoDimensions.height, streamVideoOrientation, isPublisher)}
                              />
                            ) : (
                              <div className="w-full h-full bg-gradient-to-br from-[#0d0d0d] via-[#161618] to-[#0a0a0c] flex flex-col items-center justify-center p-6 text-center space-y-4 relative overflow-hidden">
                                {/* BACKGROUND ANIMATED SHINE */}
                                <div className="absolute -top-24 -left-24 w-72 h-72 bg-orange-500/10 rounded-full blur-3xl pointer-events-none animate-pulse" />
                                <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-red-500/10 rounded-full blur-3xl pointer-events-none animate-pulse" />

                                <div className="w-20 h-20 rounded-full bg-neutral-900/90 border-2 border-orange-500/50 flex items-center justify-center shadow-2xl relative z-10">
                                  <Shield className="w-10 h-10 text-orange-500" />
                                  <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-red-500 border-2 border-black flex items-center justify-center">
                                    <Radio className="w-3 h-3 text-white animate-ping" />
                                  </span>
                                </div>

                                <div className="z-10 max-w-lg space-y-1">
                                  <span className="text-[10px] font-black text-orange-400 uppercase tracking-widest bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/30 inline-block mb-1">
                                    ESTÚDIO ARENA — TRANSMISSÃO NATIVA ({streamQualityMode})
                                  </span>
                                  <h4 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                                    {selectedActiveViewerStream.titulo}
                                  </h4>
                                  <p className="text-xs text-neutral-400">
                                    Mestre Responsável: <strong className="text-orange-400">{selectedActiveViewerStream.professorNome}</strong>
                                  </p>
                                </div>

                                {!isPublisher && selectedActiveViewerStream.status === 'ao_vivo' && viewerAcceptanceId && !viewerJoinRequested && (
                                  <button type="button" onClick={() => setViewerJoinRequested(true)} className="z-10 flex min-h-16 w-full max-w-lg items-center justify-center gap-3 rounded-2xl bg-red-600 px-6 py-5 text-sm font-black uppercase text-white shadow-xl hover:bg-red-500"><Video className="h-6 w-6" /> ENTRAR NA TRANSMISSÃO AO VIVO</button>
                                )}
                                {!isPublisher && viewerJoinRequested && !isRemoteVideoActive && <p className="z-10 rounded-xl border border-neutral-700 bg-black/70 px-4 py-3 text-xs font-bold text-neutral-200">{sfuConnectionStatus || 'Conectando à transmissão. Aguarde o primeiro quadro de vídeo...'}</p>}
                                {!isPublisher && viewerJoinRequested && sfuConnectionStatus.startsWith('Conexão perdida') && <button type="button" onClick={() => { setViewerJoinRequested(false); window.setTimeout(() => setViewerJoinRequested(true), 0); }} className="z-10 rounded-xl border border-neutral-700 px-4 py-2 text-xs font-bold text-white">Tentar novamente</button>}
                                {/* EQUALIZER SOUND BARS SIMULATION */}
                                <div className="flex items-end gap-1.5 h-6 my-1 z-10">
                                  <span className="w-1.5 bg-orange-500 rounded-full animate-bounce h-full" style={{ animationDelay: '0ms' }} />
                                  <span className="w-1.5 bg-red-500 rounded-full animate-bounce h-2/3" style={{ animationDelay: '150ms' }} />
                                  <span className="w-1.5 bg-amber-400 rounded-full animate-bounce h-4/5" style={{ animationDelay: '300ms' }} />
                                  <span className="w-1.5 bg-orange-600 rounded-full animate-bounce h-1/2" style={{ animationDelay: '450ms' }} />
                                  <span className="w-1.5 bg-red-400 rounded-full animate-bounce h-3/4" style={{ animationDelay: '200ms' }} />
                                </div>

                                {/* TRANSMISSION DIRECT ACTION BUTTONS (FOR PROFESSORS & ADMINS) */}
                                {(user.tipo === 'admin' || user.tipo === 'professor' || user.tipo === 'instrutor') && (
                                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1 z-10">
                                    <button
                                      onClick={() => isCameraOn ? handleDisableCamera() : void handleEnableCamera()}
                                      className="bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-extrabold text-xs py-2.5 px-4 rounded-xl transition shadow-lg cursor-pointer flex items-center gap-2"
                                    >
                                      <Video className="w-4 h-4" />
                                      {isCameraOn ? 'Desativar Câmera' : 'Ativar Câmera'}
                                    </button>
                                    <button
                                      onClick={() => isScreenSharing ? void handleStopScreenShare() : void handleEnableScreenShare()}
                                      className="bg-neutral-800 hover:bg-neutral-700 text-white font-extrabold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer flex items-center gap-2 border border-neutral-700"
                                    >
                                      <Monitor className="w-4 h-4 text-orange-400" />
                                      {isScreenSharing ? 'Encerrar compartilhamento' : 'Compartilhar Tela'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* PAUSED OVERLAY */}
                            {selectedActiveViewerStream.status === 'pausada' && (
                              <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-20">
                                <Pause className="w-16 h-16 text-amber-400 animate-pulse mb-3" />
                                <h4 className="text-lg font-black text-amber-400 uppercase tracking-wider">
                                  Transmissão Pausada Temporariamente
                                </h4>
                                <p className="text-xs text-neutral-300 mt-1 max-w-md">
                                  O mestre responsável pausou o sinal da chamada. A aula retornará em instantes.
                                </p>
                              </div>
                            )}

                            {/* LIVE BADGE & PARTICIPANTS COUNT */}
                            <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2 z-10">
                              <span className="bg-red-600 text-white font-black text-[10px] uppercase tracking-widest py-1 px-3 rounded-full flex items-center gap-1.5 shadow-lg">
                                <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                                AO VIVO NA ARENA
                              </span>
                              <span className="bg-black/70 backdrop-blur-md text-neutral-300 font-bold text-[10px] py-1 px-2.5 rounded-full border border-neutral-800 flex items-center gap-1.5 shadow">
                                <Users className="w-3.5 h-3.5 text-orange-400" />
                                {arenaViewerCount ?? 0} espectadores • limite 50
                              </span>
                            </div>

                            {viewerPlaybackNeedsTap && !isPublisher && isRemoteVideoActive && <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-4"><button type="button" onClick={handleActivateViewerPlayback} className="flex min-h-16 w-full max-w-lg items-center justify-center gap-3 rounded-2xl bg-red-600 px-6 py-5 text-sm font-black uppercase text-white shadow-xl hover:bg-red-500"><Play className="h-6 w-6" /> TOQUE PARA EXIBIR A TRANSMISSÃO</button></div>}
                            {/* MOBILE CAMERA FLIP FLOATING BUTTON */}
                            {isCameraOn && (
                              <button
                                onClick={handleFlipCamera}
                                className="absolute top-4 right-4 bg-black/80 hover:bg-black text-white p-2.5 rounded-full border border-neutral-700 z-10 transition cursor-pointer flex items-center gap-1 text-[10px] font-bold shadow-xl"
                                title="Alternar Câmera Frontal / Traseira"
                              >
                                <RotateCcw className="w-4 h-4 text-orange-400" />
                                <span className="hidden sm:inline">Inverter Câmera</span>
                              </button>
                            )}
                            {isPublisher && <button type="button" onClick={() => void handleSetStreamOrientation(streamVideoOrientation === 'landscape' ? 'portrait' : 'landscape')} className="absolute bottom-4 right-4 z-20 flex items-center gap-2 rounded-xl border border-orange-400/40 bg-black/85 px-3 py-2.5 text-[10px] font-black uppercase text-white shadow-xl transition hover:bg-neutral-900" title="Alternar enquadramento para todos os espectadores"><RotateCcw className="h-4 w-4 text-orange-400" />{streamVideoOrientation === 'landscape' ? 'Deixar vertical' : 'Deixar horizontal'}</button>}
                          </div>

                        {/* CONTROL BAR (CONTROLES INTERATIVOS CONFORME PERFIL) */}
                        <div className="mt-3 rounded-xl border border-neutral-800 bg-neutral-950/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="flex items-center gap-2 text-neutral-300">
                            <Activity className={`w-3.5 h-3.5 ${isPublisher ? 'text-red-400' : 'text-orange-400'}`} />
                            {sfuConnectionStatus || (isPublisher ? 'Você está transmitindo pelo Estúdio Arena' : 'Aguardando conexão')}
                          </span>
                          {isPublisher && /(Reconect|instável|Sem conexão|Falha temporária|Sincronização manual)/i.test(sfuConnectionStatus) && (
                            <button type="button" onClick={() => publisherReconnectRef.current?.retry()} className="rounded-lg border border-orange-500/40 bg-orange-500/10 px-3 py-1.5 text-[10px] font-black uppercase text-orange-300 hover:bg-orange-500/20">
                              Sincronizar agora
                            </button>
                          )}
                          <span className="text-neutral-500">{arenaViewerCount ?? 0}/50 espectadores conectados</span>
                        </div>

                        {isScreenSharing && (
                          <div className="mx-auto mt-3 w-full max-w-3xl rounded-2xl border border-orange-500/30 bg-neutral-950/95 p-3 text-left">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-[10px] font-black uppercase tracking-wider text-orange-400">Posição da câmera</p>
                                <p className="text-[11px] text-neutral-400">Escolha onde seu rosto aparece para os espectadores.</p>
                              </div>
                              <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-red-300">Tela ao vivo</span>
                            </div>
                            <div className="grid grid-cols-4 gap-2">
                              {([
                                { value: 'top-left', short: 'Sup. esq.', glyph: '↖', label: 'Superior esquerdo' },
                                { value: 'top-right', short: 'Sup. dir.', glyph: '↗', label: 'Superior direito' },
                                { value: 'bottom-left', short: 'Inf. esq.', glyph: '↙', label: 'Inferior esquerdo' },
                                { value: 'bottom-right', short: 'Inf. dir.', glyph: '↘', label: 'Inferior direito' },
                              ] as const).map((option) => (
                                <button
                                  key={option.value}
                                  type="button"
                                  aria-label={option.label}
                                  aria-pressed={cameraOverlayPosition === option.value}
                                  onClick={() => handleSetCameraOverlayPosition(option.value)}
                                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2 text-center transition ${cameraOverlayPosition === option.value ? 'border-orange-400 bg-orange-500/15 text-orange-200 shadow-[0_0_16px_rgba(249,115,22,0.15)]' : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:border-neutral-600 hover:text-white'}`}
                                >
                                  <span className="text-lg leading-none">{option.glyph}</span>
                                  <span className="text-[9px] font-bold">{option.short}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {screenShareError && (
                          <div role="alert" className="mx-auto mt-3 w-full max-w-3xl rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
                            {screenShareError}
                          </div>
                        )}

                        <div className="mt-4 p-4 bg-neutral-950 rounded-2xl border border-neutral-850 flex flex-wrap items-center justify-between gap-3 text-xs">
                          {/* LEFT CONTROLS: MEDIA CONTROL ACCORDING TO ROLE */}
                          <div className="flex flex-wrap items-center gap-2">
                            {user.tipo === 'admin' ? (
                              <span className="text-[10px] font-black text-orange-400 uppercase tracking-wider block mr-1">
                                PAINEL DO ADMINISTRADOR:
                              </span>
                            ) : (
                              <span className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block mr-1">
                                CONTROLES DA SALA:
                              </span>
                            )}

                            {/* MIC TOGGLE (FOR ADMIN / PROFESSOR / PERMITTED) */}
                            {(user.tipo === 'admin' || user.tipo === 'professor' || user.tipo === 'instrutor') && (
                              <button
                                onClick={() => {
                                  const nextMicState = !isMicOn;
                                  setIsMicOn(nextMicState);
                                  localMediaRef.current?.getAudioTracks().forEach((track) => { track.enabled = nextMicState; });
                                  addTechnicalLog(`🎙️ Microfone ${nextMicState ? 'Ativado' : 'Silenciado'}`, 'info');
                                }}
                                className={`p-2.5 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${
                                  isMicOn ? 'bg-neutral-800 text-white hover:bg-neutral-750' : 'bg-red-600/30 text-red-400 border border-red-500/40'
                                }`}
                              >
                                {isMicOn ? <Mic className="w-4 h-4 text-emerald-400" /> : <MicOff className="w-4 h-4 text-red-400" />}
                                <span>{isMicOn ? 'Mic On' : 'Mic Off'}</span>
                              </button>
                            )}

                            {/* CAMERA TOGGLE */}
                            {(user.tipo === 'admin' || user.tipo === 'professor' || user.tipo === 'instrutor') && (
                              <button
                                onClick={() => {
                                  if (isCameraOn) handleDisableCamera();
                                  else void handleEnableCamera();
                                }}
                                className={`p-2.5 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${
                                  isCameraOn ? 'bg-neutral-800 text-white hover:bg-neutral-750' : 'bg-red-600/30 text-red-400 border border-red-500/40'
                                }`}
                              >
                                {isCameraOn ? <Video className="w-4 h-4 text-emerald-400" /> : <VideoOff className="w-4 h-4 text-red-400" />}
                                <span>{isCameraOn ? 'Câmera On' : 'Câmera Off'}</span>
                              </button>
                            )}

                            {/* SCREEN SHARE TOGGLE */}
                            {(user.tipo === 'admin' || user.tipo === 'professor' || user.tipo === 'instrutor') && (
                              <button
                                onClick={() => {
                                  if (isScreenSharing) void handleStopScreenShare();
                                  else void handleEnableScreenShare();
                                }}
                                className={`p-2.5 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${
                                  isScreenSharing ? 'bg-orange-500 text-white' : 'bg-neutral-800 hover:bg-neutral-750 text-neutral-300'
                                }`}
                              >
                                <Monitor className="w-4 h-4 text-orange-400" />
                                <span className="hidden sm:inline">{isScreenSharing ? 'Compartilhando' : 'Tela'}</span>
                              </button>
                            )}

                            {/* STUDENT RAISE HAND BUTTON */}
                            {user.tipo !== 'admin' && (
                              <button
                                onClick={handleToggleRaiseHand}
                                className={`p-2.5 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${
                                  handRaisedUsers.includes(user.nome || 'Aluno')
                                    ? 'bg-amber-500 text-black shadow-lg animate-pulse'
                                    : 'bg-neutral-800 hover:bg-neutral-750 text-neutral-300'
                                }`}
                              >
                                <Hand className="w-4 h-4 text-amber-400" />
                                <span>{handRaisedUsers.includes(user.nome || 'Aluno') ? 'Mão Levantada ✋' : 'Levantar Mão'}</span>
                              </button>
                            )}

                            {/* STREAM QUALITY SELECTOR */}
                            <div className="flex items-center gap-1 bg-neutral-900 px-2 py-1.5 rounded-xl border border-neutral-800 text-[11px]">
                              <span className="text-neutral-500 font-bold hidden sm:inline">Qualidade:</span>
                              <select
                                value={streamQualityMode}
                                onChange={(e) => {
                                  void handleChangeStreamQuality(e.target.value as '1080p' | '720p' | '480p');
                                }}
                                className="bg-transparent text-orange-400 font-bold outline-none cursor-pointer"
                              >
                                <option value="1080p">1080p (FHD)</option>
                                <option value="720p">720p (HD)</option>
                                <option value="480p">480p (SD)</option>
                              </select>
                            </div>
                          </div>

                          {/* RIGHT CONTROLS: STREAM STATE MANAGEMENT (ADMIN ONLY) */}
                          <div className="flex flex-wrap items-center gap-2">
                            {user.tipo === 'admin' && (
                              <>
                                <button
                                  onClick={triggerConfirmMuteAll}
                                  className="bg-neutral-800 hover:bg-neutral-750 text-amber-400 border border-amber-500/30 font-bold text-xs py-2 px-3 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                                  title="Silenciar todos os alunos da sala"
                                >
                                  <MicOff className="w-3.5 h-3.5" /> Mutar Alunos
                                </button>

                                {selectedActiveViewerStream.status === 'ao_vivo' ? (
                                  <button
                                    onClick={() => {
                                      handleChangeStreamStatus(selectedActiveViewerStream.id, 'pausada');
                                      addTechnicalLog('⏸️ Transmissão pausada pelo Administrador.', 'warn');
                                    }}
                                    className="bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs py-2 px-3.5 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                                  >
                                    <Pause className="w-4 h-4" /> Pausar
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => {
                                      handleChangeStreamStatus(selectedActiveViewerStream.id, 'ao_vivo');
                                      addTechnicalLog('▶️ Transmissão retomada pelo Administrador.', 'success');
                                    }}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs py-2 px-3.5 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                                  >
                                    <Play className="w-4 h-4" /> Retomar
                                  </button>
                                )}

                                <button
                                  onClick={triggerConfirmEndStream}
                                  className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-3.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-lg shadow-red-600/20"
                                >
                                  <XCircle className="w-4 h-4" /> Encerrar Aula
                                </button>
                              </>
                            )}

                            {/* LEAVE ROOM BUTTON FOR NON-ADMINS */}
                            {user.tipo !== 'admin' && (
                              <button
                                onClick={triggerConfirmLeaveRoom}
                                className="bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-extrabold text-xs py-2 px-3.5 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                              >
                                <X className="w-4 h-4" /> Sair da Chamada
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* STATE 3: END SCREEN (ENCERRADA) */}
              {selectedActiveViewerStream.status === 'encerrada' && (
                <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-8 text-center space-y-6 shadow-2xl relative overflow-hidden my-auto">
                  <div className="w-20 h-20 bg-neutral-950 rounded-2xl border border-neutral-800 flex items-center justify-center mx-auto p-3 shadow-lg">
                    <Shield className="w-12 h-12 text-orange-500" />
                  </div>
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 bg-emerald-500/10 py-1 px-3 rounded-full border border-emerald-500/20">
                      SESSÃO ENCERRADA
                    </span>
                    <h3 className="text-xl font-black text-white uppercase tracking-wider">ARENA DO COMPETIDOR</h3>
                  </div>

                  <div className="p-6 bg-neutral-950 rounded-2xl border border-neutral-850 space-y-3 text-xs text-neutral-300 max-w-lg mx-auto">
                    <p className="text-base font-bold text-white leading-relaxed">
                      "Esta sessão foi encerrada. A transmissão nativa do Estúdio Arena está encerrada."
                    </p>
                    <p className="text-neutral-400">Arena do Competidor — Tradição & Competitividade</p>
                    {hasStreamAvailableRecording(selectedActiveViewerStream) && (
                      <div className="pt-3 border-t border-neutral-900 text-left space-y-2">
                        <p className="text-[11px] text-emerald-400 font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          Gravação disponível no Google Drive institucional.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* SIDE PANEL: CHAT AO VIVO, PARTICIPANTES & LOGS TÉCNICOS */}
            <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-4 flex flex-col justify-between h-full min-h-[420px]">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-neutral-850 mb-3">
                  <div className="flex items-center gap-1 bg-neutral-900 p-1 rounded-xl border border-neutral-850 w-full">
                    <button
                      onClick={() => setActiveRoomTab('chat')}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] sm:text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                        activeRoomTab === 'chat'
                          ? 'bg-orange-500 text-white shadow'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat Local</span>
                    </button>
                    <button
                      onClick={() => setActiveRoomTab('participants')}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] sm:text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                        activeRoomTab === 'participants'
                          ? 'bg-orange-500 text-white shadow'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Membros ({activeParticipantsList.length})</span>
                    </button>
                    <button
                      onClick={() => setActiveRoomTab('logs')}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] sm:text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                        activeRoomTab === 'logs'
                          ? 'bg-orange-500 text-white shadow'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                      title="Logs Técnicos e Diagnóstico Local"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Logs</span>
                    </button>
                  </div>
                </div>

                {/* TAB 1: PARTICIPANTS LIST WITH KICK & MUTE CONTROLS */}
                {activeRoomTab === 'participants' && (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1 text-xs">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">
                        Participantes nesta sessão • {arenaViewerCount ?? 0} espectadores conectados
                      </span>
                      {user.tipo === 'admin' && (
                        <button
                          onClick={triggerConfirmMuteAll}
                          className="text-[9px] font-bold text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <MicOff className="w-3 h-3" /> Silenciar Todos
                        </button>
                      )}
                    </div>

                    {(activeParticipantEntries.length ? activeParticipantEntries : activeParticipantsList.map((name, index) => ({ id: `participant-${index}`, name, color: '#d4d4d8' }))).map((participant, idx) => {
                      const pName = participant.name;
                      const participantColor = participant.color || '#d4d4d8';
                      const isProfessor = pName === selectedActiveViewerStream?.professorNome;
                      const isMe = pName === user.nome;
                      const isMuted = mutedParticipants.includes(pName);
                      const isHandUp = handRaisedUsers.includes(pName);

                      return (
                        <div key={participant.id} className="p-2.5 rounded-xl bg-neutral-950 border border-neutral-850 flex items-center justify-between gap-2" style={{ borderLeftColor: participantColor, borderLeftWidth: 3 }}>
                          <div className="flex items-center gap-2 truncate">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: participantColor }} />
                            <div className="truncate">
                              <span className="font-bold block truncate" style={{ color: participantColor }}>{pName}</span>
                              {isMuted && <span className="text-[9px] text-red-400 font-mono block">🎙️ Microfone Silenciado</span>}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isHandUp && (
                              <span className="text-xs animate-bounce" title="Solicitou palavra">✋</span>
                            )}
                            {isProfessor && (
                              <span className="text-[9px] bg-orange-500/20 text-orange-400 font-bold px-2 py-0.5 rounded-md border border-orange-500/30">
                                Mestre
                              </span>
                            )}
                            {isMe && (
                              <span className="text-[9px] bg-neutral-800 text-neutral-400 font-bold px-2 py-0.5 rounded-md">
                                Você
                              </span>
                            )}

                            {/* ADMIN KICK CONTROL */}
                            {user.tipo === 'admin' && !isMe && (
                              <button
                                onClick={() => triggerConfirmRemoveParticipant(pName)}
                                className="p-1 hover:bg-red-600/30 text-neutral-500 hover:text-red-400 rounded transition cursor-pointer"
                                title={`Remover ${pName} da sala`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* TAB 2: LIVE CHAT MESSAGES */}
                {activeRoomTab === 'chat' && (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1 text-xs">
                    {liveChatMessages.map((msg) => (
                      <div key={msg.id} className="p-2.5 rounded-xl bg-neutral-950 border border-neutral-850 space-y-1">
                        <div className="flex items-center justify-between">
                          <strong className={`text-[11px] font-bold ${msg.isAdmin ? 'text-orange-400' : 'text-neutral-300'}`} style={{ color: msg.color || undefined }}>
                            {msg.sender} {msg.isAdmin && '👑'}
                          </strong>
                          <span className="text-[9px] text-neutral-500">{msg.time}</span>
                        </div>
                        <p className="text-neutral-300 leading-snug">{msg.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* TAB 3: TECHNICAL LOGS & DIAGNOSTICS */}
                {activeRoomTab === 'logs' && (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1 font-mono text-[10px]">
                    <div className="flex items-center justify-between mb-1 pb-1 border-b border-neutral-850">
                      <span className="text-neutral-400 font-bold uppercase">Diagnóstico do Estúdio</span>
                      <button
                        onClick={() => setTechnicalLogs([])}
                        className="text-neutral-500 hover:text-white text-[9px] underline cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>

                    {technicalLogs.length === 0 ? (
                      <p className="text-neutral-500 italic p-2">Nenhum evento registrado no momento.</p>
                    ) : (
                      technicalLogs.map((log) => (
                        <div key={log.id} className="p-2 bg-neutral-950 rounded-lg border border-neutral-850 space-y-0.5">
                          <span className="text-neutral-500 text-[9px]">{log.timestamp}</span>
                          <p
                            className={
                              log.level === 'error'
                                ? 'text-red-400 font-bold'
                                : log.level === 'warn'
                                ? 'text-amber-400 font-bold'
                                : log.level === 'success'
                                ? 'text-emerald-400 font-bold'
                                : 'text-neutral-300'
                            }
                          >
                            {log.message}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* CHAT INPUT FORM */}
              {activeRoomTab !== 'logs' && (
                <div className="pt-3 border-t border-neutral-850 space-y-1.5">
                  <form onSubmit={handleSendLiveChatMessage} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Digite sua mensagem no chat da transmissão..."
                      maxLength={500}
                      value={chatInputText}
                      onChange={(e) => setChatInputText(e.target.value)}
                      className="flex-1 bg-neutral-900 border border-neutral-800 text-white rounded-xl py-2 px-3 text-xs outline-none focus:border-orange-500"
                    />
                    <button
                      type="submit"
                      className="bg-orange-500 hover:bg-orange-600 text-white p-2 rounded-xl transition cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                  <p className="text-[9px] text-neutral-500 italic text-center">
                    💬 Mensagens sincronizadas com todos os participantes da transmissão.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================================= */}
      {/* MODAL 0: CONFIRMAÇÃO OBRIGATÓRIA PARA AÇÕES CRÍTICAS NA SALA               */}
      {/* ========================================================================= */}
      {confirmModal.open && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[999999] flex items-center justify-center p-4 animate-fade-in text-left">
          <div className="bg-[#141414] border border-amber-500/40 rounded-3xl p-6 max-w-md w-full shadow-2xl relative space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-amber-500/20 rounded-2xl border border-amber-500/40 text-amber-400">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-wider">{confirmModal.title}</h3>
                <p className="text-[10px] text-amber-400 mt-0.5 uppercase tracking-widest font-bold">Confirmação de Segurança</p>
              </div>
            </div>

            <div className="p-4 bg-neutral-950 rounded-2xl border border-neutral-850 text-xs text-neutral-300 leading-relaxed">
              {confirmModal.message}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal({ open: false, type: null })}
                className="bg-neutral-800 hover:bg-neutral-750 text-neutral-300 font-extrabold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer"
              >
                {confirmModal.type === 'leave_viewer' ? 'Não, continuar assistindo' : 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={confirmModal.confirmAction}
                className="bg-gradient-to-r from-red-600 to-orange-600 hover:brightness-110 text-white font-extrabold text-xs py-2.5 px-5 rounded-xl transition shadow-lg shadow-red-600/20 cursor-pointer flex items-center gap-2"
              >
                {confirmModal.type === 'leave_viewer' ? 'Sim, sair da transmissão' : 'Sim, Confirmar Ação'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: EXCLUSÃO PERMANENTE DA TRANSMISSÃO (DRIVE E SISTEMA)             */}
      {/* ========================================================================= */}
      {deletingStreamConfirmItem && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[99999] flex items-center justify-center p-4 animate-fade-in text-left">
          <div className="bg-[#141414] border border-red-500/40 rounded-3xl p-6 max-w-lg w-full shadow-2xl relative space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-red-600/20 rounded-2xl border border-red-500/40 text-red-500">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-wider">CONFIRMAR EXCLUSÃO PERMANENTE</h3>
                <p className="text-xs text-red-400 mt-0.5">Exclusão veemente do sistema e do Google Drive</p>
              </div>
            </div>

            <div className="p-4 bg-neutral-950 rounded-2xl border border-neutral-850 space-y-2 text-xs text-neutral-300">
              <p className="text-sm font-bold text-white">
                Deseja apagar de forma veemente a transmissão abaixo?
              </p>
              <p className="text-orange-400 font-bold">"{deletingStreamConfirmItem.titulo}"</p>
              <p className="text-neutral-400 leading-relaxed pt-2 border-t border-neutral-900">
                {isGoogleMeet(deletingStreamConfirmItem)
                  ? '⚠️ Esta ação removerá os registros da plataforma, o vínculo com a reunião do Google Meet e os arquivos de gravação associados no Google Drive de forma irreversível.'
                  : isArenaStudio(deletingStreamConfirmItem)
                  ? '⚠️ Esta ação removerá permanentemente os registros desta transmissão do Estúdio Arena da plataforma de forma irreversível.'
                  : `⚠️ Esta ação removerá permanentemente os registros desta transmissão (${getProviderDisplayName(deletingStreamConfirmItem)}) da plataforma.`}
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeletingStream}
                onClick={() => setDeletingStreamConfirmItem(null)}
                className="bg-neutral-800 hover:bg-neutral-750 disabled:opacity-50 text-neutral-300 font-extrabold text-xs py-3 px-5 rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingStream}
                onClick={handleConfirmDeleteStreamVehemently}
                className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-extrabold text-xs py-3 px-6 rounded-xl transition shadow-lg shadow-red-600/30 cursor-pointer flex items-center gap-2"
              >
                {isDeletingStream ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Excluindo Permanentemente...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    {isArenaStudio(deletingStreamConfirmItem)
                      ? 'Sim, Excluir Transmissão'
                      : 'Sim, Excluir do Drive e do Sistema'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: GERENCIAR PATROCINADORES EM TEMPO REAL (WITH FILE UPLOAD & URL)  */}
      {/* ========================================================================= */}
      {(managingSponsorsStreamId || isLiveSponsorsDrawerOpen) && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[99999] flex items-center justify-center p-4 overflow-y-auto animate-fade-in text-left">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 max-w-xl w-full shadow-2xl relative my-8">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-850 mb-6">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  Patrocinadores & Anúncios em Tempo Real
                </h3>
              </div>
              <button
                onClick={() => {
                  setManagingSponsorsStreamId(null);
                  setIsLiveSponsorsDrawerOpen(false);
                }}
                className="p-2 text-neutral-400 hover:text-white rounded-xl bg-neutral-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* ADD NEW SPONSOR FORM WITH BOTH FILE UPLOAD AND URL OPTION */}
            <form
              onSubmit={(e) => handleAddSponsor(e, managingSponsorsStreamId || selectedActiveViewerStream?.id)}
              className="space-y-3.5 mb-6 p-4 bg-neutral-950 rounded-2xl border border-neutral-850"
            >
              <h4 className="text-xs font-black text-amber-400 uppercase tracking-wider">Cadastrar Novo Patrocinador</h4>

              <div className="space-y-1">
                <label className="text-[9px] text-neutral-400 font-bold uppercase block">Nome da Marca / Patrocinador *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Keiko Raca Fightwear"
                  value={sponsorForm.nome}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, nome: e.target.value })}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-amber-500 outline-none"
                />
              </div>

              {/* FILE UPLOAD INPUT FOR SPONSORS */}
              <div className="space-y-2 pt-1">
                <label className="text-[9px] text-amber-400 font-bold uppercase block">Opção A: Upload de Imagem do Computador</label>
                <div className="flex items-center gap-3 bg-[#1a1a1a] p-2.5 rounded-xl border border-neutral-800">
                  <button
                    type="button"
                    onClick={() => sponsorFileInputRef.current?.click()}
                    className="bg-amber-500 hover:bg-amber-600 text-black font-extrabold text-[10px] py-2 px-3.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" /> Escolher Banner / Logo
                  </button>
                  <span className="text-[11px] text-neutral-400 truncate flex-1 font-medium">
                    {sponsorForm.localBase64 ? '✅ Imagem Carregada!' : 'Nenhuma imagem enviada'}
                  </span>
                  <input
                    ref={sponsorFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleSponsorFileUpload}
                    className="hidden"
                  />
                </div>
              </div>

              {/* URL INPUT OPTION */}
              <div className="space-y-1 pt-1">
                <label className="text-[9px] text-neutral-400 font-bold uppercase block">Opção B: Ou Link da Imagem (URL)</label>
                <input
                  type="text"
                  placeholder="https://..."
                  value={sponsorForm.imagemUrl}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, imagemUrl: e.target.value, localBase64: null })}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2 px-3 text-xs focus:border-amber-500 outline-none"
                />
              </div>

              {/* IMAGE PREVIEW */}
              {(sponsorForm.localBase64 || sponsorForm.imagemUrl) && (
                <div className="p-2 bg-black rounded-xl border border-amber-500/30 flex items-center gap-3">
                  <img
                    src={sponsorForm.localBase64 || sponsorForm.imagemUrl}
                    alt="Preview"
                    className="h-10 w-20 object-contain rounded bg-neutral-900 p-1"
                  />
                  <span className="text-[10px] text-amber-400 font-bold">Pré-visualização do Banner</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-600 text-black font-black text-xs py-2.5 rounded-xl transition cursor-pointer shadow-lg shadow-amber-500/10"
              >
                + Cadastrar Patrocinador
              </button>
            </form>

            {/* LIST OF SPONSORS WITH LIVE TOGGLE BUTTON */}
            <div className="space-y-3">
              <h4 className="text-xs font-black text-white uppercase tracking-wider">Ativar / Exibir no Ao Vivo</h4>

              {(() => {
                const targetId = managingSponsorsStreamId || selectedActiveViewerStream?.id;
                const stream = liveStreams.find((s) => s.id === targetId);
                const sponsors = stream?.patrocinadores || [];

                if (sponsors.length === 0) {
                  return <p className="text-xs text-neutral-500 italic">Nenhum patrocinador cadastrado ainda.</p>;
                }

                return (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {sponsors.map((p) => {
                      const isActive = stream?.patrocinadorAtivoId === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                            isActive
                              ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                              : 'bg-neutral-900 border-neutral-800 text-white'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <img src={p.imagemUrl} alt={p.nome} className="w-12 h-8 object-contain bg-black/40 rounded p-1" />
                            <div>
                              <strong className="text-xs font-bold block">{p.nome}</strong>
                              <span className="text-[9px] opacity-70">Slogan / Exibição em Tempo Real</span>
                            </div>
                          </div>

                          <button
                            onClick={() => handleToggleSponsorActive(stream.id, p.id)}
                            className={`text-xs font-black py-1.5 px-3 rounded-lg transition cursor-pointer ${
                              isActive
                                ? 'bg-amber-500 text-black shadow-md'
                                : 'bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700'
                            }`}
                          >
                            {isActive ? 'Exibindo Ao Vivo 🔴' : 'Ativar no Ao Vivo'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
