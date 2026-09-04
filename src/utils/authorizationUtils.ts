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
  professor: User | any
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
 * Resolves the operational classes (turmas) for the selected responsible teacher or instructor during registration.
 * CRITICAL RULE:
 * - If selected user is an Instructor: returns ONLY classes operationally owned by that instructor.
 * - If selected user is a Professor (including Yuri Cruz): returns ONLY classes operationally owned by that professor.
 * - NEVER falls back to all classes if no match is found; returns empty array [] in that case.
 */
export function resolveTurmasForCadastro(
  responsavelId: number | string | undefined | null,
  turmas: (ClassUnit | Turma)[] = [],
  usuarios: User[] = []
): (ClassUnit | Turma)[] {
  if (!responsavelId || !turmas || turmas.length === 0) {
    return [];
  }

  const respIdStr = String(responsavelId).trim().toLowerCase();
  const selectedUser = usuarios.find(
    (u) =>
      String(u.id).trim().toLowerCase() === respIdStr ||
      String(u.uid || '').trim().toLowerCase() === respIdStr
  );

  const isInstructor = selectedUser?.tipo === 'instrutor';

  const matches = turmas.filter((t) => {
    if (isInstructor && selectedUser) {
      return isTurmaOwnedByInstructor(t, selectedUser);
    }
    if (selectedUser) {
      return isTurmaOwnedByProfessor(t, selectedUser);
    }

    // Check N:N turma_professores relationship first
    const profList = (t as any).professores || [];
    const profIdsList = (t as any).professoresIds || (t as any).professorIds || [];
    if (profIdsList.some((pId: any) => String(pId).trim().toLowerCase() === respIdStr)) {
      return true;
    }
    if (profList.some((tp: any) => String(tp.professorId || tp.id).trim().toLowerCase() === respIdStr)) {
      return true;
    }

    // Direct fallback if selectedUser is not yet in array
    const raw = ((t as any).rawTurma as any) || ((t as any).rawSchedule as any) || {};
    const hasInst =
      (t.instrutorId !== undefined && t.instrutorId !== null && String(t.instrutorId).trim() !== '') ||
      (t.instrutorResponsavelId !== undefined && t.instrutorResponsavelId !== null && String(t.instrutorResponsavelId).trim() !== '') ||
      (t.instrutorNome !== undefined && t.instrutorNome !== null && String(t.instrutorNome).trim() !== '') ||
      (raw.instrutorId !== undefined && raw.instrutorId !== null && String(raw.instrutorId).trim() !== '');

    if (hasInst) {
      return (
        (t.instrutorId !== undefined && String(t.instrutorId).trim().toLowerCase() === respIdStr) ||
        (t.instrutorResponsavelId !== undefined && String(t.instrutorResponsavelId).trim().toLowerCase() === respIdStr) ||
        (raw.instrutorId !== undefined && String(raw.instrutorId).trim().toLowerCase() === respIdStr)
      );
    }

    return (
      (t.professorId !== undefined && String(t.professorId).trim().toLowerCase() === respIdStr) ||
      (t.professorResponsavelId !== undefined && String(t.professorResponsavelId).trim().toLowerCase() === respIdStr) ||
      (raw.professorId !== undefined && String(raw.professorId).trim().toLowerCase() === respIdStr)
    );
  });

  return matches;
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
