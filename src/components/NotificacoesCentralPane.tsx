import React, { useState, useRef } from 'react';
import {
  Bell,
  BarChart3,
  Send,
  MessageSquare,
  Megaphone,
  PhoneCall,
  Layers,
  Clock,
  History,
  Archive,
  Settings,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Menu,
} from 'lucide-react';
import {
  Notification,
  Student,
  User as UserType,
  ClassUnit,
  CommunicationCampaign,
  CommunicationTemplate,
  RenewalRecord,
  RegistroRetencao,
  OfficialContract,
  NewsItem,
} from '../types';
import { VisaoGeralTab } from './notificacoes/VisaoGeralTab';
import { NotificacoesTab } from './notificacoes/NotificacoesTab';
import { MensagensTab } from './notificacoes/MensagensTab';
import { CampanhasTab } from './notificacoes/CampanhasTab';
import { WhatsAppTab } from './notificacoes/WhatsAppTab';
import { TemplatesTab } from './notificacoes/TemplatesTab';
import { AgendadasTab } from './notificacoes/AgendadasTab';
import { HistoricoTab } from './notificacoes/HistoricoTab';
import { ArquivadasTab } from './notificacoes/ArquivadasTab';
import { ConfiguracoesTab } from './notificacoes/ConfiguracoesTab';
import NoticiasPane from './NoticiasPane';

export type CentralNotificacoesSubTab =
  | 'visao_geral'
  | 'noticias'
  | 'notificacoes'
  | 'mensagens'
  | 'campanhas'
  | 'whatsapp'
  | 'templates'
  | 'agendadas'
  | 'historico'
  | 'arquivadas'
  | 'configuracoes';

export interface NotificacoesCentralPaneProps {
  user: UserType;
  alunos?: Student[];
  usuarios?: UserType[];
  turmas?: ClassUnit[];
  notificacoes?: Notification[];
  noticias?: NewsItem[];
  onPublicarNoticia?: (titulo: string, conteudo: string, tipo: 'noticia' | 'aviso' | 'urgente') => void;
  onExcluirNoticia?: (id: number) => void;
  onEnviarNotificacao: (newNotif: Notification) => void;
  onRemoverNotificacao: (notifId: string) => void;
  onRemoverVariasNotificacoes: (notifIds: string[]) => void;
  onAtualizarNotificacao: (updatedNotif: Notification) => void;
  onZerarNotificacoes?: () => void;
  campanhas?: CommunicationCampaign[];
  onSaveCampanha?: (campanha: CommunicationCampaign) => void;
  onExcluirCampanha?: (campanhaId: string) => void;
  templates?: CommunicationTemplate[];
  onSaveTemplate?: (template: CommunicationTemplate) => void;
  onExcluirTemplate?: (templateId: string) => void;
  registrosRenovacao?: RenewalRecord[];
  onSaveRegistroRenovacao?: (registro: RenewalRecord) => void;
  registrosRetencao?: RegistroRetencao[];
  onSaveRegistroRetencao?: (registro: RegistroRetencao) => void;
  contratosOficiais?: OfficialContract[];
  initialTab?: CentralNotificacoesSubTab;
  initialStudentId?: number;
}

export default function NotificacoesCentralPane({
  user,
  alunos = [],
  usuarios = [],
  turmas = [],
  notificacoes = [],
  noticias = [],
  onPublicarNoticia,
  onExcluirNoticia,
  onEnviarNotificacao,
  onRemoverNotificacao,
  onRemoverVariasNotificacoes,
  onAtualizarNotificacao,
  onZerarNotificacoes,
  campanhas = [],
  onSaveCampanha,
  onExcluirCampanha,
  templates = [],
  onSaveTemplate,
  onExcluirTemplate,
  registrosRenovacao = [],
  onSaveRegistroRenovacao,
  registrosRetencao = [],
  onSaveRegistroRetencao,
  contratosOficiais = [],
  initialTab = 'visao_geral',
  initialStudentId,
}: NotificacoesCentralPaneProps) {
  const [activeSubTab, setActiveSubTab] = useState<CentralNotificacoesSubTab>(initialTab);
  const [selectedStudentForMessage, setSelectedStudentForMessage] = useState<number | undefined>(initialStudentId);
  const tabsScrollRef = useRef<HTMLDivElement>(null);

  const handleNavigateToTab = (tabId: CentralNotificacoesSubTab, studentId?: number) => {
    setActiveSubTab(tabId);
    if (studentId !== undefined) {
      setSelectedStudentForMessage(studentId);
    }
  };

  const handleScrollLeft = () => {
    if (tabsScrollRef.current) {
      tabsScrollRef.current.scrollBy({ left: -240, behavior: 'smooth' });
    }
  };

  const handleScrollRight = () => {
    if (tabsScrollRef.current) {
      tabsScrollRef.current.scrollBy({ left: 240, behavior: 'smooth' });
    }
  };

  const navTabs: Array<{ id: CentralNotificacoesSubTab; label: string; icon: any; count?: number }> = [
    { id: 'visao_geral', label: 'Visão Geral', icon: BarChart3 },
    {
      id: 'noticias',
      label: 'Notícias & Avisos',
      icon: Megaphone,
      count: noticias.length,
    },
    {
      id: 'notificacoes',
      label: 'Notificações',
      icon: Bell,
      count: notificacoes.filter((n) => !n.arquivada).length,
    },
    { id: 'mensagens', label: 'Mensagens', icon: MessageSquare },
    { id: 'campanhas', label: 'Campanhas', icon: Megaphone, count: campanhas.length },
    { id: 'whatsapp', label: 'WhatsApp', icon: PhoneCall },
    { id: 'templates', label: 'Templates', icon: Layers },
    {
      id: 'agendadas',
      label: 'Agendadas',
      icon: Clock,
      count: notificacoes.filter((n) => n.status === 'Agendada' || n.agendadaPara).length,
    },
    { id: 'historico', label: 'Histórico', icon: History },
    {
      id: 'arquivadas',
      label: 'Arquivadas',
      icon: Archive,
      count: notificacoes.filter((n) => n.arquivada || n.status === 'Arquivada').length,
    },
    { id: 'configuracoes', label: 'Configurações', icon: Settings },
  ];

  return (
    <div className="space-y-6 text-left animate-fade-in pb-12">
      {/* 1. UNIFIED MODULE HEADER */}
      <div className="bg-[#141414] p-6 rounded-3xl border border-neutral-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3.5 bg-gradient-to-br from-orange-500/20 to-red-500/20 border border-orange-500/30 rounded-2xl text-orange-500 shadow-lg shadow-orange-500/10">
            <Bell className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg md:text-xl font-black text-white uppercase tracking-wider">
                🔔 Comunicação & Notificações
              </h2>
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange-500/10 text-orange-400 border border-orange-500/20">
                Módulo Central Unificado
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-1">
              Ambiente unificado para gestão de comunicados, notificações, mensagens em massa, WhatsApp, campeonatos, treinos e engajamento de atletas.
            </p>
          </div>
        </div>
      </div>

      {/* 2. SUB-NAVIGATION TABS WITH SMOOTH HORIZONTAL SCROLL BUTTONS & MOBILE SELECTOR */}
      <div className="space-y-2">
        {/* Mobile dropdown selector for small devices */}
        <div className="sm:hidden bg-[#141414] p-2.5 rounded-2xl border border-neutral-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-neutral-400 pl-1">
            <Menu className="w-4 h-4 text-orange-500" />
            <span>Navegar Aba:</span>
          </div>
          <select
            value={activeSubTab}
            onChange={(e) => setActiveSubTab(e.target.value as CentralNotificacoesSubTab)}
            className="bg-neutral-900 text-white text-xs font-bold py-2 px-3 rounded-xl border border-neutral-750 focus:border-orange-500 outline-none flex-1 max-w-[210px]"
          >
            {navTabs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} {t.count ? `(${t.count})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Desktop & Tablet Navigation with Left/Right Scroll Buttons */}
        <div className="relative group/nav flex items-center">
          {/* Scroll Left Button */}
          <button
            type="button"
            onClick={handleScrollLeft}
            aria-label="Rolar abas para esquerda"
            title="Rolar para esquerda"
            className="flex-shrink-0 z-10 mr-1 p-2 rounded-xl bg-neutral-900/90 hover:bg-orange-600 hover:text-white border border-neutral-800 hover:border-orange-500 text-neutral-400 transition-all shadow-md cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* Scrollable Tabs Track */}
          <div
            ref={tabsScrollRef}
            className="flex items-center gap-1.5 overflow-x-auto py-1.5 scroll-smooth scrollbar-thin scrollbar-thumb-neutral-800 scrollbar-track-transparent flex-1"
          >
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 whitespace-nowrap transition-all flex-shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-orange-600 to-amber-600 text-white shadow-lg shadow-orange-500/20 scale-[1.02]'
                      : 'bg-[#141414] border border-neutral-850 text-neutral-400 hover:text-white hover:border-neutral-750'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-neutral-500'}`} />
                  <span>{tab.label}</span>
                  {tab.count !== undefined && tab.count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        isActive ? 'bg-black/30 text-white' : 'bg-neutral-800 text-orange-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Scroll Right Button */}
          <button
            type="button"
            onClick={handleScrollRight}
            aria-label="Rolar abas para direita"
            title="Rolar para direita"
            className="flex-shrink-0 z-10 ml-1 p-2 rounded-xl bg-neutral-900/90 hover:bg-orange-600 hover:text-white border border-neutral-800 hover:border-orange-500 text-neutral-400 transition-all shadow-md cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3. ACTIVE TAB CONTENT */}
      <div>
        {activeSubTab === 'visao_geral' && (
          <VisaoGeralTab
            user={user}
            notificacoes={notificacoes}
            campanhas={campanhas}
            templates={templates}
            alunos={alunos}
            usuarios={usuarios}
            noticias={noticias}
            registrosRenovacao={registrosRenovacao}
            registrosRetencao={registrosRetencao}
            onNavigateTab={handleNavigateToTab}
          />
        )}

        {activeSubTab === 'noticias' && (
          <NoticiasPane
            user={user}
            noticias={noticias}
            onPublicarNoticia={onPublicarNoticia || (() => {})}
            onExcluirNoticia={onExcluirNoticia || (() => {})}
          />
        )}

        {activeSubTab === 'notificacoes' && (
          <NotificacoesTab
            user={user}
            notificacoes={notificacoes}
            alunos={alunos}
            turmas={turmas}
            onEnviarNotificacao={onEnviarNotificacao}
            onRemoverNotificacao={onRemoverNotificacao}
            onRemoverVariasNotificacoes={onRemoverVariasNotificacoes}
            onAtualizarNotificacao={onAtualizarNotificacao}
          />
        )}

        {activeSubTab === 'mensagens' && (
          <MensagensTab
            user={user}
            alunos={alunos}
            turmas={turmas}
            usuarios={usuarios}
            templates={templates}
            registrosRenovacao={registrosRenovacao}
            registrosRetencao={registrosRetencao}
            notificacoes={notificacoes}
            onEnviarNotificacao={onEnviarNotificacao}
            onAtualizarNotificacao={onAtualizarNotificacao}
            onRemoverNotificacao={onRemoverNotificacao}
            initialStudentId={selectedStudentForMessage}
            onNavigateTab={handleNavigateToTab}
          />
        )}

        {activeSubTab === 'campanhas' && (
          <CampanhasTab
            user={user}
            campanhas={campanhas}
            templates={templates}
            alunos={alunos}
            turmas={turmas}
            onSaveCampanha={onSaveCampanha}
            onExcluirCampanha={onExcluirCampanha}
            onEnviarNotificacao={onEnviarNotificacao}
          />
        )}

        {activeSubTab === 'whatsapp' && (
          <WhatsAppTab
            user={user}
            alunos={alunos}
            usuarios={usuarios}
            turmas={turmas}
            templates={templates}
            registrosRenovacao={registrosRenovacao}
            registrosRetencao={registrosRetencao}
            contratosOficiais={contratosOficiais}
            onSaveRegistroRetencao={onSaveRegistroRetencao}
            onSaveRegistroRenovacao={onSaveRegistroRenovacao}
            onEnviarNotificacao={onEnviarNotificacao}
          />
        )}

        {activeSubTab === 'templates' && (
          <TemplatesTab
            templates={templates}
            alunos={alunos}
            onSaveTemplate={onSaveTemplate}
            onExcluirTemplate={onExcluirTemplate}
          />
        )}

        {activeSubTab === 'agendadas' && (
          <AgendadasTab
            user={user}
            notificacoes={notificacoes}
            campanhas={campanhas}
            onAtualizarNotificacao={onAtualizarNotificacao}
            onRemoverNotificacao={onRemoverNotificacao}
            onSaveCampanha={onSaveCampanha}
          />
        )}

        {activeSubTab === 'historico' && (
          <HistoricoTab
            notificacoes={notificacoes}
            registrosRenovacao={registrosRenovacao}
            registrosRetencao={registrosRetencao}
            alunos={alunos}
            noticias={noticias}
          />
        )}

        {activeSubTab === 'arquivadas' && (
          <ArquivadasTab
            user={user}
            notificacoes={notificacoes}
            onAtualizarNotificacao={onAtualizarNotificacao}
            onRemoverNotificacao={onRemoverNotificacao}
            onRemoverVariasNotificacoes={onRemoverVariasNotificacoes}
          />
        )}

        {activeSubTab === 'configuracoes' && (
          <ConfiguracoesTab
            user={user}
            notificacoes={notificacoes}
            onLimparNotificacoesAntigas={(dias) => {
              if (onRemoverVariasNotificacoes) {
                const cutoff = Date.now() - dias * 24 * 3600 * 1000;
                const oldIds = notificacoes
                  .filter((n) => {
                    const d = n.data ? new Date(n.data).getTime() : 0;
                    return d > 0 && d < cutoff;
                  })
                  .map((n) => n.id);
                if (oldIds.length > 0) {
                  onRemoverVariasNotificacoes(oldIds);
                }
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
