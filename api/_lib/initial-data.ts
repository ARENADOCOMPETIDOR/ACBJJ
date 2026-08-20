import type { User, Student, Professor, ClassUnit, NewsItem, VideoItem, TrainingSchedule, LiveStreamItem, RewardItem } from '../../src/types';

export const INITIAL_USERS: User[] = [

  {
    id: 349,
    email: 'admin@admin.com',
    senha: '123',
    nome: 'YURI CRUZ',
    tipo: 'admin',
    tratamento: 'Professor',
    aprovado: true,
    fotoPerfil: '',
    whatsapp: '(11) 98888-7777',
    endereco: 'Rua das Lutas, 450 - São Paulo',
    tipoSangue: 'A+',
    alergico: 'Nenhum',
    dataNascimento: '1980-01-01',
    cpf: '00000000000',
    faixa: 'Faixa Preta',
    graduacao: 'Faixa Preta',
    perfilLabel: 'Administrador',
  }
];

export const INITIAL_STUDENTS: Student[] = [];
export const INITIAL_PROFESSORS: Professor[] = [];
export const INITIAL_TURMAS: ClassUnit[] = [];
export const INITIAL_TRAINING_SCHEDULES: TrainingSchedule[] = [];
export const INITIAL_GRADE: string[] = [];
export const INITIAL_NEWS: NewsItem[] = [];
export const INITIAL_VIDEOS: VideoItem[] = [];
export const INITIAL_CAROUSEL_FOTOS: string[] = [];

export const INITIAL_LIVE_STREAMS: LiveStreamItem[] = [];

export const INITIAL_REWARDS: RewardItem[] = [
  {
    id: 'rew-1',
    titulo: 'Grau Oficial na Faixa (Reconhecimento)',
    descricao: 'Atingiu a meta de frequência e consistência para indicação técnica de grau no exame.',
    nivelRequerido: 3,
    xpRequerido: 600,
    categoria: 'graduacao',
    icone: '🥋',
    badge: 'Graduação',
    valorEstimado: 'Inestimável',
    regrasResgate: 'Exige avaliação técnica do professor responsável.',
    limiteEstoque: null,
    ativo: true,
    ordem: 1,
  },
  {
    id: 'rew-2',
    titulo: 'Patch Oficial ACBJJ Pro',
    descricao: 'Patch bordado oficial de alta definição para costurar no seu kimono.',
    nivelRequerido: 5,
    xpRequerido: 1200,
    categoria: 'equipamento',
    icone: '🛡️',
    badge: 'Equipamento',
    valorEstimado: 'R$ 45,00',
    regrasResgate: 'Retirar na secretaria da academia.',
    limiteEstoque: 50,
    ativo: true,
    ordem: 2,
  },
  {
    id: 'rew-3',
    titulo: 'Isenção de Taxa em Torneio Interno',
    descricao: 'Inscrição gratuita garantida no próximo torneio interno ACBJJ.',
    nivelRequerido: 8,
    xpRequerido: 2500,
    categoria: 'campeonato',
    icone: '🏆',
    badge: 'Competição',
    valorEstimado: 'R$ 120,00',
    regrasResgate: 'Válido para a próxima edição do Torneio Interno.',
    limiteEstoque: 20,
    ativo: true,
    ordem: 3,
  },
  {
    id: 'rew-4',
    titulo: 'Camiseta Oficial Time de Competição',
    descricao: 'Camiseta dry-fit exclusiva para atletas em destaque da equipe.',
    nivelRequerido: 10,
    xpRequerido: 3500,
    categoria: 'equipamento',
    icone: '👕',
    badge: 'Oficial',
    valorEstimado: 'R$ 89,90',
    regrasResgate: 'Escolha de tamanho na secretaria.',
    limiteEstoque: 30,
    ativo: true,
    ordem: 4,
  },
  {
    id: 'rew-5',
    titulo: 'Treino VIP / Privado com Mestre Responsável',
    descricao: 'Sessão individual de 45 minutos para ajuste de detalhes técnicos e refinamento do seu jogo.',
    nivelRequerido: 14,
    xpRequerido: 6000,
    categoria: 'experiencia',
    icone: '⭐',
    badge: 'Exclusivo',
    valorEstimado: 'R$ 250,00',
    regrasResgate: 'Agendamento prévio com a coordenação.',
    limiteEstoque: 10,
    ativo: true,
    ordem: 5,
  },
  {
    id: 'rew-6',
    titulo: 'Rashguard Oficial Edição Especial',
    descricao: 'Rashguard compressão premium ACBJJ Pro com proteção UV50+.',
    nivelRequerido: 18,
    xpRequerido: 9000,
    categoria: 'equipamento',
    icone: '🥋',
    badge: 'Premium',
    valorEstimado: 'R$ 180,00',
    regrasResgate: 'Retirada na academia com entrega de certificado.',
    limiteEstoque: 15,
    ativo: true,
    ordem: 6,
  },
  {
    id: 'rew-7',
    titulo: 'Kimono ACBJJ Gold Edition',
    descricao: 'O auge da dedicação: Kimono trançado ouro personalizado com o seu nome bordado.',
    nivelRequerido: 25,
    xpRequerido: 15000,
    categoria: 'reconhecimento',
    icone: '👑',
    badge: 'Lendário',
    valorEstimado: 'R$ 490,00',
    regrasResgate: 'Produção sob medida personalizada para o atleta.',
    limiteEstoque: 5,
    ativo: true,
    ordem: 7,
  },
];

