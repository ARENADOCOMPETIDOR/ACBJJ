/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 4: CAMADA DE CONHECIMENTO OFICIAL (BASE ESTRUTURADA)
 *
 * Mapeamento oficial e controlado das regras funcionais e de negócio da plataforma.
 * TODAS as informações aqui contidas são extraídas das fontes de código executável
 * do sistema e das regras permanentes (AGENTS.md / GEMINI.md).
 */

import type { OfficialKnowledgeEntry } from './types.js';

export const OFFICIAL_KNOWLEDGE_ENTRIES: OfficialKnowledgeEntry[] = [
  // ============================================================================
  // 1. FREQUÊNCIA, PRESENÇA, CHECK-IN E FALTAS JUSTIFICADAS
  // ============================================================================
  {
    topic: 'attendance',
    category: 'attendance',
    title: 'Registro de Presença, Check-in e Justificativas de Ausência',
    sourceFiles: [
      'api/_lib/schema.ts (tabelas: checkins, justificativas_faltas)',
      'AGENTS.md / GEMINI.md (Regras Permanentes 1, 2, 4 e 10)',
      'api/_lib/gamification-ledger-service.ts',
      'api/_lib/db-routes.ts (/justificativas/save, /checkins)',
    ],
    summary:
      'Módulo responsável pela confirmação de treinos de alunos e professores, controle de frequência e homologação de faltas justificadas.',
    workflow: [
      '1. Registro do Check-in: O aluno realiza o check-in através do aplicativo/web (com validação de raio GPS se ativado) ou escaneia seu QR Code no Terminal Físico de Presença (catraca/portaria).',
      '2. Status Inicial: O check-in do aluno entra no sistema com status "pendente" (checkinsPendentes).',
      '3. Homologação da Presença: O Professor responsável pela turma ou um Administrador analisa e aprova a presença (handleAprovarCheckin).',
      '4. Crédito de Gamificação: Ao ser confirmada, a presença credita automaticamente +50 XP no livro-razão (xp_ledger) do aluno.',
      '5. Justificativa de Ausência: Caso o aluno não possa comparecer, submete a justificativa pelo portal informando data e motivo.',
      '6. Persistência Imediata: A justificativa é gravada de imediato na tabela dedicada justificativas_faltas (Regra Permanente 10).',
      '7. Homologação da Falta: O Professor/Admin avalia. Quando aprovada, abona a falta, confere +50 XP no Ledger e, se houver checkin conflitante na mesma data, o checkin é cancelado para evitar duplicidade de presença.',
    ],
    rules: [
      {
        id: 'RULE-ATT-01',
        name: 'Separação Estrita Alunos vs Professores',
        description: 'Fluxos de presença de alunos e professores/instrutores são 100% isolados no banco de dados.',
        source: 'AGENTS.md Regras Permanentes 1 e 2',
        ruleType: 'restriction',
        details: [
          'Alunos são vinculados à tabela alunos e confirmados por professores/admins da turma.',
          'Professores/instrutores são vinculados à tabela users e sua presença de docente é aprovada exclusivamente por administradores no painel de professores.',
          'Nunca confiar em campos de check-in isolados; o sistema sempre valida o tipo real na tabela users.',
        ],
      },
      {
        id: 'RULE-ATT-02',
        name: 'Resolução de Conflitos e Persistência de Justificativas',
        description: 'Justificativas devem ser persistidas de imediato e não podem coexistir com presença confirmada na mesma data.',
        source: 'AGENTS.md Regra Permanente 10',
        ruleType: 'calculation',
        details: [
          'Bloqueio na criação: Se o aluno já tem presença confirmada na data, a criação de justificativa é bloqueada.',
          'Aprovação da justificativa: Ao aprovar, o sistema remove qualquer registro conflitante de presença em checkinsConfirmados, tornando o abono a única fonte de presença do dia.',
          'Pontuação: Cada justificativa aprovada credita +50 XP no Ledger de progressão.',
        ],
      },
      {
        id: 'RULE-ATT-03',
        name: 'Aulas Canceladas',
        description: 'Aulas canceladas pela academia não geram falta nem exigem justificativa do aluno.',
        source: 'AGENTS.md Regra 12',
        ruleType: 'workflow',
        details: [
          'Quando um treino ou horário é cancelado pela administração, a data é excluída da rotina operacional de faltas.',
        ],
      },
      {
        id: 'RULE-ATT-04',
        name: 'Quem Pode Homologar Presença',
        description: 'Autoridade para homologar check-ins e aprovar justificativas.',
        source: 'api/_lib/ai/authorization/matrix.ts',
        ruleType: 'permission',
        details: [
          'Alunos e Instrutores NÃO podem homologar presenças.',
          'Professores podem aprovar presenças de alunos das turmas sob sua responsabilidade.',
          'Administradores possuem permissão global de homologação de presenças de alunos e de professores.',
        ],
      },
    ],
    faq: [
      {
        question: 'Como registrar minha presença no treino?',
        answer:
          'Você pode registrar presença pelo aplicativo acessando o painel de treinos do dia (caso esteja dentro do raio de localização permitido) ou apresentando seu crachá/QR Code no Terminal Físico da academia. O check-in entrará como pendente até ser homologado pelo professor ou administrador.',
      },
      {
        question: 'Como funciona a justificativa de falta?',
        answer:
          'Se você faltar a uma aula, pode submeter uma justificativa pelo sistema informando a data e o motivo. Ela é gravada de imediato para análise. Quando seu professor ou a administração aprovar a justificativa, a falta será abonada e você receberá +50 XP de frequência no ranking.',
      },
      {
        question: 'Posso justificar uma falta em um dia que já fiz check-in?',
        answer:
          'Não. O sistema bloqueia a criação de justificativa para datas em que você já possui presença confirmada, evitando duplicidades de registro.',
      },
    ],
    restrictions: [
      'Alunos não podem aprovar seus próprios check-ins.',
      'Check-ins não podem ser gerados retroativamente sem autorização administrativa.',
      'A ferramenta de homologação de presença via IA (approve_checkin) está desativada por escopo de segurança.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 2. RANKING OFICIAL, PONTUAÇÃO E GAMIFICAÇÃO
  // ============================================================================
  {
    topic: 'ranking',
    category: 'ranking',
    title: 'Cálculo Oficial do Ranking e Sistema de Gamificação',
    sourceFiles: [
      'api/_lib/gamification-ledger-service.ts (calculateOfficialRanking, calculateAlunoBalances, LEVELS_CONFIG)',
      'api/_lib/schema.ts (tabelas: xp_ledger, historico_medalhas)',
      'AGENTS.md / GEMINI.md (Regra Permanente 12)',
    ],
    summary:
      'Regras matemáticas canônicas de cálculo do ranking oficial da academia, pontuações do livro-razão (xp_ledger) e critérios de desempate.',
    workflow: [
      '1. Registro de Eventos: Cada atividade do atleta (treino, falta justificada, medalha, graduação, streak) é registrada no livro-razão imutável (xp_ledger).',
      '2. Cálculo do Saldo: O sistema calcula o "XP de Progressão Válido" (acumulado histórico total) e o "XP Disponível" (saldo debitável para recompensas).',
      '3. Consolidação de Medalhas: As medalhas de competições oficiais são carregadas da tabela historico_medalhas.',
      '4. Ordenação Estrita do Ranking: Os atletas são ordenados aplicando estritamente os 3 critérios oficiais de desempate.',
    ],
    rules: [
      {
        id: 'RULE-RANK-01',
        name: 'Critérios Oficiais de Ordenação e Desempate do Ranking',
        description: 'Ordenação hierárquica oficial executada pelo código do sistema.',
        source: 'api/_lib/gamification-ledger-service.ts (linhas 2136-2141, 2300-2310)',
        ruleType: 'calculation',
        details: [
          '1º Critério: xpProgressaoValido (DESC) - Total de XP acumulado no Ledger.',
          '2º Critério: pontosCompeticao (DESC) - Pontos oficiais de medalhas em campeonatos.',
          '3º Critério: totalTreinos (DESC) - Total de treinos distintos (check-ins confirmados + faltas justificadas aprovadas).',
        ],
      },
      {
        id: 'RULE-RANK-02',
        name: 'Tabela Oficial de Pontuação de XP (Ledger)',
        description: 'Valores exatos de XP creditados por tipo de evento no sistema.',
        source: 'api/_lib/gamification-ledger-service.ts',
        ruleType: 'calculation',
        details: [
          'Check-in Confirmado: +50 XP (categoria frequência).',
          'Falta Justificada Aprovada: +50 XP (categoria frequência).',
          'Medalha de Ouro em Campeonato: +300 XP (ou valor em pontosXP registrado).',
          'Medalha de Prata em Campeonato: +200 XP (ou valor em pontosXP registrado).',
          'Medalha de Bronze em Campeonato: +150 XP (ou valor em pontosXP registrado).',
          'Streak Semanal Bônus (semana com treinos regulares ativos): +25 XP.',
          'Graduação de Faixa: +300 XP.',
          'Promoção de Grau: +150 XP.',
          'Metas e Conquistas: Conforme pontuação específica da meta/conquista.',
        ],
      },
      {
        id: 'RULE-RANK-03',
        name: 'Imunidade do Ranking contra Resgates de Recompensas',
        description: 'Resgate de itens na loja não reduz a pontuação do ranking.',
        source: 'api/_lib/gamification-ledger-service.ts (linhas 268-272, 380)',
        ruleType: 'calculation',
        details: [
          'O resgate de recompensas debita unicamente do "XP Disponível" (xpDisponivel).',
          'O "XP de Progressão Válido" (xpProgressaoValido) NUNCA é reduzido por resgates, garantindo que o histórico e a colocação no ranking permaneçam intactos.',
        ],
      },
      {
        id: 'RULE-RANK-04',
        name: 'Níveis Oficiais da Gamificação (ACBJJ Levels)',
        description: 'Faixas de XP para evolução de nível.',
        source: 'api/_lib/gamification-ledger-service.ts (LEVELS_CONFIG)',
        ruleType: 'calculation',
        details: [
          'Nível 1 - Faixa Branca Iniciante: 0 a 249 XP (🥋)',
          'Nível 2 - Guerreiro Dedicado: 250 a 599 XP (⚡)',
          'Nível 3 - Samurai do Tatame: 600 a 1199 XP (🗡️)',
          'Nível 4 - Guardião da Arte Suave: 1200 a 1999 XP (🛡️)',
          'Nível 5 - Competidor Destemido: 2000 a 3199 XP (🏆)',
          'Nível 6 - Mestre Estrategista: 3200 a 4799 XP (🥋⭐)',
          'Nível 7 - Campeão de Elite: 4800 a 6999 XP (👑)',
          'Nível 8 - Lenda ACBJJ: 7000+ XP (🌟)',
        ],
      },
      {
        id: 'RULE-RANK-05',
        name: 'Unicidade de Métrica e Fonte de Dados',
        description: 'Todos os elementos visuais de ranking devem derivar da mesma lista oficial.',
        source: 'AGENTS.md Regra Permanente 12',
        ruleType: 'restriction',
        details: [
          'O pódio dos 3 primeiros, Top 5, tabela geral e cards de incentivo derivam obrigatoriamente da mesma ordenação oficial.',
          'Nunca utilizar métricas gerais históricas quando o filtro ativo for do mês atual.',
        ],
      },
    ],
    faq: [
      {
        question: 'Como é calculada a pontuação do ranking?',
        answer:
          'A pontuação do ranking é baseada no seu XP de Progressão Válido, acumulado no livro-razão (xp_ledger) através de check-ins (+50 XP), faltas justificadas aprovadas (+50 XP), medalhas em campeonatos (Ouro: 300 XP, Prata: 200 XP, Bronze: 150 XP), graduações de faixa (+300 XP), promoções de grau (+150 XP) e bônus de constância.',
      },
      {
        question: 'Se eu resgatar uma recompensa, eu perco pontos no ranking?',
        answer:
          'Não! Os resgates de recompensas debitam apenas do seu XP Disponível. O seu XP de Progressão Válido (que determina sua colocação no ranking e seu nível na academia) nunca é diminuído por resgates.',
      },
      {
        question: 'Quais são os critérios de desempate no ranking?',
        answer:
          'Caso dois ou mais atletas tenham a mesma pontuação de XP, os critérios oficiais de desempate são: 1º maior pontuação em medalhas/competições; 2º maior número total de treinos cumpridos.',
      },
    ],
    restrictions: [
      'Contas de teste e administradores podem ser excluídos da classificação pública do ranking.',
      'Medalhas revogadas ou check-ins cancelados têm seus pontos estornados no Ledger.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 3. GRADUAÇÃO E HISTÓRICO DE FAIXAS/GRAUS
  // ============================================================================
  {
    topic: 'graduation',
    category: 'graduation',
    title: 'Sistema de Graduação, Faixas, Graus e Carência Técnica',
    sourceFiles: [
      'api/_lib/schema.ts (tabelas: alunos, xp_ledger)',
      'api/_lib/gamification-ledger-service.ts (registerGraduacaoLedger, registerPromocaoGrauLedger)',
      'api/_lib/db-routes.ts (/gamificacao/graduacao, /gamificacao/promocao)',
    ],
    summary:
      'Critérios para progressão de faixa e graus no Jiu-Jitsu, requisitos de frequência e registro de promoções.',
    workflow: [
      '1. Acompanhamento Contínuo: O aluno acumula presenças e tempo de permanência na faixa atual.',
      '2. Requisitos Mínimos: Cada grau e faixa requer um número mínimo de aulas confirmadas e carência temporal mínima.',
      '3. Avaliação Técnica: O Professor responsável analisa a disciplina, evolução técnica e frequência do aluno.',
      '4. Homologação Oficial: Apenas o Professor ou Administrador pode registrar a promoção no sistema.',
      '5. Registro Imutável e XP: A promoção é gravada no histórico do aluno e lança créditos no Ledger (+150 XP para grau e +300 XP para faixa).',
    ],
    rules: [
      {
        id: 'RULE-GRAD-01',
        name: 'Autoridade de Graduação',
        description: 'Apenas professores responsáveis ou administradores podem graduar atletas.',
        source: 'api/_lib/db-routes.ts (rotas exigem requireAdmin ou permissão de professor da turma)',
        ruleType: 'permission',
        details: [
          'Alunos e instrutores não possuem permissão para lançar graus ou trocar faixas.',
          'Toda graduação grava o autorId e autorNome para fins de auditoria.',
        ],
      },
      {
        id: 'RULE-GRAD-02',
        name: 'Influência da Frequência na Graduação',
        description: 'A assiduidade nos treinos é requisito fundamental para elegibilidade a exame de faixa.',
        source: 'src/utils/operationalEligibility.ts e api/_lib/gamification-ledger-service.ts',
        ruleType: 'eligibility',
        details: [
          'A contagem de presenças confirmadas e a regularidade semanal são o principal indicador para a indicação a exame de faixa.',
          'Faltas não justificadas atrasam a contagem de carência de aulas mínimas.',
        ],
      },
      {
        id: 'RULE-GRAD-03',
        name: 'Imutabilidade do Histórico de Graduações',
        description: 'Preservação de registros históricos.',
        source: 'AGENTS.md Regra Permanente 11',
        ruleType: 'restriction',
        details: [
          'Graduações passadas não podem ser sobrescritas; compõem o histórico cronológico de evolução do aluno.',
        ],
      },
    ],
    faq: [
      {
        question: 'Como funciona a graduação de faixa e graus?',
        answer:
          'A graduação no Jiu-Jitsu ocorre pela combinação de frequência regular nos treinos, tempo de permanência (carência), dedicação e avaliação técnica do professor responsável. Conforme você atinge os requisitos de presença, seu professor avalia sua evolução para atribuição de graus (até 4 graus por faixa) e, posteriormente, a mudança de faixa.',
      },
      {
        question: 'Minha frequência interfere na minha graduação?',
        answer:
          'Sim, diretamente! Cada grau e faixa possui uma expectativa de aulas mínimas cumpridas. Ter uma frequência regular de pelo menos 2 a 3 treinos por semana garante que você atinja a carência necessária para ser considerado apto ao exame de faixa.',
      },
    ],
    restrictions: [
      'Alunos não podem alterar sua própria faixa ou graus.',
      'A IA não pode conceder graduações nem aprovar exames por conta própria.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 4. CAMPEONATOS, INSCRIÇÕES E CONFRONTOS
  // ============================================================================
  {
    topic: 'championship',
    category: 'championship',
    title: 'Campeonatos, Inscrições, Categorias e Chaveamento de Lutas',
    sourceFiles: [
      'api/_lib/schema.ts (tabelas: campeonatos, inscricoes, confrontos_lutas, historico_medalhas)',
      'api/_lib/db-routes.ts (/campeonatos, /inscricoes)',
    ],
    summary:
      'Gestão de eventos competitivos, regras de inscrição por faixa/peso/idade e acompanhamento de chaves de luta.',
    workflow: [
      '1. Publicação do Edital: A organização publica o campeonato com data, local, regulamento e prazo limite de inscrições.',
      '2. Inscrição do Atleta: O atleta seleciona a categoria correspondente à sua faixa, peso, gênero e divisão de idade (Juvenil, Adulto, Master).',
      '3. Homologação: A inscrição é confirmada mediante regularidade cadastral e pagamento da taxa de inscrição.',
      '4. Chaveamento: A arbitragem/coordenação gera as chaves de luta (bracket) eliminatórias.',
      '5. Acompanhamento: Os atletas consultam cronograma de lutas, tatame atribuído e ordem dos confrontos.',
      '6. Resultados e Medalhas: Ao término das disputas, os resultados geram registros em historico_medalhas e pontuam no ranking.',
    ],
    rules: [
      {
        id: 'RULE-CAMP-01',
        name: 'Critérios de Categoria e Pesagem',
        description: 'O atleta deve competir na faixa oficial e no limite de peso com kimono.',
        source: 'api/_lib/schema.ts (inscricoes)',
        ruleType: 'restriction',
        details: [
          'Inscrições em desacordo com a faixa cadastrada no perfil são rejeitadas pela comissão.',
          'Pesagem oficial ocorre antes da primeira luta; exceder o peso da categoria acarreta desclassificação.',
        ],
      },
      {
        id: 'RULE-CAMP-02',
        name: 'Pontuação de Medalhas no Ranking',
        description: 'Medalhas conquistadas alimentam diretamente o Ledger de gamificação.',
        source: 'api/_lib/gamification-ledger-service.ts',
        ruleType: 'calculation',
        details: [
          'Ouro: 300 XP',
          'Prata: 200 XP',
          'Bronze: 150 XP',
        ],
      },
    ],
    faq: [
      {
        question: 'Como faço minha inscrição em um campeonato?',
        answer:
          'Acesse o menu de Campeonatos na plataforma, localize o evento com inscrições abertas, clique em "Inscrever-se", selecione sua categoria (faixa, peso e idade) e confirme sua inscrição.',
      },
      {
        question: 'Como vejo minha próxima luta no campeonato?',
        answer:
          'Após o fechamento das inscrições e publicação do cronograma oficial pela arbitragem, você pode consultar suas lutas, número da área de combate (tatame) e horário estimado na aba de Campeonatos ou perguntando diretamente aqui na Central de Atendimento.',
      },
    ],
    restrictions: [
      'Não é permitido alterar categoria após o encerramento do prazo de checagem do campeonato.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 5. TURMAS, PROFESSORES E HORÁRIOS
  // ============================================================================
  {
    topic: 'class',
    category: 'class',
    title: 'Turmas, Horários e Associação de Professores',
    sourceFiles: [
      'api/_lib/schema.ts (tabelas: turmas, usuario_turmas, turma_professores)',
      'AGENTS.md / GEMINI.md (Regras Permanentes 7 e 8)',
      'api/_lib/db-routes.ts (/turmas)',
    ],
    summary:
      'Organização das turmas da academia, horários, capacidade e vínculos de alunos e professores (relação N:N).',
    workflow: [
      '1. Cadastro da Turma: A administração cria a turma definindo modalidade, dias da semana, horário de início/término e limite de vagas.',
      '2. Vínculo de Alunos: Os alunos são matriculados na turma (registrado na tabela associativa usuario_turmas).',
      '3. Professores e Instrutores: A lista completa de docentes responsáveis é associada via tabela turma_professores (relação N:N).',
      '4. Treino e Presença: Os alunos matriculados realizam check-in nos horários ativos de sua turma.',
    ],
    rules: [
      {
        id: 'RULE-CLS-01',
        name: 'Múltiplos Professores por Turma (N:N)',
        description: 'A lista completa de professores vive em turma_professores.',
        source: 'AGENTS.md Regra Permanente 8',
        ruleType: 'workflow',
        details: [
          'Os campos singulares professor/professorId na tabela turmas representam apenas o responsável principal.',
          'A lista completa de docentes que podem ministrar aula e aprovar presenças é consultada em turma_professores.',
        ],
      },
      {
        id: 'RULE-CLS-02',
        name: 'Vínculo de Turmas em Edições de Usuários',
        description: 'Sincronização estrita de turmaIds.',
        source: 'AGENTS.md Regra Permanente 7',
        ruleType: 'restriction',
        details: [
          'Toda edição que altere turmas sincroniza imediatamente usuario_turmas chamando syncUsuarioTurmasServer no backend.',
          'Quando uma edição remove todas as turmas de um usuário, os vínculos antigos são realmente apagados.',
        ],
      },
    ],
    faq: [
      {
        question: 'Quais são minhas turmas e horários?',
        answer:
          'Suas turmas ativas e horários podem ser consultados no seu perfil ou perguntando aqui na Central de Atendimento ("Quais são minhas turmas?"). Você verá os dias da semana, horários de início e o professor responsável.',
      },
    ],
    restrictions: [
      'Alunos não podem trocar de turma por conta própria se as vagas estiverem esgotadas; é necessário solicitar à Secretaria ou Professor.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 6. CERTIFICADOS E AUTENTICIDADE
  // ============================================================================
  {
    topic: 'certificate',
    category: 'certificate',
    title: 'Emissão e Validação de Certificados',
    sourceFiles: [
      'api/_lib/schema.ts (tabela: certificados)',
      'AGENTS.md / GEMINI.md (Regra Permanente 11)',
      'api/_lib/db-routes.ts (/certificados)',
    ],
    summary:
      'Emissão de certificados digitais para graduações de faixa, cursos, seminários e arbitragem.',
    workflow: [
      '1. Homologação da Conquista: A graduação de faixa ou conclusão de curso é registrada no sistema.',
      '2. Emissão do Certificado: O sistema gera o certificado vinculando obrigatoriamente o alunoId canônico.',
      '3. Código de Autenticidade: É gerado um identificador único para validação de autenticidade do documento.',
      '4. Visualização e Download: O aluno pode visualizar e imprimir o certificado em PDF a qualquer momento.',
    ],
    rules: [
      {
        id: 'RULE-CERT-01',
        name: 'Vínculo Estrito por alunoId Canônico',
        description: 'Certificados devem ser vinculados ao alunoId, nunca por nome.',
        source: 'AGENTS.md Regra Permanente 11',
        ruleType: 'restriction',
        details: [
          'A identidade do aluno em certificados é definida estritamente pelo ID numérico/canônico (alunoId).',
          'Nomes servem apenas como cópia de conveniência visual.',
        ],
      },
    ],
    faq: [
      {
        question: 'Como funciona meu certificado e quando ele fica disponível?',
        answer:
          'Seu certificado digital é emitido após a homologação oficial da sua graduação de faixa ou conclusão de curso pelo professor/administrador. Ele fica disponível na aba de Certificados e na Carteirinha para visualização e impressão.',
      },
    ],
    restrictions: [
      'Certificados só são gerados após homologação oficial.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 7. CENTRAL DE ATENDIMENTO E TICKETS (PROTOCOLOS)
  // ============================================================================
  {
    topic: 'ticket',
    category: 'ticket',
    title: 'Abertura e Acompanhamento de Chamados (Tickets de Suporte)',
    sourceFiles: [
      'api/_lib/schema.ts (tabela: tickets)',
      'api/ai-chat.ts (Prompt Mestre Parte 6)',
      'api/_lib/ai/tools/ticket/create_ticket.ts',
    ],
    summary:
      'Processo formal de registro e resolução de chamados técnicos, pedagógicos ou administrativos sob protocolo oficial.',
    workflow: [
      '1. Atendimento de Primeiro Nível: A IA esclarece dúvidas e orienta os usuários sobre as regras da plataforma.',
      '2. Solicitação de Abertura: Caso o problema dependa de ação humana (revisão de notas, financeiro, suporte técnico), um ticket é aberto.',
      '3. Geração de Protocolo: O sistema gera um protocolo oficial no formato PROT-YYYY-XXXX com data/hora e dados do solicitante.',
      '4. Acompanhamento: O usuário acompanha o status ("Aberto", "Em Análise", "Respondido", "Fechado") diretamente no seu painel.',
      '5. Resposta do Administrador: A administração analisa e responde o chamado.',
    ],
    rules: [
      {
        id: 'RULE-TCK-01',
        name: 'Isolamento Anti-Enumeração de Protocolos',
        description: 'Usuários comuns nunca visualizam chamados de terceiros.',
        source: 'api/ai-chat.ts Parte 9 e api/_lib/ai/authorization/matrix.ts',
        ruleType: 'permission',
        details: [
          'Cada usuário só pode consultar seus próprios chamados.',
          'Mesmo conhecendo o código exato de um protocolo alheio, a consulta é negada de forma neutra sem confirmar a existência.',
          'Apenas Administradores podem visualizar e responder todos os tickets da plataforma.',
        ],
      },
      {
        id: 'RULE-TCK-02',
        name: 'Abertura de Chamado via IA Exige Intenção Explícita',
        description: 'A IA nunca deve abrir chamado sem solicitação clara do usuário.',
        source: 'Instruções de Orquestração da Central IA (Etapa 4)',
        ruleType: 'restriction',
        details: [
          'Dúvidas conceituais ("Como abrir chamado?") geram apenas explicação.',
          'Abertura de chamado (create_ticket) é acionada somente quando o usuário diz expressamente "abra um chamado", "crie um protocolo" ou confirma a abertura sugerida.',
        ],
      },
    ],
    faq: [
      {
        question: 'Como abrir um chamado ou protocolo?',
        answer:
          'Você pode abrir um chamado informando detalhadamente o problema ou pedido aqui no chat (por exemplo: "Abra um chamado informando que preciso de revisão na minha frequência") ou pelo menu de Suporte. O sistema gerará um número de protocolo no formato PROT-YYYY-XXXX para acompanhamento.',
      },
    ],
    restrictions: [
      'A abertura via IA exige que o usuário esteja autenticado no sistema.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 8. FINANCEIRO E MENSALIDADES
  // ============================================================================
  {
    topic: 'financial',
    category: 'financial',
    title: 'Situação Financeira, Mensalidades e Sigilo',
    sourceFiles: [
      'api/_lib/schema.ts (tabela: financeiro)',
      'api/ai-chat.ts Parte 9 (Sigilo Financeiro LGPD)',
      'api/_lib/ai/tools/financial/get_my_financial_status.ts',
    ],
    summary:
      'Gestão de mensalidades, faturas de campeonatos e privacidade estrita de informações financeiras.',
    workflow: [
      '1. Lançamento: O sistema financeiro lança as mensalidades ou taxas de eventos na conta do aluno.',
      '2. Consulta: O aluno consulta seu histórico de pagamentos e faturas em aberto no aplicativo.',
      '3. Baixa e Quitação: O pagamento é confirmado pela administração ou gateway de pagamento, alterando o status para "pago".',
    ],
    rules: [
      {
        id: 'RULE-FIN-01',
        name: 'Sigilo Estrito de Dados Financeiros (LGPD)',
        description: 'Nenhum usuário pode visualizar situação financeira de terceiros.',
        source: 'api/ai-chat.ts Parte 9 e api/_lib/ai/authorization/matrix.ts',
        ruleType: 'restriction',
        details: [
          'Alunos e competidores só visualizam seu próprio extrato.',
          'Professores e instrutores NÃO possuem acesso aos dados financeiros dos alunos das turmas.',
          'Apenas o perfil Financeiro e Administradores possuem acesso à gestão financeira global.',
        ],
      },
    ],
    faq: [
      {
        question: 'Como consulto minha situação financeira?',
        answer:
          'Você pode verificar suas mensalidades e faturas na aba Financeiro do seu painel ou perguntando aqui na Central de Atendimento ("Qual é minha situação financeira?"). Apenas você e a administração têm acesso a esses dados.',
      },
    ],
    restrictions: [
      'A IA nunca informa dados financeiros de terceiros para outros usuários ou professores.',
    ],
    isDetermined: true,
  },

  // ============================================================================
  // 9. AUTENTICAÇÃO, CONTAS E PERFIS
  // ============================================================================
  {
    topic: 'account',
    category: 'account',
    title: 'Autenticação, Gestão de Contas e Perfis de Acesso',
    sourceFiles: [
      'api/_lib/canonical-context-service.ts',
      'api/_lib/schema.ts (tabela: users)',
      'api/ai-chat.ts Parte 2',
      'AGENTS.md / GEMINI.md',
    ],
    summary:
      'Regras de autenticação, validação de identidade e hierarquia de perfis (Aluno, Professor, Instrutor, Árbitro, Admin).',
    workflow: [
      '1. Cadastro: O usuário realiza cadastro com nome, CPF, e-mail e senha.',
      '2. Validação: O sistema valida unicidade estrita por CPF, e-mail e ID numérico (nunca por nome).',
      '3. Sessão Segura: O login gera token seguro autenticado diretamente no banco Neon PostgreSQL.',
      '4. Perfis de Acesso: O sistema restringe rigorosamente o acesso conforme o papel canônico identificado.',
    ],
    rules: [
      {
        id: 'RULE-ACC-01',
        name: 'Imutabilidade do ID e Não Uso de Nome para Duplicidade',
        description: 'A identidade é definida pelo ID interno.',
        source: 'AGENTS.md Regras Permanentes 3 e 11',
        ruleType: 'restriction',
        details: [
          'O ID interno de uma pessoa existente é imutável.',
          'Nunca usar nome para decidir duplicidade ou vincular entidades.',
        ],
      },
      {
        id: 'RULE-ACC-02',
        name: 'Preservação do Master Admin',
        description: 'Proteção do usuário mestre do sistema.',
        source: 'api/_lib/master-admin-guard.ts',
        ruleType: 'restriction',
        details: [
          'ID 349 / UID 1 é o Administrador Mestre do sistema, com integridade e privilégios permanentes protegidos por guarda de código.',
        ],
      },
    ],
    faq: [
      {
        question: 'Como funciona a recuperação de senha?',
        answer:
          'A recuperação de senha pode ser solicitada na tela de login informando seu e-mail ou CPF cadastrado. Você receberá as instruções de redefinição. Em caso de dificuldades, o Administrador pode redefinir o acesso via protocolo de suporte.',
      },
    ],
    restrictions: [
      'A IA nunca solicita nem revela senhas em texto puro.',
    ],
    isDetermined: true,
  },
];
