import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { db } from '../../../_lib/db.js';
import * as schema from '../../../_lib/schema.js';
import { eq } from 'drizzle-orm';
import { findChampionshipByUrlKey, buildChampionshipSlugMap, slugifyChampionshipName } from '../../../_lib/championship-slug.js';

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const champId = String(req.query.id || '').trim();
    if (!champId) return res.status(400).send('ID do campeonato não fornecido');

    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
    const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
    const baseUrl = proto + '://' + host;

    // Compatibilidade: aceita tanto o ID interno ch-... quanto o novo slug público (ex.: combate-sul).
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

    const slugMap = buildChampionshipSlugMap(records as any);
    const publicSlug =
      [...slugMap.entries()].find(([, row]) => String((row as any).id) === String(c.id))?.[0] ||
      slugifyChampionshipName(String(c.nome || (c.rawCampeonato as any)?.title || c.id));

    const canonicalUrl = baseUrl + '/campeonato/' + encodeURIComponent(publicSlug || champId);
    const raw = c.rawCampeonato || {};
    const accountKey = c.campeonatoAdminId || 'admin_geral';
    let includeBanner = true;
    let includeSub = true;
    let includeDt = true;
    let includeLoc = true;

    try {
      const cfgRows = await db
        .select()
        .from(schema.systemConfigs)
        .where(eq(schema.systemConfigs.key, 'share_config_' + accountKey))
        .limit(1);
      if (cfgRows.length > 0 && cfgRows[0].value) {
        const cfg: any = cfgRows[0].value;
        includeBanner = cfg.includeBannerPreview !== false;
        includeSub = cfg.includeSubtitle !== false;
        includeDt = cfg.includeDateTime !== false;
        includeLoc = cfg.includeLocation !== false;
      }
    } catch (err) {
      console.warn('[Championship OG] Configuração indisponível:', err);
    }

    const titleName = c.nome || raw.title || 'Campeonato ACBJJ';
    const champTitle = titleName + ' | ACBJJ Pro';
    const descParts: string[] = [];
    if (includeSub && (raw.subtitle || c.subtitulo)) descParts.push(raw.subtitle || c.subtitulo);
    if (includeDt && (c.data || raw.date)) descParts.push('📅 ' + (c.data || raw.date) + (raw.horario ? ' às ' + raw.horario : ''));
    if (includeLoc && (c.local || raw.location || raw.city)) descParts.push('📍 ' + [c.local || raw.location, raw.city].filter(Boolean).join(' - '));
    descParts.push('Garanta sua vaga na arena oficial ACBJJ Pro.');
    const champDesc = descParts.join(' • ');

    const realBanner = c.bannerUrl || raw.banner || raw.bannerUrl || raw.imagem;
    const bannerSource = typeof realBanner === 'string' ? realBanner.trim() : '';
    let imageUrl = '';
    if (includeBanner && bannerSource) {
      let imageVersion = '1';
      try {
        imageVersion = crypto.createHash('sha1').update(bannerSource).digest('hex').slice(0, 12);
      } catch {}
      imageUrl = baseUrl + '/api/public/campeonato/' + encodeURIComponent(champId) + '/banner?v=' + encodeURIComponent(imageVersion);
    }

    let imageType = '';
    if (bannerSource.startsWith('data:')) imageType = bannerSource.match(/^data:([^;,]+)/)?.[1] || '';
    else if (/\.png(?:[?#]|$)/i.test(bannerSource)) imageType = 'image/png';
    else if (/\.webp(?:[?#]|$)/i.test(bannerSource)) imageType = 'image/webp';
    else if (/\.gif(?:[?#]|$)/i.test(bannerSource)) imageType = 'image/gif';
    else if (/\.avif(?:[?#]|$)/i.test(bannerSource)) imageType = 'image/avif';
    else if (/\.(?:jpe?g)(?:[?#]|$)/i.test(bannerSource)) imageType = 'image/jpeg';

    const safeTitle = escapeHtml(champTitle);
    const safeDesc = escapeHtml(champDesc);
    const safeCanonicalUrl = escapeHtml(canonicalUrl);
    const safeImageUrl = escapeHtml(imageUrl);
    const safeImageType = escapeHtml(imageType);

    const imageTags = safeImageUrl ? [
      '<meta property="og:image" content="' + safeImageUrl + '">',
      '<meta property="og:image:secure_url" content="' + safeImageUrl + '">',
      '<meta property="og:image:alt" content="' + safeTitle + '">',
      safeImageType ? '<meta property="og:image:type" content="' + safeImageType + '">' : '',
      '<meta name="twitter:card" content="summary_large_image">',
      '<meta name="twitter:image" content="' + safeImageUrl + '">',
      '<link rel="image_src" href="' + safeImageUrl + '">'
    ].filter(Boolean).join('\n  ') : '<meta name="twitter:card" content="summary">';

    const html = [
      '<!DOCTYPE html>',
      '<html lang="pt-BR">',
      '<head>',
      '  <meta charset="UTF-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '  <title>' + safeTitle + '</title>',
      '  <meta name="description" content="' + safeDesc + '">',
      '  <meta property="og:title" content="' + safeTitle + '">',
      '  <meta property="og:description" content="' + safeDesc + '">',
      '  <meta property="og:url" content="' + safeCanonicalUrl + '">',
      '  <meta property="og:type" content="website">',
      '  <meta property="og:site_name" content="Arena do Competidor ACBJJ">',
      '  ' + imageTags,
      '  <meta name="twitter:title" content="' + safeTitle + '">',
      '  <meta name="twitter:description" content="' + safeDesc + '">',
      '</head>',
      '<body><h1>' + safeTitle + '</h1><p>' + safeDesc + '</p></body>',
      '</html>'
    ].join('\n');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
    return res.status(200).send(html);
  } catch (err: any) {
    console.error('[Championship OG Function] Error:', err);
    return res.status(500).send('Erro ao gerar preview do campeonato');
  }
}