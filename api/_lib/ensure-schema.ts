// Schema DDL usado exclusivamente pelo banco PostgreSQL descartável do ambiente de testes automatizados.
import pkg from 'pg';
const { Pool } = pkg;

let isSchemaVerified = false;
let provasSchemaVerified = false;
let provasSchemaPromise: Promise<void> | null = null;
let provaTentativasSchemaVerified = false;
let provaTentativasSchemaPromise: Promise<void> | null = null;

export const PROVAS_ENVIADAS_REQUIRED_COLUMNS = [
  'data_liberacao_programada',
  'data_liberacao_efetiva',
  'status_liberacao',
  'prazo_dias',
  'data_encerramento',
] as const;

export const PROVAS_ENVIADAS_DDL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS provas_enviadas (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      user_nome TEXT,
      modulo TEXT,
      nota TEXT,
      status TEXT,
      data_liberacao_programada TIMESTAMP WITH TIME ZONE,
      data_liberacao_efetiva TIMESTAMP WITH TIME ZONE,
      status_liberacao TEXT,
      prazo_dias INTEGER,
      data_encerramento TIMESTAMP WITH TIME ZONE,
      raw_prova JSONB
    );`,
  `ALTER TABLE provas_enviadas ADD COLUMN IF NOT EXISTS data_liberacao_programada TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE provas_enviadas ADD COLUMN IF NOT EXISTS data_liberacao_efetiva TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE provas_enviadas ADD COLUMN IF NOT EXISTS status_liberacao TEXT;`,
  `ALTER TABLE provas_enviadas ADD COLUMN IF NOT EXISTS prazo_dias INTEGER;`,
  `ALTER TABLE provas_enviadas ADD COLUMN IF NOT EXISTS data_encerramento TIMESTAMP WITH TIME ZONE;`,
];

export const PROVA_TENTATIVAS_REQUIRED_COLUMNS = [
  'exam_id',
  'participant_type',
  'participant_id',
  'current_question_index',
  'question_started_at',
  'question_deadline_at',
  'question_timings_json',
  'status',
  'score',
  'raw_tentativa',
] as const;

export const PROVA_TENTATIVAS_DDL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS prova_tentativas (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL,
      participant_type TEXT NOT NULL,
      participant_id TEXT NOT NULL,
      user_id TEXT,
      user_uid TEXT,
      aluno_id TEXT,
      participant_name TEXT,
      participant_role TEXT,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      formato_apresentacao TEXT DEFAULT 'sequencial',
      current_question_index INTEGER NOT NULL DEFAULT 0,
      total_questions INTEGER NOT NULL DEFAULT 0,
      respostas_json JSONB,
      confirmed_questions_json JSONB,
      expired_questions_json JSONB,
      question_timings_json JSONB,
      started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      question_started_at TIMESTAMP WITH TIME ZONE,
      question_deadline_at TIMESTAMP WITH TIME ZONE,
      finished_at TIMESTAMP WITH TIME ZONE,
      total_time_spent_sec INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'em_andamento',
      score REAL,
      max_score REAL,
      antifraude_triggered BOOLEAN NOT NULL DEFAULT FALSE,
      antifraude_detail TEXT,
      raw_tentativa JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS user_id TEXT;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS user_uid TEXT;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS aluno_id TEXT;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS participant_name TEXT;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS participant_role TEXT;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS attempt_number INTEGER NOT NULL DEFAULT 1;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS formato_apresentacao TEXT DEFAULT 'sequencial';`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS current_question_index INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS total_questions INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS respostas_json JSONB;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS confirmed_questions_json JSONB;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS expired_questions_json JSONB;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS question_timings_json JSONB;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS question_started_at TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS question_deadline_at TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS finished_at TIMESTAMP WITH TIME ZONE;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS total_time_spent_sec INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'em_andamento';`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS score REAL;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS max_score REAL;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS antifraude_triggered BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS antifraude_detail TEXT;`,
  `ALTER TABLE prova_tentativas ADD COLUMN IF NOT EXISTS raw_tentativa JSONB;`,
  `CREATE INDEX IF NOT EXISTS idx_prova_tentativas_lookup ON prova_tentativas(exam_id, participant_type, participant_id);`,
  `CREATE INDEX IF NOT EXISTS idx_prova_tentativas_staff ON prova_tentativas(participant_type, status);`,
];

export async function ensureProvasEnviadasSchema(pool: InstanceType<typeof Pool>, force = false): Promise<void> {
  if (force) {
    provasSchemaVerified = false;
    provasSchemaPromise = null;
  } else if (provasSchemaVerified) {
    return;
  }

  if (!provasSchemaPromise) {
    provasSchemaPromise = (async () => {
      try {
        if (!force) {
          const checkRes = await pool.query(
            `SELECT column_name
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'provas_enviadas'
               AND column_name = ANY($1::text[]);`,
            [Array.from(PROVAS_ENVIADAS_REQUIRED_COLUMNS)]
          );
          const existingCols = new Set((checkRes.rows || []).map((r: any) => String(r.column_name)));
          const allPresent = PROVAS_ENVIADAS_REQUIRED_COLUMNS.every((col) => existingCols.has(col));
          if (allPresent) {
            provasSchemaVerified = true;
            return;
          }
        }

        for (const stmt of PROVAS_ENVIADAS_DDL_STATEMENTS) {
          await pool.query(stmt);
        }
        provasSchemaVerified = true;
      } catch (err: any) {
        provasSchemaPromise = null;
        provasSchemaVerified = false;
        console.error('[Schema Bootstrap] Failed ensuring provas_enviadas schema:', {
          code: err?.code,
          message: err?.message || String(err),
          detail: err?.detail,
        });
        throw err;
      }
    })();
  }

  return provasSchemaPromise;
}

export async function ensureProvaTentativasSchema(pool: InstanceType<typeof Pool>, force = false): Promise<void> {
  if (force) {
    provaTentativasSchemaVerified = false;
    provaTentativasSchemaPromise = null;
  } else if (provaTentativasSchemaVerified) {
    return;
  }

  if (!provaTentativasSchemaPromise) {
    provaTentativasSchemaPromise = (async () => {
      try {
        if (!force) {
          const checkRes = await pool.query(
            `SELECT column_name
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'prova_tentativas'
               AND column_name = ANY($1::text[]);`,
            [Array.from(PROVA_TENTATIVAS_REQUIRED_COLUMNS)]
          );
          const existingCols = new Set((checkRes.rows || []).map((r: any) => String(r.column_name)));
          const allPresent = PROVA_TENTATIVAS_REQUIRED_COLUMNS.every((col) => existingCols.has(col));
          if (allPresent) {
            provaTentativasSchemaVerified = true;
            return;
          }
        }

        for (const stmt of PROVA_TENTATIVAS_DDL_STATEMENTS) {
          await pool.query(stmt);
        }
        provaTentativasSchemaVerified = true;
      } catch (err: any) {
        provaTentativasSchemaPromise = null;
        provaTentativasSchemaVerified = false;
        console.error('[Schema Bootstrap] Failed ensuring prova_tentativas schema:', {
          code: err?.code,
          message: err?.message || String(err),
          detail: err?.detail,
        });
        throw err;
      }
    })();
  }

  return provaTentativasSchemaPromise;
}

function isConnectionError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  const code = String(err.code || '').toUpperCase();
  return (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ENETUNREACH' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENOTFOUND' ||
    code === '28P01' ||
    code === '28000' ||
    code === '08001' ||
    code === '08006' ||
    code === '08003' ||
    code === '08004' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === 'CONNECTION_TIMEOUT' ||
    msg.includes('connection timeout') ||
    msg.includes('timeout') ||
    msg.includes('connection terminated') ||
    msg.includes('connection refused') ||
    msg.includes('connection closed') ||
    msg.includes('could not connect') ||
    msg.includes('client has encountered a connection error') ||
    msg.includes('database_url is not configured') ||
    msg.includes('database is currently unreachable')
  );
}

export async function ensureTablesCreated(pool: InstanceType<typeof Pool>, force = false) {
  if (force) {
    isSchemaVerified = false;
    provasSchemaVerified = false;
    provasSchemaPromise = null;
  } else if (isSchemaVerified) {
    return;
  }

  // Lightweight connection verification before running any DDL
  try {
    const ping = await pool.query('SELECT 1 as ping;');
    if (!ping.rows?.length) {
      throw new Error('Database ping failed');
    }
  } catch (pingErr: any) {
    console.error('[Schema Bootstrap] Database connection unreachable, aborting DDL:', pingErr?.message || pingErr);
    throw pingErr;
  }

  const ddlStatements = [
    `CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT,
      cpf TEXT,
      email TEXT,
      name TEXT,
      tipo TEXT DEFAULT 'aluno',
      perfil_label TEXT,
      foto_perfil TEXT,
      status TEXT DEFAULT 'ativo',
      raw_user JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS uid TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS cpf TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS tipo TEXT DEFAULT 'aluno';`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS perfil_label TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS foto_perfil TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ativo';`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS raw_user JSONB;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();`,

    `CREATE TABLE IF NOT EXISTS alunos (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      nome TEXT NOT NULL,
      cpf TEXT,
      rg TEXT,
      email TEXT,
      telefone TEXT,
      data_nascimento TEXT,
      faixa TEXT,
      graus INTEGER DEFAULT 0,
      status TEXT DEFAULT 'ativo',
      academias TEXT,
      professor_responsavel TEXT,
      foto_perfil TEXT,
      raw_student JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE UNIQUE INDEX IF NOT EXISTS idx_alunos_cpf_unique ON alunos (cpf) WHERE cpf IS NOT NULL AND cpf != '' AND cpf NOT LIKE 'INF-%' AND cpf NOT LIKE 'IIP-%';`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_cpf_unique ON users (cpf) WHERE cpf IS NOT NULL AND cpf != '' AND cpf NOT LIKE 'INF-%' AND cpf NOT LIKE 'IIP-%';`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users (LOWER(email)) WHERE email IS NOT NULL AND email != '' AND email NOT LIKE '%@arena.com';`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_alunos_email_unique ON alunos (LOWER(email)) WHERE email IS NOT NULL AND email != '' AND email NOT LIKE '%@arena.com';`,

    `CREATE TABLE IF NOT EXISTS professores (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      nome TEXT NOT NULL,
      email TEXT,
      telefone TEXT,
      faixa TEXT,
      grau INTEGER DEFAULT 0,
      bio TEXT,
      foto_perfil TEXT,
      raw_professor JSONB,
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS turmas (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      modulo TEXT,
      horario TEXT,
      dias TEXT,
      professor TEXT,
      professor_id TEXT,
      instrutor_id TEXT,
      instrutor_nome TEXT,
      status TEXT DEFAULT 'ativa',
      raw_turma JSONB,
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS usuario_turmas (
      id SERIAL PRIMARY KEY,
      usuario_id TEXT NOT NULL,
      turma_id TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_turmas_unique ON usuario_turmas (usuario_id, turma_id);`,

    `CREATE TABLE IF NOT EXISTS turma_professores (
      id SERIAL PRIMARY KEY,
      turma_id TEXT NOT NULL,
      professor_id TEXT NOT NULL,
      cargo TEXT DEFAULT 'professor',
      is_principal BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_turma_professores_unique ON turma_professores (turma_id, professor_id);`,

    `CREATE TABLE IF NOT EXISTS training_schedules (
      id TEXT PRIMARY KEY,
      turma_id TEXT,
      dia_semana TEXT,
      horario_inicio TEXT,
      horario_fim TEXT,
      disciplina TEXT,
      professor TEXT,
      professor_id TEXT,
      instrutor_id TEXT,
      instrutor_nome TEXT,
      raw_schedule JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS aulas_experimentais (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      email TEXT,
      telefone TEXT,
      turma_id TEXT,
      data TEXT,
      status TEXT DEFAULT 'pendente',
      observacoes TEXT,
      raw_aula JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS checkins (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      aluno_id TEXT,
      turma_id TEXT,
      professor_id TEXT,
      data_hora TEXT NOT NULL,
      status TEXT NOT NULL,
      tipo_checkin TEXT,
      justificativa TEXT,
      raw_checkin JSONB,
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS justificativas_faltas (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      data_falta TEXT,
      motivo TEXT,
      status TEXT DEFAULT 'pendente',
      foto_comprovante TEXT,
      raw_justificativa JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS justificativas_faltas_professor (
      id TEXT PRIMARY KEY,
      professor_id TEXT,
      professor_nome TEXT,
      cargo TEXT,
      turma TEXT,
      horario TEXT,
      data_falta TEXT,
      motivo TEXT,
      status TEXT DEFAULT 'pendente',
      raw_justificativa JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS carteirinhas (
      id TEXT PRIMARY KEY,
      credential_id TEXT NOT NULL UNIQUE,
      auth_code TEXT NOT NULL UNIQUE,
      entity_type TEXT DEFAULT 'user',
      entity_id TEXT,
      user_id TEXT NOT NULL,
      user_nome TEXT NOT NULL,
      user_tipo TEXT,
      foto_perfil TEXT,
      status TEXT DEFAULT 'ativo',
      validade TEXT,
      registro TEXT,
      qr_token TEXT,
      raw_carteirinha JSONB,
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `ALTER TABLE carteirinhas ADD COLUMN IF NOT EXISTS entity_type TEXT DEFAULT 'user';`,
    `ALTER TABLE carteirinhas ADD COLUMN IF NOT EXISTS entity_id TEXT;`,

    `CREATE TABLE IF NOT EXISTS carteirinha_logs (
      id TEXT PRIMARY KEY,
      credential_id TEXT,
      user_id TEXT,
      user_nome TEXT,
      data_hora TEXT,
      metodo TEXT,
      resultado TEXT,
      raw_log JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS certificados (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      user_nome TEXT,
      curso TEXT,
      data_emissao TEXT,
      codigo_validacao TEXT,
      status TEXT,
      raw_certificado JSONB
    );`,

    PROVAS_ENVIADAS_DDL_STATEMENTS[0],

    `CREATE TABLE IF NOT EXISTS contratos_oficiais (
      id TEXT PRIMARY KEY,
      titulo TEXT,
      versao TEXT,
      ativo BOOLEAN DEFAULT TRUE,
      raw_contrato JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS contrato_aceites (
      id TEXT PRIMARY KEY,
      contrato_id TEXT,
      user_id TEXT,
      data_aceite TEXT,
      raw_aceite JSONB,
      versao TEXT,
      hash_documento TEXT,
      subject_user_id TEXT,
      actor_user_id TEXT,
      legal_representative_user_id TEXT,
      representante_relacao TEXT,
      idempotency_key TEXT,
      ip_address TEXT,
      user_agent TEXT,
      origem TEXT,
      status TEXT DEFAULT 'valido',
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS digital_contracts (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      doc_type TEXT,
      raw_doc JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS user_digital_documents (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      doc_type TEXT,
      raw_doc JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS student_documents (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      aluno_nome TEXT,
      aluno_cpf TEXT,
      titulo TEXT,
      tipo_documento TEXT,
      categoria TEXT,
      status TEXT DEFAULT 'pendente',
      arquivo_url TEXT,
      nome_arquivo TEXT,
      tamanho_bytes INTEGER,
      data_upload TEXT,
      data_validade TEXT,
      observacoes TEXT,
      obrigatorio BOOLEAN DEFAULT FALSE,
      criado_por TEXT,
      aprovado_por TEXT,
      data_aprovacao TEXT,
      motivo_rejeicao TEXT,
      versao INTEGER DEFAULT 1,
      hash_sha256 TEXT,
      historico JSONB,
      raw_document JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS student_document_files (
      file_key TEXT PRIMARY KEY,
      file_name TEXT,
      mime_type TEXT,
      file_size INTEGER,
      hash_sha256 TEXT,
      data_base64 TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS notificacoes (
      id TEXT PRIMARY KEY,
      texto TEXT,
      data TEXT,
      para TEXT,
      de TEXT,
      created_by_id TEXT,
      autor_id TEXT,
      autor_nome TEXT,
      autor_email TEXT,
      autor_tipo TEXT,
      lida BOOLEAN DEFAULT FALSE,
      arquivada BOOLEAN DEFAULT FALSE,
      categoria TEXT,
      prioridade TEXT,
      status TEXT,
      agendada_para TEXT,
      raw_notificacao JSONB
    );`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS created_by_id TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS autor_id TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS autor_nome TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS autor_email TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS autor_tipo TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS arquivada BOOLEAN DEFAULT FALSE;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS categoria TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS prioridade TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS status TEXT;`,
    `ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS agendada_para TEXT;`,

    `CREATE TABLE IF NOT EXISTS publicidades (
      id TEXT PRIMARY KEY,
      titulo TEXT,
      imagem_url TEXT,
      link_url TEXT,
      posicao TEXT DEFAULT 'topo',
      ordem INTEGER DEFAULT 0,
      ativo BOOLEAN DEFAULT TRUE,
      raw_publicidade JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS noticias (
      id TEXT PRIMARY KEY,
      titulo TEXT,
      resumo TEXT,
      conteudo TEXT,
      imagem_url TEXT,
      data TEXT,
      raw_noticia JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      titulo TEXT,
      descricao TEXT,
      video_url TEXT,
      thumb_url TEXT,
      categoria TEXT,
      raw_video JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS live_streams (
      id TEXT PRIMARY KEY,
      titulo TEXT,
      descricao TEXT,
      stream_url TEXT,
      status TEXT,
      raw_live JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS campeonatos (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      data TEXT,
      local TEXT,
      status TEXT,
      banner_url TEXT,
      raw_campeonato JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS campeonato_inscricoes (
      id TEXT PRIMARY KEY,
      campeonato_id TEXT,
      atleta_id TEXT,
      atleta_nome TEXT,
      cpf TEXT,
      categoria TEXT,
      status_pagamento TEXT,
      raw_inscricao JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      acao TEXT,
      detalhe TEXT,
      raw_log JSONB,
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS health_records (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      tipo TEXT,
      raw_record JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS anti_evasion_alerts (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      nivel_risco TEXT,
      raw_alert JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS timeline_events (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      tipo TEXT,
      raw_event JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS teacher_ai_analyses (
      id TEXT PRIMARY KEY,
      professor_id TEXT,
      aluno_id TEXT,
      raw_analysis JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS student_goals (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      raw_goal JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS student_achievements (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      raw_achievement JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS crm_interactions (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      aluno_id TEXT,
      raw_interaction JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS backup_records (
      id TEXT PRIMARY KEY,
      raw_backup JSONB
    );`,

    `CREATE TABLE IF NOT EXISTS system_configs (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS calendar_events (
      id SERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      google_event_id TEXT UNIQUE,
      title TEXT NOT NULL,
      description TEXT,
      start_time TIMESTAMP NOT NULL,
      end_time TIMESTAMP NOT NULL,
      location TEXT,
      synced_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS contacts (
      id SERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      google_contact_id TEXT UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT,
      phone_number TEXT,
      relationship TEXT,
      notes TEXT,
      synced_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS evaluation_cycles (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      descricao TEXT,
      semestre TEXT,
      data_inicio TEXT,
      data_fim TEXT,
      status TEXT DEFAULT 'ativo',
      encerrado BOOLEAN DEFAULT FALSE,
      criado_por TEXT,
      raw_cycle JSONB,
      created_at TEXT,
      updated_at TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS student_evaluations (
      id TEXT PRIMARY KEY,
      aluno_id TEXT,
      ciclo_id TEXT,
      professor_id TEXT,
      professor_nome TEXT,
      notas JSONB,
      media_final TEXT,
      frequencia_percent TEXT,
      nota_teorica TEXT,
      nota_tecnica TEXT,
      nota_postura TEXT,
      status TEXT,
      aprovado BOOLEAN DEFAULT FALSE,
      observacoes TEXT,
      data_avaliacao TEXT,
      raw_evaluation JSONB,
      created_at TEXT,
      updated_at TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS evaluation_settings (
      id TEXT PRIMARY KEY,
      nota_minima TEXT,
      frequencia_minima TEXT,
      criterios JSONB,
      pesos JSONB,
      raw_settings JSONB,
      updated_at TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS mensalidades_alunos (
      id TEXT PRIMARY KEY,
      aluno_id TEXT NOT NULL,
      aluno_nome TEXT,
      valor REAL,
      valor_original REAL,
      desconto REAL,
      competencia TEXT,
      data_vencimento TEXT,
      data_pagamento TEXT,
      status TEXT DEFAULT 'Pendente',
      metodo_pagamento TEXT,
      transaction_id TEXT,
      pix_txid TEXT,
      observacao TEXT,
      raw_mensalidade JSONB,
      created_at TEXT,
      updated_at TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS presencas (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      uid TEXT,
      aluno_id TEXT,
      nome TEXT NOT NULL,
      tipo TEXT NOT NULL,
      cpf TEXT,
      carteirinha_code TEXT,
      data TEXT NOT NULL,
      horario TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      origem TEXT DEFAULT 'leitor',
      status TEXT DEFAULT 'confirmada',
      faixa_cargo TEXT,
      turma TEXT,
      raw_presenca JSONB,
      created_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_presencas_cpf ON presencas(cpf);`,
    `CREATE TABLE IF NOT EXISTS gratificacoes_recompensas (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      descricao TEXT NOT NULL,
      nivel_requerido INTEGER DEFAULT 1,
      xp_requerido INTEGER DEFAULT 0,
      categoria TEXT DEFAULT 'reconhecimento',
      icone TEXT DEFAULT '🎁',
      badge TEXT DEFAULT '',
      valor_estimado TEXT,
      regras_resgate TEXT,
      limite_estoque INTEGER,
      ativo BOOLEAN DEFAULT TRUE,
      ordem INTEGER DEFAULT 0,
      raw_reward JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_gratificacoes_ordem ON gratificacoes_recompensas(ordem, nivel_requerido);`,
    `CREATE TABLE IF NOT EXISTS resgates_recompensas (
      id TEXT PRIMARY KEY,
      recompensa_id TEXT NOT NULL,
      recompensa_titulo TEXT,
      aluno_id TEXT NOT NULL,
      aluno_nome TEXT,
      aluno_cpf TEXT,
      data_solicitacao TEXT NOT NULL,
      data_atendimento TEXT,
      status TEXT DEFAULT 'solicitado',
      observacoes TEXT,
      atendido_por TEXT,
      raw_resgate JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_resgates_aluno ON resgates_recompensas(aluno_id);`,
    `CREATE TABLE IF NOT EXISTS metas_alunos (
      id TEXT PRIMARY KEY,
      aluno_id TEXT NOT NULL,
      aluno_nome TEXT,
      titulo TEXT NOT NULL,
      descricao TEXT,
      tipo TEXT DEFAULT 'semanal',
      meta_alvo INTEGER DEFAULT 1,
      progresso_atual INTEGER DEFAULT 0,
      unidade TEXT DEFAULT 'treinos',
      data_inicio TEXT,
      data_limite TEXT,
      data_conclusao TEXT,
      status TEXT DEFAULT 'em_andamento',
      recompensa_xp INTEGER DEFAULT 100,
      automatica BOOLEAN DEFAULT FALSE,
      criado_por TEXT,
      raw_goal JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_metas_aluno ON metas_alunos(aluno_id);`,
    `CREATE TABLE IF NOT EXISTS conquistas_alunos (
      id TEXT PRIMARY KEY,
      aluno_id TEXT NOT NULL,
      aluno_nome TEXT,
      conquista_id TEXT NOT NULL,
      titulo TEXT NOT NULL,
      descricao TEXT,
      categoria TEXT NOT NULL DEFAULT 'frequencia',
      icone TEXT DEFAULT 'award',
      raridade TEXT DEFAULT 'comum',
      badge_cor TEXT DEFAULT 'blue',
      progresso_atual INTEGER DEFAULT 0,
      progresso_total INTEGER DEFAULT 1,
      status TEXT DEFAULT 'bloqueada',
      desbloqueado BOOLEAN DEFAULT FALSE,
      recompensa_xp INTEGER DEFAULT 100,
      pontos_xp INTEGER DEFAULT 100,
      data_desbloqueio TEXT,
      origem TEXT DEFAULT 'automatica',
      automatica BOOLEAN DEFAULT TRUE,
      transacao_ledger_id INTEGER,
      ultimo_estorno_ledger_id INTEGER,
      revogada BOOLEAN DEFAULT FALSE,
      revogado_em TIMESTAMP,
      revogado_por TEXT,
      motivo_revogacao TEXT,
      raw_achievement JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_conquistas_aluno ON conquistas_alunos(aluno_id);`,
    `CREATE INDEX IF NOT EXISTS idx_conquistas_aluno_cid ON conquistas_alunos(aluno_id, conquista_id);`,
    `CREATE TABLE IF NOT EXISTS aulas_canceladas (
      id TEXT PRIMARY KEY,
      turma_id TEXT NOT NULL,
      turma_nome TEXT,
      data TEXT NOT NULL,
      horario TEXT,
      motivo TEXT NOT NULL,
      cancelado_por_id TEXT,
      cancelado_por_nome TEXT,
      cancelado_por_tipo TEXT DEFAULT 'professor',
      status TEXT DEFAULT 'cancelada',
      revertido_em TEXT,
      revertido_por_id TEXT,
      revertido_por_nome TEXT,
      raw_aula_cancelada JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_aulas_canceladas_turma_data ON aulas_canceladas(turma_id, data);`,
    `CREATE INDEX IF NOT EXISTS idx_aulas_canceladas_data ON aulas_canceladas(data);`,

    `CREATE TABLE IF NOT EXISTS checkin_locations (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      raio_metros INTEGER NOT NULL DEFAULT 100,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_checkin_locations_ativo ON checkin_locations(ativo);`,

    `CREATE TABLE IF NOT EXISTS historico_medalhas (
      id SERIAL PRIMARY KEY,
      aluno_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      evento TEXT NOT NULL,
      pontos_xp INTEGER NOT NULL,
      concedido_por TEXT,
      data_concessao TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_historico_medalhas_aluno ON historico_medalhas(aluno_id);`,

    `CREATE TABLE IF NOT EXISTS xp_ledger (
      id SERIAL PRIMARY KEY,
      aluno_id TEXT NOT NULL,
      tipo_evento TEXT NOT NULL,
      categoria TEXT NOT NULL,
      delta_xp INTEGER NOT NULL,
      natureza TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      referencia_tipo TEXT,
      referencia_id TEXT,
      transacao_origem_id INTEGER,
      descricao TEXT NOT NULL,
      autor_id TEXT,
      autor_nome TEXT,
      motivo TEXT,
      metadata JSONB,
      created_at TIMESTAMP DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_xp_ledger_aluno ON xp_ledger(aluno_id);`,
    `CREATE INDEX IF NOT EXISTS idx_xp_ledger_tipo_evento ON xp_ledger(tipo_evento);`,
    `CREATE INDEX IF NOT EXISTS idx_xp_ledger_natureza ON xp_ledger(natureza);`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_xp_ledger_idempotency ON xp_ledger(idempotency_key);`,
    `CREATE INDEX IF NOT EXISTS idx_xp_ledger_created_at ON xp_ledger(created_at);`,

    `ALTER TABLE gratificacoes_recompensas ADD COLUMN IF NOT EXISTS estoque_total INTEGER;`,
    `ALTER TABLE gratificacoes_recompensas ADD COLUMN IF NOT EXISTS estoque_reservado INTEGER DEFAULT 0;`,
    `ALTER TABLE gratificacoes_recompensas ADD COLUMN IF NOT EXISTS estoque_disponivel INTEGER;`,
    `ALTER TABLE gratificacoes_recompensas ADD COLUMN IF NOT EXISTS regra_tipo TEXT DEFAULT 'AND';`,

    `ALTER TABLE resgates_recompensas ADD COLUMN IF NOT EXISTS xp_debitado INTEGER DEFAULT 0;`,
    `ALTER TABLE resgates_recompensas ADD COLUMN IF NOT EXISTS motivo TEXT;`,
    `ALTER TABLE resgates_recompensas ADD COLUMN IF NOT EXISTS transacao_ledger_id INTEGER;`,

    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS ciclo_periodo TEXT;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS meta_template_id TEXT;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS criterio TEXT DEFAULT 'treinos';`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS transacao_ledger_id INTEGER;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS ultimo_estorno_ledger_id INTEGER;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS arquivada BOOLEAN DEFAULT FALSE;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS progresso_antes_conclusao INTEGER;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS revogado_em TIMESTAMP;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS revogado_por TEXT;`,
    `ALTER TABLE metas_alunos ADD COLUMN IF NOT EXISTS motivo_revogacao TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_metas_aluno_ciclo ON metas_alunos(aluno_id, ciclo_periodo);`,
    `ALTER TABLE historico_medalhas ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ativa';`,
    `ALTER TABLE historico_medalhas ADD COLUMN IF NOT EXISTS revogado_em TIMESTAMP;`,
    `ALTER TABLE historico_medalhas ADD COLUMN IF NOT EXISTS revogado_por TEXT;`,
    `ALTER TABLE historico_medalhas ADD COLUMN IF NOT EXISTS motivo_revogacao TEXT;`,
    `ALTER TABLE historico_medalhas ADD COLUMN IF NOT EXISTS transacao_ledger_id INTEGER;`,
    `ALTER TABLE turmas ADD COLUMN IF NOT EXISTS professor_id TEXT;`,
    `ALTER TABLE turmas ADD COLUMN IF NOT EXISTS instrutor_id TEXT;`,
    `ALTER TABLE turmas ADD COLUMN IF NOT EXISTS instrutor_nome TEXT;`,
    `ALTER TABLE training_schedules ADD COLUMN IF NOT EXISTS professor_id TEXT;`,
    `ALTER TABLE training_schedules ADD COLUMN IF NOT EXISTS instrutor_id TEXT;`,
    `ALTER TABLE training_schedules ADD COLUMN IF NOT EXISTS instrutor_nome TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS versao TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS hash_documento TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS subject_user_id TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS actor_user_id TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS legal_representative_user_id TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS representante_relacao TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS ip_address TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS user_agent TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS origem TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'valido';`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS idempotency_key TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS subject_type TEXT DEFAULT 'user';`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS campeonato_admin_id TEXT;`,
    `ALTER TABLE contrato_aceites ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();`,
    `CREATE INDEX IF NOT EXISTS idx_contrato_aceites_subject ON contrato_aceites(subject_user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_contrato_aceites_camp_admin ON contrato_aceites(campeonato_admin_id);`,
    `CREATE INDEX IF NOT EXISTS idx_contrato_aceites_doc_versao ON contrato_aceites(contrato_id, versao);`,
    `CREATE INDEX IF NOT EXISTS idx_contrato_aceites_hash ON contrato_aceites(hash_documento);`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_contrato_aceites_idempotency ON contrato_aceites(idempotency_key) WHERE idempotency_key IS NOT NULL AND idempotency_key != '';`,
    `CREATE INDEX IF NOT EXISTS idx_student_doc_files_hash ON student_document_files(hash_sha256);`,

    // [ACBJJ OFICIAL] TABELAS E COLUNAS DO NOVO ECOSSISTEMA DE ADMINISTRADORES DE CAMPEONATOS
    `ALTER TABLE campeonatos ADD COLUMN IF NOT EXISTS campeonato_admin_id TEXT;`,
    `ALTER TABLE campeonatos ADD COLUMN IF NOT EXISTS criado_por_admin_geral BOOLEAN DEFAULT false;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_provider TEXT;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS provider_payment_id TEXT;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS external_reference TEXT;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS pix_txid TEXT;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS valor_base REAL;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS valor_tarifa REAL;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS valor_total REAL;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS paid_at TIMESTAMP;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_intent_method TEXT;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_started_at TIMESTAMP;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_expires_at TIMESTAMP;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_attempt_count INTEGER DEFAULT 0;`,
    `ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_last_expired_at TIMESTAMP;`,

    `CREATE TABLE IF NOT EXISTS campeonato_admins (
      id TEXT PRIMARY KEY,
      cpf TEXT NOT NULL UNIQUE,
      nome TEXT NOT NULL,
      email TEXT NOT NULL,
      telefone TEXT,
      data_nascimento TEXT,
      projeto_nome TEXT,
      senha_hash TEXT NOT NULL,
      senha_salt TEXT,
      status TEXT DEFAULT 'pendente',
      limite_campeonatos INTEGER DEFAULT 1,
      token TEXT,
      motivo_rejeicao TEXT,
      motivo_bloqueio TEXT,
      reset_status TEXT DEFAULT 'nenhum',
      reset_token TEXT,
      reset_token_expires_at TIMESTAMP,
      aprovado_por TEXT,
      aprovado_em TIMESTAMP,
      raw_admin JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS cpf TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS nome TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS email TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS telefone TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS data_nascimento TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS projeto_nome TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS senha_hash TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS senha_salt TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pendente';`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS limite_campeonatos INTEGER DEFAULT 1;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS token TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS motivo_rejeicao TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS motivo_bloqueio TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS reset_status TEXT DEFAULT 'nenhum';`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS reset_token TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMP;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS senha_hash_pendente TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS senha_salt_pendente TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS reset_solicitado_em TIMESTAMP;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS aprovado_por TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS aprovado_em TIMESTAMP;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS raw_admin JSONB;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS pix_key TEXT;`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();`,
    `ALTER TABLE campeonato_admins ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();`,

    `CREATE TABLE IF NOT EXISTS campeonato_cupons (
      id TEXT PRIMARY KEY,
      campeonato_admin_id TEXT,
      campeonato_id TEXT,
      code TEXT NOT NULL,
      discount INTEGER NOT NULL,
      active BOOLEAN DEFAULT true,
      raw_cupom JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS campeonato_admin_id TEXT;`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS campeonato_id TEXT;`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS code TEXT;`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS discount INTEGER;`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true;`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS raw_cupom JSONB;`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();`,
    `ALTER TABLE campeonato_cupons ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();`,

    `CREATE TABLE IF NOT EXISTS campeonato_modalidades (
      id TEXT PRIMARY KEY,
      campeonato_admin_id TEXT,
      campeonato_id TEXT,
      nome TEXT NOT NULL,
      ativa BOOLEAN DEFAULT true,
      raw_modalidade JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,
    `ALTER TABLE campeonato_modalidades ADD COLUMN IF NOT EXISTS campeonato_admin_id TEXT;`,
    `ALTER TABLE campeonato_modalidades ADD COLUMN IF NOT EXISTS campeonato_id TEXT;`,
    `ALTER TABLE campeonato_modalidades ADD COLUMN IF NOT EXISTS nome TEXT;`,
    `ALTER TABLE campeonato_modalidades ADD COLUMN IF NOT EXISTS ativa BOOLEAN DEFAULT true;`,
    `ALTER TABLE campeonato_modalidades ADD COLUMN IF NOT EXISTS raw_modalidade JSONB;`,
    `ALTER TABLE campeonato_modalidades ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();`,
    `ALTER TABLE campeonato_modalidades ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();`,

    `CREATE TABLE IF NOT EXISTS campeonato_admin_logs (
      id SERIAL PRIMARY KEY,
      admin_id TEXT,
      admin_nome TEXT,
      acao TEXT NOT NULL,
      alvo_tipo TEXT,
      alvo_id TEXT,
      detalhe TEXT,
      ip TEXT,
      user_agent TEXT,
      raw_log JSONB,
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE INDEX IF NOT EXISTS idx_campeonatos_admin_id ON campeonatos(campeonato_admin_id);`,
    `CREATE INDEX IF NOT EXISTS idx_campeonato_admins_cpf ON campeonato_admins(cpf);`,
    `CREATE INDEX IF NOT EXISTS idx_campeonato_admins_status ON campeonato_admins(status);`,
    `CREATE INDEX IF NOT EXISTS idx_campeonato_cupons_admin_champ ON campeonato_cupons(campeonato_admin_id, campeonato_id);`,
    `CREATE INDEX IF NOT EXISTS idx_campeonato_modalidades_admin_champ ON campeonato_modalidades(campeonato_admin_id, campeonato_id);`,
    `CREATE INDEX IF NOT EXISTS idx_campeonato_admin_logs_admin_id ON campeonato_admin_logs(admin_id);`,

    // [ACBJJ OFICIAL] TABELAS E COLUNAS DE AULAS EXPERIMENTAIS & CARTEIRINHAS CORINGA (ISOLAMENTO TOTAL)
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS cpf TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS turma_nome TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS horario TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS carteirinha_coringa_id TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS carteirinha_coringa_codigo TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS is_menor BOOLEAN DEFAULT false;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS responsavel_nome TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS responsavel_cpf TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS responsavel_telefone TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS compareceu BOOLEAN DEFAULT false;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS checkin_em TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS checkin_origem TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS cancelado_em TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS motivo_cancelamento TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS revertido_em TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS revertido_por TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS arquivado_em TEXT;`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();`,
    `ALTER TABLE aulas_experimentais ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();`,

    `CREATE TABLE IF NOT EXISTS carteirinhas_coringa (
      id TEXT PRIMARY KEY,
      numero INTEGER NOT NULL,
      codigo TEXT NOT NULL,
      auth_code TEXT NOT NULL UNIQUE,
      credential_id TEXT NOT NULL UNIQUE,
      qr_payload TEXT NOT NULL,
      barcode_payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'disponivel',
      current_aula_id TEXT,
      current_cpf TEXT,
      current_nome TEXT,
      current_turma_nome TEXT,
      current_horario TEXT,
      vinculado_em TIMESTAMP,
      expira_em TEXT,
      raw_coringa JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS aulas_experimentais_competidores (
      cpf TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      whatsapp TEXT,
      email TEXT,
      is_menor BOOLEAN DEFAULT false,
      responsavel_nome TEXT,
      responsavel_cpf TEXT,
      responsavel_telefone TEXT,
      total_presencas INTEGER DEFAULT 0,
      faltas_consecutivas INTEGER DEFAULT 0,
      status TEXT DEFAULT 'ativo',
      banido_em TIMESTAMP,
      motivo_banimento TEXT,
      desbanido_em TIMESTAMP,
      desbanido_por TEXT,
      arquivado_em TIMESTAMP,
      datas_presenca JSONB DEFAULT '[]'::jsonb,
      raw_competidor JSONB,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE TABLE IF NOT EXISTS aulas_experimentais_atendimentos (
      id TEXT PRIMARY KEY,
      cpf TEXT NOT NULL,
      aula_id TEXT,
      nome TEXT NOT NULL,
      data_aula TEXT NOT NULL,
      horario TEXT,
      turma_nome TEXT,
      carteirinha_coringa_id TEXT,
      status TEXT NOT NULL,
      checkin_em TEXT NOT NULL,
      origem TEXT DEFAULT 'terminal_coringa',
      created_at TIMESTAMP DEFAULT NOW()
    );`,

    `CREATE INDEX IF NOT EXISTS idx_carteirinhas_coringa_status ON carteirinhas_coringa(status);`,
    `CREATE INDEX IF NOT EXISTS idx_carteirinhas_coringa_auth ON carteirinhas_coringa(auth_code);`,
    `CREATE INDEX IF NOT EXISTS idx_carteirinhas_coringa_cred ON carteirinhas_coringa(credential_id);`,
    `CREATE INDEX IF NOT EXISTS idx_carteirinhas_coringa_barcode ON carteirinhas_coringa(barcode_payload);`,
    `CREATE INDEX IF NOT EXISTS idx_aulas_exp_cpf ON aulas_experimentais(cpf);`,
    `CREATE INDEX IF NOT EXISTS idx_aulas_exp_status ON aulas_experimentais(status);`,
    `CREATE INDEX IF NOT EXISTS idx_aulas_exp_coringa ON aulas_experimentais(carteirinha_coringa_id);`,
    `CREATE INDEX IF NOT EXISTS idx_aulas_exp_atendimentos_cpf ON aulas_experimentais_atendimentos(cpf);`,

    // SEED DAS 5 CARTEIRINHAS CORINGA (01 A 05 COM NOMENCLATURA ACBJJ-01 A ACBJJ-05)
    `INSERT INTO carteirinhas_coringa (id, numero, codigo, auth_code, credential_id, qr_payload, barcode_payload, status)
     VALUES
       ('coringa_01', 1, 'ACBJJ-01', 'ACBJJ-01-AUTH', 'CRED-ACBJJ-01', 'https://arenadocompetidor.com.br/verify/coringa/01', 'ACBJJCORINGA01', 'disponivel'),
       ('coringa_02', 2, 'ACBJJ-02', 'ACBJJ-02-AUTH', 'CRED-ACBJJ-02', 'https://arenadocompetidor.com.br/verify/coringa/02', 'ACBJJCORINGA02', 'disponivel'),
       ('coringa_03', 3, 'ACBJJ-03', 'ACBJJ-03-AUTH', 'CRED-ACBJJ-03', 'https://arenadocompetidor.com.br/verify/coringa/03', 'ACBJJCORINGA03', 'disponivel'),
       ('coringa_04', 4, 'ACBJJ-04', 'ACBJJ-04-AUTH', 'CRED-ACBJJ-04', 'https://arenadocompetidor.com.br/verify/coringa/04', 'ACBJJCORINGA04', 'disponivel'),
       ('coringa_05', 5, 'ACBJJ-05', 'ACBJJ-05-AUTH', 'CRED-ACBJJ-05', 'https://arenadocompetidor.com.br/verify/coringa/05', 'ACBJJCORINGA05', 'disponivel')
     ON CONFLICT (id) DO UPDATE SET
       codigo = EXCLUDED.codigo,
       auth_code = EXCLUDED.auth_code,
       credential_id = EXCLUDED.credential_id;`,

    `UPDATE carteirinhas_coringa SET codigo = 'ACBJJ-01', auth_code = 'ACBJJ-01-AUTH', credential_id = 'CRED-ACBJJ-01' WHERE id = 'coringa_01';`,
    `UPDATE carteirinhas_coringa SET codigo = 'ACBJJ-02', auth_code = 'ACBJJ-02-AUTH', credential_id = 'CRED-ACBJJ-02' WHERE id = 'coringa_02';`,
    `UPDATE carteirinhas_coringa SET codigo = 'ACBJJ-03', auth_code = 'ACBJJ-03-AUTH', credential_id = 'CRED-ACBJJ-03' WHERE id = 'coringa_03';`,
    `UPDATE carteirinhas_coringa SET codigo = 'ACBJJ-04', auth_code = 'ACBJJ-04-AUTH', credential_id = 'CRED-ACBJJ-04' WHERE id = 'coringa_04';`,
    `UPDATE carteirinhas_coringa SET codigo = 'ACBJJ-05', auth_code = 'ACBJJ-05-AUTH', credential_id = 'CRED-ACBJJ-05' WHERE id = 'coringa_05';`,

    `DROP INDEX IF EXISTS idx_contrato_aceites_unique_ver;`,

    `DO $$
    DECLARE
      dup RECORD;
      canonical_key TEXT;
    BEGIN
      -- Deduplica arquivos existentes com mesmo hash de forma segura antes da restrição UNIQUE
      FOR dup IN
        SELECT hash_sha256
        FROM student_document_files
        WHERE hash_sha256 IS NOT NULL AND hash_sha256 != ''
        GROUP BY hash_sha256
        HAVING COUNT(*) > 1
      LOOP
        -- Escolhe a chave canônica (registro mais antigo)
        SELECT file_key INTO canonical_key
        FROM student_document_files
        WHERE hash_sha256 = dup.hash_sha256
        ORDER BY created_at ASC, file_key ASC
        LIMIT 1;

        -- Redireciona referências em student_documents para a chave canônica
        UPDATE student_documents
        SET arquivo_url = '/api/cloudsql/documents/file/' || canonical_key
        WHERE arquivo_url IN (
          SELECT '/api/cloudsql/documents/file/' || file_key
          FROM student_document_files
          WHERE hash_sha256 = dup.hash_sha256 AND file_key <> canonical_key
        );

        -- Remove somente as cópias duplicadas secundárias
        DELETE FROM student_document_files
        WHERE hash_sha256 = dup.hash_sha256 AND file_key <> canonical_key;
      END LOOP;

      -- Adiciona restrição UNIQUE em hash_sha256 para evitar corrida de concorrência
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'student_document_files_hash_unique') THEN
        BEGIN
          ALTER TABLE student_document_files ADD CONSTRAINT student_document_files_hash_unique UNIQUE (hash_sha256);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;
    END $$;`,

    `DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_uid_unique') THEN
        BEGIN
          ALTER TABLE users ADD CONSTRAINT users_uid_unique UNIQUE (uid);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alunos_user_id_users_uid_fk') THEN
        BEGIN
          ALTER TABLE alunos ADD CONSTRAINT alunos_user_id_users_uid_fk FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professores_user_id_users_uid_fk') THEN
        BEGIN
          ALTER TABLE professores ADD CONSTRAINT professores_user_id_users_uid_fk FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuario_turmas_usuario_id_users_uid_fk') THEN
        BEGIN
          ALTER TABLE usuario_turmas ADD CONSTRAINT usuario_turmas_usuario_id_users_uid_fk FOREIGN KEY (usuario_id) REFERENCES users(uid) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      -- Auto-cura de integridade referencial em carteirinhas: converter user_id para users.uid
      UPDATE carteirinhas c
      SET user_id = u.uid
      FROM users u
      WHERE c.user_id = u.id::text
        AND u.uid IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.uid = c.user_id);

      UPDATE carteirinhas c
      SET user_id = u.uid
      FROM users u
      WHERE c.entity_type = 'user'
        AND c.entity_id = u.id::text
        AND u.uid IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.uid = c.user_id);

      UPDATE carteirinhas c
      SET user_id = a.user_id
      FROM alunos a
      WHERE c.entity_type = 'student'
        AND (c.user_id = a.id OR c.user_id = ('student-' || a.id) OR c.entity_id = a.id)
        AND a.user_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM users u WHERE u.uid = a.user_id)
        AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.uid = c.user_id);

      UPDATE carteirinhas c
      SET user_id = '1'
      WHERE (c.user_id = '349' OR c.entity_id = '349' OR c.id = 'cart-admin-349' OR c.id = 'user-349')
        AND NOT EXISTS (SELECT 1 FROM users u WHERE u.uid = c.user_id);

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carteirinhas_user_id_users_uid_fk') THEN
        BEGIN
          ALTER TABLE carteirinhas ADD CONSTRAINT carteirinhas_user_id_users_uid_fk FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checkins_aluno_id_alunos_id_fk') THEN
        BEGIN
          ALTER TABLE checkins ADD CONSTRAINT checkins_aluno_id_alunos_id_fk FOREIGN KEY (aluno_id) REFERENCES alunos(id) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'presencas_aluno_id_alunos_id_fk') THEN
        BEGIN
          ALTER TABLE presencas ADD CONSTRAINT presencas_aluno_id_alunos_id_fk FOREIGN KEY (aluno_id) REFERENCES alunos(id) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'justificativas_faltas_aluno_id_alunos_id_fk') THEN
        BEGIN
          ALTER TABLE justificativas_faltas ADD CONSTRAINT justificativas_faltas_aluno_id_alunos_id_fk FOREIGN KEY (aluno_id) REFERENCES alunos(id) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'student_documents_aluno_id_alunos_id_fk') THEN
        BEGIN
          ALTER TABLE student_documents ADD CONSTRAINT student_documents_aluno_id_alunos_id_fk FOREIGN KEY (aluno_id) REFERENCES alunos(id) ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;

      IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'calendar_events_user_id_users_uid_fk') THEN
        ALTER TABLE calendar_events DROP CONSTRAINT calendar_events_user_id_users_uid_fk;
      END IF;
      BEGIN
        ALTER TABLE calendar_events ADD CONSTRAINT calendar_events_user_id_users_uid_fk FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;

      IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contacts_user_id_users_uid_fk') THEN
        ALTER TABLE contacts DROP CONSTRAINT contacts_user_id_users_uid_fk;
      END IF;
      BEGIN
        ALTER TABLE contacts ADD CONSTRAINT contacts_user_id_users_uid_fk FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END $$;`,

    ...PROVAS_ENVIADAS_DDL_STATEMENTS.slice(1),

    `CREATE OR REPLACE FUNCTION protect_master_admin_users_trigger()
    RETURNS TRIGGER AS $$
    BEGIN
      -- 1. DELETE Protection
      IF TG_OP = 'DELETE' THEN
        IF OLD.id = 349 OR OLD.uid = '1' OR LOWER(COALESCE(OLD.email, '')) = 'admin@admin.com' THEN
          RAISE EXCEPTION 'DELETE_BLOCKED: Master Administrator account (id 349, uid 1, admin@admin.com) cannot be deleted.';
        END IF;
        RETURN OLD;
      END IF;

      -- 2. UPDATE Protection
      IF TG_OP = 'UPDATE' THEN
        -- If modifying row 349 or uid 1:
        IF OLD.id = 349 OR OLD.uid = '1' THEN
          NEW.id := 349;
          NEW.uid := '1';
          NEW.tipo := 'admin';
          NEW.name := 'YURI CRUZ';
          NEW.email := 'admin@admin.com';
          NEW.cpf := '00000000000';
          NEW.status := 'ativo';
          NEW.perfil_label := 'Administrador';
          
          IF NEW.raw_user IS NOT NULL THEN
            NEW.raw_user := NEW.raw_user || jsonb_build_object(
              'id', 349,
              'uid', '1',
              'email', 'admin@admin.com',
              'nome', 'YURI CRUZ',
              'name', 'YURI CRUZ',
              'tipo', 'admin',
              'status', 'ativo',
              'aprovado', true,
              'cpf', '00000000000',
              'faixa', 'Faixa Preta',
              'graduacao', 'Faixa Preta',
              'perfilLabel', 'Administrador'
            );
          END IF;
          RETURN NEW;
        END IF;

        -- If another row attempts to hijack id 349 or uid 1 or email admin@admin.com:
        IF (NEW.id = 349 AND OLD.id <> 349) OR (NEW.uid = '1' AND OLD.uid <> '1') OR (LOWER(COALESCE(NEW.email, '')) = 'admin@admin.com' AND LOWER(COALESCE(OLD.email, '')) <> 'admin@admin.com') THEN
          RAISE EXCEPTION 'UPDATE_BLOCKED: ID 349, UID 1, and admin@admin.com are reserved exclusively for the Master Administrator.';
        END IF;
        RETURN NEW;
      END IF;

      -- 3. INSERT Protection
      IF TG_OP = 'INSERT' THEN
        IF (NEW.id = 349 OR NEW.uid = '1' OR LOWER(COALESCE(NEW.email, '')) = 'admin@admin.com') THEN
          IF NEW.tipo <> 'admin' OR (NEW.name <> 'YURI CRUZ' AND NEW.name <> 'Administrador') THEN
            RAISE EXCEPTION 'INSERT_BLOCKED: ID 349 and UID 1 are reserved exclusively for Master Administrator Yuri Cruz.';
          END IF;
        END IF;
        RETURN NEW;
      END IF;

      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;`,

    `DROP TRIGGER IF EXISTS trg_protect_master_admin_users ON users;`,
    `CREATE TRIGGER trg_protect_master_admin_users
    BEFORE INSERT OR UPDATE OR DELETE ON users
    FOR EACH ROW
    EXECUTE FUNCTION protect_master_admin_users_trigger();`,
  ];

  try {
    await pool.query(ddlStatements.join('\n\n'));
    isSchemaVerified = true;
    provasSchemaVerified = true;
  } catch (err: any) {
    if (isConnectionError(err)) {
      console.error('[Schema Bootstrap] Connection failure during batch DDL, aborting:', err?.message || err);
      throw err;
    }
    // If batch execution fails with SQL/DDL error, fallback to sequential execution only if connection is still healthy
    console.warn('[Schema Bootstrap] Batch DDL notice, falling back to sequential statements:', err?.message || String(err));
    let provasStatementFailed = false;
    for (const statement of ddlStatements) {
      try {
        await pool.query(statement);
      } catch (innerErr: any) {
        if (isConnectionError(innerErr)) {
          console.error('[Schema Bootstrap] Connection failure during sequential DDL, aborting:', innerErr?.message || innerErr);
          throw innerErr;
        }
        if (statement.includes('provas_enviadas')) {
          provasStatementFailed = true;
          console.error('[Schema Bootstrap] Critical provas_enviadas DDL statement failed:', {
            code: innerErr?.code,
            message: innerErr?.message || String(innerErr),
          });
        } else {
          console.warn('[Schema Bootstrap] DDL statement notice:', innerErr?.message || String(innerErr));
        }
      }
    }
    if (!provasStatementFailed) {
      provasSchemaVerified = true;
    }
    isSchemaVerified = !provasStatementFailed;
  }
}
