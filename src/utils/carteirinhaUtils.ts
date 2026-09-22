import { CarteirinhaConfig, UserCarteirinhaData, User, Student, CarteirinhaCredential, CarteirinhaAuthLog, ClassUnit } from '../types';
import { INITIAL_USERS, INITIAL_STUDENTS } from '../data';
import { getAuthHeaders } from './authHeaders';
import { getSaoPauloDateInfo } from './scheduleUtils';
import { formatProfessorDisplayName } from './professorUtils';
import {
  purgeAllBloatedStorageKeys,
  getLightweightUsersCache,
  getLightweightAlunosCache,
} from './storageCache';

export const DEFAULT_CARTEIRINHA_CONFIG: CarteirinhaConfig = {
  corPrincipal: '#0f0f0f',
  corSecundaria: '#1a1a1a',
  usarGradient: true,

  logoPrincipalUrl: '',
  logoUsarBranca: true,
  logoPosicao: 'esquerda',

  textoMarcaDagua: 'ACBJJ',
  opacidadeMarcaDagua: 0.06,
  posicaoMarcaDagua: 'centro',
  fonteMarcaDagua: 'JetBrains Mono',
  tamanhoFonteMarcaDagua: 120,
  offsetXMarcaDagua: 55,
  offsetYMarcaDagua: 30,
  rotacaoMarcaDagua: 0,

  nomeInstituicao: 'ARENA DO COMPETIDOR',
  numeroAcademia: '#9240',
  localizacaoTexto: 'São Luís – Maranhão / Brasil',
  exibirBandeiraBrasil: true,

  exibirFoto: true,
  exibirNome: true,
  exibirRegistro: true,
  exibirProfessor: true,
  exibirTurma: true,
  exibirGraduacao: true,
  exibirValidade: true,
  exibirLocalizacao: true,
  exibirQrCode: true,
  exibirMarcaDagua: true,
  exibirStatus: true,
  exibirNumeroAcademia: true,

  // Verso Config Defaults
  versoCorPrincipal: '#0f0f0f',
  versoCorSecundaria: '#1c1c1c',
  versoUsarGradient: true,

  versoLogoExibir: true,
  versoLogoPosicao: 'centro',
  versoLogoTamanho: 36,

  versoMarcaDaguaExibir: true,
  versoMarcaDaguaPosicao: 'centro',
  versoMarcaDaguaOpacidade: 0.08,
  versoMarcaDaguaTamanho: 240,
  versoMarcaDaguaOffsetX: 0,
  versoMarcaDaguaOffsetY: 0,
  versoMarcaDaguaRotacao: -10,

  versoQrPosicao: 'centro',
  versoQrTamanho: 90,

  versoCodigoPosicao: 'centro',
  versoCodigoFonte: 'JetBrains Mono',
  versoCodigoTamanho: 12,

  versoExibirRegistro: true,
  versoExibirValidade: true,
  versoExibirStatus: true,
  versoExibirMensagem: true,
  versoMensagemSeguranca: 'Carteirinha oficial. Autentique esta identificação através do QR Code ou código de autenticação no sistema Arena do Competidor.',
};

const STORAGE_KEY_CONFIG = 'arena_carteirinha_config';
const STORAGE_KEY_USERS = 'arena_carteirinha_usuarios';
const STORAGE_KEY_CREDENTIALS = 'arena_carteirinha_credentials';
const STORAGE_KEY_AUTH_LOGS = 'arena_carteirinha_auth_logs';

function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

export function isValidCredentialId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  return /^CARD-[0-9]{4}-[A-Z0-9]{4}$/i.test(id.trim());
}

export function isValidAuthCode(code: string | null | undefined): boolean {
  if (!code || typeof code !== 'string') return false;
  const trimmed = code.trim();
  if (trimmed.startsWith('AUTH-')) return false;
  return /^ACBJJ-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(trimmed);
}

export function isValidRegistro(reg: string | null | undefined): boolean {
  if (!reg || typeof reg !== 'string') return false;
  const trimmed = reg.trim();
  if (trimmed === 'null' || trimmed === 'undefined' || trimmed === '') return false;
  return /^ACBJJ2026\d+$/i.test(trimmed);
}

export const CARTEIRINHA_CACHE_TTL_MS = 90 * 1000; // 90-second TTL for memory & storage credential cache
let lastCacheSyncTimestamp = 0;

// In-memory state caches to prevent disk hammering and infinite loops
let memoryStorage: Record<string, string> = {};
let memoryCredMap: Record<string, CarteirinhaCredential> = {};
let isMemoryCredMapLoaded = false;

// Helper to safely strip all Base64 images and large blobs before storage
export function cleanCredentialForStorage(cred: CarteirinhaCredential): CarteirinhaCredential {
  return {
    id: cred.id,
    credentialId: cred.credentialId,
    authCode: cred.authCode,
    entityType: cred.entityType,
    entityId: cred.entityId,
    userId: cred.userId,
    userNome: cred.userNome,
    userTipo: cred.userTipo,
    fotoPerfil: '', // Strictly strip all Base64 and images from localStorage
    status: cred.status || 'ativo',
    validade: cred.validade || 'DEZ/2027',
    registro: cred.registro,
    qrToken: cred.qrToken,
    createdAt: cred.createdAt,
    updatedAt: cred.updatedAt,
    viasEmitidas: cred.viasEmitidas || 1,
    rawCarteirinha: cred.rawCarteirinha,
  };
}

export function purgeExcessStorage(): void {
  purgeAllBloatedStorageKeys();
}

function safeGetItem(key: string): string | null {
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return memoryStorage[key] || null;
    }
  }
  return memoryStorage[key] || null;
}

function safeSetItem(key: string, value: string): void {
  memoryStorage[key] = value;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      console.warn(`[Storage Quota Safety] Fallback to memory for ${key}:`, e);
      purgeExcessStorage();
      try {
        localStorage.setItem(key, value);
      } catch (retryErr) {
        // Safely retained in memoryStorage
      }
    }
  }
}

// Invalidate in-memory and storage credential cache on demand
export function invalidateCarteirinhaCache(): void {
  lastCacheSyncTimestamp = 0;
  isMemoryCredMapLoaded = false;
  memoryCredMap = {};
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('arena_carteirinha_credentials_updated'));
  }
}

// Global Cloud SQL sync trigger flag and concurrency control
let isCloudSqlSyncInProgress = false;
let activeSyncPromise: Promise<void> | null = null;
let lastSyncAttemptTimestamp = 0;
let syncCooldownErrorTimestamp = 0;
const SYNC_ERROR_COOLDOWN_MS = 15000; // 15s cooldown after failure to prevent request storm
const SYNC_THROTTLE_MS = 5000; // 5s minimum interval between non-forced background syncs

// Async function to load/sync state from Cloud SQL with updatedAt comparison
export async function syncCarteirinhaDataFromCloudSQL(force = false): Promise<void> {
  // Se já existe uma sincronização em voo, reutilizar a mesma Promise para evitar requisições duplicadas
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const now = Date.now();

  // Se houve falha recente, respeitar o cooldown a menos que seja explicitamente forçado pelo usuário
  if (!force && syncCooldownErrorTimestamp > 0 && (now - syncCooldownErrorTimestamp < SYNC_ERROR_COOLDOWN_MS)) {
    return;
  }

  // Se os dados estão recentes em memória, não re-disparar
  if (!force && (now - lastCacheSyncTimestamp < CARTEIRINHA_CACHE_TTL_MS) && isMemoryCredMapLoaded) {
    return;
  }

  // Throttling geral para evitar disparo a cada milissegundo de render
  if (!force && (now - lastSyncAttemptTimestamp < SYNC_THROTTLE_MS)) {
    return;
  }

  lastSyncAttemptTimestamp = now;
  isCloudSqlSyncInProgress = true;

  activeSyncPromise = (async () => {
    let hadError = false;
    try {
      // 1. Fetch config
      const configRes = await fetch('/api/cloudsql/carteirinhas/config', { headers: getAuthHeaders() }).catch(() => null);
      if (configRes && configRes.ok) {
        const configJson = await configRes.json();
        if (configJson.success && configJson.config) {
          safeSetItem(STORAGE_KEY_CONFIG, JSON.stringify(configJson.config));
        }
      } else if (configRes && !configRes.ok) {
        hadError = true;
      }

      // 2. Fetch credentials
      const credsRes = await fetch('/api/cloudsql/carteirinhas/credentials', { headers: getAuthHeaders() }).catch(() => null);
      if (credsRes && credsRes.ok) {
        const credsJson = await credsRes.json();
        if (credsJson.success && Array.isArray(credsJson.carteirinhas)) {
          const credMap: Record<string, CarteirinhaCredential> = {};
          for (const item of credsJson.carteirinhas) {
            const raw = item.rawCarteirinha || item;
            const entityType = item.entityType || raw.entityType || (item.id?.startsWith('student-') ? 'student' : 'user');
            const entityId = item.entityId || raw.entityId || item.userId;
            const idKey = item.id || `${entityType}-${entityId}`;
            const existingLocal = memoryCredMap[idKey];

          const remoteUpdatedAt = new Date(item.updatedAt || raw.updatedAt || item.createdAt || 0).getTime();
          const localUpdatedAt = existingLocal ? new Date(existingLocal.updatedAt || existingLocal.createdAt || 0).getTime() : 0;
          const remoteVias = item.viasEmitidas || raw.viasEmitidas || 1;
          const localVias = existingLocal?.viasEmitidas || 1;
          const remoteValidade = item.validade || raw.validade;

          // Always prefer the newest record from Cloud SQL (by updatedAt, viasEmitidas or non-default validity)
          const isRemoteFresher = !existingLocal ||
            remoteUpdatedAt >= (localUpdatedAt - 5000) ||
            remoteVias >= localVias ||
            (remoteValidade && remoteValidade !== 'DEZ/2027' && (!existingLocal.validade || existingLocal.validade === 'DEZ/2027'));

          if (isRemoteFresher) {
            const freshCred: CarteirinhaCredential = {
              id: idKey,
              credentialId: item.credentialId || raw.credentialId,
              authCode: item.authCode || raw.authCode,
              entityType,
              entityId,
              userId: idKey,
              userNome: item.userNome || raw.userNome,
              userTipo: item.userTipo || raw.userTipo,
              fotoPerfil: item.fotoPerfil || raw.fotoPerfil || (existingLocal?.fotoPerfil || ''),
              status: item.status || raw.status || 'ativo',
              validade: remoteValidade || existingLocal?.validade || 'DEZ/2027',
              registro: item.registro || raw.registro,
              qrToken: item.qrToken || raw.qrToken || getCarteirinhaVerifyUrl(item.credentialId),
              createdAt: item.createdAt || raw.createdAt || new Date().toISOString(),
              updatedAt: item.updatedAt || raw.updatedAt || new Date().toISOString(),
              viasEmitidas: Math.max(remoteVias, localVias),
            };
            credMap[idKey] = freshCred;
            if (entityId) {
              const aliasKey = `${entityType}-${entityId}`;
              if (idKey !== aliasKey) {
                credMap[aliasKey] = freshCred;
              }
              if (idKey !== String(entityId)) {
                credMap[String(entityId)] = freshCred;
              }
            }
          } else {
            credMap[idKey] = existingLocal;
            if (entityId) {
              const aliasKey = `${entityType}-${entityId}`;
              if (idKey !== aliasKey) {
                credMap[aliasKey] = existingLocal;
              }
              if (idKey !== String(entityId)) {
                credMap[String(entityId)] = existingLocal;
              }
            }
          }
        }

        // Sincronizar também o mapa de dados da carteirinha (userDataMap) com a validade e status autoritativos
        try {
          const userDataMap = getUserCarteirinhaDataMap();
          let userDataChanged = false;
          for (const item of credsJson.carteirinhas) {
            const raw = item.rawCarteirinha || item;
            const entityType = item.entityType || raw.entityType || (item.id?.startsWith('student-') ? 'student' : 'user');
            const entityId = item.entityId || raw.entityId || item.userId;
            const idKey = item.id || `${entityType}-${entityId}`;
            const remoteVias = item.viasEmitidas || raw.viasEmitidas || 1;
            const userCardEntry: UserCarteirinhaData = {
              userId: idKey,
              status: item.status || raw.status || 'ativo',
              validade: item.validade || raw.validade || 'DEZ/2027',
              dataEmissao: raw.dataEmissao || (item.createdAt ? String(item.createdAt).slice(0, 10) : getSaoPauloDateInfo().dateStr),
              viasEmitidas: remoteVias,
              historicoEmissoes: raw.historicoEmissoes || [],
              motivoAtualizacao: raw.motivoAtualizacao,
            };
            userDataMap[idKey] = userCardEntry;
            if (entityId) {
              userDataMap[`${entityType}-${entityId}`] = userCardEntry;
              userDataMap[String(entityId)] = userCardEntry;
            }
            userDataChanged = true;
          }
          if (userDataChanged) {
            saveUserCarteirinhaDataMap(userDataMap);
          }
        } catch (syncUserDataErr) {
          console.warn('[syncCarteirinhaDataFromCloudSQL] Erro ao sincronizar userDataMap:', syncUserDataErr);
        }

        if (Object.keys(credMap).length > 0) {
          memoryCredMap = { ...memoryCredMap, ...credMap };
          isMemoryCredMapLoaded = true;
          lastCacheSyncTimestamp = Date.now();

          // Store lightweight sanitized version in storage
          const sanitized: Record<string, CarteirinhaCredential> = {};
          for (const [k, v] of Object.entries(memoryCredMap).slice(-150)) {
            sanitized[k] = cleanCredentialForStorage(v);
          }
          safeSetItem(STORAGE_KEY_CREDENTIALS, JSON.stringify(sanitized));
        }
      }
    }

    // 3. Fetch logs (keep only top 30 in memory and storage)
    const logsRes = await fetch('/api/cloudsql/carteirinhas/logs', { headers: getAuthHeaders() }).catch(() => null);
    if (logsRes && logsRes.ok) {
      const logsJson = await logsRes.json();
      if (logsJson.success && Array.isArray(logsJson.logs)) {
        const parsedLogs: CarteirinhaAuthLog[] = logsJson.logs.map((l: any) => l.rawLog || l).slice(0, 30);
        safeSetItem(STORAGE_KEY_AUTH_LOGS, JSON.stringify(parsedLogs));
      }
    }
  } catch (err) {
    hadError = true;
    console.warn('Carteirinha Cloud SQL Sync Notice:', err);
  } finally {
    isCloudSqlSyncInProgress = false;
    activeSyncPromise = null;
    if (hadError) {
      syncCooldownErrorTimestamp = Date.now();
    } else {
      syncCooldownErrorTimestamp = 0;
    }
  }
  })();

  return activeSyncPromise;
}

// Fetch single freshest authoritative credential directly from backend
export async function fetchEntityCredentialFromCloudSQL(
  entityType: 'user' | 'student',
  entityId: number | string
): Promise<CarteirinhaCredential | null> {
  try {
    const res = await fetch('/api/cloudsql/carteirinhas/credentials', { headers: getAuthHeaders() }).catch(() => null);
    if (res && res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.carteirinhas)) {
        const targetCleanId = String(entityId);
        const matches = json.carteirinhas.filter((c: any) => {
          const cType = c.entityType || (c.id?.startsWith('student-') ? 'student' : 'user');
          const cId = String(c.entityId || c.userId || c.id?.replace(/^(user-|student-)/, ''));
          return cType === entityType && cId === targetCleanId;
        });

        if (matches.length > 0) {
          // Sort by updatedAt desc or viasEmitidas desc to take the freshest active one
          matches.sort((a: any, b: any) => {
            const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();
            const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();
            if (timeB !== timeA) return timeB - timeA;
            return (b.viasEmitidas || 1) - (a.viasEmitidas || 1);
          });
          const freshest = matches[0];
          const raw = freshest.rawCarteirinha || freshest;
          const idKey = freshest.id || `${entityType}-${targetCleanId}`;
          const cred: CarteirinhaCredential = {
            id: idKey,
            credentialId: freshest.credentialId || raw.credentialId,
            authCode: freshest.authCode || raw.authCode,
            entityType,
            entityId: targetCleanId,
            userId: idKey,
            userNome: freshest.userNome || raw.userNome,
            userTipo: freshest.userTipo || raw.userTipo,
            fotoPerfil: freshest.fotoPerfil || raw.fotoPerfil || '',
            status: freshest.status || raw.status || 'ativo',
            validade: freshest.validade || raw.validade || 'DEZ/2027',
            registro: freshest.registro || raw.registro,
            qrToken: freshest.qrToken || raw.qrToken || getCarteirinhaVerifyUrl(freshest.credentialId),
            createdAt: freshest.createdAt || raw.createdAt || new Date().toISOString(),
            updatedAt: freshest.updatedAt || raw.updatedAt || new Date().toISOString(),
            viasEmitidas: freshest.viasEmitidas || raw.viasEmitidas || 1,
          };
          memoryCredMap[idKey] = cred;
          saveCarteirinhaCredentialsMap({ [idKey]: cred });
          return cred;
        }
      }
    }
  } catch (err) {
    console.warn('fetchEntityCredentialFromCloudSQL notice:', err);
  }
  return null;
}

export function getCarteirinhaVerifyUrl(credentialId: string, customOrigin?: string): string {
  const cleanId = (credentialId || '').trim();
  if (customOrigin) {
    const cleanOrigin = customOrigin.replace(/\/+$/, '');
    return `${cleanOrigin}/verify/card/${cleanId}`;
  }
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    return `${window.location.origin}/verify/card/${cleanId}`;
  }
  return `/verify/card/${cleanId}`;
}

export function getCarteirinhaConfig(): CarteirinhaConfig {
  try {
    const saved = safeGetItem(STORAGE_KEY_CONFIG);
    if (saved) {
      return { ...DEFAULT_CARTEIRINHA_CONFIG, ...JSON.parse(saved) };
    }
  } catch (e) {
    console.error('Erro ao ler carteirinha_config:', e);
  }
  // Trigger background restoration from Cloud SQL if empty with throttling
  if (typeof window !== 'undefined') {
    syncCarteirinhaDataFromCloudSQL(false).catch(() => {});
  }
  return DEFAULT_CARTEIRINHA_CONFIG;
}

export function saveCarteirinhaConfig(config: CarteirinhaConfig): void {
  try {
    safeSetItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('arena_carteirinha_config_updated'));
    }

    // Persist to Cloud SQL atomically
    fetch('/api/cloudsql/carteirinhas/config/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ config }),
    }).catch((err) => console.warn('Failed to save carteirinha config to Cloud SQL:', err));
  } catch (e) {
    console.error('Erro ao salvar carteirinha_config:', e);
  }
}

export function getUserCarteirinhaDataMap(): Record<string, UserCarteirinhaData> {
  try {
    const saved = safeGetItem(STORAGE_KEY_USERS);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error('Erro ao ler carteirinha_usuarios:', e);
  }
  return {};
}

export function saveUserCarteirinhaDataMap(map: Record<string, UserCarteirinhaData>): void {
  try {
    // Sanitize to only keep lightweight values
    const sanitized: Record<string, UserCarteirinhaData> = {};
    for (const [k, v] of Object.entries(map).slice(-100)) {
      sanitized[k] = {
        userId: String(v.userId || k),
        status: v.status || 'ativo',
        validade: v.validade || 'DEZ/2027',
        dataEmissao: v.dataEmissao || new Date().toISOString(),
        viasEmitidas: v.viasEmitidas || 1,
        historicoEmissoes: Array.isArray(v.historicoEmissoes) ? v.historicoEmissoes.slice(-5) : [],
        credentialId: v.credentialId,
      };
    }
    safeSetItem(STORAGE_KEY_USERS, JSON.stringify(sanitized));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('arena_carteirinha_usuarios_updated'));
    }
  } catch (e) {
    console.error('Erro ao salvar carteirinha_usuarios:', e);
  }
}

// Credentials Map Management
export function getCarteirinhaCredentialsMap(forceRefresh = false): Record<string, CarteirinhaCredential> {
  const now = Date.now();
  const isExpired = (now - lastCacheSyncTimestamp) > CARTEIRINHA_CACHE_TTL_MS;

  if (!forceRefresh && !isExpired && isMemoryCredMapLoaded && Object.keys(memoryCredMap).length > 0) {
    return memoryCredMap;
  }

  try {
    const saved = safeGetItem(STORAGE_KEY_CREDENTIALS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        memoryCredMap = { ...memoryCredMap, ...parsed };
        isMemoryCredMapLoaded = true;
      }
    }
  } catch (e) {
    console.error('Erro ao ler carteirinha_credentials:', e);
  }

  if (typeof window !== 'undefined') {
    syncCarteirinhaDataFromCloudSQL(forceRefresh || isExpired);
  }

  return memoryCredMap;
}

export function saveCarteirinhaCredentialsMap(map: Record<string, CarteirinhaCredential>, overwrite = false): void {
  try {
    const existingMap = isMemoryCredMapLoaded ? memoryCredMap : getCarteirinhaCredentialsMap();
    const finalMap = overwrite ? map : { ...existingMap, ...map };
    memoryCredMap = finalMap;
    isMemoryCredMapLoaded = true;

    // Sanitize for storage: strip Base64 and retain max 150 recent entries
    const sanitizedMap: Record<string, CarteirinhaCredential> = {};
    const entries = Object.entries(finalMap);
    const recentEntries = entries.slice(-150);
    for (const [k, v] of recentEntries) {
      sanitizedMap[k] = cleanCredentialForStorage(v);
    }
    safeSetItem(STORAGE_KEY_CREDENTIALS, JSON.stringify(sanitizedMap));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('arena_carteirinha_credentials_updated'));
    }
  } catch (e) {
    console.error('Erro ao salvar carteirinha_credentials:', e);
  }
}

export function removeCarteirinhaFromLocalCache(userId?: number | string, alunoId?: number | string, cpf?: string): void {
  try {
    const credMap = getCarteirinhaCredentialsMap();
    const cleanCpfTarget = cpf ? cpf.replace(/\D/g, '') : '';
    let changed = false;

    Object.keys(credMap).forEach((key) => {
      const cred = credMap[key] as any;
      let matches = false;

      if (userId != null && (String(cred?.userId) === String(userId) || String(cred?.entityId) === String(userId) || cred?.id === String(userId))) {
        matches = true;
      }
      if (alunoId != null && (String(cred?.alunoId) === String(alunoId) || String(cred?.entityId) === String(alunoId) || cred?.id === String(alunoId))) {
        matches = true;
      }
      if (cleanCpfTarget && cred?.cpf) {
        const credCpf = String(cred.cpf).replace(/\D/g, '');
        if (credCpf === cleanCpfTarget) {
          matches = true;
        }
      }

      if (matches) {
        delete credMap[key];
        changed = true;
      }
    });

    if (changed) {
      saveCarteirinhaCredentialsMap(credMap, true);
    }
  } catch (e) {
    console.warn('Erro ao remover carteirinha do cache local:', e);
  }
}

// Atomic Cloud SQL save for a single credential
export function saveSingleCredentialCloudSQL(cred: CarteirinhaCredential): void {
  if (typeof window === 'undefined') return;
  try {
    fetch('/api/cloudsql/carteirinhas/credentials/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ credential: cred }),
    }).catch((err) => console.warn('Failed to save single credential to Cloud SQL:', err));
  } catch (e) {
    console.error('Erro ao chamar API Cloud SQL de credencial:', e);
  }
}

export function applyAuthCodeMask(rawInput: string): string {
  if (!rawInput) return '';

  const trimmed = rawInput.trim();

  if (
    trimmed.toUpperCase().startsWith('HTTP://') ||
    trimmed.toUpperCase().startsWith('HTTPS://') ||
    trimmed.includes('/') ||
    trimmed.toUpperCase().includes('VERIFY')
  ) {
    return trimmed;
  }

  const uppercase = trimmed.toUpperCase();
  const clean = uppercase.replace(/[^A-Z0-9]/g, '');

  if (clean.startsWith('ACBJJ')) {
    const prefix = 'ACBJJ';
    const rest = clean.slice(5, 13);
    if (rest.length === 0) return prefix;
    if (rest.length <= 4) return `${prefix}-${rest}`;
    return `${prefix}-${rest.slice(0, 4)}-${rest.slice(4)}`;
  }

  if (clean.startsWith('CARD')) {
    const prefix = 'CARD';
    const rest = clean.slice(4);
    if (rest.length === 0) return prefix;
    if (rest.length <= 4) return `${prefix}-${rest}`;
    return `${prefix}-${rest.slice(0, 4)}-${rest.slice(4)}`;
  }

  if ('ACBJJ'.startsWith(clean) || 'CARD'.startsWith(clean)) {
    return clean;
  }

  if (clean.length > 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
  } else if (clean.length > 4) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }

  return clean;
}

export interface AuditCredentialsResult {
  totalAnalyzed: number;
  authCodeDuplicatesFixed: number;
  credentialIdDuplicatesFixed: number;
  incorrectBindingsFixed: number;
  preservedIntact: number;
}

export function auditAndDeduplicateCredentials(): AuditCredentialsResult {
  const map = getCarteirinhaCredentialsMap();
  const entries = Object.entries(map);
  const totalAnalyzed = entries.length;

  if (totalAnalyzed === 0) {
    return {
      totalAnalyzed: 0,
      authCodeDuplicatesFixed: 0,
      credentialIdDuplicatesFixed: 0,
      incorrectBindingsFixed: 0,
      preservedIntact: 0,
    };
  }

  let authCodeDuplicatesFixed = 0;
  let credentialIdDuplicatesFixed = 0;
  let incorrectBindingsFixed = 0;
  let preservedIntact = 0;

  const usedAuthCodes = new Map<string, string>();
  const usedCredentialIds = new Map<string, string>();

  const cleanedMap: Record<string, CarteirinhaCredential> = {};

  for (const [key, cred] of entries) {
    let needsUpdate = false;
    let currentAuthCode = cred.authCode ? cred.authCode.trim() : '';
    let currentCredentialId = cred.credentialId ? cred.credentialId.trim() : '';

    const isCredValid = isValidCredentialId(currentCredentialId);
    const isAuthValid = isValidAuthCode(currentAuthCode);
    const isRegValid = isValidRegistro(cred.registro);

    if (!currentAuthCode || !currentCredentialId || !isCredValid || !isAuthValid || !isRegValid) {
      needsUpdate = true;
    }

    if (currentAuthCode && isAuthValid) {
      const existingOwner = usedAuthCodes.get(currentAuthCode);
      if (existingOwner && String(existingOwner) !== String(key)) {
        authCodeDuplicatesFixed++;
        needsUpdate = true;
      }
    }

    if (currentCredentialId && isCredValid) {
      const existingOwner = usedCredentialIds.get(currentCredentialId);
      if (existingOwner && String(existingOwner) !== String(key)) {
        credentialIdDuplicatesFixed++;
        needsUpdate = true;
      }
    }

    if (!needsUpdate) {
      usedAuthCodes.set(currentAuthCode, key);
      usedCredentialIds.set(currentCredentialId, key);
      const safeRegistro = isValidRegistro(cred.registro) ? cred.registro : `ACBJJ2026${String(cred.entityId || key).replace(/\D/g, '').padStart(3, '0')}`;
      cleanedMap[key] = {
        ...cred,
        id: key,
        registro: safeRegistro,
        qrToken: getCarteirinhaVerifyUrl(currentCredentialId),
      };
      preservedIntact++;
    } else {
      incorrectBindingsFixed++;
      let attempt = 0;
      const cleanKey = String(cred.entityId || key).replace(/\D/g, '') || String(key).replace(/[^a-zA-Z0-9]/g, '');
      const entityDigits = cleanKey.replace(/\D/g, '') || '0';
      const entityType = cred.entityType || (String(key).startsWith('student-') ? 'student' : 'user');
      const hashSeedKey = `${entityType}-${entityDigits}`;

      while (
        !currentAuthCode ||
        !currentCredentialId ||
        !isValidCredentialId(currentCredentialId) ||
        !isValidAuthCode(currentAuthCode) ||
        (usedAuthCodes.has(currentAuthCode) && String(usedAuthCodes.get(currentAuthCode)) !== String(key)) ||
        (usedCredentialIds.has(currentCredentialId) && String(usedCredentialIds.get(currentCredentialId)) !== String(key))
      ) {
        attempt++;
        const salt = attempt === 1 ? '' : `-att-${attempt}`;
        const h1 = simpleHash(`seed1-${hashSeedKey}${salt}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
        const h2 = simpleHash(`seed2-${hashSeedKey}${salt}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
        currentCredentialId = `CARD-${entityDigits.padStart(4, '0').slice(-4)}-${h1}`;
        currentAuthCode = `ACBJJ-${h1}-${h2}`;
      }

      const safeRegistro = isValidRegistro(cred.registro) ? cred.registro : `ACBJJ2026${entityDigits.padStart(3, '0')}`;

      const fixedCred: CarteirinhaCredential = {
        ...cred,
        id: key,
        credentialId: currentCredentialId,
        authCode: currentAuthCode,
        registro: safeRegistro,
        qrToken: getCarteirinhaVerifyUrl(currentCredentialId),
        updatedAt: new Date().toISOString(),
      };

      usedAuthCodes.set(currentAuthCode, key);
      usedCredentialIds.set(currentCredentialId, key);
      cleanedMap[key] = fixedCred;
    }
  }

  if (authCodeDuplicatesFixed > 0 || credentialIdDuplicatesFixed > 0 || incorrectBindingsFixed > 0) {
    saveCarteirinhaCredentialsMap(cleanedMap, true);
  }

  return {
    totalAnalyzed,
    authCodeDuplicatesFixed,
    credentialIdDuplicatesFixed,
    incorrectBindingsFixed,
    preservedIntact,
  };
}

// PURE READ: Returns existing or calculates deterministic credential in memory with ZERO side-effects
export function getUserCredential(
  entityTypeOrUserId: 'user' | 'student' | number | string,
  entityIdOrUser?: number | string | User | null,
  userOrStudent?: User | Student | null,
  studentParam?: Student | null
): CarteirinhaCredential {
  let entityType: 'user' | 'student' = 'user';
  let entityId = '';
  let user: User | null = null;
  let student: Student | null = null;

  if (entityTypeOrUserId === 'user' || entityTypeOrUserId === 'student') {
    entityType = entityTypeOrUserId;
    entityId = String(entityIdOrUser || '');
    if (entityType === 'user') {
      user = (userOrStudent && typeof userOrStudent === 'object' ? (userOrStudent as User) : null);
      student = null;
    } else {
      student = (studentParam && typeof studentParam === 'object'
        ? (studentParam as Student)
        : (userOrStudent && typeof userOrStudent === 'object' ? (userOrStudent as Student) : null));
      user = null;
    }
  } else {
    // Legacy fallback call: (userId, user, student)
    const numericOrStringId = String(entityTypeOrUserId);
    user = (entityIdOrUser && typeof entityIdOrUser === 'object' ? (entityIdOrUser as User) : null);
    student = (userOrStudent && typeof userOrStudent === 'object' ? (userOrStudent as Student) : null);

    if (student && (!user || user.tipo === 'aluno')) {
      entityType = 'student';
      entityId = String(student.id || numericOrStringId);
    } else if (user) {
      entityType = 'user';
      entityId = String(user.id || numericOrStringId);
    } else {
      entityType = 'user';
      entityId = numericOrStringId;
    }
  }

  const key = `${entityType}-${entityId}`;
  const map = isMemoryCredMapLoaded ? memoryCredMap : getCarteirinhaCredentialsMap();

  const userNome = entityType === 'student' ? student?.nome : (user?.nome || (user as any)?.name);
  const userTipo = entityType === 'student' ? 'aluno' : (user?.tipo || 'usuario');
  const userFoto = entityType === 'student' ? (student?.fotoPerfil || '') : (user?.fotoPerfil || '');
  
  // Canonical status determination
  const isStudentActive = student ? (student.ativo !== false && (student as any).aprovado !== false && student.status !== 'inativo' && student.status !== 'cancelado' && student.status !== 'pendente') : true;
  const isUserActive = user ? (user.aprovado === true && user.status !== 'inativo' && user.status !== 'cancelado' && user.status !== 'pendente' && user.status !== 'aguardando_aprovacao') : true;
  const canonicalActive = entityType === 'student' ? isStudentActive : isUserActive;

  const regNumber = entityType === 'student' && student?.id
    ? `ACBJJ2026${String(student.id).padStart(3, '0')}`
    : `ACBJJ2026${String(entityId).padStart(3, '0')}`;

  const existing = map[key];
  if (
    existing &&
    existing.status !== 'revogado' &&
    existing.authCode &&
    existing.credentialId &&
    isValidCredentialId(existing.credentialId) &&
    isValidAuthCode(existing.authCode)
  ) {
    const safeRegistro = isValidRegistro(existing.registro) ? existing.registro : regNumber;
    return {
      ...existing,
      registro: safeRegistro,
      userNome: userNome || existing.userNome,
      userTipo: userTipo || existing.userTipo,
      fotoPerfil: userFoto || existing.fotoPerfil || '',
      entityType,
      entityId,
    };
  }

  const userCardData = getUserCarteirinhaData(key, student || user);
  const finalNome = userNome || (entityType === 'student' ? 'Atleta Arena' : 'Usuário Arena');

  const cleanEntityId = entityId.replace(/\D/g, '') || '1';
  const isMasterAdmin = cleanEntityId === '349' || cleanEntityId === '1' || key === 'user-349' || key === 'user-1' || key === 'cart-admin-349' || (user && ((user as any).uid === '1' || user.id === 349 || String((user as any).name || user.nome || '').toUpperCase().includes('YURI CRUZ')));

  let credentialId = '';
  let authCode = '';

  if (isMasterAdmin) {
    credentialId = 'CARD-0349-Y5U3';
    authCode = 'ACBJJ-Y5U3-XMA0';
  } else {
    let hashPart1 = simpleHash(`seed1-${key}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
    let hashPart2 = simpleHash(`seed2-${key}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
    credentialId = `CARD-${cleanEntityId.padStart(4, '0').slice(-4)}-${hashPart1}`;
    authCode = `ACBJJ-${hashPart1}-${hashPart2}`;

    let attempt = 0;
    while (
      (map[authCode] && map[authCode].id !== key) ||
      Object.values(map).some(x => x && x.id !== key && (x.authCode === authCode || x.credentialId === credentialId))
    ) {
      attempt++;
      const salt = `-att-${attempt}`;
      hashPart1 = simpleHash(`seed1-${key}${salt}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
      hashPart2 = simpleHash(`seed2-${key}${salt}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
      credentialId = `CARD-${cleanEntityId.padStart(4, '0').slice(-4)}-${hashPart1}`;
      authCode = `ACBJJ-${hashPart1}-${hashPart2}`;
      if (attempt > 10) break;
    }
  }

  const qrToken = getCarteirinhaVerifyUrl(credentialId);

  const resolvedUid = (user as any)?.uid
    ? String((user as any).uid)
    : (isUserAdminAccount(user, student)
        ? '1'
        : (student?.userId ? String(student.userId).replace(/^(user-|student-)/, '') : key));

  const pureCredential: CarteirinhaCredential = {
    id: key,
    credentialId,
    entityType,
    entityId,
    userId: existing?.userId || resolvedUid,
    userNome: finalNome,
    userTipo,
    fotoPerfil: userFoto || existing?.fotoPerfil || '',
    authCode,
    qrToken,
    registro: regNumber,
    status: existing?.status || (canonicalActive ? 'ativo' : (userCardData.status === 'cancelado' ? 'cancelado' : 'ativo')),
    validade: existing?.validade || userCardData.validade || 'DEZ/2027',
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    viasEmitidas: existing?.viasEmitidas || userCardData.viasEmitidas || 1,
    rawCarteirinha: existing?.rawCarteirinha,
  };

  // Pure memory cache only — NO localStorage writes and NO dispatchEvent during read!
  memoryCredMap[key] = pureCredential;
  return pureCredential;
}

// Aliases for pure read
export const readCarteirinhaCredential = getUserCredential;
export const getOrCreateUserCredential = getUserCredential;

// Explicit persistence routine for admin actions or controlled background updates
export async function ensureUserCredential(
  entityTypeOrUserId: 'user' | 'student' | number | string,
  entityIdOrUser?: number | string | User | null,
  userOrStudent?: User | Student | null,
  studentParam?: Student | null
): Promise<CarteirinhaCredential> {
  const cred = getUserCredential(entityTypeOrUserId as any, entityIdOrUser as any, userOrStudent as any, studentParam as any);
  try {
    saveSingleCredentialCloudSQL(cred);
  } catch (e) {
    console.warn('ensureUserCredential Cloud SQL notice:', e);
  }
  return cred;
}

export function revokeUserCredential(holderKey: number | string, motivo?: string): CarteirinhaCredential {
  const map = getCarteirinhaCredentialsMap();
  const key = String(holderKey);

  if (map[key]) {
    map[key] = {
      ...map[key],
      status: 'revogado',
      revokedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveCarteirinhaCredentialsMap(map);
    saveSingleCredentialCloudSQL(map[key]);
  }

  updateUserCarteirinhaStatus(holderKey, 'cancelado', motivo || 'Credencial revogada pelo administrador');

  const [eType, eId] = key.startsWith('student-') ? ['student', key.replace('student-', '')] : ['user', key.replace('user-', '')];
  return getUserCredential(eType as any, eId);
}

export function getCarteirinhaAuthLogs(): CarteirinhaAuthLog[] {
  try {
    const saved = safeGetItem(STORAGE_KEY_AUTH_LOGS);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error('Erro ao ler auth_logs:', e);
  }
  return [];
}

export function addCarteirinhaAuthLog(log: Omit<CarteirinhaAuthLog, 'id'>): void {
  try {
    const current = getCarteirinhaAuthLogs();
    const newEntry: CarteirinhaAuthLog = {
      ...log,
      id: 'log-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
    };
    const updated = [newEntry, ...current].slice(0, 100);
    safeSetItem(STORAGE_KEY_AUTH_LOGS, JSON.stringify(updated));

    // Save to Cloud SQL if in browser
    if (typeof window !== 'undefined') {
      fetch('/api/cloudsql/carteirinhas/logs/add', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ log: newEntry }),
      }).catch((err) => console.warn('Failed to save log to Cloud SQL:', err));
    }
  } catch (e) {
    console.error('Erro ao salvar auth_log:', e);
  }
}

export interface CredentialAuditDiagnostic {
  rawInput: string;
  normalizedQuery: string;
  strippedQuery: string;
  detectedType: string;
  searchedCount: number;
  credentialFound: boolean;
  titularFound: boolean;
  userId?: number | string;
  failedStep?: string;
}

export async function verifyCarteirinhaRemoteCloudSQL(code: string): Promise<any> {
  try {
    const res = await fetch('/api/cloudsql/credentials/verify', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ code }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('Cloud SQL credential verification notice:', err);
  }
  return null;
}

export function verifyCredentialQuery(
  rawQuery: string,
  method: 'qr_code' | 'codigo_manual' = 'codigo_manual',
  verifiedBy: string = 'Administrador',
  usuarios: User[] = [],
  alunos: Student[] = [],
  currentUser?: User | null
): {
  success: boolean;
  credential?: CarteirinhaCredential;
  userCardData?: UserCarteirinhaData;
  reason?: 'VALID' | 'NOT_FOUND' | 'EXPIRED' | 'CANCELLED' | 'REVOKED';
  message: string;
  scannedPayload?: string;
  diagnostic?: CredentialAuditDiagnostic;
  holderNome?: string;
  holderFoto?: string;
  holderPerfilLabel?: string;
  holderStatus?: 'ativo' | 'inativo' | 'cancelado' | 'revogado';
  holderCpf?: string;
  holderTurma?: string;
  targetStudent?: Student;
  targetUser?: User;
} {
  let targetCode = rawQuery.trim();
  if (targetCode.includes('/verify/card/')) {
    const parts = targetCode.split('/verify/card/');
    targetCode = parts[parts.length - 1].trim();
  } else if (targetCode.includes('/carteirinha/')) {
    const parts = targetCode.split('/carteirinha/');
    targetCode = parts[parts.length - 1].trim();
  } else if (targetCode.includes('verify=')) {
    const parts = targetCode.split('verify=');
    targetCode = parts[1].trim();
  }
  // Strip query strings, hash parameters, and trailing slashes
  targetCode = targetCode.split('?')[0].split('&')[0].split('#')[0].replace(/\/+$/, '').trim();

  const cleanQuery = targetCode.toUpperCase().replace(/\s+/g, '');
  const strippedQuery = cleanQuery.replace(/[^A-Z0-9]/g, '');

  if (!cleanQuery) {
    return {
      success: false,
      reason: 'NOT_FOUND',
      message: '✕ CÓDIGO DE AUTENTICAÇÃO NÃO ENCONTRADO',
      scannedPayload: rawQuery,
      diagnostic: {
        rawInput: rawQuery,
        normalizedQuery: '',
        strippedQuery: '',
        detectedType: 'VAZIO',
        searchedCount: 0,
        credentialFound: false,
        titularFound: false,
        failedStep: 'ENTRADA_VAZIA',
      },
    };
  }

  // Reject incomplete prefix searches
  if (cleanQuery === 'CARD' || cleanQuery === 'ACBJJ' || strippedQuery === 'CARD' || strippedQuery === 'ACBJJ') {
    return {
      success: false,
      reason: 'NOT_FOUND',
      message: '✕ CÓDIGO INCOMPLETO: Digite o código completo da credencial.',
      scannedPayload: rawQuery,
    };
  }

  // Build isolated user & student maps
  const userMap = new Map<string, User>();
  INITIAL_USERS.forEach((u) => { if (u && u.id !== undefined) userMap.set(String(u.id), u); });
  usuarios.forEach((u) => { if (u && u.id !== undefined) userMap.set(String(u.id), u); });
  const allUsuarios = Array.from(userMap.values());

  const studentMap = new Map<string, Student>();
  INITIAL_STUDENTS.forEach((a) => { if (a && a.id !== undefined) studentMap.set(String(a.id), a); });
  alunos.forEach((a) => { if (a && a.id !== undefined) studentMap.set(String(a.id), a); });
  const allAlunos = Array.from(studentMap.values());

  // Index user & student credentials separately
  allUsuarios.forEach((u) => {
    getOrCreateUserCredential('user', u.id, u, null);
  });
  allAlunos.forEach((a) => {
    getOrCreateUserCredential('student', a.id, null, a);
  });

  const map = getCarteirinhaCredentialsMap();
  const credentialsList = Object.values(map);

  let matched: CarteirinhaCredential | undefined = undefined;

  // Search Strategy 1: Exact match on credentialId
  matched = credentialsList.find((c) => {
    const cleanId = c.credentialId.toUpperCase();
    const strippedId = cleanId.replace(/[^A-Z0-9]/g, '');
    return cleanId === cleanQuery || strippedId === strippedQuery;
  });

  // Search Strategy 2: Exact match on authCode
  if (!matched) {
    matched = credentialsList.find((c) => {
      const cleanAuth = c.authCode.toUpperCase();
      const strippedAuth = cleanAuth.replace(/[^A-Z0-9]/g, '');
      return cleanAuth === cleanQuery || strippedAuth === strippedQuery;
    });
  }

  // Search Strategy 3: Exact match on QR Token URL or Raw Query
  if (!matched) {
    matched = credentialsList.find((c) => {
      const cleanToken = c.qrToken.toUpperCase();
      return (
        cleanQuery === cleanToken ||
        rawQuery.trim().toUpperCase() === c.qrToken.toUpperCase() ||
        rawQuery.includes(c.credentialId)
      );
    });
  }

  // Search Strategy 4: Exact Match on Registro Number (e.g. ACBJJ2026001)
  if (!matched) {
    matched = credentialsList.find((c) => {
      const cleanReg = c.registro.toUpperCase();
      const strippedReg = cleanReg.replace(/[^A-Z0-9]/g, '');
      return cleanReg === cleanQuery || strippedReg === strippedQuery;
    });
  }

  // Search Strategy 5: Exact Match on CPF, IIP, or Holder Key
  if (!matched) {
    matched = credentialsList.find((c) => {
      const uCpf = c.rawCarteirinha?.user?.cpf ? String(c.rawCarteirinha.user.cpf).trim().toUpperCase() : '';
      const aCpf = c.rawCarteirinha?.student?.cpf ? String(c.rawCarteirinha.student.cpf).trim().toUpperCase() : '';
      return (
        c.id === cleanQuery ||
        c.id === `user-${strippedQuery}` ||
        c.id === `student-${strippedQuery}` ||
        (uCpf && (uCpf === cleanQuery || uCpf === rawQuery.trim().toUpperCase() || uCpf.replace(/\D/g, '') === strippedQuery)) ||
        (aCpf && (aCpf === cleanQuery || aCpf === rawQuery.trim().toUpperCase() || aCpf.replace(/\D/g, '') === strippedQuery))
      );
    });
  }

  // Strategy 5b: Direct CPF Lookup across all students and users
  if (!matched && (strippedQuery.length === 11 || /^\d{11}$/.test(strippedQuery))) {
    const targetStudent = allAlunos.find((a) => a.cpf && a.cpf.replace(/\D/g, '') === strippedQuery);
    if (targetStudent) {
      matched = getOrCreateUserCredential('student', targetStudent.id, null, targetStudent);
    } else {
      const targetUser = allUsuarios.find((u) => u.cpf && u.cpf.replace(/\D/g, '') === strippedQuery);
      if (targetUser) {
        matched = getOrCreateUserCredential('user', targetUser.id, targetUser, null);
      }
    }
  }

  // Strategy 5c: Direct ID Lookup (e.g. 1, 23, student-1, user-1)
  if (!matched) {
    const targetStudent = allAlunos.find(
      (a) =>
        String(a.id) === cleanQuery ||
        `STUDENT-${a.id}` === cleanQuery ||
        `ALUNO-${a.id}` === cleanQuery ||
        String(a.id) === strippedQuery
    );
    if (targetStudent) {
      matched = getOrCreateUserCredential('student', targetStudent.id, null, targetStudent);
    } else {
      const targetUser = allUsuarios.find(
        (u) =>
          String(u.id) === cleanQuery ||
          `USER-${u.id}` === cleanQuery ||
          `USUARIO-${u.id}` === cleanQuery ||
          String(u.id) === strippedQuery
      );
      if (targetUser) {
        matched = getOrCreateUserCredential('user', targetUser.id, targetUser, null);
      }
    }
  }

  // Search Strategy 6: Deconstructed Structural Fallback & Hash Cross-Match (ONLY allowed for manual keyboard entry, strictly disabled for automated/optical scans)
  if (!matched && method === 'codigo_manual') {
    const isIipQuery = cleanQuery.startsWith('IIP-') || cleanQuery.startsWith('INF-') || cleanQuery.startsWith('IIP') || cleanQuery.startsWith('INF');
    const parts = cleanQuery.split(/[-_]/).filter(Boolean);
    const entityDigits = cleanQuery.replace(/\D/g, '');
    let extractedHash = '';

    // Only extract 4-char hash if explicit structure is present or string has sufficient length
    if (cleanQuery.startsWith('CARD') && parts.length >= 3) {
      extractedHash = parts[parts.length - 1];
    } else if (cleanQuery.startsWith('ACBJJ') && parts.length >= 3) {
      extractedHash = parts[1];
    } else if (cleanQuery.length >= 4 && !cleanQuery.startsWith('ACBJJ') && !cleanQuery.startsWith('CARD')) {
      const matchHash = cleanQuery.match(/([A-Z0-9]{4})$/);
      if (matchHash) extractedHash = matchHash[1];
    }

    const candidateMatches: CarteirinhaCredential[] = [];

    // Search across existing indexed active credentials only (exclude revoked and cancelled)
    credentialsList.forEach((c) => {
      if (c.status === 'revogado' || c.status === 'cancelado') return;
      const cId = (c.credentialId || '').toUpperCase();
      const cAuth = (c.authCode || '').toUpperCase();
      const cEntityDigits = String(c.entityId || '').replace(/\D/g, '');

      if (
        (extractedHash && extractedHash.length >= 4 && (cId.includes(extractedHash) || cAuth.includes(extractedHash))) ||
        (!isIipQuery && entityDigits && entityDigits.length >= 2 && cEntityDigits && entityDigits === cEntityDigits)
      ) {
        if (!candidateMatches.some((cm) => cm.id === c.id)) {
          candidateMatches.push(c);
        }
      }
    });

    // If search query is IIP/INF document string, search by document field
    if (isIipQuery) {
      allUsuarios.forEach((u) => {
        const uCpf = String(u.cpf || '').trim().toUpperCase();
        if (
          uCpf === cleanQuery ||
          uCpf === `IIP-${entityDigits}` ||
          uCpf === `INF-${entityDigits}` ||
          (entityDigits && entityDigits.length >= 6 && uCpf.includes(entityDigits))
        ) {
          const cred = getOrCreateUserCredential('user', u.id, u, null);
          if (cred && cred.status !== 'revogado' && cred.status !== 'cancelado' && !candidateMatches.some((cm) => cm.id === cred.id)) {
            candidateMatches.push(cred);
          }
        }
      });

      allAlunos.forEach((a) => {
        const aCpf = String(a.cpf || '').trim().toUpperCase();
        if (
          aCpf === cleanQuery ||
          aCpf === `IIP-${entityDigits}` ||
          aCpf === `INF-${entityDigits}` ||
          (entityDigits && entityDigits.length >= 6 && aCpf.includes(entityDigits))
        ) {
          const cred = getOrCreateUserCredential('student', a.id, null, a);
          if (cred && cred.status !== 'revogado' && cred.status !== 'cancelado' && !candidateMatches.some((cm) => cm.id === cred.id)) {
            candidateMatches.push(cred);
          }
        }
      });
    } else if (entityDigits && entityDigits.length >= 2) {
      // Also search across allUsuarios and allAlunos by computing deterministic credential
      const numId = parseInt(entityDigits, 10);
      allUsuarios.forEach((u) => {
        if (u.id === numId || String(u.id) === entityDigits) {
          const cred = getOrCreateUserCredential('user', u.id, u, null);
          if (cred && cred.status !== 'revogado' && cred.status !== 'cancelado' && !candidateMatches.some((cm) => cm.id === cred.id)) {
            candidateMatches.push(cred);
          }
        }
      });
      allAlunos.forEach((a) => {
        if (a.id === numId || String(a.id) === entityDigits || String(a.id) === String(numId)) {
          const cred = getOrCreateUserCredential('student', a.id, null, a);
          if (cred && cred.status !== 'revogado' && cred.status !== 'cancelado' && !candidateMatches.some((cm) => cm.id === cred.id)) {
            candidateMatches.push(cred);
          }
        }
      });
    }

    // Deduplicate candidateMatches that represent the same person
    const dedupedCandidates: CarteirinhaCredential[] = [];
    candidateMatches.forEach((candidate) => {
      const dupIdx = dedupedCandidates.findIndex((existing) => {
        if (existing.id === candidate.id) return true;

        const candStudentId = candidate.entityType === 'student' ? candidate.entityId : (existing.entityType === 'student' ? existing.entityId : null);
        const candUserId = candidate.entityType === 'user' ? candidate.entityId : (existing.entityType === 'user' ? existing.entityId : null);

        if (candStudentId && candUserId) {
          const studentObj = allAlunos.find((a) => String(a.id) === String(candStudentId));
          const userObj = allUsuarios.find((u) => String(u.id) === String(candUserId));

          if (studentObj && userObj) {
            const isSameUserRef = String(studentObj.usuarioId || '') === String(userObj.id);
            const isSameNumId = String(studentObj.id) === String(userObj.id);
            const isSameCpf = Boolean(studentObj.cpf && userObj.cpf && studentObj.cpf.replace(/\D/g, '') === userObj.cpf.replace(/\D/g, ''));
            const isSameEmail = Boolean(studentObj.email && userObj.email && studentObj.email.toLowerCase().trim() === userObj.email.toLowerCase().trim());

            if (isSameUserRef || isSameNumId || isSameCpf || isSameEmail) {
              return true;
            }
          }
        }
        return false;
      });

      if (dupIdx === -1) {
        dedupedCandidates.push(candidate);
      } else {
        // Prefer student candidate over user candidate
        if (candidate.entityType === 'student' && dedupedCandidates[dupIdx].entityType === 'user') {
          dedupedCandidates[dupIdx] = candidate;
        }
      }
    });

    // Safety Ambiguity Check: Ensure distinct candidate resolution
    if (dedupedCandidates.length === 1) {
      matched = dedupedCandidates[0];
      console.warn('[Security Audit] Strategy 6 (Manual approximate lookup) matched credential:', matched.credentialId, 'for query:', rawQuery);
      // Self-heal / align credential ID format if needed
      if (matched && entityDigits) {
        const entityType = matched.entityType || (matched.id.startsWith('student-') ? 'student' : 'user');
        const entityId = matched.entityId || matched.userId;
        getOrCreateUserCredential(entityType as any, entityId);
      }
    } else if (dedupedCandidates.length > 1) {
      // More than one distinct match -> return ambiguity error for security
      const diagnostic: CredentialAuditDiagnostic = {
        rawInput: rawQuery,
        normalizedQuery: cleanQuery,
        strippedQuery: strippedQuery,
        detectedType: 'AMBIGUOS',
        searchedCount: dedupedCandidates.length,
        credentialFound: false,
        titularFound: false,
        failedStep: 'AMBIGUIDADE_DETECTADA',
      };
      return {
        success: false,
        reason: 'NOT_FOUND',
        message: '✕ CREDENCIAL AMBÍGUA: Múltiplas credenciais encontradas para a chave digitada.',
        scannedPayload: rawQuery,
        diagnostic,
      };
    }
  }

  const detectedType = cleanQuery.startsWith('ACBJJ')
    ? 'ACBJJ_AUTH_CODE'
    : cleanQuery.startsWith('CARD')
    ? 'CARD_CREDENTIAL_ID'
    : cleanQuery.includes('HTTP') || cleanQuery.includes('VERIFY')
    ? 'QR_TOKEN_URL'
    : 'OUTRO';

  const diagnostic: CredentialAuditDiagnostic = {
    rawInput: rawQuery,
    normalizedQuery: cleanQuery,
    strippedQuery: strippedQuery,
    detectedType,
    searchedCount: credentialsList.length,
    credentialFound: !!matched,
    titularFound: !!matched,
    userId: matched?.userId,
    failedStep: !matched ? 'CREDENCIAL_NAO_ENCONTRADA_EM_NENHUMA_ESTRATEGIA' : undefined,
  };

  if (!matched) {
    addCarteirinhaAuthLog({
      credentialId: targetCode || 'UNKNOWN',
      userId: '0',
      userNome: 'Desconhecido',
      dataHora: new Date().toISOString(),
      metodo: method,
      resultado: 'invalido',
      verificadoPor: verifiedBy,
    });
    return {
      success: false,
      reason: 'NOT_FOUND',
      message: '✕ CÓDIGO DE AUTENTICAÇÃO NÃO ENCONTRADO',
      scannedPayload: rawQuery,
      diagnostic,
    };
  }

  // STRICT Holder Resolution by entityType
  const entityType = matched.entityType || (matched.id?.startsWith('student-') ? 'student' : 'user');
  const entityId = matched.entityId || matched.userId;

  let targetUser: User | undefined = undefined;
  let targetStudent: Student | undefined = undefined;

  if (entityType === 'student') {
    targetStudent = allAlunos.find((a) => String(a.id) === String(entityId));
  } else {
    targetUser = allUsuarios.find((u) => String(u.id) === String(entityId));
  }

  const holderFoto = targetStudent?.fotoPerfil || targetUser?.fotoPerfil || matched.fotoPerfil || '';
  const holderNome = targetStudent?.nome || targetUser?.nome || matched.userNome || 'Titular';
  const holderCpf = targetStudent?.cpf || targetUser?.cpf || (matched.rawCarteirinha?.student?.cpf || matched.rawCarteirinha?.user?.cpf) || '';
  const holderTurma = targetStudent?.turma || (targetUser as any)?.turma || (matched.rawCarteirinha?.student?.turma) || '';

  // Canonical status determination
  const isStudentActive = targetStudent
    ? (targetStudent.ativo !== false && (targetStudent as any).aprovado !== false && targetStudent.status !== 'inativo' && targetStudent.status !== 'cancelado' && targetStudent.status !== 'pendente')
    : true;
  const isUserActive = targetUser
    ? (targetUser.aprovado === true && targetUser.status !== 'inativo' && targetUser.status !== 'cancelado' && targetUser.status !== 'pendente' && targetUser.status !== 'aguardando_aprovacao')
    : true;
  const isHolderActive = entityType === 'student' ? isStudentActive : isUserActive;

  let holderPerfilLabel = '';
  if (entityType === 'student') {
    if (targetStudent?.faixa) {
      holderPerfilLabel = formatFaixaDisplay(targetStudent.faixa);
    } else {
      holderPerfilLabel = 'Competidor';
    }
  } else {
    holderPerfilLabel = getPerfilCarteirinhaLabel(targetUser?.tipo || matched.userTipo, targetUser?.perfilLabel);
  }

  const officialCredential: CarteirinhaCredential = {
    ...matched,
    userNome: holderNome,
    fotoPerfil: holderFoto,
    userTipo: entityType === 'student' ? 'aluno' : (targetUser?.tipo || matched.userTipo || 'usuario'),
    status: isHolderActive ? (matched.status === 'revogado' ? 'revogado' : 'ativo') : 'cancelado',
  };

  const userCardData = getUserCarteirinhaData(officialCredential.id || officialCredential.userId, targetStudent || targetUser);

  if (officialCredential.status === 'revogado') {
    addCarteirinhaAuthLog({
      credentialId: officialCredential.credentialId,
      entityType,
      entityId,
      userId: officialCredential.userId,
      userNome: holderNome,
      dataHora: new Date().toISOString(),
      metodo: method,
      resultado: 'revogado',
      verificadoPor: verifiedBy,
    });
    return {
      success: false,
      credential: officialCredential,
      userCardData,
      holderNome,
      holderFoto,
      holderPerfilLabel,
      holderStatus: 'revogado',
      holderCpf,
      holderTurma,
      targetStudent,
      targetUser,
      reason: 'REVOKED',
      message: '✕ CARTEIRINHA NÃO AUTENTICADA: Credencial revogada.',
      scannedPayload: rawQuery,
      diagnostic,
    };
  }

  const effectiveStatus = userCardData.status || officialCredential.status || 'ativo';
  if (!isHolderActive || effectiveStatus === 'inativo' || effectiveStatus === 'cancelado' || officialCredential.status === 'inativo' || officialCredential.status === 'cancelado') {
    const isCancelled = effectiveStatus === 'cancelado' || officialCredential.status === 'cancelado';
    const statusLabel = isCancelled ? 'CANCELADA' : 'INATIVA';
    addCarteirinhaAuthLog({
      credentialId: officialCredential.credentialId,
      entityType,
      entityId,
      userId: officialCredential.userId,
      userNome: holderNome,
      dataHora: new Date().toISOString(),
      metodo: method,
      resultado: isCancelled ? 'cancelado' : 'inativo',
      verificadoPor: verifiedBy,
    });
    return {
      success: false,
      credential: officialCredential,
      userCardData,
      holderNome,
      holderFoto,
      holderPerfilLabel,
      holderStatus: isCancelled ? 'cancelado' : 'inativo',
      holderCpf,
      holderTurma,
      targetStudent,
      targetUser,
      reason: 'CANCELLED',
      message: `✕ CARTEIRINHA NÃO AUTENTICADA: Carteirinha ${statusLabel} no sistema.`,
      scannedPayload: rawQuery,
      diagnostic,
    };
  }

  // Check validity date
  const validadeStr = userCardData.validade || officialCredential.validade;
  let isExpired = false;

  if (validadeStr) {
    const matchVal = validadeStr.match(/(\d{2})\/(\d{4})/);
    if (matchVal) {
      const expMonth = parseInt(matchVal[1], 10);
      const expYear = parseInt(matchVal[2], 10);
      const now = new Date();
      const currYear = now.getFullYear();
      const currMonth = now.getMonth() + 1;

      if (currYear > expYear || (currYear === expYear && currMonth > expMonth)) {
        isExpired = true;
      }
    }
  }

  if (isExpired) {
    addCarteirinhaAuthLog({
      credentialId: officialCredential.credentialId,
      entityType,
      entityId,
      userId: officialCredential.userId,
      userNome: holderNome,
      dataHora: new Date().toISOString(),
      metodo: method,
      resultado: 'expirado',
      verificadoPor: verifiedBy,
    });
    return {
      success: false,
      credential: officialCredential,
      userCardData,
      holderNome,
      holderFoto,
      holderPerfilLabel,
      holderStatus: 'cancelado',
      holderCpf,
      holderTurma,
      targetStudent,
      targetUser,
      reason: 'EXPIRED',
      message: `✕ CARTEIRINHA NÃO AUTENTICADA: Expirou em ${validadeStr}.`,
      scannedPayload: rawQuery,
      diagnostic,
    };
  }

  addCarteirinhaAuthLog({
    credentialId: officialCredential.credentialId,
    entityType,
    entityId,
    userId: officialCredential.userId,
    userNome: holderNome,
    dataHora: new Date().toISOString(),
    metodo: method,
    resultado: 'valido',
    verificadoPor: verifiedBy,
  });

  return {
    success: true,
    credential: officialCredential,
    userCardData,
    holderNome,
    holderFoto,
    holderPerfilLabel,
    holderStatus: 'ativo',
    holderCpf,
    holderTurma,
    targetStudent,
    targetUser,
    reason: 'VALID',
    message: '✓ CARTEIRINHA AUTENTICADA',
    scannedPayload: rawQuery,
    diagnostic,
  };
}

export function getUserCarteirinhaData(holderKey: number | string, canonicalEntity?: Student | User | null): UserCarteirinhaData {
  const map = getUserCarteirinhaDataMap();
  const rawKey = String(holderKey);
  const cleanId = rawKey.replace(/^(user-|student-|cart-admin-)/, '');

  // Look up across all potential alias keys
  let directExisting = map[rawKey] || map[`user-${cleanId}`] || map[`student-${cleanId}`] || map[cleanId] || map[`cart-admin-${cleanId}`];

  // Resolve canonicalEntity if not passed
  let entity: any = canonicalEntity;
  if (!entity) {
    try {
      const uList = getLightweightUsersCache();
      if (uList && Array.isArray(uList)) {
        entity = uList.find((u: any) => String(u.id) === cleanId || u.uid === cleanId || String(u.id) === rawKey);
      }
      if (!entity) {
        const aList = getLightweightAlunosCache();
        if (aList && Array.isArray(aList)) {
          entity = aList.find((a: any) => String(a.id) === cleanId || String(a.id) === rawKey);
        }
      }
    } catch {}
  }

  // Canonical status determination
  let isCanonicalActive = false;
  let isCanonicalCancelled = false;
  let isCanonicalRevoked = false;

  if (entity && typeof entity === 'object') {
    const isUser = 'email' in (entity as any) && 'senha' in (entity as any);
    if (isUser) {
      const u = entity as User;
      if (u.status === 'revogado') isCanonicalRevoked = true;
      else if (u.status === 'cancelado') isCanonicalCancelled = true;
      else if (u.aprovado === true && u.status !== 'inativo' && u.status !== 'pendente' && u.status !== 'aguardando_aprovacao') isCanonicalActive = true;
    } else {
      const isStudent = (entity as any).tipo === 'aluno' || (entity as any).usuarioId !== undefined || ('matricula' in (entity as any));
      if (isStudent) {
        const s = entity as Student;
        if (s.status === 'revogado') isCanonicalRevoked = true;
        else if (s.status === 'cancelado') isCanonicalCancelled = true;
        else if (s.ativo !== false && (s as any).aprovado !== false && s.status !== 'inativo' && s.status !== 'pendente') isCanonicalActive = true;
      } else {
        const u = entity as User;
        if (u.status === 'revogado') isCanonicalRevoked = true;
        else if (u.status === 'cancelado') isCanonicalCancelled = true;
        else if (u.aprovado === true && u.status !== 'inativo' && u.status !== 'pendente') isCanonicalActive = true;
      }
    }
  }

  const defaultValidade = 'DEZ/' + (getSaoPauloDateInfo().year + 1);
  const dataEmissao = getSaoPauloDateInfo().dateStr;

  // Se não existir no map local mas existir em memoryCredMap (sincronizado do Cloud SQL), recuperar a validade real
  if (!directExisting) {
    const credFallback = memoryCredMap[rawKey] || memoryCredMap[`cart-admin-${cleanId}`] || memoryCredMap[`user-${cleanId}`] || memoryCredMap[`student-${cleanId}`] || memoryCredMap[cleanId];
    if (credFallback && credFallback.validade) {
      directExisting = {
        userId: rawKey,
        status: credFallback.status || (isCanonicalRevoked ? 'revogado' : isCanonicalCancelled ? 'cancelado' : 'ativo'),
        validade: credFallback.validade,
        dataEmissao,
        viasEmitidas: credFallback.viasEmitidas || 1,
        historicoEmissoes: [
          {
            id: 'init-' + Date.now(),
            data: dataEmissao,
            acao: 'Emissão Inicial da Carteirinha Virtual',
          },
        ],
      };
      map[rawKey] = directExisting;
      map[`user-${cleanId}`] = directExisting;
      map[`cart-admin-${cleanId}`] = directExisting;
      map[cleanId] = directExisting;
      saveUserCarteirinhaDataMap(map);
      return directExisting;
    }
  }

  if (directExisting) {
    let changed = false;
    if (isCanonicalRevoked && directExisting.status !== 'revogado') {
      directExisting.status = 'revogado';
      changed = true;
    }

    if (changed) {
      map[rawKey] = directExisting;
      map[`user-${cleanId}`] = directExisting;
      map[`cart-admin-${cleanId}`] = directExisting;
      map[cleanId] = directExisting;
      saveUserCarteirinhaDataMap(map);
    }
    return directExisting;
  }

  const initialStatus = isCanonicalRevoked ? 'revogado' : isCanonicalCancelled ? 'cancelado' : 'ativo';
  const newData: UserCarteirinhaData = {
    userId: rawKey,
    status: initialStatus,
    validade: defaultValidade,
    dataEmissao,
    viasEmitidas: 1,
    historicoEmissoes: [
      {
        id: 'init-' + Date.now(),
        data: dataEmissao,
        acao: 'Emissão Inicial da Carteirinha Virtual',
      },
    ],
  };

  map[rawKey] = newData;
  map[`user-${cleanId}`] = newData;
  map[`cart-admin-${cleanId}`] = newData;
  map[cleanId] = newData;
  saveUserCarteirinhaDataMap(map);
  return newData;
}

export interface CarteirinhaActionResult {
  success: boolean;
  error?: string;
  data?: UserCarteirinhaData;
}

export function parseHolderKey(
  holderKey: number | string,
  canonicalEntity?: Student | User | null
): { eType: 'user' | 'student'; eId: string; cleanId: string; key: string } {
  const key = String(holderKey).trim();
  let eType: 'user' | 'student' = 'user';
  let eId = key;

  if (key.startsWith('student-')) {
    eType = 'student';
    eId = key.slice('student-'.length);
  } else if (key.startsWith('user-')) {
    eType = 'user';
    eId = key.slice('user-'.length);
  } else if (key.startsWith('cart-admin-')) {
    eType = 'user';
    eId = key.slice('cart-admin-'.length);
  } else if (canonicalEntity && ('turma' in canonicalEntity || 'matricula' in canonicalEntity)) {
    eType = 'student';
    eId = String((canonicalEntity as any).id || key);
  } else {
    const dashIndex = key.indexOf('-');
    if (dashIndex >= 0) {
      const prefix = key.slice(0, dashIndex);
      if (prefix === 'student' || prefix === 'aluno') {
        eType = 'student';
        eId = key.slice(dashIndex + 1);
      } else if (prefix === 'user' || prefix === 'usr') {
        eType = 'user';
        eId = key.slice(dashIndex + 1);
      }
    }
  }

  const cleanId = eId;
  return { eType, eId, cleanId, key };
}

export async function updateUserCarteirinhaStatus(
  holderKey: number | string,
  newStatus: 'ativo' | 'inativo' | 'cancelado' | 'revogado',
  motivo?: string,
  canonicalEntity?: Student | User | null
): Promise<CarteirinhaActionResult> {
  const { eType, eId, cleanId, key } = parseHolderKey(holderKey, canonicalEntity);
  const current = getUserCarteirinhaData(holderKey, canonicalEntity);
  const finalMotivo = motivo || `Status alterado para ${newStatus.toUpperCase()}`;

  let effectiveUserId = eId;
  if (canonicalEntity && (canonicalEntity as any).uid) {
    effectiveUserId = String((canonicalEntity as any).uid);
  } else if (canonicalEntity && (canonicalEntity as any).userId) {
    effectiveUserId = String((canonicalEntity as any).userId).replace(/^(user-|student-)/, '');
  } else if (isUserAdminAccount(canonicalEntity as any, null) || cleanId === '349' || cleanId === '1') {
    effectiveUserId = '1';
  }

  // 1. Sincronizar com o Cloud SQL aguardando confirmação explícita
  try {
    const res = await fetch('/api/cloudsql/carteirinhas/status/update', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        id: key,
        entityType: eType,
        entityId: eId,
        userId: effectiveUserId,
        status: newStatus,
        motivo: finalMotivo,
      }),
    });

    const resJson = await res.json().catch(() => null);

    if (!res.ok || !resJson || resJson.success === false) {
      const errMsg = resJson?.error || resJson?.details || `Erro HTTP ${res.status} ao atualizar status no servidor.`;
      console.error('[updateUserCarteirinhaStatus Backend Error]:', errMsg);
      return { success: false, error: errMsg };
    }

    // 2. Apenas após confirmação positiva do servidor, atualizar o estado local
    const map = getUserCarteirinhaDataMap();
    const nowIso = new Date().toISOString();
    const updated: UserCarteirinhaData = {
      ...current,
      status: newStatus,
      historicoEmissoes: [
        {
          id: 'hist-' + Date.now(),
          data: getSaoPauloDateInfo().dateStr,
          acao: `Status alterado para ${newStatus.toUpperCase()}`,
          motivo: finalMotivo,
        },
        ...current.historicoEmissoes,
      ],
    };

    map[key] = updated;
    map[`${eType}-${cleanId}`] = updated;
    map[`user-${cleanId}`] = updated;
    map[`cart-admin-${cleanId}`] = updated;
    map[cleanId] = updated;
    saveUserCarteirinhaDataMap(map);

    // Atualizar mapa de credenciais
    const credMap = getCarteirinhaCredentialsMap();
    const directCred = credMap[key] || credMap[`${eType}-${cleanId}`] || credMap[`user-${cleanId}`] || credMap[`student-${cleanId}`] || credMap[`cart-admin-${cleanId}`];
    if (directCred) {
      directCred.status = newStatus;
      directCred.updatedAt = nowIso;
      if (effectiveUserId) {
        directCred.userId = effectiveUserId;
      }
      credMap[directCred.id] = directCred;
      saveCarteirinhaCredentialsMap(credMap);
      saveSingleCredentialCloudSQL(directCred);
    }

    return { success: true, data: updated };
  } catch (err: any) {
    console.error('[updateUserCarteirinhaStatus Connection Error]:', err);
    return { success: false, error: err?.message || 'Falha de conexão com o servidor.' };
  }
}

export async function renewUserCarteirinhaValidade(
  holderKey: number | string,
  novaValidade: string,
  motivo?: string,
  canonicalEntity?: Student | User | null
): Promise<CarteirinhaActionResult> {
  const { eType, eId, cleanId, key } = parseHolderKey(holderKey, canonicalEntity);
  const current = getUserCarteirinhaData(holderKey, canonicalEntity);
  
  // Normalizar validade rigorosamente: ex '12/2060' -> 'DEZ/2060', 'dez/2060' -> 'DEZ/2060'
  let cleanValidade = (novaValidade || '').trim().toUpperCase();
  const slashMatch = cleanValidade.match(/^(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const mNum = parseInt(slashMatch[1], 10);
    const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
    if (mNum >= 1 && mNum <= 12) {
      cleanValidade = `${months[mNum - 1]}/${slashMatch[2]}`;
    }
  }

  const finalMotivo = motivo || `Renovação de Validade para ${cleanValidade}`;

  let effectiveUserId = eId;
  if (canonicalEntity && (canonicalEntity as any).uid) {
    effectiveUserId = String((canonicalEntity as any).uid);
  } else if (canonicalEntity && (canonicalEntity as any).userId) {
    effectiveUserId = String((canonicalEntity as any).userId).replace(/^(user-|student-)/, '');
  } else if (isUserAdminAccount(canonicalEntity as any, null) || cleanId === '349' || cleanId === '1') {
    effectiveUserId = '1';
  }

  // Obter credencial oficial canônica antes de enviar ao servidor, preservando identidade já existente
  const officialCred = getUserCredential(eType, cleanId, canonicalEntity as any);
  const safeCredId = current?.credentialId || officialCred.credentialId;
  const safeAuthCode = (current as any)?.authCode || officialCred.authCode;
  const safeRegistro = (current as any)?.registro || officialCred.registro;
  const safeQrToken = (current as any)?.qrToken || officialCred.qrToken;

  // 1. Sincronizar com o Cloud SQL aguardando confirmação explícita
  try {
    const res = await fetch('/api/cloudsql/carteirinhas/status/update', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        id: key,
        entityType: eType,
        entityId: eId,
        userId: effectiveUserId,
        validade: cleanValidade,
        status: 'ativo',
        motivo: finalMotivo,
        credentialId: safeCredId,
        authCode: safeAuthCode,
        registro: safeRegistro,
        qrToken: safeQrToken,
      }),
    });

    const resJson = await res.json().catch(() => null);

    if (!res.ok || !resJson || resJson.success === false) {
      const errMsg = resJson?.error || resJson?.details || `Erro HTTP ${res.status} ao salvar renovação no servidor.`;
      console.error('[renewUserCarteirinhaValidade Backend Error]:', errMsg);
      return { success: false, error: errMsg };
    }

    // Validade canônica confirmada pelo servidor
    const confirmedValidade = resJson.carteirinha?.validade ? String(resJson.carteirinha.validade).trim().toUpperCase() : cleanValidade;

    // 2. Apenas após confirmação positiva do servidor, atualizar o estado local
    const map = getUserCarteirinhaDataMap();
    const nowIso = new Date().toISOString();
    const updated: UserCarteirinhaData = {
      ...current,
      validade: confirmedValidade,
      status: 'ativo',
      historicoEmissoes: [
        {
          id: 'hist-' + Date.now(),
          data: getSaoPauloDateInfo().dateStr,
          acao: `Renovação de Validade para ${confirmedValidade}`,
          motivo: finalMotivo,
        },
        ...current.historicoEmissoes,
      ],
    };

    map[key] = updated;
    map[`${eType}-${cleanId}`] = updated;
    map[`user-${cleanId}`] = updated;
    map[`cart-admin-${cleanId}`] = updated;
    map[cleanId] = updated;
    saveUserCarteirinhaDataMap(map);

    // Atualizar mapa de credenciais e cache em memória (SEM chamar saveSingleCredentialCloudSQL que causaria race-condition)
    const credMap = getCarteirinhaCredentialsMap();
    const directCred = credMap[key] || credMap[`${eType}-${cleanId}`] || credMap[`user-${cleanId}`] || credMap[`student-${cleanId}`] || credMap[`cart-admin-${cleanId}`] || credMap[cleanId];
    if (directCred && isValidCredentialId(directCred.credentialId) && isValidAuthCode(directCred.authCode)) {
      directCred.validade = confirmedValidade;
      directCred.status = 'ativo';
      directCred.updatedAt = nowIso;
      if (!isValidRegistro(directCred.registro)) {
        directCred.registro = officialCred.registro;
      }
      if (effectiveUserId) {
        directCred.userId = effectiveUserId;
      }
      if (directCred.rawCarteirinha) {
        directCred.rawCarteirinha = {
          ...(typeof directCred.rawCarteirinha === 'object' ? directCred.rawCarteirinha : {}),
          validade: confirmedValidade,
          status: 'ativo',
          registro: directCred.registro,
          updatedAt: nowIso,
        };
      }
      credMap[directCred.id] = directCred;
      credMap[key] = directCred;
      credMap[`${eType}-${cleanId}`] = directCred;
      credMap[cleanId] = directCred;
      saveCarteirinhaCredentialsMap(credMap);
    } else {
      const c = resJson.carteirinha || {};
      const newCredId = isValidCredentialId(c.credentialId) ? c.credentialId : officialCred.credentialId;
      const newAuthCode = isValidAuthCode(c.authCode) ? c.authCode : officialCred.authCode;
      const newReg = isValidRegistro(c.registro) ? c.registro : officialCred.registro;
      const newQrToken = getCarteirinhaVerifyUrl(newCredId);

      const newCred: CarteirinhaCredential = {
        id: c.id || key,
        credentialId: newCredId,
        authCode: newAuthCode,
        entityType: eType,
        entityId: cleanId,
        userId: c.userId || effectiveUserId,
        userNome: c.userNome || (canonicalEntity as any)?.nome || officialCred.userNome,
        userTipo: c.userTipo || (eType === 'student' ? 'aluno' : 'usuario'),
        fotoPerfil: `/api/avatar/${cleanId}?v=${Date.now()}`,
        status: 'ativo',
        validade: confirmedValidade,
        registro: newReg,
        qrToken: newQrToken,
        createdAt: c.createdAt || nowIso,
        updatedAt: nowIso,
        viasEmitidas: directCred?.viasEmitidas || officialCred.viasEmitidas || 1,
      };
      credMap[newCred.id] = newCred;
      credMap[key] = newCred;
      credMap[`${eType}-${cleanId}`] = newCred;
      credMap[cleanId] = newCred;
      memoryCredMap[newCred.id] = newCred;
      memoryCredMap[key] = newCred;
      saveCarteirinhaCredentialsMap(credMap);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('arena_carteirinha_credentials_updated'));
      window.dispatchEvent(new Event('arena_carteirinha_usuarios_updated'));
    }

    return { success: true, data: updated };
  } catch (err: any) {
    console.error('[renewUserCarteirinhaValidade Connection Error]:', err);
    return { success: false, error: err?.message || 'Falha de conexão com o servidor.' };
  }
}

/**
 * Purgar a foto anterior e atualizar o avatar em cache de carteirinhas do titular no cliente
 */
export function updateInMemoryCarteirinhaPhoto(cleanId: string | number, newPhoto: string | null): void {
  try {
    const credMap = getCarteirinhaCredentialsMap();
    const idStr = String(cleanId);
    const keys = [idStr, `user-${idStr}`, `student-${idStr}`, `cart-admin-${idStr}`, 'cart-admin-349', 'user-349', '349'];
    let changed = false;
    const nowIso = new Date().toISOString();

    for (const k of keys) {
      if (credMap[k]) {
        credMap[k] = {
          ...credMap[k],
          fotoPerfil: newPhoto ? `/api/avatar/${idStr}?v=${Date.now()}` : '',
          updatedAt: nowIso,
        };
        changed = true;
      }
    }
    if (changed) {
      saveCarteirinhaCredentialsMap(credMap);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('arena_carteirinha_credentials_updated'));
      }
    }
  } catch (e) {
    console.warn('[updateInMemoryCarteirinhaPhoto Warning]:', e);
  }
}

export async function issueNewViaUserCarteirinha(
  holderKey: number | string,
  motivo?: string,
  canonicalEntity?: Student | User | null
): Promise<CarteirinhaActionResult> {
  const { eType, eId, cleanId, key } = parseHolderKey(holderKey, canonicalEntity);
  const current = getUserCarteirinhaData(holderKey, canonicalEntity);
  const newVias = (current.viasEmitidas || 1) + 1;
  const finalMotivo = motivo || `Emissão de ${newVias}ª via`;

  let effectiveUserId = eId;
  if (canonicalEntity && (canonicalEntity as any).uid) {
    effectiveUserId = String((canonicalEntity as any).uid);
  } else if (canonicalEntity && (canonicalEntity as any).userId) {
    effectiveUserId = String((canonicalEntity as any).userId).replace(/^(user-|student-)/, '');
  } else if (isUserAdminAccount(canonicalEntity as any, null) || cleanId === '349' || cleanId === '1') {
    effectiveUserId = '1';
  }

  // 1. Sincronizar com o Cloud SQL aguardando confirmação explícita
  try {
    const res = await fetch('/api/cloudsql/carteirinhas/status/update', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        id: key,
        entityType: eType,
        entityId: eId,
        userId: effectiveUserId,
        status: 'ativo',
        motivo: finalMotivo,
      }),
    });

    const resJson = await res.json().catch(() => null);

    if (!res.ok || !resJson || resJson.success === false) {
      const errMsg = resJson?.error || resJson?.details || `Erro HTTP ${res.status} ao emitir nova via no servidor.`;
      console.error('[issueNewViaUserCarteirinha Backend Error]:', errMsg);
      return { success: false, error: errMsg };
    }

    // 2. Apenas após confirmação positiva do servidor, atualizar o estado local
    const map = getUserCarteirinhaDataMap();
    const nowIso = new Date().toISOString();
    const updated: UserCarteirinhaData = {
      ...current,
      viasEmitidas: newVias,
      status: 'ativo',
      historicoEmissoes: [
        {
          id: 'hist-' + Date.now(),
          data: getSaoPauloDateInfo().dateStr,
          acao: `Emissão de Nova Via (${newVias}ª Via)`,
          motivo: finalMotivo,
        },
        ...current.historicoEmissoes,
      ],
    };

    map[key] = updated;
    map[`${eType}-${cleanId}`] = updated;
    map[`user-${cleanId}`] = updated;
    map[`cart-admin-${cleanId}`] = updated;
    map[cleanId] = updated;
    saveUserCarteirinhaDataMap(map);

    // Atualizar mapa de credenciais
    const credMap = getCarteirinhaCredentialsMap();
    const directCred = credMap[key] || credMap[`${eType}-${cleanId}`] || credMap[`user-${cleanId}`] || credMap[`student-${cleanId}`] || credMap[`cart-admin-${cleanId}`];
    if (directCred) {
      directCred.viasEmitidas = newVias;
      directCred.status = 'ativo';
      directCred.updatedAt = nowIso;
      if (effectiveUserId) {
        directCred.userId = effectiveUserId;
      }
      credMap[directCred.id] = directCred;
      saveCarteirinhaCredentialsMap(credMap);
      saveSingleCredentialCloudSQL(directCred);
    }

    return { success: true, data: updated };
  } catch (err: any) {
    console.error('[issueNewViaUserCarteirinha Connection Error]:', err);
    return { success: false, error: err?.message || 'Falha de conexão com o servidor.' };
  }
}

export function getPerfilCarteirinhaLabel(tipo?: string, userPerfilLabel?: string): string {
  if (userPerfilLabel && userPerfilLabel.trim()) return userPerfilLabel;
  switch (tipo?.toLowerCase()) {
    case 'professor':
      return 'Professor';
    case 'instrutor':
      return 'Instrutor';
    case 'arbitro':
    case 'árbitro':
      return 'Árbitro';
    case 'admin':
    case 'administrador':
      return 'Administrador';
    case 'aluno':
    default:
      return 'Atleta';
  }
}

/**
 * Determines whether a card belongs to a Professor, Instructor or Staff/Admin,
 * for whom the "Professor" field must NOT be rendered on their carteirinha.
 * The "Professor" field belongs exclusively to Competitor / Student cards.
 */
export function isCarteirinhaProfessorOrInstrutor(user?: User | null, student?: Student | null): boolean {
  if (!user && !student) return false;

  if (student && (!user || user.tipo === 'aluno')) {
    const sTipo = String((student as any).tipo || '').toLowerCase();
    const sPerfil = String((student as any).perfilLabel || (student as any).funcao || '').toLowerCase();
    if (sTipo === 'professor' || sTipo === 'instrutor' || sPerfil.includes('professor') || sPerfil.includes('instrutor')) {
      return true;
    }
    return false;
  }

  if (user) {
    const uTipo = String(user.tipo || '').toLowerCase();
    const uPerfil = String(user.perfilLabel || '').toLowerCase();
    const uFuncao = String((user as any).funcao || '').toLowerCase();

    if (
      uTipo === 'professor' ||
      uTipo === 'instrutor' ||
      uTipo === 'admin' ||
      uTipo === 'administrador' ||
      uTipo === 'arbitro' ||
      uTipo === 'árbitro' ||
      uPerfil.includes('professor') ||
      uPerfil.includes('instrutor') ||
      uPerfil.includes('auxiliar') ||
      uFuncao.includes('professor') ||
      uFuncao.includes('instrutor') ||
      uFuncao.includes('auxiliar')
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Normalizes belt / faixa strings to prevent duplicated 'FAIXA FAIXA' prefixes
 * and guarantees a canonical 'FAIXA <COR>' format (e.g. 'FAIXA BRANCA', 'FAIXA AZUL').
 */
export function formatFaixaDisplay(faixa?: string | null): string {
  if (!faixa) return 'FAIXA BRANCA';
  const clean = String(faixa).trim();
  if (!clean) return 'FAIXA BRANCA';

  // Remove any duplicated leading 'FAIXA', 'Faixa', 'faixa', colons, dashes or extra spaces
  // Examples: "FAIXA FAIXA BRANCA", "Faixa Faixa Azul", "FAIXA: FAIXA BRANCA", "faixa branca"
  let withoutPrefix = clean.replace(/^(faixa[\s:\-_]*)+/gi, '').trim();

  if (!withoutPrefix) {
    withoutPrefix = 'BRANCA';
  }

  // Convert to canonical uppercase with unified spaces
  const upper = withoutPrefix.toUpperCase().replace(/\s+/g, ' ');

  return `FAIXA ${upper}`;
}

/**
 * Returns consistent, accessible Tailwind CSS classes for belt badges in lists and tables.
 */
export function getFaixaBadgeColor(faixa?: string | null): string {
  const norm = (faixa || '').toLowerCase().trim();

  if (norm.includes('coral') || norm.includes('vermelha e preta') || norm.includes('preta-vermelha')) {
    return 'bg-gradient-to-r from-red-700 via-neutral-950 to-red-700 text-white border border-neutral-700';
  }
  if (norm.includes('vermelha e branca') || norm.includes('vermelha-branca')) {
    return 'bg-red-600 text-white border border-white';
  }
  if (norm.includes('vermelha')) {
    return 'bg-red-600 text-white border border-yellow-400';
  }
  if (norm.includes('preta')) {
    return 'bg-neutral-950 text-red-500 border border-red-500 font-black';
  }
  if (norm.includes('marrom') || norm.includes('brown')) {
    return 'bg-[#5c3818] text-white border border-[#42250d]';
  }
  if (norm.includes('roxa') || norm.includes('purple')) {
    return 'bg-purple-600 text-white border border-purple-700';
  }
  if (norm.includes('azul') || norm.includes('blue')) {
    return 'bg-blue-600 text-white border border-blue-700';
  }
  if (norm.includes('verde') || norm.includes('green')) {
    return 'bg-emerald-600 text-white border border-emerald-700';
  }
  if (norm.includes('laranja') || norm.includes('orange')) {
    return 'bg-orange-500 text-white border border-orange-600';
  }
  if (norm.includes('amarela') || norm.includes('yellow')) {
    return 'bg-yellow-400 text-neutral-950 font-black border border-yellow-500';
  }
  if (norm.includes('cinza') || norm.includes('grey') || norm.includes('gray')) {
    return 'bg-neutral-500 text-white border border-neutral-400';
  }
  if (norm.includes('branca') || norm.includes('white')) {
    return 'bg-white text-black border border-neutral-400 font-bold';
  }

  return 'bg-neutral-800 text-neutral-200 border border-neutral-700';
}

export interface CandidateTurmaItem {
  id: string;
  nome: string;
  horario?: string;
  diasSemana?: string | string[];
}

export interface CarteirinhaResolvedDetails {
  perfilLabel: string;
  roleType: 'aluno' | 'professor' | 'instrutor' | 'admin' | 'arbitro';
  isAluno: boolean;
  isProfessor: boolean;
  isInstrutor: boolean;
  isAdmin: boolean;
  showProfessorField: boolean;
  professorNome: string;
  showTurmaField: boolean;
  turmaNome: string;
  turmaId?: string;
  carteirinhaTurmaFixadaId?: string;
  carteirinhaTurmaTextoPersonalizado?: string;
  carteirinhaCargoTexto?: string;
  cargoTexto?: string;
  showCargoField?: boolean;
  isTurmaFixada?: boolean;
  dataInicioTreino?: string;
}

export function isFictitiousTurma(t?: string | null): boolean {
  if (!t) return true;
  const clean = t.trim().toLowerCase();
  return (
    clean === '' ||
    clean === 'turma principal' ||
    clean === 'turma vinculada' ||
    clean === 'sem turma' ||
    clean === 'turma' ||
    clean === 'principal' ||
    clean === 'nenhuma' ||
    clean === 'todas as turmas' ||
    clean === 'todas'
  );
}

/**
 * Retorna a lista de turmas reais elegíveis/vinculadas a uma pessoa (aluno, professor ou instrutor).
 * Remove nomes fictícios e deduplica turmas por ID e nome normalizado.
 */
export function getPersonCandidateTurmas(
  user?: User | null,
  student?: Student | null,
  providedTurmas?: ClassUnit[] | null
): CandidateTurmaItem[] {
  let turmas: ClassUnit[] = [];
  if (providedTurmas && Array.isArray(providedTurmas) && providedTurmas.length > 0) {
    turmas = providedTurmas;
  } else {
    try {
      const stored = localStorage.getItem('arena_turmas') || localStorage.getItem('turmas');
      if (stored) {
        turmas = JSON.parse(stored);
      }
    } catch {
      turmas = [];
    }
  }

  let rawRole = (user?.tipo || (student as any)?.tipo || 'aluno').toLowerCase();
  if (student && !user && !(student as any).tipo) {
    rawRole = 'aluno';
  }

  const userPerfil = (user?.perfilLabel || (user as any)?.funcao || (student as any)?.perfilLabel || (student as any)?.funcao || '').toLowerCase();
  let isProfessor = rawRole === 'professor' || rawRole === 'mestre' || userPerfil.includes('professor');
  let isInstrutor = rawRole === 'instrutor' || rawRole === 'instrutor auxiliar' || userPerfil.includes('instrutor') || userPerfil.includes('auxiliar');
  let isAdmin = rawRole === 'admin' || rawRole === 'administrador' || isUserAdminAccount(user, student);

  // Regra Permanente 2: se user.tipo for 'aluno', nunca promover a professor/instrutor por label solto
  if (user && user.tipo === 'aluno') {
    isProfessor = false;
    isInstrutor = false;
    isAdmin = false;
  }

  const isAluno = !isProfessor && !isInstrutor && !isAdmin && rawRole !== 'arbitro' && rawRole !== 'árbitro';

  const candidates: CandidateTurmaItem[] = [];
  const addedIds = new Set<string>();
  const addedNames = new Set<string>();

  const addCandidate = (id: string | number | undefined, nome: string | undefined, horario?: string, diasSemana?: any) => {
    if (!nome || isFictitiousTurma(nome)) return;
    const cleanNome = nome.trim().toUpperCase();
    const cleanId = id !== undefined && id !== null ? String(id).trim() : cleanNome;
    if (addedNames.has(cleanNome) || (cleanId && addedIds.has(cleanId))) return;

    addedNames.add(cleanNome);
    if (cleanId) addedIds.add(cleanId);
    candidates.push({
      id: cleanId,
      nome: cleanNome,
      horario: horario || undefined,
      diasSemana: diasSemana || undefined,
    });
  };

  // 3.2: Os blocos 1, 2 e 3 (turmaIds, turmas e turma/turmaId como campos soltos da pessoa)
  // aplicam-se EXCLUSIVAMENTE a ALUNOS. Para professor e instrutor, o vínculo de turmas
  // é estritamente via banco/turma_professores (blocos 4 e 5), nunca misturando campos soltos legados.
  if (isAluno) {
    // 1. Check explicit turmaIds in student and user
    const explicitTurmaIds: string[] = [];
    if (Array.isArray(student?.turmaIds)) {
      student!.turmaIds.forEach((id) => id && explicitTurmaIds.push(String(id).trim()));
    }
    if (Array.isArray((user as any)?.turmaIds)) {
      (user as any).turmaIds.forEach((id: any) => id && explicitTurmaIds.push(String(id).trim()));
    }
    explicitTurmaIds.forEach((tId) => {
      const match = turmas.find((t) => String(t.id).trim() === tId);
      if (match) {
        addCandidate(match.id, match.nome, match.horario, match.diasSemana || match.diaSemana || match.dias);
      }
    });

    // 2. Check explicit turmas array in student and user
    const explicitTurmaNames: string[] = [];
    if (Array.isArray(student?.turmas)) {
      student!.turmas.forEach((name) => name && explicitTurmaNames.push(String(name).trim()));
    }
    if (Array.isArray((user as any)?.turmas)) {
      (user as any).turmas.forEach((name: any) => name && explicitTurmaNames.push(String(name).trim()));
    }
    explicitTurmaNames.forEach((tName) => {
      if (!tName || isFictitiousTurma(tName)) return;
      const trimmed = tName.trim();
      // Checa primeiro se corresponde ao nome inteiro de uma turma real existente
      const exactMatch = turmas.find((t) => t.nome && t.nome.trim().toLowerCase() === trimmed.toLowerCase());
      if (exactMatch) {
        addCandidate(exactMatch.id, exactMatch.nome, exactMatch.horario, exactMatch.diasSemana || exactMatch.diaSemana || exactMatch.dias);
      } else {
        // Só aplica split por vírgula ou barra como fallback se não bater com nenhuma turma inteira
        const parts = trimmed.split(/[\/,]+/).map((p: string) => p.trim()).filter(Boolean);
        parts.forEach((p: string) => {
          const match = turmas.find((t) => t.nome && t.nome.trim().toLowerCase() === p.toLowerCase());
          if (match) {
            addCandidate(match.id, match.nome, match.horario, match.diasSemana || match.diaSemana || match.dias);
          }
          // Se não bater com nenhuma turma real cadastrada, descarta silenciosamente (NUNCA addCandidate(p, p))
        });
      }
    });

    // 3. Single turmaId or turma field
    const singleTurmaId = student?.turmaId || (user as any)?.turmaId;
    if (singleTurmaId) {
      const match = turmas.find((t) => String(t.id).trim() === String(singleTurmaId).trim());
      if (match) {
        addCandidate(match.id, match.nome, match.horario, match.diasSemana || match.diaSemana || match.dias);
      }
    }
    const singleTurmaNome = student?.turma || (user as any)?.turma;
    if (singleTurmaNome && !isFictitiousTurma(singleTurmaNome)) {
      const trimmed = singleTurmaNome.trim();
      // 3.1: Verificar se singleTurmaNome (o texto inteiro, sem alteração) já corresponde
      // exatamente ao nome de uma turma real existente em turmas (case-insensitive, com trim).
      // Se corresponder, tratar como UMA ÚNICA turma candidata e NÃO dividir o texto de forma alguma.
      const fullMatch = turmas.find((t) => t.nome && t.nome.trim().toLowerCase() === trimmed.toLowerCase());
      if (fullMatch) {
        addCandidate(fullMatch.id, fullMatch.nome, fullMatch.horario, fullMatch.diasSemana || fullMatch.diaSemana || fullMatch.dias);
      } else {
        // Só aplicar o split(/[\/,]+/) como fallback quando o texto NÃO bater com nenhuma turma real inteira
        const parts = trimmed.split(/[\/,]+/).map((p: string) => p.trim()).filter(Boolean);
        parts.forEach((p: string) => {
          // Para cada pedaço resultante do split, só adicionar como candidato se esse pedaço corresponder a uma turma real existente
          const match = turmas.find((t) => t.nome && t.nome.trim().toLowerCase() === p.toLowerCase());
          if (match) {
            addCandidate(match.id, match.nome, match.horario, match.diasSemana || match.diaSemana || match.dias);
          }
          // Se um pedaço não corresponder a nenhuma turma real, ele deve ser descartado silenciosamente — NUNCA criar candidato fictício!
        });
      }
    }
  }

  // 4. If Professor or Admin (Yuri Cruz): check turmas linked to this professor/admin
  // Para professor e administrador, busca turmas onde ele é professor responsável ou consta na lista de professores
  if (isProfessor || isAdmin) {
    const uId = user?.id !== undefined && user?.id !== null ? String(user.id).trim() : (student?.usuarioId ? String(student.usuarioId).trim() : '');
    const uUid = user?.uid ? String(user.uid).trim() : '';
    const uNome = (user?.nome || student?.nome || '').trim().toUpperCase();

    turmas.forEach((t) => {
      const tProfId = t.professorId !== undefined && t.professorId !== null ? String(t.professorId).trim() : '';
      const tProfRespId = t.professorResponsavelId !== undefined && t.professorResponsavelId !== null ? String(t.professorResponsavelId).trim() : '';
      const tProfNome = (t.professorNome || t.professorResponsavelNome || t.professor || '').trim().toUpperCase();

      // N:N Multi-professores (Regra Permanente 8)
      const multiMatch = Array.isArray(t.professores) && t.professores.some((p: any) => {
        const pId = p.professorId !== undefined && p.professorId !== null ? String(p.professorId).trim() : (p.id !== undefined && p.id !== null ? String(p.id).trim() : '');
        const pUid = p.uid ? String(p.uid).trim() : '';
        const pNome = (p.nome || '').trim().toUpperCase();
        return (uId && pId === uId) || (uUid && pUid === uUid) || (uNome && pNome && pNome === uNome);
      });

      const multiIdListMatch =
        (Array.isArray(t.professoresIds) && t.professoresIds.some((pid) => (uId && String(pid).trim() === uId) || (uUid && String(pid).trim() === uUid))) ||
        (Array.isArray(t.professorIds) && t.professorIds.some((pid) => (uId && String(pid).trim() === uId) || (uUid && String(pid).trim() === uUid)));

      const profMatches =
        (uId && (tProfId === uId || tProfRespId === uId)) ||
        (uUid && (tProfId === uUid || tProfRespId === uUid)) ||
        multiMatch ||
        multiIdListMatch ||
        (uNome && tProfNome && (tProfNome === uNome || (uNome.length > 5 && tProfNome.length > 5 && (uNome.startsWith(tProfNome) || tProfNome.startsWith(uNome)))));

      if (profMatches) {
        addCandidate(t.id, t.nome, t.horario, t.diasSemana || t.diaSemana || t.dias);
      }
    });

    // Se for admin, também verifica vínculos diretos em turmaIds / turmas do perfil
    if (isAdmin) {
      const explicitTurmaIds: string[] = [];
      if (Array.isArray((user as any)?.turmaIds)) {
        (user as any).turmaIds.forEach((id: any) => id && explicitTurmaIds.push(String(id).trim()));
      }
      explicitTurmaIds.forEach((tId) => {
        const match = turmas.find((t) => String(t.id).trim() === tId);
        if (match) {
          addCandidate(match.id, match.nome, match.horario, match.diasSemana || match.diaSemana || match.dias);
        }
      });
      const singleTurmaId = (user as any)?.turmaId;
      if (singleTurmaId) {
        const match = turmas.find((t) => String(t.id).trim() === String(singleTurmaId).trim());
        if (match) {
          addCandidate(match.id, match.nome, match.horario, match.diasSemana || match.diaSemana || match.dias);
        }
      }
    }
  }

  // 5. If Instrutor: check turmas linked to this instrutor
  // Para instrutor, a lista de turmas candidatas vem exclusivamente do vínculo real
  if (isInstrutor) {
    const uId = user?.id !== undefined && user?.id !== null ? String(user.id).trim() : (student?.usuarioId ? String(student.usuarioId).trim() : '');
    const uUid = user?.uid ? String(user.uid).trim() : '';
    const uNome = (user?.nome || student?.nome || '').trim().toUpperCase();

    turmas.forEach((t) => {
      const tInstId = t.instrutorId !== undefined && t.instrutorId !== null ? String(t.instrutorId).trim() : '';
      const tInstRespId = t.instrutorResponsavelId !== undefined && t.instrutorResponsavelId !== null ? String(t.instrutorResponsavelId).trim() : '';
      const tInstNome = (t.instrutorNome || t.instrutorResponsavelNome || t.instrutor || '').trim().toUpperCase();

      // N:N Multi-professores/instrutores (Regra Permanente 8)
      const multiMatch = Array.isArray(t.professores) && t.professores.some((p: any) => {
        const pId = p.professorId !== undefined && p.professorId !== null ? String(p.professorId).trim() : (p.id !== undefined && p.id !== null ? String(p.id).trim() : '');
        const pUid = p.uid ? String(p.uid).trim() : '';
        const pNome = (p.nome || '').trim().toUpperCase();
        return (uId && pId === uId) || (uUid && pUid === uUid) || (uNome && pNome && pNome === uNome);
      });

      const multiIdListMatch =
        (Array.isArray(t.professoresIds) && t.professoresIds.some((pid) => (uId && String(pid).trim() === uId) || (uUid && String(pid).trim() === uUid))) ||
        (Array.isArray(t.professorIds) && t.professorIds.some((pid) => (uId && String(pid).trim() === uId) || (uUid && String(pid).trim() === uUid)));

      const instMatches =
        (uId && (tInstId === uId || tInstRespId === uId)) ||
        (uUid && (tInstId === uUid || tInstRespId === uUid)) ||
        multiMatch ||
        multiIdListMatch ||
        (uNome && tInstNome && (tInstNome === uNome || (uNome.length > 5 && tInstNome.length > 5 && (uNome.startsWith(tInstNome) || tInstNome.startsWith(uNome)))));

      if (instMatches) {
        addCandidate(t.id, t.nome, t.horario, t.diasSemana || t.diaSemana || t.dias);
      }
    });
  }

  return candidates;
}

/**
 * Single source of truth for resolving Carteirinha relationship metadata
 * (perfil label, professor responsibility, and real turma association).
 *
 * Rules:
 * 1. ALUNO:
 *    - Professor: shown if configured (defaults to student's responsible professor or Yuri Cruz)
 *    - Turma: shown ONLY if there is a real assigned class (no fictitious "Turma Principal")
 * 2. PROFESSOR:
 *    - Professor: NEVER shown (a professor is the master himself)
 *    - Turma: shown ONLY if there is a real class created / assigned to this professor
 * 3. INSTRUTOR:
 *    - Professor: always PROFESSOR YURI CRUZ
 *    - Turma: shown ONLY if there is a real class created / assigned to this instructor
 * 4. ADMIN:
 *    - Professor: not shown
 *    - Turma: not shown unless assigned a real class
 */
export function resolveCarteirinhaRelationship(
  user?: User | null,
  student?: Student | null,
  providedTurmas?: ClassUnit[] | null
): CarteirinhaResolvedDetails {
  // 1. Resolve Turmas List
  let turmas: ClassUnit[] = [];
  if (providedTurmas && Array.isArray(providedTurmas) && providedTurmas.length > 0) {
    turmas = providedTurmas;
  } else {
    try {
      const stored = localStorage.getItem('arena_turmas') || localStorage.getItem('turmas');
      if (stored) {
        turmas = JSON.parse(stored);
      }
    } catch {
      turmas = [];
    }
  }

  // 2. Identify Role Type
  let rawRole = (user?.tipo || (student as any)?.tipo || 'aluno').toLowerCase();
  if (student && !user && !(student as any).tipo) {
    rawRole = 'aluno';
  }

  let roleType: 'aluno' | 'professor' | 'instrutor' | 'admin' | 'arbitro' = 'aluno';
  if (rawRole === 'professor' || rawRole === 'mestre') {
    roleType = 'professor';
  } else if (rawRole === 'instrutor' || rawRole === 'instrutor auxiliar') {
    roleType = 'instrutor';
  } else if (rawRole === 'admin' || rawRole === 'administrador') {
    roleType = 'admin';
  } else if (rawRole === 'arbitro' || rawRole === 'árbitro') {
    roleType = 'arbitro';
  } else {
    roleType = 'aluno';
  }

  const isAluno = roleType === 'aluno';
  const isProfessor = roleType === 'professor';
  const isInstrutor = roleType === 'instrutor';
  const isAdmin = roleType === 'admin';

  // 3. Resolve Perfil Label
  const perfilLabel = getPerfilCarteirinhaLabel(roleType, user?.perfilLabel || (student as any)?.perfilLabel);

  // 4. Resolve Data Inicio Treino
  const dataInicioTreino = student?.dataInicioTreino || user?.dataInicioTreino || '';

  // 5. Helper to check if turma string is fictitious or empty
  const isFictitiousTurma = (t?: string | null) => {
    if (!t) return true;
    const clean = t.trim().toLowerCase();
    return (
      clean === '' ||
      clean === 'turma principal' ||
      clean === 'turma vinculada' ||
      clean === 'sem turma' ||
      clean === 'turma' ||
      clean === 'principal' ||
      clean === 'nenhuma'
    );
  };

  // 6. Resolve Professor Field & Value
  let showProfessorField = false;
  let professorNome = '';

  if (isProfessor) {
    // PROFESSOR: NUNCA exibe campo Professor (ele é o próprio responsável)
    showProfessorField = false;
    professorNome = '';
  } else if (isInstrutor) {
    // INSTRUTOR: Sempre subordinado a PROFESSOR YURI CRUZ
    showProfessorField = true;
    professorNome = 'PROFESSOR YURI CRUZ';
  } else if (isAluno) {
    // ALUNO: Exibe o professor responsável vinculado
    showProfessorField = true;
    const rawProf =
      student?.professorResponsavelNome ||
      user?.professorResponsavelNome ||
      (student as any)?.professor ||
      (user as any)?.professor ||
      '';

    // Se não tiver nome explícito de professor, tenta achar via turma vinculada
    let resolvedProf = rawProf;
    if (!resolvedProf) {
      const studentTurmaId = student?.turmaId || (user as any)?.turmaId;
      const studentTurmaNome = student?.turma || (user as any)?.turma;
      if (studentTurmaId || studentTurmaNome) {
        const matchingTurma = turmas.find(
          (t) =>
            (studentTurmaId && String(t.id).trim() === String(studentTurmaId).trim()) ||
            (studentTurmaNome &&
              !isFictitiousTurma(studentTurmaNome) &&
              t.nome.trim().toLowerCase() === studentTurmaNome.trim().toLowerCase())
        );
        if (matchingTurma && matchingTurma.professorNome) {
          resolvedProf = matchingTurma.professorNome;
        }
      }
    }

    professorNome = formatProfessorDisplayName(resolvedProf, 'PROFESSOR YURI CRUZ').toUpperCase();
  } else {
    // Admin / Arbitro: sem campo professor
    showProfessorField = false;
    professorNome = '';
  }

  // 7. Resolve Turma Field & Value
  let showTurmaField = false;
  let turmaNome = '';
  let turmaId: string | undefined = undefined;

  // Prioridade máxima ainda maior, exclusiva do Administrador: texto totalmente livre
  const isAccountAdmin = isAdmin || isUserAdminAccount(user, student);
  const customTurmaText = isAccountAdmin
    ? String(user?.carteirinhaTurmaTextoPersonalizado || (student as any)?.carteirinhaTurmaTextoPersonalizado || '').trim()
    : '';
  const cargoTexto = isAccountAdmin
    ? String(user?.carteirinhaCargoTexto || (student as any)?.carteirinhaCargoTexto || '').trim()
    : '';
  const showCargoField = isAccountAdmin && Boolean(cargoTexto);

  // Prioridade Máxima: Turma Fixa para exibição na carteirinha
  const candidateTurmas = getPersonCandidateTurmas(user, student, turmas);
  const fixedTurmaId = String(student?.carteirinhaTurmaFixadaId || user?.carteirinhaTurmaFixadaId || '').trim();

  let hasFixedTurmaMatch = false;

  if (customTurmaText) {
    turmaNome = customTurmaText.toUpperCase();
    turmaId = undefined;
    showTurmaField = true;
  } else if (fixedTurmaId) {
    const match = candidateTurmas.find(
      (t) => String(t.id).trim() === fixedTurmaId || t.nome.trim().toUpperCase() === fixedTurmaId.toUpperCase()
    );
    if (match) {
      hasFixedTurmaMatch = true;
      turmaNome = match.nome.trim().toUpperCase();
      turmaId = String(match.id);
      showTurmaField = true;
    }
  }

  // Fallback caso não haja texto personalizado nem turma fixada válida: utiliza candidateTurmas (já devidamente sanitizadas e isoladas por perfil)
  if (!customTurmaText && !hasFixedTurmaMatch) {
    if ((isAluno || isProfessor || isInstrutor || isAdmin) && candidateTurmas.length > 0) {
      turmaNome = candidateTurmas.map((c) => c.nome.toUpperCase()).join(' / ');
      turmaId = String(candidateTurmas[0].id);
      showTurmaField = true;
    } else {
      showTurmaField = false;
      turmaNome = '';
    }
  }

  return {
    perfilLabel,
    roleType,
    isAluno,
    isProfessor,
    isInstrutor,
    isAdmin,
    showProfessorField,
    professorNome,
    showTurmaField,
    turmaNome,
    turmaId,
    carteirinhaTurmaFixadaId: fixedTurmaId || undefined,
    carteirinhaTurmaTextoPersonalizado: customTurmaText || undefined,
    carteirinhaCargoTexto: cargoTexto || undefined,
    cargoTexto: cargoTexto || undefined,
    showCargoField,
    isTurmaFixada: hasFixedTurmaMatch || Boolean(customTurmaText),
    dataInicioTreino,
  };
}

/**
 * Formata a data de início de treino para exibição na carteirinha no formato MM/AAAA.
 * Exemplo: '23/12/2006' -> '12/2006'
 * Trata graciosamente dados ausentes, nulos ou inválidos retornando '—'.
 */
export function formatPraticanteDesde(dataStr?: string | null): string {
  if (!dataStr) return '—';
  const s = String(dataStr).trim();
  if (!s || s === 'undefined' || s === 'null' || s === '—' || s === '-' || s.toLowerCase() === 'não inf.') {
    return '—';
  }

  // 1. DD/MM/YYYY ou D/M/YYYY
  const brMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (brMatch) {
    const mes = brMatch[2].padStart(2, '0');
    const ano = brMatch[3];
    return `${mes}/${ano}`;
  }

  // 2. MM/YYYY
  const mmYyyyMatch = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYyyyMatch) {
    const mes = mmYyyyMatch[1].padStart(2, '0');
    const ano = mmYyyyMatch[2];
    return `${mes}/${ano}`;
  }

  // 3. YYYY-MM-DD (ISO)
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const ano = isoMatch[1];
    const mes = isoMatch[2].padStart(2, '0');
    return `${mes}/${ano}`;
  }

  // 4. YYYY-MM
  const yyyyMmMatch = s.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMmMatch) {
    const ano = yyyyMmMatch[1];
    const mes = yyyyMmMatch[2].padStart(2, '0');
    return `${mes}/${ano}`;
  }

  // 5. Fallback com Date parsing seguro
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    const mes = String((s.includes('T') || s.includes('Z') ? d.getUTCMonth() : d.getMonth()) + 1).padStart(2, '0');
    const ano = s.includes('T') || s.includes('Z') ? d.getUTCFullYear() : d.getFullYear();
    if (ano >= 1950 && ano <= 2100) {
      return `${mes}/${ano}`;
    }
  }

  return '—';
}

/**
 * Inteligência de quebra e formatação responsiva de nomes de turmas para carteirinhas (UI e Impressão/PDF).
 * Garante a exibição do nome completo sem reticências (...), sem cortes, preservando palavras completas
 * e organizando blocos entre parênteses de forma esteticamente agradável e equilibrada.
 *
 * Regras:
 * - 1 linha: quando cabe confortavelmente (<= 18 caracteres ou sem quebras necessárias)
 * - 2 linhas: quebra natural por espaços, antes de parênteses '(' ou após delimitadores
 * - 3 linhas: suportado naturalmente para turmas longas sem estourar o layout
 * - Preserva palavras inteiras (sem hifens ou cortes no meio de palavras normais)
 * - Nunca oculta texto nem usa text-overflow: ellipsis
 */
export function formatCarteirinhaTurmaLines(turmaNome?: string | null, maxLineChars = 20): string[] {
  if (!turmaNome || typeof turmaNome !== 'string') {
    return ['—'];
  }

  const clean = turmaNome.trim().replace(/\s+/g, ' ');
  if (!clean) {
    return ['—'];
  }

  // 1. Se couber confortavelmente em 1 linha (até 18 caracteres), mantém em uma única linha
  if (clean.length <= 18) {
    return [clean];
  }

  // Função auxiliar para quebrar palavras respeitando limites de caracteres
  const wrapByWords = (text: string, targetMax = maxLineChars): string[] => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (trimmed.length <= targetMax) return [trimmed];

    const words = trimmed.split(/\s+/);
    if (words.length <= 1) return [trimmed];

    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      if (!currentLine) {
        currentLine = word;
      } else if (currentLine.length + 1 + word.length <= targetMax) {
        currentLine += ' ' + word;
      } else {
        lines.push(currentLine);
        currentLine = word;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }

    return lines;
  };

  // 2. Tratamento Inteligente de Parênteses:
  // Exemplo clássico: "TURMA INFANTIL ( A PARTIR 3 A )" -> "TURMA INFANTIL" / "( A PARTIR 3 A )"
  // Prioriza quebrar ANTES do '(' para que a abertura fique organizada na nova linha sem parêntese órfão.
  const parenIdx = clean.indexOf('(');
  if (parenIdx > 0) {
    const mainPart = clean.slice(0, parenIdx).trim();
    const parenAndRest = clean.slice(parenIdx).trim();

    if (mainPart && parenAndRest) {
      // Se tiver texto depois do fechamento do parêntese, por exemplo "TURMA A (KIDS) MANHÃ"
      const closeIdx = parenAndRest.indexOf(')');
      let parenPart = parenAndRest;
      let afterPart = '';
      if (closeIdx > 0 && closeIdx < parenAndRest.length - 1) {
        parenPart = parenAndRest.slice(0, closeIdx + 1).trim();
        afterPart = parenAndRest.slice(closeIdx + 1).trim();
      }

      const mainLines = mainPart.length <= maxLineChars ? [mainPart] : wrapByWords(mainPart, maxLineChars);
      const parenLines = parenPart.length <= maxLineChars + 2 ? [parenPart] : wrapByWords(parenPart, maxLineChars);
      const afterLines = afterPart ? (afterPart.length <= maxLineChars ? [afterPart] : wrapByWords(afterPart, maxLineChars)) : [];

      return [...mainLines, ...parenLines, ...afterLines];
    }
  }

  // 3. Tratamento de Turmas Múltiplas com Barra Separadora: "Jiu-Jitsu Manhã / Jiu-Jitsu Noite"
  if (clean.includes(' / ') || (clean.includes('/') && !clean.includes('http'))) {
    const parts = clean.split(/\s*\/\s*/).filter(Boolean);
    if (parts.length > 1) {
      const lines: string[] = [];
      parts.forEach((p, idx) => {
        const prefix = idx > 0 ? '/ ' : '';
        const wrapped = wrapByWords(prefix + p, maxLineChars);
        lines.push(...wrapped);
      });
      return lines;
    }
  }

  // 4. Tratamento de Delimitador Hífen Espaçado: "JIU-JITSU MANHÃ - INICIANTES"
  if (clean.includes(' - ')) {
    const parts = clean.split(/\s+-\s+/).filter(Boolean);
    if (parts.length > 1) {
      const lines: string[] = [];
      parts.forEach((p, idx) => {
        const prefix = idx > 0 ? '- ' : '';
        const wrapped = wrapByWords(prefix + p, maxLineChars);
        lines.push(...wrapped);
      });
      return lines;
    }
  }

  // 5. Quebra natural por palavras para nomes longos sem delimitadores especiais
  return wrapByWords(clean, maxLineChars);
}

/**
 * Detects if a given user/student account is an administrator account (e.g. Yuri Cruz / Admin).
 */
export function isUserAdminAccount(user?: User | null, student?: Student | null): boolean {
  if (user) {
    if (user.tipo === 'admin' || (user.tipo as string) === 'administrador') return true;
    const n = (user.nome || '').toLowerCase();
    if (n.includes('yuri cruz') || n.includes('uri cruz') || n.includes('administrador') || (user.email || '').toLowerCase().includes('admin')) {
      return true;
    }
    const email = (user.email || '').toLowerCase().trim();
    if (['admin@admin.com', 'uricruz@gmail.com', 'smerelatorios@gmail.com', 'acbjj@acbjj.com.br', 'arenadocompetidorpro@gmail.com'].includes(email)) {
      return true;
    }
    const perfil = (user.perfilLabel || (user as any).funcao || '').toLowerCase();
    if (perfil.includes('admin') || perfil.includes('gestor')) return true;
  }
  if (student) {
    if ((student as any).tipo === 'admin' || (student as any).tipo === 'administrador') return true;
    const n = (student.nome || '').toLowerCase();
    if (n.includes('yuri cruz') || n.includes('uri cruz') || n.includes('administrador')) return true;
  }
  return false;
}

/**
 * Checks whether the Gold Edition carteirinha is active for any person (user, student or admin).
 * Reads from credential.rawCarteirinha?.versaoEspecialAtiva, isGoldEdition, or localStorage fallback.
 */
export function isCarteirinhaGoldActive(
  user?: User | null,
  student?: Student | null,
  credentialParam?: CarteirinhaCredential | null
): boolean {
  if (credentialParam?.rawCarteirinha) {
    if (
      credentialParam.rawCarteirinha.versaoEspecialAtiva === true ||
      credentialParam.rawCarteirinha.isGoldEdition === true
    ) {
      return true;
    }
    if (
      credentialParam.rawCarteirinha.versaoEspecialAtiva === false ||
      credentialParam.rawCarteirinha.isGoldEdition === false
    ) {
      return false;
    }
  }

  const entityType: 'user' | 'student' = student ? 'student' : 'user';
  const entityId = String(student?.id || user?.id || '');
  if (entityId) {
    const cred = credentialParam || getUserCredential(entityType, entityId, user, student);
    if (cred?.rawCarteirinha) {
      if (cred.rawCarteirinha.versaoEspecialAtiva === true || cred.rawCarteirinha.isGoldEdition === true) {
        return true;
      }
      if (cred.rawCarteirinha.versaoEspecialAtiva === false || cred.rawCarteirinha.isGoldEdition === false) {
        return false;
      }
    }
  }

  // Fallback for Admin account if previously saved in localStorage
  if (isUserAdminAccount(user, student)) {
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('arena_carteirinha_admin_gold_active');
        if (stored === 'true') return true;
        if (stored === 'false') return false;
      }
    } catch (_) {}
  }

  return false;
}

/**
 * Backward compatibility wrapper for isCarteirinhaGoldActive
 */
export function isAdminCarteirinhaGoldActive(
  user?: User | null,
  student?: Student | null,
  credentialParam?: CarteirinhaCredential | null
): boolean {
  return isCarteirinhaGoldActive(user, student, credentialParam);
}

/**
 * Toggles or sets the Gold Edition carteirinha state for any person (user or student).
 * Supports call signatures:
 *  - (active: boolean, user?: User | null, student?: Student | null, credentialParam?: CarteirinhaCredential | null)
 *  - (user: User | null, student: Student | null, active: boolean)
 * Persists the state into CarteirinhaCredential.rawCarteirinha, local credential map, and Cloud SQL.
 */
export async function setCarteirinhaGoldActive(
  param1: boolean | User | null | undefined,
  param2?: User | Student | boolean | null,
  param3?: Student | boolean | null,
  param4?: CarteirinhaCredential | null
): Promise<CarteirinhaCredential> {
  let active = false;
  let user: User | null = null;
  let student: Student | null = null;
  let credentialParam: CarteirinhaCredential | null = null;

  if (typeof param1 === 'boolean') {
    active = param1;
    user = (param2 && typeof param2 === 'object' && !('matricula' in param2) ? (param2 as User) : null);
    student = (param3 && typeof param3 === 'object'
      ? (param3 as Student)
      : (param2 && typeof param2 === 'object' && ('matricula' in param2) ? (param2 as Student) : null));
    credentialParam = param4 || null;
  } else if (typeof param3 === 'boolean') {
    active = param3;
    user = (param1 && typeof param1 === 'object' ? (param1 as User) : null);
    student = (param2 && typeof param2 === 'object' ? (param2 as Student) : null);
    credentialParam = param4 || null;
  } else if (typeof param2 === 'boolean') {
    active = param2;
    user = (param1 && typeof param1 === 'object' ? (param1 as User) : null);
    student = (param3 && typeof param3 === 'object' ? (param3 as Student) : null);
    credentialParam = param4 || null;
  } else {
    active = Boolean(param1);
  }

  // Fallback to master admin profile if neither user nor student provided
  if (!user && !student && !credentialParam) {
    user = {
      id: 1,
      nome: 'PROFESSOR YURI CRUZ',
      email: 'admin@arenadocompetidor.com.br',
      tipo: 'admin',
      aprovado: true,
      senha: '',
    } as User;
  }

  const entityType: 'user' | 'student' = student ? 'student' : (credentialParam?.entityType || 'user');
  const entityId = String(student?.id || user?.id || credentialParam?.entityId || '1');
  const cred = credentialParam || getUserCredential(entityType, entityId, user, student);

  const updatedRaw = {
    ...(cred.rawCarteirinha || {}),
    versaoEspecialAtiva: active,
    isGoldEdition: active,
  };

  const updatedCred: CarteirinhaCredential = {
    ...cred,
    rawCarteirinha: updatedRaw,
    updatedAt: new Date().toISOString(),
  };

  const key = `${entityType}-${entityId}`;
  const credMap = getCarteirinhaCredentialsMap();
  credMap[key] = updatedCred;
  saveCarteirinhaCredentialsMap(credMap);

  try {
    if (typeof window !== 'undefined') {
      if (isUserAdminAccount(user, student)) {
        localStorage.setItem('arena_carteirinha_admin_gold_active', active ? 'true' : 'false');
      }
      window.dispatchEvent(new Event('arena_carteirinha_credentials_updated'));
      window.dispatchEvent(new Event('arena_carteirinha_config_updated'));
    }
  } catch (_) {}

  // Sync to Cloud SQL in background if online
  try {
    saveSingleCredentialCloudSQL(updatedCred);
  } catch (err) {
    console.warn('Erro ao sincronizar credencial gold com CloudSQL:', err);
  }

  return updatedCred;
}

/**
 * Backward compatibility wrapper for setCarteirinhaGoldActive
 */
export async function setAdminCarteirinhaGoldActive(
  param1: boolean | User | null | undefined,
  param2?: User | Student | boolean | null,
  param3?: Student | boolean | null
): Promise<CarteirinhaCredential> {
  return setCarteirinhaGoldActive(param1, param2, param3);
}


