import { Student, User, ClassUnit, UserRole, Professor } from '../types';

export const SYSTEM_LAUNCH_DATE = '2026-08-31';

/**
 * Retorna a data de corte oficial e segura para um aluno.
 * Regra: maior data entre SYSTEM_LAUNCH_DATE ('2026-08-31') e a data real de cadastro/criação do aluno no sistema.
 * O cálculo de frequência e faltas NUNCA pode considerar dias letivos anteriores a essa data de corte.
 */
export function getStudentEffectiveCutoffDate(student?: any, user?: any): string {
  if (!student && !user) return SYSTEM_LAUNCH_DATE;

  const candidateDates: string[] = [];

  const addValidDate = (val: any) => {
    if (!val) return;
    if (val instanceof Date && !isNaN(val.getTime())) {
      candidateDates.push(val.toISOString().split('T')[0]);
      return;
    }
    const s = String(val).trim();
    if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) {
      const iso = s.slice(0, 10);
      if (!iso.startsWith('2025-01-01') && !iso.startsWith('2020-')) {
        candidateDates.push(iso);
      }
    }
  };

  // 1. Verificar propriedades diretas do aluno
  addValidDate(student?.createdAt);
  addValidDate(student?.dataCadastro);
  addValidDate(student?.dataAprovacao);

  // 2. Verificar usuário vinculado
  addValidDate(user?.createdAt);
  addValidDate(user?.dataCadastro);
  addValidDate(user?.dataAprovacao);
  addValidDate(user?.dataInscricao);

  // 3. dataInicioTreino só conta como início de sistema se for >= SYSTEM_LAUNCH_DATE
  if (student?.dataInicioTreino && String(student.dataInicioTreino).slice(0, 10) >= SYSTEM_LAUNCH_DATE) {
    addValidDate(student.dataInicioTreino);
  }
  if (user?.dataInicioTreino && String(user.dataInicioTreino).slice(0, 10) >= SYSTEM_LAUNCH_DATE) {
    addValidDate(user.dataInicioTreino);
  }

  candidateDates.sort();
  const realEntryDate = candidateDates.length > 0 ? candidateDates[0] : SYSTEM_LAUNCH_DATE;

  // A data de corte é a MAIOR entre a data de lançamento do sistema (2026-08-31) e a data real do cadastro
  return realEntryDate > SYSTEM_LAUNCH_DATE ? realEntryDate : SYSTEM_LAUNCH_DATE;
}

/**
 * Normaliza strings para comparação insensível a acentos, maiúsculas e espaços.
 */
export function normalizeText(val?: string | null): string {
  if (!val) return '';
  return val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normaliza CPF mantendo apenas dígitos numéricos.
 */
export function cleanCpfDigits(cpf?: string | null): string {
  if (!cpf) return '';
  return String(cpf).replace(/\D/g, '');
}

/**
 * Validação estrutural de CPF com algoritmo dos dígitos verificadores (Módulo 11).
 */
export function validarCPF(cpf?: string | null): boolean {
  if (!cpf) return false;
  const clean = cleanCpfDigits(cpf);
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) soma += parseInt(clean.charAt(i), 10) * (10 - i);
  let resto = 11 - (soma % 11);
  let digito1 = resto === 10 || resto === 11 ? 0 : resto;
  if (digito1 !== parseInt(clean.charAt(9), 10)) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) soma += parseInt(clean.charAt(i), 10) * (11 - i);
  resto = 11 - (soma % 11);
  let digito2 = resto === 10 || resto === 11 ? 0 : resto;
  if (digito2 !== parseInt(clean.charAt(10), 10)) return false;

  return true;
}

/**
 * Mascara CPF de forma segura para não expor dados sensíveis em logs ou exibições públicas.
 */
export function maskCpfSafe(cpf?: string | null): string {
  if (!cpf) return '***';
  const clean = cleanCpfDigits(cpf);
  if (clean.length === 11) {
    return `${clean.slice(0, 3)}.***.***-${clean.slice(9, 11)}`;
  }
  const str = String(cpf).trim();
  if (str.length > 4) {
    return `${str.slice(0, 4)}***`;
  }
  return '***';
}

/**
 * Compara dois identificadores (numéricos ou strings) de forma segura e tolerante.
 * Exemplo: 378 === "378" -> true
 */
export function areIdsEqual(idA?: any, idB?: any): boolean {
  if (idA === undefined || idA === null || idB === undefined || idB === null) {
    return false;
  }
  const strA = String(idA).trim();
  const strB = String(idB).trim();
  if (!strA || !strB) return false;
  if (strA === strB) return true;

  const numA = Number(strA);
  const numB = Number(strB);
  if (!isNaN(numA) && !isNaN(numB) && numA === numB) {
    return true;
  }
  return false;
}

/**
 * 2. FUNÇÃO CENTRAL DE IDENTIDADE
 * Localiza o User correspondente a uma entidade derivada (Student, Professor, User, etc.).
 * Ordem estrita de resolução de identidade (anti-colisão entre tabelas):
 *   1) CPF limpo válido (11 dígitos, autoridade civil)
 *   2) entity.usuarioId correspondendo a user.id ou user.uid (FK explícita)
 *   3) entity.userId correspondendo a user.uid ou user.id (FK explícita)
 *   4) E-mail limpo (não genérico @arena.com)
 *   5) entity.id correspondendo a user.uid (se for UID alfanumérico)
 *   6) entity.id correspondendo a user.id (SOMENTE se não houver conflito de CPF ou outro usuarioId)
 *
 * REGRA ABSOLUTA: NÃO faz correspondência frouxa por nome! Nome NÃO é chave de identidade.
 */
export function findCanonicalUser(entity?: any, usuarios?: User[]): User | null {
  if (!entity || !Array.isArray(usuarios) || usuarios.length === 0) {
    return null;
  }

  const entId = entity.id !== undefined && entity.id !== null ? entity.id : null;
  const entUsuarioId = entity.usuarioId !== undefined && entity.usuarioId !== null ? entity.usuarioId : null;
  const entUserId = entity.userId !== undefined && entity.userId !== null ? entity.userId : null;
  const entCpf = cleanCpfDigits(entity.cpf || entity.loginCpf);
  const entEmail = entity.email ? String(entity.email).trim().toLowerCase() : '';

  // 1. Prioridade Máxima: CPF normalizado válido (11 dígitos, ignorando '00000000000')
  if (entCpf && entCpf.length === 11 && entCpf !== '00000000000') {
    const matchByCpf = usuarios.find((u) => {
      if (!u || !u.cpf) return false;
      return cleanCpfDigits(u.cpf) === entCpf;
    });
    if (matchByCpf) return matchByCpf;
  }

  // 2. Chave estrangeira explícita de usuário (usuarioId)
  if (entUsuarioId !== null) {
    const matchByUsuarioId = usuarios.find((u) => {
      if (!u) return false;
      return areIdsEqual(u.id, entUsuarioId) || String(u.uid) === String(entUsuarioId);
    });
    if (matchByUsuarioId) return matchByUsuarioId;
  }

  // 3. Chave estrangeira explícita de usuário (userId / UID)
  if (entUserId !== null) {
    const matchByUserId = usuarios.find((u) => {
      if (!u) return false;
      return String(u.uid) === String(entUserId) || areIdsEqual(u.id, entUserId);
    });
    if (matchByUserId) return matchByUserId;
  }

  // 4. Busca por E-mail normalizado (apenas e-mails válidos não genéricos @arena.com)
  if (entEmail && entEmail.includes('@') && !entEmail.endsWith('@arena.com')) {
    const matchByEmail = usuarios.find((u) => {
      if (!u || !u.email) return false;
      return String(u.email).trim().toLowerCase() === entEmail;
    });
    if (matchByEmail) return matchByEmail;
  }

  // 5. Se entity.id for explicitamente um UID alfanumérico no formato "usr-..."
  if (entId !== null && typeof entId === 'string' && entId.startsWith('usr-')) {
    const matchByUid = usuarios.find((u) => u && String(u.uid) === entId);
    if (matchByUid) return matchByUid;
  }

  // 6. Fallback por entity.id === user.id com proteção estrita contra colisão entre tabelas e CPFs
  if (entId !== null) {
    const matchById = usuarios.find((u) => {
      if (!u) return false;
      const idMatch = areIdsEqual(u.id, entId) || String(u.uid) === String(entId);
      if (!idMatch) return false;

      // Proteção anti-colisão: Se ambos têm CPF e são diferentes, NÃO são a mesma pessoa!
      const uCpf = cleanCpfDigits(u.cpf);
      if (entCpf && uCpf && entCpf.length === 11 && uCpf.length === 11 && entCpf !== uCpf) {
        return false;
      }
      // Se entity já tem usuarioId apontando para outro usuário, rejeitar
      if (entUsuarioId !== null && !areIdsEqual(entUsuarioId, u.id)) {
        return false;
      }
      // Proteção inter-tabelas (alunos x users): sequências numéricas de tabelas diferentes são independentes.
      // Se a entidade não é um User confirmado (ex.: vem da tabela alunos), exigir confirmação por nome ou CPF idêntico.
      const isEntityConfirmedUser = Boolean(entity.tipo && ['admin', 'professor', 'instrutor', 'aluno'].includes(entity.tipo));
      if (!isEntityConfirmedUser && typeof entId === 'number') {
        const entNormName = entity.nome ? normalizeText(entity.nome) : '';
        const uNormName = u.nome ? normalizeText(u.nome) : '';
        const namesMatch = Boolean(entNormName && uNormName && (entNormName === uNormName || entNormName.includes(uNormName) || uNormName.includes(entNormName)));
        const cpfsMatch = Boolean(entCpf && uCpf && entCpf === uCpf);
        if (!namesMatch && !cpfsMatch) {
          return false;
        }
      }
      return true;
    });
    if (matchById) return matchById;
  }

  return null;
}

/**
 * Localiza a ficha canônica de Student correspondente a um User.
 * Segue a mesma ordem estrita anti-colisão de IDs entre tabelas:
 * 1) CPF limpo de 11 dígitos
 * 2) student.usuarioId === user.id (FK explícita)
 * 3) student.userId === user.uid (FK explícita)
 * 4) Email limpo e não genérico
 * 5) student.id === user.uid (se for UID 'usr-')
 * 6) student.id === user.id SOMENTE com validação de nome/CPF (anti-colisão de sequências)
 */
export function findCanonicalStudentForUser(user?: User | null, alunos?: Student[]): Student | null {
  if (!user || !Array.isArray(alunos) || alunos.length === 0) {
    return null;
  }

  const uId = user.id !== undefined && user.id !== null ? user.id : null;
  const uUid = user.uid ? String(user.uid) : '';
  const uCpf = cleanCpfDigits(user.cpf);
  const uEmail = user.email ? String(user.email).trim().toLowerCase() : '';

  // 1. CPF normalizado válido (11 dígitos)
  if (uCpf && uCpf.length === 11 && uCpf !== '00000000000') {
    const matchByCpf = alunos.find((a) => {
      if (!a || !a.cpf) return false;
      return cleanCpfDigits(a.cpf) === uCpf;
    });
    if (matchByCpf) return matchByCpf;
  }

  // 2. Chave estrangeira explícita (usuarioId)
  if (uId !== null) {
    const matchByUsuarioId = alunos.find((a) => {
      if (!a || a.usuarioId === undefined || a.usuarioId === null) return false;
      return areIdsEqual(a.usuarioId, uId);
    });
    if (matchByUsuarioId) return matchByUsuarioId;
  }

  // 3. Chave estrangeira por UID (userId)
  if (uUid) {
    const matchByUserId = alunos.find((a) => {
      if (!a || !a.userId) return false;
      return String(a.userId) === uUid;
    });
    if (matchByUserId) return matchByUserId;
  }

  // 4. E-mail normalizado
  if (uEmail && uEmail.includes('@') && !uEmail.endsWith('@arena.com')) {
    const matchByEmail = alunos.find((a) => {
      if (!a || !a.email) return false;
      return String(a.email).trim().toLowerCase() === uEmail;
    });
    if (matchByEmail) return matchByEmail;
  }

  // 5. aluno.id === user.uid (se aluno tem id como UID)
  if (uUid) {
    const matchByIdUid = alunos.find((a) => a && String(a.id) === uUid);
    if (matchByIdUid) return matchByIdUid;
  }

  // 6. aluno.id === user.id (fallback seguro com guarda estrita inter-tabelas)
  if (uId !== null) {
    const matchById = alunos.find((a) => {
      if (!a) return false;
      if (!areIdsEqual(a.id, uId)) return false;
      if (a.usuarioId !== undefined && a.usuarioId !== null && !areIdsEqual(a.usuarioId, uId)) return false;
      const aCpf = cleanCpfDigits(a.cpf);
      if (uCpf && aCpf && uCpf.length === 11 && aCpf.length === 11 && uCpf !== aCpf) return false;

      // Proteção inter-tabelas (alunos.id x users.id): sequências numéricas distintas
      // Exigir confirmação de nome normalizado ou CPF idêntico
      const aNormName = a.nome ? normalizeText(a.nome) : '';
      const uNormName = user.nome ? normalizeText(user.nome) : '';
      const namesMatch = Boolean(aNormName && uNormName && (aNormName === uNormName || aNormName.includes(uNormName) || uNormName.includes(aNormName)));
      const cpfsMatch = Boolean(uCpf && aCpf && uCpf === aCpf);
      if (!namesMatch && !cpfsMatch) {
        return false;
      }

      return true;
    });
    if (matchById) return matchById;
  }

  return null;
}

/**
 * 1. RESOLUÇÃO CENTRAL DO PERFIL ATUAL
 * users.tipo É A FONTE CANÔNICA ABSOLUTA DO CARGO ATUAL.
 *
 * Valores possíveis: 'admin' | 'professor' | 'instrutor' | 'aluno'.
 * Nunca deduz o cargo apenas porque existe uma ficha antiga em alunos ou professores.
 */
export function resolveCurrentUserRole(entity?: any, usuarios?: User[]): UserRole {
  if (!entity) return 'aluno';

  // Se entity for um User com tipo definido
  if (entity.tipo && ['admin', 'professor', 'instrutor', 'aluno'].includes(entity.tipo)) {
    // Se passamos a lista de usuários, conferimos a autoridade canônica do banco
    if (usuarios && usuarios.length > 0) {
      const canonicalUser = findCanonicalUser(entity, usuarios);
      if (canonicalUser && canonicalUser.tipo) {
        return canonicalUser.tipo as UserRole;
      }
    }
    return entity.tipo as UserRole;
  }

  // Se for entidade derivada (Student, Professor, etc.), localiza o User canônico
  if (usuarios && usuarios.length > 0) {
    const canonicalUser = findCanonicalUser(entity, usuarios);
    if (canonicalUser && canonicalUser.tipo) {
      return canonicalUser.tipo as UserRole;
    }
  }

  // Fallback seguro se não houver lista de usuários
  if (entity.tipo === 'professor' || entity.cargo === 'professor') return 'professor';
  if (entity.tipo === 'instrutor' || entity.cargo === 'instrutor') return 'instrutor';
  if (entity.tipo === 'admin' || entity.cargo === 'admin') return 'admin';

  return 'aluno';
}

/**
 * 3. REGRA CANÔNICA DE ALUNO OPERACIONAL (isAlunoOperacional)
 *
 * Regra Obrigatória:
 * 1. Localizar o User correspondente via findCanonicalUser;
 * 2. users.tipo DEVE ser estritamente 'aluno';
 *    (Se users.tipo for 'professor', 'instrutor' ou 'admin', retorna FALSE!);
 * 3. O usuário e a ficha devem estar aprovados e com status operacional válido;
 * 4. Fichas históricas de professores/instrutores não participam como alunos operacionais.
 */
export function isAlunoOperacional(aluno?: Student | null, usuarios?: User[]): boolean {
  if (!aluno) return false;

  // 1. Verificação Canônica com o User em users (Prioridade Canônica Absoluta)
  if (usuarios && usuarios.length > 0) {
    const matchedUser = findCanonicalUser(aluno, usuarios);

    if (matchedUser) {
      // REGRA DE OURO: users.tipo é autoridade canônica!
      if (matchedUser.tipo !== 'aluno') {
        // Se a pessoa hoje é professor, instrutor ou admin, sua ficha antiga de aluno é HISTÓRICA!
        return false;
      }

      // Verificação de aprovação e status do User
      if (matchedUser.aprovado === false) return false;
      if ((matchedUser as any).ativo === false) return false;

      const statusUser = normalizeText(matchedUser.status);
      if (
        statusUser === 'pendente' ||
        statusUser === 'aguardando' ||
        statusUser === 'aguardando_aprovacao' ||
        statusUser === 'rejeitado' ||
        statusUser === 'inativo' ||
        statusUser === 'bloqueado' ||
        statusUser === 'desativado'
      ) {
        return false;
      }

      // Usuário canônico atual é aluno e está ativo/aprovado
      return true;
    }
  }

  // 2. Fallback quando não há User no array users (ex: offline ou lista parcial)
  if (aluno.ativo === false) return false;
  if ((aluno as any).aprovado === false) return false;

  const statusAluno = normalizeText(aluno.status);
  if (
    statusAluno === 'pendente' ||
    statusAluno === 'aguardando' ||
    statusAluno === 'aguardando_aprovacao' ||
    statusAluno === 'rejeitado' ||
    statusAluno === 'inativo' ||
    statusAluno === 'bloqueado' ||
    statusAluno === 'desativado'
  ) {
    return false;
  }

  if (aluno.tipo && aluno.tipo !== 'aluno') {
    return false;
  }

  return true;
}

/**
 * 4. REGRA CANÔNICA DE PROFESSOR OPERACIONAL (isProfessorOperacional)
 *
 * Exige: users.tipo === 'professor' e status aprovado/ativo.
 * Um registro em professores[] cuja pessoa mudou para 'aluno' ou 'instrutor' NÃO é professor operacional.
 */
export function isProfessorOperacional(prof?: any | null, usuarios?: User[]): boolean {
  if (!prof) return false;

  if (prof.ativo === false || prof.aprovado === false) return false;

  const statusProf = normalizeText(prof.status);
  if (statusProf === 'inativo' || statusProf === 'bloqueado' || statusProf === 'rejeitado' || statusProf === 'pendente') {
    return false;
  }

  if (usuarios && usuarios.length > 0) {
    const matchedUser = findCanonicalUser(prof, usuarios);
    if (matchedUser) {
      if (matchedUser.tipo !== 'professor') {
        return false;
      }
      if (matchedUser.aprovado === false || (matchedUser as any).ativo === false) return false;
      const statusUser = normalizeText(matchedUser.status);
      if (statusUser === 'inativo' || statusUser === 'bloqueado' || statusUser === 'rejeitado' || statusUser === 'pendente') {
        return false;
      }
      return true;
    }
  }

  // Fallback
  return prof.tipo === 'professor' || prof.cargo === 'professor';
}

/**
 * 4. REGRA CANÔNICA DE INSTRUTOR OPERACIONAL (isInstrutorOperacional)
 *
 * Exige: users.tipo === 'instrutor' e status aprovado/ativo.
 */
export function isInstrutorOperacional(instr?: any | null, usuarios?: User[]): boolean {
  if (!instr) return false;

  if (instr.ativo === false || instr.aprovado === false) return false;

  const statusInstr = normalizeText(instr.status);
  if (statusInstr === 'inativo' || statusInstr === 'bloqueado' || statusInstr === 'rejeitado' || statusInstr === 'pendente') {
    return false;
  }

  if (usuarios && usuarios.length > 0) {
    const matchedUser = findCanonicalUser(instr, usuarios);
    if (matchedUser) {
      if (matchedUser.tipo !== 'instrutor') {
        return false;
      }
      if (matchedUser.aprovado === false || (matchedUser as any).ativo === false) return false;
      const statusUser = normalizeText(matchedUser.status);
      if (statusUser === 'inativo' || statusUser === 'bloqueado' || statusUser === 'rejeitado' || statusUser === 'pendente') {
        return false;
      }
      return true;
    }
  }

  // Fallback
  return instr.tipo === 'instrutor' || instr.cargo === 'instrutor';
}

/**
 * REGRA DE DOCENTE OPERACIONAL (Professor OU Instrutor)
 */
export function isDocenteOperacional(docente?: any | null, usuarios?: User[]): boolean {
  return isProfessorOperacional(docente, usuarios) || isInstrutorOperacional(docente, usuarios);
}

/**
 * Vínculo Canônico Aluno ↔ Turma:
 * Prioriza o ID canônico da turma (turmaId / turmaIds) sobre o nome textual.
 * NUNCA associa turmas aleatórias apenas porque o professor é o mesmo.
 */
export function isAlunoInTurma(aluno: Student, turma: ClassUnit, user?: User | null, allTurmas: ClassUnit[] = []): boolean {
  if (!aluno || !turma) return false;

  const targetTurmaId = String(turma.id).trim().toLowerCase();
  const targetTurmaNomeNorm = normalizeText(turma.nome);

  // 0. Prioridade Absoluta: Múltiplas Turmas (1:N)
  if (Array.isArray(aluno.turmaIds) && aluno.turmaIds.length > 0) {
    if (aluno.turmaIds.some((tid) => String(tid).trim().toLowerCase() === targetTurmaId)) {
      return true;
    }
  }
  if (Array.isArray(aluno.turmas) && aluno.turmas.length > 0) {
    if (aluno.turmas.some((tn) => normalizeText(tn) === targetTurmaNomeNorm)) {
      return true;
    }
  }

  if (user) {
    if (Array.isArray(user.turmaIds) && user.turmaIds.length > 0) {
      if (user.turmaIds.some((tid) => String(tid).trim().toLowerCase() === targetTurmaId)) {
        return true;
      }
    }
    if (Array.isArray(user.turmas) && user.turmas.length > 0) {
      if (user.turmas.some((tn) => normalizeText(tn) === targetTurmaNomeNorm)) {
        return true;
      }
    }
  }

  // 1. Prioridade Canônica: ID Canônico da Turma (Legado / Unário)
  if (aluno.turmaId && (String(aluno.turmaId).trim().toLowerCase() === targetTurmaId || Number(aluno.turmaId) === Number(turma.id))) {
    return true;
  }
  if (user?.turmaId && (String(user.turmaId).trim().toLowerCase() === targetTurmaId || Number(user.turmaId) === Number(turma.id))) {
    return true;
  }

  // 2. Aluno possui o ID salvo no campo turma
  if (aluno.turma && String(aluno.turma).trim().toLowerCase() === targetTurmaId) {
    return true;
  }

  // 3. Comparação de Nome Exato Normalizado
  if (aluno.turma && turma.nome) {
    const aTurmaNorm = normalizeText(aluno.turma);
    if (aTurmaNorm === targetTurmaNomeNorm) return true;
  }
  if (user?.turma && turma.nome) {
    const uTurmaNorm = normalizeText(user.turma);
    if (uTurmaNorm === targetTurmaNomeNorm) return true;
  }

  // 4. Verificação de Matrícula na própria Turma (alunos / alunoIds da turma)
  const rawT = (turma as any).rawTurma
    ? (typeof (turma as any).rawTurma === 'string' ? JSON.parse((turma as any).rawTurma) : (turma as any).rawTurma)
    : {};
  const enrolledAlunos = (turma as any).alunos || rawT.alunos || rawT.alunoIds || rawT.studentIds;
  if (Array.isArray(enrolledAlunos)) {
    const sId = String(aluno.id).trim().toLowerCase();
    const uId = user?.id ? String(user.id).trim().toLowerCase() : '';
    const sCpf = cleanCpfDigits(aluno.cpf);
    const uCpf = cleanCpfDigits(user?.cpf);

    const isEnrolled = enrolledAlunos.some((al: any) => {
      if (!al) return false;
      if (typeof al === 'string' || typeof al === 'number') {
        const str = String(al).trim().toLowerCase();
        return str === sId || (uId && str === uId);
      }
      if (typeof al === 'object') {
        const alId = String(al.id || al.alunoId || al.userId || '').trim().toLowerCase();
        const alCpf = cleanCpfDigits(al.cpf);
        return (
          (alId && (alId === sId || (uId && alId === uId))) ||
          (alCpf && ((sCpf && alCpf === sCpf) || (uCpf && alCpf === uCpf)))
        );
      }
      return false;
    });

    if (isEnrolled) return true;
  }

  return false;
}

export interface StudentAssignedTurmasResult {
  turmaIds: string[];
  turmaNames: string[];
  turmas: ClassUnit[];
}

/**
 * Resolução Central Canônica das Turmas do Aluno:
 * Retorna as turmas às quais o aluno está efetivamente vinculado.
 * Se o aluno não tiver nenhuma turma vinculada, retorna listas vazias.
 * NUNCA herda todas as turmas de um professor.
 */
export function getStudentAssignedTurmas(
  student?: Student | null,
  user?: User | null,
  allTurmas: ClassUnit[] = []
): StudentAssignedTurmasResult {
  const turmaIdsSet = new Set<string>();
  const turmaNamesSet = new Set<string>();

  if (!student && !user) {
    return { turmaIds: [], turmaNames: [], turmas: [] };
  }

  const sRaw = (student as any)?.rawStudent
    ? (typeof (student as any).rawStudent === 'string' ? JSON.parse((student as any).rawStudent) : (student as any).rawStudent)
    : {};
  const uRaw = (user as any)?.rawUser
    ? (typeof (user as any).rawUser === 'string' ? JSON.parse((user as any).rawUser) : (user as any).rawUser)
    : {};

  const collectTurmaItem = (val: any) => {
    if (!val) return;
    if (typeof val === 'string' || typeof val === 'number') {
      const str = String(val).trim();
      if (!str) return;
      // Se for apenas dígitos / timestamp (ex: 1787272873300), trata como ID e NÃO como nome de turma
      if (/^\d+$/.test(str)) {
        turmaIdsSet.add(str);
      } else {
        turmaNamesSet.add(str);
      }
    } else if (Array.isArray(val)) {
      val.forEach((item) => collectTurmaItem(item));
    } else if (typeof val === 'object') {
      if (val.id) turmaIdsSet.add(String(val.id).trim());
      if (val.turmaId) turmaIdsSet.add(String(val.turmaId).trim());
      if (val.nome) {
        const nStr = String(val.nome).trim();
        if (/^\d+$/.test(nStr)) turmaIdsSet.add(nStr);
        else turmaNamesSet.add(nStr);
      }
      if (val.turma) {
        const tStr = String(val.turma).trim();
        if (/^\d+$/.test(tStr)) turmaIdsSet.add(tStr);
        else turmaNamesSet.add(tStr);
      }
    }
  };

  // 1. Coleta de turmaIds explícitos (Prioridade 1: usuario_turmas / turmaIds)
  if (Array.isArray(student?.turmaIds)) student!.turmaIds.forEach(collectTurmaItem);
  if (Array.isArray(user?.turmaIds)) user!.turmaIds.forEach(collectTurmaItem);
  if (Array.isArray(sRaw?.turmaIds)) sRaw.turmaIds.forEach(collectTurmaItem);
  if (Array.isArray(uRaw?.turmaIds)) uRaw.turmaIds.forEach(collectTurmaItem);

  // 2. Coleta de turmas textuais (turmas array)
  if (Array.isArray(student?.turmas)) student!.turmas.forEach(collectTurmaItem);
  if (Array.isArray(user?.turmas)) user!.turmas.forEach(collectTurmaItem);
  if (Array.isArray(sRaw?.turmas)) sRaw.turmas.forEach(collectTurmaItem);
  if (Array.isArray(uRaw?.turmas)) uRaw.turmas.forEach(collectTurmaItem);

  // 3. Coleta de turmaId unário (legado)
  if (student?.turmaId) collectTurmaItem(student.turmaId);
  if (user?.turmaId) collectTurmaItem(user.turmaId);
  if (sRaw?.turmaId) collectTurmaItem(sRaw.turmaId);
  if (uRaw?.turmaId) collectTurmaItem(uRaw.turmaId);

  // 4. Coleta de turma textual unária (legado)
  if (student?.turma) collectTurmaItem(student.turma);
  if (user?.turma) collectTurmaItem(user.turma);
  if (sRaw?.turma) collectTurmaItem(sRaw.turma);
  if (uRaw?.turma) collectTurmaItem(uRaw.turma);

  // 5. Coleta por matrícula direta na lista de alunos da turma
  const studentIds = new Set<string>();
  if (student?.id) studentIds.add(String(student.id).trim().toLowerCase());
  if (user?.id) studentIds.add(String(user.id).trim().toLowerCase());
  if ((user as any)?.uid) studentIds.add(String((user as any).uid).trim().toLowerCase());
  const sCpf = cleanCpfDigits(student?.cpf);
  const uCpf = cleanCpfDigits(user?.cpf);

  const matchedTurmasMap = new Map<string, ClassUnit>();

  (allTurmas || []).forEach((t) => {
    if (!t) return;
    const tId = String(t.id).trim();
    const tIdLower = tId.toLowerCase();
    const tNome = String(t.nome || '').trim();
    const tNomeNorm = normalizeText(tNome);

    const rawT = (t as any).rawTurma
      ? (typeof (t as any).rawTurma === 'string' ? JSON.parse((t as any).rawTurma) : (t as any).rawTurma)
      : {};
    const enrolledAlunos = (t as any).alunos || rawT.alunos || rawT.alunoIds || rawT.studentIds;

    let isEnrolledInTurma = false;
    if (Array.isArray(enrolledAlunos)) {
      isEnrolledInTurma = enrolledAlunos.some((al: any) => {
        if (!al) return false;
        if (typeof al === 'string' || typeof al === 'number') {
          const str = String(al).trim().toLowerCase();
          return studentIds.has(str);
        }
        if (typeof al === 'object') {
          const alId = String(al.id || al.alunoId || al.userId || '').trim().toLowerCase();
          const alCpf = cleanCpfDigits(al.cpf);
          return (alId && studentIds.has(alId)) || (alCpf && ((sCpf && alCpf === sCpf) || (uCpf && alCpf === uCpf)));
        }
        return false;
      });
    }

    const isMatchById = turmaIdsSet.has(tId) || Array.from(turmaIdsSet).some((k) => k.toLowerCase() === tIdLower);
    const isMatchByName = turmaNamesSet.has(tNome) || Array.from(turmaNamesSet).some((k) => normalizeText(k) === tNomeNorm);

    if (isEnrolledInTurma || isMatchById || isMatchByName) {
      turmaIdsSet.add(tId);
      if (tNome) turmaNamesSet.add(tNome);
      matchedTurmasMap.set(tId, t);
    }
  });

  const finalTurmas = Array.from(matchedTurmasMap.values());
  const finalTurmaIds = finalTurmas.length > 0
    ? finalTurmas.map((t) => String(t.id))
    : Array.from(turmaIdsSet);
  const finalTurmaNames = finalTurmas.length > 0
    ? finalTurmas.map((t) => t.nome)
    : Array.from(turmaNamesSet).filter((n) => !/^\d+$/.test(n));

  return {
    turmaIds: finalTurmaIds,
    turmaNames: finalTurmaNames,
    turmas: finalTurmas,
  };
}

/**
 * 5. NORMALIZADOR OPERACIONAL DE ALUNO (buildOperationalStudentView)
 *
 * Constrói a visão canônica unificada de um competidor/aluno combinando:
 * - User: autoridade de identidade e dados cadastrais (nome, email, fotoPerfil, cpf, whatsapp, status, aprovado, tipo)
 * - Student: dados esportivos (faixa, grau, idade, dataNascimento, checkins, presencas, pontos, medalhas, documentos, contatos de emergência)
 * - usuario_turmas / turmasList: vínculos 1:N com turmas
 */
export function buildOperationalStudentView(
  user?: User | null,
  student?: Student | null,
  turmasList: ClassUnit[] = []
): Student {
  const currentIso = new Date().toISOString();
  const currentTodayStr = currentIso.slice(0, 10);
  const rawU = (user || {}) as any;
  const rawS = (student || {}) as any;

  // 1. Identificadores Canônicos
  const canonicalId = student?.id !== undefined && student?.id !== null
    ? student.id
    : (user?.id !== undefined && user?.id !== null ? Number(user.id) : Date.now());

  const canonicalUsuarioId = user?.id !== undefined && user?.id !== null
    ? Number(user.id)
    : (rawS.usuarioId !== undefined && rawS.usuarioId !== null ? Number(rawS.usuarioId) : null);

  const canonicalUserId = user?.uid ? String(user.uid) : (rawS.userId ? String(rawS.userId) : (canonicalUsuarioId ? String(canonicalUsuarioId) : undefined));

  // 2. Dados de Identidade (Prioridade User)
  const canonicalNome = (user?.nome || rawU.name || student?.nome || 'Aluno Arena').trim();
  const canonicalEmail = (user?.email && !user.email.endsWith('@arena.com'))
    ? user.email.trim().toLowerCase()
    : (student?.email && !student.email.endsWith('@arena.com') ? student.email.trim().toLowerCase() : (user?.email || student?.email || ''));
  const canonicalFotoPerfil = user?.fotoPerfil || rawU.foto || student?.fotoPerfil || '';
  const canonicalCpf = user?.cpf || student?.cpf || '';
  const canonicalCpfDigits = cleanCpfDigits(canonicalCpf);
  const isCpfExplicitlyProvisorio = canonicalCpf.toUpperCase().startsWith('INF-') || canonicalCpf.toUpperCase().startsWith('IIP-');
  const hasValid11DigitCpf = canonicalCpfDigits.length === 11 && !isCpfExplicitlyProvisorio;
  const canonicalIsCpfProvisorio = isCpfExplicitlyProvisorio || (!hasValid11DigitCpf && !canonicalCpf.includes('@') && Boolean(user?.isCpfProvisorio ?? student?.isCpfProvisorio));
  const canonicalWhatsapp = user?.whatsapp || rawU.telefone || student?.whatsapp || student?.telefone || '';

  // 3. Status Operacional (Prioridade User)
  const isApproved = user ? (user.aprovado !== false) : ((student as any)?.aprovado !== false);
  const isUserActive = user ? ((user as any).ativo !== false && user.status !== 'inativo' && user.status !== 'desativado' && user.status !== 'bloqueado') : true;
  const isStudentActive = student ? (student.ativo !== false) : true;
  const canonicalAtivo = user ? (isApproved && isUserActive) : isStudentActive;
  const canonicalStatus = user?.status || student?.status || (canonicalAtivo ? 'ativo' : 'pendente');

  // 4. Datas Canônicas (Prioridade: Cadastro vs Início Treino)
  const isInvalidOrOldMock = (d?: string) => !d || d.startsWith('2025-01-01') || d.length < 8;

  let canonicalDataCadastro = currentTodayStr;
  if (user?.dataCadastro && !isInvalidOrOldMock(user.dataCadastro)) {
    canonicalDataCadastro = user.dataCadastro.slice(0, 10);
  } else if (user?.createdAt && !isInvalidOrOldMock(user.createdAt)) {
    canonicalDataCadastro = user.createdAt.slice(0, 10);
  } else if (student?.dataCadastro && !isInvalidOrOldMock(student.dataCadastro)) {
    canonicalDataCadastro = student.dataCadastro.slice(0, 10);
  } else if (student?.createdAt && !isInvalidOrOldMock(student.createdAt)) {
    canonicalDataCadastro = student.createdAt.slice(0, 10);
  }

  let canonicalDataInicioTreino = canonicalDataCadastro;
  if (student?.dataInicioTreino && !isInvalidOrOldMock(student.dataInicioTreino)) {
    canonicalDataInicioTreino = student.dataInicioTreino.slice(0, 10);
  } else if (user?.dataInicioTreino && !isInvalidOrOldMock(user.dataInicioTreino)) {
    canonicalDataInicioTreino = user.dataInicioTreino.slice(0, 10);
  }

  const canonicalCreatedAt = (user?.createdAt && !isInvalidOrOldMock(user.createdAt))
    ? user.createdAt
    : ((student?.createdAt && !isInvalidOrOldMock(student.createdAt)) ? student.createdAt : currentIso);

  // 5. Múltiplas Turmas (1:N)
  const turmaIdsSet = new Set<string>();
  const turmaNamesSet = new Set<string>();

  const collectTurma = (tIdVal?: any, tNomeVal?: any) => {
    if (tIdVal !== undefined && tIdVal !== null && String(tIdVal).trim() !== '') {
      turmaIdsSet.add(String(tIdVal).trim());
    }
    if (tNomeVal !== undefined && tNomeVal !== null && String(tNomeVal).trim() !== '') {
      const trimmed = String(tNomeVal).trim();
      if (/^\d+$/.test(trimmed)) {
        turmaIdsSet.add(trimmed);
      } else {
        turmaNamesSet.add(trimmed);
      }
    }
  };

  if (Array.isArray(student?.turmaIds)) student!.turmaIds.forEach((id) => collectTurma(id, undefined));
  if (Array.isArray(user?.turmaIds)) user!.turmaIds.forEach((id) => collectTurma(id, undefined));
  if (Array.isArray(student?.turmas)) student!.turmas.forEach((n) => collectTurma(undefined, n));
  if (Array.isArray(user?.turmas)) user!.turmas.forEach((n) => collectTurma(undefined, n));

  if (student?.turmaId) collectTurma(student.turmaId, student.turma);
  if (user?.turmaId) collectTurma(user.turmaId, user.turma);
  if (student?.turma && !student.turmaId) collectTurma(undefined, student.turma);
  if (user?.turma && !user.turmaId) collectTurma(undefined, user.turma);

  // Se tivermos a lista de turmas completas, mapeia nomes ↔ IDs e filtra orfãs/inexistentes
  if (turmasList && turmasList.length > 0) {
    const validTurmaNames = new Set<string>();
    const validTurmaIds = new Set<string>();

    turmasList.forEach((t) => {
      const tIdStr = String(t.id);
      const isIdMatched = turmaIdsSet.has(tIdStr);
      const isNameMatched = t.nome && (turmaNamesSet.has(t.nome) || turmaNamesSet.has(t.nome.toUpperCase()) || Array.from(turmaNamesSet).some((n) => normalizeText(n) === normalizeText(t.nome)));

      if (isIdMatched || isNameMatched) {
        validTurmaIds.add(tIdStr);
        if (t.nome) validTurmaNames.add(t.nome);
      }
    });

    if (validTurmaIds.size > 0 || validTurmaNames.size > 0) {
      turmaIdsSet.clear();
      turmaNamesSet.clear();
      validTurmaIds.forEach((id) => turmaIdsSet.add(id));
      validTurmaNames.forEach((n) => turmaNamesSet.add(n));
    } else {
      // Remove any purely numeric string from turmaNamesSet
      Array.from(turmaNamesSet).forEach((n) => {
        if (/^\d+$/.test(n)) {
          turmaNamesSet.delete(n);
        }
      });
    }
  }

  const finalTurmaIds = Array.from(turmaIdsSet);
  const finalTurmaNames = Array.from(turmaNamesSet).filter((n) => !/^\d+$/.test(n));
  let primaryTurmaName = finalTurmaNames[0] || '';
  if (!primaryTurmaName && student?.turma && !/^\d+$/.test(String(student.turma).trim())) {
    primaryTurmaName = String(student.turma).trim();
  }
  if (!primaryTurmaName && user?.turma && !/^\d+$/.test(String(user.turma).trim())) {
    primaryTurmaName = String(user.turma).trim();
  }
  const primaryTurmaId = finalTurmaIds[0] || (student?.turmaId ? String(student.turmaId) : (user?.turmaId ? String(user.turmaId) : ''));

  // 6. Dados Esportivos / Técnicos
  const finalFaixa = student?.faixa || (student as any)?.graduacao || user?.faixa || 'Branca';
  const finalGrau = (student as any)?.grau || student?.graus || '';
  const finalIdade = typeof student?.idade === 'number' ? student.idade : 18;
  const finalDataNascimento = student?.dataNascimento || user?.dataNascimento || '';
  const finalGenero = student?.genero || user?.genero || '';
  const finalProfId = student?.professorResponsavelId ?? user?.professorResponsavelId;
  const finalProfNome = student?.professorResponsavelNome || user?.professorResponsavelNome || '';

  return {
    ...(student || {}),
    id: canonicalId,
    usuarioId: canonicalUsuarioId,
    userId: canonicalUserId,
    nome: canonicalNome,
    email: canonicalEmail,
    fotoPerfil: canonicalFotoPerfil,
    cpf: canonicalCpf,
    isCpfProvisorio: canonicalIsCpfProvisorio,
    whatsapp: canonicalWhatsapp,
    faixa: finalFaixa,
    graduacao: finalFaixa,
    graus: finalGrau,
    grau: finalGrau,
    idade: finalIdade,
    dataNascimento: finalDataNascimento,
    genero: finalGenero,
    ativo: canonicalAtivo,
    status: canonicalStatus,
    tipo: 'aluno',
    turma: primaryTurmaName,
    turmaId: primaryTurmaId,
    turmaIds: finalTurmaIds,
    turmas: finalTurmaNames,
    dataCadastro: canonicalDataCadastro,
    dataInicioTreino: canonicalDataInicioTreino,
    createdAt: canonicalCreatedAt,
    professorResponsavelId: finalProfId,
    professorResponsavelNome: finalProfNome,
    checkins: Array.isArray(student?.checkins) ? student!.checkins : [],
    pontosCompeticao: typeof student?.pontosCompeticao === 'number' ? student.pontosCompeticao : 0,
    presencas: typeof student?.presencas === 'number' ? student.presencas : 0,
    medalhasOuro: typeof student?.medalhasOuro === 'number' ? student.medalhasOuro : 0,
    medalhasPrata: typeof student?.medalhasPrata === 'number' ? student.medalhasPrata : 0,
    medalhasBronze: typeof student?.medalhasBronze === 'number' ? student.medalhasBronze : 0,
    mediaGeral: typeof student?.mediaGeral === 'number' ? student.mediaGeral : 0,
    notaAvaliacao: student?.notaAvaliacao !== undefined ? student.notaAvaliacao : null,
    historicoGraduacoes: Array.isArray(student?.historicoGraduacoes) ? student!.historicoGraduacoes : [],
    documentos: Array.isArray((student as any)?.documentos) ? (student as any)!.documentos : [],
    contatoEmergenciaNome: student?.contatoEmergenciaNome || user?.contatoEmergenciaNome || '',
    contatoEmergenciaTelefone: student?.contatoEmergenciaTelefone || user?.contatoEmergenciaTelefone || '',
    responsavelNome: student?.responsavelNome || user?.responsavelNome || '',
    responsavelCpf: student?.responsavelCpf || user?.responsavelCpf || '',
    responsavelTelefone: student?.responsavelTelefone || user?.responsavelTelefone || '',
    responsavelEmail: student?.responsavelEmail || user?.responsavelEmail || '',
    endereco: student?.endereco || user?.endereco || '',
    tipoSangue: student?.tipoSangue || user?.tipoSangue || '',
    alergico: student?.alergico || user?.alergico || 'Nenhum',
    observacoesMedicas: (student as any)?.observacoesMedicas || '',
    academia: student?.academia || user?.academia || '',
  } as Student;
}

/**
 * 6. CONSTRUTOR CANÔNICO DA LISTA DE ALUNOS OPERACIONAIS (buildOperationalStudentsList)
 *
 * Gera a lista de alunos para a Gestão de Alunos, Relatórios, Dashboard e Carteirinhas:
 * - Itera por todos os usuários em `usuarios` com users.tipo === 'aluno'
 * - Auto-cura fichas ausentes ou dessincronizadas em `alunos`
 * - Inclui alunos legados que não possuem usuário correspondente
 * - Exclui estritamente quem mudou de cargo (professor, instrutor, admin) ou foi excluído de users
 */
export function buildOperationalStudentsList(
  usuarios: User[] = [],
  alunos: Student[] = [],
  turmasList: ClassUnit[] = []
): Student[] {
  const result: Student[] = [];
  const processedUserIds = new Set<string>();
  const processedStudentIds = new Set<string>();
  const processedCpfs = new Set<string>();

  // 1. Processa todos os Users cujo tipo canônico é 'aluno'
  if (Array.isArray(usuarios) && usuarios.length > 0) {
    usuarios.forEach((u) => {
      if (!u || u.tipo !== 'aluno') return;

      // Status/Aprovação: Se for rejeitado ou inativo/desativado estrito, ignora
      const uStatus = normalizeText(u.status);
      if (uStatus === 'rejeitado' || uStatus === 'desativado' || uStatus === 'bloqueado' || (u as any).ativo === false) {
        return;
      }

      // Localiza ficha de aluno existente
      const matchingStudent = (alunos || []).find((s) => {
        if (!s) return false;
        if (s.usuarioId && areIdsEqual(s.usuarioId, u.id)) return true;
        const sRaw = s as any;
        if (sRaw.userId && (sRaw.userId === String(u.uid) || areIdsEqual(sRaw.userId, u.id))) return true;
        if (s.id && areIdsEqual(s.id, u.id)) return true;
        const sCpf = cleanCpfDigits(s.cpf);
        const uCpf = cleanCpfDigits(u.cpf);
        if (sCpf && uCpf && sCpf.length === 11 && sCpf === uCpf) return true;
        const sEmail = s.email ? String(s.email).trim().toLowerCase() : '';
        const uEmail = u.email ? String(u.email).trim().toLowerCase() : '';
        if (sEmail && uEmail && sEmail.includes('@') && !sEmail.endsWith('@arena.com') && sEmail === uEmail) return true;
        return false;
      });

      const opStudent = buildOperationalStudentView(u, matchingStudent, turmasList);
      result.push(opStudent);

      if (u.id !== undefined && u.id !== null) processedUserIds.add(String(u.id));
      if (u.uid) processedUserIds.add(String(u.uid));
      if (matchingStudent && matchingStudent.id !== undefined) processedStudentIds.add(String(matchingStudent.id));
      const cpfNorm = cleanCpfDigits(u.cpf || matchingStudent?.cpf);
      if (cpfNorm && cpfNorm.length === 11) processedCpfs.add(cpfNorm);
    });
  }

  // 2. Inclui alunos que ainda não possuem usuário correspondente (legado / standalone)
  if (Array.isArray(alunos) && alunos.length > 0) {
    alunos.forEach((s) => {
      if (!s) return;
      const sIdStr = String(s.id);
      const sUsuarioIdStr = s.usuarioId !== undefined && s.usuarioId !== null ? String(s.usuarioId) : '';
      const sCpfNorm = cleanCpfDigits(s.cpf);

      if (processedStudentIds.has(sIdStr)) return;
      if (sUsuarioIdStr && processedUserIds.has(sUsuarioIdStr)) return;
      if (sCpfNorm && sCpfNorm.length === 11) {
        if (processedCpfs.has(sCpfNorm)) return;
        processedCpfs.add(sCpfNorm);
      }

      // Se existir um User correspondente mas com outro tipo (ex: professor), NÃO inclui como aluno!
      if (usuarios && usuarios.length > 0) {
        const canonicalUser = findCanonicalUser(s, usuarios);
        if (canonicalUser && canonicalUser.tipo !== 'aluno') {
          return;
        }
      }

      // Se a própria ficha tiver tipo !== 'aluno'
      if (s.tipo && s.tipo !== 'aluno') {
        return;
      }

      if (s.ativo === false) return;

      const opStudent = buildOperationalStudentView(null, s, turmasList);
      result.push(opStudent);
      processedStudentIds.add(sIdStr);
    });
  }

  return result;
}
