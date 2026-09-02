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
 * Obtém a posição geográfica atual do dispositivo via navegador / webview com fallback resiliente contra timeouts.
 */
export async function getCurrentUserPosition(): Promise<GeolocationPosition> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('LOCALIZAÇÃO INDISPONÍVEL: Seu navegador ou dispositivo não possui suporte a geolocalização.');
  }

  // Helper interno para executar getCurrentPosition com promessa
  const attemptGetPosition = (options: PositionOptions): Promise<GeolocationPosition> => {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(pos),
        (err) => reject(err),
        options
      );
    });
  };

  // TENTATIVA 1: Alta precisão (GPS físico / Wi-Fi denso) com timeout razoável
  try {
    const highAccPos = await attemptGetPosition({
      enableHighAccuracy: true,
      timeout: 6000,
      maximumAge: 30000,
    });
    return highAccPos;
  } catch (err1: any) {
    // Se o usuário explicitamente negou a permissão, não tenta novamente
    if (err1 && err1.code === 1) { // PERMISSION_DENIED
      throw new Error('LOCALIZAÇÃO NECESSÁRIA. A permissão de localização foi negada. Ative o GPS/localização no navegador ou configurações do dispositivo para confirmar presença.');
    }
    console.warn('Tentativa 1 (Alta Precisão) falhou ou expirou timeout. Tentando modo padrão...', err1);
  }

  // TENTATIVA 2: Modo padrão (Triangulação de rede / Celular / IP sem forçar hardware GPS)
  try {
    const stdPos = await attemptGetPosition({
      enableHighAccuracy: false,
      timeout: 12000,
      maximumAge: 120000,
    });
    return stdPos;
  } catch (err2: any) {
    if (err2 && err2.code === 1) {
      throw new Error('LOCALIZAÇÃO NECESSÁRIA. A permissão de localização foi negada.');
    }
    console.warn('Tentativa 2 (Padrão) falhou ou expirou timeout. Tentando recuperar cache recente...', err2);
  }

  // TENTATIVA 3: Aceita qualquer posição em cache recente do dispositivo
  try {
    const cachedPos = await attemptGetPosition({
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: Infinity,
    });
    return cachedPos;
  } catch (err3: any) {
    console.warn('Tentativa 3 (Cache) falhou:', err3);
    let errMsg = 'LOCALIZAÇÃO INDISPONÍVEL. O sinal de GPS/localização demorou para responder ou não pôde ser determinado.';
    if (err3 && err3.code === 1) {
      errMsg = 'LOCALIZAÇÃO NECESSÁRIA. A permissão de localização foi negada no navegador.';
    } else if (err3 && err3.code === 3) {
      errMsg = 'TEMPO LIMITE EXCEDIDO. O navegador demorou para responder a coordenada GPS. Tente novamente ou verifique a conexão com a internet.';
    }
    throw new Error(errMsg);
  }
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
  try {
    const res = await fetch('/api/cloudsql/checkin-locations');
    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.locations)) {
        try {
          localStorage.setItem('arena_checkin_locations', JSON.stringify(data.locations));
        } catch (e) {}
        return data.locations;
      }
    }
  } catch (err) {
    console.warn('Failed to fetch checkin locations from API, falling back to local cache:', err);
  }

  try {
    const cached = localStorage.getItem('arena_checkin_locations');
    return cached ? JSON.parse(cached) : [];
  } catch {
    return [];
  }
}
