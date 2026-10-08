import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db } from '../../_lib/db.js';
import * as schema from '../../_lib/schema.js';
import { eq } from 'drizzle-orm';
import { findChampionshipByUrlKey } from '../../_lib/championship-slug.js';

function getMimeFromDataUrl(value: string): string {
  return value.match(/^data:([^;,]+)/)?.[1] || 'image/jpeg';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const urlKey = String(req.query.id || '').trim();
    if (!urlKey) return res.status(400).send('Identificador do campeonato não fornecido');

    let records: any[] = await db
      .select()
      .from(schema.campeonatos)
      .where(eq(schema.campeonatos.id, urlKey))
      .limit(1);

    if (records.length === 0) {
      records = await db.select().from(schema.campeonatos);
    }

    const championship: any = findChampionshipByUrlKey(urlKey, records);
    if (!championship) return res.status(404).send('Campeonato não encontrado');

    const raw = championship.rawCampeonato || {};
    const rawBanner = championship.bannerUrl || raw.banner || raw.bannerUrl || raw.imagem;
    // Sempre devolvemos uma imagem pública. Se o campeonato ainda não tiver
    // banner, usamos o fallback oficial da Arena em vez de deixar o og:image quebrado.
    const banner = typeof rawBanner === 'string' ? rawBanner.trim() : '';
    if (!banner) {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
      const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
      return res.redirect(302, proto + '://' + host + '/jiujitsu.png');
    }

    if (banner.startsWith('data:')) {
      const match = banner.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return res.status(415).send('Formato de banner inválido');

      const mimeType = getMimeFromDataUrl(banner);
      const buffer = Buffer.from(match[2], 'base64');
      if (!buffer.length) return res.status(415).send('Banner vazio');

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.status(200).end(buffer);
    }

    if (/^https?:\/\//i.test(banner)) {
      // Fazemos proxy da imagem externa para que WhatsApp/Meta receba uma
      // resposta de imagem direta, sem depender de seguir um 302 externo.
      const upstream = await fetch(banner, { redirect: 'follow' });
      if (!upstream.ok || !upstream.body) {
        console.warn('[Championship OG Image] Banner externo indisponível:', upstream.status, banner);
        const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
        const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
        return res.redirect(302, proto + '://' + host + '/jiujitsu.png');
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.toLowerCase().startsWith('image/')) {
        return res.status(415).send('A origem do banner não retornou uma imagem');
      }
      const buffer = Buffer.from(await upstream.arrayBuffer());
      if (!buffer.length) return res.status(415).send('Banner externo vazio');
      res.setHeader('Content-Type', contentType.split(';')[0]);
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.status(200).end(buffer);
    }

    if (banner.startsWith('/')) {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
      const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
      return res.redirect(302, proto + '://' + host + banner);
    }

    return res.status(404).send('Formato de banner inválido');
  } catch (err: any) {
    console.error('[Championship OG Image] Error:', err);
    return res.status(500).send('Erro ao processar banner do campeonato');
  }
}
