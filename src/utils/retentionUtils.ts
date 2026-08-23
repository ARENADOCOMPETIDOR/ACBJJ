import {
  Student,
  User,
  ClassUnit,
  CommunicationTemplate,
  FiltroSegmentacao,
  RetentionRiskStudent,
  RenewalRecord,
  StatusRenovacao,
  NivelRiscoRetencao,
  StatusRetencao,
  OfficialContract,
  ContractAcceptanceRecord,
  MensalidadeAluno,
  RegistroRetencao,
} from '../types';
import { getSaoPauloDateInfo } from './scheduleUtils';
import { formatProfessorDisplayName } from './professorUtils';

// ============================================================================
// 1. MODELOS DE COMUNICAÇÃO PADRÃO COM PLACEHOLDERS
// ============================================================================
export const DEFAULT_COMMUNICATION_TEMPLATES: CommunicationTemplate[] = [
  {
    id: 'tpl-treino-especial',
    titulo: 'Treino Especial & Sparring Aberto (No-Gi / Defesa Pessoal)',
    categoria: 'treino',
    assunto: 'Convocação para Treino Especial & Sparring Aberto',
    conteudo:
      'Atenção, atleta {{nome}}! Convidamos você para nosso Treino Especial de No-Gi & Sparring Aberto na turma {{turma}}. Venha afiar suas finalizações com o(a) {{professor}} nos tatames da Arena ACBJJ. Prepare seu material e confirme presença no app! OSS!',
    canalSugerido: 'todos',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-seminario',
    titulo: 'Seminário & Workshop Técnico Oficial ACBJJ',
    categoria: 'evento',
    assunto: 'Seminário Técnico Oficial ACBJJ — Vagas Abertas',
    conteudo:
      'Guerreiro(a) {{nome}}, abrimos as vagas para o Seminário Técnico Oficial ACBJJ com {{professor}}! Conteúdo exclusivo sobre passagens de guarda modernas e finalizações. Inscrições no app da Arena. Não fique de fora!',
    canalSugerido: 'todos',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-campeonato',
    titulo: 'Confronto Oficial & Campeonato ACBJJ',
    categoria: 'campeonato',
    assunto: 'Inscrições Abertas para o Confronto Oficial ACBJJ',
    conteudo:
      'Atenção equipe! As inscrições para o próximo Confronto / Campeonato Oficial ACBJJ estão abertas. Acesse o módulo O Confronto no app, confira as chaves na sua categoria de {{faixa}} e faça sua inscrição para competir com o apoio da nossa torcida!',
    canalSugerido: 'todos',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-graduacao',
    titulo: 'Avaliação & Convocação de Graduação / Graus',
    categoria: 'graduacao',
    assunto: 'Você atingiu os requisitos para o ciclo de graduação!',
    conteudo:
      'Parabéns pelo seu empenho, {{nome}}! Devido à sua consistência de treinos na turma {{turma}}, você atingiu os requisitos para o próximo ciclo de avaliação e troca de faixa/graus. Continue com foco total nos treinos com o(a) {{professor}}!',
    canalSugerido: 'notificacao_app',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-gamificacao',
    titulo: 'Ranking & Conquistas da Arena ACBJJ',
    categoria: 'engajamento',
    assunto: 'Você subiu no Ranking Geral da ACBJJ!',
    conteudo:
      'Sensacional, {{nome}}! Você está subindo de nível no Ranking Geral de Presenças da ACBJJ. Continue fazendo seus check-ins nos treinos para desbloquear novas medalhas e conquistas exclusivas no seu perfil!',
    canalSugerido: 'notificacao_app',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-video-aulas',
    titulo: 'Novas Vídeo-Aulas & Biblioteca de Técnicas',
    categoria: 'treino',
    assunto: 'Novas técnicas disponíveis na plataforma!',
    conteudo:
      'Novidade para você, {{nome}}! Novas vídeo-aulas e análises de combate foram publicadas na biblioteca da plataforma por {{professor}}. Acesse o menu de Vídeos no app e estude as posições da semana antes do próximo treino!',
    canalSugerido: 'notificacao_app',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-carteirinha',
    titulo: 'Carteirinha Digital & Acesso à Academia',
    categoria: 'aviso_geral',
    assunto: 'Acesso rápido com sua Carteirinha Digital',
    conteudo:
      'Olá, {{nome}}! Lembre-se de manter sua Carteirinha Digital sempre atualizada no app da Arena para liberação de acesso na entrada da academia e confirmação rápida de presenças nos treinos da turma {{turma}}.',
    canalSugerido: 'notificacao_app',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-boas-vindas',
    titulo: 'Boas-Vindas à Família ACBJJ',
    categoria: 'boas_vindas',
    assunto: 'Seja bem-vindo(a) à Família ACBJJ!',
    conteudo:
      'Seja muito bem-vindo(a) à ACBJJ, {{nome}}! Seu cadastro na turma {{turma}} está confirmado. Baixe seu app da Arena do Competidor, acesse sua Carteirinha Digital e venha pronto(a) para sua jornada no Jiu-Jitsu. OSS!',
    canalSugerido: 'whatsapp',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-ausencia-7d',
    titulo: 'Sentimos Sua Falta — 7 Dias Sem Treinar',
    categoria: 'ausencia',
    assunto: 'Sentimos sua falta nos treinos da ACBJJ!',
    conteudo:
      'Fala, {{nome}}! Tudo bem por aí? Notamos que você não comparece aos treinos da turma {{turma}} há {{diasSemTreino}} dias. A consistência é o segredo da evolução! Esperamos você no próximo treino. OSS!',
    canalSugerido: 'whatsapp',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-ausencia-14d',
    titulo: 'Alerta de Ausência — 14 Dias Sem Treinar (Retenção)',
    categoria: 'recuperacao',
    assunto: 'Como você está? Sentimos sua falta nos tatames!',
    conteudo:
      'Olá, {{nome}}! Aqui é da equipe ACBJJ. Já faz {{diasSemTreino}} dias desde o seu último treino. Aconteceu alguma coisa? Se precisar pausar ou ajustar seus horários de treino com o(a) {{professor}}, conte conosco. Responda essa mensagem para alinharmos seu retorno!',
    canalSugerido: 'whatsapp',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-ausencia-30d',
    titulo: 'Resgate de Atleta — Mais de 30 Dias Ausente',
    categoria: 'recuperacao',
    assunto: 'Queremos você de volta nos tatames ACBJJ!',
    conteudo:
      '{{nome}}, seu kimono está com saudades do tatame! Já faz mais de 30 dias que não vemos você. Que tal voltar nesta semana para um treino leve na turma {{turma}}? Estaremos de portas abertas para recebê-lo de volta!',
    canalSugerido: 'whatsapp',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
  {
    id: 'tpl-aviso-geral',
    titulo: 'Comunicado Geral da Academia & Diretrizes',
    categoria: 'aviso_geral',
    assunto: 'Comunicado Importante — Academia ACBJJ',
    conteudo:
      'Prezado(a) {{nome}}, informamos que a programação e horários dos treinos da turma {{turma}} estão confirmados. Mantenha seu uniforme oficial em dia e acompanhe todas as novidades pelo feed do app!',
    canalSugerido: 'notificacao_app',
    padrao: true,
    dataCriacao: '2026-01-01',
  },
];

// ============================================================================
// 2. PLACEHOLDER REPLACEMENT ENGINE
// ============================================================================
export interface TemplatePlaceholderData {
  nome?: string;
  turma?: string;
  vencimento?: string;
  diasSemTreino?: number | string;
  faixa?: string;
  professor?: string;
  academia?: string;
  horario?: string;
}

export function replaceTemplatePlaceholders(
  templateText: string,
  data: TemplatePlaceholderData
): string {
  if (!templateText) return '';

  const safeNome = data.nome || 'Atleta';
  const safeTurma = data.turma || 'Geral';
  const safeVencimento = data.vencimento || 'Data a confirmar';
  const safeDias = data.diasSemTreino !== undefined ? String(data.diasSemTreino) : 'alguns';
  const safeFaixa = data.faixa || 'sua graduação';
  const safeProf = formatProfessorDisplayName(data.professor, 'Professor Yuri Cruz');
  const safeAcademia = data.academia || 'ACBJJ PRO';
  const safeHorario = data.horario || 'Horário habitual';

  return templateText
    .replace(/\{\{nome\}\}/gi, safeNome)
    .replace(/\{\{turma\}\}/gi, safeTurma)
    .replace(/\{\{vencimento\}\}/gi, safeVencimento)
    .replace(/\{\{data\}\}/gi, safeVencimento)
    .replace(/\{\{diasSemTreino\}\}/gi, safeDias)
    .replace(/\{\{dias\}\}/gi, safeDias)
    .replace(/\{\{faixa\}\}/gi, safeFaixa)
    .replace(/\{\{professor\}\}/gi, safeProf)
    .replace(/\{\{prof\}\}/gi, safeProf)
    .replace(/\{\{instrutor\}\}/gi, safeProf)
    .replace(/\{\{docente\}\}/gi, safeProf)
    .replace(/\{\{mestre\}\}/gi, safeProf)
    .replace(/\{\{academia\}\}/gi, safeAcademia)
    .replace(/\{\{horario\}\}/gi, safeHorario);
}

// ============================================================================
// 3. RETENTION RISK CALCULATION ALGORITHM
// ============================================================================
export function calculateRetentionRisks(
  students: Student[],
  users: User[] = [],
  turmas: ClassUnit[] = [],
  registrosRetencao: RegistroRetencao[] = []
): RetentionRiskStudent[] {
  const spToday = getSaoPauloDateInfo().dateStr;
  const todayDate = new Date();

  return students.map((student) => {
    const user = users.find(
      (u) =>
        (student.usuarioId && Number(u.id) === Number(student.usuarioId)) ||
        (student.cpf && u.cpf && student.cpf.replace(/\D/g, '') === u.cpf.replace(/\D/g, '')) ||
        (student.email && u.email && student.email.toLowerCase() === u.email.toLowerCase())
    );

    // 1. Calculate checkins & days since last training
    const checkinDates = Array.isArray(student.checkins)
      ? [...student.checkins]
          .filter((d) => typeof d === 'string' && d.trim().length > 0)
          .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())
      : [];

    let diasSemTreino = 999;
    let ultimaPresenca: string | undefined = undefined;

    if (checkinDates.length > 0) {
      ultimaPresenca = checkinDates[0];
      const lastDate = new Date(ultimaPresenca);
      if (!isNaN(lastDate.getTime())) {
        const diffTime = todayDate.getTime() - lastDate.getTime();
        diasSemTreino = Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)));
      }
    } else {
      // If student has no checkin, measure from registration date if available
      const regDateStr = student.dataCadastro || student.createdAt || user?.dataCadastro || user?.createdAt;
      if (regDateStr) {
        const regDate = new Date(regDateStr);
        if (!isNaN(regDate.getTime())) {
          const diffTime = todayDate.getTime() - regDate.getTime();
          diasSemTreino = Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)));
        }
      }
    }

    // 2. Frequency in the last 30 days vs previous 30 days
    const nowMs = todayDate.getTime();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const sixtyDaysMs = 60 * 24 * 60 * 60 * 1000;

    let presencasUltimos30Dias = 0;
    let presencasMesAnterior = 0;

    checkinDates.forEach((dStr) => {
      const d = new Date(dStr).getTime();
      if (!isNaN(d)) {
        const age = nowMs - d;
        if (age <= thirtyDaysMs) {
          presencasUltimos30Dias++;
        } else if (age <= sixtyDaysMs) {
          presencasMesAnterior++;
        }
      }
    });

    let variacaoFrequenciaPercent = 0;
    if (presencasMesAnterior > 0) {
      variacaoFrequenciaPercent = Math.round(
        ((presencasUltimos30Dias - presencasMesAnterior) / presencasMesAnterior) * 100
      );
    } else if (presencasUltimos30Dias === 0 && checkinDates.length > 0) {
      variacaoFrequenciaPercent = -100;
    }

    // 3. Contract expiration estimate (based on user.statusAnuidade, user.dataNascimento or 1-year registration)
    let diasAteVencimentoContrato: number | undefined = undefined;
    let statusContrato = user?.statusMensalidade || user?.statusAnuidade || 'Em Dia';

    // Mock/approximate standard annual contract cycle from registration date
    const startContractStr = student.dataInicioTreino || student.dataCadastro || student.createdAt || '2025-01-01';
    const startDate = new Date(startContractStr);
    if (!isNaN(startDate.getTime())) {
      // Assuming 1-year renewal period
      const expDate = new Date(startDate);
      expDate.setFullYear(expDate.getFullYear() + 1);
      // adjust to current year if past
      while (expDate.getTime() < nowMs - thirtyDaysMs) {
        expDate.setFullYear(expDate.getFullYear() + 1);
      }
      diasAteVencimentoContrato = Math.floor((expDate.getTime() - nowMs) / (1000 * 60 * 60 * 24));
    }

    // 4. Calculate Risk Score (0 - 100) & Transparent Reasons
    let scoreRisco = 0;
    const motivos: string[] = [];

    // Absence factor (0 - 50 points)
    if (diasSemTreino >= 30) {
      scoreRisco += 50;
      motivos.push(`${diasSemTreino} dias sem registrar presença nos treinos`);
    } else if (diasSemTreino >= 21) {
      scoreRisco += 40;
      motivos.push(`21+ dias de ausência consecutiva (${diasSemTreino} dias)`);
    } else if (diasSemTreino >= 14) {
      scoreRisco += 30;
      motivos.push(`14 dias sem treinar (${diasSemTreino} dias)`);
    } else if (diasSemTreino >= 7) {
      scoreRisco += 15;
      motivos.push(`7 dias sem comparecer aos treinos`);
    }

    // Frequency drop factor (0 - 30 points)
    if (variacaoFrequenciaPercent <= -60 && presencasMesAnterior >= 4) {
      scoreRisco += 30;
      motivos.push(`Queda acentuada de frequência: ${Math.abs(variacaoFrequenciaPercent)}%`);
    } else if (variacaoFrequenciaPercent <= -30 && presencasMesAnterior >= 3) {
      scoreRisco += 15;
      motivos.push(`Queda de frequência recente: ${Math.abs(variacaoFrequenciaPercent)}%`);
    } else if (presencasUltimos30Dias === 0 && checkinDates.length > 0) {
      scoreRisco += 25;
      motivos.push(`Nenhuma presença registrada nos últimos 30 dias`);
    }

    // Contract factor (0 - 20 points)
    if (diasAteVencimentoContrato !== undefined) {
      if (diasAteVencimentoContrato < 0) {
        scoreRisco += 20;
        motivos.push(`Contrato vencido há ${Math.abs(diasAteVencimentoContrato)} dias`);
      } else if (diasAteVencimentoContrato <= 15) {
        scoreRisco += 15;
        motivos.push(`Contrato próximo do vencimento (restam ${diasAteVencimentoContrato} dias)`);
      } else if (diasAteVencimentoContrato <= 30) {
        scoreRisco += 5;
        motivos.push(`Contrato vence em ${diasAteVencimentoContrato} dias`);
      }
    }

    // Inactive status factor
    if (student.ativo === false || student.status === 'inativo') {
      scoreRisco = Math.max(scoreRisco, 85);
      motivos.push('Cadastro marcado como Inativo no sistema');
    }

    // Cap score at 100
    scoreRisco = Math.min(100, Math.max(0, scoreRisco));

    // Determine Risk Level
    let nivelRisco: NivelRiscoRetencao = 'baixo';
    if (scoreRisco >= 70) {
      nivelRisco = 'alto';
    } else if (scoreRisco >= 30) {
      nivelRisco = 'medio';
    }

    if (motivos.length === 0) {
      motivos.push('Frequência regular e contrato em dia');
    }

    // Check existing retention actions for this student
    const studentRetentionRecords = registrosRetencao
      .filter((r) => r.alunoId === student.id)
      .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());

    const lastAction = studentRetentionRecords[0];
    const statusRetencao: StatusRetencao = lastAction?.statusFinal || (nivelRisco === 'alto' ? 'identificado' : 'acompanhamento');

    const studentTurmasList = Array.isArray(student.turmas) && student.turmas.length > 0
      ? student.turmas
      : (student.turma ? [student.turma] : []);
    const turmaName = studentTurmasList.length > 0 ? studentTurmasList.join(', ') : (student.turmaId || 'Geral');
    const matchedTurma = turmas.find((t) =>
      (Array.isArray(student.turmaIds) && student.turmaIds.includes(String(t.id))) ||
      t.id === student.turmaId ||
      studentTurmasList.some((st) => st.toLowerCase() === t.nome.toLowerCase()) ||
      t.nome === student.turma
    );
    const profName = formatProfessorDisplayName(student.professorResponsavelNome || matchedTurma?.professorNome, 'Professor Yuri Cruz');

    return {
      alunoId: student.id,
      alunoNome: student.nome,
      alunoCpf: student.cpf,
      alunoWhatsapp: student.whatsapp || user?.whatsapp,
      fotoPerfil: student.fotoPerfil || user?.fotoPerfil,
      turma: turmaName,
      professorNome: profName,
      faixa: student.faixa || 'Faixa Branca',
      ativo: student.ativo !== false && student.status !== 'inativo',
      nivelRisco,
      scoreRisco,
      motivos,
      ultimaPresenca,
      diasSemTreino: diasSemTreino === 999 ? 0 : diasSemTreino,
      totalPresencasHistorico: checkinDates.length,
      presencasUltimos30Dias,
      presencasMesAnterior,
      variacaoFrequenciaPercent,
      diasAteVencimentoContrato,
      statusContrato,
      statusRetencao,
      responsavelNome: lastAction?.responsavel || 'Administrador',
      ultimaAcao: lastAction?.acaoRealizada,
      dataUltimaAcao: lastAction?.data,
      historicoAcoes: studentRetentionRecords.map((r) => ({
        id: r.id,
        data: r.data,
        tipoAcao: 'whatsapp',
        descricao: r.acaoRealizada,
        responsavel: r.responsavel,
        resultado: r.resultado,
        observacao: r.observacao,
      })),
    };
  });
}

// ============================================================================
// 4. RENEWAL RECORDS ENGINE
// ============================================================================
export function calculateRenewals(
  students: Student[],
  users: User[] = [],
  contratosOficiais: OfficialContract[] = [],
  savedRenewals: RenewalRecord[] = []
): RenewalRecord[] {
  const today = new Date();
  const todayMs = today.getTime();

  return students.map((student) => {
    const existing = savedRenewals.find((r) => r.alunoId === student.id);
    const user = users.find(
      (u) =>
        (student.usuarioId && Number(u.id) === Number(student.usuarioId)) ||
        (student.cpf && u.cpf && student.cpf.replace(/\D/g, '') === u.cpf.replace(/\D/g, ''))
    );

    // Estimate expiration date (from registration or custom)
    let dataVencimentoStr = existing?.dataVencimento;
    if (!dataVencimentoStr) {
      const regDateStr = student.dataInicioTreino || student.dataCadastro || student.createdAt || '2025-01-01';
      const regDate = new Date(regDateStr);
      if (!isNaN(regDate.getTime())) {
        const exp = new Date(regDate);
        exp.setFullYear(exp.getFullYear() + 1);
        while (exp.getTime() < todayMs - 30 * 24 * 60 * 60 * 1000) {
          exp.setFullYear(exp.getFullYear() + 1);
        }
        dataVencimentoStr = exp.toISOString().split('T')[0];
      } else {
        dataVencimentoStr = '2026-12-31';
      }
    }

    const expDate = new Date(dataVencimentoStr);
    const diasRestantes = isNaN(expDate.getTime())
      ? 90
      : Math.floor((expDate.getTime() - todayMs) / (1000 * 60 * 60 * 24));

    // Determine status
    let status: StatusRenovacao = existing?.status || 'em_dia';
    if (!existing || existing.status === 'em_dia' || existing.status === 'vencido') {
      if (diasRestantes < 0) {
        status = 'vencido';
      } else if (diasRestantes <= 1) {
        status = 'vencendo_1';
      } else if (diasRestantes <= 7) {
        status = 'vencendo_7';
      } else if (diasRestantes <= 15) {
        status = 'vencendo_15';
      } else if (diasRestantes <= 30) {
        status = 'vencendo_30';
      } else if (diasRestantes <= 60) {
        status = 'vencendo_60';
      } else {
        status = 'em_dia';
      }
    }

    return {
      id: existing?.id || `renov_${student.id}`,
      alunoId: student.id,
      alunoNome: student.nome,
      alunoCpf: student.cpf,
      alunoWhatsapp: student.whatsapp || user?.whatsapp,
      planoNome: existing?.planoNome || 'Plano Anual Competidor ACBJJ',
      contratoTitulo: existing?.contratoTitulo || 'Contrato de Prestação de Serviços e Treinamento ACBJJ',
      dataVencimento: dataVencimentoStr,
      diasRestantes,
      status,
      responsavelNome: existing?.responsavelNome || 'Secretaria ACBJJ',
      ultimaAcao: existing?.ultimaAcao,
      dataUltimaAcao: existing?.dataUltimaAcao,
      proximaAcao: existing?.proximaAcao,
      dataProximaAcao: existing?.dataProximaAcao,
      observacoes: existing?.observacoes,
      historicoAcoes: existing?.historicoAcoes || [],
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: existing?.updatedAt || new Date().toISOString(),
    };
  });
}

// ============================================================================
// 5. SEGMENTATION FILTER ENGINE FOR CAMPAIGNS & BROADCASTS
// ============================================================================
export function filterStudentsBySegment(
  students: Student[],
  filtro: FiltroSegmentacao,
  retentionRisks: RetentionRiskStudent[] = [],
  renewals: RenewalRecord[] = []
): Student[] {
  const riskMap = new Map(retentionRisks.map((r) => [r.alunoId, r]));
  const renewalMap = new Map(renewals.map((r) => [r.alunoId, r]));

  return students.filter((student) => {
    // 1. Active status check
    if (filtro.apenasAtivos !== false) {
      if (student.ativo === false || student.status === 'inativo') {
        if (filtro.publicoAlvo !== 'inativos') return false;
      }
    }

    // 2. Target Audience
    switch (filtro.publicoAlvo) {
      case 'todos':
        break;

      case 'turma':
        if (filtro.turma && filtro.turma !== 'Todas') {
          const fTurmaLower = filtro.turma.toLowerCase();
          const matchesMulti = (Array.isArray(student.turmaIds) && student.turmaIds.includes(filtro.turma)) ||
            (Array.isArray(student.turmas) && student.turmas.some((tn) => tn.toLowerCase() === fTurmaLower));
          const sTurma = (student.turma || student.turmaId || '').toLowerCase();
          if (!matchesMulti && !sTurma.includes(fTurmaLower)) return false;
        }
        break;

      case 'faixa':
        if (filtro.faixa && filtro.faixa !== 'Todas') {
          const sFaixa = student.faixa || '';
          if (sFaixa.toLowerCase() !== filtro.faixa.toLowerCase()) return false;
        }
        break;

      case 'inativos':
        if (student.ativo !== false && student.status !== 'inativo') return false;
        break;

      case 'novos': {
        const regDateStr = student.dataCadastro || student.createdAt;
        if (!regDateStr) return false;
        const regTime = new Date(regDateStr).getTime();
        const maxDays = filtro.recemCadastradosDias || 30;
        const diffDays = (Date.now() - regTime) / (1000 * 60 * 60 * 24);
        if (diffDays > maxDays) return false;
        break;
      }

      case 'em_risco': {
        const risk = riskMap.get(student.id);
        if (!risk) return false;
        if (filtro.nivelRisco && filtro.nivelRisco !== 'todos') {
          if (risk.nivelRisco !== filtro.nivelRisco) return false;
        } else {
          if (risk.nivelRisco !== 'alto' && risk.nivelRisco !== 'medio') return false;
        }
        break;
      }

      case 'campeonato': {
        // Students eligible or active in competitions
        if ((student.pontosCompeticao && student.pontosCompeticao > 0) || student.faixa !== 'Branca') {
          break;
        }
        break;
      }

      case 'graduacao': {
        // Active students with attendance records eligible for grading
        if ((student.presencas && student.presencas >= 20) || (student.checkins && student.checkins.length >= 10)) {
          break;
        }
        break;
      }

      case 'renovacao_proxima': {
        const ren = renewalMap.get(student.id);
        if (!ren) return false;
        const maxDays = filtro.faixaVencimentoDias || 30;
        if (ren.diasRestantes < 0 || ren.diasRestantes > maxDays) return false;
        break;
      }

      case 'contratos_vencidos': {
        const ren = renewalMap.get(student.id);
        if (!ren) return false;
        if (ren.diasRestantes >= 0) return false;
        break;
      }

      default:
        break;
    }

    // 3. Absence / Frequency constraints if specified
    const risk = riskMap.get(student.id);
    if (risk) {
      if (filtro.diasSemTreinoMin !== undefined && risk.diasSemTreino < filtro.diasSemTreinoMin) {
        return false;
      }
      if (filtro.diasSemTreinoMax !== undefined && risk.diasSemTreino > filtro.diasSemTreinoMax) {
        return false;
      }
      if (filtro.nivelRisco && filtro.nivelRisco !== 'todos' && risk.nivelRisco !== filtro.nivelRisco) {
        return false;
      }
    }

    // 4. Professor constraint if specified
    if (filtro.professorId) {
      if (student.professorResponsavelId && Number(student.professorResponsavelId) !== Number(filtro.professorId)) {
        return false;
      }
    }

    return true;
  });
}
