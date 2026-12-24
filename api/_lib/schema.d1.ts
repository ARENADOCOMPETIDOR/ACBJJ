// [ACBJJ Oficial] Tabelas Drizzle ORM: Contratos Oficiais, Aceites e Storage
import { integer, real, sqliteTable, text, customType } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

const timestamp = customType<{ data: Date; driverData: string }>({
  dataType: () => 'text',
  toDriver: (value) => value instanceof Date ? value.toISOString() : String(value),
  fromDriver: (value) => new Date(value),
});

// 1. USUÁRIOS
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  uid: text('uid').unique(),
  cpf: text('cpf'),
  email: text('email'),
  name: text('name'),
  tipo: text('tipo').default('aluno'),
  perfilLabel: text('perfil_label'),
  fotoPerfil: text('foto_perfil'),
  status: text('status').default('ativo'),
  rawUser: text('raw_user', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 2. ALUNOS
export const alunos = sqliteTable('alunos', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  cpf: text('cpf'),
  rg: text('rg'),
  email: text('email'),
  telefone: text('telefone'),
  dataNascimento: text('data_nascimento'),
  faixa: text('faixa'),
  graus: integer('graus').default(0),
  status: text('status').default('ativo'),
  academias: text('academias'),
  professorResponsavel: text('professor_responsavel'),
  fotoPerfil: text('foto_perfil'),
  rawStudent: text('raw_student', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 3. PROFESSORES
export const professores = sqliteTable('professores', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  email: text('email'),
  telefone: text('telefone'),
  faixa: text('faixa'),
  grau: integer('grau').default(0),
  bio: text('bio'),
  fotoPerfil: text('foto_perfil'),
  rawProfessor: text('raw_professor', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 4. TURMAS
export const turmas = sqliteTable('turmas', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  modulo: text('modulo'),
  horario: text('horario'),
  dias: text('dias'),
  professor: text('professor'),
  professorId: text('professor_id'),
  instrutorId: text('instrutor_id'),
  instrutorNome: text('instrutor_nome'),
  status: text('status').default('ativa'),
  rawTurma: text('raw_turma', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 4b. USUÁRIOS × TURMAS (RELAÇÃO N:N / 1:N MULTI-TURMA)
export const usuarioTurmas = sqliteTable('usuario_turmas', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  usuarioId: text('usuario_id').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  turmaId: text('turma_id').notNull(),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 4c. TURMAS × PROFESSORES / INSTRUTORES (RELAÇÃO N:N)
export const turmaProfessores = sqliteTable('turma_professores', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  turmaId: text('turma_id').notNull(),
  professorId: text('professor_id').notNull(),
  cargo: text('cargo').default('professor'),
  isPrincipal: integer('is_principal', { mode: 'boolean' }).default(false),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 5. AGENDA / TRAINING SCHEDULES
export const trainingSchedules = sqliteTable('training_schedules', {
  id: text('id').primaryKey(),
  turmaId: text('turma_id'),
  diaSemana: text('dia_semana'),
  horarioInicio: text('horario_inicio'),
  horarioFim: text('horario_fim'),
  disciplina: text('disciplina'),
  professor: text('professor'),
  professorId: text('professor_id'),
  instrutorId: text('instrutor_id'),
  instrutorNome: text('instrutor_nome'),
  rawSchedule: text('raw_schedule', { mode: 'json' }),
});

// 6. AULAS EXPERIMENTAIS & CARTEIRINHAS CORINGA (ISOLAMENTO TOTAL)
export const aulasExperimentais = sqliteTable('aulas_experimentais', {
  id: text('id').primaryKey(),
  cpf: text('cpf'),
  nome: text('nome').notNull(),
  email: text('email'),
  telefone: text('telefone'),
  turmaId: text('turma_id'),
  turmaNome: text('turma_nome'),
  horario: text('horario'),
  data: text('data'),
  status: text('status').default('pendente'), // 'pendente' | 'confirmado' | 'concluido' | 'cancelado' | 'banido' | 'arquivado'
  carteirinhaCoringaId: text('carteirinha_coringa_id'),
  carteirinhaCoringaCodigo: text('carteirinha_coringa_codigo'),
  isMenor: integer('is_menor', { mode: 'boolean' }).default(false),
  responsavelNome: text('responsavel_nome'),
  responsavelCpf: text('responsavel_cpf'),
  responsavelTelefone: text('responsavel_telefone'),
  compareceu: integer('compareceu', { mode: 'boolean' }).default(false),
  checkinEm: text('checkin_em'),
  checkinOrigem: text('checkin_origem'),
  canceladoEm: text('cancelado_em'),
  motivoCancelamento: text('motivo_cancelamento'),
  revertidoEm: text('revertido_em'),
  revertidoPor: text('revertido_por'),
  arquivadoEm: text('arquivado_em'),
  observacoes: text('observacoes'),
  rawAula: text('raw_aula', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 6A. CARTEIRINHAS CORINGA (5 FIXAS 01 A 05 - TOTALMENTE ISOLADAS)
export const carteirinhasCoringa = sqliteTable('carteirinhas_coringa', {
  id: text('id').primaryKey(), // 'coringa_01' .. 'coringa_05'
  numero: integer('numero').notNull(), // 1 .. 5
  codigo: text('codigo').notNull(), // 'CORINGA-01' .. 'CORINGA-05'
  authCode: text('auth_code').notNull().unique(), // 'ACBJJ-CORINGA-01-AUTH'
  credentialId: text('credential_id').notNull().unique(), // 'CRED-CORINGA-01'
  qrPayload: text('qr_payload').notNull(),
  barcodePayload: text('barcode_payload').notNull(),
  status: text('status').notNull().default('disponivel'), // 'disponivel' | 'em_uso'
  currentAulaId: text('current_aula_id'),
  currentCpf: text('current_cpf'),
  currentNome: text('current_nome'),
  currentTurmaNome: text('current_turma_nome'),
  currentHorario: text('current_horario'),
  vinculadoEm: timestamp('vinculado_em'),
  expiraEm: text('expira_em'),
  rawCoringa: text('raw_coringa', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 6B. PERFIL CONSOLIDADO DE COMPETIDORES EXPERIMENTAIS (POR CPF / CPF PROVISÓRIO)
export const aulasExperimentaisCompetidores = sqliteTable('aulas_experimentais_competidores', {
  cpf: text('cpf').primaryKey(), // CPF formatado ou INF-00000000001
  nome: text('nome').notNull(),
  whatsapp: text('whatsapp'),
  email: text('email'),
  isMenor: integer('is_menor', { mode: 'boolean' }).default(false),
  responsavelNome: text('responsavel_nome'),
  responsavelCpf: text('responsavel_cpf'),
  responsavelTelefone: text('responsavel_telefone'),
  totalPresencas: integer('total_presencas').default(0),
  faltasConsecutivas: integer('faltas_consecutivas').default(0),
  status: text('status').default('ativo'), // 'ativo' | 'banido' | 'arquivado'
  banidoEm: timestamp('banido_em'),
  motivoBanimento: text('motivo_banimento'),
  desbanidoEm: timestamp('desbanido_em'),
  desbanidoPor: text('desbanido_por'),
  arquivadoEm: timestamp('arquivado_em'),
  datasPresenca: text('datas_presenca', { mode: 'json' }).default(sql`'[]'`),
  rawCompetidor: text('raw_competidor', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 6C. HISTÓRICO DE COMPARECIMENTOS DE AULAS EXPERIMENTAIS
export const aulasExperimentaisAtendimentos = sqliteTable('aulas_experimentais_atendimentos', {
  id: text('id').primaryKey(),
  cpf: text('cpf').notNull(),
  aulaId: text('aula_id'),
  nome: text('nome').notNull(),
  dataAula: text('data_aula').notNull(),
  horario: text('horario'),
  turmaNome: text('turma_nome'),
  carteirinhaCoringaId: text('carteirinha_coringa_id'),
  status: text('status').notNull(), // 'concluido' | 'revertido'
  checkinEm: text('checkin_em').notNull(),
  origem: text('origem').default('terminal_coringa'), // 'terminal_coringa' | 'manual_professor' | 'manual_admin'
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 7. CHECKINS
export const checkins = sqliteTable('checkins', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  alunoId: text('aluno_id').references(() => alunos.id, { onDelete: 'cascade' }),
  turmaId: text('turma_id'),
  professorId: text('professor_id'),
  dataHora: text('data_hora').notNull(),
  status: text('status').notNull(), // 'pendente' | 'confirmado' | 'professor'
  tipoCheckin: text('tipo_checkin'),
  justificativa: text('justificativa'),
  rawCheckin: text('raw_checkin', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 8. JUSTIFICATIVAS DE FALTAS
export const justificativasFaltas = sqliteTable('justificativas_faltas', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id').references(() => alunos.id, { onDelete: 'cascade' }),
  dataFalta: text('data_falta'),
  motivo: text('motivo'),
  status: text('status').default('pendente'),
  fotoComprovante: text('foto_comprovante'),
  rawJustificativa: text('raw_justificativa', { mode: 'json' }),
});

// 8.1 JUSTIFICATIVAS DE FALTAS PROFESSOR
export const justificativasFaltasProfessor = sqliteTable('justificativas_faltas_professor', {
  id: text('id').primaryKey(),
  professorId: text('professor_id'),
  professorNome: text('professor_nome'),
  cargo: text('cargo'),
  turma: text('turma'),
  horario: text('horario'),
  dataFalta: text('data_falta'),
  motivo: text('motivo'),
  status: text('status').default('pendente'),
  rawJustificativa: text('raw_justificativa', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 9. CARTEIRINHAS E CREDENCIAIS
export const carteirinhas = sqliteTable('carteirinhas', {
  id: text('id').primaryKey(),
  credentialId: text('credential_id').notNull().unique(),
  authCode: text('auth_code').notNull().unique(),
  entityType: text('entity_type').default('user'),
  entityId: text('entity_id'),
  userId: text('user_id').notNull(), // Mirrors the legacy PostgreSQL NOT VALID FK: preserve historical orphan cards.
  userNome: text('user_nome').notNull(),
  userTipo: text('user_tipo'),
  fotoPerfil: text('foto_perfil'),
  status: text('status').default('ativo'),
  validade: text('validade'),
  registro: text('registro'),
  qrToken: text('qr_token'),
  rawCarteirinha: text('raw_carteirinha', { mode: 'json' }),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 10. CARTEIRINHA LOGS
export const carteirinhaLogs = sqliteTable('carteirinha_logs', {
  id: text('id').primaryKey(),
  credentialId: text('credential_id'),
  userId: text('user_id'),
  userNome: text('user_nome'),
  dataHora: text('data_hora'),
  metodo: text('metodo'),
  resultado: text('resultado'),
  rawLog: text('raw_log', { mode: 'json' }),
});

// 11. CERTIFICADOS
export const certificados = sqliteTable('certificados', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  userNome: text('user_nome'),
  curso: text('curso'),
  dataEmissao: text('data_emissao'),
  codigoValidacao: text('codigo_validacao'),
  status: text('status'),
  rawCertificado: text('raw_certificado', { mode: 'json' }),
});

// 12. PROVAS ENVIADAS
export const provasEnviadas = sqliteTable('provas_enviadas', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  userNome: text('user_nome'),
  modulo: text('modulo'),
  nota: text('nota'),
  status: text('status'),
  dataLiberacaoProgramada: timestamp('data_liberacao_programada'),
  dataLiberacaoEfetiva: timestamp('data_liberacao_efetiva'),
  statusLiberacao: text('status_liberacao'),
  prazoDias: integer('prazo_dias'),
  dataEncerramento: timestamp('data_encerramento'),
  rawProva: text('raw_prova', { mode: 'json' }),
});

// 12B. TENTATIVAS DE PROVAS (CRONOMETRIA NO SERVIDOR + RESULTADOS SEPARADOS DE PROFESSORES/INSTRUTORES)
export const provaTentativas = sqliteTable('prova_tentativas', {
  id: text('id').primaryKey(),
  examId: text('exam_id').notNull(),
  participantType: text('participant_type').notNull(), // 'aluno' | 'professor' | 'instrutor'
  participantId: text('participant_id').notNull(),
  userId: text('user_id'),
  userUid: text('user_uid'),
  alunoId: text('aluno_id'),
  participantName: text('participant_name'),
  participantRole: text('participant_role'),
  attemptNumber: integer('attempt_number').default(1).notNull(),
  formatoApresentacao: text('formato_apresentacao').default('sequencial'),
  currentQuestionIndex: integer('current_question_index').default(0).notNull(),
  totalQuestions: integer('total_questions').default(0).notNull(),
  respostasJson: text('respostas_json', { mode: 'json' }),
  confirmedQuestionsJson: text('confirmed_questions_json', { mode: 'json' }),
  expiredQuestionsJson: text('expired_questions_json', { mode: 'json' }),
  questionTimingsJson: text('question_timings_json', { mode: 'json' }),
  startedAt: timestamp('started_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
  questionStartedAt: timestamp('question_started_at'),
  questionDeadlineAt: timestamp('question_deadline_at'),
  finishedAt: timestamp('finished_at'),
  totalTimeSpentSec: integer('total_time_spent_sec').default(0).notNull(),
  status: text('status').default('em_andamento').notNull(), // 'em_andamento' | 'concluida' | 'antifraude' | 'expirada'
  score: real('score'),
  maxScore: real('max_score'),
  antifraudeTriggered: integer('antifraude_triggered', { mode: 'boolean' }).default(false).notNull(),
  antifraudeDetail: text('antifraude_detail'),
  rawTentativa: text('raw_tentativa', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 13. CONTRATOS OFICIAIS
export const contratosOficiais = sqliteTable('contratos_oficiais', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  versao: text('versao'),
  ativo: integer('ativo', { mode: 'boolean' }).default(true),
  rawContrato: text('raw_contrato', { mode: 'json' }),
});

// 14. CONTRATO ACEITES
export const contratoAceites = sqliteTable('contrato_aceites', {
  id: text('id').primaryKey(),
  contratoId: text('contrato_id'),
  userId: text('user_id'),
  dataAceite: text('data_aceite'),
  rawAceite: text('raw_aceite', { mode: 'json' }),
  versao: text('versao'),
  hashDocumento: text('hash_documento'),
  subjectUserId: text('subject_user_id'),
  actorUserId: text('actor_user_id'),
  legalRepresentativeUserId: text('legal_representative_user_id'),
  representanteRelacao: text('representante_relacao'),
  idempotencyKey: text('idempotency_key'),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  origem: text('origem'),
  status: text('status').default('valido'),
  subjectType: text('subject_type').default('user'),
  campeonatoAdminId: text('campeonato_admin_id'),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 15. DIGITAL CONTRACTS & USER DOCUMENTS
export const digitalContracts = sqliteTable('digital_contracts', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  docType: text('doc_type'),
  rawDoc: text('raw_doc', { mode: 'json' }),
});

export const userDigitalDocuments = sqliteTable('user_digital_documents', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  docType: text('doc_type'),
  rawDoc: text('raw_doc', { mode: 'json' }),
});

export const studentDocuments = sqliteTable('student_documents', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id').references(() => alunos.id, { onDelete: 'cascade' }),
  alunoNome: text('aluno_nome'),
  alunoCpf: text('aluno_cpf'),
  titulo: text('titulo'),
  tipoDocumento: text('tipo_documento'),
  categoria: text('categoria'),
  status: text('status').default('pendente'),
  arquivoUrl: text('arquivo_url'),
  nomeArquivo: text('nome_arquivo'),
  tamanhoBytes: integer('tamanho_bytes'),
  dataUpload: text('data_upload'),
  dataValidade: text('data_validade'),
  observacoes: text('observacoes'),
  obrigatorio: integer('obrigatorio', { mode: 'boolean' }).default(false),
  criadoPor: text('criado_por'),
  aprovadoPor: text('aprovado_por'),
  dataAprovacao: text('data_aprovacao'),
  motivoRejeicao: text('motivo_rejeicao'),
  versao: integer('versao').default(1),
  hashSHA256: text('hash_sha256'),
  historico: text('historico', { mode: 'json' }),
  rawDocument: text('raw_document', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

export const studentDocumentFiles = sqliteTable('student_document_files', {
  fileKey: text('file_key').primaryKey(),
  fileName: text('file_name'),
  mimeType: text('mime_type'),
  fileSize: integer('file_size'),
  hashSHA256: text('hash_sha256').unique(),
  dataBase64: text('data_base64'),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 16. NOTIFICAÇÕES
export const notificacoes = sqliteTable('notificacoes', {
  id: text('id').primaryKey(),
  texto: text('texto'),
  data: text('data'),
  para: text('para'),
  de: text('de'),
  createdById: text('created_by_id'),
  autorId: text('autor_id'),
  autorNome: text('autor_nome'),
  autorEmail: text('autor_email'),
  autorTipo: text('autor_tipo'),
  lida: integer('lida', { mode: 'boolean' }).default(false),
  arquivada: integer('arquivada', { mode: 'boolean' }).default(false),
  categoria: text('categoria'),
  prioridade: text('prioridade'),
  status: text('status'),
  agendadaPara: text('agendada_para'),
  rawNotificacao: text('raw_notificacao', { mode: 'json' }),
});

// 17. PUBLICIDADES
export const publicidades = sqliteTable('publicidades', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  imagemUrl: text('imagem_url'),
  linkUrl: text('link_url'),
  posicao: text('posicao').default('topo'),
  ordem: integer('ordem').default(0),
  ativo: integer('ativo', { mode: 'boolean' }).default(true),
  rawPublicidade: text('raw_publicidade', { mode: 'json' }),
});

// 18. NOTÍCIAS
export const noticias = sqliteTable('noticias', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  resumo: text('resumo'),
  conteudo: text('conteudo'),
  imagemUrl: text('imagem_url'),
  data: text('data'),
  rawNoticia: text('raw_noticia', { mode: 'json' }),
});

// 19. VÍDEOS
export const videos = sqliteTable('videos', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  descricao: text('descricao'),
  videoUrl: text('video_url'),
  thumbUrl: text('thumb_url'),
  categoria: text('categoria'),
  rawVideo: text('raw_video', { mode: 'json' }),
});

// 20. LIVE STREAMS
export const liveStreams = sqliteTable('live_streams', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  descricao: text('descricao'),
  streamUrl: text('stream_url'),
  status: text('status'),
  rawLive: text('raw_live', { mode: 'json' }),
});

// 21. CAMPEONATOS
export const campeonatos = sqliteTable('campeonatos', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  data: text('data'),
  local: text('local'),
  status: text('status'),
  bannerUrl: text('banner_url'),
  campeonatoAdminId: text('campeonato_admin_id'),
  criadoPorAdminGeral: integer('criado_por_admin_geral', { mode: 'boolean' }).default(false),
  rawCampeonato: text('raw_campeonato', { mode: 'json' }),
});

// 22. CAMPEONATO INSCRIÇÕES
export const campeonatoInscricoes = sqliteTable('campeonato_inscricoes', {
  id: text('id').primaryKey(),
  campeonatoId: text('campeonato_id'),
  atletaId: text('atleta_id'),
  atletaNome: text('atleta_nome'),
  cpf: text('cpf'),
  categoria: text('categoria'),
  statusPagamento: text('status_pagamento'),
  paymentProvider: text('payment_provider'),
  providerPaymentId: text('provider_payment_id'),
  externalReference: text('external_reference'),
  pixTxid: text('pix_txid'),
  valorBase: real('valor_base'),
  valorTarifa: real('valor_tarifa'),
  valorTotal: real('valor_total'),
  paidAt: timestamp('paid_at'),
  paymentIntentMethod: text('payment_intent_method'),
  paymentAnalysisStartedAt: timestamp('payment_analysis_started_at'),
  paymentAnalysisExpiresAt: timestamp('payment_analysis_expires_at'),
  paymentAnalysisAttemptCount: integer('payment_analysis_attempt_count').default(0),
  paymentAnalysisLastExpiredAt: timestamp('payment_analysis_last_expired_at'),
  rawInscricao: text('raw_inscricao', { mode: 'json' }),
});

// 23. AUDIT LOGS, HEALTH RECORDS, CRM, ETC.
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  acao: text('acao'),
  detalhe: text('detalhe'),
  rawLog: text('raw_log', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

export const healthRecords = sqliteTable('health_records', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  tipo: text('tipo'),
  rawRecord: text('raw_record', { mode: 'json' }),
});

export const antiEvasionAlerts = sqliteTable('anti_evasion_alerts', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  nivelRisco: text('nivel_risco'),
  rawAlert: text('raw_alert', { mode: 'json' }),
});

export const timelineEvents = sqliteTable('timeline_events', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  tipo: text('tipo'),
  rawEvent: text('raw_event', { mode: 'json' }),
});

export const teacherAiAnalyses = sqliteTable('teacher_ai_analyses', {
  id: text('id').primaryKey(),
  professorId: text('professor_id'),
  alunoId: text('aluno_id'),
  rawAnalysis: text('raw_analysis', { mode: 'json' }),
});

export const studentGoals = sqliteTable('student_goals', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  rawGoal: text('raw_goal', { mode: 'json' }),
});

export const studentAchievements = sqliteTable('student_achievements', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  rawAchievement: text('raw_achievement', { mode: 'json' }),
});

export const crmInteractions = sqliteTable('crm_interactions', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  alunoId: text('aluno_id'),
  rawInteraction: text('raw_interaction', { mode: 'json' }),
});

export const backupRecords = sqliteTable('backup_records', {
  id: text('id').primaryKey(),
  rawBackup: text('raw_backup', { mode: 'json' }),
});

// 24. SYSTEM CONFIGS (key-value store for themes, logos, carousel, etc.)
export const systemConfigs = sqliteTable('system_configs', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 25. GOOGLE INTEGRATIONS (calendar_events, contacts)
export const calendarEvents = sqliteTable('calendar_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  googleEventId: text('google_event_id').unique(),
  title: text('title').notNull(),
  description: text('description'),
  startTime: timestamp('start_time').notNull(),
  endTime: timestamp('end_time').notNull(),
  location: text('location'),
  syncedAt: timestamp('synced_at').default(sql`(CURRENT_TIMESTAMP)`),
});

export const contacts = sqliteTable('contacts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  googleContactId: text('google_contact_id').unique(),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phoneNumber: text('phone_number'),
  relationship: text('relationship'),
  notes: text('notes'),
  syncedAt: timestamp('synced_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 26. EVALUATION CYCLES
export const evaluationCycles = sqliteTable('evaluation_cycles', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  semestre: text('semestre'),
  dataInicio: text('data_inicio'),
  dataFim: text('data_fim'),
  status: text('status').default('ativo'),
  encerrado: integer('encerrado', { mode: 'boolean' }).default(false),
  criadoPor: text('criado_por'),
  rawCycle: text('raw_cycle', { mode: 'json' }),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

// 27. STUDENT EVALUATIONS
export const studentEvaluations = sqliteTable('student_evaluations', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  cicloId: text('ciclo_id'),
  professorId: text('professor_id'),
  professorNome: text('professor_nome'),
  notas: text('notas', { mode: 'json' }),
  mediaFinal: text('media_final'),
  frequenciaPercent: text('frequencia_percent'),
  notaTeorica: text('nota_teorica'),
  notaTecnica: text('nota_tecnica'),
  notaPostura: text('nota_postura'),
  status: text('status'),
  aprovado: integer('aprovado', { mode: 'boolean' }).default(false),
  observacoes: text('observacoes'),
  dataAvaliacao: text('data_avaliacao'),
  rawEvaluation: text('raw_evaluation', { mode: 'json' }),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

// 28. EVALUATION SETTINGS
export const evaluationSettings = sqliteTable('evaluation_settings', {
  id: text('id').primaryKey(),
  notaMinima: text('nota_minima'),
  frequenciaMinima: text('frequencia_minima'),
  criterios: text('criterios', { mode: 'json' }),
  pesos: text('pesos', { mode: 'json' }),
  rawSettings: text('raw_settings', { mode: 'json' }),
  updatedAt: text('updated_at'),
});

// 29. MENSALIDADES ALUNOS
export const mensalidadesAlunos = sqliteTable('mensalidades_alunos', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id').notNull(),
  alunoNome: text('aluno_nome'),
  valor: real('valor'),
  valorOriginal: real('valor_original'),
  desconto: real('desconto'),
  competencia: text('competencia'),
  dataVencimento: text('data_vencimento'),
  dataPagamento: text('data_pagamento'),
  status: text('status').default('Pendente'),
  metodoPagamento: text('metodo_pagamento'),
  transactionId: text('transaction_id'),
  pixTxid: text('pix_txid'),
  observacao: text('observacao'),
  rawMensalidade: text('raw_mensalidade', { mode: 'json' }),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

// 30. REGISTRO DE PRESENÇAS (ENTRADA FÍSICA DA ACADEMIA)
export const presencas = sqliteTable('presencas', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  uid: text('uid'),
  alunoId: text('aluno_id').references(() => alunos.id, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  tipo: text('tipo').notNull(),
  cpf: text('cpf'),
  carteirinhaCode: text('carteirinha_code'),
  data: text('data').notNull(),
  horario: text('horario').notNull(),
  timestamp: text('timestamp').notNull(),
  origem: text('origem').default('leitor'),
  status: text('status').default('confirmada'),
  faixaCargo: text('faixa_cargo'),
  turma: text('turma'),
  rawPresenca: text('raw_presenca', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 31. GRATIFICAÇÕES & RECOMPENSAS (CATÁLOGO ADMINISTRATIVO)
export const gratificacoesRecompensas = sqliteTable('gratificacoes_recompensas', {
  id: text('id').primaryKey(),
  titulo: text('titulo').notNull(),
  descricao: text('descricao').notNull(),
  nivelRequerido: integer('nivel_requerido').default(1),
  xpRequerido: integer('xp_requerido').default(0),
  categoria: text('categoria').default('reconhecimento'),
  icone: text('icone').default('🎁'),
  badge: text('badge').default(''),
  valorEstimado: text('valor_estimado'),
  regrasResgate: text('regras_resgate'),
  limiteEstoque: integer('limite_estoque'),
  estoqueTotal: integer('estoque_total'),
  estoqueReservado: integer('estoque_reservado').default(0),
  estoqueDisponivel: integer('estoque_disponivel'),
  regraTipo: text('regra_tipo').default('AND'),
  ativo: integer('ativo', { mode: 'boolean' }).default(true),
  ordem: integer('ordem').default(0),
  rawReward: text('raw_reward', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 32. RESGATES DE GRATIFICAÇÕES & RECOMPENSAS
export const resgatesRecompensas = sqliteTable('resgates_recompensas', {
  id: text('id').primaryKey(),
  recompensaId: text('recompensa_id').notNull(),
  recompensaTitulo: text('recompensa_titulo'),
  alunoId: text('aluno_id').notNull(),
  alunoNome: text('aluno_nome'),
  alunoCpf: text('aluno_cpf'),
  dataSolicitacao: text('data_solicitacao').notNull(),
  dataAtendimento: text('data_atendimento'),
  status: text('status').default('solicitado'),
  observacoes: text('observacoes'),
  atendidoPor: text('atendido_por'),
  motivo: text('motivo'),
  xpDebitado: integer('xp_debitado').default(0),
  transacaoLedgerId: integer('transacao_ledger_id'),
  rawResgate: text('raw_resgate', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 33. METAS DE ALUNOS & COMPETIDORES
export const metasAlunos = sqliteTable('metas_alunos', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id').notNull(),
  alunoNome: text('aluno_nome'),
  titulo: text('titulo').notNull(),
  descricao: text('descricao'),
  tipo: text('tipo').default('semanal'),
  cicloPeriodo: text('ciclo_periodo'),
  metaAlvo: integer('meta_alvo').default(1),
  progressoAtual: integer('progresso_atual').default(0),
  unidade: text('unidade').default('treinos'),
  dataInicio: text('data_inicio'),
  dataLimite: text('data_limite'),
  dataConclusao: text('data_conclusao'),
  status: text('status').default('em_andamento'),
  recompensaXp: integer('recompensa_xp').default(100),
  automatica: integer('automatica', { mode: 'boolean' }).default(false),
  criadoPor: text('criado_por'),
  metaTemplateId: text('meta_template_id'),
  criterio: text('criterio').default('treinos'),
  transacaoLedgerId: integer('transacao_ledger_id'),
  ultimoEstornoLedgerId: integer('ultimo_estorno_ledger_id'),
  arquivada: integer('arquivada', { mode: 'boolean' }).default(false),
  progressoAntesConclusao: integer('progresso_antes_conclusao'),
  revogadoEm: timestamp('revogado_em'),
  revogadoPor: text('revogado_por'),
  motivoRevogacao: text('motivo_revogacao'),
  rawGoal: text('raw_goal', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 33b. CONQUISTAS DE ALUNOS & COMPETIDORES (TABELA OFICIAL CANÔNICA)
export const conquistasAlunos = sqliteTable('conquistas_alunos', {
  id: text('id').primaryKey(), // ex: "achiv_alunoId_conquistaId"
  alunoId: text('aluno_id').notNull(),
  alunoNome: text('aluno_nome'),
  conquistaId: text('conquista_id').notNull(),
  titulo: text('titulo').notNull(),
  descricao: text('descricao'),
  categoria: text('categoria').notNull().default('frequencia'),
  icone: text('icone').default('award'),
  raridade: text('raridade').default('comum'),
  badgeCor: text('badge_cor').default('blue'),
  progressoAtual: integer('progresso_atual').default(0),
  progressoTotal: integer('progresso_total').default(1),
  status: text('status').default('bloqueada'), // 'bloqueada' | 'em_andamento' | 'desbloqueada' | 'revogada'
  desbloqueado: integer('desbloqueado', { mode: 'boolean' }).default(false),
  recompensaXp: integer('recompensa_xp').default(100),
  pontosXp: integer('pontos_xp').default(100),
  dataDesbloqueio: text('data_desbloqueio'),
  origem: text('origem').default('automatica'), // 'automatica' | 'manual'
  automatica: integer('automatica', { mode: 'boolean' }).default(true),
  transacaoLedgerId: integer('transacao_ledger_id'),
  ultimoEstornoLedgerId: integer('ultimo_estorno_ledger_id'),
  revogada: integer('revogada', { mode: 'boolean' }).default(false),
  revogadoEm: timestamp('revogado_em'),
  revogadoPor: text('revogado_por'),
  motivoRevogacao: text('motivo_revogacao'),
  rawAchievement: text('raw_achievement', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 34. AULAS CANCELADAS (CANCELAMENTO POR DATA ESPECÍFICA)
export const aulasCanceladas = sqliteTable('aulas_canceladas', {
  id: text('id').primaryKey(),
  turmaId: text('turma_id').notNull(),
  turmaNome: text('turma_nome'),
  data: text('data').notNull(), // formato YYYY-MM-DD
  horario: text('horario'),
  motivo: text('motivo').notNull(),
  canceladoPorId: text('cancelado_por_id'),
  canceladoPorNome: text('cancelado_por_nome'),
  canceladoPorTipo: text('cancelado_por_tipo').default('professor'),
  status: text('status').default('cancelada'), // 'cancelada' | 'revertida'
  revertidoEm: text('revertido_em'),
  revertidoPorId: text('revertido_por_id'),
  revertidoPorNome: text('revertido_por_nome'),
  rawAulaCancelada: text('raw_aula_cancelada', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 35. CHECKIN LOCATIONS (GEOLOCALIZAÇÃO / UNIDADES COM RAIO DE PRESENÇA)
export const checkinLocations = sqliteTable('checkin_locations', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(), // ex: "Unidade Centro", "Unidade Aracaju"
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  raioMetros: integer('raio_metros').notNull().default(100),
  ativo: integer('ativo', { mode: 'boolean' }).notNull().default(true),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 36. HISTÓRICO DE MEDALHAS
export const historicoMedalhas = sqliteTable('historico_medalhas', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  alunoId: integer('aluno_id').notNull(),
  tipo: text('tipo').notNull(), // 'ouro' | 'prata' | 'bronze'
  evento: text('evento').notNull(),
  pontosXP: integer('pontos_xp').notNull(), // 300 ouro / 200 prata / 150 bronze
  concedidoPor: text('concedido_por'),
  dataConcessao: timestamp('data_concessao').notNull().default(sql`(CURRENT_TIMESTAMP)`),
  status: text('status').default('ativa'), // 'ativa' | 'revogada'
  revogadoEm: timestamp('revogado_em'),
  revogadoPor: text('revogado_por'),
  motivoRevogacao: text('motivo_revogacao'),
  transacaoLedgerId: integer('transacao_ledger_id'),
});

// 37. XP LEDGER (LIVRO-RAZÃO CONTÁBIL DE GAMIFICAÇÃO)
export const xpLedger = sqliteTable('xp_ledger', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  alunoId: text('aluno_id').notNull(),
  tipoEvento: text('tipo_evento').notNull(),
  categoria: text('categoria').notNull(), // 'frequencia' | 'competicao' | 'graduacao' | 'meta' | 'conquista' | 'resgate' | 'ajuste'
  deltaXp: integer('delta_xp').notNull(),
  natureza: text('natureza').notNull(), // 'CREDITO_PROGRESSAO' | 'ESTORNO_PROGRESSAO' | 'DEBITO_RECOMPENSA' | 'ESTORNO_RECOMPENSA' | 'AJUSTE_ADMINISTRATIVO'
  idempotencyKey: text('idempotency_key').notNull().unique(),
  referenciaTipo: text('referencia_tipo'), // 'checkin' | 'justificativa' | 'historico_medalha' | 'meta' | 'conquista' | 'resgate' | 'graduacao' | 'ajuste'
  referenciaId: text('referencia_id'),
  transacaoOrigemId: integer('transacao_origem_id'),
  descricao: text('descricao').notNull(),
  autorId: text('autor_id'),
  autorNome: text('autor_nome'),
  motivo: text('motivo'),
  metadata: text('metadata', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

// 38. ADMINISTRADORES DE CAMPEONATOS (TERCEIROS)
export const campeonatoAdmins = sqliteTable('campeonato_admins', {
  id: text('id').primaryKey(),
  cpf: text('cpf').notNull().unique(),
  nome: text('nome').notNull(),
  email: text('email').notNull(),
  telefone: text('telefone'),
  dataNascimento: text('data_nascimento'),
  projetoNome: text('projeto_nome'),
  senhaHash: text('senha_hash').notNull(),
  senhaSalt: text('senha_salt'),
  status: text('status').default('pendente'), // 'pendente' | 'aprovado' | 'rejeitado' | 'bloqueado' | 'inativo'
  limiteCampeonatos: integer('limite_campeonatos').default(1),
  token: text('token'),
  motivoRejeicao: text('motivo_rejeicao'),
  motivoBloqueio: text('motivo_bloqueio'),
  resetStatus: text('reset_status').default('nenhum'), // 'nenhum' | 'solicitado' | 'aguardando_aprovacao' | 'concluido' | 'rejeitado'
  resetToken: text('reset_token'),
  resetTokenExpiresAt: timestamp('reset_token_expires_at'),
  senhaHashPendente: text('senha_hash_pendente'),
  senhaSaltPendente: text('senha_salt_pendente'),
  resetSolicitadoEm: timestamp('reset_solicitado_em'),
  aprovadoPor: text('aprovado_por'),
  aprovadoEm: timestamp('aprovado_em'),
  pixKey: text('pix_key'),
  rawAdmin: text('raw_admin', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 39. CUPONS DE CAMPEONATO
export const campeonatoCupons = sqliteTable('campeonato_cupons', {
  id: text('id').primaryKey(),
  campeonatoAdminId: text('campeonato_admin_id').references(() => campeonatoAdmins.id, { onDelete: 'cascade' }),
  campeonatoId: text('campeonato_id'),
  code: text('code').notNull(),
  discount: integer('discount').notNull(),
  active: integer('active', { mode: 'boolean' }).default(true),
  rawCupom: text('raw_cupom', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 40. MODALIDADES DE CAMPEONATO
export const campeonatoModalidades = sqliteTable('campeonato_modalidades', {
  id: text('id').primaryKey(),
  campeonatoAdminId: text('campeonato_admin_id').references(() => campeonatoAdmins.id, { onDelete: 'cascade' }),
  campeonatoId: text('campeonato_id'),
  nome: text('nome').notNull(),
  ativa: integer('ativa', { mode: 'boolean' }).default(true),
  rawModalidade: text('raw_modalidade', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: timestamp('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 41. AUDITORIA DE ADMINISTRADORES DE CAMPEONATO
export const campeonatoAdminLogs = sqliteTable('campeonato_admin_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  adminId: text('admin_id'),
  adminNome: text('admin_nome'),
  acao: text('acao').notNull(),
  alvoTipo: text('alvo_tipo'),
  alvoId: text('alvo_id'),
  detalhe: text('detalhe'),
  ip: text('ip'),
  userAgent: text('user_agent'),
  rawLog: text('raw_log', { mode: 'json' }),
  createdAt: timestamp('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});


// 62. CONTROLE DE CONCORRÊNCIA DO XP NO D1
export const gamificationWalletLocks = sqliteTable('gamification_wallet_locks', {
  alunoId: text('aluno_id').primaryKey(),
  version: integer('version').notNull().default(0),
  lastOperationId: text('last_operation_id'),
  updatedAt: text('updated_at').notNull(),
});

// 63. REGISTRO DE OPERAÇÕES ATÔMICAS DO D1
export const gamificationOperations = sqliteTable('gamification_operations', {
  operationId: text('operation_id').primaryKey(),
  alunoId: text('aluno_id').notNull(),
  operationType: text('operation_type').notNull(),
  createdAt: text('created_at').notNull(),
});
