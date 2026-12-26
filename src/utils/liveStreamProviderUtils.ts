import { LiveStreamItem } from '../types';

export type LiveStreamProviderType =
  | 'google_meet'
  | 'estudio_arena'
  | 'zoom'
  | 'teams'
  | 'youtube'
  | 'vimeo';

export type LiveStreamProviderTarget =
  | Partial<LiveStreamItem>
  | { tipoProvedor?: string | null; meetUrl?: string | null }
  | string
  | null;

export const KNOWN_STREAM_PROVIDERS: readonly LiveStreamProviderType[] = [
  'estudio_arena',
  'google_meet',
  'zoom',
  'teams',
  'youtube',
  'vimeo',
] as const;

/**
 * Indica que o transporte nativo Cloudflare Realtime SFU está habilitado no app.
 * As credenciais permanecem exclusivamente no backend.
 */
export const ARENA_STUDIO_SFU_ENABLED = true;

/**
 * Indica se a gravação automatizada no Estúdio Arena está disponível.
 * Na Etapa 0, a gravação do Estúdio Arena ainda não existe.
 */
export const ARENA_STUDIO_RECORDING_ENABLED = false;

/**
 * Indica se existe uma transmissão pública, vinculada a campeonato e realmente ao vivo.
 * Lives pausadas, privadas, restritas ou sem vínculo de campeonato não ativam o aviso público.
 */
export function hasPublicChampionshipLive(
  streams?: Array<Partial<LiveStreamItem>> | null
): boolean {
  if (!Array.isArray(streams)) return false;

  return streams.some((stream) => {
    if (!stream || typeof stream !== 'object') return false;

    // O endpoint público aplica "todos" como padrão quando o campo legado não existe.
    // O indicador usa o mesmo padrão sem flexibilizar status, vínculo ou privacidade.
    const audience = String(stream.publicoAlvo || 'todos');
    const visibility = stream.visibilidade || (audience === 'todos' ? 'publica' : 'privada');
    const championshipId = stream.campeonatoId;

    return (
      stream.isCampeonato === true &&
      championshipId !== undefined &&
      championshipId !== null &&
      String(championshipId).trim().length > 0 &&
      stream.status === 'ao_vivo' &&
      audience === 'todos' &&
      visibility !== 'privada'
    );
  });
}


/**
 * Normaliza e identifica com segurança o provedor de uma transmissão ou string.
 * Retorna 'estudio_arena' por padrão; registros legados com meetUrl continuam no Google Meet.
 */
export function getStreamProvider(
  target?: LiveStreamProviderTarget
): LiveStreamProviderType {
  if (!target) return 'estudio_arena';

  const rawProvider =
    typeof target === 'string'
      ? target.trim().toLowerCase()
      : (target.tipoProvedor || '').trim().toLowerCase();

  if (KNOWN_STREAM_PROVIDERS.includes(rawProvider as LiveStreamProviderType)) {
    return rawProvider as LiveStreamProviderType;
  }

  // Compatibilidade: registros legados sem tipoProvedor, mas com link Meet,
  // continuam abrindo no serviço externo em vez de serem convertidos para o nativo.
  if (typeof target !== 'string' && String(target.meetUrl || '').trim()) {
    return 'google_meet';
  }

  return 'estudio_arena';
}

/**
 * Verifica se a transmissão utiliza o Google Meet como provedor.
 */
export function isGoogleMeet(
  target?: LiveStreamProviderTarget
): boolean {
  return getStreamProvider(target) === 'google_meet';
}

/**
 * Verifica se a transmissão utiliza o Estúdio Arena nativo.
 */
export function isArenaStudio(
  target?: LiveStreamProviderTarget
): boolean {
  return getStreamProvider(target) === 'estudio_arena';
}

/**
 * Verifica se a transmissão utiliza outro provedor externo (Zoom, Teams, YouTube, Vimeo).
 */
export function isExternalProvider(
  target?: LiveStreamProviderTarget
): boolean {
  const provider = getStreamProvider(target);
  return provider !== 'google_meet' && provider !== 'estudio_arena';
}

/**
 * Determina se a transmissão possui gravação disponível para exibição na interface.
 * REGRA ESTRITA ETAPA 0:
 * - Para Estúdio Arena: NUNCA exibe gravação como disponível nesta etapa (ignora gravacaoStatus/gravacaoUrl legados).
 * - Para Google Meet / Outros provedores: exibe quando houver indicação real de gravação (status 'disponivel').
 */
export function hasStreamAvailableRecording(stream?: Partial<LiveStreamItem> | null): boolean {
  if (!stream) return false;
  // Estúdio Arena: a gravação ainda não existe nesta etapa (ARENA_STUDIO_RECORDING_ENABLED = false).
  // Ignora gravacaoStatus e gravacaoUrl legados para evitar exibir dados contaminados na interface.
  if (isArenaStudio(stream) && !ARENA_STUDIO_RECORDING_ENABLED) {
    return false;
  }
  return stream.gravacaoStatus === 'disponivel';
}

/**
 * Retorna o nome amigável e legível do provedor para exibição na interface.
 */
export function getProviderDisplayName(
  target?: LiveStreamProviderTarget
): string {
  const provider = getStreamProvider(target);
  switch (provider) {
    case 'google_meet':
      return 'Google Meet';
    case 'estudio_arena':
      return 'Estúdio Arena';
    case 'zoom':
      return 'Zoom';
    case 'teams':
      return 'Microsoft Teams';
    case 'youtube':
      return 'YouTube Live';
    case 'vimeo':
      return 'Vimeo';
    default:
      return 'Estúdio Arena';
  }
}

/**
 * Gera um identificador opaco, seguro e estável para a sala interna do Estúdio Arena.
 * - Formato: arena-live-<identificador-opaco>
 * - Não contém nomes, emails, CPFs ou quaisquer dados pessoais.
 * - Não contém credenciais, segredos ou senhas de SFU/LiveKit.
 * - Não reutiliza títulos ou nomes editáveis de transmissão.
 */
export function generateArenaRoomId(): string {
  const randomSuffix = Math.random().toString(36).substring(2, 9);
  const timeSuffix = Date.now().toString(36);
  return `arena-live-${timeSuffix}-${randomSuffix}`;
}

/**
 * Obtém o identificador da sala do Estúdio Arena de uma transmissão existente.
 * Se a transmissão for do Estúdio Arena mas não tiver `arenaRoomId` (ex.: registros legados),
 * produz um identificador opaco derivado estavelmente do id para evitar divergência entre renders.
 */
export function getArenaRoomId(stream?: Partial<LiveStreamItem> | null): string {
  if (!stream) return generateArenaRoomId();
  if (stream.arenaRoomId && stream.arenaRoomId.trim().length > 0) {
    return stream.arenaRoomId.trim();
  }
  if (stream.id) {
    const cleanId = String(stream.id).replace(/[^a-zA-Z0-9]/g, '');
    return `arena-live-legacy-${cleanId || 'studio'}`;
  }
  return generateArenaRoomId();
}

/**
 * Garante que uma transmissão do tipo Estúdio Arena possua um arenaRoomId estável.
 */
export function ensureArenaRoomId(stream: Partial<LiveStreamItem>): string {
  if (stream.arenaRoomId && stream.arenaRoomId.trim().length > 0) {
    return stream.arenaRoomId.trim();
  }
  return generateArenaRoomId();
}

/**
 * Validação de URL do Google Meet.
 */
export function isValidMeetUrl(urlStr?: string | null): boolean {
  if (!urlStr || urlStr.trim().length < 8) return false;
  const clean = urlStr.trim().toLowerCase();
  return (
    clean.includes('meet.google.com') ||
    clean.startsWith('http://') ||
    clean.startsWith('https://')
  );
}

/**
 * Formata URLs externas garantindo protocolo https://.
 */
export function formatExternalUrl(urlStr?: string | null): string {
  if (!urlStr) return '';
  const clean = urlStr.trim();
  if (!clean) return '';
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    return 'https://' + clean;
  }
  return clean;
}

/**
 * Obtém a URL externa de transmissão quando aplicável (Google Meet ou outros provedores externos).
 * Para Estúdio Arena, retorna string vazia pois a transmissão é nativa interna via arenaRoomId.
 */
export function getExternalStreamUrl(stream?: Partial<LiveStreamItem> | null): string {
  if (!stream) return '';
  if (isArenaStudio(stream)) return '';
  return formatExternalUrl(stream.meetUrl);
}

export interface LiveStreamValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Valida os dados de formulário de criação/edição conforme o provedor selecionado.
 * Google Meet: exige link do Google Meet válido.
 * Estúdio Arena: NÃO exige meetUrl nem link externo (utiliza arenaRoomId interno).
 * Outros provedores externos: opcionalmente valida o link se fornecido.
 */
export function validateLiveStreamForm(
  provider: LiveStreamProviderType,
  data: { titulo?: string; customMeetUrl?: string }
): LiveStreamValidationResult {
  const titulo = (data.titulo || '').trim();
  if (!titulo) {
    return { valid: false, error: 'Preencha o título da transmissão!' };
  }

  if (provider === 'google_meet') {
    const meetUrl = (data.customMeetUrl || '').trim();
    if (!meetUrl) {
      return {
        valid: false,
        error: '⚠️ Por favor, informe o Link da Reunião do Google Meet para esta transmissão.',
      };
    }
    if (!isValidMeetUrl(meetUrl)) {
      return {
        valid: false,
        error:
          '⚠️ O link inserido não possui um formato válido do Google Meet. Exemplo de link válido: https://meet.google.com/xxx-xxxx-xxx',
      };
    }
  }

  return { valid: true };
}
