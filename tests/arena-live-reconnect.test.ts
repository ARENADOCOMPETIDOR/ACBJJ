import { getArenaReconnectDelay, hasArenaPublisherRevisionChanged } from '../src/utils/arenaSfuClient';
import { getStreamProvider, hasPublicChampionshipLive } from '../src/utils/liveStreamProviderUtils';
import { ARENA_ADMISSION_LOGS_REFRESH_INTERVAL_MS, shouldRefreshArenaAdmissionLogs } from '../src/utils/arenaAdmissionLogPolling';
import { ARENA_SUBSCRIBER_STALE_AFTER_MS, isArenaSubscriberStale } from '../api/_lib/arena-sfu-presence';
import { getArenaCameraOverlayRect } from '../src/utils/arenaScreenShareComposer';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log('PASS:', message);
}

assert(getArenaReconnectDelay(1) === 1000, 'A primeira tentativa automática usa intervalo de 1 segundo');
assert(getArenaReconnectDelay(2) === 2000, 'A segunda tentativa aumenta o intervalo para 2 segundos');
assert(getArenaReconnectDelay(3) === 4000, 'A terceira tentativa aumenta o intervalo para 4 segundos');
assert(getArenaReconnectDelay(6) === 30000, 'O intervalo de reconexão tem limite máximo de 30 segundos');
assert(getArenaReconnectDelay(20) === 30000, 'A reconexão continua com intervalo limitado após muitas tentativas');
assert(shouldRefreshArenaAdmissionLogs(0, 1000), 'O histórico de entradas é consultado no primeiro estado da sala');
assert(!shouldRefreshArenaAdmissionLogs(1000, 1000 + ARENA_ADMISSION_LOGS_REFRESH_INTERVAL_MS - 1), 'O histórico não é relido antes de completar 15 segundos');
assert(shouldRefreshArenaAdmissionLogs(1000, 1000 + ARENA_ADMISSION_LOGS_REFRESH_INTERVAL_MS), 'O histórico volta a atualizar após 15 segundos');
assert(!hasArenaPublisherRevisionChanged(null, 2), 'A primeira revisão observada não dispara uma reconexão redundante');
assert(!hasArenaPublisherRevisionChanged(4, 4), 'A mesma revisão do publicador mantém a sessão atual');
assert(hasArenaPublisherRevisionChanged(4, 5), 'Uma nova sessão do publicador força a ressincronização dos espectadores');
assert(!hasArenaPublisherRevisionChanged(4, 'indisponível'), 'Uma revisão inválida não dispara a ressincronização');
assert(getStreamProvider() === 'estudio_arena', 'O Estúdio Arena é o provedor padrão das novas transmissões');
assert(getStreamProvider({ tipoProvedor: 'estudio_arena' }) === 'estudio_arena', 'O Estúdio Arena permanece selecionado quando explicitamente configurado');
assert(getStreamProvider({ tipoProvedor: 'google_meet', meetUrl: 'https://meet.google.com/abc-defg-hij' }) === 'google_meet', 'Transmissões antigas do Google Meet continuam preservadas');
assert(getStreamProvider({ meetUrl: 'https://meet.google.com/abc-defg-hij' }) === 'google_meet', 'Registros legados sem tipoProvedor mas com link Meet mantêm o provedor externo');

const now = 2_000_000;
assert(!isArenaSubscriberStale(now - 10_000, now), 'Um espectador com heartbeat recente permanece online');
assert(!isArenaSubscriberStale(now - ARENA_SUBSCRIBER_STALE_AFTER_MS + 1, now), 'Um espectador dentro da janela de tolerância permanece online');
assert(isArenaSubscriberStale(now - ARENA_SUBSCRIBER_STALE_AFTER_MS, now), 'Uma sessão sem heartbeat além do limite é removida da presença');
assert(isArenaSubscriberStale(0, now), 'Uma sessão sem registro de atividade não fica presa como online');
assert(isArenaSubscriberStale('inválido', now), 'Um heartbeat inválido não mantém um participante fantasma');



const publicChampionshipLive = {
  isCampeonato: true,
  campeonatoId: 'camp-2026',
  status: 'ao_vivo' as const,
  publicoAlvo: 'todos' as const,
  visibilidade: 'publica' as const,
};
assert(hasPublicChampionshipLive([publicChampionshipLive]), 'Uma transmissão pública de campeonato ao vivo ativa o aviso da tela de login');
assert(!hasPublicChampionshipLive([{ ...publicChampionshipLive, status: 'pausada' }]), 'Uma transmissão pausada não ativa o aviso ao vivo');
assert(!hasPublicChampionshipLive([{ ...publicChampionshipLive, visibilidade: 'privada' }]), 'Uma transmissão privada não aparece como aviso público');
assert(!hasPublicChampionshipLive([{ ...publicChampionshipLive, publicoAlvo: 'competidores' }]), 'Uma transmissão restrita a um público específico não aparece no login público');
assert(!hasPublicChampionshipLive([{ ...publicChampionshipLive, isCampeonato: false }]), 'Uma live sem vínculo com campeonato não ativa o aviso');
assert(!hasPublicChampionshipLive([{ ...publicChampionshipLive, campeonatoId: '' }]), 'Uma live sem identificador de campeonato não ativa o aviso');


const canvasSize = { width: 1600, height: 900 };
const overlayPositions = [
  { position: 'top-right' as const, right: true, bottom: false },
  { position: 'top-left' as const, right: false, bottom: false },
  { position: 'bottom-right' as const, right: true, bottom: true },
  { position: 'bottom-left' as const, right: false, bottom: true },
];
for (const item of overlayPositions) {
  const rect = getArenaCameraOverlayRect(canvasSize.width, canvasSize.height, item.position);
  assert(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= canvasSize.width && rect.y + rect.height <= canvasSize.height,
    'A sobreposição da câmera permanece dentro da tela em ' + item.position);
  assert(item.right ? rect.x > canvasSize.width / 2 : rect.x < canvasSize.width / 2,
    'A posição horizontal respeita ' + item.position);
  assert(item.bottom ? rect.y > canvasSize.height / 2 : rect.y < canvasSize.height / 2,
    'A posição vertical respeita ' + item.position);
}

console.log('Todos os testes de recuperação e presença da live passaram.');
