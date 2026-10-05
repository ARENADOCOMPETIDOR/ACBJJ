import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  GraduationCap,
  ChevronRight,
  ChevronLeft,
  X,
  Play,
  CheckCircle2,
  Trophy,
  Users,
  Layers,
  Activity,
  Landmark,
  Sparkles,
  HelpCircle,
  RotateCcw,
  Share2
} from 'lucide-react';

export interface TourStep {
  id: string;
  module: 'geral' | 'inscricoes' | 'campeonatos' | 'chaveamento' | 'modalidades' | 'cupons';
  moduleLabel: string;
  moduleIcon?: any;
  title: string;
  description: string;
  tip?: string;
  selector: string;
  fallbackSelector?: string;
  tab: 'inscricoes' | 'campeonatos' | 'chaveamento' | 'modalidades' | 'cupons';
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'visao-geral',
    module: 'geral',
    moduleLabel: 'Visão Geral',
    moduleIcon: Trophy,
    tab: 'inscricoes',
    selector: '[data-tour="organizer-header"]',
    fallbackSelector: '[data-tour="tab-homologacao"]',
    title: 'Bem-vindo ao Painel do Organizador',
    description:
      'Este é o seu centro de controle oficial. Aqui você gerencia seus campeonatos, inscrições, recebimentos financeiros via Pix e chaveamentos com total autonomia.',
    tip: 'Seus dados de equipe e cota de campeonatos liberada ficam sempre visíveis no topo.'
  },
  {
    id: 'homologacao-pix',
    module: 'inscricoes',
    moduleLabel: 'Homologação & Pix',
    moduleIcon: Landmark,
    tab: 'inscricoes',
    selector: '[data-tour="homologacao-pix"]',
    title: 'Configuração de Recebimento Pix',
    description:
      'Configure aqui a chave Pix utilizada para receber os pagamentos das inscrições dos competidores. Esta chave pertence ao seu organizador e é independente da configuração do Administrador Geral.',
    tip: 'Pode ser CNPJ, E-mail, Celular ou chave aleatória. É para ela que os competidores enviarão o pagamento das inscrições.'
  },
  {
    id: 'homologacao-inscricoes',
    module: 'inscricoes',
    moduleLabel: 'Homologação',
    moduleIcon: Users,
    tab: 'inscricoes',
    selector: '[data-tour="homologacao-inscricoes"]',
    title: 'Inscrições de Competidores',
    description:
      'Nesta área você acompanha os competidores inscritos no seu campeonato e realiza as ações disponíveis de homologação, análise, aprovação e gerenciamento das inscrições.',
    tip: 'Você pode filtrar por status (Pendente, Em Análise, Confirmado) ou pesquisar por nome e CPF.'
  },
  {
    id: 'homologacao-auditoria',
    module: 'inscricoes',
    moduleLabel: 'Homologação',
    moduleIcon: Activity,
    tab: 'inscricoes',
    selector: '[data-tour="homologacao-auditoria"]',
    title: 'Registros de Auditoria',
    description:
      'Aqui ficam registrados os eventos e ações realizados no sistema relacionados ao gerenciamento das inscrições e do campeonato, permitindo consultar o histórico operacional.',
    tip: 'Cada aprovação, edição de status ou alteração de chave Pix gera um log de auditoria permanente.'
  },
  {
    id: 'campeonatos-novo',
    module: 'campeonatos',
    moduleLabel: 'Campeonatos',
    moduleIcon: Trophy,
    tab: 'campeonatos',
    selector: '[data-tour="champ-btn-novo"]',
    title: 'Botão Novo Campeonato',
    description:
      'Utilize este botão para criar um novo campeonato. É aqui que você informa os dados e configura as regras do evento.',
    tip: 'O botão respeita a cota de campeonatos liberada para a sua organização pelo Administrador Geral.'
  },
  {
    id: 'campeonatos-lista',
    module: 'campeonatos',
    moduleLabel: 'Campeonatos',
    moduleIcon: Trophy,
    tab: 'campeonatos',
    selector: '[data-tour="champ-card"]',
    title: 'Campeonatos Cadastrados',
    description:
      'Aqui você visualiza seus campeonatos publicados ou em preparação. Cada card exibe a data, local, valores, contagem de inscritos e a situação do evento.',
    tip: 'Você pode definir data limite para inscrições e valor por categoria.'
  },
  {
    id: 'campeonatos-acoes',
    module: 'campeonatos',
    moduleLabel: 'Campeonatos',
    moduleIcon: Trophy,
    tab: 'campeonatos',
    selector: '[data-tour="champ-action-controls"]',
    fallbackSelector: '[data-tour="champ-card"]',
    title: 'Controles: Visibilidade, Edição e Exclusão',
    description:
      'Use os botões de ação do campeonato para alternar a visibilidade (Inscrições Abertas, Em Preparação, Oculto), editar dados cadastrais ou excluir o evento quando necessário.',
    tip: 'O ícone do olho permite abrir ou fechar inscrições imediatamente sem precisar reabrir o formulário.'
  },
  {
    id: 'campeonatos-compartilhar',
    module: 'campeonatos',
    moduleLabel: 'Campeonatos',
    moduleIcon: Share2,
    tab: 'campeonatos',
    selector: '[data-tour="champ-share-btn"]',
    fallbackSelector: '[data-tour="champ-action-controls"]',
    title: 'Compartilhamento & Personalização',
    description:
      'Aqui você define quais informações aparecerão nos compartilhamentos dos seus campeonatos. Personalize a mensagem de WhatsApp, ative o banner oficial na prévia das redes sociais e gere links diretos exclusivos e QR Code para divulgação.',
    tip: 'Suas preferências de campos ficam salvas na sua conta e são aplicadas automaticamente em todos os seus eventos.'
  },
  {
    id: 'chaveamento-modulo',
    module: 'chaveamento',
    moduleLabel: 'Chaveamento de Lutas',
    moduleIcon: Layers,
    tab: 'chaveamento',
    selector: '[data-tour="chaveamento-select"]',
    fallbackSelector: '[data-tour="chaveamento-card"]',
    title: 'Chaveamento de Lutas',
    description:
      'Selecione o campeonato e acompanhe a geração das chaves de combate organizadas por categoria, faixa e peso. Atualize resultados e defina os confrontos em tempo real.',
    tip: 'As chaves se atualizam conforme os competidores têm o pagamento confirmado na homologação.'
  },
  {
    id: 'modalidades-modulo',
    module: 'modalidades',
    moduleLabel: 'Modalidades',
    moduleIcon: Activity,
    tab: 'modalidades',
    selector: '[data-tour="modalidades-card"]',
    title: 'Cadastro & Gerenciamento de Modalidades',
    description:
      'Configure as modalidades disponíveis nas inscrições dos seus eventos (como Gi/Kimono ou No-Gi/Sem Kimono), mantendo o padrão das disputas alinhado.',
    tip: 'Você pode criar modalidades personalizadas e regras específicas para cada edição.'
  },
  {
    id: 'cupons-modulo',
    module: 'cupons',
    moduleLabel: 'Cupons Promocionais',
    moduleIcon: Landmark,
    tab: 'cupons',
    selector: '[data-tour="cupons-card"]',
    title: 'Cupons de Desconto',
    description:
      'Crie cupons promocionais com percentual de desconto para incentivar equipes, filiados ou ações especiais de inscrição no seu campeonato.',
    tip: 'Os descontos são aplicados automaticamente no valor da inscrição na hora do pagamento Pix.'
  }
];

export interface OrganizadorTourProps {
  isOpen: boolean;
  onClose: () => void;
  currentSubTab: 'inscricoes' | 'campeonatos' | 'chaveamento' | 'modalidades' | 'cupons';
  onNavigateSubTab: (tab: 'inscricoes' | 'campeonatos' | 'chaveamento' | 'modalidades' | 'cupons') => void;
  organizadorId?: string | number;
  initialStepIndex?: number;
  onStepChange?: (stepIndex: number, stepId: string | null) => void;
}

export function OrganizadorTour({
  isOpen,
  onClose,
  currentSubTab,
  onNavigateSubTab,
  organizadorId,
  initialStepIndex = 0,
  onStepChange
}: OrganizadorTourProps) {
  const [currentStepIndex, setCurrentStepIndex] = useState(initialStepIndex);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [isLocating, setIsLocating] = useState(true);
  const locatingAttemptsRef = useRef(0);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [tooltipHeight, setTooltipHeight] = useState(350);

  const step = TOUR_STEPS[currentStepIndex];

  // Sincroniza passo inicial quando abrir
  useEffect(() => {
    if (isOpen) {
      setCurrentStepIndex(initialStepIndex);
    }
  }, [isOpen, initialStepIndex]);

  // Notifica o componente pai sobre a mudança do passo ativo para sincronização de demonstração
  useEffect(() => {
    if (onStepChange) {
      if (isOpen && step) {
        onStepChange(currentStepIndex, step.id);
      } else {
        onStepChange(-1, null);
      }
    }
  }, [isOpen, currentStepIndex, step?.id, onStepChange]);

  // Mede altura real renderizada do tooltip para posicionamento e clamping perfeitos
  useEffect(() => {
    if (tooltipRef.current) {
      const h = tooltipRef.current.offsetHeight;
      if (h > 0 && Math.abs(h - tooltipHeight) > 4) {
        setTooltipHeight(h);
      }
    }
  }, [currentStepIndex, isOpen, targetRect, tooltipHeight]);

  // Encontra o elemento no DOM e calcula bounding rect
  const updateTargetRect = useCallback(() => {
    if (!step) return;

    let el = document.querySelector(step.selector) as HTMLElement | null;
    if (!el && step.fallbackSelector) {
      el = document.querySelector(step.fallbackSelector) as HTMLElement | null;
    }

    if (el) {
      const rect = el.getBoundingClientRect();
      setTargetRect(rect);
      setIsLocating(false);
      locatingAttemptsRef.current = 0;
    } else {
      // Se não encontrou de imediato (ex: aba acabou de mudar), tenta por alguns frames
      if (locatingAttemptsRef.current < 15) {
        locatingAttemptsRef.current += 1;
        setTimeout(updateTargetRect, 80);
      } else {
        setIsLocating(false);
        setTargetRect(null);
      }
    }
  }, [step]);

  // Quando o passo muda, garante que a aba correta está aberta
  useEffect(() => {
    if (!isOpen || !step) return;

    setIsLocating(true);
    locatingAttemptsRef.current = 0;

    if (currentSubTab !== step.tab) {
      onNavigateSubTab(step.tab);
    }

    // Dá um tempo para render da aba e faz scroll inteligente
    const timer = setTimeout(() => {
      let el = document.querySelector(step.selector) as HTMLElement | null;
      if (!el && step.fallbackSelector) {
        el = document.querySelector(step.fallbackSelector) as HTMLElement | null;
      }
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.height > window.innerHeight * 0.5) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      updateTargetRect();
    }, 150);

    return () => clearTimeout(timer);
  }, [isOpen, currentStepIndex, step?.tab, currentSubTab, onNavigateSubTab, step?.selector, step?.fallbackSelector, updateTargetRect]);

  // Observa scroll e resize da janela para manter o highlight alinhado
  useEffect(() => {
    if (!isOpen) return;

    const handleScrollResize = () => {
      if (!step) return;
      let el = document.querySelector(step.selector) as HTMLElement | null;
      if (!el && step.fallbackSelector) {
        el = document.querySelector(step.fallbackSelector) as HTMLElement | null;
      }
      if (el) {
        setTargetRect(el.getBoundingClientRect());
      }
    };

    window.addEventListener('scroll', handleScrollResize, { passive: true });
    window.addEventListener('resize', handleScrollResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScrollResize);
      window.removeEventListener('resize', handleScrollResize);
    };
  }, [isOpen, step]);

  // Navegação por teclado: Setas e Esc
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleFinishOrSkip();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentStepIndex]);

  const handleFinishOrSkip = () => {
    if (organizadorId) {
      try {
        localStorage.setItem(`arena_campadmin_tour_completed_${organizadorId}`, 'true');
      } catch (err) {
        console.error(err);
      }
    }
    if (onStepChange) {
      onStepChange(-1, null);
    }
    onClose();
  };

  const handleNext = () => {
    if (currentStepIndex < TOUR_STEPS.length - 1) {
      setCurrentStepIndex((prev) => prev + 1);
    } else {
      handleFinishOrSkip();
    }
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  if (!isOpen || !step) return null;

  // Cálculo da posição do Tooltip flutuante com clamping rigoroso no viewport
  const calculateTooltipPosition = () => {
    if (!targetRect) {
      // Posição central se elemento não for detectado
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        position: 'fixed' as const
      };
    }

    const isMobile = window.innerWidth < 640;
    const cardWidth = Math.min(390, window.innerWidth - 32);
    const cardHeight = Math.max(tooltipHeight, 330);

    if (isMobile) {
      // No mobile: posiciona abaixo ou acima, ou fixa no rodapé seguro
      const spaceBelow = window.innerHeight - targetRect.bottom;
      if (spaceBelow >= cardHeight + 20) {
        return {
          top: `${Math.max(16, targetRect.bottom + 12)}px`,
          left: '16px',
          right: '16px',
          width: 'auto',
          maxHeight: 'calc(100vh - 32px)',
          overflowY: 'auto' as const,
          position: 'fixed' as const
        };
      }
      return {
        bottom: '16px',
        left: '16px',
        right: '16px',
        width: 'auto',
        maxHeight: 'calc(100vh - 32px)',
        overflowY: 'auto' as const,
        position: 'fixed' as const
      };
    }

    // Desktop / Tablet
    const spaceBelow = window.innerHeight - targetRect.bottom;
    const spaceAbove = targetRect.top;

    let top: number;
    if (spaceBelow >= cardHeight + 20) {
      top = targetRect.bottom + 12;
    } else if (spaceAbove >= cardHeight + 20) {
      top = targetRect.top - cardHeight - 12;
    } else {
      // Quando o elemento é muito alto ou a tela tem espaço reduzido:
      if (spaceBelow > spaceAbove) {
        top = Math.max(16, window.innerHeight - cardHeight - 20);
      } else {
        top = Math.min(Math.max(16, window.innerHeight - cardHeight - 20), targetRect.top + 12);
      }
    }

    // Clamping RIGOROSO: NUNCA permitir que o rodapé do card saia do viewport
    const maxTop = Math.max(16, window.innerHeight - cardHeight - 20);
    top = Math.max(16, Math.min(top, maxTop));

    let left = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    left = Math.max(16, Math.min(left, window.innerWidth - cardWidth - 16));

    return {
      top: `${top}px`,
      left: `${left}px`,
      width: `${cardWidth}px`,
      maxHeight: 'calc(100vh - 32px)',
      overflowY: 'auto' as const,
      position: 'fixed' as const
    };
  };

  const tooltipStyle = calculateTooltipPosition();
  const isLastStep = currentStepIndex === TOUR_STEPS.length - 1;
  const progressPercent = Math.round(((currentStepIndex + 1) / TOUR_STEPS.length) * 100);

  return createPortal(
    <div className="tour-interactive-container select-none">
      {/* Camada semitransparente com recorte dinâmico sobre o elemento */}
      {targetRect ? (
        <motion.div
          key={step.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed z-[9990] pointer-events-none rounded-2xl border-2 border-orange-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.78)] ring-4 ring-orange-500/30 transition-all duration-300"
          style={{
            top: Math.max(0, targetRect.top - 6),
            left: Math.max(0, targetRect.left - 6),
            width: Math.min(window.innerWidth, targetRect.width + 12),
            height: targetRect.height + 12
          }}
        />
      ) : (
        // Se o elemento não puder ser medido ainda, escurece a tela toda
        <div className="fixed inset-0 z-[9990] bg-black/80 pointer-events-none" />
      )}

      {/* Backdrop transparente para bloquear interação indevida com a interface abaixo (passivo na navegação) */}
      <div
        className="fixed inset-0 z-[9991] cursor-default"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      />

      {/* Card Flutuante com a Explicação */}
      <motion.div
        ref={tooltipRef}
        key={`card-${step.id}`}
        initial={{ opacity: 0, y: 10, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.96 }}
        transition={{ duration: 0.2 }}
        style={tooltipStyle}
        className="z-[9999] bg-[#121212] border border-orange-500/40 rounded-3xl p-5 shadow-2xl text-white space-y-4 max-w-full backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barra de Progresso Superior */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-neutral-400">
            <span className="flex items-center gap-1.5 text-orange-400">
              <GraduationCap className="w-3.5 h-3.5" />
              {step.moduleLabel}
            </span>
            <span className="font-mono text-neutral-400">
              Passo {currentStepIndex + 1} de {TOUR_STEPS.length}
            </span>
          </div>
          <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden">
            <motion.div
              className="bg-gradient-to-r from-orange-500 to-red-500 h-full rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
        </div>

        {/* Conteúdo do Passo */}
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-sm font-black text-white uppercase tracking-wider leading-snug">
              {step.title}
            </h4>
            <button
              onClick={handleFinishOrSkip}
              className="p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition shrink-0 cursor-pointer"
              title="Fechar / Pular Tour"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-neutral-300 leading-relaxed font-normal">
            {step.description}
          </p>

          {step.tip && (
            <div className="p-2.5 bg-orange-500/10 border border-orange-500/20 rounded-xl flex items-start gap-2 text-[11px] text-orange-200">
              <Sparkles className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{step.tip}</span>
            </div>
          )}
        </div>

        {/* Botões de Ação e Navegação */}
        <div className="flex items-center justify-between pt-2 border-t border-neutral-850 gap-2">
          <button
            onClick={handleFinishOrSkip}
            className="text-[10px] uppercase font-black text-neutral-400 hover:text-neutral-200 py-1.5 px-2 rounded-lg transition cursor-pointer"
          >
            Pular Tour
          </button>

          <div className="flex items-center gap-2">
            {currentStepIndex > 0 && (
              <button
                onClick={handlePrev}
                className="py-2 px-3 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-750 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Voltar
              </button>
            )}

            <button
              onClick={handleNext}
              className="py-2 px-4 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 shadow-md shadow-orange-500/20 active:scale-95 cursor-pointer"
            >
              <span>{isLastStep ? 'Concluir' : 'Próximo'}</span>
              {isLastStep ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}

export interface TourMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartFullTour: () => void;
  onStartModuleTour: (stepIndex: number) => void;
  organizadorId?: string | number;
}

export function TourMenuModal({
  isOpen,
  onClose,
  onStartFullTour,
  onStartModuleTour,
  organizadorId
}: TourMenuModalProps) {
  if (!isOpen) return null;

  const isCompleted = organizadorId
    ? Boolean(localStorage.getItem(`arena_campadmin_tour_completed_${organizadorId}`))
    : false;

  const handleReset = () => {
    if (organizadorId) {
      localStorage.removeItem(`arena_campadmin_tour_completed_${organizadorId}`);
    }
    onStartFullTour();
  };

  const modulesList = [
    {
      stepIndex: 1,
      id: 'homologacao',
      icon: Users,
      badge: 'Módulo 1',
      title: 'Homologação & Chave Pix',
      desc: 'Configuração da chave Pix do organizador, análise e aprovação de atletas inscritos e auditoria.'
    },
    {
      stepIndex: 4,
      id: 'campeonatos',
      icon: Trophy,
      badge: 'Módulo 2',
      title: 'Gestão de Campeonatos',
      desc: 'Criação de novos eventos, respeito à cota liberada, alteração de status, edição e exclusão.'
    },
    {
      stepIndex: 7,
      id: 'chaveamento',
      icon: Layers,
      badge: 'Módulo 3',
      title: 'Chaveamento de Lutas',
      desc: 'Visualização, geração de chaves por categoria e acompanhamento dos combates em tempo real.'
    },
    {
      stepIndex: 8,
      id: 'modalidades',
      icon: Activity,
      badge: 'Módulo 4',
      title: 'Cadastro de Modalidades',
      desc: 'Regras e modalidades (Gi, No-Gi) vinculadas aos seus eventos oficiais.'
    },
    {
      stepIndex: 9,
      id: 'cupons',
      icon: Landmark,
      badge: 'Módulo 5',
      title: 'Cupons Promocionais',
      desc: 'Criação de cupons de desconto percentual para atletas e academias parceiras.'
    }
  ];

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in text-left">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-6 relative overflow-hidden"
      >
        {/* Glow de fundo */}
        <div className="absolute -top-24 -right-24 w-52 h-52 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top Header */}
        <div className="flex items-start justify-between gap-3 border-b border-neutral-850 pb-4 relative z-10">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-gradient-to-br from-orange-500 to-red-600 rounded-2xl text-white shadow-lg shadow-orange-500/20">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  Como Usar Este Painel
                </h3>
                <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30">
                  Guia Interativo
                </span>
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                Aprenda a operar todas as funções do painel com nosso tour visual passo a passo.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 rounded-xl transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Botão de Destaque: Iniciar Tour Completo */}
        <div className="space-y-3 relative z-10">
          <button
            onClick={onStartFullTour}
            className="w-full p-4 bg-gradient-to-r from-orange-500 via-orange-600 to-red-600 hover:from-orange-600 hover:to-red-700 text-white rounded-2xl shadow-xl shadow-orange-500/20 transition-all flex items-center justify-between group active:scale-[0.98] cursor-pointer"
          >
            <div className="flex items-center gap-3 text-left">
              <div className="p-2.5 bg-white/20 rounded-xl text-white group-hover:scale-110 transition-transform">
                <Play className="w-5 h-5 fill-white" />
              </div>
              <div>
                <strong className="block text-sm font-black uppercase tracking-wider">
                  Iniciar Tour Completo Passo a Passo
                </strong>
                <span className="text-[11px] text-orange-100 font-normal">
                  Passa por todas as 10 etapas guiadas e ilumina cada botão e função real.
                </span>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-white/80 group-hover:translate-x-1 transition-transform shrink-0" />
          </button>

          {/* Status do Tour */}
          <div className="flex items-center justify-between px-3 py-2 bg-neutral-900/60 border border-neutral-850 rounded-xl text-[11px] text-neutral-400">
            <span className="flex items-center gap-1.5">
              {isCompleted ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300 font-bold">Onboarding já concluído anteriormente</span>
                </>
              ) : (
                <>
                  <HelpCircle className="w-3.5 h-3.5 text-orange-400" />
                  <span>Onboarding disponível para visualização</span>
                </>
              )}
            </span>
            <button
              onClick={handleReset}
              className="text-orange-400 hover:text-orange-300 font-bold uppercase text-[10px] flex items-center gap-1 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reiniciar Tour
            </button>
          </div>
        </div>

        {/* Acesso Rápido por Módulo */}
        <div className="space-y-2.5 relative z-10">
          <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block">
            Ou explore um módulo específico:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[220px] overflow-y-auto pr-1">
            {modulesList.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  onClick={() => onStartModuleTour(m.stepIndex)}
                  className="p-3 bg-neutral-900/70 hover:bg-neutral-850/90 border border-neutral-800 hover:border-orange-500/40 rounded-2xl transition text-left group flex items-start gap-2.5 cursor-pointer"
                >
                  <div className="p-2 bg-neutral-800 group-hover:bg-orange-500/20 text-orange-400 rounded-xl transition shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <strong className="text-xs font-black text-white group-hover:text-orange-400 transition truncate">
                        {m.title}
                      </strong>
                    </div>
                    <p className="text-[10px] text-neutral-400 line-clamp-2 leading-relaxed mt-0.5">
                      {m.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Rodapé */}
        <div className="flex items-center justify-end pt-3 border-t border-neutral-850">
          <button
            onClick={onClose}
            className="py-2 px-5 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-xl text-xs font-bold transition cursor-pointer"
          >
            Fechar Menu
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
