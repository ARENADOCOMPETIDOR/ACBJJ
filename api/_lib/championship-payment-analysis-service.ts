/**
 * Regras canônicas da janela de verificação de pagamento de inscrições.
 *
 * O servidor é a autoridade para início/expiração da janela.
 * A interface usa o relógio de servidor compartilhado para exibir a contagem.
 */

export const CHAMPIONSHIP_PAYMENT_ANALYSIS_WINDOW_MS = 24 * 60 * 60 * 1000;

export type ChampionshipPaymentIntentMethod =
  | 'chave_pix'
  | 'copia_e_cola'
  | 'qr_code'
  | 'confirmacao_manual';

export const PAYMENT_ANALYSIS_STATUS = 'Em Análise';
export const PAYMENT_PENDING_STATUS = 'Pendente de Pagamento';
export const PAYMENT_CONFIRMED_STATUS = 'Pagamento Confirmado';

export function normalizePaymentIntentMethod(value: unknown): ChampionshipPaymentIntentMethod | null {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (
    normalized === 'chave_pix' ||
    normalized === 'copia_e_cola' ||
    normalized === 'qr_code' ||
    normalized === 'confirmacao_manual'
  ) {
    return normalized;
  }
  return null;
}

export function calculatePaymentAnalysisExpiry(startedAtMs: number): number {
  return startedAtMs + CHAMPIONSHIP_PAYMENT_ANALYSIS_WINDOW_MS;
}

export function isPaymentAnalysisExpired(expiresAtMs: number | null | undefined, nowMs: number = Date.now()): boolean {
  return typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs) && expiresAtMs <= nowMs;
}

export function getPaymentAnalysisRemainingMs(
  expiresAtMs: number | null | undefined,
  nowMs: number = Date.now()
): number {
  if (typeof expiresAtMs !== 'number' || !Number.isFinite(expiresAtMs)) return 0;
  return Math.max(0, expiresAtMs - nowMs);
}
