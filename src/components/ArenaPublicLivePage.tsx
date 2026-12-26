import React, { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, ArrowLeft, Loader2, MessageCircle, Radio, Send, ShieldCheck, Users, Video } from 'lucide-react';
import { getArenaReceivedBytes, getArenaStreamState, leaveArenaMedia, reportArenaUsage, sendArenaChatMessage, subscribeArenaMedia, type ArenaSfuUsage } from '../utils/arenaSfuClient';

type Props = {
  streamId: string;
  token?: string | null;
  userName?: string;
  isAdmin?: boolean;
};

type StreamState = {
  stream?: { id: string; titulo: string; descricao?: string; professorNome?: string; status: string; visibilidade: string };
  isLive?: boolean;
  viewers?: number;
  usage?: ArenaSfuUsage;
  chatMessages?: { id: string; sender: string; text: string; createdAt: string; isAdmin?: boolean }[];
};

export default function ArenaPublicLivePage({ streamId, token, userName, isAdmin = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const timerRef = useRef<number | null>(null);
  const [state, setState] = useState<StreamState | null>(null);
  const [status, setStatus] = useState('Carregando transmissão...');
  const [error, setError] = useState('');
  const [chatError, setChatError] = useState('');
  const [connected, setConnected] = useState(false);
  const [chatInputText, setChatInputText] = useState('');
  const [chatSending, setChatSending] = useState(false);

  useEffect(() => {
    let active = true;
    let polling: number | null = null;

    const loadState = async () => {
      try {
        const next = await getArenaStreamState(streamId, token);
        if (!active) return;
        setState(next);
        setError('');
        if (next.isLive) setStatus('Transmissão ao vivo');
        else setStatus(next.stream?.status === 'encerrada' ? 'Transmissão encerrada' : 'Aguardando o professor iniciar a transmissão');
      } catch (err) {
        if (!active) return;
        const message = (err as Error).message || 'Não foi possível acessar esta transmissão.';
        setError(message);
        setStatus('Acesso não disponível');
      }
    };

    void loadState();
    polling = window.setInterval(() => { void loadState(); }, 4000);
    return () => {
      active = false;
      if (polling !== null) window.clearInterval(polling);
    };
  }, [streamId, token]);

  useEffect(() => {
    if (!state?.isLive || pcRef.current || error) return;
    let cancelled = false;
    let pc: RTCPeerConnection | null = null;
    let sessionId = '';
    let viewerKey = '';

    const connect = async () => {
      try {
        setStatus('Conectando à transmissão...');
        const result = await subscribeArenaMedia(streamId, (remoteStream) => {
          if (!cancelled && videoRef.current) {
            videoRef.current.srcObject = remoteStream;
            void videoRef.current.play().catch(() => {});
          }
        }, token);
        if (cancelled) {
          result.pc.close();
          void leaveArenaMedia(streamId, result.sessionId, result.viewerKey, token);
          return;
        }
        pc = result.pc;
        sessionId = result.sessionId;
        viewerKey = result.viewerKey;
        pcRef.current = pc;
        setConnected(true);
        setStatus('Você está assistindo ao vivo');
        timerRef.current = window.setInterval(async () => {
          if (!pc || cancelled) return;
          try {
            const cumulativeBytes = await getArenaReceivedBytes(pc);
            const report = await reportArenaUsage(streamId, sessionId, viewerKey, cumulativeBytes, token);
            setState((prev) => prev ? { ...prev, usage: report.usage } : prev);
            if (report.shouldEndStream) setStatus('A transmissão foi encerrada para proteger a franquia mensal.');
          } catch {
            // O monitor de consumo é tolerante a falhas momentâneas de rede.
          }
        }, 15000);
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message || 'Não foi possível entrar na transmissão.');
          setStatus('Falha ao conectar');
        }
      }
    };

    void connect();
    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      pc?.close();
      if (pcRef.current === pc) pcRef.current = null;
      if (sessionId && viewerKey) void leaveArenaMedia(streamId, sessionId, viewerKey, token);
      setConnected(false);
    };
  }, [streamId, state?.isLive, token, error]);

  const usage = state?.usage;
  const isQuotaWarning = Boolean(usage && usage.warning !== 'normal');

  const handleSendChatMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = chatInputText.trim();
    if (!text || chatSending) return;
    setChatSending(true);
    setChatError('');
    setChatInputText('');
    try {
      const result = await sendArenaChatMessage(streamId, text, token);
      setState((previous) => previous ? {
        ...previous,
        chatMessages: [
          ...(previous.chatMessages || []).filter((message) => message.id !== result.message.id),
          result.message,
        ].slice(-150),
      } : previous);
    } catch (sendError) {
      setChatInputText(text);
      setChatError((sendError as Error).message || 'Não foi possível enviar a mensagem.');
    } finally {
      setChatSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000000] overflow-y-auto bg-[#08090b] text-white">
      <div className="min-h-full flex flex-col">
        <header className="w-full border-b border-neutral-800 bg-[#101113] px-4 py-4 sm:px-8">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/10">
                <Radio className="h-5 w-5 text-orange-400" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-400">Arena do Competidor</p>
                <p className="text-sm font-bold text-white">Transmissão ao vivo</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.location.replace('/')}
              className="inline-flex items-center gap-2 rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs font-bold text-neutral-200 hover:bg-neutral-800"
            >
              <ArrowLeft className="h-4 w-4" /> Sair
            </button>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-5 px-4 py-8 sm:px-8">
          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wider ${state?.isLive ? 'border-red-500/40 bg-red-500/10 text-red-300' : 'border-neutral-700 bg-neutral-900 text-neutral-300'}`}>
                {state?.isLive ? 'AO VIVO' : 'AGENDADA / OFFLINE'}
              </span>
              {state?.stream?.visibilidade === 'privada' && <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[10px] font-bold text-amber-300">PRIVADA</span>}
            </div>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{state?.stream?.titulo || 'Transmissão da Arena'}</h1>
            <p className="text-sm text-neutral-400">
              {state?.stream?.professorNome ? `Professor: ${state.stream.professorNome}` : 'Estúdio Arena'}
              {userName ? ` • Acesso: ${userName}` : ''}
            </p>
            {state?.stream?.descricao && <p className="max-w-3xl text-sm leading-relaxed text-neutral-300">{state.stream.descricao}</p>}
          </section>

          <section className="overflow-hidden rounded-3xl border border-neutral-800 bg-black shadow-2xl">
            <div className="relative aspect-video w-full">
              <video ref={videoRef} autoPlay playsInline controls className="h-full w-full bg-black object-contain" />
              {!connected && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#101113] px-6 text-center">
                  {state?.isLive ? <Loader2 className="h-10 w-10 animate-spin text-orange-400" /> : <Video className="h-10 w-10 text-neutral-600" />}
                  <p className="text-sm font-bold text-white">{status}</p>
                  {error && (
                    <div className="space-y-3">
                      <p className="max-w-xl text-xs text-amber-300">{error}</p>
                      {(error.toLowerCase().includes('privada') || error.toLowerCase().includes('entre na arena')) && (
                        <button
                          type="button"
                          onClick={() => window.location.assign('/')}
                          className="rounded-xl border border-orange-500/40 bg-orange-600/15 px-4 py-2 text-xs font-bold text-orange-200 hover:bg-orange-600/25"
                        >
                          Voltar à Arena para entrar na sua conta
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800 bg-[#111315] px-4 py-3">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-300">
                <Activity className="h-4 w-4 text-orange-400" /> {status}
              </span>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-400">
                <Users className="h-4 w-4" /> {state?.viewers ?? 0} espectadores
              </span>
            </div>
          </section>

          <section className="rounded-2xl border border-neutral-800 bg-[#111315] p-4">
            <div className="mb-3 flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-orange-400" />
              <h2 className="text-xs font-black uppercase tracking-wider text-neutral-200">Chat ao vivo</h2>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-neutral-800 bg-black/30 p-3">
              {(state?.chatMessages || []).length === 0 ? (
                <p className="text-xs text-neutral-500">As mensagens enviadas durante a transmissão aparecerão aqui.</p>
              ) : (
                (state?.chatMessages || []).map((message) => (
                  <div key={message.id} className="text-xs">
                    <span className={message.isAdmin ? 'font-bold text-orange-300' : 'font-bold text-neutral-200'}>{message.sender}</span>
                    <span className="ml-2 text-neutral-400">{message.text}</span>
                    <span className="ml-2 text-[10px] text-neutral-600">{new Date(message.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                ))
              )}
            </div>
            {chatError && <p className="mt-2 text-xs text-amber-300">{chatError}</p>}
            <form onSubmit={handleSendChatMessage} className="mt-3 flex gap-2">
              <input
                value={chatInputText}
                onChange={(event) => setChatInputText(event.target.value)}
                maxLength={500}
                placeholder="Enviar mensagem para a aula..."
                className="min-w-0 flex-1 rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-white outline-none focus:border-orange-500"
              />
              <button type="submit" disabled={chatSending || !chatInputText.trim()} className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">
                <Send className="h-3.5 w-3.5" /> Enviar
              </button>
            </form>
          </section>

          {isAdmin && usage && (
            <section className="rounded-2xl border border-neutral-800 bg-[#111315] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-neutral-200">Franquia mensal do Estúdio Arena</p>
                  <p className="mt-1 text-xs text-neutral-400">{(usage.usedBytes / 1_000_000_000).toFixed(1)} GB de 1.000 GB • limite preventivo em 900 GB</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-black ${isQuotaWarning ? 'bg-amber-500/10 text-amber-300' : 'bg-emerald-500/10 text-emerald-300'}`}>{usage.percent.toFixed(1)}%</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-800">
                <div className={`h-full rounded-full ${isQuotaWarning ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, usage.percent)}%` }} />
              </div>
              {isQuotaWarning && <p className="mt-2 flex items-center gap-2 text-xs text-amber-300"><AlertTriangle className="h-4 w-4" /> Atenção: o consumo mensal está se aproximando do limite preventivo.</p>}
              {!usage.canStart && <p className="mt-2 flex items-center gap-2 text-xs text-red-300"><ShieldCheck className="h-4 w-4" /> O Estúdio Arena bloqueou novas transmissões para proteger a franquia.</p>}
            </section>
          )}

          <p className="text-center text-[11px] text-neutral-600">O áudio e vídeo são transmitidos diretamente pelo serviço de mídia da Arena. Não compartilhe links privados.</p>
        </main>
      </div>
    </div>
  );
}
