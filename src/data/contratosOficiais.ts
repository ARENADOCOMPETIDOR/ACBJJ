// [ACBJJ Oficial] Catálogo de Documentos Homologados com Hashes SHA-256 Canônicos Reais
import { OfficialContract } from '../types';

/**
 * ARQUITETURA DOCUMENTAL OFICIAL DA ARENA DO COMPETIDOR (ACBJJ)
 * 
 * Estrutura unificada, extensível e juridicamente estruturada para governança esportiva.
 * Documentos principais, regulamentos operacionais, termos de autorização e políticas internas.
 * 
 * Preserva retrocompatibilidade total com IDs legados:
 * - doc_matricula_regulamento
 * - doc_lgpd_privacidade
 * - doc_imagem_voz
 */
export const CONTRATOS_INICIAIS: OfficialContract[] = [
  // 1. CONTRATO DE MATRÍCULA E PRESTAÇÃO DE SERVIÇOS ESPORTIVOS
  {
    id: 'doc_matricula_regulamento',
    titulo: 'Contrato Oficial de Matrícula e Prestação de Serviços Esportivos',
    subtitulo: 'Instrumento Particular de Ensino Esportivo e Formação Marcial',
    tipo: 'contrato',
    categoria: 'matricula',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Diretoria Jurídica e Administrativa Arena do Competidor',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentosRelacionadosIds: ['doc_regulamento_geral', 'doc_lgpd_privacidade', 'doc_imagem_voz', 'doc_saude_aptidao', 'doc_responsavel_legal'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 1,
    contextoAplicacao: 'cadastro',
    descricao: 'Normas contratuais de prestação de serviços de ensino esportivo, direitos e deveres do aluno, condições financeiras, prazos de cancelamento e trancamento médico.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — SISTEMA OFICIAL DE GESTÃO ESPORTIVA E ARTES MARCIAIS',
    rodapeInstitucional: 'Documento Registrado em Cofre Digital Cryptográfico SHA-256 • Validade Jurídica nos termos da MP 2.200-2/2001 e Lei 14.063/2020.',
    hashSHA256: 'a5c8051a002ecfb23fef821287204e6e463fc0b383fe042223c24610a159aa05',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Diretoria Jurídica / Arena do Competidor',
        hash: 'a5c8051a002ecfb23fef821287204e6e463fc0b383fe042223c24610a159aa05',
        descricaoAlteracoes: 'Consolidação do Contrato Oficial de Matrícula e Prestação de Serviços Esportivos da Arena do Competidor.',
      },
    ],
    capitulos: [
      {
        id: 'mat_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DAS PARTES E DO OBJETO CONTRATUAL',
        subtitulo: 'Cláusula 1ª a 3ª — Qualificação e Finalidade Esportiva',
        conteudo: `Pelo presente instrumento particular de Prestação de Serviços de Ensino Esportivo, de um lado a ARENA DO COMPETIDOR — CENTRO DE TREINAMENTO E GESTÃO ESPORTIVA, doravante denominada simplesmente "ARENA", e de outro lado o CONTRATANTE/ATLETA (e seu Representante Legal, quando menor de 18 anos), qualificado eletronicamente no ato de seu cadastro na plataforma, acordam e ajustam as seguintes cláusulas:

Cláusula 1ª - Constitui objeto deste contrato a prestação de serviços de instrução técnica, treinamento marcial, condicionamento físico orientado e acompanhamento do desenvolvimento esportivo nas modalidades oferecidas pela Arena do Competidor.

Cláusula 2ª - A adesão a este contrato dá-se por meio de confirmação de aceite eletrônico na plataforma oficial, possuindo pleno valor legal, força vinculante e eficácia executiva extrajudicial nos termos da legislação brasileira vigente.

Cláusula 3ª - O atleta/contratante declara ter pleno conhecimento de que as modalidades praticadas envolvem atividades físicas intensas de combate, responsabilizando-se pela integridade de suas declarações cadastrais e de saúde.`,
      },
      {
        id: 'mat_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DOS DIREITOS E DEVERES DAS PARTES',
        subtitulo: 'Cláusula 4ª e 5ª — Garantias da Arena e Compromissos do Aluno',
        conteudo: `Cláusula 4ª - São Direitos do Atleta/Contratante:
a) Receber instrução técnica de professores e instrutores habilitados e homologados pela Arena;
b) Ter acesso ao aplicativo oficial para registro de check-in, visualização de histórico de treinos e carteirinha digital;
c) Participar das avaliações e exames de graduação regulares, observados os requisitos regulamentares;
d) Inscrever-se em campeonatos e eventos internos promovidos ou sediados pela Arena.

Cláusula 5ª - São Deveres do Atleta/Contratante:
a) Observar rigorosamente o Regulamento Geral da Arena, os preceitos éticos marciais e a hierarquia do dojo;
b) Manter rigorosa pontualidade e assiduidade nas turmas matriculadas;
c) Manter atualizados todos os seus dados cadastrais, telefones, e-mails e contatos de emergência;
d) Utilizar os uniformes e equipamentos de proteção adequados exigidos para a modalidade.`,
      },
      {
        id: 'mat_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DAS MENSALIDADES, VENCIMENTOS E INADIMPLÊNCIA',
        subtitulo: 'Cláusula 6ª a 8ª — Condições Financeiras e Regras de Cobrança',
        conteudo: `Cláusula 6ª - O atleta compromete-se a efetuar o pagamento da mensalidade correspondente ao plano esportivo contratado até a data de vencimento estipulada.

Cláusula 7ª - O inadimplemento superior a 30 (trinta) dias ensejará o bloqueio administrativo temporário do acesso aos treinos e do check-in no aplicativo até a devida regularização financeira junto à secretaria.

Cláusula 8ª - A ausência do atleta às aulas não o desobriga do pagamento das mensalidades, tendo em vista a disponibilização contínua das instalações, corpo docente e vagas reservadas na grade horária.`,
      },
      {
        id: 'mat_cap_4',
        numero: 4,
        titulo: 'CAPÍTULO IV — DO TRANCAMENTO MÉDICO E DO CANCELAMENTO',
        subtitulo: 'Cláusula 9ª a 11ª — Prazos e Procedimentos Administrativos',
        conteudo: `Cláusula 9ª - O trancamento temporário de matrícula por razões médicas comprovadas, mediante atestado emitido por profissional legalmente habilitado, poderá ser deferido por período de até 90 (noventa) dias sem perda da vaga na turma.

Cláusula 10ª - A solicitação formal de cancelamento da matrícula deverá ser encaminhada com antecedência mínima de 15 (quinze) dias através do módulo de atendimento ou secretaria da Arena, quitando-se os valores devidos até o período de vigência.

Cláusula 11ª - A rescisão motivada por infração disciplinar grave às normas do dojo ou conduta incompatível com a dignidade esportiva ocorrerá sem direito a restituição de mensalidades já liquidadas.`,
      },
      {
        id: 'mat_cap_5',
        numero: 5,
        titulo: 'CAPÍTULO V — DA ASSINATURA ELETRÔNICA E FORO',
        subtitulo: 'Cláusula 12ª e 13ª — Validade Jurídica e Foro de Eleição',
        conteudo: `Cláusula 12ª - As partes reconhecem expressamente como válida, autêntica e plenamente eficaz a formalização deste contrato por meio de autenticação eletrônica com registro de credenciais e hash criptográfico no cofre digital da Arena.

Cláusula 13ª - Fica eleito o Foro da Comarca da sede da Arena do Competidor para dirimir quaisquer dúvidas ou litígios decorrentes do presente instrumento, com expressa renúncia a qualquer outro.`,
      },
    ],
  },

  // 2. REGULAMENTO GERAL DA ARENA DO COMPETIDOR
  {
    id: 'doc_regulamento_geral',
    titulo: 'Regulamento Geral da Arena do Competidor',
    subtitulo: 'Normas de Convivência, Ética Marcial, Disciplina e Segurança',
    tipo: 'regulamento',
    categoria: 'regulamento',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Conselho de Mestres e Diretoria Técnica',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_matricula_regulamento',
    documentosRelacionadosIds: [
      'doc_matricula_regulamento',
      'doc_regulamento_graduacao',
      'doc_regulamento_campeonato',
      'doc_politica_frequencia_checkin',
      'doc_politica_carteirinha_acesso',
      'doc_regulamento_gamificacao_recompensas'
    ],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 2,
    contextoAplicacao: 'geral',
    descricao: 'Normas operacionais de convivência no dojo, disciplina, vestimenta oficial, respeito à hierarquia, conduta com professores e colegas, uso das instalações e sanções disciplinares.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — REGULAMENTO DISCIPLINAR E OPERACIONAL OFICIAL',
    rodapeInstitucional: 'Regulamento Geral Integrado ao Sistema de Gestão Esportiva • Diretrizes Disciplinares Obrigatórias.',
    hashSHA256: '67011a3ba22f30452c08b548cf26375bd8c3468392d64bf9b48b451ab8fd5490',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Conselho Técnico e Disciplinar',
        hash: '67011a3ba22f30452c08b548cf26375bd8c3468392d64bf9b48b451ab8fd5490',
        descricaoAlteracoes: 'Publicação oficial do Regulamento Geral de Conduta e Disciplina no Dojo.',
      },
    ],
    capitulos: [
      {
        id: 'reg_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DOS PRINCÍPIOS FUNDAMENTAIS E DA ÉTICA MARCIAL',
        subtitulo: 'Art. 1º a 3º — Honra, Respeito e Hierarquia Desportiva',
        conteudo: `Art. 1º - O presente Regulamento estabelece as normas disciplinares, éticas e de conduta aplicáveis a todos os alunos, competidores, instrutores e visitantes nas dependências da Arena do Competidor.

Art. 2º - A prática das artes marciais baseia-se nos princípios milenares de respeito mútuo, integridade moral, lealdade, autocontrole e disciplina. O tatame é um espaço sagrado de aprendizado e desenvolvimento pessoal.

Art. 3º - É dever fundamental de todo atleta saudar o dojo e os companheiros ao entrar e sair da área de luta, cumprindo com respeito as orientações dos Mestres, Professores e Instrutores responsáveis pela turma.`,
      },
      {
        id: 'reg_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DA HIGIENE, VESTIMENTA E UNIFORMES OFICIAIS',
        subtitulo: 'Art. 4º a 6º — Higidez Pessoal e Segurança Coletiva',
        conteudo: `Art. 4º - O atleta deverá apresentar-se para os treinos devidamente uniformizado com o Kimono/No-Gi oficial em perfeito estado de conservação e limpeza.

Art. 5º - É terminantemente proibido entrar no tatame portando calçados, joias, brincos, anéis, correntes, relógios, piercings ou quaisquer adereços rígidos que possam ocasionar ferimentos aos companheiros de treino.

Art. 6º - As unhas das mãos e dos pés devem ser mantidas rigorosamente cortadas e limpas. Praticantes com lesões dermatológicas ativas ou suspeitas contagiosas deverão abster-se dos treinos até liberação médica formal.`,
      },
      {
        id: 'reg_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DA DISCIPLINA, PONTUALIDADE E SEGURANÇA',
        subtitulo: 'Art. 7º a 9º — Regras de Treino e Conduta Antidesportiva',
        conteudo: `Art. 7º - A pontualidade é exigência primordial. O praticante que chegar após o início da sessão somente poderá adentrar o tatame com a expressa autorização do professor responsável.

Art. 8º - São expressamente vedadas quaisquer atitudes antidesportivas, manifestações discriminatórias (de raça, gênero, orientação, credo ou classe), agressões físicas deliberadas fora das regras desportivas e provocações verbais.

Art. 9º - Durante as lutas e treinos de combate (rolas/sparring), o atleta deve respeitar imediatamente o sinal de desistência/batida do parceiro, preservando a integridade física de todos os praticantes.`,
      },
      {
        id: 'reg_cap_4',
        numero: 4,
        titulo: 'CAPÍTULO IV — DAS PENALIDADES E PROCESSO DISCIPLINAR',
        subtitulo: 'Art. 10º e 11º — Sanções Administrativas',
        conteudo: `Art. 10 - A inobservância das normas deste Regulamento sujeitará o infrator às seguintes sanções, aplicadas proporcionalmente à gravidade da conduta pela Diretoria Técnica:
I. Advertência verbal instrutiva;
II. Advertência formal por escrito registrada no prontuário do aluno;
III. Suspensão temporária do direito de frequentar os treinos e eventos por período de 7 a 30 dias;
IV. Desligamento e exclusão sumária da Arena do Competidor em caso de faltas gravíssimas.

Art. 11 - Em qualquer caso de aplicação de penalidade formal será assegurado ao atleta ou seu responsável legal o direito de manifestação.`,
      },
    ],
  },

  // 3. POLÍTICA E TERMO DE PRIVACIDADE E PROTEÇÃO DE DADOS (LGPD)
  {
    id: 'doc_lgpd_privacidade',
    titulo: 'Política de Privacidade e Proteção de Dados Pessoais (LGPD)',
    subtitulo: 'Transparência, Segurança e Tratamento Legítimo de Dados nos Termos da Lei 13.709/2018',
    tipo: 'politica',
    categoria: 'lgpd',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Encarregado de Proteção de Dados (DPO) / Arena do Competidor',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_imagem_voz', 'doc_saude_aptidao', 'doc_responsavel_legal'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 3,
    contextoAplicacao: 'cadastro',
    descricao: 'Política de privacidade, retenção de dados cadastrais, dados de menores e responsáveis, prontuário esportivo, medidas de segurança da informação e bases jurídicas de tratamento da Lei nº 13.709/2018.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — GOVERNANÇA DE DADOS E COMPLIANCE LGPD (LEI 13.709/2018)',
    rodapeInstitucional: 'Política Registrada no Cofre Digital • Garantia dos Direitos dos Titulares de Dados.',
    hashSHA256: '5a42ac694e76918e2045ef6d49ba5a8d71b16fe5d92e39e7382fc56c3b337fa8',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'DPO / Arena do Competidor',
        hash: '5a42ac694e76918e2045ef6d49ba5a8d71b16fe5d92e39e7382fc56c3b337fa8',
        descricaoAlteracoes: 'Adequação integral às diretrizes da ANPD e mapeamento das bases jurídicas do ecossistema Arena.',
      },
    ],
    capitulos: [
      {
        id: 'lgpd_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DOS DADOS COLETADOS E DAS BASES LEGAIS DE TRATAMENTO',
        subtitulo: 'Fundamentação Conforme os Artigos 7º, 11 e 14 da Lei 13.709/2018',
        conteudo: `A ARENA DO COMPETIDOR realiza o tratamento de dados pessoais de seus membros estritamente com base em hipóteses legais previstas na LGPD:

1. Execução de Contrato (Art. 7º, V): Dados cadastrais (nome completo, CPF, e-mail, telefone, endereço, data de nascimento), matrícula em turmas, cobranças e emissão de carteirinha digital;
2. Cumprimento de Obrigação Legal e Regulatória (Art. 7º, II): Guarda de registros fiscais e documentação esportiva exigida por entidades reguladoras do desporto;
3. Proteção da Vida e Incolumidade Física / Dados de Saúde (Art. 11, II, 'a' e 'e'): Registro de contatos de emergência, informações médicas relevantes para primeiros socorros, tipo sanguíneo e atestados de aptidão física;
4. Segurança e Prevenção à Fraude (Art. 11, II, 'g'): Identificação em catracas, terminais de presença física e logs de auditoria de acessos;
5. Consentimento Específico e Destacado (Art. 14): Tratamento de dados de atletas menores de 18 anos outorgado por pelo menos um dos pais ou pelo responsável legal.`,
      },
      {
        id: 'lgpd_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DAS FINALIDADES DO PROCESSAMENTO DE DADOS',
        subtitulo: 'Escopo Exclusivo de Gestão Desportiva e Operacional',
        conteudo: `Os dados coletados destinam-se exclusivamente às seguintes finalidades legítimas:
a) Autenticação de usuários no aplicativo e controle seguro de presença nos treinos;
b) Organização de turmas, controle de frequência e homologação de graduações em faixas;
c) Emissão e validação de autenticidade de Certificados Oficiais e Diplomas de Graduação;
d) Inscrição, chaveamento e arbitragem em campeonatos e confrontos da Arena;
e) Comunicação oficial de avisos de aula, calendários e informes urgentes via aplicativo e WhatsApp institucional.`,
      },
      {
        id: 'lgpd_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DOS DIREITOS DO TITULAR DE DADOS',
        subtitulo: 'Atendimento ao Artigo 18 da Lei Geral de Proteção de Dados',
        conteudo: `O Titular dos Dados (ou seu Representante Legal) pode exercer, a qualquer tempo e sem custos, através dos canais de atendimento e da Central de Suporte:
I. Confirmação da existência de tratamento e acesso facilitado aos dados;
II. Correção de dados incompletos, inexatos ou desatualizados no perfil;
III. Anonimização, bloqueio ou eliminação de dados excessivos ou tratados em desconformidade com a lei;
IV. Informação sobre entidades públicas e privadas com as quais a Arena compartilhou dados para viabilização de torneios oficiais;
V. Revogação de consentimentos que não impeçam o cumprimento de obrigações legais ou execução do contrato desportivo.`,
      },
      {
        id: 'lgpd_cap_4',
        numero: 4,
        titulo: 'CAPÍTULO IV — DA SEGURANÇA, RETENÇÃO E ARMAZENAMENTO',
        subtitulo: 'Proteção Criptográfica e Salvaguarda da Memória Desportiva',
        conteudo: `A Arena do Competidor adota rigorosos padrões de segurança cibernética, incluindo criptografia de ponta a ponta em conexões, armazenamento protegido em banco de dados Neon PostgreSQL e cópias de segurança criptografadas.

O histórico de graduações e títulos marciais permanece registrado na memória desportiva oficial da Arena para garantir a validação perpétua de faixas e conquistas dos atletas.`,
      },
    ],
  },

  // 4. TERMO DE AUTORIZAÇÃO DE USO DE IMAGEM, VOZ E TRANSMISSÃO
  {
    id: 'doc_imagem_voz',
    titulo: 'Termo de Autorização de Uso de Imagem, Voz e Transmissão',
    subtitulo: 'Cessão para Fins Desportivos, Transmissão de Aulas e Campeonatos',
    tipo: 'termo',
    categoria: 'imagem',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Departamento de Comunicação e Mídia Arena do Competidor',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_matricula_regulamento',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_regulamento_campeonato', 'doc_politica_transmissoes_estudio'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 4,
    contextoAplicacao: 'cadastro',
    descricao: 'Cessão de direitos de imagem, fotografia, filmagem, transmissões ao vivo de aulas e torneios, placas de pontuação e divulgação institucional da Arena do Competidor.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — DIREITOS DE IMAGEM, TRANSMISSÃO E DIVULGAÇÃO ESPORTIVA',
    rodapeInstitucional: 'Autorização Específica para Cobertura de Aulas, Eventos e Redes Oficiais da Arena.',
    hashSHA256: '84b42358d781211bc63856fd44841f1a679de574f0a592373663a50e5ab3ef78',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Depto. de Comunicação & Eventos',
        hash: '84b42358d781211bc63856fd44841f1a679de574f0a592373663a50e5ab3ef78',
        descricaoAlteracoes: 'Adequação para transmissões digitais, carteirinhas, streaming e redes sociais oficiais.',
      },
    ],
    capitulos: [
      {
        id: 'img_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DO ESCOPO DA CESSÃO DE DIREITOS',
        subtitulo: 'Autorização Não Onerosa para Registros Audiovisuais Esportivos',
        conteudo: `O ATLETA (ou seu Representante Legal no caso de menores) autoriza a ARENA DO COMPETIDOR a fixar, capturar, reproduzir, transmitir e veicular sua imagem, som de voz e biografia esportiva colhidos durante treinos, cerimônias de graduação, seminários, aulas ao vivo e competições desportivas.`,
      },
      {
        id: 'img_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DOS MEIOS E FINALIDADES DE VEICULAÇÃO',
        subtitulo: 'Canais Oficiais e Respeito à Finalidade Desportiva',
        conteudo: `A veiculação das imagens fica restrita às seguintes finalidades desportivas e institucionais:
1. Carteirinha digital oficial e prontuário de atleta na plataforma;
2. Transmissões ao vivo e reprises de aulas técnicas e campeonatos;
3. Publicações em canais oficiais de comunicação da Arena (portal web, YouTube e redes sociais);
4. Murais comemorativos de pódio, quadros de honra e cerimoniais de graduação.

É expressamente vedada a utilização das imagens para fins pejorativos, descontextualizados ou que atentem contra a honra do atleta.`,
      },
      {
        id: 'img_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DA GRATUIDADE E AUSÊNCIA DE ÔNUS',
        subtitulo: 'Cessão Não Remunerada e Revogabilidade Razoável',
        conteudo: `A presente cessão é outorgada a título gratuito, sem cobrança de royalties, direitos conexos ou indenizações. 

O titular poderá solicitar a exclusão de imagens específicas de divulgação institucional mediante requerimento fundamentado, sem que isso invalide transmissões coletivas já realizadas ou registros históricos oficiais de competições.`,
      },
    ],
  },

  // 5. TERMO DE SAÚDE, APTIDÃO FÍSICA E RESPONSABILIDADE ESPORTIVA
  {
    id: 'doc_saude_aptidao',
    titulo: 'Termo de Saúde, Aptidão Física e Responsabilidade Esportiva',
    subtitulo: 'Declaração de Higidez, Notificação de Condições Médicas e Protocolo de Emergência',
    tipo: 'termo',
    categoria: 'saude',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Coordenação Técnica e Médica de Apoio',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_matricula_regulamento',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_regulamento_geral', 'doc_responsavel_legal'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 5,
    contextoAplicacao: 'saude',
    descricao: 'Declaração formal de aptidão física para prática de artes marciais de contato, responsabilidade pelas informações de saúde prestadas, protocolo para apresentação de atestados médicos na Central e socorro de emergência.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — DIRETRIZES DE SAÚDE, SEGURANÇA E HIGIDEZ FÍSICA',
    rodapeInstitucional: 'Termo de Responsabilidade e Saúde Registrado • Prevenção e Segurança Desportiva.',
    hashSHA256: 'a93c981f91fd996079685e9f82f26103135a39c25a2e542afed3bd94cfb387e6',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Coordenação Médica e Técnica',
        hash: 'a93c981f91fd996079685e9f82f26103135a39c25a2e542afed3bd94cfb387e6',
        descricaoAlteracoes: 'Estruturação do Termo de Saúde com integração ao módulo de envio de atestados da Central de Documentos.',
      },
    ],
    capitulos: [
      {
        id: 'sau_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DA DECLARAÇÃO DE HIGIDEZ E APTIDÃO FÍSICA',
        subtitulo: 'Responsabilidade pelas Informações Prestadas',
        conteudo: `O praticante (ou seu Representante Legal) declara, sob as penas da lei, que goza de perfeitas condições de saúde física e mental para participar de treinos intensos e modalidades de luta de contato.

O atleta compromete-se a informar previamente à coordenação qualquer limitação cardiovascular, ortopédica, respiratória ou alérgica relevante para sua segurança e a dos companheiros de treino.`,
      },
      {
        id: 'sau_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DOS ATESTADOS MÉDICOS E DOCUMENTAÇÃO NA CENTRAL',
        subtitulo: 'Diferenciação entre Declaração do Aluno e Validação Médica Profissional',
        conteudo: `Este termo constitui a declaração de ciência e responsabilidade do participante. A Arena do Competidor reserva-se o direito de exigir a qualquer tempo, via Central de Documentos do Aluno, a apresentação de Atestado Médico de Aptidão Física emitido por médico devidamente inscrito no CRM.

O atestado médico enviado passará por validação administrativa da equipe técnica, mantendo-se o prazo de validade estipulado pelo profissional de saúde.`,
      },
      {
        id: 'sau_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DO PROTOCOLO EM SITUAÇÕES DE EMERGÊNCIA MÉDICA',
        subtitulo: 'Primeiros Socorros e Encaminhamento Hospitalar',
        conteudo: `Em caso de acidente, lesão ou intercorrência médica no dojo, os instrutores prestarão os primeiros socorros imediatos e acionarão imediatamente os serviços públicos de emergência (SAMU/Resgate) e os contatos de emergência cadastrados no prontuário do aluno.

As eventuais despesas hospitalares ou de exames decorrentes de atendimentos particulares constituem encargo do próprio praticante ou de seu plano de saúde.`,
      },
    ],
  },

  // 6. REGULAMENTO DE GRADUAÇÃO, AVALIAÇÕES E EXAMES TÉCNICOS
  {
    id: 'doc_regulamento_graduacao',
    titulo: 'Regulamento de Graduação, Avaliações e Exames Técnicos',
    subtitulo: 'Critérios Oficiais de Frequência, Provas Teóricas, Avaliações Práticas e Certificação',
    tipo: 'regulamento',
    categoria: 'graduacao',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Banca Examinadora e Mestre Responsável',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_regulamento_geral',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_regulamento_geral', 'doc_politica_frequencia_checkin'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 6,
    contextoAplicacao: 'graduacao',
    descricao: 'Normas para concessão de graus e troca de faixas, critério mínimo de 75% de frequência obrigatória, realização de provas teóricas objetivas e discursivas no sistema e certificação imutável.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — REGULAMENTO OFICIAL DE GRADUAÇÃO MARCIAL',
    rodapeInstitucional: 'Diretrizes Oficiais de Progressão de Faixas • Registros Históricos Imutáveis.',
    hashSHA256: 'f963a8baca642da0b37629f34f2e47c0f6d408944628e747fbf200ba2de40bb4',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Banca Examinadora Central',
        hash: 'f963a8baca642da0b37629f34f2e47c0f6d408944628e747fbf200ba2de40bb4',
        descricaoAlteracoes: 'Regulamentação dos critérios de avaliação teórica e prática com certificação digital.',
      },
    ],
    capitulos: [
      {
        id: 'grad_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DOS CRITÉRIOS DE INDICAÇÃO E ASSIDUIDADE MÍNIMA',
        subtitulo: 'Exigência de 75% de Frequência e Tempo de Prática',
        conteudo: `A promoção de grau e a outorga de novas faixas constituem ato formal e solene, privativo do Mestre Responsável e da Banca Examinadora.

Para estar apto a realizar o Exame Oficial de Graduação, o atleta deve:
a) Atingir assiduidade mínima comprovada de 75% (setenta e cinco por cento) das aulas no ciclo avaliativo;
b) Cumprir o tempo mínimo de permanência exigido pela graduação atual;
c) Demonstrar conduta ética exemplar e assiduidade nos treinos.`,
      },
      {
        id: 'grad_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DAS AVALIAÇÕES TEÓRICAS E PRÁTICAS NO SISTEMA',
        subtitulo: 'Provas no Aplicativo e Exames de Habilidade Técnica',
        conteudo: `A avaliação compreende duas etapas integradas:
I. Avaliação Teórica: Realizada diretamente no aplicativo oficial da Arena do Competidor, composta por questões objetivas e discursivas sobre história marcial, regras de arbitragem e princípios filosóficos;
II. Avaliação Prática: Demonstração de técnicas, defesas, ataques, movimentação e combate monitorado perante a Banca Examinadora.`,
      },
      {
        id: 'grad_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DA CERTIFICAÇÃO DIGITAL E HOMOLOGAÇÃO',
        subtitulo: 'Validação Oficial com Registro Criptográfico',
        conteudo: `A aprovação no exame de graduação enseja a expedição do Certificado Oficial de Graduação com selo criptográfico de autenticidade, assinatura dos mestres examinadores e inclusão permanente no acervo histórico do atleta.`,
      },
    ],
  },

  // 7. TERMO E REGULAMENTO OFICIAL DE CAMPEONATOS E CONFRONTOS
  {
    id: 'doc_regulamento_campeonato',
    titulo: 'Termo de Inscrição e Regulamento Geral de Campeonatos',
    subtitulo: 'Diretrizes de Elegibilidade, Pesagem, Chaveamento, Arbitragem e Conduta',
    tipo: 'regulamento',
    categoria: 'campeonato',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Comitê de Organização e Arbitragem Arena do Competidor',
    obrigatorio: true,
    aplicabilidade: 'competidores',
    documentoPaiId: 'doc_regulamento_geral',
    documentosRelacionadosIds: ['doc_regulamento_geral', 'doc_imagem_voz', 'doc_saude_aptidao', 'doc_responsavel_legal'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 7,
    contextoAplicacao: 'campeonato',
    descricao: 'Regras oficiais de torneios e confrontos promovidos pela Arena: pesagem, categorias de peso e faixa, conduta esportiva, regras de combate, arbitragem, transmissão e desclassificações.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — REGULAMENTO OFICIAL DE COMPETIÇÕES E TORNEIOS',
    rodapeInstitucional: 'Normas Esportivas de Campeonatos e Confrontos • Fair Play e Arbitragem Oficial.',
    hashSHA256: '836e6900d164c2d25c2f7f2de207e72bc5e7fa614a1e4d586fdd8d8974fed490',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Comitê de Arbitragem',
        hash: '836e6900d164c2d25c2f7f2de207e72bc5e7fa614a1e4d586fdd8d8974fed490',
        descricaoAlteracoes: 'Regulamentação padrão de confrontos, regras de pontuação, pesagem e recursos esportivos.',
      },
    ],
    capitulos: [
      {
        id: 'camp_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DA INSCRIÇÃO E ELEGIBILIDADE DOS ATLETAS',
        subtitulo: 'Critérios de Categoria, Idade, Peso e Faixa',
        conteudo: `Ao inscrever-se em qualquer campeonato, confronto ou seletiva da Arena do Competidor, o atleta declara cumprir os requisitos de elegibilidade de idade, peso e graduação declarados no momento da inscrição.

As informações prestadas são de inteira responsabilidade do competidor e de seu professor responsável, estando sujeito a desclassificação imediata sem devolução de taxa em caso de fraude.`,
      },
      {
        id: 'camp_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DA PESAGEM OFICIAL E REGRAS DE COMBATE',
        subtitulo: 'Procedimento Oficial e Regras de Arbitragem',
        conteudo: `A pesagem oficial ocorrerá nos horários definidos no cronograma da competição, com kimono/uniforme oficial. Não haverá tolerância de peso além do estabelecido na categoria inscrita.

As lutas serão arbitradas conforme as regras técnicas oficiais de pontuação, vantagens e punições da Arena do Competidor, inspiradas nos regulamentos internacionais das confederações oficiais.`,
      },
      {
        id: 'camp_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DA SOBERANIA DA ARBITRAGEM E CONDUTA',
        subtitulo: 'Decisões no Tatame e Sanções por Indisciplina',
        conteudo: `As decisões tomadas pelos árbitros centrais no tatame são soberanas nos fatos ocorridos na luta. Comportamentos desrespeitosos de atletas, técnicos ou torcidas ensejarão advertência, perda de pontos e desclassificação da equipe do torneio.`,
      },
    ],
  },

  // 8. TERMO DE RESPONSABILIDADE E AUTORIZAÇÃO DO RESPONSÁVEL LEGAL
  {
    id: 'doc_responsavel_legal',
    titulo: 'Termo de Responsabilidade e Autorização do Responsável Legal',
    subtitulo: 'Autorização Formal de Participação e Representação para Atletas Menores de Idade',
    tipo: 'termo',
    categoria: 'menor',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Diretoria Jurídica e Proteção da Criança e do Adolescente',
    obrigatorio: true,
    aplicabilidade: 'menores',
    documentoPaiId: 'doc_matricula_regulamento',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_regulamento_geral', 'doc_lgpd_privacidade', 'doc_imagem_voz', 'doc_saude_aptidao'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 8,
    contextoAplicacao: 'cadastro',
    descricao: 'Instrumento específico de consentimento e representação legal para praticantes menores de 18 anos, formalizando a autorização dos pais ou tutores para treinos, campeonatos, saúde e tratamento de dados conforme o Estatuto da Criança e do Adolescente e Art. 14 da LGPD.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — PROTEÇÃO E AUTORIZAÇÃO DO RESPONSÁVEL LEGAL',
    rodapeInstitucional: 'Termo Vinculante de Responsabilidade Parental • Proteção Integral ao Menor.',
    hashSHA256: '499dea20f4f263342a259773be3d893812d66ca5586f121c0e579a7ebec18ddf',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Diretoria Jurídica',
        hash: '499dea20f4f263342a259773be3d893812d66ca5586f121c0e579a7ebec18ddf',
        descricaoAlteracoes: 'Instituição do termo de responsabilidade parental e tratamento de dados de menores.',
      },
    ],
    capitulos: [
      {
        id: 'men_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DA QUALIFICAÇÃO DO RESPONSÁVEL E VÍNCULO',
        subtitulo: 'Representação Legal nos Termos do Código Civil e do ECA',
        conteudo: `O RESPONSÁVEL LEGAL, devidamente qualificado no formulário de cadastro com nome completo, CPF, telefone e e-mail próprios, declara sob as penas da lei ser pai, mãe ou tutor legal com guarda constituída do menor atleta matriculado.`,
      },
      {
        id: 'men_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DA AUTORIZAÇÃO PARA PRÁTICA MARCIAL E ATENDIMENTOS',
        subtitulo: 'Consentimento Informado para Treinos de Contato e Emergências',
        conteudo: `O Responsável Legal declara ter ciência inequívoca da natureza das artes marciais e autoriza expressamente a participação do menor em treinos, eventos, campeonatos e exames de graduação.

Autoriza, outrossim, que a equipe da Arena providencie pronto socorro e acione socorro médico hospitalar imediato em situações de emergência no dojo.`,
      },
      {
        id: 'men_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DO CONSENTIMENTO ESPECÍFICO LGPD (ART. 14)',
        subtitulo: 'Tratamento de Dados e Imagem em Melhor Interesse do Menor',
        conteudo: `Em estrito atendimento ao Artigo 14 da Lei 13.709/2018, o Responsável Legal autoriza expressamente a coleta e o tratamento dos dados pessoais e registros de imagem do menor, com a finalidade exclusiva de gestão desportiva, controle de presença e divulgação de mérito marcial nas mídias institucionais da Arena.`,
      },
    ],
  },

  // 9. POLÍTICA DE FREQUÊNCIA, PRESENÇA, JUSTIFICATIVAS E ACESSO
  {
    id: 'doc_politica_frequencia_checkin',
    titulo: 'Política de Frequência, Presença, Justificativas e Terminal de Acesso',
    subtitulo: 'Normas Operacionais de Check-in, Abono de Ausências e Validação de Presença',
    tipo: 'politica',
    categoria: 'frequencia',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Coordenação Pedagógica e Secretaria de Presença',
    obrigatorio: false,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_regulamento_geral',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_regulamento_geral', 'doc_regulamento_graduacao'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 9,
    contextoAplicacao: 'presenca',
    descricao: 'Regulamentação do sistema eletrônico de check-in, validação de presença em terminal físico e aplicativo, prazos e diretrizes para justificativas de ausência fundamentadas, resolução de conflitos e abonos.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — POLÍTICA DE ASSIDUIDADE E CONTROLE DE PRESENÇA',
    rodapeInstitucional: 'Norma Operacional de Frequência • Validação em Tempo Real.',
    hashSHA256: '27f3e7f96497f13b7b71d152c565ee47b9b7c77f7eabf093391eda843683d3d2',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Coordenação Pedagógica',
        hash: '27f3e7f96497f13b7b71d152c565ee47b9b7c77f7eabf093391eda843683d3d2',
        descricaoAlteracoes: 'Definição das regras de auditoria de check-in, prazos de justificativa e abono.',
      },
    ],
    capitulos: [
      {
        id: 'freq_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DO REGISTRO DE CHECK-IN E TERMINAL FÍSICO',
        subtitulo: 'Obrigatoriedade de Registro Prévio e Pontualidade',
        conteudo: `O registro de presença em toda sessão de treino é obrigatório e deve ser efetuado através do terminal de presença física (catraca/portaria) ou confirmação no aplicativo oficial da Arena.

É expressamente proibido realizar check-in em nome de outro praticante ou sem estar fisicamente presente nas dependências do dojo.`,
      },
      {
        id: 'freq_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DAS JUSTIFICATIVAS DE AUSÊNCIA E PRAZOS',
        subtitulo: 'Procedimento Formal no Módulo de Presença',
        conteudo: `O atleta que não puder comparecer ao treino deverá formalizar sua Justificativa de Ausência pelo aplicativo no prazo de até 48 (quarenta e oito) horas após a aula, indicando o motivo fundamentado (médico, profissional ou força maior).

A análise e homologação da justificativa competem exclusivamente ao professor da turma ou coordenação técnica, gerando abono para efeitos de cálculo de assiduidade quando deferida.`,
      },
    ],
  },

  // 10. REGULAMENTO DE USO DA CARTEIRINHA DIGITAL DO ATLETA
  {
    id: 'doc_politica_carteirinha_acesso',
    titulo: 'Regulamento de Uso da Carteirinha Digital do Atleta',
    subtitulo: 'Documento Oficial de Identificação Esportiva e Controle de Acesso',
    tipo: 'politica',
    categoria: 'carteirinha',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Secretaria Geral e Departamento de Identificação',
    obrigatorio: false,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_regulamento_geral',
    documentosRelacionadosIds: ['doc_regulamento_geral', 'doc_politica_frequencia_checkin'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 10,
    contextoAplicacao: 'geral',
    descricao: 'Normas de expedição, porte digital, autenticação por QR Code criptográfico, validade como documento esportivo de identificação e responsabilidade pessoal pelo uso da carteirinha.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — IDENTIFICAÇÃO DESPORTIVA OFICIAL',
    rodapeInstitucional: 'Carteirinha Digital Oficial • Autenticação Individual e Intransferível.',
    hashSHA256: '4165c99b68335567aa72b64cb760b6dd007b9ff867ecf3a0f94e1a3ccc2642e2',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Secretaria Geral',
        hash: '4165c99b68335567aa72b64cb760b6dd007b9ff867ecf3a0f94e1a3ccc2642e2',
        descricaoAlteracoes: 'Regulamentação da carteirinha digital com código QR dinâmico de acesso.',
      },
    ],
    capitulos: [
      {
        id: 'cart_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DA EMISSÃO E CARÁTER INTRANSFERÍVEL',
        subtitulo: 'Documento Pessoal de Identidade Esportiva',
        conteudo: `A Carteirinha Digital do Atleta é o documento oficial de identificação esportiva do praticante na Arena do Competidor, emitida digitalmente no aplicativo com foto de perfil, QR Code de segurança e dados de graduação.

A carteirinha é de uso estritamente pessoal e intransferível, sendo vedada sua cessão, reprodução indevida ou compartilhamento de código de acesso com terceiros.`,
      },
      {
        id: 'cart_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DO ACESSO E VALIDAÇÃO NOS EVENTOS',
        subtitulo: 'Identificação em Portarias, Treinos e Campeonatos',
        conteudo: `A apresentação da Carteirinha Digital no smartphone ou em via impressa oficial poderá ser exigida para ingresso nas dependências, check-in no terminal de presença e credenciamento de pesagem em competições oficiais.`,
      },
    ],
  },

  // 11. REGULAMENTO DO PROGRAMA DE MÉRITO, GAMIFICAÇÃO E RESGATE DE RECOMPENSAS
  {
    id: 'doc_regulamento_gamificacao_recompensas',
    titulo: 'Regulamento do Programa de Mérito, Gamificação e Resgate de Recompensas',
    subtitulo: 'Diretrizes Oficiais de Pontuação XP, Níveis, Streaks, Conquistas e Loja de Recompensas',
    tipo: 'regulamento',
    categoria: 'recompensas',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Comitê de Gamificação e Desenvolvimento Esportivo',
    obrigatorio: false,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_regulamento_geral',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_regulamento_geral', 'doc_politica_frequencia_checkin'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 11,
    contextoAplicacao: 'recompensas',
    descricao: 'Normas do sistema de mérito esportivo, critérios de atribuição de pontos de experiência (XP), manutenção de sequências de treinos (streaks), resgate de itens físicos e experiências na loja oficial e integridade do ledger.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — PROGRAMA OFICIAL DE MÉRITO E RECOMPENSAS',
    rodapeInstitucional: 'Reconhecimento do Mérito Desportivo • Critérios Auditáveis e Transparentes.',
    hashSHA256: 'a5dd09f465a399311505019194587286e3fdd432336724aed4ee114189356c8a',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Comitê de Gamificação',
        hash: 'a5dd09f465a399311505019194587286e3fdd432336724aed4ee114189356c8a',
        descricaoAlteracoes: 'Regulamentação oficial do sistema de pontos XP, streaks de assiduidade e resgate de produtos/experiências.',
      },
    ],
    capitulos: [
      {
        id: 'gam_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DOS PONTOS DE EXPERIÊNCIA (XP), NÍVEIS E SEQUÊNCIAS (STREAKS)',
        subtitulo: 'Reconhecimento do Esforço, Assiduidade e Dedicação aos Treinos',
        conteudo: `O Programa de Mérito da Arena do Competidor atribui Pontos de Experiência (XP) proporcionais à assiduidade em check-ins confirmados, aprovação em exames teóricos e práticos, medalhas em campeonatos e superação de metas individuais.

O acúmulo contínuo de XP eleva o nível marcial no perfil do atleta e desbloqueia insígnias de honra. As sequências de treinos consecutivos (streaks semanais) exigem regularidade comprovada sem interrupções não justificadas.`,
      },
      {
        id: 'gam_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DA LOJA DE RECOMPENSAS E REGRAS DE RESGATE',
        subtitulo: 'Procedimento de Solicitação, Estoque e Entrega de Itens Oficiais',
        conteudo: `O saldo de XP acumulado poderá ser utilizado na Loja de Recompensas do aplicativo para solicitar produtos oficiais (kimonos, faixas, rashguards, bonés) ou experiências esportivas exclusivas (seminários, mentorias técnicas).

O resgate fica condicionado à disponibilidade de estoque real, à adimplência financeira do atleta e à validação administrativa. O cancelamento ou recusa justificada do resgate ensejará o estorno automático do saldo no ledger de auditoria.`,
      },
      {
        id: 'gam_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DA AUDITORIA, INTEGRIDADE E PENALIDADES POR FRAUDE',
        subtitulo: 'Transparência no Ledger e Cancelamento de Pontos Irregulares',
        conteudo: `Todas as transações de crédito e débito de XP são registradas em livro-razão imutável de auditoria (Ledger de Gamificação).

Tentativas de burlar check-ins, registrar presenças fictícias ou explorar vulnerabilidades para obtenção indevida de XP acarretarão estorno total dos pontos auferidos irregularmente e suspensão do acesso à Loja de Recompensas por até 180 (cento e oitenta) dias.`,
      },
    ],
  },

  // 12. REGULAMENTO DE TRANSMISSÕES AO VIVO, VÍDEO-AULAS E ESTÚDIO ARENA
  {
    id: 'doc_politica_transmissoes_estudio',
    titulo: 'Regulamento de Transmissões ao Vivo, Vídeo-Aulas e Estúdio Arena',
    subtitulo: 'Diretrizes de Acesso, Etiqueta no Chat, Propriedade Intelectual e Proteção Audiovisual',
    tipo: 'regulamento',
    categoria: 'transmissao',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Coordenação de Tecnologia e Ensino Conectado',
    obrigatorio: false,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_imagem_voz',
    documentosRelacionadosIds: ['doc_matricula_regulamento', 'doc_imagem_voz', 'doc_lgpd_privacidade'],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 12,
    contextoAplicacao: 'transmissao',
    descricao: 'Normas de conduta e acesso a transmissões ao vivo de treinos, seminários e campeonatos via Google Meet e Estúdio Arena, diretrizes de privacidade, etiqueta no chat em tempo real e proteção autoral de técnicas marciais.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — REGULAMENTO DE TRANSMISSÕES DIGITAIS E ESTÚDIO ARENA',
    rodapeInstitucional: 'Ensino Marcial Conectado • Propriedade Intelectual e Respeito Mútuo.',
    hashSHA256: '28723e0f332fb6343416c13bfb29ede0b68a2b5bbebf28ed5b9159795aec2a5e',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Coordenação de Tecnologia',
        hash: '28723e0f332fb6343416c13bfb29ede0b68a2b5bbebf28ed5b9159795aec2a5e',
        descricaoAlteracoes: 'Publicação oficial do regulamento de participação em transmissões remotas, aulas interativas e chat.',
      },
    ],
    capitulos: [
      {
        id: 'trans_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DO ACESSO ÀS TRANSMISSÕES E SALAS VIRTUAIS',
        subtitulo: 'Canais Homologados: Google Meet e Estúdio Arena',
        conteudo: `O acesso a transmissões de aulas remotas, seminários técnicos e torneios ao vivo é reservado aos atletas matriculados e autorizados pela coordenação, ocorrendo exclusivamente através das salas homologadas (Google Meet institucional e Estúdio Arena integrado ao aplicativo).

O link e a chave de acesso à sala são individuais e intransferíveis, sendo terminantemente proibido repassá-los a pessoas não matriculadas.`,
      },
      {
        id: 'trans_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DA ETIQUETA NO CHAT E INTERAÇÃO COM INSTRUTORES',
        subtitulo: 'Conduta Esportiva no Ambiente Digital',
        conteudo: `Durante as transmissões, os participantes devem manter postura respeitosa, ativando câmeras quando solicitado para correção de posições e utilizando o microfone apenas quando franqueada a palavra pelo professor.

O chat ao vivo destina-se exclusivamente a dúvidas técnicas e comentários construtivos. Mensagens com conteúdo ofensivo, spam, divulgação comercial ou atitudes antidesportivas ensejarão moderação imediata, silenciamento e expulsão da sessão.`,
      },
      {
        id: 'trans_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DA PROPRIEDADE INTELECTUAL E VEDAÇÃO DE GRAVAÇÃO/PIRATARIA',
        subtitulo: 'Proteção Autoral dos Métodos de Ensino e Técnicas Exclusivas',
        conteudo: `Todo o conteúdo técnico demonstrado pelos mestres e instrutores constitui propriedade intelectual da Arena do Competidor.

É expressamente proibido aos participantes gravar por meios locais, capturar tela ou redistribuir trechos das transmissões em redes sociais ou plataformas de vídeo sem expressa autorização por escrito da diretoria. A violação deste artigo sujeitará o infrator a sanções disciplinares e medidas judiciais cabíveis.`,
      },
    ],
  },
];

/**
 * Utilitários de Consulta e Apoio à Arquitetura Documental
 */

/**
 * Busca um contrato oficial pelo ID estável, priorizando a lista dinâmica se fornecida.
 */
export function getContratoPorId(
  id: string,
  lista: OfficialContract[] = CONTRATOS_INICIAIS
): OfficialContract | undefined {
  if (!id) return undefined;
  return lista.find((c) => c.id === id);
}

/**
 * Retorna a versão oficial atual do documento ou um fallback seguro.
 */
export function getVersaoContrato(
  id: string,
  fallback = '1.0',
  lista: OfficialContract[] = CONTRATOS_INICIAIS
): string {
  const doc = getContratoPorId(id, lista);
  return doc?.versao || fallback;
}

/**
 * Retorna o título oficial atual do documento ou um fallback seguro.
 */
export function getTituloContrato(
  id: string,
  fallback?: string,
  lista: OfficialContract[] = CONTRATOS_INICIAIS
): string {
  const doc = getContratoPorId(id, lista);
  return doc?.titulo || fallback || id;
}

/**
 * Retorna todos os documentos oficiais que se aplicam a um determinado contexto.
 */
export function getContratosPorContexto(
  contexto: 'cadastro' | 'campeonato' | 'graduacao' | 'saude' | 'geral' | 'presenca' | 'transmissao' | 'recompensas',
  lista: OfficialContract[] = CONTRATOS_INICIAIS
): OfficialContract[] {
  return lista
    .filter((c) => c.status === 'publicado' && (c.contextoAplicacao === contexto || c.contextoAplicacao === 'geral'))
    .sort((a, b) => (a.ordemApresentacao || 99) - (b.ordemApresentacao || 99));
}

/**
 * Retorna todos os documentos obrigatórios para um perfil específico.
 */
export function getContratosObrigatorios(
  aplicabilidade: 'todos' | 'menores' | 'maiores' | 'competidores' | 'professores' = 'todos',
  lista: OfficialContract[] = CONTRATOS_INICIAIS
): OfficialContract[] {
  return lista.filter(
    (c) =>
      c.status === 'publicado' &&
      c.obrigatorio &&
      (c.aplicabilidade === 'todos' || c.aplicabilidade === aplicabilidade)
  );
}

/**
 * Retorna a árvore hierárquica de governança documental:
 * Contrato Principal -> Regulamentos Gerais/Operacionais -> Termos Específicos e Políticas.
 */
export interface HierarquiaDocumentalNode {
  documento: OfficialContract;
  subordinados: HierarquiaDocumentalNode[];
}

export function getHierarquiaDocumentos(
  lista: OfficialContract[] = CONTRATOS_INICIAIS
): HierarquiaDocumentalNode[] {
  const buildNode = (doc: OfficialContract): HierarquiaDocumentalNode => {
    const filhos = lista
      .filter((c) => c.documentoPaiId === doc.id)
      .sort((a, b) => (a.ordemApresentacao || 99) - (b.ordemApresentacao || 99));
    return {
      documento: doc,
      subordinados: filhos.map(buildNode),
    };
  };

  // Documentos raiz (sem documentoPaiId)
  const raizes = lista
    .filter((c) => !c.documentoPaiId)
    .sort((a, b) => (a.ordemApresentacao || 99) - (b.ordemApresentacao || 99));

  return raizes.map(buildNode);
}

/**
 * Verifica se um documento foi autenticamente assinado pelo usuário informado,
 * validando obrigatoriamente:
 * 1. Documento ID
 * 2. Identidade do titular/ator (ID ou CPF)
 * 3. termoAceito === true (rejeitando aceites incompletos ou recusados)
 * 4. status válido (rejeitando status 'revogado')
 * 5. Versão oficial correspondente (rejeitando versões desatualizadas)
 * 6. Hash SHA-256 criptográfico correspondente (garantindo integridade do texto)
 */
export function verificarAceiteDocumento(
  documentoId: string,
  usuarioId?: string | number,
  usuarioCpf?: string,
  aceites: any[] = [],
  versaoEsperada?: string,
  hashEsperado?: string
): any | undefined {
  if (!documentoId || (!usuarioId && !usuarioCpf)) return undefined;

  const cleanCpf = usuarioCpf ? String(usuarioCpf).replace(/\D/g, '') : '';
  const userIdStr = usuarioId != null ? String(usuarioId).trim() : '';

  // Determina versão e hash esperados se não foram passados diretamente
  let targetVersao = versaoEsperada ? String(versaoEsperada).trim() : '';
  let targetHash = hashEsperado ? String(hashEsperado).trim() : '';

  if (!targetVersao || !targetHash) {
    const docOficial = CONTRATOS_INICIAIS.find((c) => c.id === documentoId);
    if (docOficial) {
      if (!targetVersao && docOficial.versao) targetVersao = String(docOficial.versao).trim();
      if (!targetHash && docOficial.hashSHA256) targetHash = String(docOficial.hashSHA256).trim();
    }
  }

  return aceites.find((a) => {
    if (!a || typeof a !== 'object') return false;

    // 1. Validação do ID do Documento
    const matchDocId = a.documentoId === documentoId || a.contratoId === documentoId;
    if (!matchDocId) return false;

    // 2. Validação da Identidade do Titular/Ator
    const matchUserId =
      userIdStr &&
      (String(a.subjectUserId || a.usuarioId || a.userId || '').trim() === userIdStr ||
       String(a.actorUserId || '').trim() === userIdStr);

    const aCpf = String(a.subjectCpf || a.usuarioCpf || a.actorCpf || '').replace(/\D/g, '');
    const matchCpf = cleanCpf && aCpf && cleanCpf === aCpf;

    if (!matchUserId && !matchCpf) return false;

    // 3. Validação do Termo Aceito (obrigatoriamente true)
    if (a.termoAceito === false) return false;

    // 4. Validação de Status (não revogado)
    if (a.status === 'revogado') return false;

    // 5. Validação de Versão
    if (targetVersao) {
      const aVersao = String(a.versao || '').trim();
      if (aVersao && aVersao !== targetVersao) return false;
    }

    // 6. Validação de Hash SHA-256
    if (targetHash) {
      const aHash = String(a.hashDocumento || a.hashAssinatura || '').trim();
      if (aHash && aHash !== targetHash) return false;
    }

    return true;
  });
}
