/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 3: MOTOR DE SANITIZAÇÃO E PROTEÇÃO DE DADOS
 *
 * Remove credenciais, segredos, senhas, tokens de sessão e mascara dados sensíveis
 * como CPFs de terceiros e detalhes bancários internos.
 */

/** Mascara CPF para exibição segura (ex: ***.456.789-**) */
export function maskCpf(cpf?: string | null): string {
  if (!cpf) return '';
  const digits = String(cpf).replace(/\D/g, '');
  if (digits.length < 11) return '***.***.***-**';
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

/** Limita parâmetros de paginação para evitar exaustão de memória ou DoS */
export function clampPagination(limit?: number, offset?: number): { limit: number; offset: number } {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 10, 50));
  const safeOffset = Math.max(0, Number(offset) || 0);
  return { limit: safeLimit, offset: safeOffset };
}

/** Sanitiza string de busca prevenindo injeções de controle */
export function sanitizeSearchQuery(query?: string): string {
  if (!query) return '';
  return String(query)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim()
    .slice(0, 200);
}

/** Remove chaves sensíveis de qualquer objeto arbitrário */
export function stripSensitiveKeys<T = any>(obj: any): T {
  if (!obj || typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => stripSensitiveKeys(item)) as any;
  }

  const sensitiveKeyPatterns = [
    'senha',
    'password',
    'hash',
    'token',
    'sessiontoken',
    'refreshtoken',
    'masterpassword',
    'authsecret',
    'secret',
    'apisecret',
    'cardtoken',
    'cartaotoken',
    'cvv',
  ];

  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    const lower = key.toLowerCase();
    if (sensitiveKeyPatterns.some((pattern) => lower.includes(pattern))) {
      continue;
    }
    cleaned[key] = typeof value === 'object' && value !== null ? stripSensitiveKeys(value) : value;
  }

  return cleaned as T;
}

/** Sanitiza registro de Usuário para consumo de IA */
export function sanitizeUserProfile(user: any, isSelfOrAdmin = false): any {
  if (!user) return null;
  const raw = user.rawUser || {};

  return {
    id: String(user.id || user.uid || ''),
    uid: String(user.uid || ''),
    nome: String(user.nome || user.name || ''),
    email: isSelfOrAdmin ? String(user.email || '') : undefined,
    cpf: isSelfOrAdmin ? String(user.cpf || '') : maskCpf(user.cpf),
    tipo: String(user.tipo || user.role || 'aluno'),
    status: String(user.status || 'ativo'),
    faixa: String(user.faixa || raw.faixa || 'Branca'),
    graus: Number(user.graus ?? raw.graus ?? 0),
    academia: String(user.academia || raw.academia || 'Arena do Competidor'),
    contato: isSelfOrAdmin ? String(user.contato || raw.contato || '') : undefined,
    dataInicio: String(user.dataInicio || raw.dataInicio || ''),
    createdAt: user.createdAt || raw.createdAt || null,
  };
}

/** Sanitiza registro de Aluno para consumo de IA */
export function sanitizeStudent(student: any, isSelfOrAuthorizedStaff = false): any {
  if (!student) return null;
  const raw = student.rawStudent || {};

  return {
    id: String(student.id || ''),
    nome: String(student.nome || ''),
    cpf: isSelfOrAuthorizedStaff ? String(student.cpf || '') : maskCpf(student.cpf),
    tipo: 'aluno',
    status: String(student.status || 'Ativo'),
    faixa: String(student.faixa || raw.faixa || 'Branca'),
    graus: Number(student.graus ?? raw.graus ?? 0),
    turma: String(student.turma || raw.turma || ''),
    turmaIds: Array.isArray(student.turmaIds) ? student.turmaIds : Array.isArray(raw.turmaIds) ? raw.turmaIds : [],
    dataNascimento: isSelfOrAuthorizedStaff ? student.dataNascimento || raw.dataNascimento : undefined,
    professorResponsavel: student.professorResponsavel || raw.professorResponsavel || null,
    totalPresencas: Array.isArray(raw.checkins) ? raw.checkins.length : Number(student.totalPresencas || 0),
    createdAt: student.createdAt || raw.createdAt || null,
  };
}

/** Sanitiza registro de Turma */
export function sanitizeClass(turma: any): any {
  if (!turma) return null;
  const raw = turma.rawTurma || {};

  return {
    id: String(turma.id || ''),
    nome: String(turma.nome || ''),
    horario: String(turma.horario || raw.horario || ''),
    dias: Array.isArray(turma.dias) ? turma.dias : Array.isArray(raw.dias) ? raw.dias : (turma.dias ? [turma.dias] : []),
    modulo: String(turma.modulo || raw.modulo || 'Geral'),
    professor: String(turma.professor || raw.professor || ''),
    professorId: turma.professorId ? String(turma.professorId) : null,
    status: String(turma.status || raw.status || 'ativa'),
    capacidade: turma.capacidade || raw.capacidade || null,
  };
}

/** Sanitiza registro de Frequência / Check-in */
export function sanitizeAttendanceRecord(record: any): any {
  if (!record) return null;
  const raw = record.rawCheckin || record.rawPresenca || {};

  return {
    id: String(record.id || ''),
    alunoId: record.alunoId ? String(record.alunoId) : null,
    alunoNome: String(record.alunoNome || record.nome || raw.alunoNome || raw.nome || ''),
    data: String(record.dataHora || record.data || raw.dataHora || raw.data || ''),
    horario: record.horario || raw.horario || null,
    tipo: String(record.tipo || record.tipoCheckin || raw.tipo || 'aluno'),
    status: String(record.status || raw.status || 'confirmado'),
    turma: record.turma || raw.turma || null,
    turmaId: record.turmaId ? String(record.turmaId) : null,
    origem: record.origem || raw.origem || 'sistema',
  };
}

/** Sanitiza registro de Graduação */
export function sanitizeGraduationRecord(grad: any): any {
  if (!grad) return null;
  const raw = grad.rawGraduation || {};

  return {
    id: String(grad.id || ''),
    alunoId: String(grad.alunoId || ''),
    alunoNome: String(grad.alunoNome || ''),
    faixaAtual: String(grad.faixaAtual || grad.faixa || 'Branca'),
    grausAtual: Number(grad.grausAtual ?? grad.graus ?? 0),
    dataUltimaPromocao: grad.dataUltimaPromocao || grad.dataPromocao || null,
    promovidoPor: grad.promovidoPor || null,
    historico: Array.isArray(grad.historico) ? grad.historico : (raw.historico || []),
    totalAulasCumpridas: Number(grad.totalAulasCumpridas || raw.totalAulasCumpridas || 0),
  };
}

/** Sanitiza registro de Certificado */
export function sanitizeCertificate(cert: any): any {
  if (!cert) return null;
  const raw = cert.rawCertificado || {};

  return {
    id: String(cert.id || ''),
    alunoId: String(cert.alunoId || ''),
    alunoNome: String(cert.alunoNome || raw.alunoNome || ''),
    titulo: String(cert.titulo || raw.titulo || 'Certificado de Graduação'),
    modalidade: String(cert.modalidade || raw.modalidade || 'Jiu-Jitsu'),
    dataEmissao: String(cert.dataEmissao || raw.dataEmissao || ''),
    codigoAutenticidade: String(cert.codigoAutenticidade || raw.codigoAutenticidade || ''),
    status: String(cert.status || raw.status || 'valido'),
    assinanteNome: cert.assinanteNome || raw.assinanteNome || null,
  };
}

/** Sanitiza registro de Campeonato */
export function sanitizeChampionship(champ: any): any {
  if (!champ) return null;
  const raw = champ.rawCampeonato || {};

  return {
    id: String(champ.id || ''),
    nome: String(champ.nome || ''),
    data: String(champ.data || raw.data || ''),
    local: String(champ.local || raw.local || ''),
    cidade: String(champ.cidade || raw.cidade || 'Aracaju/SE'),
    status: String(champ.status || raw.status || 'aberto'),
    categorias: Array.isArray(champ.categorias) ? champ.categorias : (raw.categorias || []),
    regras: champ.regras || raw.regras || null,
    valorInscricao: champ.valorInscricao || raw.valorInscricao || null,
  };
}

/** Sanitiza registro de Inscrição/Luta em Campeonato */
export function sanitizeChampionshipRegistration(reg: any): any {
  if (!reg) return null;
  const raw = reg.rawInscricao || {};

  return {
    id: String(reg.id || ''),
    campeonatoId: String(reg.campeonatoId || ''),
    campeonatoNome: String(reg.campeonatoNome || raw.campeonatoNome || ''),
    atletaId: String(reg.atletaId || reg.alunoId || ''),
    atletaNome: String(reg.atletaNome || reg.alunoNome || raw.atletaNome || ''),
    categoria: String(reg.categoria || raw.categoria || ''),
    peso: String(reg.peso || raw.peso || ''),
    faixa: String(reg.faixa || raw.faixa || ''),
    statusInscricao: String(reg.status || reg.statusInscricao || 'confirmada'),
    chaveLuta: reg.chaveLuta || raw.chaveLuta || null,
    posicaoPodio: reg.posicaoPodio || raw.posicaoPodio || null,
  };
}

/** Sanitiza registro de Ticket/Protocolo */
export function sanitizeTicket(ticket: any): any {
  if (!ticket) return null;
  const raw = ticket.rawNotificacao || ticket;

  return {
    id: String(ticket.id || raw.id || ''),
    protocolo: String(ticket.protocol || raw.protocol || ticket.protocolo || raw.protocolo || ''),
    status: String(ticket.status || raw.status || 'Aberto'),
    solicitante: String(ticket.solicitante || raw.solicitante || ''),
    solicitanteRole: String(ticket.solicitanteRole || raw.solicitanteRole || ''),
    modulo: String(ticket.modulo || raw.modulo || 'Geral'),
    prioridade: String(ticket.prioridade || raw.prioridade || 'Normal'),
    descricao: String(ticket.descricao || raw.descricao || ''),
    data: String(ticket.data || raw.data || ''),
    respostas: Array.isArray(ticket.respostas) ? ticket.respostas : Array.isArray(raw.respostas) ? raw.respostas : [],
    aiDiagnosis: ticket.aiDiagnosis || raw.aiDiagnosis || null,
  };
}

/** Sanitiza registro Financeiro/Mensalidade */
export function sanitizeFinancialRecord(record: any, isSelfOrAdmin = false): any {
  if (!record) return null;
  const raw = record.rawMensalidade || {};

  return {
    id: String(record.id || ''),
    alunoId: String(record.alunoId || ''),
    alunoNome: String(record.alunoNome || raw.alunoNome || ''),
    competencia: String(record.competencia || raw.competencia || ''),
    valor: Number(record.valor ?? raw.valor ?? 0),
    dataVencimento: String(record.dataVencimento || raw.dataVencimento || ''),
    dataPagamento: record.dataPagamento || raw.dataPagamento || null,
    status: String(record.status || raw.status || 'Pendente'),
    metodoPagamento: record.metodoPagamento || raw.metodoPagamento || null,
    observacao: isSelfOrAdmin ? record.observacao || raw.observacao : undefined,
  };
}
