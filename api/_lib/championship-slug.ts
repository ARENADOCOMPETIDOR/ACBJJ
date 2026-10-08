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
