import { Student, User, ClassUnit, UserRole, Professor } from '../types';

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
 * Ordem estrita de resolução de identidade (tolerante a string/número nos IDs):
 *   1) entity.id correspondendo a user.id ou user.uid
 *   2) entity.usuarioId ou entity.userId correspondendo a user.id ou user.uid
 *   3) CPF limpo (11 dígitos, ignorando CPFs genéricos/nulos)
 *   4) E-mail limpo (não genérico @arena.com)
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

  // 1. Busca prioritária por ID numérico ou UID direto
  const matchById = usuarios.find((u) => {
    if (!u) return false;
    // Se o próprio entity for um User
    if (entId !== null && (areIdsEqual(u.id, entId) || String(u.uid) === String(entId))) return true;
    // Se for Student/Professor com usuarioId
    if (entUsuarioId !== null && (areIdsEqual(u.id, entUsuarioId) || String(u.uid) === String(entUsuarioId))) return true;
    // Se for Student/Professor com userId
    if (entUserId !== null && (areIdsEqual(u.id, entUserId) || String(u.uid) === String(entUserId))) return true;
    return false;
  });
  if (matchById) return matchById;

  // 2. Busca por CPF normalizado (apenas 11 dígitos, ignorando '00000000000')
  if (entCpf && entCpf.length === 11 && entCpf !== '00000000000') {
    const matchByCpf = usuarios.find((u) => {
      if (!u || !u.cpf) return false;
      return cleanCpfDigits(u.cpf) === entCpf;
    });
    if (matchByCpf) return matchByCpf;
  }

  // 3. Busca por E-mail normalizado (apenas e-mails válidos não genéricos @arena.com)
  if (entEmail && entEmail.includes('@') && !entEmail.endsWith('@arena.com')) {
    const matchByEmail = usuarios.find((u) => {
      if (!u || !u.email) return false;
      return String(u.email).trim().toLowerCase() === entEmail;
    });
    if (matchByEmail) return matchByEmail;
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

  // 1. Verificação preliminar de flags booleanas do registro do aluno
  if (aluno.ativo === false) return false;
  if ((aluno as any).aprovado === false) return false;

  // 2. Verificação de status textual do aluno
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

  // 3. Verificação Canônica com o User em users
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
    } else {
      // Se não encontrou o user, verifica se a própria ficha do aluno indica outro cargo
      if (aluno.tipo && aluno.tipo !== 'aluno') {
        return false;
      }
    }
  } else {
    // Sem lista de usuários fornecida
    if (aluno.tipo && aluno.tipo !== 'aluno') {
      return false;
    }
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
 * Prioriza o ID canônico da turma (turmaId) sobre o nome textual.
 * Se não houver ID, utiliza comparação normalizada e fallback de professor responsável.
 */
export function isAlunoInTurma(aluno: Student, turma: ClassUnit): boolean {
  if (!aluno || !turma) return false;

  // 0. Prioridade Absoluta: Múltiplas Turmas (1:N)
  if (Array.isArray(aluno.turmaIds) && aluno.turmaIds.length > 0) {
    if (aluno.turmaIds.some((tid) => String(tid) === String(turma.id))) {
      return true;
    }
  }
  if (Array.isArray(aluno.turmas) && aluno.turmas.length > 0) {
    const tNomeNorm = normalizeText(turma.nome);
    if (aluno.turmas.some((tn) => normalizeText(tn) === tNomeNorm)) {
      return true;
    }
  }

  // 1. Prioridade Canônica: ID Canônico da Turma (Legado / Unário)
  if (aluno.turmaId && (String(aluno.turmaId) === String(turma.id) || Number(aluno.turmaId) === Number(turma.id))) {
    return true;
  }

  // 2. Aluno possui o ID salvo no campo turma
  if (aluno.turma && String(aluno.turma).trim() === String(turma.id).trim()) {
    return true;
  }

  // 3. Comparação de Nome Normalizado
  if (aluno.turma && turma.nome) {
    const aTurmaNorm = normalizeText(aluno.turma);
    const tNomeNorm = normalizeText(turma.nome);

    if (aTurmaNorm === tNomeNorm) return true;
    if (aTurmaNorm.length >= 3 && (aTurmaNorm.includes(tNomeNorm) || tNomeNorm.includes(aTurmaNorm))) {
      return true;
    }
  }

  // 4. Fallback por Professor Responsável
  if (
    turma.professorId &&
    aluno.professorResponsavelId &&
    String(turma.professorId) === String(aluno.professorResponsavelId)
  ) {
    // Se a turma do aluno for genérica ou não preenchida
    if (!aluno.turma || aluno.turma.toLowerCase().includes('geral') || aluno.turma.trim() === '') {
      return true;
    }
  }

  return false;
}
