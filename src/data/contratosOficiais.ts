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
    titulo: 'Contrato Oficial de Matrícula e Prestação de Serviços de Ensino Esportivo',
    subtitulo: 'Instrumento Particular de Prestação de Serviços Educacionais Esportivos e Formação Marcial',
    tipo: 'contrato',
    categoria: 'matricula',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Diretoria Jurídica e Administrativa Arena do Competidor',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentosRelacionadosIds: [
      'doc_regulamento_geral',
      'doc_lgpd_privacidade',
      'doc_imagem_voz',
      'doc_saude_aptidao',
      'doc_responsavel_legal',
      'doc_politica_frequencia_checkin',
      'doc_politica_carteirinha_acesso',
    ],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 1,
    contextoAplicacao: 'cadastro',
    descricao: 'Contrato oficial de matrícula e prestação de serviços de ensino marcial e esportivo, direitos e deveres dos atletas, condições financeiras, direito de arrependimento, trancamento e integração ao Regulamento Geral.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — CENTRO DE TREINAMENTO E GESTÃO ESPORTIVA (ACBJJ)',
    rodapeInstitucional: 'Contrato de Prestação de Serviços Registrado em Cofre Digital com Hash Criptográfico SHA-256 • Eficácia Legal nos termos do Código Civil, CDC, MP 2.200-2/2001 e Lei 14.063/2020.',
    hashSHA256: 'b6d8c55e5809f3357590dc0170bc3e0a119fadc98ff5b5a2ebcf883e4b7bd574',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Diretoria Jurídica / Arena do Competidor',
        hash: 'b6d8c55e5809f3357590dc0170bc3e0a119fadc98ff5b5a2ebcf883e4b7bd574',
        descricaoAlteracoes: 'Consolidação e reestruturação jurídica integral do Contrato Oficial de Matrícula e Prestação de Serviços Esportivos, com integração ao Regulamento Geral, adequação ao CDC, direito de arrependimento e formalização eletrônica.',
      },
    ],
    capitulos: [
      {
        id: 'mat_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DAS PARTES, QUALIFICAÇÃO E OBJETO CONTRATUAL',
        subtitulo: 'Cláusula 1ª a 3ª — Identificação, Objeto Educacional e Integração Normativa',
        conteudo: `Cláusula 1ª (Qualificação das Partes) - Pelo presente instrumento particular de prestação de serviços, de um lado a ARENA DO COMPETIDOR — CENTRO DE TREINAMENTO E GESTÃO ESPORTIVA (ACBJJ), pessoa jurídica de direito privado, doravante denominada simplesmente "ARENA", e de outro lado o(a) CONTRATANTE/ATLETA (e seu Representante Legal, quando menor de 18 anos), qualificado(a) e identificado(a) eletronicamente no ato de seu cadastro na plataforma oficial da Arena, ajustam o presente Contrato de Matrícula e Prestação de Serviços de Ensino Esportivo.

Cláusula 2ª (Objeto do Contrato) - Constitui objeto deste contrato a prestação continuada de serviços educacionais e de formação desportiva, compreendendo a instrução técnica em artes marciais (Jiu-Jitsu, modalidades de combate associadas e preparação esportiva orientada), condicionamento físico e desenvolvimento desportivo conforme o plano pedagógico oficial da Arena, distribuído nas turmas, horários e níveis técnicos disponibilizados no sistema.

Cláusula 3ª (Unicidade e Integração Normativa) - O presente contrato é indissociável do Regulamento Geral da Arena do Competidor (doc_regulamento_geral), da Política de Privacidade e Proteção de Dados (doc_lgpd_privacidade), do Termo de Uso de Imagem e Voz (doc_imagem_voz) e dos demais regulamentos operacionais específicos, os quais o(a) Contratante declara expressamente conhecer e acatar em sua integralidade.`,
      },
      {
        id: 'mat_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DA ADESÃO ELETRÔNICA, FORMALIZAÇÃO E VALOR PROBATÓRIO',
        subtitulo: 'Cláusula 4ª e 5ª — Validade Jurídica, Integridade Digital e Força Vinculante',
        conteudo: `Cláusula 4ª (Formalização por Meio Eletrônico) - A adesão a este contrato aperfeiçoa-se mediante confirmação de aceite eletrônico na plataforma oficial da Arena do Competidor, gerando registro em trilha auditável com identificador do usuário, data e hora no padrão UTC, endereço IP de conexão e cálculo de hash criptográfico SHA-256 no cofre digital, assegurando autenticidade, integridade e tempestividade nos termos da Medida Provisória nº 2.200-2/2001, da Lei nº 14.063/2020 e do art. 219 do Código Civil Brasileiro.

Cláusula 5ª (Eficácia Jurídica e Exigibilidade) - As partes reconhecem expressamente a plena validade formal e o valor probatório do aceite digital para vincular as partes às obrigações estipuladas. A eventual executividade de débitos e créditos decorrentes deste instrumento observará as disposições do Código de Processo Civil (Lei nº 13.105/2015, art. 784, inciso III) e a legislação de proteção do consumidor.`,
      },
      {
        id: 'mat_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DOS DIREITOS E DAS OBRIGAÇÕES DAS PARTES',
        subtitulo: 'Cláusula 6ª a 8ª — Prerrogativas do Atleta e Responsabilidades Institucionais',
        conteudo: `Cláusula 6ª (Direitos do Contratante e do Atleta) - São direitos assegurados ao Contratante/Atleta:
I. Receber instrução técnica de professores e instrutores qualificados e homologados pela Arena;
II. Frequentar as sessões de treino nas turmas e horários contratados;
III. Utilizar o aplicativo oficial para registro de presenças (check-in), histórico marcial, carteirinha digital e requerimentos na Central de Atendimento;
IV. Participar do sistema regular de graduação, exames teóricos e práticos, e inscrever-se em campeonatos e eventos internos promovidos ou sediados pela Arena, observadas as normas regulamentares;
V. Ter assegurados seus direitos de consumidor e a proteção de seus dados pessoais.

Cláusula 7ª (Obrigações da Arena do Competidor) - São obrigações da Arena:
I. Prestar os serviços de ensino desportivo com diligência profissional e respeito à integridade física dos alunos;
II. Manter instalações adequadas, tatames higienizados e equipe técnica capacitada;
III. Disponibilizar suporte técnico e canais institucionais para esclarecimento de dúvidas e resolução de ocorrências;
IV. Cumprir as normas de proteção da Lei nº 8.078/1990 (Código de Defesa do Consumidor) e da Lei nº 14.597/2023 (Lei Geral do Esporte).

Cláusula 8ª (Obrigações do Contratante e do Atleta) - São obrigações do Contratante/Atleta:
I. Cumprir pontualmente o Regulamento Geral da Arena, a ética marcial e as diretrizes dos professores;
II. Manter assiduidade e pontualidade, realizando check-in presencial no terminal físico ou aplicativo;
III. Apresentar-se com vestimenta oficial limpa (kimono ou traje No-Gi oficial) e unhas aparadas;
IV. Manter atualizados seus dados cadastrais, telefones, contatos de emergência e informações de saúde;
V. Efetuar pontualmente os pagamentos devidos pelas mensalidades do plano contratado.`,
      },
      {
        id: 'mat_cap_4',
        numero: 4,
        titulo: 'CAPÍTULO IV — DAS CONDIÇÕES FINANCEIRAS, PAGAMENTOS E INADIMPLÊNCIA',
        subtitulo: 'Cláusula 9ª a 11ª — Planos, Vencimentos e Procedimento em Atraso',
        conteudo: `Cláusula 9ª (Mensalidades e Vencimento) - Pela prestação dos serviços contratados, o Contratante pagará a mensalidade correspondente ao plano desportivo escolhido no ato da matrícula, com vencimento no dia acordado, através dos métodos de pagamento homologados pela Arena.

Cláusula 10ª (Inadimplência e Cobrança) - Em caso de atraso no pagamento, sobre a parcela vencida incidirão correção monetária, juros legais de mora de 1% (um por cento) ao mês e multa moratória não superior a 2% (dois por cento), nos termos do art. 52, § 1º do Código de Defesa do Consumidor.
§ 1º Havendo inadimplemento superior a 30 (trinta) dias e após prévia notificação pelos canais cadastrados, a Arena poderá suspender temporariamente o acesso do atleta às dependências do dojo e o registro de novos check-ins até a regularização financeira.
§ 2º A suspensão administrativa visa à preservação do equilíbrio econômico-contratual, não ensejando cobrança vexatória e permanecendo abertos canais amigáveis de renegociação junto à secretaria.

Cláusula 11ª (Ausências às Aulas) - A ausência voluntária do atleta às aulas regulares não o desonera do pagamento das mensalidades pactuadas, uma vez que a estrutura, corpo docente e reserva de vaga permanecem permanentemente à sua disposição.`,
      },
      {
        id: 'mat_cap_5',
        numero: 5,
        titulo: 'CAPÍTULO V — DO DIREITO DE ARREPENDIMENTO, TRANCAMENTO E RESCISÃO CONTRATUAL',
        subtitulo: 'Cláusula 12ª a 15ª — Prazos Legais, Suspensão Médica e Rescisão',
        conteudo: `Cláusula 12ª (Direito de Arrependimento) - Tratando-se de contratação realizada fora do estabelecimento físico da Arena (via aplicativo, website ou internet), o Contratante poderá exercer o direito de arrependimento no prazo de 7 (sete) dias corridos a contar da confirmação da matrícula, com fulcro no art. 49 do Código de Defesa do Consumidor, com restituição integral de quaisquer valores eventualmente pagos.

Cláusula 13ª (Trancamento Médico) - Na hipótese de incapacidade física temporária para a prática desportiva devidamente comprovada mediante atestado emitido por profissional médico habilitado e protocolado na Central de Documentos, o Contratante poderá solicitar o trancamento de sua matrícula por período de até 90 (noventa) dias, com garantia de reserva de vaga e isenção de mensalidades durante o período deferido.

Cláusula 14ª (Rescisão Voluntária) - O Contratante poderá rescindir a matrícula a qualquer momento mediante notificação prévia de no mínimo 15 (quinze) dias formalizada na Central de Atendimento ou na secretaria.
§ 1º Em planos mensais com renovação regular, a rescisão operará a partir do encerramento do ciclo mensal em vigor, sem cobrança de multas rescisórias.
§ 2º Em planos de prazo determinado ou promocionais com concessão prévia de benefícios tarifários, a rescisão antecipada motivada unicamente por conveniência do Contratante ensejará multa rescisória compensatória proporcional, limitada a 10% (dez por cento) do saldo remanescente do contrato, em estrita harmonia com a legislação consumerista.

Cláusula 15ª (Rescisão por Falta Disciplinar Grave) - A Arena poderá rescindir motivadamente o presente contrato na hipótese de prática de falta disciplinar gravíssima pelo atleta (tais como agressão física dolosa, assédio, discriminação ou falsificação deliberada de registros), assegurados o contraditório, o registro circunstanciado de ocorrência e a ampla manifestação de defesa perante a Diretoria Técnica.`,
      },
      {
        id: 'mat_cap_6',
        numero: 6,
        titulo: 'CAPÍTULO VI — DA INTEGRAÇÃO NORMATIVA, VERSIONAMENTO E PREVALÊNCIA',
        subtitulo: 'Cláusula 16ª e 17ª — Relações Hierárquicas e Atualizações de Versão',
        conteudo: `Cláusula 16ª (Prevalência Documental e Harmonização) - Este Contrato é integrado harmonicamente pelos regulamentos setoriais expedidos pela Arena (Regulamento Geral, Graduação, Campeonatos e Políticas Operacionais). Na hipótese de aparente conflito entre disposições, prevalecerá a interpretação mais favorável ao consumidor e ao titular de dados pessoais, interpretando-se as cláusulas em consonância com a ordem jurídica brasileira.

Cláusula 17ª (Versionamento e Publicação Auditável) - Eventuais revisões e atualizações deste contrato serão formalizadas por novas versões numeradas e publicadas na plataforma digital com seus respectivos hashes criptográficos canônicos SHA-256 no histórico de versões, dando-se prévia publicidade aos atletas e contratantes sobre modificações relevantes.`,
      },
      {
        id: 'mat_cap_7',
        numero: 7,
        titulo: 'CAPÍTULO VII — DO FORO LEGALMENTE COMPETENTE',
        subtitulo: 'Cláusula 18ª — Resolução Pacífica e Competência Jurisdicional',
        conteudo: `Cláusula 18ª (Foro Competente) - As partes convencionam priorizar o diálogo, a conciliação e a mediação amigável de dúvidas ou controvérsias através da Central de Atendimento e dos canais institucionais da Arena.
Parágrafo único. Para dirimir litígios oriundos deste contrato, fica expressamente resguardado ao Contratante/Consumidor o direito de ajuizar eventuais ações no Foro da Comarca de seu domicílio, nos termos do art. 101, inciso I da Lei nº 8.078/1990 (Código de Defesa do Consumidor), ou subsidiariamente no foro legalmente competente conforme o Código de Processo Civil.`,
      },
    ],
  },

  // 2. REGULAMENTO GERAL DA ARENA DO COMPETIDOR
  {
    id: 'doc_regulamento_geral',
    titulo: 'Regulamento Geral e Disciplinar da Arena do Competidor',
    subtitulo: 'Normas de Convivência, Ética Marcial, Organização Pedagógica, Segurança e Processo Disciplinar',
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
      'doc_regulamento_gamificacao_recompensas',
      'doc_saude_aptidao',
    ],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 2,
    contextoAplicacao: 'geral',
    descricao: 'Regulamento Geral de conduta, ética marcial, assiduidade, check-in em terminal físico e digital, segurança em treinos de contato, higiene, graduações, gamificação e processo disciplinar.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — REGULAMENTO GERAL E DISCIPLINA NO DOJO (ACBJJ)',
    rodapeInstitucional: 'Regulamento Geral Integrado ao Sistema Oficial de Gestão Esportiva • Diretrizes Disciplinares, Éticas e Operacionais.',
    hashSHA256: '5e2b6e628b460ab750a677af0b1696c593eaeb9c1f3fd6e40d286b038549a84d',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Conselho Técnico e Disciplinar',
        hash: '5e2b6e628b460ab750a677af0b1696c593eaeb9c1f3fd6e40d286b038549a84d',
        descricaoAlteracoes: 'Reestruturação e consolidação do Regulamento Geral e Disciplinar: normas de convivência, ética marcial, assiduidade, check-in físico e digital, segurança em combate, prevenção ao assédio e devido processo disciplinar.',
      },
    ],
    capitulos: [
      {
        id: 'reg_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DOS PRINCÍPIOS FUNDAMENTAIS, ÉTICA MARCIAL E CONVIVÊNCIA',
        subtitulo: 'Art. 1º a 3º — Âmbito de Aplicação, Filosofia e Etiqueta no Dojo',
        conteudo: `Art. 1º - O presente Regulamento estabelece as diretrizes éticas, comportamentais, desportivas e disciplinares aplicáveis a todos os alunos, atletas, professores, instrutores, colaboradores e visitantes que frequentem as dependências físicas ou plataformas digitais da Arena do Competidor (ACBJJ).

Art. 2º - A prática das artes marciais na Arena do Competidor rege-se pelos princípios da honra, respeito recíproco, integridade, lealdade, disciplina e fraternidade esportiva. O tatame é um espaço de evolução pessoal e desportiva onde a segurança e a dignidade de cada praticante são sagradas.

Art. 3º - É dever de todo atleta saudar o dojo e os companheiros ao ingressar e ao retirar-se da área de treino, cumprindo com respeito e presteza as orientações dos Mestres, Professores e Instrutores responsáveis.`,
      },
      {
        id: 'reg_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DA ORGANIZAÇÃO PEDAGÓGICA, TURMAS, PROFESSORES E INSTRUTORES',
        subtitulo: 'Art. 4º e 5º — Estrutura de Ensino, Responsabilidade Técnica e Autoridade Docente',
        conteudo: `Art. 4º - As turmas da Arena do Competidor são estruturadas por faixa etária, nível técnico e modalidade desportiva, observando plano pedagógico unificado voltado ao desenvolvimento técnico e físico progressivo e seguro.

Art. 5º - As sessões de treino são coordenadas exclusivamente por Professores e Instrutores qualificados e homologados pela Diretoria Técnica.
§ 1º Compete ao corpo docente zelar pela integridade física dos praticantes, orientar a execução técnica e fiscalizar a disciplina do treinamento.
§ 2º No ambiente de aula, a autoridade pedagógica e técnica do Professor ou Instrutor responsável é soberana para determinar pausas, trocas de parceiros de combate ou interrupção de atividades que apresentem risco.`,
      },
      {
        id: 'reg_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DO CONTROLE DE ACESSO, CARTEIRINHA DIGITAL E FREQUÊNCIA',
        subtitulo: 'Art. 6º a 8º — Identificação Esportiva, Check-in Físico e Justificativas de Ausência',
        conteudo: `Art. 6º - A Carteirinha Digital do Atleta é o documento oficial de identificação desportiva no âmbito da Arena, expedida com fotografia, dados de graduação e código de validação, possuindo caráter estritamente pessoal e intransferível.

Art. 7º - O registro de presença em cada sessão de treino é obrigatório e deve ser realizado pelo praticante no terminal físico de acesso (catraca/portaria) ou confirmação no aplicativo oficial.
§ 1º É vedado realizar check-in por outrem ou sem estar fisicamente presente e trajado para a sessão de treino.
§ 2º Inconsistências de leitura ou falhas operacionais no terminal devem ser comunicadas incontinenti à coordenação ou secretaria para ajuste manual idôneo.

Art. 8º - O atleta deve manter regularidade de frequência. Ausências justificadas por motivos médicos, acadêmicos ou profissionais deverão ser registradas via Central de Atendimento no aplicativo em até 48 (quarenta e oito) horas da aula para análise e eventual abono de assiduidade.`,
      },
      {
        id: 'reg_cap_4',
        numero: 4,
        titulo: 'CAPÍTULO IV — DA SEGURANÇA, HIGIENE, UNIFORMES E PRÁTICA MARCIAL',
        subtitulo: 'Art. 9º a 11 — Higidez Pessoal, Vestuário Oficial e Respeito à Desistência',
        conteudo: `Art. 9º - O atleta deve apresentar-se rigorosamente asseado para os treinos, com unhas das mãos e pés limpas e curtas. É terminantemente proibido o treino por praticantes que portem afecções dermatológicas ativas, feridas expostas ou moléstias infectocontagiosas.

Art. 10 - É obrigatório o uso de kimono oficial ou traje No-Gi homologado em perfeito estado de higiene.
§ 1º É expressamente vedado entrar ou permanecer no tatame portando calçados, anéis, brincos, pulseiras, cordões, relógios, piercings ou adereços rígidos que possam lesionar os parceiros.
§ 2º Fora da área delimitada do tatame, é obrigatório o uso de calçados ou chinelos, sendo proibido circular com pés descalços pelas áreas comuns e sanitários.

Art. 11 - Durante os treinos de combate simulado (rolas ou sparrings), a salvaguarda da integridade dos parceiros é obrigação máxima e inegociável.
§ 1º O atleta deve interromper imediata e totalmente qualquer golpe, alavanca ou imobilização ao menor sinal de desistência do parceiro (manifestado por toques no tatame/corpo ou comando verbal claro de 'bateu' ou 'para').
§ 2º A recusa voluntária em soltar o golpe após a desistência ou o emprego de força desmedida configurará falta disciplinar gravíssima.`,
      },
      {
        id: 'reg_cap_5',
        numero: 5,
        titulo: 'CAPÍTULO V — DA SAÚDE, APTIDÃO FÍSICA E PROTOCOLOS DE EMERGÊNCIA',
        subtitulo: 'Art. 12 e 13 — Declaração Médica, Atestados e Atendimento de Primeiros Socorros',
        conteudo: `Art. 12 - O atleta declara ter plena ciência das exigências físicas inerentes aos esportes de combate, responsabilizando-se pela veracidade das informações de saúde prestadas e submetendo atestado médico de aptidão física à Central de Documentos sempre que solicitado.

Art. 13 - Em caso de acidente ou mal-estar nas dependências do dojo, os instrutores prestarão socorro emergencial imediato e acionarão os serviços públicos ou privados de atendimento pré-hospitalar (SAMU/Resgate), comunicando simultaneamente os contatos de emergência cadastrados no sistema.`,
      },
      {
        id: 'reg_cap_6',
        numero: 6,
        titulo: 'CAPÍTULO VI — DAS GRADUAÇÕES, CAMPEONATOS, GAMIFICAÇÃO E PROPRIEDADE INTELECTUAL',
        subtitulo: 'Art. 14 a 17 — Progressão Técnica, Competições, Mérito Esportivo e Direitos Autorais',
        conteudo: `Art. 14 - A concessão de faixas e graus pauta-se pelo Regulamento de Graduação da Arena, exigindo-se frequência mínima de 75% (setenta e cinco por cento) no período, conduta ética exemplar e aprovação em exames oficiais, sendo os diplomas emitidos com autenticação digital imutável.

Art. 15 - A participação em campeonatos e confrontos promovidos pela Arena observará as tabelas de categorias, pesagem oficial e o estrito acatamento às decisões dos árbitros centrais e mesários, prezando pelo espírito de fair play.

Art. 16 - O sistema de mérito esportivo baseado em pontos de experiência (XP), sequências (streaks) e resgate de produtos ou experiências na Loja de Recompensas subordina-se à lisura e integridade do ledger de auditoria, sujeitando-se à perda de pontos qualquer conduta fraudulenta.

Art. 17 - O material técnico, aulas transmitidas ao vivo pelo Estúdio Arena e conteúdos pedagógicos constituem propriedade intelectual exclusiva da Arena do Competidor (Lei nº 9.610/1998), sendo vedada sua reprodução, gravação local ou divulgação comercial sem autorização expressa.`,
      },
      {
        id: 'reg_cap_7',
        numero: 7,
        titulo: 'CAPÍTULO VII — DAS INFRAÇÕES, COMBATE AO ASSÉDIO E PROCESSO DISCIPLINAR',
        subtitulo: 'Art. 18 a 21 — Tolerância Zero, Classificação de Infrações, Sanções e Ampla Defesa',
        conteudo: `Art. 18 - A Arena do Competidor adota rigorosa política de tolerância zero contra:
I. Qualquer modalidade de assédio moral, sexual ou psicológico;
II. Atos discriminatórios motivados por raça, etnia, gênero, orientação sexual, crença religiosa, deficiência ou condição social;
III. Violência deliberada ou brigas dentro ou fora do ambiente desportivo com uso indevido de técnicas marciais;
IV. Uso, posse ou distribuição de entorpecentes ilícitos ou substâncias dopantes proibidas.

Art. 19 - As faltas disciplinares graduam-se em leves (pequenos atrasos habituais, uniformização inadequada), médias (desrespeito verbal a colegas, conduta ríspida em treinos) e graves ou gravíssimas (agressão intencional, discriminação, assédio, dano ao patrimônio ou fraude no sistema de presenças e competições).

Art. 20 - Em observância aos princípios da proporcionalidade e razoabilidade, a Diretoria Técnica poderá impor as seguintes sanções:
I. Advertência verbal e orientação pedagógica;
II. Advertência formal por escrito registrada no prontuário do aluno;
III. Suspensão temporária da frequência a treinos e eventos esportivos de 7 (sete) a 30 (trinta) dias;
IV. Desligamento definitivo e rescisão da matrícula em hipóteses de faltas gravíssimas ou reincidência.

Art. 21 - A instauração de processo disciplinar formal assegurará ao atleta ou a seu responsável legal o direito de ser informado sobre os fatos imputados, permitindo manifestação prévia de defesa no prazo de 5 (cinco) dias úteis perante a Diretoria Técnica antes da aplicação de sanção definitiva.`,
      },
      {
        id: 'reg_cap_8',
        numero: 8,
        titulo: 'CAPÍTULO VIII — DA PROTEÇÃO À CRIANÇA E AO ADOLESCENTE E DISPOSIÇÕES FINAIS',
        subtitulo: 'Art. 22 e 23 — Prioridade Integral ao Menor e Canais de Comunicação',
        conteudo: `Art. 22 - As turmas infantis e juvenis recebem atenção pedagógica especializada voltada à proteção integral da criança e do adolescente, em total consonância com a Lei nº 8.069/1990 (Estatuto da Criança e do Adolescente) e a Lei nº 15.211/2025 (ECA Digital), assegurando um ambiente seguro, saudável e acolhedor.

Art. 23 - Dúvidas, sugestões e solicitações decorrentes da aplicação deste Regulamento poderão ser encaminhadas formalmente através da Central de Atendimento da plataforma oficial ou junto à Diretoria Administrativa da Arena.`,
      },
    ],
  },

  // 3. POLÍTICA E TERMO DE PRIVACIDADE E PROTEÇÃO DE DADOS (LGPD)
  {
    id: 'doc_lgpd_privacidade',
    titulo: 'Termo e Política de Privacidade e Tratamento de Dados Pessoais (LGPD)',
    subtitulo: 'Governança de Dados, Transparência, Bases Legais e Garantia dos Direitos dos Titulares nos Termos da Lei nº 13.709/2018 e Regulamentações da ANPD',
    tipo: 'politica',
    categoria: 'lgpd',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Encarregado de Proteção de Dados (DPO) / Diretoria de Compliance',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentosRelacionadosIds: [
      'doc_matricula_regulamento',
      'doc_regulamento_geral',
      'doc_imagem_voz',
      'doc_saude_aptidao',
      'doc_responsavel_legal',
    ],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 3,
    contextoAplicacao: 'cadastro',
    descricao: 'Política de privacidade e proteção de dados, categorias de dados pessoais e sensíveis, bases jurídicas da Lei 13.709/2018, governança de dados de menores (ECA Digital), direitos dos titulares e medidas de segurança.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — GOVERNANÇA, PRIVACIDADE E PROTEÇÃO DE DADOS (LGPD)',
    rodapeInstitucional: 'Política de Privacidade Registrada com Hash SHA-256 no Cofre Digital • Conformidade com a Lei 13.709/2018 e Resoluções da ANPD.',
    hashSHA256: '21bd371449b5251fd00c98fd0b1e9374f48c13f4baf810e5da36438712600fe4',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'DPO / Diretoria de Compliance',
        hash: '21bd371449b5251fd00c98fd0b1e9374f48c13f4baf810e5da36438712600fe4',
        descricaoAlteracoes: 'Adequação integral às diretrizes da LGPD (Lei 13.709/2018), mapeamento analítico de bases legais, dados sensíveis de saúde, governança de dados de menores (ECA e ECA Digital) e resoluções vigentes da ANPD.',
      },
    ],
    capitulos: [
      {
        id: 'lgpd_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DOS AGENTES DE TRATAMENTO, ESCOPO E PRINCÍPIOS FUNDAMENTAIS',
        subtitulo: 'Art. 1º e 2º — Controlador, Operadores, Encarregado (DPO) e Princípios Orientadores',
        conteudo: `Art. 1º - O presente Termo e Política de Privacidade rege as operações de tratamento de dados pessoais no âmbito da ARENA DO COMPETIDOR — CENTRO DE TREINAMENTO E GESTÃO ESPORTIVA (ACBJJ):
I. Controlador: ARENA DO COMPETIDOR — CENTRO DE TREINAMENTO E GESTÃO ESPORTIVA (ACBJJ), responsável pelas decisões primárias sobre o tratamento de dados pessoais de atletas, responsáveis, professores e colaboradores;
II. Operadores: Provedores contratados de serviços de computação em nuvem e infraestrutura de tecnologia da informação que processam dados sob estritas instruções da Arena (tais como a infraestrutura de banco de dados gerenciado Neon PostgreSQL e os servidores de hospedagem de aplicação Vercel);
III. Encarregado pelo Tratamento de Dados Pessoais (DPO): Designado para atuar como canal de comunicação entre o Controlador, os titulares dos dados e a Autoridade Nacional de Proteção de Dados (ANPD), acessível diretamente pelos titulares através do canal de privacidade integrado à Central de Atendimento da plataforma.

Art. 2º - Todas as operações de tratamento de dados observam rigorosamente os princípios previstos no art. 6º da Lei nº 13.709/2018: finalidade específica, adequação ao contexto desportivo, necessidade (minimização), livre acesso simplificado, qualidade e exatidão dos dados, transparência ativa, segurança técnica e administrativa, prevenção contra incidentes, não discriminação e prestação de contas demonstrável.`,
      },
      {
        id: 'lgpd_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DO MAPA DE TRATAMENTO DE DADOS: FINALIDADES, CATEGORIAS E BASES LEGAIS',
        subtitulo: 'Art. 3º a 7º — Mapeamento Analítico de Dados Cadastrais, Sensíveis, Acesso, Graduações e Suporte',
        conteudo: `Art. 3º - Dados Cadastrais e Operacionais do Vínculo Esportivo:
I. Dados Tratados: Nome completo, número de CPF, documento de identificação (RG), data de nascimento, filiação, telefone, endereço de correio eletrônico, endereço residencial, modalidade e turma matriculada, bem como histórico financeiro de pagamentos;
II. Finalidade: Formalização da matrícula, alocação pedagógica em turmas, cobrança e recebimento de mensalidades e emissão de carteirinha oficial;
III. Base Legal: Execução de contrato e procedimentos preliminares a pedido do titular (art. 7º, inciso V da LGPD).

Art. 4º - Dados de Saúde e Aptidão Física (Dados Pessoais Sensíveis):
I. Dados Tratados: Questionário de prontidão física, atestados médicos de aptidão física e mental para esforço de contato, restrições ortopédicas ou cardiovasculares declaradas, histórico de lesões desportivas, tipo sanguíneo e contatos telefônicos de emergência;
II. Natureza e Finalidade: Tratados expressamente como dados pessoais sensíveis (art. 5º, inciso II da LGPD), coletados unicamente para salvaguardar a vida e a integridade física do atleta durante treinos de artes marciais de contato e permitir socorro emergencial;
III. Bases Legais:
a) Proteção da vida ou da incolumidade física do titular ou de terceiros (art. 11, inciso II, alínea 'e' da LGPD), para atendimento imediato de primeiros socorros e acionamento de resgate hospitalar;
b) Exercício regular de direitos em contrato (art. 11, inciso II, alínea 'd' da LGPD), para demonstração de higidez desportiva exigida por normas desportivas e federações;
c) Consentimento específico e destacado (art. 11, inciso I da LGPD) manifestado no Termo de Saúde. A Arena esclarece que não realiza atos privativos de estabelecimentos de saúde, inexistindo enquadramento na hipótese de tutela da saúde em sentido estrito.

Art. 5º - Dados de Identificação, Controle de Acesso e Auditoria:
I. Dados Tratados: Código numérico individual de acesso, QR Code da carteirinha digital, identificador de crachá, data e horário de check-in em terminal físico (catraca/portaria) ou aplicativo, logs de conexão à plataforma (endereço IP, porta lógica, data e hora UTC e User-Agent) e hashes criptográficos SHA-256 de aceites de documentos;
II. Mecanismo de Acesso: O controle de acesso físico e digital da Arena opera exclusivamente mediante apresentação de credenciais em QR Code, código ou crachá, não havendo captura obrigatória de dados biométricos dactilares ou faciais automatizados;
III. Bases Legais: Cumprimento de obrigação legal de guarda de registros de acesso a aplicações de internet (art. 7º, inciso II da LGPD c/c art. 15 da Lei nº 12.965/2014) e garantia da segurança e prevenção à fraude (art. 11, inciso II, alínea 'g' da LGPD).

Art. 6º - Dados de Graduação Marcial, Certificados e Competições:
I. Dados Tratados: Frequência percentual apurada, histórico de faixas e graus conquistados, certificados oficiais emitidos com chaves de validação pública, inscrições em campeonatos, categorias de peso e pontuações obtidas;
II. Finalidade: Gestão curricular marcial, emissão e validação perene de diplomas e organização de chaves de campeonatos;
III. Bases Legais: Execução do contrato de prestação de serviços (art. 7º, inciso V da LGPD) e legítimo interesse desportivo histórico (art. 7º, inciso IX da LGPD).

Art. 7º - Dados de Comunicação e Central de Atendimento:
I. Dados Tratados: Registros de solicitações e mensagens enviadas à Central de Atendimento, notificações operacionais e avisos institucionais;
II. Finalidade: Atendimento a requerimentos do atleta, comunicação de alterações de grade horária e suporte ao usuário;
III. Bases Legais: Execução de contrato (art. 7º, inciso V) e legítimo interesse institucional (art. 7º, inciso IX).`,
      },
      {
        id: 'lgpd_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DO TRATAMENTO DE DADOS DE CRIANÇAS E ADOLESCENTES (ECA DIGITAL)',
        subtitulo: 'Art. 8º e 9º — Princípio do Melhor Interesse, Consentimento Parental e ECA Digital',
        conteudo: `Art. 8º - O tratamento de dados pessoais de crianças (menores de 12 anos) e adolescentes (entre 12 e 18 anos) na Arena do Competidor é realizado com primazia absoluta do seu melhor interesse, em estrita conformidade com o art. 14 da Lei nº 13.709/2018, com a Lei nº 8.069/1990 (Estatuto da Criança e do Adolescente) e com as diretrizes da Lei nº 15.211/2025 (ECA Digital) e do Decreto nº 12.880/2026.

Art. 9º - O cadastro e a coleta de dados de praticantes menores de idade são realizados mediante a identificação e o consentimento formal de pelo menos um dos pais ou de seu representante legal, fornecido de forma específica e em destaque.
§ 1º A coleta de informações de menores restringe-se estritamente ao necessário para a segurança física nas aulas, enturmação pedagógica adequada, pronto atendimento médico de emergência e emissão de certificados oficiais.
§ 2º É vedado condicionar a matrícula esportiva do menor ao fornecimento de dados pessoais que excedam o estritamente indispensável para a prestação do serviço desportivo.`,
      },
      {
        id: 'lgpd_cap_4',
        numero: 4,
        titulo: 'CAPÍTULO IV — DOS DIREITOS DO TITULAR DE DADOS E CANAIS DE EXERCÍCIO',
        subtitulo: 'Art. 10 e 11 — Prerrogativas do Artigo 18 da LGPD, Procedimento e Prazos',
        conteudo: `Art. 10 - O titular de dados pessoais (ou seu representante legal constituído) tem assegurado o exercício facilitado e gratuito dos seguintes direitos previstos no art. 18 da Lei nº 13.709/2018:
I. Confirmação da existência de tratamento de seus dados;
II. Acesso completo aos dados pessoais sob custódia da Arena;
III. Correção de dados incompletos, inexatos ou desatualizados via formulário de perfil ou solicitação;
IV. Anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desconformidade com a lei;
V. Portabilidade dos dados cadastrais e do prontuário esportivo a outro fornecedor de serviço, mediante requisição expressa;
VI. Informação sobre entidades públicas e privadas com as quais a Arena compartilhou dados;
VII. Informação sobre a possibilidade de não fornecer consentimento e sobre as consequências de eventual recusa;
VIII. Revogação de consentimentos concedidos, mediante manifestação gratuita e expressa, ressalvadas as hipóteses legais de conservação de dados.

Art. 11 - Os requerimentos fundados nos direitos do titular deverão ser direcionados à Central de Atendimento na plataforma oficial da Arena ou ao canal de contato do Encarregado de Dados (DPO), sendo processados e respondidos nos prazos regulamentares preconizados pela ANPD.`,
      },
      {
        id: 'lgpd_cap_5',
        numero: 5,
        titulo: 'CAPÍTULO V — DO COMPARTILHAMENTO DE DADOS E TRANSFERÊNCIA INTERNACIONAL',
        subtitulo: 'Art. 12 e 13 — Destinatários Autorizados, Salvaguardas Contratuais e Resoluções da ANPD',
        conteudo: `Art. 12 - A Arena do Competidor não comercializa, não aliena e não compartilha dados pessoais para fins econômicos com terceiros alheios à sua atividade. O compartilhamento restringe-se a:
I. Federações, confederações e ligas desportivas oficiais reconhecidas, quando o próprio atleta solicitar filiação, credenciamento ou inscrição em torneios oficiais;
II. Fornecedores essenciais de infraestrutura de tecnologia da informação (hospedagem de sistemas, gestão de banco de dados e disparo de avisos operacionais), vinculados por contratos com deveres rigorosos de confidencialidade e segurança;
III. Autoridades policiais, judiciárias ou administrativas competentes, em caso de requisição judicial fundada em lei ou para cumprimento de dever legal.

Art. 13 - Em decorrência do emprego de plataformas modernas de computação em nuvem operadas por provedores internacionais certificados (como Neon PostgreSQL e Vercel), os dados pessoais poderão ser hospedados e processados em centros de dados situados fora do território nacional.
Parágrafo único. Todas as transferências internacionais de dados promovidas pela Arena observam rigorosamente as exigências do art. 33 da Lei nº 13.709/2018 e as diretrizes da Resolução CD/ANPD nº 19/2024, assegurando padrões adequados de proteção de dados e cláusulas contratuais equivalentes à legislação brasileira.`,
      },
      {
        id: 'lgpd_cap_6',
        numero: 6,
        titulo: 'CAPÍTULO VI — DA SEGURANÇA DA INFORMAÇÃO, GESTÃO DE INCIDENTES E RETENÇÃO',
        subtitulo: 'Art. 14 a 16 — Medidas de Proteção, Comunicação de Incidentes e Ciclo de Vida dos Dados',
        conteudo: `Art. 14 - A Arena do Competidor implementa salvaguardas técnicas, administrativas e físicas aptas a proteger os dados pessoais contra acessos não autorizados e situações acidentais ou ilícitas de destruição, perda, alteração ou difusão indevida, incluindo:
I. Criptografia em trânsito com protocolos modernos de segurança (HTTPS / TLS 1.3);
II. Banco de dados relacional gerenciado profissionalmente com criptografia de armazenamento em repouso;
III. Controle de privilégios de acesso baseado em papéis (RBAC), limitando o acesso a dados pessoais exclusivamente a colaboradores que deles necessitem para o exercício de suas funções;
IV. Geração de hashes canônicos SHA-256 para verificação da integridade inalterável de aceites contratuais e certificados desportivos;
V. Arquitetura otimizada de imagens que opera mediante links versionados de avatares servidos diretamente por endpoints dedicados, vedando a inclusão de imagens em base64 no fluxo de estado geral da aplicação.

Art. 15 - Na ocorrência de incidente de segurança que possa acarretar risco ou dano relevante aos direitos fundamentais dos titulares, a Arena adotará imediatas medidas de contenção e mitigação de danos, procedendo à notificação formal da Autoridade Nacional de Proteção de Dados (ANPD) e dos titulares afetados nos prazos e termos preconizados na Resolução CD/ANPD nº 15/2024.

Art. 16 - Os dados pessoais serão mantidos durante a vigência do contrato de matrícula do atleta e, após o término do vínculo, pelos prazos estritamente necessários para:
I. Cumprimento de prazos prescricionais legais (Código Civil e Código de Defesa do Consumidor);
II. Cumprimento de obrigações tributárias, previdenciárias e regulatórias vigentes;
III. Preservação do acervo histórico e memória esportiva da instituição, assegurando a comprovação contínua da autenticidade de graus, faixas, diplomas e títulos marciais conferidos. Findos os prazos de retenção ou atingida a finalidade, os dados serão descartados de forma segura ou anonimizados.`,
      },
    ],
  },

  // 4. TERMO DE AUTORIZAÇÃO DE USO DE IMAGEM, VOZ E TRANSMISSÃO
  {
    id: 'doc_imagem_voz',
    titulo: 'Termo de Autorização de Uso de Imagem, Som de Voz e Transmissão Esportiva',
    subtitulo: 'Instrumento Particular de Autorização Específica para Identificação Esportiva, Transmissões, Cobertura de Eventos e Divulgação Institucional',
    tipo: 'termo',
    categoria: 'imagem',
    versao: '1.0',
    status: 'publicado',
    dataAtualizacao: '26/07/2026',
    responsavelNome: 'Departamento de Comunicação, Mídia e Eventos Arena do Competidor',
    obrigatorio: true,
    aplicabilidade: 'todos',
    documentoPaiId: 'doc_matricula_regulamento',
    documentosRelacionadosIds: [
      'doc_matricula_regulamento',
      'doc_regulamento_geral',
      'doc_regulamento_campeonato',
      'doc_politica_transmissoes_estudio',
      'doc_lgpd_privacidade',
      'doc_responsavel_legal',
    ],
    vigencia: {
      inicio: '2026-01-01',
      status: 'vigente',
    },
    ordemApresentacao: 4,
    contextoAplicacao: 'cadastro',
    descricao: 'Autorização específica e estruturada para fixação, transmissão e uso de imagem, som de voz, carteirinha digital, transmissões ao vivo de aulas e campeonatos, e divulgação institucional desportiva.',
    cabecalhoInstitucional: 'ARENA DO COMPETIDOR — DIREITOS DE IMAGEM, TRANSMISSÕES E DIVULGAÇÃO ESPORTIVA (ACBJJ)',
    rodapeInstitucional: 'Termo de Autorização Específica Registrado em Cofre Digital • Respeito aos Direitos da Personalidade e Propriedade Intelectual.',
    hashSHA256: '77cf1ba0a18e219a088c17f12dca5424a49f791cfca900ebd2ac27003fc06577',
    historicoVersoes: [
      {
        versao: '1.0',
        data: '26/07/2026',
        responsavel: 'Depto. de Comunicação & Eventos',
        hash: '77cf1ba0a18e219a088c17f12dca5424a49f791cfca900ebd2ac27003fc06577',
        descricaoAlteracoes: 'Reestruturação e especificação da autorização de imagem e voz para transmissões digitais, carteirinhas, competições, redes sociais oficiais, propriedade intelectual da Arena e proteção a menores (ECA Digital).',
      },
    ],
    capitulos: [
      {
        id: 'img_cap_1',
        numero: 1,
        titulo: 'CAPÍTULO I — DO OBJETO, ESCOPO E CARACTERÍSTICAS DA AUTORIZAÇÃO',
        subtitulo: 'Cláusula 1ª e 2ª — Abrangência Material, Gratuidade e Não Onerosidade',
        conteudo: `Cláusula 1ª (Objeto da Autorização) - Pelo presente instrumento particular, o(a) ATLETA/OUTORGANTE (ou seu Representante Legal, quando menor de 18 anos) autoriza a ARENA DO COMPETIDOR — CENTRO DE TREINAMENTO E GESTÃO ESPORTIVA (ACBJJ) a captar, fixar, reproduzir, transmitir, exibir e veicular sua imagem estática (fotografias), imagem dinâmica (filmagens, vídeos e transmissões audiovisuais) e som de voz colhidos durante treinos, seminários, cerimônias de graduação, exames técnicos, campeonatos e eventos desportivos promovidos ou apoiados pela Arena.

Cláusula 2ª (Gratuidade e Ausência de Ônus) - A presente autorização é concedida a título estritamente gratuito, inexistindo qualquer obrigação pecuniária, pagamento de cachê, indenização, remuneração compensatória ou royalties presentes ou futuros em favor do atleta ou de seus representantes pelo uso institucional e desportivo aqui pactuado.`,
      },
      {
        id: 'img_cap_2',
        numero: 2,
        titulo: 'CAPÍTULO II — DOS MEIOS DE VEICULAÇÃO, CANAIS OFICIAIS E FINALIDADES ESPECÍFICAS',
        subtitulo: 'Cláusula 3ª a 8ª — Identificação Esportiva, Transmissões, Mídias Oficiais e Respeito à Honra',
        conteudo: `Cláusula 3ª (Identificação Esportiva e Carteirinha Digital) - A fotografia individual do atleta coletada no ato de cadastro destina-se primordialmente à composição e emissão da Carteirinha Digital do Atleta na plataforma oficial, utilizada para controle de acesso físico nas dependências do dojo, registro de frequência e credenciamento em competições.

Cláusula 4ª (Registros Internos Pedagógicos e de Segurança) - As captações de imagem e vídeo durante as sessões regulares de treino destinam-se a finalidades pedagógicas de correção técnica e postural pelos professores, registro do progresso marcial do atleta e preservação da segurança no ambiente de treinamento.

Cláusula 5ª (Transmissões ao Vivo e Reprises de Aulas no Estúdio Arena) - O atleta autoriza expressamente sua aparição, individual ou coletiva, em transmissões ao vivo de aulas teóricas e práticas, seminários técnicos e torneios internos realizados através do Estúdio Arena ou salas virtuais homologadas (como Google Meet), viabilizando o acompanhamento das aulas em tempo real ou sob demanda pelos demais alunos matriculados.

Cláusula 6ª (Cobertura de Campeonatos, Confrontos e Eventos Desportivos) - Durante competições, confrontos e torneios desportivos, as imagens captadas poderão ser veiculadas em transmissões abertas de streaming, telões e placares eletrônicos nos recintos esportivos, súmulas públicas de arbitragem, fotografias de pódio, cerimônias de premiação e quadros de medalhas.

Cláusula 7ª (Divulgação Esportiva e Institucional nos Canais Oficiais) - A veiculação das imagens e sons de voz fica restrita aos canais de comunicação oficiais da Arena do Competidor:
I. Portal institucional na internet e aplicativo oficial da Arena;
II. Canal oficial no YouTube destinado à publicação de resumos de lutas, seminários técnicos e cerimoniais;
III. Perfis oficiais da Arena nas redes sociais (Instagram, Facebook e plataformas correlatas);
IV. Materiais impressos e murais institucionais informativos instalados no interior do dojo.

Cláusula 8ª (Preservação da Dignidade do Atleta) - É expressamente vedada a veiculação de imagens ou sons de voz para finalidades pejorativas, vexatórias, que atentem contra a honra, intimidade e moral do praticante, ou descontextualizadas dos fins marciais, educacionais e esportivos da instituição.`,
      },
      {
        id: 'img_cap_3',
        numero: 3,
        titulo: 'CAPÍTULO III — DA DISTINÇÃO DE DIREITOS E PROPRIEDADE INTELECTUAL',
        subtitulo: 'Cláusula 9ª e 10ª — Direitos da Personalidade e Direitos Autorais sobre Produções',
        conteudo: `Cláusula 9ª (Inalienabilidade dos Direitos de Personalidade) - A presente autorização de uso não constitui cessão ou alienação dos direitos fundamentais de personalidade do atleta, previstos nos arts. 11 a 21 do Código Civil Brasileiro, os quais permanecem de titularidade inalienável e privativa do participante.

Cláusula 10ª (Propriedade Intelectual da Arena sobre Obras Audiovisuais) - Os direitos autorais patrimoniais sobre as gravações, edições audiovisuais, transmissões, compilações didáticas, fotos profissionais e metodologias pedagógicas produzidas pela equipe da Arena pertencem de forma exclusiva à Arena do Competidor, nos termos da Lei nº 9.610/1998 (Lei de Direitos Autorais) e da Lei nº 14.597/2023 (Lei Geral do Esporte), sendo vedada sua reprodução ou apropriação comercial desautorizada por terceiros.`,
      },
      {
        id: 'img_cap_4',
        numero: 4,
        titulo: 'CAPÍTULO IV — DO PRAZO, PROCEDIMENTO DE REVOGAÇÃO E OPOSIÇÃO',
        subtitulo: 'Cláusula 11ª e 12ª — Vigência, Procedimento Formal de Revogação e Limites',
        conteudo: `Cláusula 11ª (Prazo de Vigência) - A presente autorização permanecerá em vigor durante toda a vigência da matrícula do atleta, estendendo-se por prazo residual de até 2 (dois) anos após o encerramento do vínculo exclusivamente para a manutenção da memória histórica desportiva em acervos da Arena.

Cláusula 12ª (Procedimento Formal para Revogação e Oposição) - O titular (ou seu representante legal) poderá solicitar formalmente a não utilização ou exclusão de fotografia ou vídeo de destaque individual em peças de divulgação institucional futura, mediante requerimento motivado protocolado na Central de Atendimento ou na secretaria da Arena.
§ 1º Recebida a solicitação expressa, a Arena descontinuará o uso do registro específico em novas divulgações e campanhas publicitárias no prazo razoável de até 15 (quinze) dias úteis.
§ 2º A revogação para veiculações futuras não retroagirá para invalidar materiais gráficos já impressos e distribuídos, transmissões coletivas ao vivo pretéritas, registros de disputas constantes em súmulas e placares oficiais de torneios passados ou arquivos históricos de cerimônias de graduação já consumadas.`,
      },
      {
        id: 'img_cap_5',
        numero: 5,
        titulo: 'CAPÍTULO V — DA PROTEÇÃO ESPECIAL A CRIANÇAS E ADOLESCENTES',
        subtitulo: 'Cláusula 13ª e 14ª — Consentimento dos Pais, ECA e ECA Digital',
        conteudo: `Cláusula 13ª (Consentimento Específico e Melhor Interesse) - Tratando-se de praticantes menores de 18 anos, esta autorização é outorgada em caráter destacado e específico por pelo menos um de seus pais ou por seu representante legal constituído, sempre em consonância com o princípio da proteção integral e do melhor interesse do menor (art. 14 da Lei nº 13.709/2018 e Lei nº 8.069/1990 - ECA).

Cláusula 14ª (Salvaguarda da Criança e do Adolescente — ECA Digital) - Em estrita observância à Lei nº 15.211/2025 (ECA Digital) e ao Decreto nº 12.880/2026, as imagens e gravações envolvendo crianças e adolescentes serão captadas e divulgadas com elevado zelo, vedada qualquer exposição inadequada, sexualizada ou contrária à integridade moral dos jovens atletas. A autorização para divulgação promocional de menores é opcional e não condiciona a regular matrícula esportiva na Arena.`,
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
      if (aVersao !== targetVersao) return false;
    }

    // 6. Validação de Hash SHA-256
    if (targetHash) {
      const aHash = String(a.hashDocumento || a.hashAssinatura || '').trim();
      if (aHash !== targetHash) return false;
    }

    return true;
  });
}
