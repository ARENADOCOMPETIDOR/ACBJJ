import { User, Professor, Student, ClassUnit, TituloTratamento } from '../types';

export const TRATAMENTOS_PROFESSORES_DISPONIVEIS: { valor: TituloTratamento; label: string }[] = [
  { valor: 'Professor', label: 'Professor' },
  { valor: 'Professora', label: 'Professora' },
  { valor: 'Instrutor', label: 'Instrutor' },
  { valor: 'Instrutora', label: 'Instrutora' },
  { valor: 'Mestre', label: 'Mestre' },
  { valor: 'Mestra', label: 'Mestra' },
  { valor: 'Sensei', label: 'Sensei' },
  { valor: 'Treinador', label: 'Treinador' },
  { valor: 'Treinadora', label: 'Treinadora' },
];

/**
 * Removes outdated or duplicate title prefixes from a professor's raw name
 * (e.g. "Mestre Yuri Cruz" -> "Yuri Cruz", "Professor Yuri Cruz" -> "Yuri Cruz")
 */
export function cleanProfessorBaseName(rawName?: string | null): string {
  if (!rawName || typeof rawName !== 'string') return '';
  let cleaned = rawName.trim();

  // Strip leading honorifics / titles
  cleaned = cleaned.replace(
    /^(mestre|mestra|professor|professora|prof\.?|instrutor|instrutora|sensei|treinador|treinadora)\s+/i,
    ''
  );

  return cleaned.trim();
}

/**
 * Retrieves the explicit or contextual treatment for a given user or professor record.
 * FUNDAMENTAL RULE: Graduação (faixa/graus) does NOT define treatment.
 * Only explicit user configuration or neutral fallback (Professor / Instrutor) is used.
 */
export function getProfessorTratamento(
  userOrProf?: Partial<User | Professor> | null
): TituloTratamento {
  if (!userOrProf) return 'Professor';

  // 1. Explicit configuration in user record
  if (userOrProf.tratamento && typeof userOrProf.tratamento === 'string' && userOrProf.tratamento.trim()) {
    return userOrProf.tratamento.trim() as TituloTratamento;
  }
  if (userOrProf.tituloExibicao && typeof userOrProf.tituloExibicao === 'string' && userOrProf.tituloExibicao.trim()) {
    return userOrProf.tituloExibicao.trim() as TituloTratamento;
  }

  // 2. Neutral fallback based on user role
  const userTipo = (userOrProf as User).tipo;
  if (userTipo === 'instrutor') {
    return 'Instrutor';
  }

  return 'Professor';
}

/**
 * Formats a professor's display name with their centralized, correct title of treatment.
 *
 * Examples:
 * - formatProfessorDisplayName({ nome: "Yuri Cruz", tratamento: "Professor" }) -> "Professor Yuri Cruz"
 * - formatProfessorDisplayName({ nome: "Maria Silva", tratamento: "Professora" }) -> "Professora Maria Silva"
 * - formatProfessorDisplayName({ nome: "João Pereira", tipo: "instrutor" }) -> "Instrutor João Pereira"
 * - formatProfessorDisplayName("Mestre Yuri Cruz") -> "Professor Yuri Cruz"
 * - formatProfessorDisplayName("YURI CRUZ") -> "Professor Yuri Cruz"
 */
export function formatProfessorDisplayName(
  target?: User | Professor | Partial<User | Professor> | string | null,
  fallback = 'Professor Yuri Cruz'
): string {
  if (!target) return fallback;

  if (typeof target === 'string') {
    const trimmed = target.trim();
    if (!trimmed) return fallback;

    // Check if it already has a clean, valid prefix other than legacy 'Mestre'
    const matchExplicit = trimmed.match(/^(professora|instrutor|instrutora|sensei|treinador|treinadora)\s+(.+)$/i);
    if (matchExplicit) {
      const prefix = matchExplicit[1].charAt(0).toUpperCase() + matchExplicit[1].slice(1).toLowerCase();
      return `${prefix} ${matchExplicit[2].trim()}`;
    }

    // Clean any 'Mestre' or 'Professor' prefix to normalize
    const baseName = cleanProfessorBaseName(trimmed);
    if (!baseName) return fallback;

    return `Professor ${baseName}`;
  }

  // Object target (User, Professor, etc.)
  const rawNome = target.nome || '';
  const baseName = cleanProfessorBaseName(rawNome);
  if (!baseName) return fallback;

  const tratamento = getProfessorTratamento(target);
  return `${tratamento} ${baseName}`;
}

/**
 * Resolves the assigned professor for a student, cross-referencing user and class units.
 */
export function resolveProfessorForStudent(
  student?: Student | null,
  users: User[] = [],
  turmas: ClassUnit[] = [],
  fallback = 'Professor Yuri Cruz'
): string {
  if (!student) return fallback;

  // 1. Direct professorResponsavelId
  if (student.professorResponsavelId && users.length > 0) {
    const foundUser = users.find((u) => Number(u.id) === Number(student.professorResponsavelId));
    if (foundUser) {
      return formatProfessorDisplayName(foundUser, fallback);
    }
  }

  // 2. Direct professorResponsavelNome matching a user
  const rawProfName = student.professorResponsavelNome || student.professor;
  if (rawProfName && users.length > 0) {
    const cleanRaw = cleanProfessorBaseName(rawProfName).toLowerCase();
    const foundUser = users.find((u) => cleanProfessorBaseName(u.nome).toLowerCase() === cleanRaw);
    if (foundUser) {
      return formatProfessorDisplayName(foundUser, fallback);
    }
    return formatProfessorDisplayName(rawProfName, fallback);
  }

  // 3. Class unit linked to student (multi-turmas or single turma)
  if ((student.turma || student.turmaId || (Array.isArray(student.turmaIds) && student.turmaIds.length > 0) || (Array.isArray(student.turmas) && student.turmas.length > 0)) && turmas.length > 0) {
    const matchedTurma = turmas.find(
      (t) =>
        (Array.isArray(student.turmaIds) && student.turmaIds.includes(String(t.id))) ||
        (student.turmaId && String(t.id) === String(student.turmaId)) ||
        (Array.isArray(student.turmas) && student.turmas.some((tn) => tn.toLowerCase().trim() === t.nome?.toLowerCase().trim())) ||
        (student.turma && t.nome && t.nome.toLowerCase().trim() === student.turma.toLowerCase().trim())
    );

    if (matchedTurma) {
      if (matchedTurma.professorId && users.length > 0) {
        const foundUser = users.find((u) => Number(u.id) === Number(matchedTurma.professorId));
        if (foundUser) return formatProfessorDisplayName(foundUser, fallback);
      }
      if (matchedTurma.professorNome) {
        return formatProfessorDisplayName(matchedTurma.professorNome, fallback);
      }
    }
  }

  return formatProfessorDisplayName(rawProfName, fallback);
}
