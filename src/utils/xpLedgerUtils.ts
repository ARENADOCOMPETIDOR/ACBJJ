/**
 * Utilitários Oficiais do Livro-Razão de Gamificação (XP Ledger)
 * ACBJJ / Arena do Competidor
 *
 * Fornece funções canônicas de enriquecimento, cálculo de saldos e auditoria de extrato de XP.
 */

export type XpLedgerCategory =
  | 'frequencia'
  | 'competicao'
  | 'graduacao'
  | 'meta'
  | 'conquista'
  | 'resgate'
  | 'ajuste'
  | 'streak'
  | 'outro';

export interface XpLedgerItem {
  id: number | string;
  alunoId: string;
  tipoEvento: string;
  categoria: XpLedgerCategory | string;
  deltaXp: number;
  natureza:
    | 'CREDITO_PROGRESSAO'
    | 'ESTORNO_PROGRESSAO'
    | 'DEBITO_RECOMPENSA'
    | 'ESTORNO_RECOMPENSA'
    | 'AJUSTE_ADMINISTRATIVO'
    | string;
  idempotencyKey: string;
  referenciaTipo?: string | null;
  referenciaId?: string | null;
  transacaoOrigemId?: number | null;
  descricao: string;
  autorId?: string | null;
  autorNome?: string | null;
  motivo?: string | null;
  metadata?: Record<string, any> | null;
  createdAt: string | Date;

  // Propriedades enriquecidas para apresentação
  origemFormatada?: string;
  categoriaLabel?: string;
  turmaNome?: string;
  horario?: string;
  professorNome?: string;
  conquistaNome?: string;
  metaNome?: string;
  campeonatoNome?: string;
  medalhaTipo?: 'ouro' | 'prata' | 'bronze';
  isReversal?: boolean;
  origemRevertidaId?: string | number | null;
  dataOcorrenciaFormatada?: string;
  dataHoraFormatada?: string;
  dataFormatada?: string;
}

export interface XpProgressionStatement {
  alunoId: string;
  alunoNome?: string;
  alunoFaixa?: string;
  xpProgressaoValido: number;
  xpDisponivel: number;
  xpReservado: number;
  xpGasto: number;
  nivel: number;
  tituloNivel: string;
  iconeNivel: string;
  badgeCorNivel?: string;
  proximoNivel?: number | null;
  xpParaProximoNivel?: number;
  progressoNivelPct?: number;
  totalCreditosProgressao: number;
  totalEstornosProgressao: number;
  saldoLiquidoProgressao: number;
  totalTransacoes: number;
  entries: XpLedgerItem[];
  isReconciled: boolean;
}

/**
 * Formata datas de forma segura evitando deslocamento de fuso horário.
 */
export function formatLedgerDate(
  dateInput: string | Date | undefined | null,
  options: { includeTime?: boolean; shortMonth?: boolean } = {}
): string {
  if (!dateInput) return 'Data não especificada';

  try {
    // Se for string no formato YYYY-MM-DD ou contiver data ISO
    if (typeof dateInput === 'string') {
      const dateMatch = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (dateMatch) {
        const year = parseInt(dateMatch[1], 10);
        const month = parseInt(dateMatch[2], 10);
        const day = parseInt(dateMatch[3], 10);

        const mesesExtenso = [
          'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
          'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];
        const mesesAbrev = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

        const diaFmt = String(day).padStart(2, '0');
        const mesFmt = options.shortMonth ? mesesAbrev[month - 1] : mesesExtenso[month - 1];

        // Verificar se há hora (HH:mm) na string ISO
        const timeMatch = dateInput.match(/T(\d{2}):(\d{2})/);
        if (options.includeTime && timeMatch) {
          const hour = timeMatch[1];
          const min = timeMatch[2];
          return `${diaFmt}/${String(month).padStart(2, '0')}/${year} às ${hour}:${min}`;
        }

        if (options.shortMonth) {
          return `${diaFmt} ${mesFmt} ${year}`;
        }

        return `${diaFmt}/${String(month).padStart(2, '0')}/${year}`;
      }
    }

    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);

    const diaFmt = String(d.getDate()).padStart(2, '0');
    const mesFmt = String(d.getMonth() + 1).padStart(2, '0');
    const anoFmt = d.getFullYear();

    if (options.includeTime) {
      const horaFmt = String(d.getHours()).padStart(2, '0');
      const minFmt = String(d.getMinutes()).padStart(2, '0');
      return `${diaFmt}/${mesFmt}/${anoFmt} às ${horaFmt}:${minFmt}`;
    }

    return `${diaFmt}/${mesFmt}/${anoFmt}`;
  } catch {
    return String(dateInput);
  }
}

/**
 * Normaliza o valor de XP exibido com sinal explícito (+50 XP, -100 XP).
 */
export function formatXpDelta(delta: number): string {
  const num = Number(delta) || 0;
  if (num > 0) return `+${num.toLocaleString('pt-BR')} XP`;
  if (num < 0) return `-${Math.abs(num).toLocaleString('pt-BR')} XP`;
  return `0 XP`;
}

/**
 * Determina se um lançamento contribui positiva ou negativamente para o XP de Progressão.
 */
export function isProgressionTransaction(natureza: string, metadata?: Record<string, any> | null): boolean {
  if (natureza === 'CREDITO_PROGRESSAO') return true;
  if (natureza === 'ESTORNO_PROGRESSAO') return true;
  if (natureza === 'ESTORNO' || (typeof natureza === 'string' && natureza.startsWith('ESTORNO') && natureza !== 'ESTORNO_RECOMPENSA')) return true;
  if (natureza === 'AJUSTE_ADMINISTRATIVO') {
    return metadata?.afetaProgressao !== false;
  }
  return false;
}

/**
 * Calcula o saldo oficial e os totais de progressão a partir dos lançamentos do ledger.
 * Aplica estritamente a mesma regra contábil de `calculateAlunoBalances` do backend.
 */
export function calculateXpProgressionTotals(entries: XpLedgerItem[]): {
  totalCreditosProgressao: number;
  totalEstornosProgressao: number;
  saldoLiquidoProgressao: number;
  totalTransacoes: number;
} {
  let totalCreditosProgressao = 0;
  let totalEstornosProgressao = 0;

  for (const tx of entries) {
    const delta = Number(tx.deltaXp) || 0;
    const nat = tx.natureza;

    if (nat === 'CREDITO_PROGRESSAO') {
      totalCreditosProgressao += Math.abs(delta);
    } else if (
      nat === 'ESTORNO_PROGRESSAO' ||
      nat === 'ESTORNO' ||
      (typeof nat === 'string' && nat.startsWith('ESTORNO') && nat !== 'ESTORNO_RECOMPENSA')
    ) {
      totalEstornosProgressao += Math.abs(delta);
    } else if (nat === 'AJUSTE_ADMINISTRATIVO') {
      const meta = (tx.metadata as any) || {};
      if (meta.afetaProgressao !== false) {
        if (delta >= 0) {
          totalCreditosProgressao += delta;
        } else {
          totalEstornosProgressao += Math.abs(delta);
        }
      }
    }
  }

  const saldoLiquidoProgressao = Math.max(0, totalCreditosProgressao - totalEstornosProgressao);

  return {
    totalCreditosProgressao,
    totalEstornosProgressao,
    saldoLiquidoProgressao,
    totalTransacoes: entries.length,
  };
}

/**
 * Enriquece uma entrada individual do ledger com dados legíveis e amigáveis.
 */
export function enrichLedgerItem(
  item: XpLedgerItem,
  context?: {
    turmasMap?: Map<string, any>;
    studentDefaultTurma?: string;
    studentProfessorNome?: string;
  }
): XpLedgerItem {
  const tipo = String(item.tipoEvento || '').toUpperCase();
  const nat = String(item.natureza || '').toUpperCase();
  const meta = (item.metadata as any) || {};

  const isReversal =
    nat === 'ESTORNO_PROGRESSAO' ||
    nat === 'ESTORNO_RECOMPENSA' ||
    tipo.startsWith('ESTORNO_') ||
    tipo.includes('ESTORNO');

  let categoriaLabel = 'Outro';
  let origemFormatada = 'Origem não especificada';
  let turmaNome: string | undefined = undefined;
  let horario: string | undefined = undefined;
  let professorNome: string | undefined = undefined;
  let conquistaNome: string | undefined = undefined;
  let metaNome: string | undefined = undefined;
  let campeonatoNome: string | undefined = undefined;
  let medalhaTipo: 'ouro' | 'prata' | 'bronze' | undefined = undefined;

  // 1. Presença / Check-in
  if (tipo === 'CHECKIN_CONFIRMADO' || tipo === 'FALTA_JUSTIFICADA_APROVADA' || item.referenciaTipo === 'checkin' || item.referenciaTipo === 'justificativa') {
    categoriaLabel = 'Presença';
    origemFormatada = tipo === 'FALTA_JUSTIFICADA_APROVADA' ? 'Falta Justificada Aprovada' : 'Presença no Treino';

    // Extrair data da ocorrência
    const rawData = meta.data || meta.dataFalta || meta.dataHora;
    if (rawData) {
      item.dataOcorrenciaFormatada = formatLedgerDate(rawData);
    } else {
      // Tentar da descrição (ex: "em 2026-09-10")
      const matchData = item.descricao?.match(/\d{4}-\d{2}-\d{2}/);
      if (matchData) {
        item.dataOcorrenciaFormatada = formatLedgerDate(matchData[0]);
      }
    }

    // Identificar turma, horário e professor
    if (meta.turmaNome) {
      turmaNome = meta.turmaNome;
    } else if (meta.turma) {
      turmaNome = meta.turma;
    } else if (meta.turmaId && context?.turmasMap?.has(String(meta.turmaId))) {
      const t = context.turmasMap.get(String(meta.turmaId));
      turmaNome = t.nome;
      horario = t.horario;
      professorNome = t.professorNome || t.professor;
    } else if (context?.studentDefaultTurma) {
      turmaNome = context.studentDefaultTurma;
    }

    if (!horario && meta.hora) {
      horario = meta.hora.slice(0, 5);
    }
    if (!horario && meta.horario) {
      horario = meta.horario;
    }

    if (!professorNome && meta.professorNome) {
      professorNome = meta.professorNome;
    } else if (!professorNome && context?.studentProfessorNome) {
      professorNome = context.studentProfessorNome;
    }
  }

  // 2. Conquistas
  else if (tipo === 'CONQUISTA_DESBLOQUEADA' || tipo === 'ESTORNO_CONQUISTA' || item.referenciaTipo === 'conquista') {
    categoriaLabel = 'Conquista';
    origemFormatada = isReversal ? 'Estorno de Conquista' : 'Conquista Desbloqueada';
    conquistaNome = meta.conquistaTitulo || meta.titulo || item.descricao?.replace(/^(Conquista desbloqueada:\s*|Estorno de conquista:\s*)/i, '');
  }

  // 3. Metas
  else if (tipo === 'META_CONCLUIDA' || tipo === 'ESTORNO_META' || item.referenciaTipo === 'meta') {
    categoriaLabel = 'Meta';
    origemFormatada = isReversal ? 'Estorno de Meta' : 'Meta Concluída';
    metaNome = meta.metaTitulo || meta.titulo || item.descricao?.replace(/^(Meta automática concluída:\s*|Meta concluída:\s*|Estorno de meta[^:]*:\s*)/i, '');
  }

  // 4. Competições / Medalhas
  else if (tipo.startsWith('MEDALHA_') || tipo === 'ESTORNO_MEDALHA' || item.referenciaTipo === 'historico_medalha') {
    categoriaLabel = 'Competição';
    if (tipo.includes('OURO')) medalhaTipo = 'ouro';
    if (tipo.includes('PRATA')) medalhaTipo = 'prata';
    if (tipo.includes('BRONZE')) medalhaTipo = 'bronze';

    origemFormatada = isReversal
      ? 'Estorno de Medalha'
      : medalhaTipo
      ? `Medalha de ${medalhaTipo.toUpperCase()}`
      : 'Pódio em Competição';

    campeonatoNome = meta.evento || meta.campeonato || meta.torneio;
    if (!campeonatoNome) {
      const matchEvento = item.descricao?.match(/"([^"]+)"/);
      if (matchEvento) {
        campeonatoNome = matchEvento[1];
      }
    }
  }

  // 5. Streaks / Bônus Semanais
  else if (tipo === 'STREAK_SEMANAL_BONUS' || item.categoria === 'frequencia' && tipo.includes('STREAK')) {
    categoriaLabel = 'Bônus';
    origemFormatada = 'Bônus de Semana Ativa';
  }

  // 6. Ajustes Administrativos
  else if (tipo === 'AJUSTE_ADMINISTRATIVO' || item.categoria === 'ajuste') {
    categoriaLabel = 'Ajuste';
    origemFormatada = 'Ajuste Administrativo';
    if (item.autorNome) {
      professorNome = item.autorNome;
    }
  }

  // 7. Resgates
  else if (tipo === 'RESGATE_RECOMPENSA' || tipo === 'ESTORNO_RESGATE' || item.referenciaTipo === 'resgate') {
    categoriaLabel = 'Resgate';
    origemFormatada = isReversal ? 'Estorno de Resgate' : 'Resgate de Recompensa';
  }

  const dataFmt = formatLedgerDate(item.createdAt, { shortMonth: true });
  const dataHoraFmt = formatLedgerDate(item.createdAt, { includeTime: true });

  return {
    ...item,
    origemFormatada,
    categoriaLabel,
    turmaNome,
    horario,
    professorNome,
    conquistaNome,
    metaNome,
    campeonatoNome,
    medalhaTipo,
    isReversal,
    origemRevertidaId: item.transacaoOrigemId || null,
    dataFormatada: dataFmt,
    dataHoraFormatada: dataHoraFmt,
  };
}
