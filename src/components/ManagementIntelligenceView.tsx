import React, { useState } from 'react';
import {
  DashboardFilterState,
  DashboardPeriod,
  ExecutiveDashboardData,
  KPIExplanation,
} from '../utils/managementAnalytics';
import {
  Users,
  TrendingUp,
  UserCheck,
  Calendar,
  AlertTriangle,
  FileText,
  CheckSquare,
  Trophy,
  Flame,
  Award,
  Shield,
  Layers,
  ChevronRight,
  ChevronDown,
  Info,
  Filter,
  RefreshCw,
  Clock,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  FileWarning,
  HelpCircle,
  ExternalLink,
  Target,
  Sparkles,
} from 'lucide-react';
import { ClassUnit, UserRole } from '../types';

interface ManagementIntelligenceViewProps {
  analytics: ExecutiveDashboardData;
  filters: DashboardFilterState;
  onFilterChange: (newFilters: Partial<DashboardFilterState>) => void;
  turmas?: ClassUnit[];
  professores?: Array<{ id: number | string; nome: string }>;
  onNavigateToTab?: (tabId: string, subTabId?: string) => void;
  currentUserRole?: UserRole;
}

export const KPI_EXPLANATIONS: Record<string, KPIExplanation> = {
  totalCadastrados: {
    significado: 'Volume total de atletas operacionais cadastrados no sistema.',
    calculo: 'Contagem direta de registros de alunos ativos e inativos vinculados ao escopo.',
    periodo: 'Histórico acumulado.',
  },
  alunosAtivos: {
    significado: 'Atletas matriculados e com status ativo para treinos e check-ins.',
    calculo: 'Alunos com flag "ativo = true" excluindo contas administrativas.',
    periodo: 'Momento atual.',
  },
  crescimentoLiquido: {
    significado: 'Saldo real de evolução da base (novas entradas menos saídas).',
    calculo: '(Novos Alunos no Período) - (Alunos Inativados/Desligados no Período).',
    periodo: 'Período selecionado no filtro.',
  },
  presencasPeriodo: {
    significado: 'Total de treinos realizados e validados na academia.',
    calculo: 'Soma de check-ins com status "confirmado" com data dentro do período.',
    periodo: 'Período selecionado no filtro.',
  },
  frequenciaMedia: {
    significado: 'Taxa média de aproveitamento e assiduidade dos atletas.',
    calculo: 'Média ponderada de presenças em relação à grade de treinos esperada.',
    periodo: 'Período selecionado no filtro.',
  },
  alunosRiscoAlto: {
    significado: 'Atletas com alta probabilidade de evasão detectados pelo motor preditivo do Bloco 1.',
    calculo: 'Mais de 14 dias sem treinar OU queda >50% de frequência no ciclo recente.',
    periodo: 'Últimos 30 dias analisados.',
  },
  taxaRecuperacao: {
    significado: 'Eficácia das ações de retenção e contato preventivo com alunos em risco.',
    calculo: '(Alunos Recuperados / Total de Alunos em Risco Abordados) * 100.',
    periodo: 'Histórico de retenção.',
  },
  renovacoes7Dias: {
    significado: 'Contratos ou planos que expiram nos próximos 7 dias e exigem contato urgente.',
    calculo: 'Registros de renovação com vencimento entre hoje e D+7.',
    periodo: 'Próximos 7 dias.',
  },
  documentosPendentes: {
    significado: 'Atestados médicos, RG ou termos pendentes de envio pelo aluno.',
    calculo: 'Documentos do aluno com status "pendente".',
    periodo: 'Situação atual.',
  },
  tarefasAtrasadas: {
    significado: 'Pendências operacionais da academia com prazo de resolução vencido.',
    calculo: 'Tarefas na fila com dataLimite anterior a hoje e status diferente de "concluida".',
    periodo: 'Situação atual.',
  },
  xpGamificacao: {
    significado: 'Pontuação total de experiência gerada pelo engajamento dos alunos.',
    calculo: 'Soma de XP por check-ins, medalhas, metas cumpridas e conquistas.',
    periodo: 'Histórico acumulado.',
  },
  ocupacaoMedia: {
    significado: 'Percentual de vagas preenchidas nas turmas e horários da academia.',
    calculo: '(Total de Alunos Matriculados / Capacidade Máxima das Turmas) * 100.',
    periodo: 'Grade horária atual.',
  },
};

export default function ManagementIntelligenceView({
  analytics,
  filters,
  onFilterChange,
  turmas = [],
  professores = [],
  onNavigateToTab,
  currentUserRole = 'admin',
}: ManagementIntelligenceViewProps) {
  const [activeKpiInfo, setActiveKpiInfo] = useState<string | null>(null);
  const [activeAnalyticsSubTab, setActiveAnalyticsSubTab] = useState<
    'visaoGeral' | 'alunos' | 'frequencia' | 'retencao' | 'operacao' | 'turmas' | 'gamificacao'
  >('visaoGeral');

  const isTeacher = currentUserRole === 'professor' || currentUserRole === 'instrutor';

  // Period Options
  const periodOptions: Array<{ id: DashboardPeriod; label: string }> = [
    { id: 'hoje', label: 'Hoje' },
    { id: 'semana', label: 'Esta Semana' },
    { id: 'mes', label: 'Este Mês' },
    { id: 'trimestre', label: 'Trimestre' },
    { id: 'semestre', label: 'Semestre' },
    { id: 'ano', label: 'Ano' },
  ];

  return (
    <div className="space-y-6 text-left animate-fade-in font-sans">
      {/* 1. TOP BAR: FILTROS MULTIDIMENSIONAIS */}
      <div className="bg-[#141414] p-4 sm:p-5 rounded-2xl border border-neutral-800 shadow-md">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Período Selector */}
          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <div className="flex items-center gap-1.5 text-xs text-neutral-400 font-bold uppercase tracking-wider shrink-0">
              <Calendar className="w-4 h-4 text-orange-500" />
              <span>Período:</span>
            </div>
            <div className="flex items-center bg-[#0c0c0c] p-1 rounded-xl border border-neutral-850 overflow-x-auto scrollbar-none w-full sm:w-auto">
              {periodOptions.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => onFilterChange({ periodo: opt.id })}
                  className={`flex-1 sm:flex-initial py-1.5 px-3 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer text-center ${
                    filters.periodo === opt.id
                      ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-sm font-black'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Secondary Select Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:flex xl:items-center gap-2">
            {/* Turma Filter */}
            <div className="relative flex items-center bg-[#0c0c0c] px-3 py-2 rounded-xl border border-neutral-850 hover:border-neutral-700 focus-within:border-orange-500/50 transition min-w-[150px]">
              <Layers className="w-3.5 h-3.5 text-neutral-400 shrink-0 mr-2" />
              <select
                value={filters.turmaId || 'todas'}
                onChange={(e) => onFilterChange({ turmaId: e.target.value })}
                aria-label="Filtrar por Turma"
                className="bg-transparent text-xs text-white font-medium focus:outline-none cursor-pointer w-full pr-5 appearance-none"
              >
                <option value="todas" className="bg-[#141414] text-white">Todas as Turmas</option>
                {turmas.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#141414] text-white">
                    {t.nome}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-neutral-500 absolute right-2.5 pointer-events-none" />
            </div>

            {/* Professor Filter (Admins only) */}
            {!isTeacher && professores.length > 0 && (
              <div className="relative flex items-center bg-[#0c0c0c] px-3 py-2 rounded-xl border border-neutral-850 hover:border-neutral-700 focus-within:border-orange-500/50 transition min-w-[150px]">
                <Users className="w-3.5 h-3.5 text-neutral-400 shrink-0 mr-2" />
                <select
                  value={filters.professorId || 'todos'}
                  onChange={(e) => onFilterChange({ professorId: e.target.value })}
                  aria-label="Filtrar por Professor"
                  className="bg-transparent text-xs text-white font-medium focus:outline-none cursor-pointer w-full pr-5 appearance-none"
                >
                  <option value="todos" className="bg-[#141414] text-white">Todos os Mestres</option>
                  {professores.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#141414] text-white">
                      {p.nome}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-neutral-500 absolute right-2.5 pointer-events-none" />
              </div>
            )}

            {/* Faixa Filter */}
            <div className="relative flex items-center bg-[#0c0c0c] px-3 py-2 rounded-xl border border-neutral-850 hover:border-neutral-700 focus-within:border-orange-500/50 transition min-w-[150px]">
              <Shield className="w-3.5 h-3.5 text-neutral-400 shrink-0 mr-2" />
              <select
                value={filters.faixa || 'todas'}
                onChange={(e) => onFilterChange({ faixa: e.target.value })}
                aria-label="Filtrar por Graduação"
                className="bg-transparent text-xs text-white font-medium focus:outline-none cursor-pointer w-full pr-5 appearance-none"
              >
                <option value="todas" className="bg-[#141414] text-white">Todas Graduações</option>
                <option value="branca" className="bg-[#141414] text-white">Faixa Branca</option>
                <option value="cinza" className="bg-[#141414] text-white">Faixa Cinza</option>
                <option value="amarela" className="bg-[#141414] text-white">Faixa Amarela</option>
                <option value="laranja" className="bg-[#141414] text-white">Faixa Laranja</option>
                <option value="verde" className="bg-[#141414] text-white">Faixa Verde</option>
                <option value="azul" className="bg-[#141414] text-white">Faixa Azul</option>
                <option value="roxa" className="bg-[#141414] text-white">Faixa Roxa</option>
                <option value="marrom" className="bg-[#141414] text-white">Faixa Marrom</option>
                <option value="preta" className="bg-[#141414] text-white">Faixa Preta</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-neutral-500 absolute right-2.5 pointer-events-none" />
            </div>

            {/* Reset Filters */}
            {(filters.turmaId !== 'todas' || filters.professorId !== 'todos' || filters.faixa !== 'todas') && (
              <button
                onClick={() => onFilterChange({ turmaId: 'todas', professorId: 'todos', faixa: 'todas', statusAluno: 'todos' })}
                className="flex items-center justify-center gap-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer shrink-0"
                title="Limpar filtros"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Limpar</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. ALERTAS EXECUTIVOS & AÇÕES RÁPIDAS (Se houver pendências reais) */}
      {analytics.alertasExecutivos.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <span>Alertas Executivos & Atenção Imediata</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {analytics.alertasExecutivos.map((alert) => (
              <div
                key={alert.id}
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                  alert.nivel === 'urgente'
                    ? 'bg-red-950/20 border-red-800/40 text-red-200'
                    : alert.nivel === 'alto'
                    ? 'bg-amber-950/20 border-amber-800/40 text-amber-200'
                    : alert.nivel === 'info'
                    ? 'bg-emerald-950/20 border-emerald-800/40 text-emerald-200'
                    : 'bg-neutral-900/40 border-neutral-800 text-neutral-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full ${alert.nivel === 'urgente' ? 'bg-red-500 animate-ping' : alert.nivel === 'alto' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                      {alert.titulo}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      alert.nivel === 'urgente' ? 'bg-red-500/20 text-red-400' : alert.nivel === 'alto' ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'
                    }`}>
                      {alert.count} {alert.count === 1 ? 'item' : 'itens'}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 leading-relaxed mb-4">
                    {alert.descricao}
                  </p>
                </div>

                {(onNavigateToTab || alert.targetTab === 'gestaoInteligencia') && (
                  <button
                    onClick={() => {
                      if (alert.targetTab === 'gestaoInteligencia' && alert.targetSubTab) {
                        setActiveAnalyticsSubTab(alert.targetSubTab as any);
                      } else if (onNavigateToTab) {
                        onNavigateToTab(alert.targetTab, alert.targetSubTab);
                      }
                    }}
                    className="flex items-center justify-between w-full py-2 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-xs font-bold text-white transition group cursor-pointer"
                  >
                    <span>{alert.acaoTexto}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-neutral-500 group-hover:text-white group-hover:translate-x-0.5 transition-transform" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. INSIGHTS DE GESTÃO AUTOMATIZADOS (Baseados em dados reais) */}
      {analytics.insightsGestao.length > 0 && (
        <div className="bg-gradient-to-r from-orange-950/30 via-neutral-900/60 to-neutral-900/40 p-4 sm:p-5 rounded-2xl border border-orange-900/30 shadow-md">
          <div className="flex items-center gap-2 text-xs font-bold text-orange-400 uppercase tracking-wider mb-3">
            <Sparkles className="w-4 h-4 text-orange-500 shrink-0" />
            <span>Inteligência & Diagnóstico do Tatame</span>
          </div>
          <div className={`grid gap-2.5 ${
            analytics.insightsGestao.length === 1
              ? 'grid-cols-1'
              : analytics.insightsGestao.length === 2
              ? 'grid-cols-1 md:grid-cols-2'
              : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
          }`}>
            {analytics.insightsGestao.map((insight, idx) => (
              <div key={idx} className="flex items-start gap-2.5 bg-[#0c0c0c]/90 p-3.5 rounded-xl border border-neutral-850 text-xs text-neutral-300 leading-relaxed shadow-sm">
                <span className="text-orange-500 font-black text-sm leading-none mt-0.5">•</span>
                <span className="flex-1">{insight}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. SUB-TAB SWITCHER DA INTELIGÊNCIA */}
      <div className="bg-[#141414] p-1.5 rounded-2xl border border-neutral-800 shadow-md">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-1.5">
          {[
            { id: 'visaoGeral', label: 'Visão Executiva 360°', icon: Target },
            { id: 'alunos', label: 'Alunos & Crescimento', icon: Users },
            { id: 'frequencia', label: 'Frequência & Presença', icon: Clock },
            { id: 'retencao', label: 'Retenção & Renovações', icon: Shield },
            { id: 'operacao', label: 'Operação & Documentos', icon: FileText },
            { id: 'turmas', label: 'Turmas & Ocupação', icon: Layers },
            { id: 'gamificacao', label: 'Engajamento & Gamificação', icon: Flame },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeAnalyticsSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveAnalyticsSubTab(tab.id as any)}
                title={tab.label}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs transition-all cursor-pointer text-center min-w-0 w-full ${
                  active
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md font-extrabold'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60 font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. CONTEÚDO DINÂMICO CONFORME SUB-TAB */}

      {/* SUBTAB 1: VISÃO GERAL 360° */}
      {activeAnalyticsSubTab === 'visaoGeral' && (
        <div className="space-y-6">
          {/* Bento Grid Principal de Indicadores */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {/* KPI 1: Total Alunos */}
            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative group">
              <div className="flex items-center justify-between text-neutral-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Base Alunos</span>
                <button
                  onClick={() => setActiveKpiInfo('totalCadastrados')}
                  className="text-neutral-500 hover:text-orange-400 transition"
                  title="Significado e cálculo"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-2xl font-black text-white tracking-tight">
                {analytics.totalCadastrados}
              </div>
              <div className="flex items-center gap-1 mt-1 text-[11px] text-emerald-400 font-medium">
                <span>{analytics.alunosAtivos} ativos</span>
                <span className="text-neutral-600">•</span>
                <span className="text-neutral-500">{analytics.alunosInativos} inativos</span>
              </div>
            </div>

            {/* KPI 2: Crescimento Líquido */}
            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative group">
              <div className="flex items-center justify-between text-neutral-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Crescimento</span>
                <button
                  onClick={() => setActiveKpiInfo('crescimentoLiquido')}
                  className="text-neutral-500 hover:text-orange-400 transition"
                  title="Significado e cálculo"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className={`text-2xl font-black tracking-tight flex items-center gap-1 ${
                analytics.crescimentoLiquido >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}>
                {analytics.crescimentoLiquido > 0 ? `+${analytics.crescimentoLiquido}` : analytics.crescimentoLiquido}
                {analytics.crescimentoLiquido >= 0 ? (
                  <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 text-red-400" />
                )}
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">
                +{analytics.novosNoPeriodo} novos no período
              </div>
            </div>

            {/* KPI 3: Presenças no Período */}
            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative group">
              <div className="flex items-center justify-between text-neutral-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Presenças</span>
                <button
                  onClick={() => setActiveKpiInfo('presencasPeriodo')}
                  className="text-neutral-500 hover:text-orange-400 transition"
                  title="Significado e cálculo"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-2xl font-black text-white tracking-tight">
                {analytics.presencasPeriodoAtual}
              </div>
              <div className="flex items-center gap-1 mt-1 text-[11px] text-orange-400 font-medium">
                <span>{analytics.presencasHoje} hoje</span>
                {analytics.checkinsPendentesHoje > 0 && (
                  <span className="text-amber-400 font-bold">({analytics.checkinsPendentesHoje} pend.)</span>
                )}
              </div>
            </div>

            {/* KPI 4: Risco de Evasão */}
            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative group">
              <div className="flex items-center justify-between text-neutral-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Risco Evasão</span>
                <button
                  onClick={() => setActiveKpiInfo('alunosRiscoAlto')}
                  className="text-neutral-500 hover:text-orange-400 transition"
                  title="Significado e cálculo"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className={`text-2xl font-black tracking-tight ${
                analytics.alunosRiscoAlto > 0 ? 'text-red-400' : 'text-neutral-300'
              }`}>
                {analytics.alunosRiscoAlto}
              </div>
              <div className="text-[11px] text-neutral-400 mt-1 flex items-center gap-1">
                <span className="text-amber-400 font-medium">{analytics.alunosRiscoMedio} médio</span>
                <span className="text-neutral-600">•</span>
                <span className="text-emerald-400">{analytics.alunosRecuperados} recup.</span>
              </div>
            </div>

            {/* KPI 5: Renovações Vencendo */}
            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative group">
              <div className="flex items-center justify-between text-neutral-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Renovações</span>
                <button
                  onClick={() => setActiveKpiInfo('renovacoes7Dias')}
                  className="text-neutral-500 hover:text-orange-400 transition"
                  title="Significado e cálculo"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-2xl font-black text-amber-400 tracking-tight">
                {analytics.renovacoesVencendo7Dias + analytics.renovacoesVencendo15Dias}
              </div>
              <div className="text-[11px] text-neutral-400 mt-1">
                {analytics.renovacoesVencendo7Dias} em 7d / {analytics.renovacoesVencendo30Dias} em 30d
              </div>
            </div>

            {/* KPI 6: Fila de Tarefas & Docs */}
            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative group">
              <div className="flex items-center justify-between text-neutral-400 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">Tarefas & Docs</span>
                <button
                  onClick={() => setActiveKpiInfo('tarefasAtrasadas')}
                  className="text-neutral-500 hover:text-orange-400 transition"
                  title="Significado e cálculo"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-2xl font-black text-white tracking-tight">
                {analytics.tarefasPendentesTotal}
              </div>
              <div className="text-[11px] text-neutral-400 mt-1 flex items-center gap-1">
                {analytics.tarefasAtrasadas > 0 ? (
                  <span className="text-red-400 font-bold">{analytics.tarefasAtrasadas} atrasadas</span>
                ) : (
                  <span className="text-emerald-400 font-medium">Em dia</span>
                )}
                <span className="text-neutral-600">•</span>
                <span className="text-orange-400">{analytics.documentosPendentes} docs</span>
              </div>
            </div>
          </div>

          {/* Gráficos de Evolução (Barras puras com CSS limpo e matemático) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Gráfico 1: Evolução da Base de Alunos */}
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-bold text-white uppercase tracking-wider">Evolução da Base (Últimos 6 Meses)</h4>
                  <p className="text-xs text-neutral-400 mt-0.5">Saldo real de matrículas acumuladas vs novas entradas</p>
                </div>
                <span className="text-xs font-bold text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
                  {analytics.crescimentoPercentual >= 0 ? '+' : ''}{analytics.crescimentoPercentual}% no período
                </span>
              </div>

              <div className="space-y-3 pt-2">
                {analytics.evolucaoCrescimento.map((pt, i) => {
                  const maxBase = Math.max(...analytics.evolucaoCrescimento.map((p) => p.baseFinal), 1);
                  const barWidth = pt.baseFinal > 0
                    ? Math.min(100, Math.max(6, Math.round((pt.baseFinal / maxBase) * 100)))
                    : 0;
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-neutral-300">{pt.label}</span>
                        <div className="flex items-center gap-2">
                          {pt.novos > 0 ? (
                            <span className="text-emerald-400 text-[11px] font-bold">+{pt.novos} novos</span>
                          ) : (
                            <span className="text-neutral-500 text-[11px]">+0 novos</span>
                          )}
                          {pt.saidas > 0 && <span className="text-red-400 text-[11px]">-{pt.saidas} saídas</span>}
                          <span className={`font-black text-xs ml-1 ${pt.baseFinal > 0 ? 'text-white' : 'text-neutral-500'}`}>
                            {pt.baseFinal} {pt.baseFinal === 1 ? 'aluno' : 'alunos'}
                          </span>
                        </div>
                      </div>
                      <div className="h-2.5 w-full bg-neutral-900 rounded-full overflow-hidden flex">
                        {barWidth > 0 ? (
                          <div
                            style={{ width: `${barWidth}%` }}
                            className="bg-gradient-to-r from-orange-500 to-red-600 rounded-full transition-all duration-500"
                          />
                        ) : (
                          <div className="w-0" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Gráfico 2: Evolução de Presenças nos Treinos */}
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-bold text-white uppercase tracking-wider">Volume de Treinos & Presenças</h4>
                  <p className="text-xs text-neutral-400 mt-0.5">Histórico mensal de check-ins validados no tatame</p>
                </div>
                <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                  {analytics.presencasPeriodoAtual} {analytics.presencasPeriodoAtual === 1 ? 'presença' : 'presenças'} no período
                </span>
              </div>

              <div className="space-y-3 pt-2">
                {analytics.evolucaoFrequencia.map((pt, i) => {
                  const maxPres = Math.max(...analytics.evolucaoFrequencia.map((p) => p.presencasAtual), 1);
                  const barWidth = pt.presencasAtual > 0
                    ? Math.min(100, Math.max(6, Math.round((pt.presencasAtual / maxPres) * 100)))
                    : 0;
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-neutral-300">{pt.label}</span>
                        <div className="flex items-center gap-2">
                          {pt.presencasAnterior > 0 && (
                            <span className="text-neutral-500 text-[11px]">Ano ant: {pt.presencasAnterior}</span>
                          )}
                          <span className={`font-black text-xs ${pt.presencasAtual > 0 ? 'text-orange-400' : 'text-neutral-500'}`}>
                            {pt.presencasAtual} {pt.presencasAtual === 1 ? 'check-in' : 'check-ins'}
                          </span>
                        </div>
                      </div>
                      <div className="h-2.5 w-full bg-neutral-900 rounded-full overflow-hidden flex">
                        {barWidth > 0 ? (
                          <div
                            style={{ width: `${barWidth}%` }}
                            className="bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all duration-500"
                          />
                        ) : (
                          <div className="w-0" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: ALUNOS & CRESCIMENTO */}
      {activeAnalyticsSubTab === 'alunos' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">Total Cadastrados</span>
              <div className="text-3xl font-black text-white mt-1">{analytics.totalCadastrados}</div>
              <p className="text-xs text-neutral-500 mt-1">Alunos operacionais na base</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Ativos no Tatame</span>
              <div className="text-3xl font-black text-emerald-400 mt-1">{analytics.alunosAtivos}</div>
              <p className="text-xs text-neutral-500 mt-1">Praticando regularmente</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">Novas Matrículas</span>
              <div className="text-3xl font-black text-orange-400 mt-1">+{analytics.novosNoPeriodo}</div>
              <p className="text-xs text-neutral-500 mt-1">Entradas no período</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">Inativos / Saídas</span>
              <div className="text-3xl font-black text-neutral-400 mt-1">{analytics.alunosInativos}</div>
              <p className="text-xs text-neutral-500 mt-1">Necessitam reconexão</p>
            </div>
          </div>

          {/* Breakdown por Turma / Categoria */}
          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Distribuição de Alunos por Turma</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {analytics.turmasOcupacao.length === 0 ? (
                <div className="col-span-full py-6 text-center text-neutral-500 italic text-xs">
                  Nenhuma turma encontrada.
                </div>
              ) : (
                analytics.turmasOcupacao.map((t) => (
                  <div key={t.turmaId} className="bg-[#0c0c0c] p-4 rounded-xl border border-neutral-850 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-xs">{t.nomeTurma}</span>
                      <span className="text-[10px] font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-full">
                        {t.alunosMatriculados} {t.alunosMatriculados === 1 ? 'aluno' : 'alunos'}
                      </span>
                    </div>
                    <div className="text-xs text-neutral-400 flex items-center justify-between">
                      <span>{t.horario}</span>
                      <span>Prof. {t.professorNome}</span>
                    </div>
                    {t.ocupacaoPercent !== null ? (
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between text-[10px] text-neutral-500 font-medium">
                          <span>Ocupação ({t.alunosMatriculados}/{t.capacidade})</span>
                          <span className="text-orange-400 font-bold">{t.ocupacaoPercent}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-neutral-900 rounded-full overflow-hidden">
                          <div style={{ width: `${Math.min(100, t.ocupacaoPercent)}%` }} className="h-full bg-orange-500 rounded-full" />
                        </div>
                      </div>
                    ) : (
                      <div className="pt-1 text-[10px] text-neutral-500 italic">
                        Capacidade não cadastrada
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: FREQUÊNCIA & PRESENÇA */}
      {activeAnalyticsSubTab === 'frequencia' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">Presenças no Período</span>
              <div className="text-3xl font-black text-white mt-1">{analytics.presencasPeriodoAtual}</div>
              <p className="text-xs text-neutral-500 mt-1">Check-ins confirmados</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">Presenças Hoje</span>
              <div className="text-3xl font-black text-orange-400 mt-1">{analytics.presencasHoje}</div>
              <p className="text-xs text-neutral-500 mt-1">Treinando no tatame hoje</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Alta Frequência</span>
              <div className="text-3xl font-black text-emerald-400 mt-1">{analytics.alunosAltaFrequencia}</div>
              <p className="text-xs text-neutral-500 mt-1">Assiduidade exemplar (10+ treinos)</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Baixa Frequência</span>
              <div className="text-3xl font-black text-amber-400 mt-1">{analytics.alunosBaixaFrequencia}</div>
              <p className="text-xs text-neutral-500 mt-1">Menos de 2 treinos no ciclo</p>
            </div>
          </div>

          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-2">Frequência Média por Turma</h4>
            <p className="text-xs text-neutral-400 mb-4">Taxa de presença real registrada nas aulas de cada turma</p>
            <div className="space-y-3">
              {analytics.turmasOcupacao.map((t) => (
                <div key={t.turmaId} className="flex items-center justify-between p-3 rounded-xl bg-[#0c0c0c] border border-neutral-850 text-xs">
                  <div>
                    <span className="font-bold text-white">{t.nomeTurma}</span>
                    <span className="text-neutral-500 ml-2">({t.horario} • {t.diasSemana})</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-neutral-300">{t.alunosMatriculados} matriculados</span>
                    <span className="font-black text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
                      {t.frequenciaMediaPercent}% assiduidade
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: RETENÇÃO & RENOVAÇÕES */}
      {activeAnalyticsSubTab === 'retencao' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-red-400 uppercase tracking-wider">Risco Alto de Evasão</span>
              <div className="text-3xl font-black text-red-400 mt-1">{analytics.alunosRiscoAlto}</div>
              <p className="text-xs text-neutral-500 mt-1">&gt;14 dias sem treinar</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Risco Médio</span>
              <div className="text-3xl font-black text-amber-400 mt-1">{analytics.alunosRiscoMedio}</div>
              <p className="text-xs text-neutral-500 mt-1">7 a 13 dias ausente</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Alunos Recuperados</span>
              <div className="text-3xl font-black text-emerald-400 mt-1">{analytics.alunosRecuperados}</div>
              <p className="text-xs text-neutral-500 mt-1">Retornaram aos treinos</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">Renovações Próximas</span>
              <div className="text-3xl font-black text-orange-400 mt-1">
                {analytics.renovacoesVencendo7Dias + analytics.renovacoesVencendo15Dias}
              </div>
              <p className="text-xs text-neutral-500 mt-1">Vencendo em até 15 dias</p>
            </div>
          </div>

          {/* Botão de Atalho para o Módulo de Retenção */}
          {onNavigateToTab && (
            <div className="bg-gradient-to-r from-red-950/30 to-neutral-900 p-5 rounded-2xl border border-red-900/30 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-white">Central de Comunicação & Retenção (Bloco 1)</h4>
                <p className="text-xs text-neutral-400 mt-0.5">Envie mensagens WhatsApp automatizadas, registre ligações e acompanhe o pipeline de recuperação.</p>
              </div>
              <button
                onClick={() => onNavigateToTab('comunicacaoRetencao', 'retencao')}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Acessar Retenção</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 5: OPERAÇÃO & DOCUMENTOS */}
      {activeAnalyticsSubTab === 'operacao' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">Docs Pendentes</span>
              <div className="text-3xl font-black text-orange-400 mt-1">{analytics.documentosPendentes}</div>
              <p className="text-xs text-neutral-500 mt-1">Aguardando upload do aluno</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Docs em Análise</span>
              <div className="text-3xl font-black text-amber-400 mt-1">{analytics.documentosEmAnalise}</div>
              <p className="text-xs text-neutral-500 mt-1">Aguardando aprovação</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-red-400 uppercase tracking-wider">Tarefas Atrasadas</span>
              <div className="text-3xl font-black text-red-400 mt-1">{analytics.tarefasAtrasadas}</div>
              <p className="text-xs text-neutral-500 mt-1">Prazo operacional expirado</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Tarefas em Dia</span>
              <div className="text-3xl font-black text-emerald-400 mt-1">{analytics.tarefasPendentesTotal - analytics.tarefasAtrasadas}</div>
              <p className="text-xs text-neutral-500 mt-1">Em andamento na fila</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {onNavigateToTab && (
              <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-white">Central de Documentos do Aluno (Bloco 2)</h4>
                  <p className="text-xs text-neutral-400 mt-0.5">Gestão de atestados, termos de responsabilidade e RG.</p>
                </div>
                <button
                  onClick={() => onNavigateToTab('centralDocumentos')}
                  className="bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold py-2 px-3 rounded-xl transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Abrir Documentos</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {onNavigateToTab && (
              <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-white">Fila de Tarefas Operacionais (Bloco 2)</h4>
                  <p className="text-xs text-neutral-400 mt-0.5">Distribuição de afazeres administrativos e prazos.</p>
                </div>
                <button
                  onClick={() => onNavigateToTab('filaTarefas')}
                  className="bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold py-2 px-3 rounded-xl transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Abrir Tarefas</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 6: TURMAS & PROFESSORES */}
      {activeAnalyticsSubTab === 'turmas' && (
        <div className="space-y-6">
          {/* Quadro de Ocupação das Turmas */}
          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Quadro de Lotação e Ocupação das Turmas</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-800 text-neutral-500 font-bold uppercase tracking-wider">
                    <th className="pb-3 pl-2">Turma</th>
                    <th className="pb-3">Horário & Dias</th>
                    <th className="pb-3">Professor</th>
                    <th className="pb-3 text-center">Matriculados</th>
                    <th className="pb-3 text-center">Capacidade</th>
                    <th className="pb-3 text-center">Lotação</th>
                    <th className="pb-3 text-center">Em Risco</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-900">
                  {analytics.turmasOcupacao.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-neutral-500 italic">
                        Nenhuma turma cadastrada ou vinculada ao filtro selecionado.
                      </td>
                    </tr>
                  ) : (
                    analytics.turmasOcupacao.map((t) => (
                      <tr key={t.turmaId} className="hover:bg-neutral-900/40 transition">
                        <td className="py-3 pl-2 font-bold text-white">{t.nomeTurma}</td>
                        <td className="py-3 text-neutral-400">{t.horario} • {t.diasSemana}</td>
                        <td className="py-3 text-neutral-300 font-medium">{t.professorNome}</td>
                        <td className="py-3 text-center font-bold text-white">{t.alunosMatriculados}</td>
                        <td className="py-3 text-center text-neutral-400">
                          {t.capacidade !== null && t.capacidade > 0 ? (
                            t.capacidade
                          ) : (
                            <span className="text-neutral-500 italic text-[11px]">Capacidade não cadastrada</span>
                          )}
                        </td>
                        <td className="py-3 text-center">
                          {t.ocupacaoPercent !== null ? (
                            <span className={`px-2.5 py-1 rounded-full font-black text-[11px] ${
                              t.ocupacaoPercent >= 80 ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'
                            }`}>
                              {t.ocupacaoPercent}%
                            </span>
                          ) : (
                            <span className="text-neutral-500 italic text-[11px]">Capacidade não cadastrada</span>
                          )}
                        </td>
                        <td className="py-3 text-center">
                          {t.alunosEmRisco > 0 ? (
                            <span className="text-red-400 font-bold">{t.alunosEmRisco}</span>
                          ) : (
                            <span className="text-neutral-600">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Desempenho Operacional dos Professores */}
          {analytics.professoresDesempenho.length > 0 && (
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Mestres & Instrutores — Carga e Alunos Vinculados</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {analytics.professoresDesempenho.map((prof) => (
                  <div key={prof.professorId} className="bg-[#0c0c0c] p-4 rounded-xl border border-neutral-850 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-xs">{prof.professorNome}</span>
                      <span className="text-[10px] font-bold text-neutral-400 bg-neutral-800 px-2 py-0.5 rounded-full">
                        {prof.faixa}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center pt-1 border-t border-neutral-900">
                      <div>
                        <div className="text-sm font-black text-white">{prof.alunosVinculados}</div>
                        <div className="text-[10px] text-neutral-500">Alunos</div>
                      </div>
                      <div>
                        <div className="text-sm font-black text-orange-400">{prof.aulasSemana}</div>
                        <div className="text-[10px] text-neutral-500">Aulas/Sem</div>
                      </div>
                      <div>
                        <div className="text-sm font-black text-red-400">{prof.alunosEmRisco}</div>
                        <div className="text-[10px] text-neutral-500">Em Risco</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 7: GAMIFICAÇÃO & ENGAJAMENTO */}
      {activeAnalyticsSubTab === 'gamificacao' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">XP Distribuído</span>
              <div className="text-3xl font-black text-orange-400 mt-1">{analytics.xpTotalDistribuido.toLocaleString('pt-BR')}</div>
              <p className="text-xs text-neutral-500 mt-1">Pontos de experiência acumulados</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Maior Streak Atual</span>
              <div className="text-3xl font-black text-amber-400 mt-1">{analytics.maiorStreakAtual} sem</div>
              <p className="text-xs text-neutral-500 mt-1">Semanas consecutivas de treino</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Metas Concluídas</span>
              <div className="text-3xl font-black text-emerald-400 mt-1">{analytics.metasConcluidas}</div>
              <p className="text-xs text-neutral-500 mt-1">Objetivos alcançados pelos alunos</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider">Conquistas Desbloqueadas</span>
              <div className="text-3xl font-black text-cyan-400 mt-1">{analytics.conquistasDesbloqueadasTotal}</div>
              <p className="text-xs text-neutral-500 mt-1">Badges de honra e mérito</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">Atletas em Competições</span>
              <div className="text-2xl font-black text-white mt-1">{analytics.competidoresAtivos} atletas</div>
              <p className="text-xs text-neutral-500 mt-1">{analytics.totalMedalhas} medalhas conquistadas</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">Provas & Avaliações</span>
              <div className="text-2xl font-black text-white mt-1">{analytics.avaliacoesRealizadas} realizadas</div>
              <p className="text-xs text-neutral-500 mt-1">{analytics.avaliacoesPendentes} aguardando resposta</p>
            </div>
            <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800">
              <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">Graduações Recentes</span>
              <div className="text-2xl font-black text-emerald-400 mt-1">{analytics.graduacoesRecentes} no período</div>
              <p className="text-xs text-neutral-500 mt-1">Trocas de faixa ou graus validados</p>
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL DE EXPLICAÇÃO DO INDICADOR (Auditabilidade e clareza do KPI) */}
      {activeKpiInfo && KPI_EXPLANATIONS[activeKpiInfo] && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-900">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-orange-500" />
                <h3 className="text-base font-bold text-white uppercase tracking-wider">Detalhamento do Indicador</h3>
              </div>
              <button
                onClick={() => setActiveKpiInfo(null)}
                className="text-neutral-500 hover:text-white transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-0.5">O que significa</span>
                <p className="text-neutral-300 leading-relaxed font-medium">
                  {KPI_EXPLANATIONS[activeKpiInfo].significado}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-0.5">Como é calculado</span>
                <p className="text-orange-400 leading-relaxed font-mono bg-[#0c0c0c] p-2.5 rounded-xl border border-neutral-850">
                  {KPI_EXPLANATIONS[activeKpiInfo].calculo}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-0.5">Período considerado</span>
                <p className="text-neutral-400 leading-relaxed">
                  {KPI_EXPLANATIONS[activeKpiInfo].periodo}
                </p>
              </div>
            </div>

            <div className="mt-6 pt-3 border-t border-neutral-900 flex justify-end">
              <button
                onClick={() => setActiveKpiInfo(null)}
                className="bg-neutral-800 hover:bg-neutral-700 text-white font-bold py-2 px-5 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
