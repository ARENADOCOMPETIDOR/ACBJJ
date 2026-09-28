import { Request, Response } from 'express';
import { buildServerCountdownPayload } from './absence-countdown-service.js';

/**
 * Endpoint Snapshot: GET /api/absence/deadline-status?dates=2026-09-22,2026-09-23
 * Retorna os tempos oficiais sincronizados com o relógio do servidor em formato JSON.
 */
export async function handleAbsenceDeadlineStatus(req: Request, res: Response) {
  try {
    const isTimeOnly =
      req.query.timeOnly === '1' ||
      req.query.timeOnly === 'true' ||
      req.query.clock === '1' ||
      req.query.clock === 'true';

    if (isTimeOnly) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.status(200).json({
        success: true,
        serverTimeMs: Date.now(),
      });
    }

    const rawDates = req.query.dates || req.query.date || req.query.d;
    let datesList: string[] = [];

    if (typeof rawDates === 'string') {
      datesList = rawDates.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (Array.isArray(rawDates)) {
      datesList = rawDates.map(String).map((s) => s.trim()).filter(Boolean);
    }

    if (datesList.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Nenhuma data fornecida. Use ?dates=YYYY-MM-DD ou ?date=YYYY-MM-DD',
      });
    }

    const payload = buildServerCountdownPayload(datesList, Date.now());

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.status(200).json({
      success: true,
      ...payload,
    });
  } catch (err: any) {
    console.error('[Absence Countdown Status Error]:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro interno ao calcular status de prazo de falta',
      details: err?.message || String(err),
    });
  }
}

/**
 * Endpoint Streaming SSE: GET /api/absence/countdown-stream?dates=2026-09-22,2026-09-23
 * Empurra via Server-Sent Events (SSE) a contagem regressiva em tempo real (1 evento por segundo)
 * calculada na CPU do servidor Node.js do AI Studio, sem tocar no banco Neon.
 */
export async function handleAbsenceCountdownStream(req: Request, res: Response) {
  try {
    const rawDates = req.query.dates || req.query.date || req.query.d;
    let datesList: string[] = [];

    if (typeof rawDates === 'string') {
      datesList = rawDates.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (Array.isArray(rawDates)) {
      datesList = rawDates.map(String).map((s) => s.trim()).filter(Boolean);
    }

    if (datesList.length === 0) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(400).json({
        success: false,
        error: 'Nenhuma data fornecida para streaming. Use ?dates=YYYY-MM-DD',
      });
    }

    // Configuração do fluxo SSE
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Enviar evento inicial
    const initialPayload = buildServerCountdownPayload(datesList, Date.now());
    res.write(`data: ${JSON.stringify(initialPayload)}\n\n`);

    // Intervalo de 1 segundo mantido na memória do Node.js
    const timer = setInterval(() => {
      try {
        const payload = buildServerCountdownPayload(datesList, Date.now());
        res.write(`data: ${JSON.stringify(payload)}\n\n`);

        // Se todas as faltas já expiraram, encerra o stream suavemente após notificar
        if (payload.items.length > 0 && payload.items.every((i) => i.isExpired)) {
          clearInterval(timer);
          res.end();
        }
      } catch (e) {
        clearInterval(timer);
      }
    }, 1000);

    // Limpeza garantida quando o cliente desconectar (ex.: fechar modal ou aba)
    req.on('close', () => {
      clearInterval(timer);
    });

    req.on('end', () => {
      clearInterval(timer);
    });
  } catch (err: any) {
    console.error('[Absence Countdown Stream Error]:', err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: err?.message || String(err) });
    }
  }
}
