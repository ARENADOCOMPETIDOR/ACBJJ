import { sql } from 'drizzle-orm';
import { db, isDatabaseUrlConfigured } from './db.js';

export type TableAuditCategory =
  | 'RELATIONAL_CRITICAL'
  | 'OPERATIONAL'
  | 'AUXILIARY'
  | 'LOG_HISTORY'
  | 'CONFIG'
  | 'BACKUP';

export type AnomalySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface TableAuditRelationTarget {
  foreignKey: string;
  targetTable: string;
  targetField: string;
  required?: boolean;
  description?: string;
}

export interface TableAuditDescriptor {
  tableName: string;
  enabled: boolean;
  priority: AnomalySeverity;
  category: TableAuditCategory;
  primaryKey: string;
  identityFields: string[];
  relationTargets: TableAuditRelationTarget[];
  requiredFields?: string[];
  piiFields?: string[];
  scanners: string[];
  description?: string;
}

/**
 * Catálogo central de auditoria com regras e relacionamentos conhecidos da plataforma ACBJJ
 */
export const AUDIT_TABLE_REGISTRY: Record<string, TableAuditDescriptor> = {
  users: {
    tableName: 'users',
    enabled: true,
    priority: 'CRITICAL',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'uid', 'cpf', 'email'],
    relationTargets: [],
    requiredFields: ['name', 'cpf'],
    piiFields: ['cpf', 'email', 'telefone', 'password', 'senha'],
    scanners: ['corrupted_name', 'corrupted_cpf', 'duplicate_strong_identifier', 'missing_mandatory'],
    description: 'Tabela canônica de usuários e identidades do sistema',
  },
  alunos: {
    tableName: 'alunos',
    enabled: true,
    priority: 'CRITICAL',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId', 'cpf', 'email'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Vínculo com usuário mestre' }
    ],
    requiredFields: ['nome'],
    piiFields: ['cpf', 'email', 'telefone', 'rg'],
    scanners: ['corrupted_name', 'corrupted_cpf', 'orphan_parent', 'duplicate_strong_identifier'],
    description: 'Cadastro de alunos e atletas competidores',
  },
  professores: {
    tableName: 'professores',
    enabled: true,
    priority: 'CRITICAL',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId', 'email'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Vínculo com usuário mestre' }
    ],
    requiredFields: ['nome'],
    piiFields: ['email', 'telefone'],
    scanners: ['corrupted_name', 'orphan_parent'],
    description: 'Corpo docente e professores registrados',
  },
  turmas: {
    tableName: 'turmas',
    enabled: true,
    priority: 'CRITICAL',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'nome'],
    relationTargets: [
      { foreignKey: 'professorId', targetTable: 'professores', targetField: 'id', required: false, description: 'Professor responsável' }
    ],
    requiredFields: ['nome'],
    scanners: ['corrupted_name', 'broken_relation'],
    description: 'Turmas de treinamento e horários',
  },
  usuario_turmas: {
    tableName: 'usuario_turmas',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [
      { foreignKey: 'usuarioId', targetTable: 'users', targetField: 'uid', required: true, description: 'Usuário matriculado' },
      { foreignKey: 'turmaId', targetTable: 'turmas', targetField: 'id', required: true, description: 'Turma de matrícula' },
    ],
    scanners: ['orphan_parent', 'duplicate_strong_identifier'],
    description: 'Matrículas multi-turma N:N entre usuários e turmas',
  },
  turma_professores: {
    tableName: 'turma_professores',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [
      { foreignKey: 'turmaId', targetTable: 'turmas', targetField: 'id', required: true, description: 'Turma vinculada' },
      { foreignKey: 'professorId', targetTable: 'professores', targetField: 'id', required: true, description: 'Professor/Instrutor vinculado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Vínculos de professores e instrutores com turmas',
  },
  carteirinhas: {
    tableName: 'carteirinhas',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId', 'alunoId'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Titular da carteirinha' },
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno associado' },
    ],
    scanners: ['orphan_parent', 'duplicate_strong_identifier'],
    description: 'Carteirinhas digitais e credenciais de acesso',
  },
  checkins: {
    tableName: 'checkins',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId', 'userId', 'turmaId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno do check-in' },
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Usuário do check-in' },
      { foreignKey: 'turmaId', targetTable: 'turmas', targetField: 'id', required: false, description: 'Turma do treino' },
    ],
    scanners: ['orphan_parent'],
    description: 'Registros de presença de alunos, professores e instrutores',
  },
  presencas: {
    tableName: 'presencas',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId', 'turmaId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno presente' },
      { foreignKey: 'turmaId', targetTable: 'turmas', targetField: 'id', required: false, description: 'Turma de presença' },
    ],
    scanners: ['orphan_parent'],
    description: 'Tabela canônica de presenças computadas',
  },
  justificativas_faltas: {
    tableName: 'justificativas_faltas',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno justificante' },
    ],
    scanners: ['orphan_parent'],
    description: 'Justificativas de ausência de alunos com persistência dedicada',
  },
  justificativas_faltas_professor: {
    tableName: 'justificativas_faltas_professor',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'professorId', 'userId'],
    relationTargets: [
      { foreignKey: 'professorId', targetTable: 'professores', targetField: 'id', required: false, description: 'Professor justificante' },
    ],
    scanners: ['orphan_parent'],
    description: 'Justificativas de ausência de professores',
  },
  certificados: {
    tableName: 'certificados',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId', 'userId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno certificado' },
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Usuário certificado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Certificados emitidos e graduações homologadas',
  },
  student_documents: {
    tableName: 'student_documents',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno titular dos documentos' },
    ],
    scanners: ['orphan_parent'],
    description: 'Documentação comprobatória de alunos',
  },
  student_document_files: {
    tableName: 'student_document_files',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'studentId'],
    relationTargets: [
      { foreignKey: 'studentId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno titular do arquivo' },
    ],
    scanners: ['orphan_parent'],
    description: 'Arquivos anexados a documentos de alunos',
  },
  user_digital_documents: {
    tableName: 'user_digital_documents',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: true, description: 'Usuário titular do documento digital' },
    ],
    scanners: ['orphan_parent'],
    description: 'Documentos digitais de usuários',
  },
  contratos_oficiais: {
    tableName: 'contratos_oficiais',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId', 'alunoId'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Usuário contratante' },
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno contratado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Modelos e minutas de contratos oficiais',
  },
  contrato_aceites: {
    tableName: 'contrato_aceites',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId', 'alunoId', 'contratoId', 'campeonatoAdminId'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Usuário signatário' },
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno signatário' },
      { foreignKey: 'campeonatoAdminId', targetTable: 'campeonato_admins', targetField: 'id', required: false, description: 'Organizador signatário' },
    ],
    scanners: ['orphan_parent'],
    description: 'Termos de aceite eletrônico de contratos',
  },
  digital_contracts: {
    tableName: 'digital_contracts',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId', 'alunoId'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Usuário titular' },
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno titular' },
    ],
    scanners: ['orphan_parent'],
    description: 'Contratos e termos digitais',
  },
  provas_enviadas: {
    tableName: 'provas_enviadas',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId', 'userId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno avaliado' },
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Usuário avaliado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Avaliações teóricas e provas enviadas',
  },
  mensalidades_alunos: {
    tableName: 'mensalidades_alunos',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno cobrado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Mensalidades e lançamentos financeiros de alunos',
  },
  campeonatos: {
    tableName: 'campeonatos',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'nome'],
    relationTargets: [],
    requiredFields: ['nome'],
    scanners: ['corrupted_name'],
    description: 'Torneios e campeonatos esportivos',
  },
  campeonato_admins: {
    tableName: 'campeonato_admins',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'cpf', 'email', 'nome'],
    relationTargets: [],
    requiredFields: ['cpf', 'nome', 'email'],
    piiFields: ['cpf', 'email', 'telefone'],
    scanners: ['corrupted_name', 'corrupted_cpf', 'duplicate_strong_identifier'],
    description: 'Administradores e organizadores de campeonatos homologados',
  },
  campeonato_inscricoes: {
    tableName: 'campeonato_inscricoes',
    enabled: true,
    priority: 'HIGH',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'atletaId', 'campeonatoId'],
    relationTargets: [
      { foreignKey: 'atletaId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Atleta inscrito' },
      { foreignKey: 'campeonatoId', targetTable: 'campeonatos', targetField: 'id', required: false, description: 'Campeonato vinculado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Inscrições em eventos e torneios esportivos',
  },
  metas_alunos: {
    tableName: 'metas_alunos',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno titular da meta' },
    ],
    scanners: ['orphan_parent'],
    description: 'Metas e objetivos individuais de alunos',
  },
  student_goals: {
    tableName: 'student_goals',
    enabled: true,
    priority: 'LOW',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno titular' },
    ],
    scanners: ['orphan_parent'],
    description: 'Metas pedagógicas de alunos',
  },
  student_achievements: {
    tableName: 'student_achievements',
    enabled: true,
    priority: 'LOW',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno contemplado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Conquistas e insígnias dos alunos',
  },
  student_evaluations: {
    tableName: 'student_evaluations',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno avaliado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Fichas de avaliação física e técnica',
  },
  historico_medalhas: {
    tableName: 'historico_medalhas',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: true, description: 'Aluno premiado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Histórico de pódios e medalhas em campeonatos',
  },
  resgates_recompensas: {
    tableName: 'resgates_recompensas',
    enabled: true,
    priority: 'MEDIUM',
    category: 'RELATIONAL_CRITICAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId', 'userId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno que resgatou' },
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Usuário que resgatou' },
    ],
    scanners: ['orphan_parent'],
    description: 'Resgates do programa de recompensas e gamificação',
  },

  // OPERATIONAL
  training_schedules: {
    tableName: 'training_schedules',
    enabled: true,
    priority: 'MEDIUM',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'turmaId'],
    relationTargets: [
      { foreignKey: 'turmaId', targetTable: 'turmas', targetField: 'id', required: false, description: 'Turma do cronograma' },
    ],
    scanners: ['orphan_parent'],
    description: 'Grade horária de treinos',
  },
  aulas_experimentais: {
    tableName: 'aulas_experimentais',
    enabled: true,
    priority: 'MEDIUM',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'turmaId'],
    relationTargets: [
      { foreignKey: 'turmaId', targetTable: 'turmas', targetField: 'id', required: false, description: 'Turma agendada' },
    ],
    scanners: ['corrupted_cpf', 'corrupted_name'],
    description: 'Agendamento de aulas experimentais para visitantes',
  },
  aulas_canceladas: {
    tableName: 'aulas_canceladas',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'turmaId'],
    relationTargets: [
      { foreignKey: 'turmaId', targetTable: 'turmas', targetField: 'id', required: false, description: 'Turma com aula cancelada' },
    ],
    scanners: ['orphan_parent'],
    description: 'Avisos de cancelamento pontual de treinos',
  },
  checkin_locations: {
    tableName: 'checkin_locations',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Pontos autorizados de geolocalização para check-in',
  },
  calendar_events: {
    tableName: 'calendar_events',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Eventos institucionais do calendário',
  },
  notificacoes: {
    tableName: 'notificacoes',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'userId'],
    relationTargets: [
      { foreignKey: 'userId', targetTable: 'users', targetField: 'uid', required: false, description: 'Destinatário' },
    ],
    scanners: ['orphan_parent'],
    description: 'Mensagens e notificações internas do sistema',
  },
  live_streams: {
    tableName: 'live_streams',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Transmissões ao vivo integradas',
  },
  evaluation_cycles: {
    tableName: 'evaluation_cycles',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Ciclos de avaliação de graduação',
  },
  evaluation_settings: {
    tableName: 'evaluation_settings',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Parâmetros de avaliação',
  },
  teacher_ai_analyses: {
    tableName: 'teacher_ai_analyses',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'professorId'],
    relationTargets: [
      { foreignKey: 'professorId', targetTable: 'professores', targetField: 'id', required: false, description: 'Professor analisado' },
    ],
    scanners: ['orphan_parent'],
    description: 'Análises pedagógicas geradas por IA',
  },
  crm_interactions: {
    tableName: 'crm_interactions',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno envolvido' },
    ],
    scanners: ['orphan_parent'],
    description: 'Interações e contatos de CRM',
  },
  timeline_events: {
    tableName: 'timeline_events',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno da timeline' },
    ],
    scanners: ['orphan_parent'],
    description: 'Linha do tempo de conquistas do atleta',
  },
  health_records: {
    tableName: 'health_records',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno titular' },
    ],
    scanners: ['orphan_parent'],
    description: 'Atestados de saúde e restrições médicas',
  },
  anti_evasion_alerts: {
    tableName: 'anti_evasion_alerts',
    enabled: true,
    priority: 'MEDIUM',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id', 'alunoId'],
    relationTargets: [
      { foreignKey: 'alunoId', targetTable: 'alunos', targetField: 'id', required: false, description: 'Aluno com risco de evasão' },
    ],
    scanners: ['orphan_parent'],
    description: 'Alertas preditivos de evasão de alunos',
  },
  gratificacoes_recompensas: {
    tableName: 'gratificacoes_recompensas',
    enabled: true,
    priority: 'LOW',
    category: 'OPERATIONAL',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Catálogo de prêmios e recompensas',
  },

  // AUXILIARY
  contacts: {
    tableName: 'contacts',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Mensagens de contato e formulários do site',
  },
  noticias: {
    tableName: 'noticias',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Artigos e notícias institucionais',
  },
  publicidades: {
    tableName: 'publicidades',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Banners e anúncios na plataforma',
  },
  videos: {
    tableName: 'videos',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Vídeos técnicos e biblioteca de posições',
  },
  categorias_financeiras: {
    tableName: 'categorias_financeiras',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Plano de contas e categorias financeiras',
  },
  centros_custo: {
    tableName: 'centros_custo',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Centros de custo contábeis',
  },
  concessoes_financeiras: {
    tableName: 'concessoes_financeiras',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Bolsas e descontos concedidos',
  },
  despesas: {
    tableName: 'despesas',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Despesas operacionais',
  },
  pagamentos_registros: {
    tableName: 'pagamentos_registros',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Histórico de transações de pagamento',
  },
  planos_treino: {
    tableName: 'planos_treino',
    enabled: true,
    priority: 'LOW',
    category: 'AUXILIARY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Planos de treino e mensalidades',
  },

  // LOG_HISTORY
  audit_logs: {
    tableName: 'audit_logs',
    enabled: true,
    priority: 'LOW',
    category: 'LOG_HISTORY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Log imutável de auditoria do sistema',
  },
  carteirinha_logs: {
    tableName: 'carteirinha_logs',
    enabled: true,
    priority: 'LOW',
    category: 'LOG_HISTORY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Log de validações e emissões de carteirinhas',
  },
  backup_history: {
    tableName: 'backup_history',
    enabled: true,
    priority: 'LOW',
    category: 'LOG_HISTORY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Histórico de backups executados',
  },
  sessions: {
    tableName: 'sessions',
    enabled: true,
    priority: 'LOW',
    category: 'LOG_HISTORY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Sessões temporárias de login',
  },
  password_resets: {
    tableName: 'password_resets',
    enabled: true,
    priority: 'LOW',
    category: 'LOG_HISTORY',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Tokens temporários de recuperação de senha',
  },

  // CONFIG
  system_configs: {
    tableName: 'system_configs',
    enabled: true,
    priority: 'LOW',
    category: 'CONFIG',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Configurações globais da plataforma',
  },

  // BACKUP
  backup_records: {
    tableName: 'backup_records',
    enabled: true,
    priority: 'LOW',
    category: 'BACKUP',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Snapshots completos de backup em banco',
  },
  teste: {
    tableName: 'teste',
    enabled: true,
    priority: 'LOW',
    category: 'BACKUP',
    primaryKey: 'id',
    identityFields: ['id'],
    relationTargets: [],
    scanners: [],
    description: 'Tabela de testes e experimentos de desenvolvimento',
  },
};

export interface DiscoveredTableInfo {
  tableName: string;
  category: TableAuditCategory;
  priority: AnomalySeverity;
  primaryKey: string;
  relationTargets: TableAuditRelationTarget[];
  scanners: string[];
  isFromRegistry: boolean;
  columnCount: number;
  columns: string[];
  description: string;
}

/**
 * Consulta information_schema.tables e information_schema.columns para descobrir
 * dinamicamente todas as tabelas presentes no PostgreSQL e cruzá-las com o catálogo.
 */
export async function discoverDatabaseTables(): Promise<DiscoveredTableInfo[]> {
  const discovered: DiscoveredTableInfo[] = [];

  if (!isDatabaseUrlConfigured) {
    // Modo offline / sem banco: retorna o catálogo estático
    for (const [name, desc] of Object.entries(AUDIT_TABLE_REGISTRY)) {
      discovered.push({
        tableName: name,
        category: desc.category,
        priority: desc.priority,
        primaryKey: desc.primaryKey,
        relationTargets: desc.relationTargets,
        scanners: desc.scanners,
        isFromRegistry: true,
        columnCount: desc.identityFields.length,
        columns: desc.identityFields,
        description: desc.description || 'Tabela do catálogo',
      });
    }
    return discovered;
  }

  try {
    // 1. Descobrir tabelas físicas no schema public
    const tablesQuery = await db.execute(sql`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_type = 'BASE TABLE'
      ORDER BY table_name ASC
    `);

    const tableNames: string[] = (tablesQuery.rows || []).map((r: any) => String(r.table_name || r.TABLE_NAME));

    // 2. Descobrir colunas para cada tabela encontrada
    const columnsQuery = await db.execute(sql`
      SELECT table_name, column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position ASC
    `);

    const columnsByTable: Record<string, string[]> = {};
    for (const r of (columnsQuery.rows || []) as any[]) {
      const tName = String(r.table_name || r.TABLE_NAME);
      const cName = String(r.column_name || r.COLUMN_NAME);
      if (!columnsByTable[tName]) columnsByTable[tName] = [];
      columnsByTable[tName].push(cName);
    }

    for (const tableName of tableNames) {
      const cols = columnsByTable[tableName] || [];
      const registryEntry = AUDIT_TABLE_REGISTRY[tableName];

      if (registryEntry) {
        // Tabela já catalogada: utiliza regras refinadas com colunas reais
        discovered.push({
          tableName,
          category: registryEntry.category,
          priority: registryEntry.priority,
          primaryKey: registryEntry.primaryKey,
          relationTargets: registryEntry.relationTargets,
          scanners: registryEntry.scanners,
          isFromRegistry: true,
          columnCount: cols.length,
          columns: cols,
          description: registryEntry.description || `Tabela ${tableName}`,
        });
      } else {
        // Tabela DESCOBERTA DINAMICAMENTE (fora do catálogo fixo)
        // Inferência inteligente de categoria e relacionamentos
        const relationTargets: TableAuditRelationTarget[] = [];
        let category: TableAuditCategory = 'OPERATIONAL';
        let priority: AnomalySeverity = 'MEDIUM';

        // Análise das colunas
        const lowerName = tableName.toLowerCase();
        if (lowerName.includes('log') || lowerName.includes('audit') || lowerName.includes('history') || lowerName.includes('session')) {
          category = 'LOG_HISTORY';
          priority = 'LOW';
        } else if (lowerName.includes('config') || lowerName.includes('setting') || lowerName.includes('param')) {
          category = 'CONFIG';
          priority = 'LOW';
        } else if (lowerName.includes('backup') || lowerName.includes('snapshot') || lowerName.includes('teste')) {
          category = 'BACKUP';
          priority = 'LOW';
        } else {
          // Detectar potenciais chaves estrangeiras
          for (const col of cols) {
            const lowerCol = col.toLowerCase();
            if (lowerCol === 'usuario_id' || lowerCol === 'user_id') {
              relationTargets.push({ foreignKey: col, targetTable: 'users', targetField: 'uid', description: 'Referência a usuário' });
              category = 'RELATIONAL_CRITICAL';
              priority = 'HIGH';
            } else if (lowerCol === 'aluno_id' || lowerCol === 'student_id') {
              relationTargets.push({ foreignKey: col, targetTable: 'alunos', targetField: 'id', description: 'Referência a aluno' });
              category = 'RELATIONAL_CRITICAL';
              priority = 'HIGH';
            } else if (lowerCol === 'professor_id' || lowerCol === 'teacher_id') {
              relationTargets.push({ foreignKey: col, targetTable: 'professores', targetField: 'id', description: 'Referência a professor' });
              category = 'RELATIONAL_CRITICAL';
              priority = 'HIGH';
            } else if (lowerCol === 'turma_id' || lowerCol === 'class_id') {
              relationTargets.push({ foreignKey: col, targetTable: 'turmas', targetField: 'id', description: 'Referência a turma' });
              category = 'RELATIONAL_CRITICAL';
              priority = 'HIGH';
            } else if (lowerCol === 'campeonato_id' || lowerCol === 'tournament_id') {
              relationTargets.push({ foreignKey: col, targetTable: 'campeonatos', targetField: 'id', description: 'Referência a campeonato' });
              category = 'RELATIONAL_CRITICAL';
              priority = 'HIGH';
            }
          }
        }

        const scanners: string[] = [];
        if (relationTargets.length > 0) {
          scanners.push('orphan_parent');
        }
        if (cols.includes('cpf')) {
          scanners.push('corrupted_cpf');
        }
        if (cols.includes('name') || cols.includes('nome')) {
          scanners.push('corrupted_name');
        }

        discovered.push({
          tableName,
          category,
          priority,
          primaryKey: cols.includes('id') ? 'id' : (cols[0] || 'id'),
          relationTargets,
          scanners,
          isFromRegistry: false,
          columnCount: cols.length,
          columns: cols,
          description: `Tabela descoberta dinamicamente com ${cols.length} colunas`,
        });
      }
    }

    return discovered;
  } catch (err) {
    console.error('[discoverDatabaseTables] Falha na introspecção do information_schema:', err);
    // Fallback gracioso para o catálogo conhecido
    for (const [name, desc] of Object.entries(AUDIT_TABLE_REGISTRY)) {
      discovered.push({
        tableName: name,
        category: desc.category,
        priority: desc.priority,
        primaryKey: desc.primaryKey,
        relationTargets: desc.relationTargets,
        scanners: desc.scanners,
        isFromRegistry: true,
        columnCount: desc.identityFields.length,
        columns: desc.identityFields,
        description: desc.description || 'Tabela do catálogo',
      });
    }
    return discovered;
  }
}
