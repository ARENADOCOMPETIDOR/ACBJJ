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
 * Obtém a posição geográfica atual do dispositivo via navegador / webview.
 */
export async function getCurrentUserPosition(): Promise<GeolocationPosition> {
  if (!navigator.geolocation) {
    throw new Error('LOCALIZAÇÃO INDISPONÍVEL: Seu navegador ou dispositivo não possui suporte a geolocalização.');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(pos),
      (err) => {
        let errMsg = 'LOCALIZAÇÃO NECESSÁRIA. Ative a permissão de localização no navegador para confirmar presença.';
        if (err.code === err.PERMISSION_DENIED) {
          errMsg = 'LOCALIZAÇÃO NECESSÁRIA. A permissão de localização foi negada. Ative o GPS/localização no navegador ou configurações do app para confirmar presença.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          errMsg = 'LOCALIZAÇÃO INDISPONÍVEL. O sinal de GPS/localização não pôde ser determinado no momento. Tente novamente em alguns instantes.';
        } else if (err.code === err.TIMEOUT) {
          errMsg = 'TEMPO LIMITE EXCEDIDO. O tempo para obter sua localização esgotou. Tente novamente.';
        }
        reject(new Error(errMsg));
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000,
      }
    );
  });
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
