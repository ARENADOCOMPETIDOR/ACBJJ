import { User, Student, ClassUnit, Turma } from '../types';
export {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  MASTER_ADMIN_NAME,
  MASTER_ADMIN_CANONICAL_DATA,
  isMasterAdminIdentifier,
  isProtectedMasterAdminUser,
  getCanonicalMasterAdmin,
  validateNotOverwritingMasterAdmin,
} from './masterAdminConstants';
import { isProtectedMasterAdminUser, MASTER_ADMIN_EMAIL } from './masterAdminConstants';

/**
 * Normalizes text for robust comparison (removes accents, trims, lowercases).
 */
export function normalizeAuthText(val?: string | null): string {
  if (!val) return '';
  return String(val)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Checks if a user is the strict system Administrator (YURI CRUZ / ADMIN).
 * Admin accounts possess global visibility and full management capabilities.
 */
export function isStrictAdmin(user?: Partial<User> | null): boolean {
  if (!user) return false;
  if (user.tipo === 'admin') return true;

  // Protected Master Admin account
  if (isProtectedMasterAdminUser(user)) {
    return true;
  }

  const email = (user.email || '').trim().toLowerCase();
  if (
    email === MASTER_ADMIN_EMAIL.toLowerCase() ||
    email === 'uricruz@gmail.com' ||
    email === 'smerelatorios@gmail.com'
  ) {
    return true;
  }

  const idStr = String(user.id || '').trim();
  if (idStr === 'usr-admin' || idStr === 'admin') {
    return true;
  }

  const nome = normalizeAuthText(user.nome);
  if (
    nome.includes('yuri cruz') ||
    nome.includes('uri cruz') ||
    nome.includes('administrador')
  ) {
    if ((user as any).isAdmin === true || (user as any).tipo === 'admin') {
      return true;
    }
  }

  return false;
}

/**
 * Checks if a user is a Teacher or Instructor without administrative master privileges.
 */
export function isProfessorOnly(user?: Partial<User> | null): boolean {
  if (!user) return false;
  if (isStrictAdmin(user)) return false;
  return user.tipo === 'professor' || user.tipo === 'instrutor';
}

/**
 * Checks if a student (or user record) is canonically assigned to the given professor.
 * Returns true for strict admin (global scope), or matches via professorResponsavelId,
 * legacy professorId, or normalized professorResponsavelNome fallback.
 */
export function isStudentAssignedToProfessor(
  student: Student | User | any,
  professor: User | any,
  turmasList?: ClassUnit[] | any[]
): boolean {
  if (!student || !professor) return false;
  if (isStrictAdmin(professor)) return true;

  const profId = professor.id !== undefined && professor.id !== null ? Number(professor.id) : null;
  const profUidStr = String(professor.uid || professor.id || '').trim().toLowerCase();
  const profNameNorm = normalizeAuthText(professor.nome);

  // 1. Check direct professorResponsavelId
  const studentProfRespId =
    student.professorResponsavelId !== undefined && student.professorResponsavelId !== null
      ? Number(student.professorResponsavelId)
      : null;
  if (
    profId !== null &&
    studentProfRespId !== null &&
    !isNaN(profId) &&
    !isNaN(studentProfRespId) &&
    profId === studentProfRespId
  ) {
    return true;
  }

  // 2. Check legacy professorId
  const studentLegacyProfId =
    student.professorId !== undefined && student.professorId !== null
      ? Number(student.professorId)
      : null;
  if (
    profId !== null &&
    studentLegacyProfId !== null &&
    !isNaN(profId) &&
    !isNaN(studentLegacyProfId) &&
    profId === studentLegacyProfId
  ) {
    return true;
  }

  // 3. String UID match
  if (student.professorResponsavelId !== undefined && student.professorResponsavelId !== null) {
    const sProfIdStr = String(student.professorResponsavelId).trim().toLowerCase();
    if (sProfIdStr && (sProfIdStr === profUidStr || sProfIdStr === String(profId))) {
      return true;
    }
  }

  // 4. Normalized name fallback for legacy records
  const studentProfName =
    student.professorResponsavelNome ||
    student.professorResponsavel ||
    student.professor ||
    student.professorNome;
  const studentProfNameNorm = normalizeAuthText(studentProfName);

  if (profNameNorm && studentProfNameNorm) {
    if (studentProfNameNorm === profNameNorm) return true;
    const cleanedS = studentProfNameNorm.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    const cleanedP = profNameNorm.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    if (cleanedS && cleanedP && (cleanedS === cleanedP || cleanedS.includes(cleanedP) || cleanedP.includes(cleanedS))) {
      return true;
    }
  }

  // 5. Check if the student is enrolled in ANY turma where this professor/instructor is responsible
  if (Array.isArray(turmasList) && turmasList.length > 0) {
    const sTurmaKeys = new Set<string>();
    if (Array.isArray(student.turmaIds)) {
      student.turmaIds.forEach((tId: any) => { if (tId) sTurmaKeys.add(String(tId).toLowerCase().trim()); });
    }
    if (Array.isArray(student.turmas)) {
      student.turmas.forEach((tName: any) => { if (tName) sTurmaKeys.add(String(tName).toLowerCase().trim()); });
    }
    if (student.turmaId) sTurmaKeys.add(String(student.turmaId).toLowerCase().trim());
    if (student.turma) {
      String(student.turma).split(',').map((s: string) => s.trim().toLowerCase()).forEach((p: string) => {
        if (p) sTurmaKeys.add(p);
      });
    }

    for (const t of turmasList) {
      const tIdStr = String(t.id).toLowerCase().trim();
      const tNameStr = (t.nome || '').toLowerCase().trim();
      const isStudentInTurma = sTurmaKeys.has(tIdStr) || sTurmaKeys.has(tNameStr);

      if (isStudentInTurma) {
        // Direct ID match on professorId or instrutorId
        if (profId !== null) {
          if (t.professorId && Number(t.professorId) === profId) return true;
          if (t.instrutorId && Number(t.instrutorId) === profId) return true;
        }
        if (profUidStr) {
          if (t.professorId && String(t.professorId).toLowerCase().trim() === profUidStr) return true;
          if (t.instrutorId && String(t.instrutorId).toLowerCase().trim() === profUidStr) return true;
        }

        // Support N:N turma_professores (REGRA 8 DO PROJETO)
        const profList = (t as any).professores || [];
        const profIdsList = (t as any).professoresIds || (t as any).professorIds || [];
        if (profId !== null) {
          if (profIdsList.some((pId: any) => Number(pId) === profId)) return true;
          if (profList.some((tp: any) => Number(tp.professorId || tp.id) === profId)) return true;
        }
        if (profUidStr) {
          if (profIdsList.some((pId: any) => String(pId).toLowerCase().trim() === profUidStr)) return true;
          if (profList.some((tp: any) => String(tp.professorId || tp.id || tp.uid).toLowerCase().trim() === profUidStr)) return true;
        }

        const tProfNameNorm = normalizeAuthText(t.professorNome || t.professor || '');
        const tInstNameNorm = normalizeAuthText(t.instrutorNome || t.instrutor || '');
        if (profNameNorm && (tProfNameNorm === profNameNorm || tInstNameNorm === profNameNorm)) return true;

        // Check if any teacher in N:N list matches the professor name
        if (profNameNorm && profList.length > 0) {
          if (profList.some((tp: any) => normalizeAuthText(tp.nome || tp.name) === profNameNorm)) return true;
        }
      }
    }
  }

  return false;
}

/**
 * Checks if a class (turma) belongs to the given professor.
 * CRITICAL BUSINESS RULE:
 * If a class has an instructor assigned, operational ownership belongs to the Instructor,
 * NOT the supervising professor (even if the professor is Yuri Cruz or Master Admin).
 * A hierarchical or supervision relationship does NOT grant operational ownership.
 */
export function isTurmaOwnedByProfessor(
  turma: ClassUnit | Turma | any,
  professor: User | any
): boolean {
  if (!turma || !professor) return false;

  // 0. Check if turma has an operational instructor assigned
  const raw = (turma.rawTurma as any) || (turma.rawSchedule as any) || {};
  const hasInstructor =
    (turma.instrutorId !== undefined && turma.instrutorId !== null && String(turma.instrutorId).trim() !== '') ||
    (turma.instrutorResponsavelId !== undefined && turma.instrutorResponsavelId !== null && String(turma.instrutorResponsavelId).trim() !== '') ||
    (turma.instrutorNome !== undefined && turma.instrutorNome !== null && String(turma.instrutorNome).trim() !== '') ||
    (turma.instrutor !== undefined && turma.instrutor !== null && String(turma.instrutor).trim() !== '') ||
    (raw.instrutorId !== undefined && raw.instrutorId !== null && String(raw.instrutorId).trim() !== '') ||
    (raw.instrutorNome !== undefined && raw.instrutorNome !== null && String(raw.instrutorNome).trim() !== '');

  if (hasInstructor) {
    return false;
  }

  const profId = professor.id !== undefined && professor.id !== null ? Number(professor.id) : null;
  const profUidStr = String(professor.uid || professor.id || '').trim().toLowerCase();
  const profNameNorm = normalizeAuthText(professor.nome);

  // 1. Check direct turma.professorId or turma.professorResponsavelId, or N:N turma_professores
  const profList = (turma as any).professores || [];
  const profIdsList = (turma as any).professoresIds || (turma as any).professorIds || [];
  if (profId !== null && profIdsList.some((pId: any) => Number(pId) === profId)) {
    return true;
  }
  if (profId !== null && profList.some((tp: any) => Number(tp.professorId || tp.id) === profId)) {
    return true;
  }

  const turmaProfId =
    turma.professorId !== undefined && turma.professorId !== null
      ? Number(turma.professorId)
      : turma.professorResponsavelId !== undefined && turma.professorResponsavelId !== null
      ? Number(turma.professorResponsavelId)
      : null;

  if (
    profId !== null &&
    turmaProfId !== null &&
    !isNaN(profId) &&
    !isNaN(turmaProfId) &&
    profId === turmaProfId
  ) {
    return true;
  }

  // 2. String ID match
  if (turma.professorId !== undefined && turma.professorId !== null) {
    const tProfIdStr = String(turma.professorId).trim().toLowerCase();
    if (tProfIdStr && (tProfIdStr === profUidStr || tProfIdStr === String(profId))) {
      return true;
    }
  }
  if (turma.professorResponsavelId !== undefined && turma.professorResponsavelId !== null) {
    const tProfRespIdStr = String(turma.professorResponsavelId).trim().toLowerCase();
    if (tProfRespIdStr && (tProfRespIdStr === profUidStr || tProfRespIdStr === String(profId))) {
      return true;
    }
  }

  // 3. Raw turma check
  const rawProfId = raw.professorId || raw.professorResponsavelId;
  if (rawProfId !== undefined && rawProfId !== null) {
    const rIdStr = String(rawProfId).trim().toLowerCase();
    if (rIdStr && (rIdStr === profUidStr || rIdStr === String(profId))) {
      return true;
    }
  }

  // 4. Normalized name fallback for legacy records
  const turmaProfName = turma.professorNome || turma.professorResponsavelNome || turma.professor || raw.professorNome || raw.professor;
  const turmaProfNameNorm = normalizeAuthText(turmaProfName);
  if (profNameNorm && turmaProfNameNorm) {
    if (turmaProfNameNorm === profNameNorm) return true;
    const cleanedT = turmaProfNameNorm.replace(/^(prof\.|professor|mestre)\s+/i, '').trim();
    const cleanedP = profNameNorm.replace(/^(prof\.|professor|mestre)\s+/i, '').trim();
    if (cleanedT && cleanedP && (cleanedT === cleanedP || cleanedT.includes(cleanedP) || cleanedP.includes(cleanedT))) {
      return true;
    }
  }

  // 5. Check for Yuri Cruz identity
  const isYuri =
    isProtectedMasterAdminUser(professor) ||
    isStrictAdmin(professor) ||
    profNameNorm.includes('yuri cruz') ||
    profNameNorm.includes('uri cruz') ||
    profId === 349 ||
    profUidStr === '1';

  if (isYuri) {
    if (
      turmaProfNameNorm.includes('yuri') ||
      turmaProfNameNorm.includes('uri') ||
      turmaProfId === 349 ||
      turmaProfId === 1
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Checks if a class (turma) belongs to the given instructor.
 * Instructors are the operational owners of classes assigned to them.
 */
export function isTurmaOwnedByInstructor(
  turma: ClassUnit | Turma | any,
  instructor: User | any
): boolean {
  if (!turma || !instructor) return false;

  const instId = instructor.id !== undefined && instructor.id !== null ? Number(instructor.id) : null;
  const instUidStr = String(instructor.uid || instructor.id || '').trim().toLowerCase();
  const instNameNorm = normalizeAuthText(instructor.nome);

  // 1. Check direct turma.instrutorId or turma.instrutorResponsavelId, or N:N turma_professores
  const profList = (turma as any).professores || [];
  const profIdsList = (turma as any).professoresIds || (turma as any).professorIds || [];
  if (instId !== null && profIdsList.some((pId: any) => Number(pId) === instId)) {
    return true;
  }
  if (instId !== null && profList.some((tp: any) => Number(tp.professorId || tp.id) === instId)) {
    return true;
  }

  const turmaInstId =
    turma.instrutorId !== undefined && turma.instrutorId !== null
      ? Number(turma.instrutorId)
      : turma.instrutorResponsavelId !== undefined && turma.instrutorResponsavelId !== null
      ? Number(turma.instrutorResponsavelId)
      : null;

  if (
    instId !== null &&
    turmaInstId !== null &&
    !isNaN(instId) &&
    !isNaN(turmaInstId) &&
    instId === turmaInstId
  ) {
    return true;
  }

  // 2. String ID match
  if (turma.instrutorId !== undefined && turma.instrutorId !== null) {
    const tInstIdStr = String(turma.instrutorId).trim().toLowerCase();
    if (tInstIdStr && (tInstIdStr === instUidStr || tInstIdStr === String(instId))) {
      return true;
    }
  }
  if (turma.instrutorResponsavelId !== undefined && turma.instrutorResponsavelId !== null) {
    const tInstRespIdStr = String(turma.instrutorResponsavelId).trim().toLowerCase();
    if (tInstRespIdStr && (tInstRespIdStr === instUidStr || tInstRespIdStr === String(instId))) {
      return true;
    }
  }

  // 3. Raw turma check
  const raw = (turma.rawTurma as any) || (turma.rawSchedule as any) || {};
  const rawInstId = raw.instrutorId || raw.instrutorResponsavelId;
  if (rawInstId !== undefined && rawInstId !== null) {
    const rIdStr = String(rawInstId).trim().toLowerCase();
    if (rIdStr && (rIdStr === instUidStr || rIdStr === String(instId))) {
      return true;
    }
  }

  // 4. Normalized name fallback
  const turmaInstName = turma.instrutorNome || turma.instrutorResponsavelNome || turma.instrutor || raw.instrutorNome || raw.instrutor;
  const turmaInstNameNorm = normalizeAuthText(turmaInstName);
  if (instNameNorm && turmaInstNameNorm) {
    if (turmaInstNameNorm === instNameNorm) return true;
    const cleanedT = turmaInstNameNorm.replace(/^(instr\.|instrutor)\s+/i, '').trim();
    const cleanedI = instNameNorm.replace(/^(instr\.|instrutor)\s+/i, '').trim();
    if (cleanedT && cleanedI && (cleanedT === cleanedI || cleanedT.includes(cleanedI) || cleanedI.includes(cleanedT))) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves the operational classes (turmas) for the selected responsible teacher(s) or instructor(s) during registration.
 * CRITICAL RULE:
 * - Can accept a single ID or an array of IDs (number | string | (number | string)[]).
 * - If multiple IDs are provided, unions the unique classes for ALL selected responsibles.
 * - If selected user is an Instructor: returns classes operationally linked to that instructor.
 * - If selected user is a Professor: returns classes operationally linked to that professor.
 * - Returns unique list without duplicates.
 */
export function resolveTurmasForCadastro(
  responsavelIdOrIds: number | string | (number | string)[] | undefined | null,
  turmas: (ClassUnit | Turma)[] = [],
  usuarios: User[] = []
): (ClassUnit | Turma)[] {
  if (!responsavelIdOrIds || !turmas || turmas.length === 0) {
    return [];
  }

  const idsArray: string[] = Array.isArray(responsavelIdOrIds)
    ? responsavelIdOrIds.map((id) => String(id).trim().toLowerCase()).filter(Boolean)
    : [String(responsavelIdOrIds).trim().toLowerCase()].filter(Boolean);

  if (idsArray.length === 0) {
    return [];
  }

  const matchesMap = new Map<string, ClassUnit | Turma>();

  for (const respIdStr of idsArray) {
    const selectedUser = usuarios.find(
      (u) =>
        String(u.id).trim().toLowerCase() === respIdStr ||
        String(u.uid || '').trim().toLowerCase() === respIdStr
    );

    const isInstructor = selectedUser?.tipo === 'instrutor';

    turmas.forEach((t) => {
      const tKey = String(t.id || t.nome);
      if (matchesMap.has(tKey)) return;

      if (isInstructor && selectedUser) {
        if (isTurmaOwnedByInstructor(t, selectedUser)) {
          matchesMap.set(tKey, t);
          return;
        }
      } else if (selectedUser) {
        if (isTurmaOwnedByProfessor(t, selectedUser)) {
          matchesMap.set(tKey, t);
          return;
        }
      }

      // Check N:N turma_professores relationship first
      const profList = (t as any).professores || [];
      const profIdsList = (t as any).professoresIds || (t as any).professorIds || [];
      if (profIdsList.some((pId: any) => String(pId).trim().toLowerCase() === respIdStr)) {
        matchesMap.set(tKey, t);
        return;
      }
      if (profList.some((tp: any) => String(tp.professorId || tp.id).trim().toLowerCase() === respIdStr)) {
        matchesMap.set(tKey, t);
        return;
      }

      // Direct fallback if selectedUser is not yet in array
      const raw = ((t as any).rawTurma as any) || ((t as any).rawSchedule as any) || {};
      const hasInst =
        (t.instrutorId !== undefined && t.instrutorId !== null && String(t.instrutorId).trim() !== '') ||
        (t.instrutorResponsavelId !== undefined && t.instrutorResponsavelId !== null && String(t.instrutorResponsavelId).trim() !== '') ||
        (t.instrutorNome !== undefined && t.instrutorNome !== null && String(t.instrutorNome).trim() !== '') ||
        (raw.instrutorId !== undefined && raw.instrutorId !== null && String(raw.instrutorId).trim() !== '');

      if (hasInst) {
        const isMatch =
          (t.instrutorId !== undefined && String(t.instrutorId).trim().toLowerCase() === respIdStr) ||
          (t.instrutorResponsavelId !== undefined && String(t.instrutorResponsavelId).trim().toLowerCase() === respIdStr) ||
          (raw.instrutorId !== undefined && String(raw.instrutorId).trim().toLowerCase() === respIdStr);
        if (isMatch) {
          matchesMap.set(tKey, t);
          return;
        }
      }

      const isProfMatch =
        (t.professorId !== undefined && String(t.professorId).trim().toLowerCase() === respIdStr) ||
        (t.professorResponsavelId !== undefined && String(t.professorResponsavelId).trim().toLowerCase() === respIdStr) ||
        (raw.professorId !== undefined && String(raw.professorId).trim().toLowerCase() === respIdStr);
      if (isProfMatch) {
        matchesMap.set(tKey, t);
      }
    });
  }

  return Array.from(matchesMap.values());
}

/**
 * Returns structured list of responsible professors/instructors for a turma.
 */
export function getTurmaResponsaveisList(
  turma: ClassUnit | Turma | any,
  usuarios: User[] = []
): Array<{ id: number | string; nome: string; cargo: 'professor' | 'instrutor'; isPrincipal: boolean }> {
  if (!turma) return [];
  const list: Array<{ id: number | string; nome: string; cargo: 'professor' | 'instrutor'; isPrincipal: boolean }> = [];
  const seenIds = new Set<string>();

  // 1. N:N turma_professores
  const profs = Array.isArray(turma.professores) ? turma.professores : [];
  if (profs.length > 0) {
    profs.forEach((tp: any) => {
      const pId = tp.professorId || tp.id;
      const idKey = String(pId);
      if (seenIds.has(idKey)) return;
      seenIds.add(idKey);

      const userObj = usuarios.find((u) => String(u.id) === idKey || String(u.uid) === idKey);
      const rawNome = tp.nome || userObj?.nome || '';
      const cleanNome = rawNome.replace(/^(prof\.|professor|mestre|instr\.|instrutor)\s+/i, '').trim() || (tp.cargo === 'instrutor' ? 'Instrutor' : 'Professor');
      const cargo: 'professor' | 'instrutor' = tp.cargo === 'instrutor' || userObj?.tipo === 'instrutor' ? 'instrutor' : 'professor';
      list.push({
        id: pId,
        nome: cleanNome,
        cargo,
        isPrincipal: Boolean(tp.isPrincipal),
      });
    });
    if (list.length > 0) return list;
  }

  // 2. Fallback: Legacy singular professor
  const profId = turma.professorId || turma.professorResponsavelId;
  const profNome = turma.professorNome || turma.professorResponsavelNome || (turma as any).professor;
  if (profId || profNome) {
    const userObj = usuarios.find((u) => (profId && String(u.id) === String(profId)) || (profNome && normalizeAuthText(u.nome) === normalizeAuthText(profNome)));
    const cleanNome = (profNome || userObj?.nome || 'Professor').replace(/^(prof\.|professor|mestre)\s+/i, '').trim();
    list.push({
      id: profId || userObj?.id || 'prof-1',
      nome: cleanNome,
      cargo: 'professor',
      isPrincipal: true,
    });
    if (profId) seenIds.add(String(profId));
  }

  // 3. Fallback: Legacy singular instrutor
  const instId = turma.instrutorId || turma.instrutorResponsavelId;
  const instNome = turma.instrutorNome || turma.instrutorResponsavelNome || (turma as any).instrutor;
  if (instId || instNome) {
    const userObj = usuarios.find((u) => (instId && String(u.id) === String(instId)) || (instNome && normalizeAuthText(u.nome) === normalizeAuthText(instNome)));
    const cleanNome = (instNome || userObj?.nome || 'Instrutor').replace(/^(instr\.|instrutor)\s+/i, '').trim();
    if (!seenIds.has(String(instId || cleanNome))) {
      list.push({
        id: instId || userObj?.id || 'inst-1',
        nome: cleanNome,
        cargo: 'instrutor',
        isPrincipal: false,
      });
    }
  }

  return list;
}

/**
 * Returns formatted display text of all responsible teachers/instructors for a turma.
 * Example: "Prof. Yuri Cruz • Inst. Paulo" or "Prof. Carlos • Inst. Ana"
 */
export function getTurmaResponsaveisDisplay(
  turma: ClassUnit | Turma | any,
  usuarios: User[] = []
): string {
  const respList = getTurmaResponsaveisList(turma, usuarios);
  if (respList.length === 0) {
    return 'Responsável a definir';
  }
  return respList
    .map((r) => {
      const prefix = r.cargo === 'instrutor' ? 'Inst.' : 'Prof.';
      return `${prefix} ${r.nome}`;
    })
    .join(' • ');
}

/**
 * Checks if a user has permission to view a specific turma.
 * - Admin: sees all turmas across the academy.
 * - Professor: sees ONLY turmas where they are the responsible professor.
 * - Instructor: sees ONLY turmas where they are the responsible instructor.
 */
export function canUserViewTurma(
  turma: ClassUnit | Turma | any,
  user?: Partial<User> | null
): boolean {
  if (!turma || !user) return false;
  if (isStrictAdmin(user)) return true;
  if (user.tipo === 'professor') return isTurmaOwnedByProfessor(turma, user);
  if (user.tipo === 'instrutor') return isTurmaOwnedByInstructor(turma, user);
  return false;
}

/**
 * Checks if a user has permission to edit a specific turma.
 * - Admin: can edit any turma.
 * - Professor: can edit ONLY their owned turmas.
 * - Instructor: can edit ONLY their owned turmas.
 */
export function canUserEditTurma(
  turma: ClassUnit | Turma | any,
  user?: Partial<User> | null
): boolean {
  return canUserViewTurma(turma, user);
}

/**
 * Checks if a user has permission to delete a specific turma.
 * - Admin: can delete any turma.
 * - Professor: can delete ONLY their owned turmas.
 * - Instructor: can delete ONLY their owned turmas.
 */
export function canUserDeleteTurma(
  turma: ClassUnit | Turma | any,
  user?: Partial<User> | null
): boolean {
  return canUserViewTurma(turma, user);
}

/**
 * Alias for checking pending registration requests assigned to a professor.
 */
export const isPendingRequestAssignedToProfessor = isStudentAssignedToProfessor;

/**
 * System-protected senders that represent master admin or automated system notifications.
 */
const SYSTEM_PROTECTED_SENDERS = [
  'administrador',
  'admin',
  'sistema',
  'yuri cruz',
  'mestre yuri',
  'mestre yuri cruz',
  'professor yuri cruz',
  'suporte',
  'arena',
  'sistema de frequencia',
];

/**
 * Checks whether a notification belongs to (was authored by) the given user.
 * Master Admin (Yuri Cruz / Admin) owns and has global control over all notifications.
 * Professors/Instructors only own notifications created by themselves.
 */
export function isNotificationOwnedByUser(
  notification: Partial<any> | null,
  user?: Partial<User> | null
): boolean {
  if (!notification || !user) return false;
  if (isStrictAdmin(user)) return true;

  const userUid = String(user.uid || user.id || '').trim();
  const userEmail = (user.email || '').trim().toLowerCase();
  const userNameNorm = normalizeAuthText(user.nome);

  // 1. Direct createdById / autorId check
  const createdById = String(notification.createdById || '').trim();
  const autorId = String(notification.autorId || '').trim();
  if (createdById && (createdById === userUid || createdById === String(user.id))) return true;
  if (autorId && (autorId === userUid || autorId === String(user.id))) return true;

  // 2. Direct autorEmail check
  const autorEmail = (notification.autorEmail || '').trim().toLowerCase();
  if (autorEmail && userEmail && autorEmail === userEmail) return true;

  // 3. Fallback for legacy notifications: check 'de' field
  const deStr = String(notification.de || '').trim();
  const deNorm = normalizeAuthText(deStr);

  // If sender is a system-level or admin-level protected title, only strict admin owns it
  const isSystemSender = SYSTEM_PROTECTED_SENDERS.some(
    (s) => deNorm === s || deNorm.includes(s)
  );
  if (isSystemSender) {
    return false;
  }

  // Name match with role prefixes handled
  if (userNameNorm && deNorm) {
    if (deNorm === userNameNorm) return true;
    const cleanedDe = deNorm.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    const cleanedUser = userNameNorm.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    if (
      cleanedDe &&
      cleanedUser &&
      (cleanedDe === cleanedUser || cleanedDe.includes(cleanedUser) || cleanedUser.includes(cleanedDe))
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Checks if a user has permission to edit a specific notification.
 */
export function canEditNotification(
  notification: Partial<any> | null,
  user?: Partial<User> | null
): boolean {
  if (!user || !notification) return false;
  if (isStrictAdmin(user)) return true;
  return isNotificationOwnedByUser(notification, user);
}

/**
 * Checks if a user has permission to delete a specific notification.
 */
export function canDeleteNotification(
  notification: Partial<any> | null,
  user?: Partial<User> | null
): boolean {
  if (!user || !notification) return false;
  if (isStrictAdmin(user)) return true;
  return isNotificationOwnedByUser(notification, user);
}

/**
 * Checks if a user has permission to archive or restore a notification.
 */
export function canArchiveNotification(
  notification: Partial<any> | null,
  user?: Partial<User> | null
): boolean {
  if (!user || !notification) return false;
  if (isStrictAdmin(user)) return true;
  return isNotificationOwnedByUser(notification, user);
}

/**
 * Checks if a user has global maintenance permissions (batch cleanup by age/category, clearing all).
 * Strictly reserved for Yuri Cruz / Master Admin.
 */
export function canPerformNotificationMaintenance(user?: Partial<User> | null): boolean {
  return isStrictAdmin(user);
}

/**
 * Checks if a user has permission to completely wipe all notifications (zerar tudo).
 * Strictly reserved for Yuri Cruz / Master Admin.
 */
export function canClearAllNotifications(user?: Partial<User> | null): boolean {
  return isStrictAdmin(user);
}

/**
 * Formats a clean display label for notification authorship.
 */
export function getNotificationAuthorDisplay(notification: Partial<any> | null): string {
  if (!notification) return 'Sistema';
  return (
    notification.autorNome ||
    notification.de ||
    'Sistema'
  );
}

/**
 * Checks if the user is an instructor (not full professor or admin).
 */
export function isInstructor(user?: Partial<User> | null): boolean {
  if (!user) return false;
  if (isStrictAdmin(user)) return false;
  return user.tipo === 'instrutor';
}

/**
 * Checks if the user can access, view, and manage Theoretical Exams.
 * Allowed for: Master Admin and Professors.
 * FORBIDDEN for: Instructors, students, others.
 */
export function canAccessProvasTeoricas(user?: Partial<User> | null): boolean {
  if (!user) return false;
  if (isStrictAdmin(user)) return true;
  return user.tipo === 'professor';
}

/**
 * Checks if the user can create, edit, or delete Theoretical Exams.
 * Allowed for: Master Admin and Professors.
 * FORBIDDEN for: Instructors.
 */
export function canCreateOrEditExam(user?: Partial<User> | null): boolean {
  return canAccessProvasTeoricas(user);
}

/**
 * Checks if the user can grade discursive exams.
 * Allowed for: Master Admin and Professors.
 * FORBIDDEN for: Instructors.
 */
export function canGradeExam(user?: Partial<User> | null): boolean {
  return canAccessProvasTeoricas(user);
}

/**
 * Checks if the user can manage global evaluation settings (criteria, weights, minimum grades).
 * Strictly reserved for Yuri Cruz / Master Admin.
 */
export function canManageEvaluationSettings(user?: Partial<User> | null): boolean {
  return isStrictAdmin(user);
}

/**
 * Checks if the user can manage evaluation cycles (create, close, reopen).
 * Strictly reserved for Yuri Cruz / Master Admin.
 */
export function canManageEvaluationCycles(user?: Partial<User> | null): boolean {
  return isStrictAdmin(user);
}

/**
 * Checks if the user can conclude / finalize an evaluation or homologate final result.
 * Allowed for: Master Admin and Professors.
 * Instructors can only register/save partial evaluations.
 */
export function canConcludeFinalEvaluation(user?: Partial<User> | null): boolean {
  if (!user) return false;
  if (isStrictAdmin(user)) return true;
  return user.tipo === 'professor';
}

/**
 * Checks if a user is canonically a professor or instructor.
 */
export function isCanonicalProfessorOrInstructor(user?: Partial<User> | null): boolean {
  if (!user) return false;
  if (user.tipo === 'professor' || user.tipo === 'instrutor') return true;
  if (isStrictAdmin(user)) return true;
  return false;
}

/**
 * Returns the list of turmas/classes that a professor or instructor is authorized to view/manage.
 * Master Admin has global visibility across all turmas.
 * For specific professors or instructors, checks:
 * - Direct professorId / instrutorId
 * - N:N turma_professores (professoresIds / professores)
 * - Name matching fallback
 */
export function getAuthorizedProfessorClasses<T = any>(
  user: User | any,
  turmas: T[] = [],
  trainingSchedules: any[] = []
): T[] {
  if (!user) return [];
  if (isStrictAdmin(user)) return turmas;

  const profId = user.id !== undefined && user.id !== null ? Number(user.id) : null;
  const profUidStr = String(user.uid || user.id || '').trim().toLowerCase();
  const profNameNorm = normalizeAuthText(user.nome);

  return turmas.filter((turma: any) => {
    // 1. Direct ID checks
    if (profId !== null) {
      if (turma.professorId && Number(turma.professorId) === profId) return true;
      if (turma.instrutorId && Number(turma.instrutorId) === profId) return true;
      if (turma.professorResponsavelId && Number(turma.professorResponsavelId) === profId) return true;
      if (turma.instrutorResponsavelId && Number(turma.instrutorResponsavelId) === profId) return true;
    }

    // 2. N:N turma_professores
    const profIdsList = turma.professoresIds || turma.professorIds || [];
    if (profId !== null && Array.isArray(profIdsList) && profIdsList.some((pId: any) => Number(pId) === profId)) {
      return true;
    }
    const profList = turma.professores || [];
    if (profId !== null && Array.isArray(profList) && profList.some((tp: any) => Number(tp.professorId || tp.id) === profId)) {
      return true;
    }

    // 3. String UID match
    if (profUidStr) {
      if (turma.professorId && String(turma.professorId).toLowerCase().trim() === profUidStr) return true;
      if (turma.instrutorId && String(turma.instrutorId).toLowerCase().trim() === profUidStr) return true;
    }

    // 4. Name fallback
    const tProfNameNorm = normalizeAuthText(turma.professorNome || turma.professor || '');
    const tInstNameNorm = normalizeAuthText(turma.instrutorNome || turma.instrutor || '');
    if (profNameNorm && (tProfNameNorm === profNameNorm || tInstNameNorm === profNameNorm)) {
      return true;
    }

    return false;
  });
}

/**
 * Lists the modules that require strict administrator privileges (users.tipo === 'admin').
 * Professors and Instructors are blocked from accessing these modules in all layers.
 */
export const ADMIN_ONLY_MODULES = [
  'centralAtendimento',
  'centralPublicidade',
  'carteirinhaAdmin',
  'placar',
  'checkinLocations',
  'locaisCheckin',
  'geolocalizacao',
  'evolucaoEmpresarial',
  'filaTarefas',
  'tarefas',
  'gamificacao',
  'rankingPresenca',
] as const;

/**
 * Checks if a user has authorization to access a given module/tab.
 * Authority is based canonical on users.tipo === 'admin'.
 */
export function canAccessModule(user?: Partial<User> | null, moduleTab?: string): boolean {
  if (!user || !moduleTab) return false;

  const isAdmin = user.tipo === 'admin' || isStrictAdmin(user);

  // Administrative-only modules
  if (ADMIN_ONLY_MODULES.includes(moduleTab as any)) {
    return isAdmin;
  }

  // Modules available to Admin, Professor and Instructor
  const operationalModules = [
    'dashboard',
    'alunos',
    'checkin',
    'provas',
    'avaliacoes',
    'minhasProvas',
    'videos',
    'certificados',
    'minhaCarteirinha',
    'agenda',
    'professores',
    'comunicacaoRetencao',
    'noticias',
    'centralDocumentos',
    'documentos',
    'calendarioCompleto',
    'calendario',
    'registroPresenca',
    'aniversariantes',
  ];

  if (operationalModules.includes(moduleTab)) {
    return isAdmin || user.tipo === 'professor' || user.tipo === 'instrutor';
  }

  // Campeonato module
  if (moduleTab === 'confrontoAdmin') {
    return isAdmin || (user as any).isConfrontoAdmin === true;
  }

  // Default allow if admin, block otherwise
  return isAdmin;
}
