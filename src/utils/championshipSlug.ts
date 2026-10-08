export interface ChampionshipSlugItem {
  id: string | number;
  title?: string | null;
  nome?: string | null;
  name?: string | null;
  [key: string]: any;
}

export function getChampionshipDisplayName(champ: ChampionshipSlugItem | null | undefined): string {
  if (!champ) return '';
  const raw = (champ as any).rawCampeonato && typeof (champ as any).rawCampeonato === 'object' ? (champ as any).rawCampeonato : {};
  return String(champ.title || champ.nome || champ.name || raw.title || raw.nome || raw.name || '').trim();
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

/**
 * Gera o slug público legível do campeonato.
 * Para nomes únicos, o slug é exatamente o nome normalizado:
 * "Combate Sul" -> "combate-sul".
 *
 * Quando houver colisão entre campeonatos com o mesmo slug-base, usa
 * -2, -3, ... apenas para preservar a unicidade sem expor o ID interno.
 */
export function buildChampionshipSlug(
  champ: ChampionshipSlugItem,
  allChampionships: ChampionshipSlugItem[] = []
): string {
  const base = slugifyChampionshipName(getChampionshipDisplayName(champ));
  if (!base) return String(champ.id || '').trim();

  const rows = Array.isArray(allChampionships) && allChampionships.length > 0
    ? allChampionships
    : [champ];

  const rawSlugs = new Set(
    rows
      .map((item) => slugifyChampionshipName(getChampionshipDisplayName(item)))
      .filter(Boolean)
  );

  const sameBase = rows
    .filter((item) => slugifyChampionshipName(getChampionshipDisplayName(item)) === base)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  if (sameBase.length <= 1) return base;

  const currentIndex = sameBase.findIndex((item) => String(item.id) === String(champ.id));
  if (currentIndex <= 0) return base;

  const assigned = new Set(rawSlugs);
  assigned.delete(base);

  let suffix = 2;
  let candidate = `${base}-${suffix}`;
  while (assigned.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }

  return candidate;
}

/**
 * Resolve o registro pelo ID interno ou pelo slug público.
 * O ID antigo continua sendo aceito para compatibilidade com links já
 * existentes e o slug permite links novos como /campeonato/combate-sul.
 */
export function findChampionshipByUrlKey<T extends ChampionshipSlugItem>(
  key: string | null | undefined,
  championships: T[] = []
): T | undefined {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return undefined;

  const direct = championships.find((item) => String(item.id).trim() === cleanKey);
  if (direct) return direct;

  const exact = championships.find(
    (item) => buildChampionshipSlug(item, championships) === slugifyChampionshipName(cleanKey)
  );
  return exact;
}
