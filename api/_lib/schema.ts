// [ACBJJ Oficial] Tabelas Drizzle ORM: Contratos Oficiais, Aceites e Storage
import { pgTable, serial, text, integer, boolean, timestamp, jsonb, real } from 'drizzle-orm/pg-core';

// 1. USUÁRIOS
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  cpf: text('cpf'),
  email: text('email'),
  name: text('name'),
  tipo: text('tipo').default('aluno'),
  perfilLabel: text('perfil_label'),
  fotoPerfil: text('foto_perfil'),
  status: text('status').default('ativo'),
  rawUser: jsonb('raw_user'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 2. ALUNOS
export const alunos = pgTable('alunos', {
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
  rawStudent: jsonb('raw_student'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 3. PROFESSORES
export const professores = pgTable('professores', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  email: text('email'),
  telefone: text('telefone'),
  faixa: text('faixa'),
  grau: integer('grau').default(0),
  bio: text('bio'),
  fotoPerfil: text('foto_perfil'),
  rawProfessor: jsonb('raw_professor'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 4. TURMAS
export const turmas = pgTable('turmas', {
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
  rawTurma: jsonb('raw_turma'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 4b. USUÁRIOS × TURMAS (RELAÇÃO N:N / 1:N MULTI-TURMA)
export const usuarioTurmas = pgTable('usuario_turmas', {
  id: serial('id').primaryKey(),
  usuarioId: text('usuario_id').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  turmaId: text('turma_id').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// 4c. TURMAS × PROFESSORES / INSTRUTORES (RELAÇÃO N:N)
export const turmaProfessores = pgTable('turma_professores', {
  id: serial('id').primaryKey(),
  turmaId: text('turma_id').notNull(),
  professorId: text('professor_id').notNull(),
  cargo: text('cargo').default('professor'),
  isPrincipal: boolean('is_principal').default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

// 5. AGENDA / TRAINING SCHEDULES
export const trainingSchedules = pgTable('training_schedules', {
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
  rawSchedule: jsonb('raw_schedule'),
});

// 6. AULAS EXPERIMENTAIS & CARTEIRINHAS CORINGA (ISOLAMENTO TOTAL)
export const aulasExperimentais = pgTable('aulas_experimentais', {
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
  isMenor: boolean('is_menor').default(false),
  responsavelNome: text('responsavel_nome'),
  responsavelCpf: text('responsavel_cpf'),
  responsavelTelefone: text('responsavel_telefone'),
  compareceu: boolean('compareceu').default(false),
  checkinEm: text('checkin_em'),
  checkinOrigem: text('checkin_origem'),
  canceladoEm: text('cancelado_em'),
  motivoCancelamento: text('motivo_cancelamento'),
  revertidoEm: text('revertido_em'),
  revertidoPor: text('revertido_por'),
  arquivadoEm: text('arquivado_em'),
  observacoes: text('observacoes'),
  rawAula: jsonb('raw_aula'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 6A. CARTEIRINHAS CORINGA (5 FIXAS 01 A 05 - TOTALMENTE ISOLADAS)
export const carteirinhasCoringa = pgTable('carteirinhas_coringa', {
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
  rawCoringa: jsonb('raw_coringa'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 6B. PERFIL CONSOLIDADO DE COMPETIDORES EXPERIMENTAIS (POR CPF / CPF PROVISÓRIO)
export const aulasExperimentaisCompetidores = pgTable('aulas_experimentais_competidores', {
  cpf: text('cpf').primaryKey(), // CPF formatado ou INF-00000000001
  nome: text('nome').notNull(),
  whatsapp: text('whatsapp'),
  email: text('email'),
  isMenor: boolean('is_menor').default(false),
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
  datasPresenca: jsonb('datas_presenca').default('[]'),
  rawCompetidor: jsonb('raw_competidor'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 6C. HISTÓRICO DE COMPARECIMENTOS DE AULAS EXPERIMENTAIS
export const aulasExperimentaisAtendimentos = pgTable('aulas_experimentais_atendimentos', {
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
  createdAt: timestamp('created_at').defaultNow(),
});

// 7. CHECKINS
export const checkins = pgTable('checkins', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  alunoId: text('aluno_id').references(() => alunos.id, { onDelete: 'cascade' }),
  turmaId: text('turma_id'),
  professorId: text('professor_id'),
  dataHora: text('data_hora').notNull(),
  status: text('status').notNull(), // 'pendente' | 'confirmado' | 'professor'
  tipoCheckin: text('tipo_checkin'),
  justificativa: text('justificativa'),
  rawCheckin: jsonb('raw_checkin'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 8. JUSTIFICATIVAS DE FALTAS
export const justificativasFaltas = pgTable('justificativas_faltas', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id').references(() => alunos.id, { onDelete: 'cascade' }),
  dataFalta: text('data_falta'),
  motivo: text('motivo'),
  status: text('status').default('pendente'),
  fotoComprovante: text('foto_comprovante'),
  rawJustificativa: jsonb('raw_justificativa'),
});

// 8.1 JUSTIFICATIVAS DE FALTAS PROFESSOR
export const justificativasFaltasProfessor = pgTable('justificativas_faltas_professor', {
  id: text('id').primaryKey(),
  professorId: text('professor_id'),
  professorNome: text('professor_nome'),
  cargo: text('cargo'),
  turma: text('turma'),
  horario: text('horario'),
  dataFalta: text('data_falta'),
  motivo: text('motivo'),
  status: text('status').default('pendente'),
  rawJustificativa: jsonb('raw_justificativa'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 9. CARTEIRINHAS E CREDENCIAIS
export const carteirinhas = pgTable('carteirinhas', {
  id: text('id').primaryKey(),
  credentialId: text('credential_id').notNull().unique(),
  authCode: text('auth_code').notNull().unique(),
  entityType: text('entity_type').default('user'),
  entityId: text('entity_id'),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  userNome: text('user_nome').notNull(),
  userTipo: text('user_tipo'),
  fotoPerfil: text('foto_perfil'),
  status: text('status').default('ativo'),
  validade: text('validade'),
  registro: text('registro'),
  qrToken: text('qr_token'),
  rawCarteirinha: jsonb('raw_carteirinha'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 10. CARTEIRINHA LOGS
export const carteirinhaLogs = pgTable('carteirinha_logs', {
  id: text('id').primaryKey(),
  credentialId: text('credential_id'),
  userId: text('user_id'),
  userNome: text('user_nome'),
  dataHora: text('data_hora'),
  metodo: text('metodo'),
  resultado: text('resultado'),
  rawLog: jsonb('raw_log'),
});

// 11. CERTIFICADOS
export const certificados = pgTable('certificados', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  userNome: text('user_nome'),
  curso: text('curso'),
  dataEmissao: text('data_emissao'),
  codigoValidacao: text('codigo_validacao'),
  status: text('status'),
  rawCertificado: jsonb('raw_certificado'),
});

// 12. PROVAS ENVIADAS
export const provasEnviadas = pgTable('provas_enviadas', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  userNome: text('user_nome'),
  modulo: text('modulo'),
  nota: text('nota'),
  status: text('status'),
  dataLiberacaoProgramada: timestamp('data_liberacao_programada', { withTimezone: true }),
  dataLiberacaoEfetiva: timestamp('data_liberacao_efetiva', { withTimezone: true }),
  statusLiberacao: text('status_liberacao'),
  prazoDias: integer('prazo_dias'),
  dataEncerramento: timestamp('data_encerramento', { withTimezone: true }),
  rawProva: jsonb('raw_prova'),
});

// 12B. TENTATIVAS DE PROVAS (CRONOMETRIA NO SERVIDOR + RESULTADOS SEPARADOS DE PROFESSORES/INSTRUTORES)
export const provaTentativas = pgTable('prova_tentativas', {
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
  respostasJson: jsonb('respostas_json'),
  confirmedQuestionsJson: jsonb('confirmed_questions_json'),
  expiredQuestionsJson: jsonb('expired_questions_json'),
  questionTimingsJson: jsonb('question_timings_json'),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  questionStartedAt: timestamp('question_started_at', { withTimezone: true }),
  questionDeadlineAt: timestamp('question_deadline_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  totalTimeSpentSec: integer('total_time_spent_sec').default(0).notNull(),
  status: text('status').default('em_andamento').notNull(), // 'em_andamento' | 'concluida' | 'antifraude' | 'expirada'
  score: real('score'),
  maxScore: real('max_score'),
  antifraudeTriggered: boolean('antifraude_triggered').default(false).notNull(),
  antifraudeDetail: text('antifraude_detail'),
  rawTentativa: jsonb('raw_tentativa'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

// 13. CONTRATOS OFICIAIS
export const contratosOficiais = pgTable('contratos_oficiais', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  versao: text('versao'),
  ativo: boolean('ativo').default(true),
  rawContrato: jsonb('raw_contrato'),
});

// 14. CONTRATO ACEITES
export const contratoAceites = pgTable('contrato_aceites', {
  id: text('id').primaryKey(),
  contratoId: text('contrato_id'),
  userId: text('user_id'),
  dataAceite: text('data_aceite'),
  rawAceite: jsonb('raw_aceite'),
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
  createdAt: timestamp('created_at').defaultNow(),
});

// 15. DIGITAL CONTRACTS & USER DOCUMENTS
export const digitalContracts = pgTable('digital_contracts', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  docType: text('doc_type'),
  rawDoc: jsonb('raw_doc'),
});

export const userDigitalDocuments = pgTable('user_digital_documents', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  docType: text('doc_type'),
  rawDoc: jsonb('raw_doc'),
});

export const studentDocuments = pgTable('student_documents', {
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
  obrigatorio: boolean('obrigatorio').default(false),
  criadoPor: text('criado_por'),
  aprovadoPor: text('aprovado_por'),
  dataAprovacao: text('data_aprovacao'),
  motivoRejeicao: text('motivo_rejeicao'),
  versao: integer('versao').default(1),
  hashSHA256: text('hash_sha256'),
  historico: jsonb('historico'),
  rawDocument: jsonb('raw_document'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const studentDocumentFiles = pgTable('student_document_files', {
  fileKey: text('file_key').primaryKey(),
  fileName: text('file_name'),
  mimeType: text('mime_type'),
  fileSize: integer('file_size'),
  hashSHA256: text('hash_sha256').unique(),
  dataBase64: text('data_base64'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 16. NOTIFICAÇÕES
export const notificacoes = pgTable('notificacoes', {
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
  lida: boolean('lida').default(false),
  arquivada: boolean('arquivada').default(false),
  categoria: text('categoria'),
  prioridade: text('prioridade'),
  status: text('status'),
  agendadaPara: text('agendada_para'),
  rawNotificacao: jsonb('raw_notificacao'),
});

// 17. PUBLICIDADES
export const publicidades = pgTable('publicidades', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  imagemUrl: text('imagem_url'),
  linkUrl: text('link_url'),
  posicao: text('posicao').default('topo'),
  ordem: integer('ordem').default(0),
  ativo: boolean('ativo').default(true),
  rawPublicidade: jsonb('raw_publicidade'),
});

// 18. NOTÍCIAS
export const noticias = pgTable('noticias', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  resumo: text('resumo'),
  conteudo: text('conteudo'),
  imagemUrl: text('imagem_url'),
  data: text('data'),
  rawNoticia: jsonb('raw_noticia'),
});

// 19. VÍDEOS
export const videos = pgTable('videos', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  descricao: text('descricao'),
  videoUrl: text('video_url'),
  thumbUrl: text('thumb_url'),
  categoria: text('categoria'),
  rawVideo: jsonb('raw_video'),
});

// 20. LIVE STREAMS
export const liveStreams = pgTable('live_streams', {
  id: text('id').primaryKey(),
  titulo: text('titulo'),
  descricao: text('descricao'),
  streamUrl: text('stream_url'),
  status: text('status'),
  rawLive: jsonb('raw_live'),
});

// 21. CAMPEONATOS
export const campeonatos = pgTable('campeonatos', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  data: text('data'),
  local: text('local'),
  status: text('status'),
  bannerUrl: text('banner_url'),
  campeonatoAdminId: text('campeonato_admin_id'),
  criadoPorAdminGeral: boolean('criado_por_admin_geral').default(false),
  rawCampeonato: jsonb('raw_campeonato'),
});

// 22. CAMPEONATO INSCRIÇÕES
export const campeonatoInscricoes = pgTable('campeonato_inscricoes', {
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
  rawInscricao: jsonb('raw_inscricao'),
});

// 23. AUDIT LOGS, HEALTH RECORDS, CRM, ETC.
export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  acao: text('acao'),
  detalhe: text('detalhe'),
  rawLog: jsonb('raw_log'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const healthRecords = pgTable('health_records', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  tipo: text('tipo'),
  rawRecord: jsonb('raw_record'),
});

export const antiEvasionAlerts = pgTable('anti_evasion_alerts', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  nivelRisco: text('nivel_risco'),
  rawAlert: jsonb('raw_alert'),
});

export const timelineEvents = pgTable('timeline_events', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  tipo: text('tipo'),
  rawEvent: jsonb('raw_event'),
});

export const teacherAiAnalyses = pgTable('teacher_ai_analyses', {
  id: text('id').primaryKey(),
  professorId: text('professor_id'),
  alunoId: text('aluno_id'),
  rawAnalysis: jsonb('raw_analysis'),
});

export const studentGoals = pgTable('student_goals', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  rawGoal: jsonb('raw_goal'),
});

export const studentAchievements = pgTable('student_achievements', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  rawAchievement: jsonb('raw_achievement'),
});

export const crmInteractions = pgTable('crm_interactions', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  alunoId: text('aluno_id'),
  rawInteraction: jsonb('raw_interaction'),
});

export const backupRecords = pgTable('backup_records', {
  id: text('id').primaryKey(),
  rawBackup: jsonb('raw_backup'),
});

// 24. SYSTEM CONFIGS (key-value store for themes, logos, carousel, etc.)
export const systemConfigs = pgTable('system_configs', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 25. GOOGLE INTEGRATIONS (calendar_events, contacts)
export const calendarEvents = pgTable('calendar_events', {
  id: serial('id').primaryKey(),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  googleEventId: text('google_event_id').unique(),
  title: text('title').notNull(),
  description: text('description'),
  startTime: timestamp('start_time').notNull(),
  endTime: timestamp('end_time').notNull(),
  location: text('location'),
  syncedAt: timestamp('synced_at').defaultNow(),
});

export const contacts = pgTable('contacts', {
  id: serial('id').primaryKey(),
  userId: text('user_id').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  googleContactId: text('google_contact_id').unique(),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phoneNumber: text('phone_number'),
  relationship: text('relationship'),
  notes: text('notes'),
  syncedAt: timestamp('synced_at').defaultNow(),
});

// 26. EVALUATION CYCLES
export const evaluationCycles = pgTable('evaluation_cycles', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  semestre: text('semestre'),
  dataInicio: text('data_inicio'),
  dataFim: text('data_fim'),
  status: text('status').default('ativo'),
  encerrado: boolean('encerrado').default(false),
  criadoPor: text('criado_por'),
  rawCycle: jsonb('raw_cycle'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

// 27. STUDENT EVALUATIONS
export const studentEvaluations = pgTable('student_evaluations', {
  id: text('id').primaryKey(),
  alunoId: text('aluno_id'),
  cicloId: text('ciclo_id'),
  professorId: text('professor_id'),
  professorNome: text('professor_nome'),
  notas: jsonb('notas'),
  mediaFinal: text('media_final'),
  frequenciaPercent: text('frequencia_percent'),
  notaTeorica: text('nota_teorica'),
  notaTecnica: text('nota_tecnica'),
  notaPostura: text('nota_postura'),
  status: text('status'),
  aprovado: boolean('aprovado').default(false),
  observacoes: text('observacoes'),
  dataAvaliacao: text('data_avaliacao'),
  rawEvaluation: jsonb('raw_evaluation'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

// 28. EVALUATION SETTINGS
export const evaluationSettings = pgTable('evaluation_settings', {
  id: text('id').primaryKey(),
  notaMinima: text('nota_minima'),
  frequenciaMinima: text('frequencia_minima'),
  criterios: jsonb('criterios'),
  pesos: jsonb('pesos'),
  rawSettings: jsonb('raw_settings'),
  updatedAt: text('updated_at'),
});

// 29. MENSALIDADES ALUNOS
export const mensalidadesAlunos = pgTable('mensalidades_alunos', {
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
  rawMensalidade: jsonb('raw_mensalidade'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

// 30. REGISTRO DE PRESENÇAS (ENTRADA FÍSICA DA ACADEMIA)
export const presencas = pgTable('presencas', {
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
  rawPresenca: jsonb('raw_presenca'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 31. GRATIFICAÇÕES & RECOMPENSAS (CATÁLOGO ADMINISTRATIVO)
export const gratificacoesRecompensas = pgTable('gratificacoes_recompensas', {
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
  ativo: boolean('ativo').default(true),
  ordem: integer('ordem').default(0),
  rawReward: jsonb('raw_reward'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 32. RESGATES DE GRATIFICAÇÕES & RECOMPENSAS
export const resgatesRecompensas = pgTable('resgates_recompensas', {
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
  rawResgate: jsonb('raw_resgate'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 33. METAS DE ALUNOS & COMPETIDORES
export const metasAlunos = pgTable('metas_alunos', {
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
  automatica: boolean('automatica').default(false),
  criadoPor: text('criado_por'),
  metaTemplateId: text('meta_template_id'),
  criterio: text('criterio').default('treinos'),
  transacaoLedgerId: integer('transacao_ledger_id'),
  ultimoEstornoLedgerId: integer('ultimo_estorno_ledger_id'),
  arquivada: boolean('arquivada').default(false),
  progressoAntesConclusao: integer('progresso_antes_conclusao'),
  revogadoEm: timestamp('revogado_em'),
  revogadoPor: text('revogado_por'),
  motivoRevogacao: text('motivo_revogacao'),
  rawGoal: jsonb('raw_goal'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 33b. CONQUISTAS DE ALUNOS & COMPETIDORES (TABELA OFICIAL CANÔNICA)
export const conquistasAlunos = pgTable('conquistas_alunos', {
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
  desbloqueado: boolean('desbloqueado').default(false),
  recompensaXp: integer('recompensa_xp').default(100),
  pontosXp: integer('pontos_xp').default(100),
  dataDesbloqueio: text('data_desbloqueio'),
  origem: text('origem').default('automatica'), // 'automatica' | 'manual'
  automatica: boolean('automatica').default(true),
  transacaoLedgerId: integer('transacao_ledger_id'),
  ultimoEstornoLedgerId: integer('ultimo_estorno_ledger_id'),
  revogada: boolean('revogada').default(false),
  revogadoEm: timestamp('revogado_em'),
  revogadoPor: text('revogado_por'),
  motivoRevogacao: text('motivo_revogacao'),
  rawAchievement: jsonb('raw_achievement'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 34. AULAS CANCELADAS (CANCELAMENTO POR DATA ESPECÍFICA)
export const aulasCanceladas = pgTable('aulas_canceladas', {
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
  rawAulaCancelada: jsonb('raw_aula_cancelada'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 35. CHECKIN LOCATIONS (GEOLOCALIZAÇÃO / UNIDADES COM RAIO DE PRESENÇA)
export const checkinLocations = pgTable('checkin_locations', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(), // ex: "Unidade Centro", "Unidade Aracaju"
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  raioMetros: integer('raio_metros').notNull().default(100),
  ativo: boolean('ativo').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 36. HISTÓRICO DE MEDALHAS
export const historicoMedalhas = pgTable('historico_medalhas', {
  id: serial('id').primaryKey(),
  alunoId: integer('aluno_id').notNull(),
  tipo: text('tipo').notNull(), // 'ouro' | 'prata' | 'bronze'
  evento: text('evento').notNull(),
  pontosXP: integer('pontos_xp').notNull(), // 300 ouro / 200 prata / 150 bronze
  concedidoPor: text('concedido_por'),
  dataConcessao: timestamp('data_concessao').notNull().defaultNow(),
  status: text('status').default('ativa'), // 'ativa' | 'revogada'
  revogadoEm: timestamp('revogado_em'),
  revogadoPor: text('revogado_por'),
  motivoRevogacao: text('motivo_revogacao'),
  transacaoLedgerId: integer('transacao_ledger_id'),
});

// 37. XP LEDGER (LIVRO-RAZÃO CONTÁBIL DE GAMIFICAÇÃO)
export const xpLedger = pgTable('xp_ledger', {
  id: serial('id').primaryKey(),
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
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 38. ADMINISTRADORES DE CAMPEONATOS (TERCEIROS)
export const campeonatoAdmins = pgTable('campeonato_admins', {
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
  rawAdmin: jsonb('raw_admin'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 39. CUPONS DE CAMPEONATO
export const campeonatoCupons = pgTable('campeonato_cupons', {
  id: text('id').primaryKey(),
  campeonatoAdminId: text('campeonato_admin_id').references(() => campeonatoAdmins.id, { onDelete: 'cascade' }),
  campeonatoId: text('campeonato_id'),
  code: text('code').notNull(),
  discount: integer('discount').notNull(),
  active: boolean('active').default(true),
  rawCupom: jsonb('raw_cupom'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 40. MODALIDADES DE CAMPEONATO
export const campeonatoModalidades = pgTable('campeonato_modalidades', {
  id: text('id').primaryKey(),
  campeonatoAdminId: text('campeonato_admin_id').references(() => campeonatoAdmins.id, { onDelete: 'cascade' }),
  campeonatoId: text('campeonato_id'),
  nome: text('nome').notNull(),
  ativa: boolean('ativa').default(true),
  rawModalidade: jsonb('raw_modalidade'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 41. AUDITORIA DE ADMINISTRADORES DE CAMPEONATO
export const campeonatoAdminLogs = pgTable('campeonato_admin_logs', {
  id: serial('id').primaryKey(),
  adminId: text('admin_id'),
  adminNome: text('admin_nome'),
  acao: text('acao').notNull(),
  alvoTipo: text('alvo_tipo'),
  alvoId: text('alvo_id'),
  detalhe: text('detalhe'),
  ip: text('ip'),
  userAgent: text('user_agent'),
  rawLog: jsonb('raw_log'),
  createdAt: timestamp('created_at').defaultNow(),
});
