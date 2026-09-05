import { User, Professor, Student, ClassUnit, TituloTratamento } from '../types';
import {
  isProtectedMasterAdminUser,
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
} from './masterAdminConstants';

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
 * - formatProfessorDisplayName({ nome: "Yuri Cruz", tratamento: "Professor" }) -> "Professor YURI CRUZ"
 * - formatProfessorDisplayName({ nome: "Maria Silva", tratamento: "Professora" }) -> "Professora Maria Silva"
 * - formatProfessorDisplayName({ nome: "João Pereira", tipo: "instrutor" }) -> "Instrutor João Pereira"
 * - formatProfessorDisplayName("Mestre Yuri Cruz") -> "Professor YURI CRUZ"
 * - formatProfessorDisplayName("YURI CRUZ") -> "Professor YURI CRUZ"
 */
export function formatProfessorDisplayName(
  target?: User | Professor | Partial<User | Professor> | string | null,
  fallback = 'Professor YURI CRUZ'
): string {
  if (!target) return fallback;

  if (typeof target === 'string') {
    const trimmed = target.trim();
    if (!trimmed) return fallback;

    const baseName = cleanProfessorBaseName(trimmed);
    if (!baseName) return fallback;

    if (baseName.toUpperCase() === 'YURI CRUZ') {
      return 'Professor YURI CRUZ';
    }

    // Check if it already has a clean, valid prefix other than legacy 'Mestre'
    const matchExplicit = trimmed.match(/^(professora|instrutor|instrutora|sensei|treinador|treinadora)\s+(.+)$/i);
    if (matchExplicit) {
      const prefix = matchExplicit[1].charAt(0).toUpperCase() + matchExplicit[1].slice(1).toLowerCase();
      return `${prefix} ${matchExplicit[2].trim()}`;
    }

    return `Professor ${baseName}`;
  }

  // Object target (User, Professor, etc.)
  const rawNome = target.nome || '';
  const baseName = cleanProfessorBaseName(rawNome);
  if (!baseName) return fallback;

  if (baseName.toUpperCase() === 'YURI CRUZ' || isProtectedMasterAdminUser(target)) {
    return 'Professor YURI CRUZ';
  }

  const tratamento = getProfessorTratamento(target);
  return `${tratamento} ${baseName}`;
}

/**
 * Formata o nome completo de um usuário/docente com sua atribuição/competência estipulada no cadastro
 * (ex: "Professor YURI CRUZ", "Instrutor João Silva", "Professora Maria Souza").
 */
export function formatUserCompetenciaDisplayName(
  target?: User | Professor | Partial<User | Professor> | string | number | null,
  usuarios: User[] = []
): string {
  if (!target) return 'Professor YURI CRUZ';

  if (typeof target === 'object') {
    const rawNome = target.nome || (target as any).name || '';
    const cleanRaw = cleanProfessorBaseName(rawNome);

    if (
      isProtectedMasterAdminUser(target) ||
      cleanRaw.toUpperCase() === 'YURI CRUZ' ||
      String(target.id) === String(MASTER_ADMIN_USER_ID) ||
      String((target as any).uid) === MASTER_ADMIN_UID
    ) {
      return 'Professor YURI CRUZ';
    }

    let tratamento = target.tratamento || target.tituloExibicao;
    if (!tratamento) {
      const isInst = (target as any).tipo === 'instrutor' || (target as any).cargo === 'instrutor';
      if (isInst) {
        tratamento = isLikelyFemale(rawNome, (target as any).genero) ? 'Instrutora' : 'Instrutor';
      } else {
        tratamento = isLikelyFemale(rawNome, (target as any).genero) ? 'Professora' : 'Professor';
      }
    }

    const isAllUpper = cleanRaw.length > 2 && cleanRaw === cleanRaw.toUpperCase();
    const finalName = isAllUpper ? cleanRaw.toUpperCase() : formatPersonName(cleanRaw);
    return `${String(tratamento).trim()} ${finalName}`;
  }

  const queryStr = String(target).trim();
  if (!queryStr) return 'Professor YURI CRUZ';

  // Strip trailing role tags if any, like "(admin)" or "(professor)"
  const strippedQuery = queryStr.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const cleanQuery = cleanProfessorBaseName(strippedQuery);

  if (
    cleanQuery.toUpperCase() === 'YURI CRUZ' ||
    strippedQuery.toUpperCase() === 'YURI CRUZ' ||
    queryStr === String(MASTER_ADMIN_USER_ID) ||
    queryStr === MASTER_ADMIN_UID ||
    queryStr.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase()
  ) {
    return 'Professor YURI CRUZ';
  }

  if (usuarios && usuarios.length > 0) {
    const matched = usuarios.find((u) => {
      if (String(u.id) === strippedQuery || String(u.uid || '') === strippedQuery) return true;
      if (u.email && u.email.trim().toLowerCase() === strippedQuery.toLowerCase()) return true;
      const uClean = cleanProfessorBaseName(u.nome).toLowerCase();
      const qClean = cleanQuery.toLowerCase();
      return uClean === qClean || u.nome.toLowerCase() === strippedQuery.toLowerCase();
    });

    if (matched) {
      return formatUserCompetenciaDisplayName(matched, usuarios);
    }
  }

  const matchExplicit = strippedQuery.match(/^(professora|professor|instrutora|instrutor|mestra|mestre|sensei|treinadora|treinador)\s+(.+)$/i);
  if (matchExplicit) {
    let p = matchExplicit[1].charAt(0).toUpperCase() + matchExplicit[1].slice(1).toLowerCase();
    if (p === 'Mestre') p = 'Professor';
    if (p === 'Mestra') p = 'Professora';
    return `${p} ${matchExplicit[2].trim()}`;
  }

  return `Professor ${formatPersonName(cleanQuery)}`;
}

/**
 * Converte um nome para Title Case elegante preservando conectivos comuns ('de', 'da', 'do', etc.)
 */
export function formatPersonName(rawName?: string | null): string {
  if (!rawName || typeof rawName !== 'string') return '';
  const trimmed = rawName.trim();
  if (!trimmed) return '';

  const words = trimmed.split(/\s+/);
  const lowerPrepositions = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);

  return words
    .map((w, idx) => {
      const lower = w.toLowerCase();
      if (idx > 0 && lowerPrepositions.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Identifica se um nome ou perfil possui traço feminino para ajuste fino de título caso gênero/tratamento não esteja explícito.
 */
function isLikelyFemale(name?: string | null, genero?: string | null): boolean {
  if (genero) {
    const g = genero.trim().toLowerCase();
    if (g === 'f' || g === 'feminino' || g.startsWith('fem')) return true;
    if (g === 'm' || g === 'masculino' || g.startsWith('masc')) return false;
  }
  if (!name) return false;
  const firstName = name.trim().split(/\s+/)[0]?.toLowerCase() || '';
  const femaleNames = new Set([
    'paula', 'maria', 'ana', 'patricia', 'camila', 'carolina', 'carol', 'mariana',
    'aline', 'juliana', 'fernanda', 'gabriela', 'beatriz', 'leticia', 'larissa',
    'amanda', 'bruna', 'luana', 'jessica', 'claudia', 'renata', 'vanessa', 'daniela',
    'debora', 'marina', 'marine', 'isabela', 'isabella', 'thais', 'tais', 'luciana',
    'priscila', 'carla', 'bianca', 'roberta', 'cristina', 'helena', 'clara', 'alice',
    'sophia', 'sofia', 'laura', 'manuela', 'valentina', 'giovanna'
  ]);
  return femaleNames.has(firstName);
}

export interface TurmaResponsibleInfo {
  nome: string;
  titulo: string;
  cargo: 'instrutor' | 'professor';
  label: string;
  user?: User;
}

/**
 * Determina automaticamente o Professor ou Instrutor responsável operacional pela turma.
 * REGRA DE PRIORIDADE:
 * 1. Se a turma possuir instrutor responsável operacional (instrutorId / instrutorNome / etc.) -> retorna o instrutor.
 * 2. Se não houver instrutor e a turma possuir professor responsável operacional -> retorna o professor.
 * 3. Nunca utiliza regras fixas ou hardcoded; determina 100% pelos dados reais do sistema.
 */
export function getTurmaOperationalResponsible(
  turma?: ClassUnit | Partial<ClassUnit> | any | null,
  usuarios: User[] = []
): TurmaResponsibleInfo | null {
  if (!turma) return null;

  const raw = ((turma as any).rawTurma as any) || ((turma as any).rawSchedule as any) || {};

  // 1. CHECAGEM DE INSTRUTOR OPERACIONAL (PRIORIDADE MÁXIMA)
  const rawInstId = turma.instrutorId || turma.instrutorResponsavelId || raw.instrutorId || raw.instrutorResponsavelId;
  const rawInstNome =
    turma.instrutorNome ||
    turma.instrutorResponsavelNome ||
    turma.instrutor ||
    raw.instrutorNome ||
    raw.instrutorResponsavelNome ||
    raw.instrutor;

  const hasInstructor =
    (rawInstId !== undefined && rawInstId !== null && String(rawInstId).trim() !== '') ||
    (rawInstNome !== undefined && rawInstNome !== null && String(rawInstNome).trim() !== '');

  if (hasInstructor) {
    let matchedUser: User | undefined;
    const instIdStr = rawInstId !== undefined && rawInstId !== null ? String(rawInstId).trim().toLowerCase() : '';

    if (instIdStr && usuarios.length > 0) {
      matchedUser = usuarios.find(
        (u) =>
          String(u.id).trim().toLowerCase() === instIdStr ||
          String(u.uid || '').trim().toLowerCase() === instIdStr
      );
    }

    if (!matchedUser && rawInstNome && usuarios.length > 0) {
      const cleanRaw = cleanProfessorBaseName(String(rawInstNome)).toLowerCase();
      matchedUser = usuarios.find((u) => cleanProfessorBaseName(u.nome).toLowerCase() === cleanRaw);
    }

    if (matchedUser) {
      const baseName = formatPersonName(cleanProfessorBaseName(matchedUser.nome));
      let titulo = matchedUser.tratamento || matchedUser.tituloExibicao;
      if (!titulo) {
        titulo = isLikelyFemale(matchedUser.nome, matchedUser.genero) ? 'Instrutora' : 'Instrutor';
      }
      return {
        nome: baseName,
        titulo: String(titulo).trim(),
        cargo: 'instrutor',
        label: `${String(titulo).trim()} ${baseName}`,
        user: matchedUser,
      };
    }

    // Se não encontrou o objeto User completo, formata a partir do rawInstNome
    if (rawInstNome && typeof rawInstNome === 'string') {
      const str = rawInstNome.trim();
      const matchPrefix = str.match(/^(instrutora|instrutor|professora|professor)\s+(.+)$/i);
      let titulo = 'Instrutor';
      let cleanName = str;

      if (matchPrefix) {
        titulo = matchPrefix[1].charAt(0).toUpperCase() + matchPrefix[1].slice(1).toLowerCase();
        cleanName = matchPrefix[2];
      } else {
        const base = cleanProfessorBaseName(str);
        titulo = isLikelyFemale(base) ? 'Instrutora' : 'Instrutor';
        cleanName = base;
      }

      const formattedName = formatPersonName(cleanName);
      if (formattedName) {
        return {
          nome: formattedName,
          titulo,
          cargo: 'instrutor',
          label: `${titulo} ${formattedName}`,
        };
      }
    }
  }

  // 2. CHECAGEM DE PROFESSOR OPERACIONAL
  const rawProfId = turma.professorId || turma.professorResponsavelId || raw.professorId || raw.professorResponsavelId;
  const rawProfNome =
    turma.professorNome ||
    turma.professorResponsavelNome ||
    turma.professor ||
    raw.professorNome ||
    raw.professorResponsavelNome ||
    raw.professor;

  const hasProfessor =
    (rawProfId !== undefined && rawProfId !== null && String(rawProfId).trim() !== '') ||
    (rawProfNome !== undefined && rawProfNome !== null && String(rawProfNome).trim() !== '');

  if (hasProfessor) {
    let matchedUser: User | undefined;
    const profIdStr = rawProfId !== undefined && rawProfId !== null ? String(rawProfId).trim().toLowerCase() : '';

    if (profIdStr && usuarios.length > 0) {
      matchedUser = usuarios.find(
        (u) =>
          String(u.id).trim().toLowerCase() === profIdStr ||
          String(u.uid || '').trim().toLowerCase() === profIdStr
      );
    }

    if (!matchedUser && rawProfNome && usuarios.length > 0) {
      const cleanRaw = cleanProfessorBaseName(String(rawProfNome)).toLowerCase();
      matchedUser = usuarios.find((u) => cleanProfessorBaseName(u.nome).toLowerCase() === cleanRaw);
    }

    if (matchedUser) {
      const baseName = formatPersonName(cleanProfessorBaseName(matchedUser.nome));
      let titulo = matchedUser.tratamento || matchedUser.tituloExibicao;
      if (!titulo) {
        titulo = isLikelyFemale(matchedUser.nome, matchedUser.genero) ? 'Professora' : 'Professor';
      }
      return {
        nome: baseName,
        titulo: String(titulo).trim(),
        cargo: 'professor',
        label: `${String(titulo).trim()} ${baseName}`,
        user: matchedUser,
      };
    }

    // Se não encontrou o objeto User completo, formata a partir do rawProfNome
    if (rawProfNome && typeof rawProfNome === 'string') {
      const str = rawProfNome.trim();
      const matchPrefix = str.match(/^(professora|professor|mestre|mestra|sensei|treinador|treinadora)\s+(.+)$/i);
      let titulo = 'Professor';
      let cleanName = str;

      if (matchPrefix) {
        titulo = matchPrefix[1].charAt(0).toUpperCase() + matchPrefix[1].slice(1).toLowerCase();
        if (titulo === 'Mestre') titulo = 'Professor';
        if (titulo === 'Mestra') titulo = 'Professora';
        cleanName = matchPrefix[2];
      } else {
        const base = cleanProfessorBaseName(str);
        titulo = isLikelyFemale(base) ? 'Professora' : 'Professor';
        cleanName = base;
      }

      const formattedName = formatPersonName(cleanName);
      if (formattedName) {
        return {
          nome: formattedName,
          titulo,
          cargo: 'professor',
          label: `${titulo} ${formattedName}`,
        };
      }
    }
  }

  return null;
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

/**
 * Canonical resolution of class/team responsible user (professor, instrutor, admin).
 * Priority:
 * 1. Canonical user UID (users.uid)
 * 2. Explicit userId (users.uid or users.id matching explicit userId field)
 * 3. User ID (users.id)
 * 4. Migration / reconciliation fallback (legacy ID 24 -> 420 Giovanna, unambiguous email match, or clean professor name match among active staff)
 */
export function resolveCanonicalResponsibleUser(
  raw: any,
  usuarios: User[] = []
): User | null {
  if (!raw || !usuarios || usuarios.length === 0) return null;

  // Normalização de entrada (pode ser objeto ou identificador primitivo)
  const isObj = typeof raw === 'object' && raw !== null;
  const rawUid: string | null = isObj
    ? (raw.uid || null)
    : (typeof raw === 'string' && (raw.startsWith('usr-') || isNaN(Number(raw))) ? raw.trim() : null);

  const rawUserId: string | null = isObj && raw.userId ? String(raw.userId).trim() : null;

  const rawId: string | null = isObj
    ? (raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : (raw.professorId !== undefined && raw.professorId !== null ? String(raw.professorId).trim() : (raw.instrutorId !== undefined && raw.instrutorId !== null ? String(raw.instrutorId).trim() : null)))
    : (typeof raw === 'number' || (typeof raw === 'string' && !isNaN(Number(raw))) ? String(raw).trim() : null);

  const rawEmail: string | null = isObj && raw.email ? String(raw.email).trim().toLowerCase() : null;
  const rawName: string | null = isObj
    ? (raw.nome || raw.professorNome || raw.professor || raw.instrutorNome || null)
    : (typeof raw === 'string' && isNaN(Number(raw)) && !raw.startsWith('usr-') ? raw.trim() : null);

  // 1. Prioridade: UID canônico do usuário (users.uid)
  if (rawUid) {
    const byUid = usuarios.find((u) => u.uid && String(u.uid).trim() === rawUid);
    if (byUid) return byUid;
  }

  // 2. Prioridade: userId explicitamente relacionado
  if (rawUserId) {
    const byUserId = usuarios.find(
      (u) =>
        (u.uid && String(u.uid).trim() === rawUserId) ||
        (u.id !== null && u.id !== undefined && String(u.id).trim() === rawUserId)
    );
    if (byUserId) return byUserId;
  }

  // 3. Prioridade: ID do usuário (users.id)
  if (rawId && rawId !== '24') {
    const byId = usuarios.find((u) => u.id !== null && u.id !== undefined && String(u.id).trim() === rawId);
    if (byId) return byId;
  }

  // 4. Migração / Reconciliação de vínculos legados (ex: ID 24 -> Giovanna Couto Barbosa ID 420)
  if (rawId === '24') {
    const giovanna = usuarios.find(
      (u) =>
        String(u.id) === '420' ||
        u.uid === 'usr-1788403013464-913565' ||
        u.email === 'coutogiovanna641@gmail.com' ||
        cleanProfessorBaseName(u.nome).toLowerCase().includes('giovanna')
    );
    if (giovanna) return giovanna;
  }

  // Fallback por e-mail (apenas staff: professor, instrutor, admin)
  if (rawEmail && !rawEmail.endsWith('@arena.com')) {
    const byEmail = usuarios.find(
      (u) =>
        u.email &&
        u.email.trim().toLowerCase() === rawEmail &&
        (u.tipo === 'professor' || u.tipo === 'instrutor' || u.tipo === 'admin')
    );
    if (byEmail) return byEmail;
  }

  // Fallback por nome (apenas staff se não houver conflito)
  if (rawName) {
    const cleanRaw = cleanProfessorBaseName(rawName).trim().toLowerCase();
    if (cleanRaw.length >= 3) {
      if (cleanRaw === 'yuri cruz') {
        const yuri = usuarios.find((u) => String(u.id) === '349' || u.uid === '1' || u.email === 'admin@admin.com');
        if (yuri) return yuri;
      }
      const matchingStaff = usuarios.filter((u) => {
        if (u.tipo !== 'professor' && u.tipo !== 'instrutor' && u.tipo !== 'admin') return false;
        return cleanProfessorBaseName(u.nome).trim().toLowerCase() === cleanRaw;
      });
      if (matchingStaff.length === 1) {
        return matchingStaff[0];
      }
    }
  }

  return null;
}

