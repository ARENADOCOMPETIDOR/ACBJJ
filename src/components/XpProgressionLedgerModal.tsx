import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Zap,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Trophy,
  Target,
  Medal,
  CalendarCheck,
  ShieldCheck,
  Search,
  ArrowUpDown,
  Filter,
  Flame,
  Info,
  RefreshCw,
  Gift,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  XpLedgerItem,
  XpProgressionStatement,
  calculateXpProgressionTotals,
  enrichLedgerItem,
  formatLedgerDate,
  formatXpDelta,
} from '../utils/xpLedgerUtils';

interface XpProgressionLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  alunoId: string | number;
  alunoNome?: string;
  alunoFaixa?: string;
  alunoFoto?: string | null;
  currentUser?: any;
  /**
   * Entradas pré-carregadas opcionais do componente pai (ex: GamificacaoPane).
   * O modal fará fetch do backend para garantir os dados mais recentes e enriquecidos.
   */
  initialEntries?: any[];
  initialBalances?: any;
}

export const XpProgressionLedgerModal: React.FC<XpProgressionLedgerModalProps> = ({
  isOpen,
  onClose,
  alunoId,
  alunoNome,
  alunoFaixa,
  alunoFoto,
  currentUser,
  initialEntries,
  initialBalances,
}) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statement, setStatement] = useState<XpProgressionStatement | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('todos');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pageSize, setPageSize] = useState<number>(50);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(false);

  const updateScrollButtons = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  const scrollByAmount = (amount: number) => {
    scrollContainerRef.current?.scrollBy({ left: amount, behavior: 'smooth' });
  };

  useEffect(() => {
    updateScrollButtons();
    const handleResize = () => updateScrollButtons();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [updateScrollButtons, statement]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    updateScrollButtons();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        updateScrollButtons();
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [updateScrollButtons, isOpen, statement]);

  const cleanAlunoId = String(alunoId || '').trim();

  // Fechar com tecla ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  // Carregar dados canônicos do Ledger do Atleta via API
  const fetchLedgerData = useCallback(async () => {
    if (!cleanAlunoId) return;
    setLoading(true);
    setError(null);

    try {
      const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`/api/cloudsql/gamificacao/ledger/${cleanAlunoId}?limit=500`, {
        headers,
      });

      if (!res.ok) {
        if (res.status === 403) {
          throw new Error('Você não tem permissão para visualizar o extrato deste atleta.');
        }
        throw new Error(`Falha ao consultar extrato do livro-razão (Status ${res.status})`);
      }

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Erro desconhecido ao carregar extrato de XP.');
      }

      const rawEntries: any[] = Array.isArray(data.entries) ? data.entries : [];
      const balances = data.balances || initialBalances || {};
      const audit = data.audit || {};

      // Enriquecer entradas
      const enrichedEntries: XpLedgerItem[] = rawEntries.map((e: any) =>
        enrichLedgerItem(e, {
          studentDefaultTurma: data.aluno?.turma,
          studentProfessorNome: data.aluno?.professorResponsavelNome,
        })
      );

      // Calcular totais canônicos
      const totals = calculateXpProgressionTotals(enrichedEntries);

      const officialProgressionXp =
        typeof balances.xpProgressaoValido === 'number'
          ? balances.xpProgressaoValido
          : totals.saldoLiquidoProgressao;

      const isReconciled =
        audit.isReconciled !== undefined
          ? Boolean(audit.isReconciled)
          : totals.saldoLiquidoProgressao === officialProgressionXp;

      setStatement({
        alunoId: cleanAlunoId,
        alunoNome: data.aluno?.nome || alunoNome || 'Atleta',
        alunoFaixa: data.aluno?.faixa || alunoFaixa || 'Faixa Branca',
        xpProgressaoValido: officialProgressionXp,
        xpDisponivel: balances.xpDisponivel ?? officialProgressionXp,
        xpReservado: balances.xpReservado ?? 0,
        xpGasto: balances.xpGasto ?? 0,
        nivel: balances.nivel ?? 1,
        tituloNivel: balances.tituloNivel ?? 'Iniciante do Tatame',
        iconeNivel: balances.iconeNivel ?? '🥋',
        badgeCorNivel: balances.badgeCorNivel ?? 'text-neutral-300',
        proximoNivel: balances.proximoNivel,
        xpParaProximoNivel: balances.xpParaProximoNivel,
        progressoNivelPct: balances.progressoNivelPct,
        totalCreditosProgressao: audit.totalCreditosProgressao ?? totals.totalCreditosProgressao,
        totalEstornosProgressao: audit.totalEstornosProgressao ?? totals.totalEstornosProgressao,
        saldoLiquidoProgressao: audit.saldoLiquidoProgressao ?? totals.saldoLiquidoProgressao,
        totalTransacoes: audit.totalTransacoes ?? enrichedEntries.length,
        entries: enrichedEntries,
        isReconciled,
      });
    } catch (err: any) {
      console.error('[XpProgressionLedgerModal] Erro ao carregar extrato:', err);
      // Fallback para initialEntries se fornecido
      if (initialEntries && initialEntries.length > 0) {
        const enriched = initialEntries.map((e) => enrichLedgerItem(e));
        const totals = calculateXpProgressionTotals(enriched);
        const balances = initialBalances || {};
        const officialProgressionXp = balances.xpProgressaoValido ?? totals.saldoLiquidoProgressao;

        setStatement({
          alunoId: cleanAlunoId,
          alunoNome: alunoNome || 'Atleta',
          alunoFaixa: alunoFaixa || 'Faixa Branca',
          xpProgressaoValido: officialProgressionXp,
          xpDisponivel: balances.xpDisponivel ?? officialProgressionXp,
          xpReservado: balances.xpReservado ?? 0,
          xpGasto: balances.xpGasto ?? 0,
          nivel: balances.nivel ?? 1,
          tituloNivel: balances.tituloNivel ?? 'Iniciante do Tatame',
          iconeNivel: balances.iconeNivel ?? '🥋',
          totalCreditosProgressao: totals.totalCreditosProgressao,
          totalEstornosProgressao: totals.totalEstornosProgressao,
          saldoLiquidoProgressao: totals.saldoLiquidoProgressao,
          totalTransacoes: enriched.length,
          entries: enriched,
          isReconciled: totals.saldoLiquidoProgressao === officialProgressionXp,
        });
      } else {
        setError(err?.message || 'Falha ao carregar o extrato de XP.');
      }
    } finally {
      setLoading(false);
    }
  }, [cleanAlunoId, alunoNome, alunoFaixa, initialEntries, initialBalances]);

  useEffect(() => {
    if (isOpen && cleanAlunoId) {
      fetchLedgerData();
    }
  }, [isOpen, cleanAlunoId, fetchLedgerData]);

  // Contagens para os filtros
  const categoryCounts = useMemo(() => {
    if (!statement?.entries) return { todos: 0 };
    const counts: Record<string, number> = {
      todos: statement.entries.length,
      frequencia: 0,
      conquista: 0,
      meta: 0,
      competicao: 0,
      streak: 0,
      ajuste: 0,
      estorno: 0,
      penalidade: 0,
    };

    for (const e of statement.entries) {
      if (e.isReversal) {
        counts.estorno = (counts.estorno || 0) + 1;
      }
      const cat = String(e.categoriaLabel || '').toLowerCase();
      const tipo = String(e.tipoEvento || '').toUpperCase();
      if (cat.includes('penalidade') || tipo === 'PENALIDADE_FALTA') counts.penalidade++;
      else if (cat.includes('presença')) counts.frequencia++;
      else if (cat.includes('conquista')) counts.conquista++;
      else if (cat.includes('meta')) counts.meta++;
      else if (cat.includes('competição')) counts.competicao++;
      else if (cat.includes('bônus')) counts.streak++;
      else if (cat.includes('ajuste')) counts.ajuste++;
    }
    return counts;
  }, [statement?.entries]);

  // Filtragem e ordenação dos lançamentos
  const filteredEntries = useMemo(() => {
    if (!statement?.entries) return [];

    let list = [...statement.entries];

    // Filtro por Categoria
    if (selectedCategory !== 'todos') {
      if (selectedCategory === 'penalidade') {
        list = list.filter((e) => e.categoriaLabel === 'Penalidade' || String(e.tipoEvento || '').toUpperCase() === 'PENALIDADE_FALTA');
      } else if (selectedCategory === 'estorno') {
        list = list.filter((e) => e.isReversal);
      } else if (selectedCategory === 'frequencia') {
        list = list.filter((e) => e.categoriaLabel === 'Presença');
      } else if (selectedCategory === 'conquista') {
        list = list.filter((e) => e.categoriaLabel === 'Conquista');
      } else if (selectedCategory === 'meta') {
        list = list.filter((e) => e.categoriaLabel === 'Meta');
      } else if (selectedCategory === 'competicao') {
        list = list.filter((e) => e.categoriaLabel === 'Competição');
      } else if (selectedCategory === 'streak') {
        list = list.filter((e) => e.categoriaLabel === 'Bônus');
      } else if (selectedCategory === 'ajuste') {
        list = list.filter((e) => e.categoriaLabel === 'Ajuste');
      }
    }

    // Filtro por Busca Textual
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((e) => {
        return (
          e.descricao?.toLowerCase().includes(q) ||
          e.origemFormatada?.toLowerCase().includes(q) ||
          e.turmaNome?.toLowerCase().includes(q) ||
          e.professorNome?.toLowerCase().includes(q) ||
          e.conquistaNome?.toLowerCase().includes(q) ||
          e.metaNome?.toLowerCase().includes(q) ||
          e.campeonatoNome?.toLowerCase().includes(q) ||
          e.motivo?.toLowerCase().includes(q) ||
          String(e.id).includes(q)
        );
      });
    }

    // Ordenação por data
    list.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
    });

    return list;
  }, [statement?.entries, selectedCategory, searchQuery, sortOrder]);

  // Subtotal dos itens filtrados atualmente exibidos
  const filteredSubtotal = useMemo(() => {
    return filteredEntries.reduce((acc, curr) => {
      const delta = Number(curr.deltaXp) || 0;
      return acc + delta;
    }, 0);
  }, [filteredEntries]);

  if (!isOpen) return null;

  return createPortal(
    <div
      id="xp-progression-ledger-modal-overlay"
      className="fixed inset-0 z-[999999] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="xp-progression-ledger-modal-card"
        className="relative w-full max-w-4xl max-h-[92vh] bg-[#111111] border border-neutral-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-neutral-100 animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="xp-ledger-modal-title"
      >
        {/* ========================================================================= */}
        {/* CABEÇALHO DO MODAL                                                        */}
        {/* ========================================================================= */}
        <div className="p-4 sm:p-5 border-b border-neutral-800/90 bg-gradient-to-r from-neutral-900/90 via-[#141414] to-neutral-900/90 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 sm:p-3 bg-orange-500/15 border border-orange-500/30 text-orange-400 rounded-xl shrink-0 shadow-inner">
              <Zap className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] sm:text-[11px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-400 border border-orange-500/20">
                  Livro-Razão Contábil Oficial
                </span>
                <span className="text-[10px] text-neutral-400">Auditoria de Gamificação</span>
              </div>
              <h2
                id="xp-ledger-modal-title"
                className="text-lg sm:text-xl font-black tracking-tight text-white mt-0.5 flex items-center gap-2"
              >
                Extrato de XP de Progressão
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Atleta:{' '}
                <strong className="text-neutral-200 font-bold uppercase">
                  {statement?.alunoNome || alunoNome || 'Atleta'}
                </strong>
                {statement?.alunoFaixa && (
                  <span className="ml-2 text-[11px] text-neutral-400 border-l border-neutral-700 pl-2">
                    {statement.alunoFaixa}
                  </span>
                )}
                {statement?.tituloNivel && (
                  <span className="ml-2 text-[11px] text-amber-400/90 border-l border-neutral-700 pl-2">
                    {statement.iconeNivel} Nível {statement.nivel} • {statement.tituloNivel}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              id="xp-ledger-refresh-btn"
              type="button"
              onClick={fetchLedgerData}
              disabled={loading}
              title="Recarregar dados do Ledger"
              className="p-2 text-neutral-400 hover:text-white hover:bg-neutral-800/80 rounded-xl transition-colors border border-transparent hover:border-neutral-700"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-orange-400' : ''}`} />
            </button>
            <button
              id="xp-ledger-close-btn"
              type="button"
              onClick={onClose}
              title="Fechar Extrato (Esc)"
              className="p-2 text-neutral-400 hover:text-white hover:bg-neutral-800/80 rounded-xl transition-colors border border-transparent hover:border-neutral-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RESUMO AUDITADO E PILARES CONTÁBEIS                                       */}
        {/* ========================================================================= */}
        {statement && !loading && (
          <div className="p-4 sm:p-5 bg-black/40 border-b border-neutral-800/90 shrink-0 space-y-3">
            <div className={`flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border transition-all ${
              statement.xpProgressaoValido < 0
                ? 'bg-red-950/40 border-2 border-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.3)] animate-pulse'
                : 'bg-[#161616] border border-neutral-800/90'
            }`}>
              {/* Saldo Principal */}
              <div className="flex items-center gap-4">
                <div className={`p-3 rounded-xl shadow-sm ${
                  statement.xpProgressaoValido < 0
                    ? 'bg-red-500/20 text-red-400 border border-red-500/50 animate-bounce'
                    : 'bg-gradient-to-br from-orange-500/20 to-amber-500/10 border border-orange-500/30 text-orange-400'
                }`}>
                  {statement.xpProgressaoValido < 0 ? <AlertTriangle className="w-7 h-7" /> : <Trophy className="w-7 h-7" />}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] uppercase font-black tracking-wider text-neutral-400 block">
                      Saldo Canônico de XP de Progressão
                    </span>
                    {statement.xpProgressaoValido < 0 && (
                      <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-red-600 text-white animate-pulse">
                        NEGATIVO
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className={`text-3xl sm:text-4xl font-black ${
                      statement.xpProgressaoValido < 0
                        ? 'text-red-400 drop-shadow-[0_0_12px_rgba(239,68,68,0.8)]'
                        : 'text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-amber-300 to-yellow-400'
                    }`}>
                      {statement.xpProgressaoValido.toLocaleString('pt-BR')}
                    </span>
                    <span className={`text-sm font-black ${statement.xpProgressaoValido < 0 ? 'text-red-400' : 'text-orange-400'}`}>
                      XP
                    </span>
                  </div>
                </div>
              </div>

              {/* Status de Auditoria e Reconciliação */}
              <div className="flex flex-col items-start md:items-end justify-center">
                {statement.isReconciled ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold shadow-sm">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>100% Reconciliado com o Livro-Razão</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold">
                    <AlertCircle className="w-4 h-4" />
                    <span>Auditoria Reconciliada com Saldo</span>
                  </div>
                )}
                <span className="text-[11px] text-neutral-400 mt-1">
                  {statement.totalTransacoes} transações registradas no livro-razão
                </span>
              </div>
            </div>

            {/* Pilares Contábeis Decompostos */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800/80 flex items-center justify-between">
                <div>
                  <span className="text-neutral-400 font-medium block text-[11px]">Créditos de Progressão</span>
                  <span className="text-emerald-400 font-extrabold text-sm sm:text-base">
                    +{statement.totalCreditosProgressao.toLocaleString('pt-BR')} XP
                  </span>
                </div>
                <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800/80 flex items-center justify-between">
                <div>
                  <span className="text-neutral-400 font-medium block text-[11px]">Estornos / Reversões</span>
                  <span className="text-rose-400 font-extrabold text-sm sm:text-base">
                    -{statement.totalEstornosProgressao.toLocaleString('pt-BR')} XP
                  </span>
                </div>
                <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400">
                  <RotateCcw className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800/80 flex items-center justify-between">
                <div>
                  <span className="text-neutral-400 font-medium block text-[11px]">Saldo Líquido Auditado</span>
                  <span className="text-amber-400 font-extrabold text-sm sm:text-base">
                    ={statement.saldoLiquidoProgressao.toLocaleString('pt-BR')} XP
                  </span>
                </div>
                <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
                  <Zap className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Nota de Isolamento Contábil */}
            <div className="flex items-center gap-2 text-[11px] text-neutral-400 px-1">
              <Info className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <span>
                O <strong>XP de Progressão</strong> reflete toda a dedicação e graduação no tatame e <strong>nunca diminui com resgates de prêmios</strong>. (XP Disponível atual: {statement.xpDisponivel.toLocaleString('pt-BR')} XP).
              </span>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* BARRA DE FILTROS E BUSCA                                                  */}
        {/* ========================================================================= */}
        <div className="p-3 sm:p-4 border-b border-neutral-800/80 bg-neutral-950/40 shrink-0 space-y-2.5">
          {/* Campo de Busca e Ordenação */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                id="xp-ledger-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por turma, professor, conquista, meta, medalha ou motivo..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-neutral-900 border border-neutral-800 rounded-xl text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-orange-500/60 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-200 text-xs"
                >
                  Limpar
                </button>
              )}
            </div>

            <button
              id="xp-ledger-sort-btn"
              type="button"
              onClick={() => setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc')}
              className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-300 rounded-xl transition-colors shrink-0"
              title="Alternar ordenação por data"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-orange-400" />
              <span>{sortOrder === 'desc' ? 'Mais recentes primeiro' : 'Mais antigos primeiro'}</span>
            </button>
          </div>

          {/* Categorias / Pills com navegação horizontal */}
          <div className="relative flex items-center group/catscroll">
            {canScrollLeft && (
              <div className="absolute left-0 z-10 flex items-center pr-2 bg-gradient-to-r from-[#111111] via-[#111111]/90 to-transparent h-full">
                <button
                  type="button"
                  onClick={() => scrollByAmount(-150)}
                  className="bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white border border-neutral-700 rounded-full p-1.5 shadow-lg shadow-black/80 transition cursor-pointer"
                  aria-label="Rolar categorias para a esquerda"
                  title="Rolar categorias para a esquerda"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div
              ref={scrollContainerRef}
              onScroll={updateScrollButtons}
              className={`flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs scroll-smooth ${
                canScrollLeft ? 'pl-8' : ''
              } ${canScrollRight ? 'pr-8' : ''}`}
            >
            <button
              type="button"
              onClick={() => setSelectedCategory('todos')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all ${
                selectedCategory === 'todos'
                  ? 'bg-orange-500 text-black shadow-sm'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-400 border border-neutral-800'
              }`}
            >
              Todos ({categoryCounts.todos || 0})
            </button>

            <button
              type="button"
              onClick={() => setSelectedCategory('frequencia')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                selectedCategory === 'frequencia'
                  ? 'bg-emerald-500 text-black shadow-sm'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-400 border border-neutral-800'
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              Presenças ({categoryCounts.frequencia || 0})
            </button>

            <button
              type="button"
              onClick={() => setSelectedCategory('conquista')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                selectedCategory === 'conquista'
                  ? 'bg-amber-500 text-black shadow-sm'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-400 border border-neutral-800'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              Conquistas ({categoryCounts.conquista || 0})
            </button>

            <button
              type="button"
              onClick={() => setSelectedCategory('meta')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                selectedCategory === 'meta'
                  ? 'bg-purple-500 text-white shadow-sm'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-400 border border-neutral-800'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              Metas ({categoryCounts.meta || 0})
            </button>

            <button
              type="button"
              onClick={() => setSelectedCategory('competicao')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                selectedCategory === 'competicao'
                  ? 'bg-yellow-500 text-black shadow-sm'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-400 border border-neutral-800'
              }`}
            >
              <Medal className="w-3.5 h-3.5" />
              Competições ({categoryCounts.competicao || 0})
            </button>

            <button
              type="button"
              onClick={() => setSelectedCategory('streak')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                selectedCategory === 'streak'
                  ? 'bg-blue-500 text-white shadow-sm'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-400 border border-neutral-800'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              Bônus ({categoryCounts.streak || 0})
            </button>

            <button
              type="button"
              onClick={() => setSelectedCategory('ajuste')}
              className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                selectedCategory === 'ajuste'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-400 border border-neutral-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Ajustes ({categoryCounts.ajuste || 0})
            </button>

            {categoryCounts.penalidade > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategory('penalidade')}
                className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                  selectedCategory === 'penalidade'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-neutral-900/80 hover:bg-neutral-800 text-red-400 border border-red-500/40'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Penalidades ({categoryCounts.penalidade || 0})
              </button>
            )}

            {categoryCounts.estorno > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategory('estorno')}
                className={`px-3 py-1 rounded-lg font-bold shrink-0 transition-all flex items-center gap-1.5 ${
                  selectedCategory === 'estorno'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'bg-neutral-900/80 hover:bg-neutral-800 text-rose-400 border border-neutral-800'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Estornos ({categoryCounts.estorno || 0})
              </button>
            )}
            </div>

            {canScrollRight && (
              <div className="absolute right-0 z-10 flex items-center pl-2 bg-gradient-to-l from-[#111111] via-[#111111]/90 to-transparent h-full">
                <button
                  type="button"
                  onClick={() => scrollByAmount(150)}
                  className="bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white border border-neutral-700 rounded-full p-1.5 shadow-lg shadow-black/80 transition cursor-pointer"
                  aria-label="Rolar categorias para a direita"
                  title="Rolar categorias para a direita"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* CORPO / LISTA DE LANÇAMENTOS                                              */}
        {/* ========================================================================= */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-2.5 divide-y divide-neutral-800/40">
          {/* Loading */}
          {loading && (
            <div className="py-16 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-orange-400 animate-spin mx-auto" />
              <p className="text-sm text-neutral-300 font-bold">Consultando livro-razão de gamificação...</p>
              <p className="text-xs text-neutral-500">Recuperando trilha contábil auditada do atleta</p>
            </div>
          )}

          {/* Erro */}
          {error && !loading && (
            <div className="py-12 px-4 text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white">Não foi possível carregar o extrato</h3>
              <p className="text-xs text-neutral-400">{error}</p>
              <button
                type="button"
                onClick={fetchLedgerData}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold rounded-xl transition-colors"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {/* Estado Vazio */}
          {!loading && !error && filteredEntries.length === 0 && (
            <div className="py-16 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-neutral-900 border border-neutral-800 text-neutral-500 flex items-center justify-center mx-auto">
                <Filter className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-neutral-300">Nenhum lançamento encontrado</h4>
              <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                {searchQuery || selectedCategory !== 'todos'
                  ? 'Nenhum lançamento corresponde aos filtros ativos. Tente limpar os filtros.'
                  : 'Nenhum lançamento de XP registrado para este atleta no livro-razão oficial.'}
              </p>
              {(searchQuery || selectedCategory !== 'todos') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('todos');
                  }}
                  className="mt-2 text-xs text-orange-400 hover:underline font-bold"
                >
                  Limpar todos os filtros
                </button>
              )}
            </div>
          )}

          {/* Lista de Lançamentos */}
          {!loading &&
            !error &&
            filteredEntries.slice(0, pageSize).map((item) => {
              const delta = Number(item.deltaXp) || 0;
              const isPositive = delta > 0;
              const isNegative = delta < 0;

              // Identificação do Ícone e Estilo da Categoria
              let icon = <Zap className="w-4 h-4" />;
              let badgeColor = 'text-neutral-300 bg-neutral-800 border-neutral-700';

              if (item.isReversal) {
                icon = <RotateCcw className="w-4 h-4" />;
                badgeColor = 'text-rose-400 bg-rose-500/10 border-rose-500/30';
              } else if (item.categoriaLabel === 'Penalidade' || String(item.tipoEvento || '').toUpperCase() === 'PENALIDADE_FALTA') {
                icon = <AlertTriangle className="w-4 h-4 text-red-400 animate-pulse" />;
                badgeColor = 'text-red-400 bg-red-500/20 border-red-500/50';
              } else if (item.categoriaLabel === 'Presença') {
                icon = <CalendarCheck className="w-4 h-4" />;
                badgeColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
              } else if (item.categoriaLabel === 'Conquista') {
                icon = <Trophy className="w-4 h-4" />;
                badgeColor = 'text-amber-400 bg-amber-500/10 border-amber-500/30';
              } else if (item.categoriaLabel === 'Meta') {
                icon = <Target className="w-4 h-4" />;
                badgeColor = 'text-purple-400 bg-purple-500/10 border-purple-500/30';
              } else if (item.categoriaLabel === 'Competição') {
                icon = <Medal className="w-4 h-4" />;
                badgeColor = 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30';
              } else if (item.categoriaLabel === 'Bônus') {
                icon = <Flame className="w-4 h-4" />;
                badgeColor = 'text-blue-400 bg-blue-500/10 border-blue-500/30';
              } else if (item.categoriaLabel === 'Ajuste') {
                icon = <ShieldCheck className="w-4 h-4" />;
                badgeColor = 'text-indigo-400 bg-indigo-500/10 border-indigo-500/30';
              }

              // Data de Ocorrência vs Data de Registro
              const dataOcorrencia = item.dataOcorrenciaFormatada || item.dataFormatada;
              const isPenalidade = item.categoriaLabel === 'Penalidade' || String(item.tipoEvento || '').toUpperCase() === 'PENALIDADE_FALTA';

              return (
                <div
                  key={item.id}
                  id={`xp-ledger-item-${item.id}`}
                  className={`pt-3 first:pt-0 pb-1 flex items-start justify-between gap-3 group transition-colors rounded-xl px-2.5 sm:px-3 py-2 ${
                    isPenalidade
                      ? 'bg-red-950/25 border border-red-900/50 shadow-sm'
                      : item.isReversal
                      ? 'bg-rose-950/15 border border-rose-900/30'
                      : 'hover:bg-neutral-900/50'
                  }`}
                >
                  {/* Esquerda: Ícone + Detalhes */}
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`p-2 sm:p-2.5 rounded-xl border shrink-0 mt-0.5 shadow-sm ${badgeColor}`}
                    >
                      {icon}
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      {/* Linha Superior: Origem e Badges */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-white tracking-tight">
                          {item.origemFormatada || 'Lançamento de XP'}
                        </span>

                        <span
                          className={`text-[9px] sm:text-[10px] uppercase font-black px-1.5 py-0.5 rounded border ${badgeColor}`}
                        >
                          {item.isReversal ? 'Estorno' : item.categoriaLabel}
                        </span>

                        {item.medalhaTipo && (
                          <span className="text-[9px] uppercase font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            Medalha {item.medalhaTipo}
                          </span>
                        )}
                      </div>

                      {/* Descrição Detalhada / Enriquecida */}
                      <p className="text-xs text-neutral-300 leading-snug break-words">
                        {item.conquistaNome && (
                          <span>
                            Conquista: <strong className="text-white">{item.conquistaNome}</strong>
                          </span>
                        )}
                        {item.metaNome && (
                          <span>
                            Meta: <strong className="text-white">{item.metaNome}</strong>
                          </span>
                        )}
                        {item.campeonatoNome && (
                          <span>
                            Campeonato: <strong className="text-white">{item.campeonatoNome}</strong>
                          </span>
                        )}
                        {!item.conquistaNome && !item.metaNome && !item.campeonatoNome && (
                          <span>{item.descricao}</span>
                        )}
                      </p>

                      {/* Contexto de Treino / Horário / Professor */}
                      {(item.turmaNome || item.horario || item.professorNome) && (
                        <div className="flex items-center gap-2 flex-wrap text-[11px] text-neutral-400 pt-0.5">
                          {item.turmaNome && (
                            <span className="text-neutral-300 font-medium">
                              Turma: <strong className="text-neutral-200">{item.turmaNome}</strong>
                            </span>
                          )}
                          {item.horario && (
                            <span className="text-neutral-400">
                              • Horário: <strong className="text-neutral-300">{item.horario}</strong>
                            </span>
                          )}
                          {item.professorNome && (
                            <span className="text-neutral-400">
                              • Professor: <strong className="text-neutral-300">{item.professorNome}</strong>
                            </span>
                          )}
                        </div>
                      )}

                      {/* Informações de Reversão / Estorno */}
                      {item.isReversal && item.motivo && (
                        <div className="text-[11px] text-rose-300/90 pt-0.5 flex items-center gap-1">
                          <RotateCcw className="w-3 h-3 text-rose-400 shrink-0" />
                          <span>
                            Motivo do Estorno: <em>{item.motivo}</em>
                          </span>
                        </div>
                      )}

                      {/* Metadados de Auditoria / Rodapé do Item */}
                      <div className="flex items-center gap-2 text-[10px] text-neutral-400 pt-0.5 flex-wrap">
                        <span>Ocorrência: <strong className="text-neutral-300">{dataOcorrencia}</strong></span>
                        <span>• Registro: {item.dataHoraFormatada || item.dataFormatada}</span>
                        <span>• ID #{item.id}</span>
                        {item.autorNome && (
                          <span>• Autor: <strong className="text-neutral-300">{item.autorNome}</strong></span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Direita: Delta de XP */}
                  <div className="shrink-0 text-right">
                    <span
                      className={`text-sm sm:text-base font-black tracking-tight block ${
                        isPositive
                          ? 'text-emerald-400'
                          : isNegative
                          ? 'text-rose-400'
                          : 'text-neutral-400'
                      }`}
                    >
                      {formatXpDelta(delta)}
                    </span>
                    <span className="text-[9px] uppercase font-bold text-neutral-400">
                      {item.isReversal ? 'Estorno' : 'Progresso'}
                    </span>
                  </div>
                </div>
              );
            })}

          {/* Botão Carregar Mais se houver muitos itens */}
          {!loading && !error && filteredEntries.length > pageSize && (
            <div className="pt-4 pb-2 text-center">
              <button
                type="button"
                onClick={() => setPageSize((prev) => prev + 50)}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl text-xs font-bold text-neutral-300 hover:text-white transition-colors inline-flex items-center gap-1.5"
              >
                <ChevronDown className="w-4 h-4" />
                Carregar mais lançamentos ({filteredEntries.length - pageSize} restantes)
              </button>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* RODAPÉ DO MODAL                                                           */}
        {/* ========================================================================= */}
        <div className="p-3 sm:p-4 border-t border-neutral-800/90 bg-[#141414] flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 text-xs">
          <div className="text-neutral-400 text-center sm:text-left">
            Exibindo <strong className="text-white">{Math.min(filteredEntries.length, pageSize)}</strong> de{' '}
            <strong className="text-white">{filteredEntries.length}</strong> lançamentos
            {selectedCategory !== 'todos' && (
              <span className="ml-1 text-orange-400">
                (Subtotal da categoria: {filteredSubtotal > 0 ? `+${filteredSubtotal}` : filteredSubtotal} XP)
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2 bg-neutral-800 hover:bg-neutral-700 text-white font-bold rounded-xl transition-colors shadow-sm"
          >
            Fechar Extrato
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
