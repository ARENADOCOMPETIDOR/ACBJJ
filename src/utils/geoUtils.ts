import { CheckinLocation } from '../types';

/**
 * Calcula a distância em metros entre duas coordenadas geográficas usando a fórmula de Haversine.
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Raio da Terra em metros
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

export interface LocationValidationResult {
  allowed: boolean;
  message?: string;
  nearestLocation?: CheckinLocation;
  nearestDistanceMeters?: number;
  userCoords?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
}

/**
 * Fallback de geolocalização por IP para computadores desktop ou dispositivos sem hardware de GPS dedicado.
 */
async function getIpBasedPosition(): Promise<GeolocationPosition | null> {
  const ipProviders = [
    async () => {
      const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error('ipapi failed');
      const data = await res.json();
      if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        return { lat: data.latitude, lng: data.longitude, city: data.city };
      }
      throw new Error('invalid ipapi data');
    },
    async () => {
      const res = await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error('ipwhois failed');
      const data = await res.json();
      if (data.success && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        return { lat: data.latitude, lng: data.longitude, city: data.city };
      }
      throw new Error('invalid ipwhois data');
    },
    async () => {
      const res = await fetch('https://freeipapi.com/api/json', { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error('freeipapi failed');
      const data = await res.json();
      if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        return { lat: data.latitude, lng: data.longitude, city: data.cityName };
      }
      throw new Error('invalid freeipapi data');
    }
  ];

  for (const provider of ipProviders) {
    try {
      const result = await provider();
      if (result && typeof result.lat === 'number' && typeof result.lng === 'number') {
        return {
          coords: {
            latitude: Number(result.lat.toFixed(6)),
            longitude: Number(result.lng.toFixed(6)),
            accuracy: 1000,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
          },
          timestamp: Date.now(),
        } as GeolocationPosition;
      }
    } catch (e) {
      // Continue to next IP provider
    }
  }

  return null;
}

/**
 * Obtém a posição geográfica atual do dispositivo via navegador / webview com fallback resiliente contra timeouts.
 */
export async function getCurrentUserPosition(): Promise<GeolocationPosition> {
  const isNavigatorAvailable = typeof navigator !== 'undefined' && Boolean(navigator.geolocation);

  // Helper interno para executar getCurrentPosition com promessa
  const attemptGetPosition = (options: PositionOptions): Promise<GeolocationPosition> => {
    return new Promise((resolve, reject) => {
      if (!isNavigatorAvailable) {
        return reject(new Error('Navegador sem suporte a geolocalização'));
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(pos),
        (err) => reject(err),
        options
      );
    });
  };

  if (isNavigatorAvailable) {
    // TENTATIVA 1: Alta precisão (GPS físico / Wi-Fi denso) com timeout curto de 5s
    try {
      const highAccPos = await attemptGetPosition({
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 30000,
      });
      return highAccPos;
    } catch (err1: any) {
      if (err1 && err1.code === 1) { // PERMISSION_DENIED
        throw new Error('LOCALIZAÇÃO NECESSÁRIA. A permissão de localização foi negada. Ative o GPS/localização no navegador para continuar.');
      }
      console.warn('Tentativa 1 (Alta Precisão) falhou ou expirou timeout. Tentando modo padrão...', err1);
    }

    // TENTATIVA 2: Modo padrão (Triangulação de rede / Celular / IP do navegador)
    try {
      const stdPos = await attemptGetPosition({
        enableHighAccuracy: false,
        timeout: 6000,
        maximumAge: 120000,
      });
      return stdPos;
    } catch (err2: any) {
      if (err2 && err2.code === 1) {
        throw new Error('LOCALIZAÇÃO NECESSÁRIA. A permissão de localização foi negada.');
      }
      console.warn('Tentativa 2 (Padrão) falhou. Tentando cache recente...', err2);
    }

    // TENTATIVA 3: Aceita qualquer posição em cache recente do dispositivo
    try {
      const cachedPos = await attemptGetPosition({
        enableHighAccuracy: false,
        timeout: 3000,
        maximumAge: Infinity,
      });
      return cachedPos;
    } catch (err3: any) {
      console.warn('Tentativa 3 (Cache) falhou:', err3);
    }
  }

  // TENTATIVA 4 (Fallback para Desktop / PC / Redes sem hardware GPS): Resolução via Provedor IP
  try {
    console.info('Ativando fallback de localização por rede IP para Desktop/PC...');
    const ipPos = await getIpBasedPosition();
    if (ipPos) {
      return ipPos;
    }
  } catch (ipErr) {
    console.warn('Fallback por IP também falhou:', ipErr);
  }

  throw new Error('LOCALIZAÇÃO INDISPONÍVEL. Não foi possível obter sua coordenada GPS no momento. Verifique a conexão com a internet e as permissões do dispositivo.');
}

/**
 * Valida se as coordenadas do usuário estão dentro do raio de pelo menos uma unidade ativa.
 */
export function validateLocationProximity(
  userLat: number,
  userLon: number,
  locations: CheckinLocation[]
): LocationValidationResult {
  const activeLocations = (locations || []).filter((loc) => loc.ativo);

  // Se nenhuma unidade estiver cadastrada ou ativa no sistema, permite check-in para evitar bloqueio total
  if (activeLocations.length === 0) {
    return {
      allowed: true,
      userCoords: { latitude: userLat, longitude: userLon },
    };
  }

  let minDistance = Infinity;
  let closestLoc: CheckinLocation | undefined = undefined;
  let isWithinAnyRadius = false;

  for (const loc of activeLocations) {
    const dist = calculateDistanceMeters(userLat, userLon, Number(loc.latitude), Number(loc.longitude));
    if (dist < minDistance) {
      minDistance = dist;
      closestLoc = loc;
    }
    if (dist <= loc.raioMetros) {
      isWithinAnyRadius = true;
      break;
    }
  }

  if (isWithinAnyRadius) {
    return {
      allowed: true,
      nearestLocation: closestLoc,
      nearestDistanceMeters: minDistance,
      userCoords: { latitude: userLat, longitude: userLon },
    };
  }

  const nearestName = closestLoc?.nome || 'Unidade';
  const nearestLimit = closestLoc?.raioMetros || 100;
  const distText = minDistance >= 1000 ? `${(minDistance / 1000).toFixed(1)} km` : `${minDistance}m`;

  return {
    allowed: false,
    nearestLocation: closestLoc,
    nearestDistanceMeters: minDistance,
    userCoords: { latitude: userLat, longitude: userLon },
    message: `FORA DA ÁREA DA ACADEMIA. Você precisa estar no local para confirmar presença. Distância atual até ${nearestName}: ${distText} (máximo permitido: ${nearestLimit}m).`,
  };
}

/**
 * Busca a lista de localizações de check-in ativas da API ou cache local.
 */
export async function fetchActiveCheckinLocations(): Promise<CheckinLocation[]> {
  const sanitize = (raw: any): CheckinLocation | null => {
    if (!raw || typeof raw !== 'object') return null;
    const actual = raw.location && typeof raw.location === 'object' ? raw.location : raw;
    if (!actual.id || !actual.nome) return null;
    const lat = Number(actual.latitude);
    const lng = Number(actual.longitude);
    if (!isFinite(lat) || !isFinite(lng)) return null;
    return {
      id: String(actual.id),
      nome: String(actual.nome),
      latitude: lat,
      longitude: lng,
      raioMetros: Math.max(10, Number(actual.raioMetros) || 100),
      ativo: actual.ativo !== undefined ? Boolean(actual.ativo) : true,
    };
  };

  try {
    const res = await fetch('/api/cloudsql/checkin-locations');
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.locations) ? data.locations : []);
      const sanitized = list.map(sanitize).filter(Boolean) as CheckinLocation[];
      if (sanitized.length > 0 || (data.success && Array.isArray(data.locations))) {
        try {
          localStorage.setItem('arena_checkin_locations', JSON.stringify(sanitized));
        } catch (e) {}
        return sanitized;
      }
    }
  } catch (err) {
    console.warn('Failed to fetch checkin locations from API, falling back to local cache:', err);
  }

  try {
    const cached = localStorage.getItem('arena_checkin_locations');
    if (!cached) return [];
    const parsed = JSON.parse(cached);
    const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.locations) ? parsed.locations : []);
    return list.map(sanitize).filter(Boolean) as CheckinLocation[];
  } catch {
    return [];
  }
}
