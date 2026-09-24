import type { VercelRequest, VercelResponse } from '@vercel/node';
import { buildServerCountdownPayload } from './_lib/absence-countdown-service.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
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
    console.error('[Absence Deadline Serverless Handler Error]:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro interno ao calcular status de prazo de falta',
      details: err?.message || String(err),
    });
  }
}
