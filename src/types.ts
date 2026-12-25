// [ACBJJ Oficial] Tipagem Oficial: Contratos, Auditoria, Aceites e Identidade
export type UserRole = 'admin' | 'professor' | 'aluno' | 'instrutor' | 'arbitro';

export function calculatePersonAge(birthDateString?: string): number {
  if (!birthDateString) return 99;
  const clean = birthDateString.trim();
  const parts = clean.split('-');
  if (parts.length === 3) {
    const bYear = parseInt(parts[0], 10);
    const bMonth = parseInt(parts[1], 10);
    const bDay = parseInt(parts[2], 10);
    if (!isNaN(bYear) && !isNaN(bMonth) && !isNaN(bDay)) {
      const spToday = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      const [tDay, tMonth, tYear] = spToday.split('/').map(Number);
      let age = tYear - bYear;
      if (tMonth < bMonth || (tMonth === bMonth && tDay < bDay)) {
        age--;
      }
      return age;
    }
  }
  const birthDate = new Date(birthDateString);
  if (isNaN(birthDate.getTime())) return 99;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

export function isAdultPerson(person: { dataNascimento?: string; cpf?: string; responsavelNome?: string; contatoEmergenciaNome?: string; tipo?: string }): boolean {
  if (person.tipo === 'admin' || person.tipo === 'professor' || person.tipo === 'instrutor') return true;
  if (person.cpf && person.cpf.startsWith('INF-')) return false;
  if (person.dataNascimento) {
    const age = calculatePersonAge(person.dataNascimento);
    return age >= 18;
  }
  return true;
}

export type TituloTratamento =
  | 'Professor'
  | 'Professora'
  | 'Instrutor'
  | 'Instrutora'
  | 'Mestre'
  | 'Mestra'
  | 'Sensei'
  | 'Treinador'
  | 'Treinadora'
  | string;

export interface User {
  id: number;
  email: string;
  senha: string;
  nome: string;
  tipo: UserRole;
  cargo?: string;
  aprovado: boolean;
  status?: string;
  fotoPerfil: string;
  whatsapp: string;
  naoPossuiWhatsapp?: boolean;
  naoPossuiEmail?: boolean;
  endereco: string;
  tipoSangue: string;
  alergico: string;
  dataNascimento: string;
  genero?: string;
  responsavelNome?: string;
  responsavelCpf?: string;
  responsavelTelefone?: string;
  responsavelEmail?: string;
  academia?: string;
  professorResponsavelId?: number;
  professorResponsavelNome?: string;
  perfilLabel?: string;
  dataInicioTreino?: string;
  contatoEmergenciaNome?: string;
  contatoEmergenciaTelefone?: string;
  cpf?: string;
  rg?: string;
  isCpfProvisorio?: boolean;
  cpfProvisorioDataCriacao?: string;
  cpfProvisorioSubstituidoEm?: string;
  cpfProvisorioSubstituidoPor?: string;
  cpfProvisorioAnterior?: string;
  faixa?: string;
  graduacao?: string;
  tratamento?: TituloTratamento;
  tituloExibicao?: string;
  turma?: string;
  turmaId?: string;
  turmaIds?: string[];
  turmas?: string[];
  carteirinhaTurmaFixadaId?: string;
  carteirinhaTurmaTextoPersonalizado?: string;
  carteirinhaCargoTexto?: string;
  isExplicitTurmaUpdate?: boolean;
  horario?: string;
  statusAnuidade?: string;
  statusMensalidade?: string;
  exameSaudeData?: string;
  peso?: string;
  altura?: string;
  observacoesMedicas?: string;
  cidade?: string;
  estado?: string;
  dataAprovacao?: string;
  dataCadastro?: string;
  createdAt?: string;
  dataInscricao?: string;
  token?: string;
  uid?: string;
  alunoId?: number | string;
  primeiroLoginRealizado?: boolean;
  dataPrimeiroLogin?: string;
  dataUltimoLogin?: string;
}

export interface Student {
  id: number;
  usuarioId: number | null;
  userId?: string;
  uid?: string;
  nome: string;
  email?: string;
  cpf: string;
  dataNascimento: string;
  idade: number;
  tipo?: UserRole | string;
  genero?: string;
  responsavelNome?: string;
  responsavelCpf?: string;
  responsavelTelefone?: string;
  responsavelEmail?: string;
  academia?: string;
  endereco: string;
  cidade?: string;
  estado?: string;
  whatsapp: string;
  naoPossuiWhatsapp?: boolean;
  naoPossuiEmail?: boolean;
  telefone?: string;
  professor?: string;
  tipoSangue: string;
  alergico: string;
  faixa: string;
  graduacao?: string;
  graus?: number;
  fotoPerfil: string;
  ativo: boolean;
  status?: string;
  presencas?: number;
  checkins: string[]; // dates in YYYY-MM-DD
  diasIgnoradosFrequencia?: string[]; // datas (YYYY-MM-DD) excluídas de qualquer contagem de falta/presença (neutralizadas)
  pontosCompeticao: number;
  notaAvaliacao: number | null;
  mediaGeral: number;
  medalhasOuro: number;
  medalhasPrata: number;
  medalhasBronze: number;
  professorResponsavelId?: number;
  professorResponsavelNome?: string;
  turma?: string;
  turmaId?: string;
  turmaIds?: string[];
  turmas?: string[];
  carteirinhaTurmaFixadaId?: string;
  carteirinhaTurmaTextoPersonalizado?: string;
  carteirinhaCargoTexto?: string;
  isExplicitTurmaUpdate?: boolean;
  horario?: string;
  dataInicioTreino?: string;
  contatoEmergenciaNome?: string;
  contatoEmergenciaTelefone?: string;
  isCpfProvisorio?: boolean;
  cpfProvisorioDataCriacao?: string;
  cpfProvisorioSubstituidoEm?: string;
  cpfProvisorioSubstituidoPor?: string;
  cpfProvisorioAnterior?: string;
  historicoProvas?: any[];
  historicoGraduacoes?: any[];
  historicoMedalhas?: HistoricoMedalha[];
  xpTotal?: number;
  nivel?: number;
  foto?: string;
  dataAprovacao?: string;
  dataCadastro?: string;
  createdAt?: string;
  isHistorico?: boolean;
}

/**
 * Remove campos de turma do payload para evitar que chamadas secundárias
 * (check-in, notas, medalhas, graduações, etc.) sobrescrevam as turmas salvas no banco.
 */
export function stripTurmaFields<T extends Record<string, any>>(obj: T): Omit<T, 'turmaIds' | 'turmas' | 'turma' | 'turmaId' | 'isExplicitTurmaUpdate'> {
  const { turmaIds, turmas, turma, turmaId, isExplicitTurmaUpdate, ...rest } = obj;
  return rest as any;
}

export interface HistoricoMedalha {
  id: number;
  alunoId: number;
  tipo: 'ouro' | 'prata' | 'bronze';
  evento: string;
  pontosXP: number;
  concedidoPor?: string;
  dataConcessao: string;
}

export interface Professor {
  id: number;
  nome: string;
  email: string;
  aprovado: boolean;
  cpf?: string;
  fotoPerfil?: string;
  whatsapp?: string;
  faixa?: string;
  grau?: string;
  tratamento?: TituloTratamento;
  tituloExibicao?: string;
  usuarioId?: number;
  turmasResponsaveis?: string[];
  ativo?: boolean;
  tipo?: UserRole | string;
  uid?: string;
  isHistorico?: boolean;
}

export interface CheckinRequest {
  id?: string;
  alunoId: number;
  alunoNome?: string;
  data: string; // YYYY-MM-DD
  turma?: string;
  status?: string;
  dataHora?: string;
  tipoCheckin?: string;
  turmaId?: string;
  userId?: string;
  origem?: string;
  horario?: string;
}

export interface CheckinLocation {
  id: string;
  nome: string;
  latitude: number;
  longitude: number;
  raioMetros: number;
  ativo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProfessorCheckinRecord {
  id: string;
  usuarioId: number | string;
  nome: string;
  cargo: 'professor' | 'instrutor' | string;
  data: string; // YYYY-MM-DD
  hora: string; // HH:mm:ss
  timestamp: number;
  status: 'PENDENTE' | 'CONFIRMADO' | 'REJEITADO';
  adminResponsavelNome?: string;
  adminResponsavelId?: number | string;
  dataConfirmacao?: string;
  motivoRejeicao?: string;
  turma?: string;
  origem?: string;
  carteirinhaCode?: string;
  cpf?: string;
  tipoCheckin?: string;
}

export interface PresencaRecord {
  id: string;
  userId?: string | number;
  uid?: string;
  alunoId?: string | number;
  nome: string;
  tipo: 'aluno' | 'professor' | 'instrutor' | 'admin' | string;
  cpf?: string;
  carteirinhaCode?: string;
  rawCode?: string;
  authCode?: string;
  credentialId?: string;
  metodoValidacao?: string;
  professorResponsavel?: string;
  homologadoPor?: string;
  homologadoEm?: string;
  motivoRecusa?: string;
  data: string; // YYYY-MM-DD
  horario: string; // HH:mm:ss
  timestamp: string | number;
  origem: 'leitor' | 'manual' | 'entrada' | string;
  status: 'confirmada' | 'duplicada' | 'rejeitada' | 'pendente' | string;
  faixaCargo?: string;
  turma?: string;
  rawPresenca?: any;
  createdAt?: string;
}

export type CommunicationKind = 'imediata' | 'agendada' | 'boas_vindas' | 'institucional_persistente';
export type PersistentDisplayRule = 'uma_vez' | 'nao_lida' | 'sempre_ativa';
export type PersistentAudienceType =
  | 'todos'
  | 'individual'
  | 'turma'
  | 'faixa'
  | 'em_risco'
  | 'campeonato'
  | 'graduacao'
  | 'inativos'
  | 'todos_inclusive_futuros'
  | 'novos_usuarios_primeiro_login'
  | 'institucional_persistente';

export interface NotificationReceipt {
  userId: string | number;
  userNome?: string;
  userEmail?: string;
  displayedAt?: string;
  readAt?: string;
  status: 'entregue' | 'visualizado' | 'lido' | 'dispensado';
}

export interface Notification {
  id: string;
  usuarioId?: number | string;
  destinatarioId?: number | string;
  texto: string;
  data: string;
  para: string; // 'Todos os alunos', specific name, or category
  de: string;
  createdById?: string;
  autorId?: string;
  autorNome?: string;
  autorEmail?: string;
  autorTipo?: string;
  titulo?: string;
  hora?: string;
  categoria?: 'Aula' | 'Evento' | 'Campeonato' | 'Aviso' | 'Financeiro' | 'Sistema' | 'IA' | 'Suporte' | 'Personalizado' | 'Boas-vindas' | 'Institucional' | string;
  prioridade?: 'Normal' | 'Importante' | 'Urgente';
  status?: 'Enviada' | 'Lida' | 'Não Lida' | 'Pendente' | 'Arquivada' | 'Agendada' | 'Falha' | 'Ativa' | 'Expirada' | 'Desativada';
  visualizacoes?: number;
  lidaPor?: string[]; // Array of user keys/IDs who read this notification
  visualizadaPor?: (string | NotificationReceipt)[];
  recibos?: NotificationReceipt[];
  lida?: boolean;
  arquivada?: boolean;
  agendadaPara?: string; // Scheduled date/time
  turma?: string;
  faixaTarget?: string;
  equipeTarget?: string;
  tipo?: 'enviada' | 'recebida' | 'sistema' | 'whatsapp' | 'campanha';

  // Persistent Communications & Welcome Messages
  tipoComunicacao?: CommunicationKind;
  tipoPersistencia?: 'nenhuma' | 'boas_vindas' | 'institucional_persistente' | 'todos_inclusive_futuros';
  audienceType?: PersistentAudienceType | string;
  dataInicio?: string; // YYYY-MM-DD
  dataFim?: string; // YYYY-MM-DD (Expiration date)
  semExpiracao?: boolean; // Vigência permanente / indeterminada (nunca sai automaticamente)
  imagemUrl?: string; // Imagem / banner opcional anexado à notificação ou comunicado
  regraExibicao?: PersistentDisplayRule; // 'uma_vez' | 'nao_lida' | 'sempre_ativa'
  ativo?: boolean; // Can be activated / paused / archived without deleting history
  canal?: CanalComunicacao; // 'notificacao_app' | 'whatsapp' | 'email' | 'todos'
  publicoAlvo?: string;
  novosUsuariosAlcancados?: number;
}

export interface TurmaProfessor {
  id?: number;
  turmaId: string | number;
  professorId: number | string;
  cargo?: 'professor' | 'instrutor' | string;
  isPrincipal?: boolean;
  nome?: string;
}

export interface ClassUnit {
  id: string;
  nome: string;
  horario: string;
  diaSemana?: string;
  diasSemana?: string[] | string;
  dias?: string;
  status?: 'aguardando' | 'confirmado' | 'cancelado';
  professorId?: number | string;
  professorNome?: string;
  professor?: string;
  instrutorId?: number | string;
  instrutorNome?: string;
  instrutor?: string;
  // N:N Multi-Professores / Instrutores
  professores?: TurmaProfessor[];
  professoresIds?: (number | string)[];
  professorIds?: (number | string)[];
  // Legacy / alias compatibility
  professorResponsavelId?: number | string;
  professorResponsavelNome?: string;
  instrutorResponsavelId?: number | string;
  instrutorResponsavelNome?: string;
  locked?: boolean;
}

export type Turma = ClassUnit;

export interface UsuarioTurma {
  id?: number;
  usuarioId: string | number;
  turmaId: string;
  createdAt?: string;
}

export interface MensalidadeAluno {
  id: string;
  alunoId: string;
  alunoNome?: string;
  valor: number;
  valorOriginal: number;
  desconto: number;
  competencia: string;
  dataVencimento: string;
  dataPagamento?: string;
  status: 'Pendente' | 'Em Análise' | 'Pago' | 'Atrasado' | 'Cancelado' | 'Estornado';
  metodoPagamento?: string;
  transactionId?: string;
  pixTxid?: string;
  observacao?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ExamPresentationFormat = 'sequencial' | 'lista';

export type ExamTargetAudienceType =
  | 'todos_alunos'
  | 'turma'
  | 'aluno'
  | 'todos_professores'
  | 'todos_instrutores'
  | 'todos_professores_instrutores'
  | 'profissionais_selecionados';

export interface ExamStaffTargetMeta {
  id: number | string;
  uid?: string;
  nome: string;
  tipo: 'professor' | 'instrutor' | 'admin';
}

export interface ExamQuestion {
  numero: number;
  tipo: 'objetiva' | 'discursiva';
  pergunta: string;
  pontuacao: number;
  opcaoA?: string;
  opcaoB?: string;
  opcaoC?: string;
  opcaoD?: string;
  opcaoE?: string;
  respostaCorreta: string; // Correct letter (A-E) or teacher's key answer
  tempoSegundos?: number | null; // Optional individual per-question time limit in seconds
}

export interface SentExam {
  id: number;
  cicloId?: string; // Optional reference to EvaluationCycle (e.g. "ciclo-2026-2")
  alunoId: number | 'todos' | string;
  turmaId?: string;
  turmaNome?: string;
  publicoAlvoTipo?: ExamTargetAudienceType;
  destinatariosIds?: string[];
  destinatariosMeta?: ExamStaffTargetMeta[];
  tipo: 'objetiva' | 'discursiva';
  tituloProva: string;
  formatoApresentacao?: ExamPresentationFormat; // Defaults to 'sequencial' for new exams, 'lista' for legacy
  tempoPadraoSegundos?: number | null; // Global per-question time limit in seconds (overrides individual)
  tempoTotalEstimadoSegundos?: number | null; // Sum of question limits when all questions are timed
  possuiQuestoesSemTempo?: boolean;
  questoes: ExamQuestion[];
  questoesCount?: number;
  pontuacaoTotal: number;
  data: string;
  dataEnvioISO?: string;
  dataCriacaoISO?: string;
  prazoDias?: number;
  dataLimiteISO?: string;
  agendamentoAtivo?: boolean;
  statusLiberacao?: 'PROGRAMADA' | 'LIBERADA' | 'ENCERRADA';
  dataLiberacaoProgramadaISO?: string | null;
  dataLiberacaoEfetivaISO?: string | null;
  enviadoPor: string;
  professorId?: string | number;
  respostas: {
    [studentId: number]: {
      [questionIndex: number]: string; // A-E or discursive text
    };
  };
  notas: {
    [studentId: number]: number; // graded point value
  };
  antifraudeFlags?: {
    [studentId: number]: boolean | { dataHora?: string; motivo?: string };
  };
  refazerLiberadoFlags?: {
    [studentId: number]: {
      liberadoEm: string;
      liberadoPor?: string;
      vezesLiberadas: number;
    };
  };
}

export type ExamAttemptQuestionStatus =
  | 'nao_iniciada'
  | 'em_andamento'
  | 'respondida'
  | 'expirada'
  | 'antifraude';

export interface ExamAttemptQuestionTiming {
  questionIndex: number;
  questionNumber: number;
  questionType: 'objetiva' | 'discursiva';
  pontuacaoMax: number;
  timeLimitSeconds: number | null;
  startedAtMs: number | null;
  deadlineAtMs: number | null;
  finishedAtMs: number | null;
  timeSpentSec: number;
  status: ExamAttemptQuestionStatus;
  chosenAnswer?: string | null;
  correctAnswer?: string | null;
  isCorrect?: boolean | null;
  pointsAwarded?: number | null;
}

export interface ExamAttempt {
  id: string;
  examId: string | number;
  examTitle?: string;
  examType?: 'objetiva' | 'discursiva';
  participantType: 'aluno' | 'professor' | 'instrutor';
  participantId: string;
  userId?: string | null;
  userUid?: string | null;
  alunoId?: string | null;
  participantName?: string;
  participantRole?: string;
  attemptNumber: number;
  formatoApresentacao: ExamPresentationFormat;
  currentQuestionIndex: number;
  totalQuestions: number;
  respostas: { [questionIndex: number]: string };
  confirmedQuestions: { [questionIndex: number]: boolean };
  expiredQuestions: { [questionIndex: number]: boolean };
  questionTimings: { [questionIndex: number]: ExamAttemptQuestionTiming };
  startedAtISO: string;
  questionStartedAtISO?: string | null;
  questionDeadlineAtISO?: string | null;
  finishedAtISO?: string | null;
  totalTimeSpentSec: number;
  status: 'em_andamento' | 'concluida' | 'antifraude' | 'expirada';
  score: number | null;
  maxScore: number;
  antifraudeTriggered: boolean;
  antifraudeDetail?: string | null;
  gradedBy?: string | null;
  gradedAtISO?: string | null;
  feedbackProfessor?: string | null;
}

export interface NewsItem {
  id: number;
  titulo: string;
  conteudo: string;
  tipo: 'noticia' | 'aviso' | 'urgente';
  data: string;
  autor: string;
}

export interface VideoItem {
  id: number;
  titulo: string;
  descricao: string;
  url: string;
  videoId: string | null; // YouTube ID if applicable
  arquivoLocal: string | null; // Base64 data if local upload
  tipoFonte: 'youtube' | 'local';
  data: string;
  autor: string;
}

export interface LiveSponsor {
  id: string;
  nome: string;
  imagemUrl: string; // banner URL or base64
  tempoExibicaoSegundos: number; // default e.g. 15
  ativo: boolean;
}

export interface LiveStreamItem {
  id: string;
  titulo: string;
  descricao: string;
  dataHoraAgendada: string; // ISO string
  duracaoMinutos?: number;
  professorId?: number;
  professorNome: string;
  status: 'agendada' | 'ao_vivo' | 'pausada' | 'encerrada' | 'cancelada';
  publicoAlvo: 'todos' | 'professores' | 'instrutores' | 'competidores' | 'turma' | 'categoria' | 'usuarios';
  turmaTarget?: string;
  categoriaTarget?: string;
  usuariosTargetIds?: number[];
  
  // Transmission Provider Architecture
  tipoProvedor?: 'google_meet' | 'estudio_arena' | 'zoom' | 'teams' | 'youtube' | 'vimeo';
  visibilidade?: 'publica' | 'privada'; // Link público ou acesso restrito à conta autorizada

  // Arena Studio Internal Room Identifier (for native WebRTC / future LiveKit SFU)
  arenaRoomId?: string;
  
  // Google Meet integration
  meetUrl?: string; // Google Meet URI (or external stream URI)
  meetSpaceName?: string;
  
  // Google Drive & Recording
  driveFileId?: string;
  driveFolderId?: string;
  gravacaoUrl?: string; // Recording stream or video URL
  gravacaoStatus?: 'processando' | 'disponivel' | 'expirada';
  dataExpiracaoGravacao?: string; // ISO date (15 days default)
  diasRetencao: number; // default 15
  
  // Championship link
  isCampeonato?: boolean;
  campeonatoId?: string | number;
  campeonatoNome?: string;
  
  // Real-time Sponsors
  patrocinadorAtivoId?: string | null;
  patrocinadores: LiveSponsor[];
  
  createdAt: string;
}

export interface CertificateItem {
  id: number;
  alunoId: number;
  alunoNome: string;
  nomeArquivo: string;
  arquivoPDF: string; // URL / doc reference or data URL
  data: string;
  enviadoPor: string;
  fileHash?: string;
  fileSizeBytes?: number;
  storageUrl?: string;
}

export interface BirthdayWishes {
  id: number;
  alunoId: number;
  data: string; // YYYY-MM-DD
  de: string;
  automatico: boolean;
  mensagem: string;
}

export interface EvaluationCycle {
  id: string;
  nome: string; // e.g. "1º Semestre 2026"
  status: 'ativo' | 'encerrado';
  dataInicio: string; // YYYY-MM-DD
  dataFim?: string; // YYYY-MM-DD
  dataEncerramento?: string;
  encerradoPor?: string;
}

export interface EvaluationCriteriaConfig {
  id: string;
  nome: string;
  peso: number;
  descricao?: string;
}

export interface EvaluationSettings {
  notaMinima: number; // default 7.0
  frequenciaMinima: number; // default 75 (%)
  criterios: EvaluationCriteriaConfig[];
}

export interface StudentEvaluationRecord {
  id: string;
  cicloId: string;
  alunoId: number;
  alunoNome: string;
  alunoCpf?: string;
  alunoFaixa: string;
  alunoTurma?: string;
  professorId?: number | string;
  professorNome: string;
  createdById?: string;
  createdByName?: string;
  createdByType?: string;
  avaliacaoParcial?: boolean;
  tipoAvaliacao?: 'parcial' | 'final';
  dataAvaliacao: string;
  
  // Criteria grades: map of criteria id/key -> grade (0 to 10)
  notas: Record<string, number>;
  
  // Automatic theoretical exam score
  teoriaConceitosNota?: number;

  // Computed evaluation details
  mediaFinal: number;
  presencasConfirmadas: number;
  totalAulasRealizadas: number;
  frequenciaPercent: number; // 0 to 100
  
  // Status
  aprovado: boolean;
  motivoReprovacao?: string; // Reason if reproved
  
  observacoes?: string;
  dataGraduacaoSugerida?: string;
}

export interface TrainingSchedule {
  id: string;
  turmaId?: string;
  diaSemana: string;
  horario: string;
  status: 'aguardando' | 'confirmado' | 'cancelado';
  professorId?: number | string;
  professorNome?: string;
  instrutorId?: number | string;
  instrutorNome?: string;
  nomeTurma?: string;
  locked?: boolean;
}

export interface PublicidadeItem {
  id: string;
  imagemUrl: string; // URL or base64
  paginas: string[]; // List of pages where it should appear
  slideNumero?: number;
  nomeEmpresa?: string; // Nome da Empresa / Patrocinador (referência interna)
  linkUrl?: string; // URL da Publicidade (link de destino)
  status?: 'ativa' | 'arquivada'; // Status da campanha
  dataCriacao?: string; // Data de criação
  dataUltimaEdicao?: string; // Data da última alteração
  visualizacoes?: number; // Contador de visualizações
  cliques?: number; // Contador de cliques
  historicoCliques?: { dataHora: string; pagina: string }[]; // Registro detalhado de cliques
}

export interface JustificativaFalta {
  id: string;
  alunoId: number;
  alunoNome: string;
  userId?: string | number;
  turmaId?: string | number;
  turma?: string;
  horario?: string;
  professorNome?: string;
  data: string; // YYYY-MM-DD (data da aula)
  dataFalta?: string; // Compatibilidade com registros legados
  dataEnvio?: string;
  motivo: string;
  status: 'pendente' | 'aprovada' | 'rejeitada'; // pendente | aprovada (Presença Justificada) | rejeitada (Falta)
  resposta?: string;
  analisadoPor?: string;
  dataAnalise?: string;
  revertidaPorAdmin?: boolean;
  dataReversao?: string;
  revertidoPor?: string;
  motivoReversao?: string;
}

export interface JustificativaFaltaProfessor {
  id: string;
  professorId: number | string;
  professorNome: string;
  cargo?: 'professor' | 'instrutor' | string;
  turma?: string;
  horario?: string;
  data: string; // YYYY-MM-DD (data da aula)
  dataEnvio?: string;
  motivo: string;
  status: 'pendente' | 'aprovada' | 'rejeitada';
  resposta?: string;
  analisadoPor?: string;
  dataAnalise?: string;
}

export interface RecuperacaoSenha {
  id: string;
  cpf: string;
  email?: string;
  data: string;
  status: 'pendente' | 'resolvido';
}

export interface CarteirinhaConfig {
  corPrincipal: string;
  corSecundaria: string;
  usarGradient: boolean;

  logoPrincipalUrl: string;
  logoUsarBranca: boolean;
  logoPosicao: 'esquerda' | 'centro' | 'direita';

  textoMarcaDagua: string;
  opacidadeMarcaDagua: number;
  posicaoMarcaDagua: 'centro' | 'inferior-direita' | 'superior-esquerda';
  fonteMarcaDagua?: string;
  tamanhoFonteMarcaDagua?: number;
  offsetXMarcaDagua?: number;
  offsetYMarcaDagua?: number;
  rotacaoMarcaDagua?: number;

  nomeInstituicao: string;
  numeroAcademia: string;
  localizacaoTexto: string;
  exibirBandeiraBrasil: boolean;

  exibirFoto: boolean;
  exibirNome: boolean;
  exibirRegistro: boolean;
  exibirProfessor: boolean;
  exibirTurma: boolean;
  exibirGraduacao: boolean;
  exibirValidade: boolean;
  exibirLocalizacao: boolean;
  exibirQrCode: boolean;
  exibirMarcaDagua: boolean;
  exibirStatus: boolean;
  exibirNumeroAcademia: boolean;

  // Personalização do Verso
  versoCorPrincipal?: string;
  versoCorSecundaria?: string;
  versoUsarGradient?: boolean;

  versoLogoExibir?: boolean;
  versoLogoPosicao?: 'esquerda' | 'centro' | 'direita';
  versoLogoTamanho?: number;

  versoMarcaDaguaExibir?: boolean;
  versoMarcaDaguaPosicao?: 'centro' | 'inferior-direita' | 'superior-esquerda';
  versoMarcaDaguaOpacidade?: number;
  versoMarcaDaguaTamanho?: number;
  versoMarcaDaguaOffsetX?: number;
  versoMarcaDaguaOffsetY?: number;
  versoMarcaDaguaRotacao?: number;

  versoQrPosicao?: 'centro' | 'esquerda' | 'direita';
  versoQrTamanho?: number;

  versoCodigoPosicao?: 'centro' | 'esquerda' | 'direita';
  versoCodigoFonte?: string;
  versoCodigoTamanho?: number;

  versoExibirRegistro?: boolean;
  versoExibirValidade?: boolean;
  versoExibirStatus?: boolean;
  versoExibirMensagem?: boolean;
  versoMensagemSeguranca?: string;
  versoTextoMarcaDagua?: string;
  versoTextoRegulamento?: string;
}

export interface CarteirinhaCredential {
  id?: string;
  credentialId: string;
  entityType?: 'user' | 'student';
  entityId?: number | string;
  userId: number | string;
  userNome: string;
  userTipo?: string;
  fotoPerfil?: string;
  authCode: string; // e.g. "ACBJJ-7K4P-92XM"
  qrToken: string; // URL or opaque token inside QR code
  registro: string;
  status: 'ativo' | 'inativo' | 'cancelado' | 'revogado';
  validade: string;
  createdAt: string;
  updatedAt: string;
  revokedAt?: string;
  viasEmitidas?: number;
  rawCarteirinha?: any;
}

export interface CarteirinhaAuthLog {
  id: string;
  credentialId: string;
  entityType?: 'user' | 'student';
  entityId?: number | string;
  userId: number | string;
  userNome: string;
  dataHora: string;
  metodo: 'qr_code' | 'codigo_manual';
  resultado: 'valido' | 'invalido' | 'expirado' | 'cancelado' | 'inativo' | 'revogado';
  verificadoPor?: string;
}

export interface UserCarteirinhaData {
  entityType?: 'user' | 'student';
  entityId?: number | string;
  userId: number | string;
  status: 'ativo' | 'inativo' | 'cancelado' | 'revogado';
  validade: string;
  dataEmissao: string;
  viasEmitidas: number;
  historicoEmissoes: { id: string; data: string; acao: string; motivo?: string }[];
  credentialId?: string;
  motivoAtualizacao?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId?: number;
  usuarioId?: number;
  userNome?: string;
  usuarioNome?: string;
  usuarioEmail?: string;
  userTipo?: string;
  acao: 'CRIACAO' | 'ATUALIZACAO' | 'EXCLUSAO' | 'SINCRONIZACAO' | 'AUTENTICACAO' | 'UPLOAD' | 'ERRO' | 'RESTAURACAO' | 'MIGRACAO_PERFIL' | 'ATUALIZACAO_TURMAS';
  entidade?: string;
  modulo?: string;
  detalhes?: string;
  descricao?: string;
  ip?: string;
  ipAddress?: string;
  dadosAnt?: any;
  dadosAnteriores?: any;
  dadosNovos?: any;
}

export interface HealthRecord {
  alunoId: number;
  pesoKg?: number;
  alturaCm?: number;
  imc?: number;
  tipoSangue?: string;
  restricoesMedicas?: string;
  lesoesHistorico?: string;
  examesAnexos?: { nome: string; url: string; data: string }[];
  alergias?: string;
  observacoesSaude?: string;
  ultimaAtualizacao: string;
}

export interface AntiEvasionAlert {
  id: string;
  alunoId: number;
  alunoNome: string;
  nivelRisco: 'alto' | 'medio' | 'baixo';
  diasSemFrequencia: number;
  motivoAlerta: string;
  dataAlerta: string;
  status: 'pendente' | 'em_atendimento' | 'resolvido';
  acoesAcompanhamento?: string[];
  observacaoAcao?: string;
}

export interface TimelineEvent {
  id: string;
  alunoId: number;
  data: string;
  tipo: 'cadastro' | 'matricula' | 'experimental' | 'presenca' | 'falta' | 'pagamento' | 'campeonato' | 'medalha' | 'graduacao' | 'certificado' | 'avaliacao' | 'notificacao' | 'video' | 'transmissao' | 'documento' | 'carteirinha' | 'ocorrencia';
  titulo: string;
  descricao: string;
  autor: string;
}

export interface TeacherAiAnalysis {
  id: string;
  alunoId: number;
  alunoNome: string;
  dataAnalise: string;
  desempenhoGeral: string;
  frequenciaScore: number; // 0-100
  evolucaoScore: number; // 0-100
  riscoEvasaoScore: number; // 0-100
  prontoParaGraduacao: boolean;
  faixaSugerida?: string;
  recomendacaoFormatada: string;
}

export interface StudentGoal {
  id: string;
  alunoId: number;
  titulo: string;
  descricao: string;
  dataAlvo: string;
  progressoPercent: number; // 0-100
  concluido: boolean;
  dataCriacao: string;
}

export interface StudentAchievement {
  id: string;
  alunoId: number;
  titulo: string;
  descricao: string;
  categoria: 'frequencia' | 'campeonato' | 'tecnica' | 'disciplina';
  icone: string;
  dataConquista: string;
}

export interface CrmInteraction {
  id: string;
  usuarioId: number;
  usuarioNome: string;
  data: string;
  canal: 'whatsapp' | 'ligacao' | 'presencial' | 'email';
  assunto: string;
  descricao: string;
  proximaAcaoData?: string;
  atendidoPor: string;
}

export interface DigitalContract {
  id: string;
  usuarioId: number;
  usuarioNome: string;
  titulo: string;
  tipo: 'contrato_matricula' | 'lgpd_privacidade' | 'autorizacao_imagem' | 'termo_medico';
  status: 'pendente' | 'assinado' | 'recusado';
  dataEmissao: string;
  dataAssinatura?: string;
  hashAssinatura?: string;
  documentoUrl?: string;
}

export interface UserDigitalDocument {
  id: string;
  usuarioId: number;
  usuarioNome: string;
  nomeDocumento: string;
  categoria: 'carteirinha' | 'certificado' | 'contrato' | 'exame' | 'comprovante' | 'outros';
  urlDrive: string;
  dataEnvio: string;
  tamanhoKb?: number;
}

export interface AulaExperimental {
  id: string;
  nome: string;
  cpf?: string;
  whatsapp: string;
  telefone?: string;
  email?: string;
  turma: string;
  turmaId?: string;
  turmaNome?: string;
  horario: string;
  dataAula: string;
  data?: string;
  status: 'Pendente' | 'Confirmado' | 'Concluído' | 'Cancelado' | 'Ausente' | 'Justificado' | 'pendente' | 'confirmado' | 'concluido' | 'cancelado' | 'banido' | 'arquivado' | string;
  carteirinhaCoringaId?: string;
  carteirinhaCoringaCodigo?: string;
  isMenor?: boolean;
  responsavelNome?: string;
  responsavelCpf?: string;
  responsavelTelefone?: string;
  compareceu?: boolean;
  checkinEm?: string;
  checkinOrigem?: string;
  canceladoEm?: string;
  motivoCancelamento?: string;
  revertidoEm?: string;
  revertidoPor?: string;
  arquivadoEm?: string;
  professorId?: number | string;
  professorNome?: string;
  instrutorId?: number | string;
  instrutorNome?: string;
  observacoes?: string;
  createdAt: string;
}

export interface BackupRecord {
  id: string;
  dataCriacao: string;
  tipo: 'diario' | 'semanal' | 'mensal' | 'manual';
  tamanhoKb: number;
  totalEntidades: number;
  criadoPor?: string;
  status?: 'sucesso' | 'falha';
  conteudoJson?: string;
  jsonSnapshot?: string;
  hashIntegridade?: string;
}

export interface ContractChapter {
  id: string;
  numero: number;
  titulo: string;
  subtitulo?: string;
  conteudo: string;
  imagemUrl?: string;
}

export interface OfficialContract {
  id: string;
  titulo: string;
  subtitulo?: string;
  tipo?: 'contrato' | 'regulamento' | 'termo' | 'politica' | 'anexo';
  descricao: string;
  categoria:
    | 'matricula'
    | 'regulamento'
    | 'lgpd'
    | 'imagem'
    | 'saude'
    | 'campeonato'
    | 'menor'
    | 'graduacao'
    | 'frequencia'
    | 'carteirinha'
    | 'recompensas'
    | 'transmissao'
    | 'outros'
    | string;
  versao: string;
  status: 'rascunho' | 'publicado' | 'arquivado';
  dataAtualizacao: string;
  responsavelNome: string;
  obrigatorio?: boolean;
  aplicabilidade?: 'todos' | 'menores' | 'maiores' | 'competidores' | 'professores';
  documentoPaiId?: string;
  documentosRelacionadosIds?: string[];
  vigencia?: {
    inicio: string;
    fim?: string;
    status?: 'vigente' | 'em_revisao' | 'revogado';
  };
  ordemApresentacao?: number;
  contextoAplicacao?: 'cadastro' | 'campeonato' | 'graduacao' | 'saude' | 'geral' | 'presenca' | 'transmissao' | 'recompensas';
  cabecalhoInstitucional?: string;
  rodapeInstitucional?: string;
  capitulos: ContractChapter[];
  hashSHA256?: string;
  historicoVersoes?: {
    versao: string;
    data: string;
    responsavel: string;
    hash: string;
    descricaoAlteracoes: string;
  }[];
}

export interface Campeonato {
  id: string | number;
  nome: string;
  data?: string;
  local?: string;
  status?: string;
  tipo?: string;
  descricao?: string;
  dataInicio?: string;
  dataFim?: string;
}

export interface ContractAcceptanceRecord {
  id: string;
  // Canonical Subject (Titular / Beneficiário)
  subjectUserId?: number | string;
  subjectNome?: string;
  subjectCpf?: string;
  // Canonical Actor (Quem efetivamente realizou o aceite)
  actorUserId?: number | string | null;
  actorNome?: string;
  actorCpf?: string;
  // Representante Legal (quando aplicável)
  legalRepresentativeUserId?: number | string | null;
  legalRepresentativeNome?: string | null;
  legalRepresentativeCpf?: string | null;
  representanteRelacao?: 'pai' | 'mae' | 'tutor_legal' | 'responsavel' | 'proprio_titular' | string | null;
  // Document details
  documentoId: string;
  contratoId?: string;
  documentoTitulo: string;
  versao: string;
  hashDocumento?: string;
  hashAssinatura: string;
  // Audit details (server-side authority)
  dataHora?: string;
  dataAceite?: string;
  ip?: string;
  ipAddress?: string;
  userAgent?: string;
  dispositivo?: string;
  navegador?: string;
  origem: 'cadastro' | 'campeonato' | 'plataforma' | 'central_documentos' | 'area_aluno_documentos' | string;
  status?: 'valido' | 'revogado' | 'substituido' | 'legado' | string;
  termoAceito?: boolean;
  // Aliases de retrocompatibilidade
  usuarioId?: number | string;
  userId?: number | string;
  usuarioNome?: string;
  usuarioCpf?: string;
}

// ==========================================
// BLOCO 1: COMUNICAÇÃO + RENOVAÇÃO + RETENÇÃO
// ==========================================

export type CanalComunicacao = 'notificacao_app' | 'whatsapp' | 'email' | 'todos';
export type StatusCampanha = 'rascunho' | 'agendada' | 'em_andamento' | 'concluida' | 'cancelada';
export type ObjetivoCampanha = 'renovacao' | 'ausencia' | 'evento' | 'engajamento' | 'aviso_geral' | 'recuperacao' | 'graduacao' | string;
export type PublicoAlvoCampanha =
  | 'todos'
  | 'turma'
  | 'faixa'
  | 'inativos'
  | 'novos'
  | 'em_risco'
  | 'renovacao_proxima'
  | 'contratos_vencidos'
  | 'individual'
  | 'personalizado'
  | 'campeonato'
  | 'graduacao'
  | 'todos_inclusive_futuros'
  | 'novos_usuarios_primeiro_login'
  | 'institucional_persistente';

export interface FiltroSegmentacao {
  publicoAlvo: PublicoAlvoCampanha;
  turma?: string;
  faixa?: string;
  professorId?: number | string;
  diasSemTreinoMin?: number;
  diasSemTreinoMax?: number;
  frequenciaMinPercent?: number;
  frequenciaMaxPercent?: number;
  faixaVencimentoDias?: number; // 60, 30, 15, 7, 1, 0 (vencido)
  nivelRisco?: 'alto' | 'medio' | 'baixo' | 'todos';
  apenasAtivos?: boolean;
  recemCadastradosDias?: number;
}

export interface CommunicationCampaign {
  id: string;
  nome: string;
  objetivo: ObjetivoCampanha;
  publicoAlvo: PublicoAlvoCampanha;
  filtro?: FiltroSegmentacao;
  mensagem: string;
  titulo?: string;
  canal: CanalComunicacao;
  status: StatusCampanha;
  dataAgendamento?: string; // YYYY-MM-DD
  horaAgendamento?: string; // HH:mm
  dataExecucao?: string;
  responsavelNome: string;
  responsavelId?: string | number;
  totalDestinatarios: number;
  totalEnviadas: number;
  totalLidas: number;
  resultado?: string;
  historicoEnvios?: {
    alunoId: number;
    alunoNome: string;
    telefone?: string;
    dataHora: string;
    status: 'enviado' | 'lido' | 'falhou';
    canal: string;
    erro?: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

export type CampanhaComunicacao = CommunicationCampaign;
export type Campaign = CommunicationCampaign;

export interface CommunicationTemplate {
  id: string;
  titulo: string;
  categoria: 'renovacao' | 'ausencia' | 'graduacao' | 'evento' | 'aviso_geral' | 'recuperacao' | 'boas_vindas' | string;
  assunto?: string;
  conteudo: string; // supports {{nome}}, {{turma}}, {{vencimento}}, {{diasSemTreino}}, {{faixa}}, {{professor}}, {{academia}}, {{horario}}
  canalSugerido: CanalComunicacao;
  padrao: boolean;
  dataCriacao: string;
}

export type ModeloComunicacao = CommunicationTemplate;
export type MessageTemplate = CommunicationTemplate;

export type StatusRenovacao =
  | 'em_dia'
  | 'vencendo_60'
  | 'vencendo_30'
  | 'vencendo_15'
  | 'vencendo_7'
  | 'vencendo_1'
  | 'vencido'
  | 'negociando'
  | 'renovado'
  | 'nao_renovado';

export interface ActionHistoryRecord {
  id: string;
  data: string;
  tipoAcao: 'mensagem' | 'whatsapp' | 'ligacao' | 'presencial' | 'email' | 'status_alterado' | 'proposta_enviada' | 'tarefa_criada';
  descricao: string;
  responsavel: string;
  resultado?: string;
  observacao?: string;
}

export interface RenewalRecord {
  id: string;
  alunoId: number;
  alunoNome: string;
  alunoCpf?: string;
  alunoWhatsapp?: string;
  planoNome: string;
  contratoId?: string;
  contratoTitulo?: string;
  dataInicio?: string;
  dataVencimento: string; // YYYY-MM-DD
  diasRestantes: number;
  status: StatusRenovacao;
  responsavelNome?: string;
  responsavelId?: string | number;
  ultimaAcao?: string;
  dataUltimaAcao?: string;
  proximaAcao?: string;
  dataProximaAcao?: string;
  observacoes?: string;
  historicoAcoes: ActionHistoryRecord[];
  createdAt: string;
  updatedAt: string;
}

export type RegistroRenovacao = RenewalRecord;

export type NivelRiscoRetencao = 'baixo' | 'medio' | 'alto';
export type StatusRetencao = 'identificado' | 'em_contato' | 'acompanhamento' | 'recuperado' | 'sem_resposta' | 'perdido';

export interface RetentionRiskStudent {
  alunoId: number;
  alunoNome: string;
  alunoCpf?: string;
  alunoWhatsapp?: string;
  fotoPerfil?: string;
  turma: string;
  professorNome: string;
  faixa: string;
  ativo: boolean;
  nivelRisco: NivelRiscoRetencao;
  scoreRisco: number; // 0 - 100
  motivos: string[];
  ultimaPresenca?: string; // YYYY-MM-DD
  diasSemTreino: number;
  totalPresencasHistorico: number;
  presencasUltimos30Dias: number;
  presencasMesAnterior: number;
  variacaoFrequenciaPercent: number; // negative means drop
  diasAteVencimentoContrato?: number;
  statusContrato?: string;
  statusRetencao: StatusRetencao;
  responsavelNome?: string;
  responsavelId?: string | number;
  ultimaAcao?: string;
  dataUltimaAcao?: string;
  proximaAcao?: string;
  dataProximaAcao?: string;
  historicoAcoes: ActionHistoryRecord[];
}

export type AlunoRiscoRetencao = RetentionRiskStudent;

export interface RetentionRecord {
  id: string;
  alunoId: number;
  alunoNome: string;
  data: string;
  nivelRisco: NivelRiscoRetencao;
  motivo: string;
  acaoRealizada: string;
  canal?: CanalComunicacao;
  responsavel: string;
  resultado: string;
  statusFinal: StatusRetencao;
  observacao?: string;
  createdAt: string;
}

export type RegistroRetencao = RetentionRecord;

// ==========================================
// BLOCO 2: OPERAÇÃO + PRODUTIVIDADE
// ==========================================

export type CategoriaDocumentoAluno =
  | 'contrato'
  | 'termo'
  | 'atestado_medico'
  | 'documento_identidade'
  | 'comprovante'
  | 'certificado'
  | 'outro';

export type StatusDocumentoAluno =
  | 'pendente'
  | 'em_analise'
  | 'aprovado'
  | 'rejeitado'
  | 'vencido';

export type StatusValidadeDocumento =
  | 'valido'
  | 'a_vencer'
  | 'vencido'
  | 'vitalicio';

export interface DocumentHistoryEntry {
  id: string;
  data: string;
  status: StatusDocumentoAluno;
  arquivoUrl?: string;
  nomeArquivo?: string;
  tamanhoBytes?: number;
  motivoRejeicao?: string;
  observacoes?: string;
  mensagem?: string;
  autor?: string;
  acao?: string; // 'Solicitado' | 'Enviado' | 'Em Análise' | 'Aprovado' | 'Rejeitado' | 'Reenviado'
}

export interface StudentDocumentItem {
  id: string;
  alunoId: number;
  alunoNome: string;
  alunoCpf?: string;
  titulo: string;
  tipoDocumento: string; // e.g. "Atestado Médico de Aptidão Física", "RG / Certidão de Nascimento", "Contrato Oficial"
  tipo?: string; // compatibility alias
  categoria: CategoriaDocumentoAluno;
  status: StatusDocumentoAluno;
  arquivoUrl?: string; // base64 or storage url
  nomeArquivo?: string;
  tamanhoBytes?: number;
  dataUpload: string; // YYYY-MM-DD or DD/MM/YYYY
  dataSolicitacao?: string; // Data da solicitação inicial pelo admin
  dataLimite?: string; // Prazo limite para envio
  dataValidade?: string; // YYYY-MM-DD
  validadeStatus?: StatusValidadeDocumento;
  motivoRejeicao?: string;
  observacoes?: string;
  instrucoes?: string; // Instruções / orientações do administrador
  aprovadoPor?: string;
  dataAprovacao?: string;
  hashSHA256?: string;
  versao?: string | number;
  assinado?: boolean;
  dadosAssinatura?: {
    data: string;
    ip: string;
    signatario: string;
  };
  criadoPor?: string;
  solicitadoPor?: string;
  obrigatorio?: boolean;
  historico?: DocumentHistoryEntry[];
}

export type DocumentoAluno = StudentDocumentItem;

export type CategoriaTarefa =
  | 'documento'
  | 'renovacao'
  | 'retencao'
  | 'cobranca'
  | 'atendimento'
  | 'graduacao'
  | 'geral'
  | 'aula_experimental';

export type PrioridadeTarefa = 'baixa' | 'media' | 'alta' | 'urgente';

export type StatusTarefa = 'pendente' | 'em_andamento' | 'concluida' | 'cancelada';

export interface TaskChecklistItem {
  id: string;
  texto: string;
  concluido: boolean;
}

export interface OperationalTask {
  id: string;
  titulo: string;
  descricao?: string;
  categoria: CategoriaTarefa;
  prioridade: PrioridadeTarefa;
  status: StatusTarefa;
  dataCriacao: string;
  dataVencimento?: string; // YYYY-MM-DD
  responsavelId?: number | string;
  responsavelNome?: string;
  criadoPorId?: number | string;
  criadoPorNome?: string;
  alunoId?: number;
  alunoNome?: string;
  turmaId?: string;
  turmaNome?: string;
  checklist?: TaskChecklistItem[];
  observacoes?: string;
  dataConclusao?: string;
  documentoId?: string;
}

export type TaskItem = OperationalTask;
export type TarefaOperacional = OperationalTask;

export type TipoEventoCalendario =
  | 'aula_regular'
  | 'aula_experimental'
  | 'prova_avaliacao'
  | 'aniversariante'
  | 'tarefa'
  | 'campeonato'
  | 'seminario'
  | 'feriado'
  | 'evento_especial';

export interface CalendarEventItem {
  id: string;
  titulo: string;
  descricao?: string;
  tipo: TipoEventoCalendario;
  dataInicio: string; // YYYY-MM-DD
  dataFim?: string; // YYYY-MM-DD
  horarioInicio?: string; // HH:mm
  horarioFim?: string; // HH:mm
  diaSemana?: string;
  cor?: string;
  turmaId?: string;
  turmaNome?: string;
  professorId?: number | string;
  professorNome?: string;
  alunoId?: number;
  alunoNome?: string;
  local?: string;
  status?: string;
  recorrente?: boolean;
  criadoPor?: string;
  isCancelada?: boolean;
  cancelamentoInfo?: AulaCancelada;
  meta?: any;
}

export type EventoCalendario = CalendarEventItem;

export type TipoItemBuscaGlobal =
  | 'aluno'
  | 'professor'
  | 'turma'
  | 'documento'
  | 'tarefa'
  | 'evento'
  | 'modulo'
  | 'contrato';

export interface GlobalSearchResult {
  id: string;
  tipo: TipoItemBuscaGlobal;
  titulo: string;
  subtitulo?: string;
  descricao?: string;
  icone?: string;
  targetTab?: string;
  targetSubTab?: string;
  targetEntityId?: string | number;
  badge?: string;
  badgeColor?: string;
  dados?: any;
}

// ==========================================
// BLOCO 3: ENGAJAMENTO + GAMIFICAÇÃO
// ==========================================

export type CategoriaConquista =
  | 'frequencia'
  | 'competicao'
  | 'graduacao'
  | 'avaliacao'
  | 'metas'
  | 'especial';

export type RaridadeConquista = 'comum' | 'rara' | 'epica' | 'lendaria';

export interface AchievementItem {
  id: string;
  alunoId?: number;
  titulo: string;
  descricao: string;
  icone: string; // 'flame' | 'trophy' | 'medal' | 'award' | 'shield' | 'zap' | 'star' | 'check' | 'target' | 'book'
  categoria: CategoriaConquista;
  pontosXP: number;
  desbloqueado: boolean;
  dataDesbloqueio?: string;
  progressoAtual: number;
  progressoTotal: number;
  raridade: RaridadeConquista;
  badgeCor?: string;
  recompensaTitulo?: string;
}

export type ConquistaAluno = AchievementItem;

export type TipoMetaAluno = 'semanal' | 'mensal' | 'competicao' | 'graduacao' | 'personalizada';
export type StatusMetaAluno = 'em_andamento' | 'concluida' | 'expirada' | 'cancelada';

export interface StudentGoalItem {
  id: string;
  alunoId: number;
  alunoNome?: string;
  titulo: string;
  descricao?: string;
  tipo: TipoMetaAluno;
  metaAlvo: number;
  progressoAtual: number;
  unidade: string; // 'treinos' | 'medalhas' | 'pontos' | 'semanas' | 'nota'
  dataInicio: string;
  dataLimite: string;
  status: StatusMetaAluno;
  recompensaXP: number;
  recompensaConquistaId?: string;
  automatica: boolean;
  criadoPor: string; // 'sistema' | 'aluno' | 'professor' | 'admin'
  dataConclusao?: string;
}

export type MetaAluno = StudentGoalItem;

export interface XPHistoryItem {
  id: string;
  acao: string;
  xp: number;
  data: string;
  descricao: string;
  tipo: 'checkin' | 'medalha' | 'avaliacao' | 'meta' | 'conquista' | 'streak' | 'manual';
}

export interface GamificationProfile {
  alunoId: number;
  alunoNome: string;
  xpTotal: number;
  xpDisponivel?: number;
  xpGasto?: number;
  xpReservado?: number;
  nivel: number;
  nivelTitulo: string;
  nivelIcone?: string;
  xpNivelAtual: number;
  xpProximoNivel: number;
  progressoNivelPercent: number; // 0 to 100
  progressoNivelPct?: number; // alias
  streakDias: number;
  sequencia?: { dias?: number; semanas?: number; recorde?: number }; // alias
  streakSemanas: number;
  streakRecorde: number;
  totalTreinos: number;
  treinosMesAtual: number;
  tituloNivel?: string; // alias
  totalMedalhas: number;
  medalhasOuro: number;
  medalhasPrata: number;
  medalhasBronze: number;
  totalConquistasDesbloqueadas: number;
  totalConquistasDisponiveis: number;
  metasAtivas: number;
  metasConcluidas: number;
  historicoXP: XPHistoryItem[];
  conquistas: AchievementItem[];
  metas: StudentGoalItem[];
}

export type PerfilGamificacao = GamificationProfile;

export type TipoCriterioRanking =
  | 'xp'
  | 'competicao'
  | 'frequencia_total'
  | 'frequencia_mes'
  | 'faixa';

export interface RankingStudentItem {
  posicao: number;
  alunoId: number;
  nome: string;
  faixa: string;
  graus?: number;
  fotoPerfil?: string;
  pontosCompeticao: number;
  medalhasOuro: number;
  medalhasPrata: number;
  medalhasBronze: number;
  totalTreinos: number;
  totalTreinosHistorico?: number;
  treinosMesAtual: number;
  xpTotal: number;
  nivel: number;
  nivelTitulo: string;
  streakSemanas: number;
  conquistasCount: number;
  isCurrentUser?: boolean;
}

export type RewardCategory =
  | 'graduacao'
  | 'equipamento'
  | 'campeonato'
  | 'experiencia'
  | 'reconhecimento'
  | 'outros'
  | string;

export interface RewardItem {
  id: string;
  titulo: string;
  descricao: string;
  nivelRequerido: number;
  xpRequerido: number;
  categoria: RewardCategory;
  icone: string;
  badge?: string;
  valorEstimado?: string;
  regrasResgate?: string;
  limiteEstoque?: number | null;
  estoqueTotal?: number | null;
  estoqueReservado?: number;
  estoqueDisponivel?: number | null;
  regraTipo?: 'AND' | 'OR';
  ativo?: boolean;
  ordem?: number;
  resgatesCount?: number;
  criadoEm?: string;
  atualizadoEm?: string;
}

export type StatusResgate = 'solicitado' | 'em_analise' | 'aprovado' | 'entregue' | 'recusado' | 'cancelado' | 'estornado';

export interface RewardRedemptionItem {
  id: string;
  recompensaId: string;
  recompensaTitulo?: string;
  alunoId: number | string;
  alunoNome?: string;
  alunoCpf?: string;
  dataSolicitacao: string;
  dataAtendimento?: string;
  status: StatusResgate;
  observacoes?: string;
  motivo?: string;
  atendidoPor?: string;
  xpDebitado?: number;
  transacaoLedgerId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface LedgerAuditItem {
  id: number;
  alunoId: string;
  tipoEvento: string;
  evento?: string;
  categoria: string;
  deltaXp: number;
  natureza: string;
  idempotencyKey?: string;
  referenciaTipo?: string;
  referenciaId?: string;
  transacaoOrigemId?: number;
  descricao?: string;
  autorId?: string;
  autorNome?: string;
  motivo?: string;
  metadata?: any;
  createdAt: string;
  data?: string;
  saldoPosterior?: number;
  operador?: string;
}

export const CODIGO_HONRA_JIUJITSU_FRASES = [
  '"A verdadeira graduação reflete a integridade moral do atleta. No tatame ou na teoria, a honra é o alicerce de todo campeão."',
  '"O Jiu-Jitsu é uma arte de constante aperfeiçoamento pessoal. Vencer sem retidão e lealdade é a maior de todas as derrotas." — Grande Mestre Carlos Gracie',
  '"A faixa preta é apenas a faixa branca que nunca desistiu e nunca traiu seus princípios de conduta." — Grande Mestre Hélio Gracie',
  '"O tatame é o espelho da vida: o que você planta em disciplina, dedicação e honestidade, colhe em respeito e honra."',
  '"Um guerreiro de verdade não busca atalhos. O valor supremo da sua jornada está na retidão do seu caminho."',
  '"Honra, integridade e lealdade: os golpes mais nobres do Jiu-Jitsu são forjados primeiro no caráter."',
  '"Quem tenta burlar as regras engana apenas a si mesmo. O tempo nos tatames sempre revela quem realmente somos."',
  '"A técnica você desenvolve com o treino diário, mas a honra e o respeito vêm da sua postura e fidelidade às regras."',
  '"A integridade não é negociável. Respeite as regras, honre o seu mestre, seus irmãos de treino e a si mesmo."',
  '"No Jiu-Jitsu não existe vitória sem honra. O verdadeiro campeão é moldado pela verdade cristalina de suas ações."'
];

export function getRandomHonorQuote(): string {
  const index = Math.floor(Math.random() * CODIGO_HONRA_JIUJITSU_FRASES.length);
  return CODIGO_HONRA_JIUJITSU_FRASES[index];
}

export type StatusAulaCancelada = 'cancelada' | 'revertida';

export interface AulaCancelada {
  id: string;
  turmaId: string | number;
  turmaNome?: string;
  data: string; // início (YYYY-MM-DD)
  dataFim?: string; // fim inclusivo para recessos por período
  horario?: string; // opcional para turmas com horários múltiplos
  motivo: string; // justificativa obrigatória (mín. 10 chars)
  canceladoPorId: string | number;
  canceladoPorNome: string;
  canceladoPorTipo: 'professor' | 'instrutor' | 'admin' | string;
  criadoEm: string;
  status: StatusAulaCancelada;
  revertidoEm?: string;
  revertidoPorId?: string | number;
  revertidoPorNome?: string;
}











