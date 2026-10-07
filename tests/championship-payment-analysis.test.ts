import { describe, expect, it } from 'vitest';
import {
  CHAMPIONSHIP_PAYMENT_ANALYSIS_WINDOW_MS,
  calculatePaymentAnalysisExpiry,
  getPaymentAnalysisRemainingMs,
  isPaymentAnalysisExpired,
  normalizePaymentIntentMethod,
  PAYMENT_ANALYSIS_STATUS,
  PAYMENT_PENDING_STATUS,
  PAYMENT_CONFIRMED_STATUS,
} from '../api/_lib/championship-payment-analysis-service';

describe('championship payment analysis window', () => {
  it('uses exactly 24 hours for each analysis window', () => {
    const startedAt = Date.parse('2026-10-06T21:00:00.000Z');
    expect(calculatePaymentAnalysisExpiry(startedAt)).toBe(
      startedAt + CHAMPIONSHIP_PAYMENT_ANALYSIS_WINDOW_MS
    );
    expect(CHAMPIONSHIP_PAYMENT_ANALYSIS_WINDOW_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('counts down from the stored server deadline without local-calendar assumptions', () => {
    const startedAt = Date.parse('2026-10-06T21:00:00.000Z');
    const expiresAt = calculatePaymentAnalysisExpiry(startedAt);
    expect(getPaymentAnalysisRemainingMs(expiresAt, startedAt)).toBe(CHAMPIONSHIP_PAYMENT_ANALYSIS_WINDOW_MS);
    expect(getPaymentAnalysisRemainingMs(expiresAt, expiresAt - 1000)).toBe(1000);
    expect(getPaymentAnalysisRemainingMs(expiresAt, expiresAt)).toBe(0);
  });

  it('marks the deadline expired exactly at or after the deadline', () => {
    const expiresAt = Date.parse('2026-10-07T21:00:00.000Z');
    expect(isPaymentAnalysisExpired(expiresAt, expiresAt - 1)).toBe(false);
    expect(isPaymentAnalysisExpired(expiresAt, expiresAt)).toBe(true);
    expect(isPaymentAnalysisExpired(expiresAt, expiresAt + 1)).toBe(true);
  });

  it('accepts only the supported athlete payment actions', () => {
    expect(normalizePaymentIntentMethod('chave_pix')).toBe('chave_pix');
    expect(normalizePaymentIntentMethod('copia_e_cola')).toBe('copia_e_cola');
    expect(normalizePaymentIntentMethod('qr_code')).toBe('qr_code');
    expect(normalizePaymentIntentMethod('confirmacao_manual')).toBe('confirmacao_manual');
    expect(normalizePaymentIntentMethod('boleto')).toBeNull();
  });

  it('keeps payment statuses explicit', () => {
    expect(PAYMENT_PENDING_STATUS).toBe('Pendente de Pagamento');
    expect(PAYMENT_ANALYSIS_STATUS).toBe('Em Análise');
    expect(PAYMENT_CONFIRMED_STATUS).toBe('Pagamento Confirmado');
  });
});
