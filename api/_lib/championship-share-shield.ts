/**
 * =========================================================================================
 * SHIELD CANÔNICO DE COMPARTILHAMENTO PÚBLICO DE CAMPEONATOS (ARENA DO COMPETIDOR ACBJJ)
 * =========================================================================================
 *
 * CAMADA PERMANENTE DE PROTEÇÃO E AUDITORIA DE CONTRATO
 *
 * ESTE ARQUIVO É O CONTRATO OFICIAL QUE PROTEGE O FLUXO DE COMPARTILHAMENTO, PREVIEW
 * OPEN GRAPH (WHATSAPP/REDES SOCIAIS), IMAGENS DE BANNER E ACESSO À SPA.
 *
 * QUALQUER ALTERAÇÃO EM ROTAS, SLUGS, METADADOS OG, RESOLUÇÃO DE IMAGENS OU REDIRECIONAMENTOS
 * DEVE RIGOROSAMENTE CUMPRIR ESTE CONTRATO E PASSAR PELOS TESTES DO SHIELD:
 * `tests/championship-share-shield.test.ts`.
 *
 * FLUXO OFICIAL PROTEGIDO:
 * 1. Campeonato selecionado -> Geração de slug público legível (/campeonato/:slug).
 * 2. Resolução determinística pelo slug ou ID legado via findChampionshipByUrlKey().
 * 3. Geração 100% dinâmica do Open Graph (og:title, og:description, og:url, og:image).
 * 4. og:image aponta para o banner oficial (/campeonato-assets/:slug) com cache-busting.
 * 5. og:url mantém o link estável de compartilhamento (/campeonato/:slug).
 * 6. Botão de acesso direto ("Acessar Inscrições Oficiais") entra na SPA (/confronto?campeonato=:slug)
 *    e NUNCA aponta novamente para /campeonato/:slug nem para /api/championship-og/:id,
 *    evitando loop de preview.
 * 7. Isolamento absoluto: campeonato A nunca herda dados, slug ou banner do campeonato B,
 *    e o fluxo nunca depende de variável de "campeonato ativo" ou primeiro item de lista.
 *
 * ARQUIVOS PROTEGIDOS PELA CADEIA:
 * - api/_lib/championship-share-shield.ts (este contrato)
 * - api/_lib/championship-slug.ts
 * - api/championship-og/[id].ts
 * - api/campeonato-assets/[id].ts
 * - vercel.json
 * - src/utils/championshipSlug.ts
 * - src/components/ModalShareCampeonato.tsx
 * - src/components/OConfrontoModule.tsx
 * =========================================================================================
 */

import {
  buildChampionshipSlug,
  findChampionshipByUrlKey,
  resolveChampionshipBanner,
  slugifyChampionshipName,
  getChampionshipDisplayName,
  type ChampionshipSlugRow,
} from './championship-slug.js';

/**
 * Prefixos canônicos oficiais e imutáveis das rotas do ecossistema.
 */
export const CHAMPIONSHIP_SHARE_CONSTANTS = {
  PREVIEW_ROUTE_PREFIX: '/campeonato/',
  ACCESS_ROUTE_PATH: '/confronto',
  ASSETS_ROUTE_PREFIX: '/campeonato-assets/',
  OG_ENDPOINT_PATH: '/api/championship-og/',
  FALLBACK_BANNER_PATH: '/jiujitsu.png',
  FALLBACK_BANNER_FILENAME: 'jiujitsu.png',
  SPA_ENTRY_QUERY_PARAM: 'campeonato',
} as const;

export const CHAMPIONSHIP_SHARE_PROTECTED_FILES: readonly string[] = [
  'api/_lib/championship-share-shield.ts',
  'api/_lib/championship-slug.ts',
  'api/championship-og/[id].ts',
  'api/campeonato-assets/[id].ts',
  'vercel.json',
  'src/utils/championshipSlug.ts',
  'src/components/ModalShareCampeonato.tsx',
  'src/components/OConfrontoModule.tsx',
  'src/App.tsx',
] as const;

export interface ChampionshipShareContractParams {
  champ: ChampionshipSlugRow;
  allChamps?: ChampionshipSlugRow[];
  baseUrl?: string;
  previewUrl?: string;
  accessUrl?: string;
  imageUrl?: string;
  ogTitle?: string;
  ogDesc?: string;
  requestedKey?: string;
}

export interface ChampionshipShareValidationResult {
  valid: boolean;
  slug: string;
  previewUrl: string;
  accessUrl: string;
  imageUrl: string;
  hasOfficialBanner: boolean;
  usesFallbackImage: boolean;
  errors: string[];
}

function cleanBase(baseUrl?: string): string {
  if (!baseUrl) return '';
  return baseUrl.trim().replace(/\/+$/, '');
}

/**
 * Constrói a URL canônica de PREVIEW (/campeonato/:slug).
 * Destinada a compartilhamento, redes sociais, crawlers e WhatsApp.
 */
export function buildChampionshipPreviewUrl(
  champ: ChampionshipSlugRow,
  baseUrl = '',
  allChampionships: ChampionshipSlugRow[] = []
): string {
  if (!champ || champ.id === undefined || champ.id === null) {
    throw new Error('Championship share contract violated: missing championship record');
  }

  const slug = buildChampionshipSlug(champ, allChampionships);
  if (!slug || !slug.trim()) {
    throw new Error('Championship share contract violated: empty slug generated');
  }

  const base = cleanBase(baseUrl);
  const path = `${CHAMPIONSHIP_SHARE_CONSTANTS.PREVIEW_ROUTE_PREFIX}${encodeURIComponent(slug)}`;
  return base ? `${base}${path}` : path;
}

/**
 * Constrói a URL canônica de ACESSO DIRETO À SPA (/confronto?campeonato=:slug).
 * Destinada à navegação humana e ao botão do card de preview oficial.
 * NUNCA aponta para /campeonato/:slug nem para /api/championship-og/:id.
 */
export function buildChampionshipAccessUrl(
  champ: ChampionshipSlugRow,
  baseUrl = '',
  allChampionships: ChampionshipSlugRow[] = []
): string {
  if (!champ || champ.id === undefined || champ.id === null) {
    throw new Error('Championship share contract violated: missing championship record');
  }

  const slug = buildChampionshipSlug(champ, allChampionships);
  if (!slug || !slug.trim()) {
    throw new Error('Championship share contract violated: empty slug generated');
  }

  const base = cleanBase(baseUrl);
  const path = `${CHAMPIONSHIP_SHARE_CONSTANTS.ACCESS_ROUTE_PATH}?${CHAMPIONSHIP_SHARE_CONSTANTS.SPA_ENTRY_QUERY_PARAM}=${encodeURIComponent(slug)}`;
  const fullUrl = base ? `${base}${path}` : path;

  // Autoproteção imediata contra loop
  assertNoRedirectLoop(buildChampionshipPreviewUrl(champ, baseUrl, allChampionships), fullUrl);

  return fullUrl;
}

/**
 * Constrói a URL canônica do asset de imagem (/campeonato-assets/:slug?v=...).
 */
export function buildChampionshipAssetUrl(
  champ: ChampionshipSlugRow,
  baseUrl = '',
  allChampionships: ChampionshipSlugRow[] = [],
  imageVersion = '1'
): string {
  if (!champ || champ.id === undefined || champ.id === null) {
    throw new Error('Championship share contract violated: missing championship record');
  }

  const slug = buildChampionshipSlug(champ, allChampionships);
  if (!slug || !slug.trim()) {
    throw new Error('Championship share contract violated: empty slug generated');
  }

  const base = cleanBase(baseUrl);
  const vParam = imageVersion ? `?v=${encodeURIComponent(imageVersion)}` : '';
  const path = `${CHAMPIONSHIP_SHARE_CONSTANTS.ASSETS_ROUTE_PREFIX}${encodeURIComponent(slug)}${vParam}`;
  return base ? `${base}${path}` : path;
}

/**
 * Detecta e impede qualquer ciclo de loop de redirecionamento entre Preview e Acesso à SPA.
 */
export function assertNoRedirectLoop(previewUrl: string, accessUrl: string): void {
  const normPreview = String(previewUrl || '').trim();
  const normAccess = String(accessUrl || '').trim();

  if (!normPreview || !normAccess) return;

  // Regra 1: Preview URL e Access URL nunca podem ser idênticas
  if (normPreview === normAccess) {
    throw new Error('Championship share contract violated: preview URL equals access URL');
  }

  // Regra 2: Access URL não pode apontar para o endpoint de Open Graph
  if (normAccess.includes(CHAMPIONSHIP_SHARE_CONSTANTS.OG_ENDPOINT_PATH)) {
    throw new Error('Championship share contract violated: access URL points to OG endpoint');
  }

  // Regra 3: Access URL não pode apontar novamente para a rota /campeonato/:slug
  const previewPathOnly = normPreview.replace(/^https?:\/\/[^/]+/i, '');
  const accessPathOnly = normAccess.replace(/^https?:\/\/[^/]+/i, '');

  if (accessPathOnly.startsWith(CHAMPIONSHIP_SHARE_CONSTANTS.PREVIEW_ROUTE_PREFIX)) {
    throw new Error('Championship share contract violated: loop detected in access URL');
  }
}

/**
 * Valida a relação estrita e segura entre o campeonato e sua imagem/banner.
 * Se o campeonato tiver banner oficial válido, PROÍBE terminantemente o uso
 * da imagem fallback (/jiujitsu.png).
 */
export function validateBannerContract(
  champ: ChampionshipSlugRow,
  imageUrl: string,
  _baseUrl = ''
): { hasOfficialBanner: boolean; usesFallback: boolean } {
  if (!champ) {
    throw new Error('Championship share contract violated: missing championship record');
  }

  const rawBanner = resolveChampionshipBanner(champ);
  const hasOfficialBanner = Boolean(rawBanner && rawBanner.trim().length > 0);
  const usesFallback = String(imageUrl || '').includes(CHAMPIONSHIP_SHARE_CONSTANTS.FALLBACK_BANNER_FILENAME);

  if (hasOfficialBanner && usesFallback) {
    throw new Error('Championship share contract violated: fallback image used despite valid banner');
  }

  if (!hasOfficialBanner && !usesFallback && !String(imageUrl || '').trim()) {
    throw new Error('Championship share contract violated: invalid fallback image for bannerless championship');
  }

  return { hasOfficialBanner, usesFallback };
}

/**
 * Protege contra vazamento de dados, banners ou slugs entre campeonatos distintos.
 * Garante que:
 * - Campeonato A nunca receba banner de B.
 * - O slug resolvido e o registro pertençam ao mesmo objeto lógico.
 * - O endpoint de imagem receba o slug daquele mesmo campeonato.
 * - Não haja fallback silencioso para outro campeonato da lista.
 */
export function validateNoChampionshipLeakage(opts: {
  requestedKey?: string;
  resolvedChamp: ChampionshipSlugRow;
  previewUrl?: string;
  accessUrl?: string;
  imageUrl?: string;
  allChamps?: ChampionshipSlugRow[];
}): void {
  const { requestedKey, resolvedChamp, previewUrl, accessUrl, imageUrl, allChamps = [resolvedChamp] } = opts;

  if (!resolvedChamp || resolvedChamp.id === undefined || resolvedChamp.id === null) {
    throw new Error('Championship share contract violated: missing championship record');
  }

  const expectedSlug = buildChampionshipSlug(resolvedChamp, allChamps);
  const expectedId = String(resolvedChamp.id).trim();

  // Se uma chave foi explicitamente solicitada, verificar se a resolução foi legítima
  if (requestedKey) {
    const cleanRequested = String(requestedKey).trim();
    const candidate = findChampionshipByUrlKey(cleanRequested, allChamps);
    if (!candidate || String(candidate.id) !== expectedId) {
      throw new Error('Championship share contract violated: preview resolves to a different championship');
    }
  }

  // Verifica o preview URL se fornecido
  if (previewUrl) {
    const cleanPreview = String(previewUrl).trim();
    const encodedSlug = encodeURIComponent(expectedSlug);
    if (!cleanPreview.includes(encodedSlug) && !cleanPreview.includes(expectedSlug) && !cleanPreview.includes(expectedId)) {
      throw new Error('Championship share contract violated: preview resolves to a different championship');
    }
  }

  // Verifica o access URL se fornecido
  if (accessUrl) {
    const cleanAccess = String(accessUrl).trim();
    const encodedSlug = encodeURIComponent(expectedSlug);
    if (!cleanAccess.includes(encodedSlug) && !cleanAccess.includes(expectedSlug) && !cleanAccess.includes(expectedId)) {
      throw new Error('Championship share contract violated: access URL points to a different championship');
    }
  }

  // Verifica o asset URL se fornecido
  if (imageUrl) {
    const cleanImage = String(imageUrl).trim();
    const hasOfficialBanner = Boolean(resolveChampionshipBanner(resolvedChamp));
    if (hasOfficialBanner) {
      const encodedSlug = encodeURIComponent(expectedSlug);
      const isAssetUrl = cleanImage.includes(CHAMPIONSHIP_SHARE_CONSTANTS.ASSETS_ROUTE_PREFIX);
      if (isAssetUrl && !cleanImage.includes(encodedSlug) && !cleanImage.includes(expectedSlug) && !cleanImage.includes(expectedId)) {
        throw new Error('Championship share contract violated: image asset mismatch');
      }
    }
  }
}

/**
 * Validação abrangente do contrato canônico de compartilhamento.
 * Lança erro explícito diante de qualquer violação ou retorna os dados validados.
 */
export function validateChampionshipShareContract(
  params: ChampionshipShareContractParams
): ChampionshipShareValidationResult {
  const { champ, allChamps = [champ], baseUrl = '', previewUrl, accessUrl, imageUrl, requestedKey } = params;

  if (!champ || champ.id === undefined || champ.id === null) {
    throw new Error('Championship share contract violated: missing championship record');
  }

  const errors: string[] = [];

  const canonicalPreviewUrl = previewUrl || buildChampionshipPreviewUrl(champ, baseUrl, allChamps);
  const canonicalAccessUrl = accessUrl || buildChampionshipAccessUrl(champ, baseUrl, allChamps);
  const slug = buildChampionshipSlug(champ, allChamps);

  // 1. Proteger contra loop
  try {
    assertNoRedirectLoop(canonicalPreviewUrl, canonicalAccessUrl);
  } catch (err: any) {
    errors.push(err.message);
  }

  // 2. Proteger relação com imagem/banner
  let hasOfficialBanner = false;
  let usesFallbackImage = false;
  if (imageUrl) {
    try {
      const bannerCheck = validateBannerContract(champ, imageUrl, baseUrl);
      hasOfficialBanner = bannerCheck.hasOfficialBanner;
      usesFallbackImage = bannerCheck.usesFallback;
    } catch (err: any) {
      errors.push(err.message);
    }
  } else {
    hasOfficialBanner = Boolean(resolveChampionshipBanner(champ));
  }

  // 3. Proteger contra vazamento entre campeonatos
  try {
    validateNoChampionshipLeakage({
      requestedKey,
      resolvedChamp: champ,
      previewUrl: canonicalPreviewUrl,
      accessUrl: canonicalAccessUrl,
      imageUrl,
      allChamps,
    });
  } catch (err: any) {
    errors.push(err.message);
  }

  if (errors.length > 0) {
    throw new Error(errors[0]);
  }

  return {
    valid: true,
    slug,
    previewUrl: canonicalPreviewUrl,
    accessUrl: canonicalAccessUrl,
    imageUrl: imageUrl || '',
    hasOfficialBanner,
    usesFallbackImage,
    errors: [],
  };
}

/**
 * Validador das regras de roteamento do vercel.json.
 * Garante que o crawler e o acesso humano permaneçam devidamente roteados
 * e que nenhuma regra quebre o contrato do ecossistema.
 */
export function validateVercelRoutingContract(vercelRoutes: Array<{ source: string; destination: string; has?: any[] }>): {
  hasPreviewOgRoute: boolean;
  hasAssetsRoute: boolean;
  hasSpaFallback: boolean;
  isCompliant: boolean;
} {
  const hasAssetsRoute = vercelRoutes.some(
    (r) => r.source === '/campeonato-assets/:id' && r.destination === '/api/campeonato-assets/:id'
  );

  const hasPreviewOgRoute = vercelRoutes.some(
    (r) => r.source === '/campeonato/:id' && r.destination === '/api/championship-og/:id'
  );

  const hasSpaFallback = vercelRoutes.some(
    (r) => r.source.includes('?!api/') && r.destination === '/index.html'
  );

  const isCompliant = hasAssetsRoute && hasPreviewOgRoute && hasSpaFallback;

  return {
    hasPreviewOgRoute,
    hasAssetsRoute,
    hasSpaFallback,
    isCompliant,
  };
}
