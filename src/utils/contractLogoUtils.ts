export interface ContractLogoConfig {
  imageUrl?: string;
  showBox: boolean;
  boxColor: string;
  alignment?: 'center' | 'left' | 'right';
  sizePreset?: 'small' | 'medium' | 'large' | 'banner';
}

export const DEFAULT_CONTRACT_LOGO_CONFIG: ContractLogoConfig = {
  imageUrl: '',
  showBox: false,
  boxColor: '#ea580c',
  alignment: 'center',
  sizePreset: 'medium',
};

const STORAGE_KEY_LOGO_CONFIG = 'arena_contract_logo_config';

let inMemoryLogoConfig: ContractLogoConfig | null = null;
let inFlightFetchPromise: Promise<ContractLogoConfig> | null = null;

export function getContractLogoConfig(): ContractLogoConfig {
  if (inMemoryLogoConfig) {
    return { ...inMemoryLogoConfig };
  }
  try {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_LOGO_CONFIG) : null;
    if (saved) {
      const parsed = JSON.parse(saved);
      const config: ContractLogoConfig = {
        ...DEFAULT_CONTRACT_LOGO_CONFIG,
        ...parsed,
        alignment: parsed.alignment || 'center',
        sizePreset: parsed.sizePreset || 'medium',
      };
      inMemoryLogoConfig = config;
      return { ...config };
    }
  } catch (e) {
    console.error('Erro ao ler arena_contract_logo_config do localStorage:', e);
  }
  return { ...DEFAULT_CONTRACT_LOGO_CONFIG };
}

export function setInMemoryLogoConfig(config: ContractLogoConfig): void {
  const sanitized: ContractLogoConfig = {
    ...DEFAULT_CONTRACT_LOGO_CONFIG,
    ...config,
    alignment: config.alignment || 'center',
    sizePreset: config.sizePreset || 'medium',
  };
  inMemoryLogoConfig = sanitized;
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_LOGO_CONFIG, JSON.stringify(sanitized));
      window.dispatchEvent(new Event('arena_contract_logo_updated'));
    }
  } catch (e) {
    // ignore quota
  }
}

export async function fetchRemoteContractLogoConfig(): Promise<ContractLogoConfig> {
  // 1. Configuração já disponível em memória no frontend
  if (inMemoryLogoConfig && (inMemoryLogoConfig.imageUrl || inMemoryLogoConfig.showBox)) {
    return { ...inMemoryLogoConfig };
  }

  // 2. localStorage quando existente
  const localConfig = getContractLogoConfig();
  if (localConfig && (localConfig.imageUrl || localConfig.showBox)) {
    inMemoryLogoConfig = localConfig;
    return { ...localConfig };
  }

  if (inFlightFetchPromise) {
    return inFlightFetchPromise;
  }

  // 3. Endpoint específico e leve (/api/contract-logo) — NUNCA /api/data
  inFlightFetchPromise = (async () => {
    try {
      const res = await fetch('/api/contract-logo');
      if (res.ok) {
        const data = await res.json();
        if (data && data.success && data.config) {
          const raw = data.config;
          const remoteConfig: ContractLogoConfig = {
            ...DEFAULT_CONTRACT_LOGO_CONFIG,
            ...raw,
            alignment: raw.alignment || 'center',
            sizePreset: raw.sizePreset || 'medium',
          };
          inMemoryLogoConfig = remoteConfig;
          try {
            if (typeof window !== 'undefined') {
              localStorage.setItem(STORAGE_KEY_LOGO_CONFIG, JSON.stringify(remoteConfig));
              window.dispatchEvent(new Event('arena_contract_logo_updated'));
            }
          } catch (e) {
            // ignore quota
          }
          return remoteConfig;
        }
      }
    } catch (e) {
      console.warn('Notice fetching remote arena_contract_logo_config:', e);
    }
    return getContractLogoConfig();
  })().finally(() => {
    inFlightFetchPromise = null;
  });

  return inFlightFetchPromise;
}

export async function saveContractLogoConfig(config: ContractLogoConfig): Promise<{ success: boolean; error?: string }> {
  try {
    const sanitizedConfig: ContractLogoConfig = {
      ...DEFAULT_CONTRACT_LOGO_CONFIG,
      ...config,
      alignment: config.alignment || 'center',
      sizePreset: config.sizePreset || 'medium',
    };

    inMemoryLogoConfig = sanitizedConfig;

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY_LOGO_CONFIG, JSON.stringify(sanitizedConfig));
      }
    } catch (storageErr) {
      console.warn('Quota exceeded ao salvar no localStorage arena_contract_logo_config. Executando limpeza preventiva...', storageErr);
      try {
        const disposableKeys = ['arena_temp_cache', 'arena_audit_logs_cache', 'arena_backup_history_temp'];
        disposableKeys.forEach((k) => localStorage.removeItem(k));
        localStorage.setItem(STORAGE_KEY_LOGO_CONFIG, JSON.stringify(sanitizedConfig));
      } catch (retryErr) {
        console.warn('Persistência local ignorada por limite de cota; sincronizando diretamente com servidor.', retryErr);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('arena_contract_logo_updated'));
      window.dispatchEvent(new Event('storage'));
    }

    const res = await fetch('/api/update-state', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        key: STORAGE_KEY_LOGO_CONFIG,
        data: sanitizedConfig,
      }),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Erro HTTP ${res.status} ao salvar no servidor`);
    }

    const resData = await res.json().catch(() => ({ success: true }));
    if (resData && resData.success === false) {
      throw new Error(resData.error || 'Falha ao sincronizar com o banco de dados');
    }

    return { success: true };
  } catch (e: any) {
    console.error('Erro ao salvar arena_contract_logo_config:', e);
    return { success: false, error: e?.message || 'Erro de comunicação ao salvar configuração' };
  }
}
