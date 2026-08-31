CREATE TABLE "aulas_canceladas" (
	"id" text PRIMARY KEY NOT NULL,
	"turma_id" text NOT NULL,
	"turma_nome" text,
	"data" text NOT NULL,
	"horario" text,
	"motivo" text NOT NULL,
	"cancelado_por_id" text,
	"cancelado_por_nome" text,
	"cancelado_por_tipo" text DEFAULT 'professor',
	"status" text DEFAULT 'cancelada',
	"revertido_em" text,
	"revertido_por_id" text,
	"revertido_por_nome" text,
	"raw_aula_cancelada" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "evaluation_cycles" (
	"id" text PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"semestre" text,
	"data_inicio" text,
	"data_fim" text,
	"status" text DEFAULT 'ativo',
	"encerrado" boolean DEFAULT false,
	"criado_por" text,
	"raw_cycle" jsonb,
	"created_at" text,
	"updated_at" text
);
--> statement-breakpoint
CREATE TABLE "evaluation_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"nota_minima" text,
	"frequencia_minima" text,
	"criterios" jsonb,
	"pesos" jsonb,
	"raw_settings" jsonb,
	"updated_at" text
);
--> statement-breakpoint
CREATE TABLE "gratificacoes_recompensas" (
	"id" text PRIMARY KEY NOT NULL,
	"titulo" text NOT NULL,
	"descricao" text NOT NULL,
	"nivel_requerido" integer DEFAULT 1,
	"xp_requerido" integer DEFAULT 0,
	"categoria" text DEFAULT 'reconhecimento',
	"icone" text DEFAULT '🎁',
	"badge" text DEFAULT '',
	"valor_estimado" text,
	"regras_resgate" text,
	"limite_estoque" integer,
	"ativo" boolean DEFAULT true,
	"ordem" integer DEFAULT 0,
	"raw_reward" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "justificativas_faltas_professor" (
	"id" text PRIMARY KEY NOT NULL,
	"professor_id" text,
	"professor_nome" text,
	"cargo" text,
	"turma" text,
	"horario" text,
	"data_falta" text,
	"motivo" text,
	"status" text DEFAULT 'pendente',
	"raw_justificativa" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "mensalidades_alunos" (
	"id" text PRIMARY KEY NOT NULL,
	"aluno_id" text NOT NULL,
	"aluno_nome" text,
	"valor" real,
	"valor_original" real,
	"desconto" real,
	"competencia" text,
	"data_vencimento" text,
	"data_pagamento" text,
	"status" text DEFAULT 'Pendente',
	"metodo_pagamento" text,
	"transaction_id" text,
	"pix_txid" text,
	"observacao" text,
	"raw_mensalidade" jsonb,
	"created_at" text,
	"updated_at" text
);
--> statement-breakpoint
CREATE TABLE "metas_alunos" (
	"id" text PRIMARY KEY NOT NULL,
	"aluno_id" text NOT NULL,
	"aluno_nome" text,
	"titulo" text NOT NULL,
	"descricao" text,
	"tipo" text DEFAULT 'semanal',
	"meta_alvo" integer DEFAULT 1,
	"progresso_atual" integer DEFAULT 0,
	"unidade" text DEFAULT 'treinos',
	"data_inicio" text,
	"data_limite" text,
	"data_conclusao" text,
	"status" text DEFAULT 'em_andamento',
	"recompensa_xp" integer DEFAULT 100,
	"automatica" boolean DEFAULT false,
	"criado_por" text,
	"raw_goal" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "presencas" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"uid" text,
	"aluno_id" text,
	"nome" text NOT NULL,
	"tipo" text NOT NULL,
	"cpf" text,
	"carteirinha_code" text,
	"data" text NOT NULL,
	"horario" text NOT NULL,
	"timestamp" text NOT NULL,
	"origem" text DEFAULT 'leitor',
	"status" text DEFAULT 'confirmada',
	"faixa_cargo" text,
	"turma" text,
	"raw_presenca" jsonb,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "resgates_recompensas" (
	"id" text PRIMARY KEY NOT NULL,
	"recompensa_id" text NOT NULL,
	"recompensa_titulo" text,
	"aluno_id" text NOT NULL,
	"aluno_nome" text,
	"aluno_cpf" text,
	"data_solicitacao" text NOT NULL,
	"data_atendimento" text,
	"status" text DEFAULT 'solicitado',
	"observacoes" text,
	"atendido_por" text,
	"raw_resgate" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "student_document_files" (
	"file_key" text PRIMARY KEY NOT NULL,
	"file_name" text,
	"mime_type" text,
	"file_size" integer,
	"hash_sha256" text,
	"data_base64" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "student_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"aluno_id" text,
	"aluno_nome" text,
	"aluno_cpf" text,
	"titulo" text,
	"tipo_documento" text,
	"categoria" text,
	"status" text DEFAULT 'pendente',
	"arquivo_url" text,
	"nome_arquivo" text,
	"tamanho_bytes" integer,
	"data_upload" text,
	"data_validade" text,
	"observacoes" text,
	"obrigatorio" boolean DEFAULT false,
	"criado_por" text,
	"aprovado_por" text,
	"data_aprovacao" text,
	"motivo_rejeicao" text,
	"versao" integer DEFAULT 1,
	"hash_sha256" text,
	"historico" jsonb,
	"raw_document" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "student_evaluations" (
	"id" text PRIMARY KEY NOT NULL,
	"aluno_id" text,
	"ciclo_id" text,
	"professor_id" text,
	"professor_nome" text,
	"notas" jsonb,
	"media_final" text,
	"frequencia_percent" text,
	"nota_teorica" text,
	"nota_tecnica" text,
	"nota_postura" text,
	"status" text,
	"aprovado" boolean DEFAULT false,
	"observacoes" text,
	"data_avaliacao" text,
	"raw_evaluation" jsonb,
	"created_at" text,
	"updated_at" text
);
--> statement-breakpoint
CREATE TABLE "usuario_turmas" (
	"id" serial PRIMARY KEY NOT NULL,
	"usuario_id" text NOT NULL,
	"turma_id" text NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "calendar_events" DROP CONSTRAINT "calendar_events_user_id_users_uid_fk";
--> statement-breakpoint
ALTER TABLE "contacts" DROP CONSTRAINT "contacts_user_id_users_uid_fk";
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "uid" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "carteirinhas" ADD COLUMN "entity_type" text DEFAULT 'user';--> statement-breakpoint
ALTER TABLE "carteirinhas" ADD COLUMN "entity_id" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "created_by_id" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "autor_id" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "autor_nome" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "autor_email" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "autor_tipo" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "arquivada" boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "categoria" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "prioridade" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "agendada_para" text;--> statement-breakpoint
ALTER TABLE "training_schedules" ADD COLUMN "professor_id" text;--> statement-breakpoint
ALTER TABLE "training_schedules" ADD COLUMN "instrutor_id" text;--> statement-breakpoint
ALTER TABLE "training_schedules" ADD COLUMN "instrutor_nome" text;--> statement-breakpoint
ALTER TABLE "turmas" ADD COLUMN "professor_id" text;--> statement-breakpoint
ALTER TABLE "turmas" ADD COLUMN "instrutor_id" text;--> statement-breakpoint
ALTER TABLE "turmas" ADD COLUMN "instrutor_nome" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "cpf" text;--> statement-breakpoint
ALTER TABLE "presencas" ADD CONSTRAINT "presencas_aluno_id_alunos_id_fk" FOREIGN KEY ("aluno_id") REFERENCES "public"."alunos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_documents" ADD CONSTRAINT "student_documents_aluno_id_alunos_id_fk" FOREIGN KEY ("aluno_id") REFERENCES "public"."alunos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario_turmas" ADD CONSTRAINT "usuario_turmas_usuario_id_users_uid_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alunos" ADD CONSTRAINT "alunos_user_id_users_uid_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_user_id_users_uid_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carteirinhas" ADD CONSTRAINT "carteirinhas_user_id_users_uid_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_aluno_id_alunos_id_fk" FOREIGN KEY ("aluno_id") REFERENCES "public"."alunos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_user_id_users_uid_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificativas_faltas" ADD CONSTRAINT "justificativas_faltas_aluno_id_alunos_id_fk" FOREIGN KEY ("aluno_id") REFERENCES "public"."alunos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professores" ADD CONSTRAINT "professores_user_id_users_uid_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;