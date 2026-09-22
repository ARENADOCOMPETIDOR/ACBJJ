import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { db, ensureSchema, isDatabaseUrlConfigured } from './_lib/db.js';
import * as schema from './_lib/schema.js';
import { eq } from 'drizzle-orm';

export const DEFAULT_CONTRACT_LOGO_CONFIG = {
  imageUrl: '',
  showBox: false,
  boxColor: '#ea580c',
  alignment: 'center',
  sizePreset: 'medium',
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, If-None-Match, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const isImageRequest = req.query.image === 'true' || req.query.image === '1' || req.url?.includes('/contract-logo/image');

  if (!isDatabaseUrlConfigured) {
    if (isImageRequest) {
      return res.status(404).end();
    }
    return res.status(200).json({ success: true, config: DEFAULT_CONTRACT_LOGO_CONFIG });
  }

  try {
    await ensureSchema();
    const rows = await db
      .select({
        value: schema.systemConfigs.value,
        updatedAt: schema.systemConfigs.updatedAt,
      })
      .from(schema.systemConfigs)
      .where(eq(schema.systemConfigs.key, 'arena_contract_logo_config'))
      .limit(1)
      .catch(() => []);

    const raw = rows && rows.length > 0 ? rows[0] : null;
    const rawVal: any = raw?.value || {};
    const updatedAt = raw?.updatedAt ? new Date(raw.updatedAt).getTime() : 0;

    const rawImageUrl = typeof rawVal.imageUrl === 'string' ? rawVal.imageUrl.trim() : '';

    // Handle image binary request
    if (isImageRequest) {
      if (!rawImageUrl) {
        return res.status(404).end();
      }

      // External HTTP/HTTPS URL
      if (rawImageUrl.startsWith('http://') || rawImageUrl.startsWith('https://')) {
        return res.redirect(302, rawImageUrl);
      }

      // Data URL: data:image/png;base64,....
      if (rawImageUrl.startsWith('data:')) {
        const commaIdx = rawImageUrl.indexOf(',');
        if (commaIdx > 5) {
          const meta = rawImageUrl.slice(0, commaIdx);
          const base64Data = rawImageUrl.slice(commaIdx + 1);
          let mime = 'image/png';
          if (meta.includes('image/jpeg') || meta.includes('image/jpg')) mime = 'image/jpeg';
          else if (meta.includes('image/webp')) mime = 'image/webp';
          else if (meta.includes('image/svg')) mime = 'image/svg+xml';
          else if (meta.includes('image/gif')) mime = 'image/gif';

          const buffer = Buffer.from(base64Data, 'base64');
          const etag = `"${crypto.createHash('md5').update(buffer).digest('hex')}"`;

          res.setHeader('ETag', etag);
          const clientEtag = req.headers['if-none-match'];
          if (clientEtag) {
            const cleanClient = String(clientEtag).trim().replace(/^W\//, '');
            const cleanServer = etag.replace(/^W\//, '');
            if (cleanClient === cleanServer || cleanClient === '*') {
              return res.status(304).end();
            }
          }

          res.setHeader('Content-Type', mime);
          res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
          res.setHeader('Content-Length', buffer.length);
          return res.status(200).send(buffer);
        }
      }

      return res.status(404).end();
    }

    // JSON config request (only metadata and visual options; image referenced by URL)
    const isBase64 = rawImageUrl.startsWith('data:image') || rawImageUrl.length > 512;
    const finalImageUrl = isBase64
      ? `/api/contract-logo/image?v=${updatedAt}`
      : rawImageUrl;

    const config = {
      ...DEFAULT_CONTRACT_LOGO_CONFIG,
      ...rawVal,
      imageUrl: finalImageUrl,
      alignment: rawVal.alignment || 'center',
      sizePreset: rawVal.sizePreset || 'medium',
    };

    const bodyStr = JSON.stringify({ success: true, config });
    const etag = `"${crypto.createHash('md5').update(bodyStr).digest('hex')}"`;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.setHeader('ETag', etag);

    const clientEtag = req.headers['if-none-match'];
    if (clientEtag) {
      const cleanClient = String(clientEtag).trim().replace(/^W\//, '');
      const cleanServer = etag.replace(/^W\//, '');
      if (cleanClient === cleanServer || cleanClient === '*') {
        return res.status(304).end();
      }
    }

    return res.status(200).send(bodyStr);
  } catch (err: any) {
    console.error('[API /api/contract-logo] Error:', err);
    if (isImageRequest) {
      return res.status(404).end();
    }
    return res.status(200).json({ success: true, config: DEFAULT_CONTRACT_LOGO_CONFIG });
  }
}
