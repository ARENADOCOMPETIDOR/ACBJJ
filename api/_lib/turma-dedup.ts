/**
 * TURMA DEDUP UTILITIES (SELF-CONTAINED FOR BACKEND & ESM RUNTIMES)
 *
 * Normalização e extração de assinatura única de turmas:
 *   getTurmaBusinessSignature(turma) => "nomeNormalizado__diasNormalizados__horarioNormalizado"
 *
 * Totalmente desacoplado de dependências de frontend para execução segura
 * no Node.js ESM serverless (Vercel) e no container Cloud Run.
 */

export function getWeekdayIndexFromToken(token: string): number | null {
  if (!token) return null;
  const clean = token
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/-feira/g, '')
    .replace(/\s+/g, '')
    .trim();

  if (!clean) return null;

  if (clean === 'dom' || clean === 'domingo' || clean === 'domingo-feira') return 0;
  if (clean === 'seg' || clean === 'segunda' || clean === 'segunda-feira' || clean === '2a' || clean === '2ª' || clean === '2' || clean === '2o' || clean === '2º') return 1;
  if (clean === 'ter' || clean === 'terca' || clean === 'terca-feira' || clean === 'terça' || clean === '3a' || clean === '3ª' || clean === '3' || clean === '3o' || clean === '3º') return 2;
  if (clean === 'qua' || clean === 'quarta' || clean === 'quarta-feira' || clean === '4a' || clean === '4ª' || clean === '4' || clean === '4o' || clean === '4º') return 3;
  if (clean === 'qui' || clean === 'quinta' || clean === 'quinta-feira' || clean === '5a' || clean === '5ª' || clean === '5' || clean === '5o' || clean === '5º') return 4;
  if (clean === 'sex' || clean === 'sexta' || clean === 'sexta-feira' || clean === '6a' || clean === '6ª' || clean === '6' || clean === '6o' || clean === '6º') return 5;
  if (clean === 'sab' || clean === 'sabado' || clean === 'sabado-feira' || clean === 'sábado' || clean === '7a' || clean === '7ª' || clean === '7' || clean === '7o' || clean === '7º' || clean === 'sab.') return 6;

  // Prefix match fallbacks
  if (clean.startsWith('seg')) return 1;
  if (clean.startsWith('ter')) return 2;
  if (clean.startsWith('qua')) return 3;
  if (clean.startsWith('qui')) return 4;
  if (clean.startsWith('sex')) return 5;
  if (clean.startsWith('sab')) return 6;
  if (clean.startsWith('dom')) return 0;

  return null;
}

export function parseScheduleDayIndices(scheduleDays: string | string[] | undefined | null): Set<number> {
  const result = new Set<number>();
  if (!scheduleDays) return result;

  const rawStr = Array.isArray(scheduleDays) ? scheduleDays.join(', ') : String(scheduleDays);
  const normalizedOverall = rawStr
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!normalizedOverall) return result;

  if (
    normalizedOverall === 'todos' ||
    normalizedOverall === 'todos os dias' ||
    normalizedOverall === 'todososdias' ||
    normalizedOverall === 'diario' ||
    normalizedOverall === 'diaria' ||
    normalizedOverall === 'diariamente' ||
    normalizedOverall === 'integral'
  ) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  const rangeSegSex = /(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sexta|sex|6[ªaºo]?)/i;
  if (rangeSegSex.test(normalizedOverall)) {
    [1, 2, 3, 4, 5].forEach((d) => result.add(d));
  }

  const rangeSegSab = /(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sabado|sab|7[ªaºo]?)/i;
  if (rangeSegSab.test(normalizedOverall)) {
    [1, 2, 3, 4, 5, 6].forEach((d) => result.add(d));
  }

  const rangeTerQui = /(terca|ter|3[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(quinta|qui|5[ªaºo]?)/i;
  if (rangeTerQui.test(normalizedOverall)) {
    [2, 3, 4].forEach((d) => result.add(d));
  }

  const chunks = normalizedOverall.split(/[,;/+|&]+|\s+e\s+/i);

  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    const subRangeMatch = trimmed.match(/^([^\s\-–—]+(?:-feira)?)\s*(?:[-–—]|(?:\b(?:a|à|ao|ate|até)\b))\s*([^\s\-–—]+(?:-feira)?)$/i);
    if (subRangeMatch) {
      const startIdx = getWeekdayIndexFromToken(subRangeMatch[1]);
      const endIdx = getWeekdayIndexFromToken(subRangeMatch[2]);

      if (startIdx !== null && endIdx !== null) {
        if (startIdx <= endIdx) {
          for (let i = startIdx; i <= endIdx; i++) {
            result.add(i);
          }
        } else {
          for (let i = startIdx; i <= 6; i++) result.add(i);
          for (let i = 0; i <= endIdx; i++) result.add(i);
        }
        continue;
      }
    }

    const singleIdx = getWeekdayIndexFromToken(trimmed);
    if (singleIdx !== null) {
      result.add(singleIdx);
    }
  }

  return result;
}

export function normalizeTurmaName(name: string): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDaysSignature(rawDays: string | string[] | undefined | null): string {
  if (!rawDays) return '';
  const dayIndices = parseScheduleDayIndices(rawDays);
  if (dayIndices.size === 0) {
    const clean = String(rawDays).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    return clean;
  }
  return Array.from(dayIndices).sort((a, b) => a - b).join(',');
}

export function parseStartTime(horario?: string): { hour: number; minute: number; totalMinutes: number } | null {
  if (!horario) return null;
  const match = horario.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    const hour = parseInt(match[1], 10);
    const minute = parseInt(match[2], 10);
    return { hour, minute, totalMinutes: hour * 60 + minute };
  }
  return null;
}

export function normalizeTimeSignature(rawHorario: string | undefined | null): string {
  if (!rawHorario) return '';
  const parsed = parseStartTime(rawHorario);
  if (!parsed) {
    const clean = String(rawHorario).replace(/\s+/g, '').trim();
    return clean;
  }
  return `${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')}`;
}

export function getTurmaBusinessSignature(turma: {
  nome?: string | null;
  disciplina?: string | null;
  dias?: string | string[] | null;
  diaSemana?: string | string[] | null;
  dia_semana?: string | null;
  horario?: string | null;
  horarioInicio?: string | null;
}): string {
  const normName = normalizeTurmaName(turma.nome || turma.disciplina || '');
  const normDays = normalizeDaysSignature(turma.dias || turma.diaSemana || turma.dia_semana);
  const normTime = normalizeTimeSignature(turma.horario || turma.horarioInicio);
  return `${normName}__${normDays}__${normTime}`;
}
