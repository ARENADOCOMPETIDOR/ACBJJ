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

  // Extrai lista N:N de professores da turma (turma.professores / raw.professores)
  const rawList = Array.isArray(turma.professores)
    ? turma.professores
    : (Array.isArray(raw.professores) ? raw.professores : []);
  const listInst = rawList.find((p: any) => p && p.cargo === 'instrutor' && p.isPrincipal) ||
                   rawList.find((p: any) => p && p.cargo === 'instrutor');
  const listProf = rawList.find((p: any) => p && (p.cargo === 'professor' || !p.cargo) && p.isPrincipal) ||
                   rawList.find((p: any) => p && (p.cargo === 'professor' || !p.cargo));

  // 1. CHECAGEM DE INSTRUTOR OPERACIONAL (PRIORIDADE MÁXIMA)
  const rawInstId =
    turma.instrutorId ||
    turma.instrutorResponsavelId ||
    raw.instrutorId ||
    raw.instrutorResponsavelId ||
    listInst?.professorId ||
    (listInst?.cargo === 'instrutor' ? listInst?.id : null);
  const rawInstNome =
    turma.instrutorNome ||
    turma.instrutorResponsavelNome ||
    turma.instrutor ||
    raw.instrutorNome ||
    raw.instrutorResponsavelNome ||
    raw.instrutor ||
    (listInst?.cargo === 'instrutor' ? listInst?.nome : null);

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
  const rawProfId =
    turma.professorId ||
    turma.professorResponsavelId ||
    raw.professorId ||
    raw.professorResponsavelId ||
    listProf?.professorId ||
    (listProf?.cargo !== 'instrutor' ? listProf?.id : null);
  const rawProfNome =
    turma.professorNome ||
    turma.professorResponsavelNome ||
    turma.professor ||
    raw.professorNome ||
    raw.professorResponsavelNome ||
    raw.professor ||
    (listProf?.cargo !== 'instrutor' ? listProf?.nome : null);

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

  // 3. Fallback: se houver IDs na lista professoresIds, cruzar com usuarios
  const profIdsList = Array.isArray(turma.professoresIds) ? turma.professoresIds : (Array.isArray(turma.professorIds) ? turma.professorIds : []);
  if (profIdsList.length > 0 && usuarios.length > 0) {
    for (const pid of profIdsList) {
      const pidStr = String(pid).trim().toLowerCase();
      const found = usuarios.find((u) => String(u.id).trim().toLowerCase() === pidStr || String(u.uid || '').trim().toLowerCase() === pidStr);
      if (found) {
        const isInst = found.tipo === 'instrutor';
        const baseName = formatPersonName(cleanProfessorBaseName(found.nome));
        let titulo = found.tratamento || found.tituloExibicao;
        if (!titulo) {
          titulo = isInst
            ? (isLikelyFemale(found.nome, found.genero) ? 'Instrutora' : 'Instrutor')
            : (isLikelyFemale(found.nome, found.genero) ? 'Professora' : 'Professor');
        }
        return {
          nome: baseName,
          titulo: String(titulo).trim(),
          cargo: isInst ? 'instrutor' : 'professor',
          label: `${String(titulo).trim()} ${baseName}`,
          user: found,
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
    ? (
        (raw.professorId !== undefined && raw.professorId !== null ? String(raw.professorId).trim() : null) ||
        (raw.instrutorId !== undefined && raw.instrutorId !== null ? String(raw.instrutorId).trim() : null) ||
        (raw.usuarioId !== undefined && raw.usuarioId !== null ? String(raw.usuarioId).trim() : null) ||
        (!raw.turmaId && raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : null)
      )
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

  // Fallback por nome (apenas staff se não houver conflito e ignorando placeholders artificiais como Prof. #...)
  if (rawName && !rawName.startsWith('Prof. #') && !rawName.startsWith('#')) {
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

export interface TurmaResponsavelItem {
  id: number | string;
  uid?: string;
  nome: string;
  cargo: 'professor' | 'instrutor' | 'admin';
  isPrincipal: boolean;
  user?: User | null;
}

/**
 * Retorna a lista canônica e unificada de docentes responsáveis por uma turma.
 * Resolve vínculos vindos de:
 * 1. turma.professores (tabela turma_professores N:N)
 * 2. turma.professoresIds (array de IDs)
 * 3. turma.professorId / turma.professorNome (campos principais/legados)
 * 4. turma.instrutorId / turma.instrutorNome (instrutor auxiliar)
 */
export function getTurmaProfessoresList(turma: ClassUnit, usuarios: User[] = []): TurmaResponsavelItem[] {
  if (!turma) return [];
  const result: TurmaResponsavelItem[] = [];
  const seenIds = new Set<string>();

  const registerItem = (
    canonicalUser: User | null,
    fallbackId: number | string,
    fallbackName: string,
    cargo: 'professor' | 'instrutor' | 'admin',
    isPrincipal: boolean
  ) => {
    const canonicalId = canonicalUser ? String(canonicalUser.id) : String(fallbackId).trim();
    if (!canonicalId || seenIds.has(canonicalId)) return;
    seenIds.add(canonicalId);

    const isUri = canonicalUser
      ? (
          canonicalUser.tipo === 'admin' ||
          canonicalUser.email === 'admin@admin.com' ||
          cleanProfessorBaseName(canonicalUser.nome).toLowerCase().includes('uri cruz')
        )
      : (canonicalId === '349' || canonicalId === '1');

    let finalName = '';
    if (isUri) {
      finalName = 'YURI CRUZ';
    } else if (canonicalUser?.nome) {
      finalName = cleanProfessorBaseName(canonicalUser.nome);
    } else if (fallbackName && !fallbackName.startsWith('#') && !fallbackName.toLowerCase().startsWith('prof. #')) {
      finalName = cleanProfessorBaseName(fallbackName);
    }

    // Se ainda não encontrou o nome ou o fallback era um ID, tentar resolver de todas as fontes disponíveis:
    if (!finalName) {
      // 1. Tentar localizar em usuarios por id ou uid
      const userMatch = (usuarios || []).find((u) =>
        (u.id !== undefined && u.id !== null && String(u.id).trim() === canonicalId) ||
        (u.uid && String(u.uid).trim() === canonicalId) ||
        (canonicalId === '24' && String(u.id) === '420')
      );
      if (userMatch && userMatch.nome) {
        finalName = cleanProfessorBaseName(userMatch.nome);
      }
    }

    if (!finalName) {
      // 2. Tentar campos legados da própria turma
      if (String(turma.professorId) === canonicalId && (turma.professorNome || (turma as any).professor)) {
        finalName = cleanProfessorBaseName(turma.professorNome || (turma as any).professor);
      } else if (String(turma.instrutorId) === canonicalId && (turma.instrutorNome || (turma as any).instrutor)) {
        finalName = cleanProfessorBaseName(turma.instrutorNome || (turma as any).instrutor);
      } else if (isPrincipal && (turma.professorNome || (turma as any).professor)) {
        finalName = cleanProfessorBaseName(turma.professorNome || (turma as any).professor);
      }
    }

    if (!finalName) {
      // 3. Reconciliação canônica de IDs conhecidos
      if (canonicalId === '349' || canonicalId === '1') {
        finalName = 'YURI CRUZ';
      } else if (canonicalId === '420' || canonicalId === '24') {
        finalName = 'GIOVANNA COUTO BARBOSA';
      } else if (canonicalId === '385') {
        finalName = 'PAULA MARINE';
      } else if (canonicalId === '428') {
        finalName = 'PROFESSOR TESTE';
      }
    }

    if (!finalName) {
      finalName = `Docente #${canonicalId}`;
    }

    const resolvedCargo = (canonicalUser?.tipo as any) || cargo || 'professor';

    result.push({
      id: canonicalUser ? canonicalUser.id : (isNaN(Number(canonicalId)) ? canonicalId : Number(canonicalId)),
      uid: canonicalUser?.uid,
      nome: finalName,
      cargo: resolvedCargo === 'instrutor' ? 'instrutor' : 'professor',
      isPrincipal,
      user: canonicalUser || undefined,
    });
  };

  // 1. Prioridade: array turma.professores (tabela turma_professores N:N)
  if (Array.isArray(turma.professores) && turma.professores.length > 0) {
    turma.professores.forEach((tp: any, idx: number) => {
      const canonicalUser = resolveCanonicalResponsibleUser(tp, usuarios);
      const rawId = String(tp.professorId || tp.id || tp.userId || '').trim();
      const isPrincipal = tp.isPrincipal !== undefined ? Boolean(tp.isPrincipal) : idx === 0;
      registerItem(canonicalUser, rawId, tp.nome, tp.cargo || 'professor', isPrincipal);
    });
  }

  // 2. Array turma.professoresIds
  if (Array.isArray(turma.professoresIds) && turma.professoresIds.length > 0) {
    turma.professoresIds.forEach((pIdRaw, idx) => {
      const canonicalUser = resolveCanonicalResponsibleUser(pIdRaw, usuarios);
      const rawId = String(pIdRaw).trim();
      registerItem(canonicalUser, rawId, '', 'professor', result.length === 0 && idx === 0);
    });
  }

  // 3. Fallback / Complemento: campos legados se ainda não capturados
  if (turma.professorId || turma.professorNome || (turma as any).professor) {
    const canonicalUser = resolveCanonicalResponsibleUser({
      id: turma.professorId,
      nome: turma.professorNome || (turma as any).professor,
      cargo: 'professor',
    }, usuarios);
    const rawId = turma.professorId ? String(turma.professorId) : '';
    registerItem(canonicalUser, rawId, turma.professorNome || (turma as any).professor || 'Professor Responsável', 'professor', result.length === 0);
  }

  if (turma.instrutorId || turma.instrutorNome || (turma as any).instrutor) {
    const canonicalUser = resolveCanonicalResponsibleUser({
      id: turma.instrutorId,
      nome: turma.instrutorNome || (turma as any).instrutor,
      cargo: 'instrutor',
    }, usuarios);
    const rawId = turma.instrutorId ? String(turma.instrutorId) : '';
    registerItem(canonicalUser, rawId, turma.instrutorNome || (turma as any).instrutor || 'Instrutor Auxiliar', 'instrutor', false);
  }

  return result;
}

/**
 * Verifica se um determinado docente (User, id numérico, string ou UID) leciona na turma informada.
 * Utiliza a mesma resolução canônica compartilhada (UID, userId, ID canônico, ID legado/reconciliado,
 * e-mail, nome normalizado e relações N:N).
 */
export function isProfessorOfTurma(
  userOrId: User | number | string,
  turma: ClassUnit,
  usuarios: User[] = []
): boolean {
  if (!userOrId || !turma) return false;

  // 1. Identificar usuário alvo canônico
  const targetUser: User | null = typeof userOrId === 'object' && userOrId !== null && (userOrId as any).nome
    ? (userOrId as User)
    : (resolveCanonicalResponsibleUser(userOrId, usuarios) || usuarios.find((u) => String(u.id) === String(userOrId) || String(u.uid) === String(userOrId)) || null);

  const targetId = targetUser ? String(targetUser.id) : String(userOrId).trim();
  const targetUid = targetUser?.uid ? String(targetUser.uid).trim() : null;
  const targetEmail = targetUser?.email ? targetUser.email.trim().toLowerCase() : null;
  const targetCleanName = targetUser?.nome ? cleanProfessorBaseName(targetUser.nome).trim().toLowerCase() : null;

  // Identificadores equivalentes (inclui reconciliações históricas)
  const equivalentIds = new Set<string>([targetId]);
  if (targetUid) equivalentIds.add(targetUid);

  // Reconciliação canônica da Giovanna: ID legado 24 <=> ID canônico 420
  if (targetId === '420' || targetUid === 'usr-1788403013464-913565' || (targetCleanName && targetCleanName.includes('giovanna'))) {
    equivalentIds.add('24');
    equivalentIds.add('420');
  }

  // Reconciliação canônica do Yuri Cruz: ID 349 / UID 1 / admin
  if (targetId === '349' || targetUid === '1' || targetEmail === 'admin@admin.com' || (targetCleanName && targetCleanName.includes('yuri cruz'))) {
    equivalentIds.add('349');
    equivalentIds.add('1');
  }

  // 2. Verificar lista canônica de docentes da turma
  const turmaDocentes = getTurmaProfessoresList(turma, usuarios);
  for (const doc of turmaDocentes) {
    if (equivalentIds.has(String(doc.id))) return true;
    if (doc.uid && equivalentIds.has(String(doc.uid))) return true;
    if (targetUser && doc.user && (doc.user.id === targetUser.id || (doc.user.uid && doc.user.uid === targetUser.uid))) return true;
    if (targetCleanName && cleanProfessorBaseName(doc.nome).trim().toLowerCase() === targetCleanName) return true;
  }

  // 3. Checagem direta em turma.professores (N:N)
  if (Array.isArray(turma.professores) && turma.professores.length > 0) {
    for (const tp of turma.professores) {
      const tpId = String(tp.professorId || tp.id || (tp as any).userId || '').trim();
      if (tpId && equivalentIds.has(tpId)) return true;
      const canonicalTpUser = resolveCanonicalResponsibleUser(tp, usuarios);
      if (canonicalTpUser && targetUser && canonicalTpUser.id === targetUser.id) return true;
    }
  }

  // 4. Checagem direta em turma.professoresIds
  if (Array.isArray(turma.professoresIds) && turma.professoresIds.length > 0) {
    for (const pId of turma.professoresIds) {
      const pIdStr = String(pId).trim();
      if (pIdStr && equivalentIds.has(pIdStr)) return true;
      const canonicalPUser = resolveCanonicalResponsibleUser(pId, usuarios);
      if (canonicalPUser && targetUser && canonicalPUser.id === targetUser.id) return true;
    }
  }

  // 5. Checagem direta em turma.professorId e turma.instrutorId
  if (turma.professorId && equivalentIds.has(String(turma.professorId).trim())) return true;
  if (turma.instrutorId && equivalentIds.has(String(turma.instrutorId).trim())) return true;

  // 6. Checagem por nome normalizado
  if (targetCleanName) {
    const turmaProfName = cleanProfessorBaseName(turma.professorNome || (turma as any).professor).trim().toLowerCase();
    const turmaInstName = cleanProfessorBaseName(turma.instrutorNome || (turma as any).instrutor).trim().toLowerCase();
    if (turmaProfName && turmaProfName === targetCleanName) return true;
    if (turmaInstName && turmaInstName === targetCleanName) return true;
  }

  return false;
}

/**
 * Retorna todas as turmas em que um docente atua (seja como principal, secundário ou instrutor).
 */
export function getTurmasDoProfessor(
  userOrId: User | number | string,
  turmas: ClassUnit[] = [],
  usuarios: User[] = []
): ClassUnit[] {
  if (!userOrId || !Array.isArray(turmas) || turmas.length === 0) return [];
  return turmas.filter((t) => isProfessorOfTurma(userOrId, t, usuarios));
}

