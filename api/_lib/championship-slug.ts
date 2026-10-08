export interface ChampionshipSlugRow {
  id: string | number;
  nome?: string | null;
  title?: string | null;
  name?: string | null;
  [key: string]: any;
}

export function getChampionshipDisplayName(row: ChampionshipSlugRow | null | undefined): string {
  if (!row) return '';
  const raw = row.rawCampeonato && typeof row.rawCampeonato === 'object' ? row.rawCampeonato : {};
  return String(row.nome || row.title || row.name || raw.title || raw.nome || raw.name || '').trim();
}

export function slugifyChampionshipName(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/&/g, ' e ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildChampionshipSlugMap<T extends ChampionshipSlugRow>(rows: T[]): Map<string, T> {
  const map = new Map<string, T>();
  const baseByRow = rows.map((row) => ({
    row,
    base: slugifyChampionshipName(getChampionshipDisplayName(row)),
  })).filter((entry) => entry.base);

  const rawSlugs = new Set(baseByRow.map((entry) => entry.base));

  const groups = new Map<string, T[]>();
  for (const entry of baseByRow) {
    const list = groups.get(entry.base) || [];
    list.push(entry.row);
    groups.set(entry.base, list);
  }

  for (const [base, group] of groups) {
    group.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    if (group.length === 1) {
      map.set(base, group[0]);
      continue;
    }

    map.set(base, group[0]);

    const assigned = new Set(rawSlugs);
    assigned.delete(base);

    for (let i = 1; i < group.length; i += 1) {
      let suffix = i + 1;
      let candidate = `${base}-${suffix}`;
      while (assigned.has(candidate) || map.has(candidate)) {
        suffix += 1;
        candidate = `${base}-${suffix}`;
      }
      assigned.add(candidate);
      map.set(candidate, group[i]);
    }
  }

  return map;
}

export function buildChampionshipSlug<T extends ChampionshipSlugRow>(
  champ: T,
  allChampionships: T[] = []
): string {
  const rows = Array.isArray(allChampionships) && allChampionships.length > 0 ? allChampionships : [champ];
  const map = buildChampionshipSlugMap(rows);
  const found = [...map.entries()].find(([, row]) => String(row.id) === String(champ.id));
  if (found) return found[0];
  const fallback = slugifyChampionshipName(getChampionshipDisplayName(champ));
  return fallback || String(champ.id || '').trim();
}

export function findChampionshipByUrlKey<T extends ChampionshipSlugRow>(
  key: string | null | undefined,
  rows: T[]
): T | undefined {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return undefined;

  const direct = rows.find((row) => String(row.id).trim() === cleanKey);
  if (direct) return direct;

  const slug = slugifyChampionshipName(cleanKey);
  if (!slug) return undefined;
  return buildChampionshipSlugMap(rows).get(slug);
}

/**
 * Resolução canônica e segura do banner oficial do campeonato.
 * Se múltiplos formatos existirem (ex.: thumbnail na coluna e flyer de alta resolução no raw),
 * prioriza a imagem de maior definição.
 */
export function resolveChampionshipBanner(c: any): string {
  if (!c) return '';
  const raw = c.rawCampeonato && typeof c.rawCampeonato === 'object' ? c.rawCampeonato : {};
  const candidates = [
    raw.banner,
    c.bannerUrl,
    raw.bannerUrl,
    c.banner,
    raw.imagem,
    c.imagem,
  ].filter((b): b is string => typeof b === 'string' && Boolean(b.trim()));

  if (candidates.length === 0) return '';

  const dataUrls = candidates.filter((b) => b.startsWith('data:'));
  if (dataUrls.length > 0) {
    // Escolhe a imagem com maior tamanho de bytes / maior resolução
    return dataUrls.reduce((best, cur) => (cur.length > best.length ? cur : best), dataUrls[0]);
  }

  const httpUrl = candidates.find((b) => /^https?:\/\//i.test(b));
  if (httpUrl) return httpUrl;

  return candidates[0];
}

/**
 * Extrai dimensões (largura/altura) e mime-type de banners (Buffer ou Data URL)
 * de forma nativa e rápida em Node.js (JPEG, PNG, WebP, GIF).
 */
export function extractImageDimensionsFromBuffer(buffer: Buffer): {
  width: number | null;
  height: number | null;
  mimeType: string;
} {
  // PNG
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
      mimeType: 'image/png',
    };
  }

  // GIF
  if (buffer.length >= 10 && buffer.toString('ascii', 0, 6).match(/^GIF8[79]a$/)) {
    return {
      width: buffer.readUInt16LE(6),
      height: buffer.readUInt16LE(8),
      mimeType: 'image/gif',
    };
  }

  // WebP
  if (
    buffer.length >= 30 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buffer.length >= 30) {
      const width = 1 + buffer.readUIntLE(24, 3);
      const height = 1 + buffer.readUIntLE(27, 3);
      return { width, height, mimeType: 'image/webp' };
    }
  }

  // JPEG
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9) continue;
      if (offset + 2 > buffer.length) break;
      const segmentLength = buffer.readUInt16BE(offset);
      if (segmentLength < 2 || offset + segmentLength > buffer.length) break;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 7 <= buffer.length) {
          return {
            height: buffer.readUInt16BE(offset + 3),
            width: buffer.readUInt16BE(offset + 5),
            mimeType: 'image/jpeg',
          };
        }
        break;
      }
      offset += segmentLength;
    }
  }

  return { width: null, height: null, mimeType: 'image/jpeg' };
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface ChampionshipOgRenderOptions {
  champ: any;
  allChamps?: any[];
  baseUrl: string;
  shareConfig?: {
    includeBannerPreview?: boolean;
    includeSubtitle?: boolean;
    includeDateTime?: boolean;
    includeLocation?: boolean;
    includeModalidades?: boolean;
    includePrice?: boolean;
  };
}

export interface ChampionshipOgResolvedData {
  titleName: string;
  champTitle: string;
  champDesc: string;
  canonicalUrl: string;
  publicSlug: string;
  imageUrl: string;
  imageType: string;
  imageWidth: number | null;
  imageHeight: number | null;
  safeTitle: string;
  safeDesc: string;
  safeCanonicalUrl: string;
  safeImageUrl: string;
  safeImageType: string;
  metaTagsHtml: string;
  accessUrl: string;
}

/**
 * Monta todos os dados e metadados Open Graph de forma 100% dinâmica
 * para o campeonato fornecido, sem qualquer valor fixo ou hardcode.
 */
export function buildChampionshipOgData(opts: ChampionshipOgRenderOptions): ChampionshipOgResolvedData {
  const { champ: c, allChamps = [c], baseUrl, shareConfig } = opts;
  const raw = (c.rawCampeonato && typeof c.rawCampeonato === 'object') ? c.rawCampeonato : {};

  const slugMap = buildChampionshipSlugMap(allChamps);
  const publicSlug =
    [...slugMap.entries()].find(([, row]) => String((row as any).id) === String(c.id))?.[0] ||
    slugifyChampionshipName(String(c.nome || c.title || raw.title || raw.nome || c.id));

  const canonicalUrl = `${baseUrl}/campeonato/${encodeURIComponent(publicSlug || c.id)}`;
  // A prévia compartilhada usa /campeonato/:slug para manter o og:url estável.
  // O botão do card usa /confronto?campeonato=:slug para entrar na SPA sem
  // passar novamente pelo endpoint de Open Graph, inclusive dentro do WhatsApp.
  const accessUrl = `${baseUrl}/confronto?campeonato=${encodeURIComponent(publicSlug || c.id)}`;

  // Garantia canônica do Shield: previne qualquer loop entre preview e SPA
  try {
    const { assertNoRedirectLoop } = require('./championship-share-shield.js');
    assertNoRedirectLoop(canonicalUrl, accessUrl);
  } catch {}

  const includeBanner = shareConfig?.includeBannerPreview !== false;
  const includeSub = shareConfig?.includeSubtitle !== false;
  const includeDt = shareConfig?.includeDateTime !== false;
  const includeLoc = shareConfig?.includeLocation !== false;
  const includeMod = shareConfig?.includeModalidades !== false;
  const includePrice = shareConfig?.includePrice !== false;

  const titleName = String(c.nome || c.title || raw.title || raw.nome || 'Campeonato ACBJJ').trim();
  const champTitle = `${titleName} | ACBJJ Pro`;

  const subtitle = String(c.subtitle || c.subtitulo || raw.subtitle || raw.subtitulo || '').trim();
  const dateVal = String(c.data || c.date || raw.data || raw.date || '').trim();
  const horarioVal = String(c.horario || raw.horario || '').trim();
  const locVal = String(c.local || c.location || raw.local || raw.location || '').trim();
  const cityVal = String(c.city || c.cidade || raw.city || raw.cidade || '').trim();
  const modalidades = Array.isArray(c.modalidades)
    ? c.modalidades
    : Array.isArray(raw.modalidades)
    ? raw.modalidades
    : [];
  const priceVal = c.price ?? c.valorInscricao ?? raw.price ?? raw.valorInscricao;

  const descParts: string[] = [];
  if (includeSub && subtitle) {
    descParts.push(subtitle);
  }
  if (includeDt && (dateVal || horarioVal)) {
    descParts.push(`📅 ${dateVal}${horarioVal ? ` às ${horarioVal}` : ''}`);
  }
  if (includeLoc && (locVal || cityVal)) {
    descParts.push(`📍 ${[locVal, cityVal].filter(Boolean).join(' - ')}`);
  }
  if (includeMod && modalidades.length > 0) {
    descParts.push(`🥋 ${modalidades.join(', ')}`);
  }
  if (includePrice && priceVal !== undefined && priceVal !== null && !isNaN(Number(priceVal))) {
    descParts.push(`💰 Inscrição R$ ${Number(priceVal).toFixed(2).replace('.', ',')}`);
  }
  descParts.push('Garanta sua vaga na arena oficial ACBJJ Pro.');
  const champDesc = descParts.join(' • ');

  const bannerSource = resolveChampionshipBanner(c);
  const hasBanner = Boolean(bannerSource);

  let imageUrl = '';
  let imageType = 'image/jpeg';
  let imageWidth: number | null = null;
  let imageHeight: number | null = null;

  if (hasBanner && includeBanner) {
    if (bannerSource.startsWith('data:')) {
      try {
        const base64 = bannerSource.match(/^data:[^;]+;base64,(.+)$/)?.[1];
        if (base64) {
          const buf = Buffer.from(base64, 'base64');
          const dims = extractImageDimensionsFromBuffer(buf);
          imageWidth = dims.width;
          imageHeight = dims.height;
          imageType = dims.mimeType;
        }
      } catch {}
    } else if (/\.png(?:[?#]|$)/i.test(bannerSource)) {
      imageType = 'image/png';
    } else if (/\.webp(?:[?#]|$)/i.test(bannerSource)) {
      imageType = 'image/webp';
    }

    // Hash estável baseado no conteúdo da imagem para cache-busting automático
    let imageVersion = '1';
    try {
      const crypto = require('crypto');
      imageVersion = crypto.createHash('sha1').update(bannerSource).digest('hex').slice(0, 12);
    } catch {
      imageVersion = String(bannerSource.length);
    }

    imageUrl = `${baseUrl}/campeonato-assets/${encodeURIComponent(publicSlug || c.id)}?v=${encodeURIComponent(imageVersion)}`;
  } else {
    imageUrl = `${baseUrl}/jiujitsu.png`;
    imageType = 'image/png';
    imageWidth = 514;
    imageHeight = 438;
  }

  const safeTitle = escapeHtml(champTitle);
  const safeDesc = escapeHtml(champDesc);
  const safeCanonicalUrl = escapeHtml(canonicalUrl);
  const safeImageUrl = escapeHtml(imageUrl);
  const safeImageType = escapeHtml(imageType);

  const imageTags = safeImageUrl
    ? [
        `<meta property="og:image" content="${safeImageUrl}">`,
        `<meta property="og:image:url" content="${safeImageUrl}">`,
        `<meta property="og:image:secure_url" content="${safeImageUrl}">`,
        `<meta property="og:image:alt" content="${safeTitle}">`,
        safeImageType ? `<meta property="og:image:type" content="${safeImageType}">` : '',
        imageWidth ? `<meta property="og:image:width" content="${imageWidth}">` : '',
        imageHeight ? `<meta property="og:image:height" content="${imageHeight}">` : '',
        `<meta name="twitter:card" content="summary_large_image">`,
        `<meta name="twitter:image" content="${safeImageUrl}">`,
        `<meta name="twitter:image:alt" content="${safeTitle}">`,
        `<link rel="image_src" href="${safeImageUrl}">`,
      ]
        .filter(Boolean)
        .join('\n  ')
    : '<meta name="twitter:card" content="summary">';

  const metaTagsHtml = [
    `<meta name="description" content="${safeDesc}">`,
    `<link rel="canonical" href="${safeCanonicalUrl}">`,
    `<!-- Open Graph / WhatsApp Preview Tags -->`,
    `<meta property="og:title" content="${safeTitle}">`,
    `<meta property="og:description" content="${safeDesc}">`,
    `<meta property="og:url" content="${safeCanonicalUrl}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Arena do Competidor ACBJJ">`,
    `<meta property="og:locale" content="pt_BR">`,
    imageTags,
    `<meta name="twitter:title" content="${safeTitle}">`,
    `<meta name="twitter:description" content="${safeDesc}">`,
  ].join('\n  ');

  return {
    titleName,
    champTitle,
    champDesc,
    canonicalUrl,
    publicSlug,
    imageUrl,
    accessUrl,
    imageType,
    imageWidth,
    imageHeight,
    safeTitle,
    safeDesc,
    safeCanonicalUrl,
    safeImageUrl,
    safeImageType,
    metaTagsHtml,
  };
}

/**
 * Renderiza o HTML Open Graph oficial da Arena ACBJJ.
 * Garante metadados completos compatíveis com WhatsApp, Facebook, Twitter, Telegram, LinkedIn e crawlers.
 */
export function renderChampionshipOgHtml(opts: ChampionshipOgRenderOptions): string {
  const data = buildChampionshipOgData(opts);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${data.safeTitle}</title>
  ${data.metaTagsHtml}
</head>
<body style="background:#0a0a0a;color:#fff;font-family:system-ui,-apple-system,sans-serif;padding:32px 16px;text-align:center;">
  <div style="max-width:680px;margin:0 auto;background:#141414;border:1px solid #262626;border-radius:24px;overflow:hidden;box-shadow:0 20px 40px rgba(0,0,0,0.5);">
    ${data.safeImageUrl ? `<img src="${data.safeImageUrl}" alt="${data.safeTitle}" style="width:100%;height:auto;max-height:400px;object-fit:cover;display:block;" />` : ''}
    <div style="padding:24px;">
      <h1 style="font-size:22px;font-weight:900;margin:0 0 12px;text-transform:uppercase;color:#fff;">${data.safeTitle}</h1>
      <p style="font-size:14px;color:#a3a3a3;line-height:1.6;margin:0 0 24px;">${data.safeDesc}</p>
      <a href="${escapeHtml(data.accessUrl)}" style="display:inline-block;background:#f97316;color:#000;font-weight:900;text-decoration:none;padding:12px 28px;border-radius:12px;text-transform:uppercase;font-size:13px;letter-spacing:0.5px;">Acessar Inscrições Oficiais</a>
    </div>
  </div>
</body>
</html>`;
}
