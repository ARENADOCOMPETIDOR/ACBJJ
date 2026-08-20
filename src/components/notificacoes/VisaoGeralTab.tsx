import React, { useMemo } from 'react';
import {
  Bell,
  Send,
  MessageSquare,
  Megaphone,
  Clock,
  Archive,
  AlertTriangle,
  CheckCircle2,
  PhoneCall,
  Activity,
  Layers,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Tag,
} from 'lucide-react';
import { Notification, CommunicationCampaign, CommunicationTemplate, RenewalRecord, RegistroRetencao, Student, NewsItem } from '../../types';

interface VisaoGeralTabProps {
  user?: any;
  notificacoes?: Notification[];
  campanhas?: CommunicationCampaign[];
  templates?: CommunicationTemplate[];
  registrosRenovacao?: RenewalRecord[];
  registrosRetencao?: RegistroRetencao[];
  alunos?: Student[];
  usuarios?: any[];
  noticias?: NewsItem[];
  onNavigateTab: (tabId: any, studentId?: number) => void;
  onOpenNovaNotificacao?: () => void;
  onOpenNovaMensagem?: () => void;
  onOpenNovaCampanha?: () => void;
}

export const VisaoGeralTab: React.FC<VisaoGeralTabProps> = ({
  user,
  notificacoes = [],
  campanhas = [],
  templates = [],
  registrosRenovacao = [],
  registrosRetencao = [],
  alunos = [],
  usuarios = [],
  noticias = [],
  onNavigateTab,
  onOpenNovaNotificacao,
  onOpenNovaMensagem,
  onOpenNovaCampanha,
}) => {
  // Compute consolidated metrics
  const stats = useMemo(() => {
    const totalNotifs = (notificacoes || []).length;
    const totalNoticias = (noticias || []).length;
    const ativas = (notificacoes || []).filter((n) => !n.arquivada);
    const arquivadas = (notificacoes || []).filter((n) => n.arquivada);
    const agendadasNotifs = (notificacoes || []).filter((n) => !n.arquivada && (n.agendadaPara || n.status === 'Agendada'));
    const urgentes = (notificacoes || []).filter((n) => !n.arquivada && n.prioridade === 'Urgente');
    const importantes = (notificacoes || []).filter((n) => !n.arquivada && n.prioridade === 'Importante');

    const campanhasAtivas = (campanhas || []).filter((c) => c.status === 'em_andamento' || c.status === 'agendada');
    const campanhasConcluidas = (campanhas || []).filter((c) => c.status === 'concluida');
    const campanhasRascunho = (campanhas || []).filter((c) => c.status === 'rascunho');

    const totalCampanhasDisparadas = (campanhas || []).reduce((acc, c) => acc + (c.totalEnviadas || 0), 0);

    const persistentesAtivas = (notificacoes || []).filter(
      (n) =>
        !n.arquivada &&
        (n.tipoComunicacao === 'institucional_persistente' ||
          n.tipoPersistencia === 'institucional_persistente' ||
          n.audienceType === 'institucional_persistente' ||
          n.audienceType === 'todos_inclusive_futuros') &&
        n.ativo !== false
    );

    const boasVindasAtivas = (notificacoes || []).filter(
      (n) =>
        !n.arquivada &&
        (n.tipoComunicacao === 'boas_vindas' ||
          n.tipoPersistencia === 'boas_vindas' ||
          n.audienceType === 'novos_usuarios_primeiro_login' ||
          n.categoria === 'Boas-vindas') &&
        n.ativo !== false
    );

    const whatsAppNotifs = (notificacoes || []).filter(
      (n) => n.tipo === 'whatsapp' || (n.texto && n.texto.toLowerCase().includes('whatsapp'))
    ).length;

    // Categories breakdown
    const categoriesMap: Record<string, number> = {};
    ativas.forEach((n) => {
      const cat = n.categoria || 'Aviso';
      categoriesMap[cat] = (categoriesMap[cat] || 0) + 1;
    });

    return {
      totalNotifs,
      totalNoticias,
      totalAtivas: ativas.length,
      totalArquivadas: arquivadas.length,
      totalAgendadas: agendadasNotifs.length + (campanhas || []).filter((c) => c.status === 'agendada').length,
      urgentesCount: urgentes.length,
      importantesCount: importantes.length,
      campanhasAtivasCount: campanhasAtivas.length,
      campanhasConcluidasCount: campanhasConcluidas.length,
      campanhasRascunhoCount: campanhasRascunho.length,
      totalTemplates: (templates || []).length,
      totalCampanhasDisparadas,
      persistentesAtivasCount: persistentesAtivas.length,
      boasVindasAtivasCount: boasVindasAtivas.length,
      whatsAppNotifs,
      categoriesMap,
      volumeGlobal: totalNotifs + totalCampanhasDisparadas + totalNoticias,
    };
  }, [notificacoes, campanhas, templates, noticias]);

  return (
    <div className="space-y-6 animate-fade-in text-left">
      {/* 1. TOP CARDS GRID */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total Notificações */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Total no Feed</span>
            <div className="p-1.5 rounded-lg bg-orange-500/10 text-orange-400">
              <Bell className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-white mt-2">{stats.totalAtivas}</div>
          <span className="text-[10px] text-neutral-500 font-medium">{stats.totalNotifs} acumuladas</span>
        </div>

        {/* Mensagens & Campanhas */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Campanhas</span>
            <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
              <Megaphone className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-amber-400 mt-2">{campanhas.length}</div>
          <span className="text-[10px] text-neutral-500 font-medium">{stats.campanhasAtivasCount} ativas/agendadas</span>
        </div>

        {/* Agendadas */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Agendadas</span>
            <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-400">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-purple-400 mt-2">{stats.totalAgendadas}</div>
          <span className="text-[10px] text-neutral-500 font-medium">Programadas na fila</span>
        </div>

        {/* WhatsApp & Disparos */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Templates</span>
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-400 mt-2">{stats.totalTemplates}</div>
          <span className="text-[10px] text-neutral-500 font-medium">Modelos prontos</span>
        </div>

        {/* Alertas Urgentes */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Urgentes</span>
            <div className="p-1.5 rounded-lg bg-red-500/10 text-red-400">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-red-400 mt-2">{stats.urgentesCount}</div>
          <span className="text-[10px] text-neutral-500 font-medium">Alta prioridade</span>
        </div>

        {/* Arquivadas */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Arquivadas</span>
            <div className="p-1.5 rounded-lg bg-neutral-800 text-neutral-400">
              <Archive className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-neutral-300 mt-2">{stats.totalArquivadas}</div>
          <span className="text-[10px] text-neutral-500 font-medium">Histórico guardado</span>
        </div>
      </div>

      {/* 2. FAST ACTION HERO BUTTONS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          onClick={() => onNavigateTab('notificacoes')}
          className="p-4 rounded-2xl bg-gradient-to-r from-orange-950/40 to-neutral-900 border border-orange-500/40 hover:border-orange-500 text-left transition flex items-center justify-between group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-orange-500/20 text-orange-400 group-hover:scale-110 transition-transform">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-white text-xs uppercase tracking-wider">Notificação Rápida</div>
              <div className="text-[11px] text-neutral-400">Disparo imediato no App para turmas ou todos</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-orange-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
        </button>

        <button
          onClick={() => onNavigateTab('mensagens')}
          className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/40 to-neutral-900 border border-amber-500/40 hover:border-amber-500 text-left transition flex items-center justify-between group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 group-hover:scale-110 transition-transform">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-white text-xs uppercase tracking-wider">Mensagem & Segmentação</div>
              <div className="text-[11px] text-neutral-400">Segmentação fina por turma, faixa, ausência ou graduação</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-amber-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
        </button>

        <button
          onClick={() => onNavigateTab('whatsapp')}
          className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/40 to-neutral-900 border border-emerald-500/40 hover:border-emerald-500 text-left transition flex items-center justify-between group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 group-hover:scale-110 transition-transform">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-white text-xs uppercase tracking-wider">WhatsApp & Retenção</div>
              <div className="text-[11px] text-neutral-400">Disparo guiado para alunos ausentes e convocações</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-emerald-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
        </button>
      </div>

      {/* 3. MIDDLE SECTION: BREAKDOWN BY CATEGORY & OPERATIONAL CHANNELS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* CATEGORY DISTRIBUTION */}
        <div className="lg:col-span-2 bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-orange-500" />
              <h4 className="text-xs font-black text-white uppercase tracking-wider">
                Distribuição de Notificações por Categoria
              </h4>
            </div>
            <span className="text-[10px] text-neutral-500 font-bold uppercase">{stats.totalAtivas} ativas</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { key: 'Aviso', label: '📢 Aviso Geral', color: 'text-orange-400 bg-orange-500/10 border-orange-500/20' },
              { key: 'Aula', label: '🥋 Treinos & Aulas', color: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
              { key: 'Evento', label: '🎉 Eventos', color: 'text-purple-400 bg-purple-500/10 border-purple-500/20' },
              { key: 'Campeonato', label: '🏆 Campeonatos', color: 'text-yellow-400 bg-yellow-500/10 border-yellow-500/20' },
              { key: 'Graduação', label: '🎖️ Graduação & Avaliação', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
              { key: 'Sistema', label: '⚙️ Sistema & Suporte', color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20' },
            ].map((cat) => {
              const count = stats.categoriesMap[cat.key] || 0;
              const percent = stats.totalAtivas > 0 ? Math.round((count / stats.totalAtivas) * 100) : 0;
              return (
                <div key={cat.key} className="bg-[#0c0c0c] p-3.5 rounded-xl border border-neutral-850 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white truncate">{cat.label}</span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${cat.color}`}>
                      {count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-neutral-900 rounded-full overflow-hidden">
                    <div style={{ width: `${percent}%` }} className="h-full bg-orange-500 rounded-full" />
                  </div>
                  <div className="text-[10px] text-neutral-500 flex justify-between">
                    <span>{percent}% do volume</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* CANAL & AUTOMATION STATUS */}
        <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              <h4 className="text-xs font-black text-white uppercase tracking-wider">Canais & Automações</h4>
            </div>
            <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Ativo
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-[#0c0c0c] border border-neutral-850 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-orange-400" />
                <div>
                  <div className="font-bold text-white">Notificações no App</div>
                  <div className="text-[10px] text-neutral-500">Feed ao vivo para alunos e professores</div>
                </div>
              </div>
              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                100% Online
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#0c0c0c] border border-neutral-850 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <PhoneCall className="w-4 h-4 text-emerald-400" />
                <div>
                  <div className="font-bold text-white">Disparo WhatsApp (wa.me)</div>
                  <div className="text-[10px] text-neutral-500">Links dinâmicos com templates preenchidos</div>
                </div>
              </div>
              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                Pronto
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#0c0c0c] border border-neutral-850 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <div>
                  <div className="font-bold text-white">Automações de Eventos</div>
                  <div className="text-[10px] text-neutral-500">Documentos, Tarefas, Provas & Graduação</div>
                </div>
              </div>
              <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
                Integrado
              </span>
            </div>
          </div>

          <div className="pt-2">
            <button
              onClick={() => onNavigateTab('configuracoes')}
              className="w-full py-2.5 bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 text-neutral-300 font-bold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer text-center block"
            >
              Configurar Parâmetros de Transmissão
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
