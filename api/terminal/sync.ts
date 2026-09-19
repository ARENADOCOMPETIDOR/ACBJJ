import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, isDatabaseUrlConfigured } from '../_lib/db.js';
import * as schema from '../_lib/schema.js';
import { eq, gte, like } from 'drizzle-orm';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(200).json({ updated: false, timestamp: new Date().toISOString() });
    }

    const sinceParam = (req.query?.since as string) || '';
    let sinceDate: Date | null = null;
    if (sinceParam) {
      const parsed = isNaN(Number(sinceParam)) ? new Date(sinceParam) : new Date(Number(sinceParam));
      if (!isNaN(parsed.getTime())) {
        sinceDate = parsed;
      }
    }

    // Determine today's date in America/Sao_Paulo (YYYY-MM-DD)
    const todayStr = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()).split('/').reverse().join('-');

    if (sinceDate) {
      // Check if any checkin or presenca happened since `sinceDate`
      const [recentCheckins, recentPresencas] = await Promise.all([
        db.select({ id: schema.checkins.id })
          .from(schema.checkins)
          .where(gte(schema.checkins.createdAt, sinceDate))
          .limit(1)
          .catch(() => []),
        db.select({ id: schema.presencas.id })
          .from(schema.presencas)
          .where(gte(schema.presencas.createdAt, sinceDate))
          .limit(1)
          .catch(() => []),
      ]);

      if (recentCheckins.length === 0 && recentPresencas.length === 0) {
        // No updates! Return minimal 45-byte payload
        return res.status(200).json({
          updated: false,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // If no since was supplied or changes detected, fetch today's items
    const [todayCheckins, todayPresencas] = await Promise.all([
      db.select()
        .from(schema.checkins)
        .where(like(schema.checkins.dataHora, `${todayStr}%`))
        .catch(() => []),
      db.select({
        id: schema.presencas.id,
        userId: schema.presencas.userId,
        uid: schema.presencas.uid,
        alunoId: schema.presencas.alunoId,
        nome: schema.presencas.nome,
        tipo: schema.presencas.tipo,
        carteirinhaCode: schema.presencas.carteirinhaCode,
        data: schema.presencas.data,
        horario: schema.presencas.horario,
        timestamp: schema.presencas.timestamp,
        origem: schema.presencas.origem,
        status: schema.presencas.status,
        faixaCargo: schema.presencas.faixaCargo,
        turma: schema.presencas.turma,
      })
        .from(schema.presencas)
        .where(eq(schema.presencas.data, todayStr))
        .limit(150)
        .catch(() => []),
    ]);

    const checkinsPendentes: any[] = [];
    const checkinsConfirmados: any[] = [];
    const professorCheckins: any[] = [];

    for (const c of todayCheckins) {
      const raw = (c.rawCheckin as any) || c;
      const isProf = c.tipoCheckin === 'professor' || c.tipoCheckin === 'instrutor' || c.status === 'professor';
      if (isProf) {
        professorCheckins.push({ ...raw, ...c });
      } else if (c.status === 'pendente') {
        checkinsPendentes.push({ ...raw, ...c });
      } else if (c.status === 'confirmado') {
        checkinsConfirmados.push({ ...raw, ...c });
      }
    }

    return res.status(200).json({
      updated: true,
      timestamp: new Date().toISOString(),
      checkinsPendentes,
      checkinsConfirmados,
      professorCheckins,
      presencas: todayPresencas,
    });
  } catch (err: any) {
    console.error('[Terminal Sync] Error:', err);
    return res.status(500).json({ error: 'Failed to sync terminal', details: err?.message || String(err) });
  }
}
