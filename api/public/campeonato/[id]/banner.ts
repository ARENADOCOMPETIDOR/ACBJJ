import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db } from '../../../_lib/db.js';
import * as schema from '../../../_lib/schema.js';
import { eq } from 'drizzle-orm';
import { findChampionshipByUrlKey } from '../../../_lib/championship-slug.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const champId = String(req.query.id || '').trim();
    if (!champId) return res.status(400).send('ID do campeonato não fornecido');

    // Aceita o ID interno legado ou o slug público legível.
    let records: any[] = await db
      .select()
      .from(schema.campeonatos)
      .where(eq(schema.campeonatos.id, champId))
      .limit(1);

    if (records.length === 0) {
      records = await db.select().from(schema.campeonatos);
    }

    const c: any = findChampionshipByUrlKey(champId, records);
    if (!c) return res.status(404).send('Campeonato não encontrado');
    const raw = c.rawCampeonato || {};
    const rawBanner = c.bannerUrl || raw.banner || raw.bannerUrl || raw.imagem;
    if (!rawBanner || typeof rawBanner !== 'string' || !rawBanner.trim()) {
      return res.status(404).send('Banner não cadastrado para este campeonato');
    }

    const trimmed = rawBanner.trim();
    if (trimmed.startsWith('data:')) {
      const match = trimmed.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return res.status(415).send('Formato de banner inválido');
      const mimeType = match[1] || 'image/jpeg';
      const buffer = Buffer.from(match[2], 'base64');
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Length', buffer.length);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.status(200).end(buffer);
    }

    if (/^https?:\/\//i.test(trimmed)) {
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.redirect(302, trimmed);
    }

    if (trimmed.startsWith('/')) {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
      const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.redirect(302, proto + '://' + host + trimmed);
    }

    return res.status(404).send('Formato de banner inválido');
  } catch (err: any) {
    console.error('[Championship Banner Function] Error:', err);
    return res.status(500).send('Erro ao processar banner');
  }
}