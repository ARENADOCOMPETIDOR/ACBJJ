export interface ContractLogoConfig {
  imageUrl?: string;
  showBox: boolean;
  boxColor: string;
}

export const DEFAULT_CONTRACT_LOGO_CONFIG: ContractLogoConfig = {
  imageUrl: '',
  showBox: true,
  boxColor: '#ea580c',
};

const STORAGE_KEY_LOGO_CONFIG = 'arena_contract_logo_config';

export function getContractLogoConfig(): ContractLogoConfig {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_LOGO_CONFIG);
    if (saved) {
      return { ...DEFAULT_CONTRACT_LOGO_CONFIG, ...JSON.parse(saved) };
    }
  } catch (e) {
    console.error('Erro ao ler arena_contract_logo_config:', e);
  }
  return DEFAULT_CONTRACT_LOGO_CONFIG;
}

export async function saveContractLogoConfig(config: ContractLogoConfig): Promise<{ success: boolean; error?: string }> {
  try {
    localStorage.setItem(STORAGE_KEY_LOGO_CONFIG, JSON.stringify(config));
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
        data: config,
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
