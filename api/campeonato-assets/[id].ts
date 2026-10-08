import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db } from '../_lib/db.js';
import * as schema from '../_lib/schema.js';
import { eq } from 'drizzle-orm';
import { findChampionshipByUrlKey, resolveChampionshipBanner } from '../_lib/championship-slug.js';

function getMimeFromDataUrl(value: string): string {
  return value.match(/^data:([^;,]+)/)?.[1] || 'image/jpeg';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const urlKey = String(req.query?.id || (req as any).params?.id || '').trim();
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

    // Validação de isolamento do Shield contra vazamento entre campeonatos
    try {
      const { validateNoChampionshipLeakage } = await import('../_lib/championship-share-shield.js');
      validateNoChampionshipLeakage({
        requestedKey: urlKey,
        resolvedChamp: championship,
        allChamps: records,
      });
    } catch (shieldErr) {
      console.warn('[Championship Assets] Shield audit notice:', shieldErr);
    }

    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
    const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
    const baseUrl = `${proto}://${host}`;

    // Resolução canônica de alta fidelidade
    const banner = resolveChampionshipBanner(championship);
    if (!banner) {
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
      return res.redirect(302, `${baseUrl}/jiujitsu.png`);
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

      if (req.method === 'HEAD') {
        return res.status(200).end();
      }

      return res.status(200).end(buffer);
    }

    if (/^https?:\/\//i.test(banner)) {
      // Fazemos proxy da imagem externa para que WhatsApp/Meta receba uma
      // resposta de imagem direta e rápida (HTTP 200), sem depender de redirecionamento
      try {
        const upstream = await fetch(banner, { redirect: 'follow' });
        if (upstream.ok && upstream.body) {
          const contentType = upstream.headers.get('content-type') || 'image/jpeg';
          const buffer = Buffer.from(await upstream.arrayBuffer());
          res.setHeader('Content-Type', contentType.split(';')[0]);
          res.setHeader('Content-Length', String(buffer.length));
          res.setHeader('Content-Disposition', 'inline');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');

          if (req.method === 'HEAD') {
            return res.status(200).end();
          }

          return res.status(200).end(buffer);
        }
      } catch (upstreamErr) {
        console.warn('[Championship OG Image] Erro no proxy de banner externo:', upstreamErr);
      }

      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.redirect(302, banner);
    }

    if (banner.startsWith('/')) {
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
      return res.redirect(302, `${baseUrl}${banner}`);
    }

    return res.status(404).send('Formato de banner inválido');
  } catch (err: any) {
    console.error('[Championship OG Image] Error:', err);
    return res.status(500).send('Erro ao processar banner do campeonato');
  }
}
