import { User, Student, ClassUnit, JustificativaFalta } from '../types';
import { isProfessorOfTurma, getTurmasDoProfessor, cleanProfessorBaseName } from './professorUtils';

/**
 * Utilitários centralizados de Autorização e Permissões para Justificativas de Ausência
 * (Projeto ACBJJ - Arena do Competidor)
 *
 * REGRAS CANÔNICAS:
 * 1. Aprovar / Rejeitar:
 *    - EXCLUSIVAMENTE quando status === 'pendente' (Aguardando Análise).
 *    - Se 'aprovada' ou 'rejeitada', botões NÃO são renderizados e qualquer tentativa de reanálise é bloqueada.
 *
 * 2. Exclusão:
 *    - Administrador: pode excluir qualquer justificativa (com confirmação reforçada).
 *    - Professor / Instrutor:
 *      * Só pode excluir justificativas dos alunos sob sua responsabilidade operacional.
 *      * Só pode excluir quando status for 'pendente' ou 'rejeitada' (Falta Mantida).
 *      * NUNCA pode excluir 'aprovada' (Presença Justificada).
 *    - Aluno / Outros: não podem excluir justificativas.
 */

export function isJustificationPending(just?: JustificativaFalta | null): boolean {
  return just?.status === 'pendente';
}

export function isJustificationApproved(just?: JustificativaFalta | null): boolean {
  return just?.status === 'aprovada';
}

export function isJustificationRejected(just?: JustificativaFalta | null): boolean {
  return just?.status === 'rejeitada';
}

/**
 * Verifica se um usuário possui autoridade estrita de Administrador
 */
export function isUserStrictAdmin(user?: User | null): boolean {
  if (!user) return false;
  if (user.tipo === 'admin') return true;

  const email = String(user.email || '').trim().toLowerCase();
  if (
    email === 'admin@admin.com' ||
    email === 'uricruz@gmail.com' ||
    email === 'yuricruz@gmail.com' ||
    email === 'acbjj@acbjj.com.br'
  ) {
    return true;
  }

  const uid = String(user.uid || '').trim();
  const idNum = Number(user.id);
  if (uid === 'usr-admin' || uid === 'admin' || uid === '1' || idNum === 1 || idNum === 349) {
    return true;
  }

  if ((user as any).isAdmin === true && user.tipo !== 'professor' && user.tipo !== 'instrutor' && user.tipo !== 'aluno') {
    return true;
  }

  return false;
}

export interface JustificationAuthContext {
  alunos?: Student[];
  turmas?: ClassUnit[];
  usuarios?: User[];
}

/**
 * Verifica se um aluno / turma está sob o escopo de responsabilidade operacional de um docente
 */
export function isStudentUnderResponsibleScope(
  user: User | null | undefined,
  studentOrId: Student | string | number | null | undefined,
  justTurmaNameOrId?: string,
  context?: JustificationAuthContext
): boolean {
  if (!user) return false;
  if (isUserStrictAdmin(user)) return true;

  // Apenas professores e instrutores possuem escopo docente operacional
  const isDocente = user.tipo === 'professor' || user.tipo === 'instrutor' || (user as any).cargo === 'professor' || (user as any).cargo === 'instrutor';
  if (!isDocente) return false;

  const turmas = context?.turmas || [];
  const usuarios = context?.usuarios || [];
  const alunos = context?.alunos || [];

  // Turmas em que o docente atua
  const docenteTurmas = getTurmasDoProfessor(user, turmas, usuarios);
  const docenteTurmaIds = new Set<string>();
  const docenteTurmaNomes = new Set<string>();

  docenteTurmas.forEach((t) => {
    if (t.id != null) docenteTurmaIds.add(String(t.id));
    if (t.nome) docenteTurmaNomes.add(t.nome.trim().toLowerCase());
  });

  // Checagem 1: Pela turma informada na justificativa
  if (justTurmaNameOrId) {
    const justTurmaClean = justTurmaNameOrId.trim().toLowerCase();
    if (docenteTurmaIds.has(justTurmaClean) || docenteTurmaNomes.has(justTurmaClean)) {
      return true;
    }
    // Checagem se alguma turma tem esse nome e o professor leciona nela
    const matchedTurma = turmas.find((t) => String(t.id) === justTurmaNameOrId || t.nome.trim().toLowerCase() === justTurmaClean);
    if (matchedTurma && isProfessorOfTurma(user, matchedTurma, usuarios)) {
      return true;
    }
  }

  // Checagem 2: Localizar a ficha do aluno
  let student: Student | undefined;
  if (typeof studentOrId === 'object' && studentOrId !== null) {
    student = studentOrId as Student;
  } else if (studentOrId != null && alunos.length > 0) {
    const sIdStr = String(studentOrId).trim();
    student = alunos.find((a) => String(a.id) === sIdStr || (a.usuarioId && String(a.usuarioId) === sIdStr));
  }

  if (student) {
    // Checagem por professorResponsavelId
    if (student.professorResponsavelId != null) {
      const respIdStr = String(student.professorResponsavelId).trim();
      if (respIdStr === String(user.id) || (user.uid && respIdStr === String(user.uid))) {
        return true;
      }
    }

    // Checagem por professorResponsavelNome
    if (student.professorResponsavelNome && user.nome) {
      const cleanResp = cleanProfessorBaseName(student.professorResponsavelNome).trim().toLowerCase();
      const cleanUser = cleanProfessorBaseName(user.nome).trim().toLowerCase();
      if (cleanResp && cleanResp === cleanUser) {
        return true;
      }
    }

    // Checagem pelas turmas do aluno (turmaIds e turmas)
    if (Array.isArray(student.turmaIds)) {
      for (const tId of student.turmaIds) {
        if (docenteTurmaIds.has(String(tId))) return true;
      }
    }

    if (Array.isArray(student.turmas)) {
      for (const tItem of student.turmas) {
        const tName = typeof tItem === 'string' ? tItem : (tItem as any)?.nome;
        if (tName && docenteTurmaNomes.has(tName.trim().toLowerCase())) return true;
        const tId = typeof tItem === 'object' && tItem ? (tItem as any).id : null;
        if (tId && docenteTurmaIds.has(String(tId))) return true;
      }
    }

    // Checagem por student.turma singular
    if (student.turma && docenteTurmaNomes.has(student.turma.trim().toLowerCase())) {
      return true;
    }
  }

  return false;
}

/**
 * Determina se o usuário atual pode aprovar a justificativa informada.
 * REGRA:
 * 1. O status DEVE ser estritamente 'pendente' (Aguardando Análise).
 * 2. O usuário deve ser Administrador ou Professor/Instrutor responsável pelo aluno.
 */
export function canApproveJustification(
  user: User | null | undefined,
  just: JustificativaFalta | null | undefined,
  context?: JustificationAuthContext
): boolean {
  if (!user || !just) return false;
  // Apenas justificativas PENDENTES podem ser aprovadas
  if (just.status !== 'pendente') return false;

  if (isUserStrictAdmin(user)) return true;

  return isStudentUnderResponsibleScope(user, just.alunoId, just.turma, context);
}

/**
 * Determina se o usuário atual pode rejeitar a justificativa informada.
 * REGRA:
 * 1. O status DEVE ser estritamente 'pendente' (Aguardando Análise).
 * 2. O usuário deve ser Administrador ou Professor/Instrutor responsável pelo aluno.
 */
export function canRejectJustification(
  user: User | null | undefined,
  just: JustificativaFalta | null | undefined,
  context?: JustificationAuthContext
): boolean {
  if (!user || !just) return false;
  // Apenas justificativas PENDENTES podem ser rejeitadas
  if (just.status !== 'pendente') return false;

  if (isUserStrictAdmin(user)) return true;

  return isStudentUnderResponsibleScope(user, just.alunoId, just.turma, context);
}

/**
 * Determina se o usuário atual tem permissão para EXCLUIR a justificativa informada.
 * REGRA:
 * 1. Administrador: pode excluir qualquer justificativa (com confirmação reforçada).
 * 2. Professor / Instrutor:
 *    - O aluno deve estar sob seu escopo de responsabilidade operacional.
 *    - O status deve ser 'pendente' ou 'rejeitada' (Falta Mantida).
 *    - NUNCA pode excluir 'aprovada' (Presença Justificada).
 * 3. Outros usuários: não podem excluir.
 */
export function canDeleteJustification(
  user: User | null | undefined,
  just: JustificativaFalta | null | undefined,
  context?: JustificationAuthContext
): boolean {
  if (!user || !just) return false;

  // 1. Administrador possui poder geral de exclusão
  if (isUserStrictAdmin(user)) {
    return true;
  }

  // 2. Professor e Instrutor
  const isDocente = user.tipo === 'professor' || user.tipo === 'instrutor' || (user as any).cargo === 'professor' || (user as any).cargo === 'instrutor';
  if (!isDocente) {
    return false;
  }

  // BLOQUEIO TOTAL: Professor/Instrutor NÃO pode excluir Presença Justificada ('aprovada')
  if (just.status === 'aprovada') {
    return false;
  }

  // Somente 'pendente' ou 'rejeitada'
  if (just.status !== 'pendente' && just.status !== 'rejeitada') {
    return false;
  }

  // Aluno deve pertencer ao escopo operacional do docente
  return isStudentUnderResponsibleScope(user, just.alunoId, just.turma, context);
}

/**
 * Retorna os dados visuais padronizados para exibição de status da justificativa.
 */
export function getJustificationStatusDisplay(status: string | undefined, just?: Partial<JustificativaFalta>): {
  label: string;
  badgeLabel: string;
  badgeClass: string;
  color: 'amber' | 'emerald' | 'red';
  isResolved: boolean;
} {
  switch (status) {
    case 'aprovada':
      if (just?.revertidaPorAdmin || (typeof just?.resposta === 'string' && just.resposta.includes('Revertido manualmente'))) {
        return {
          label: 'Presença (Revertida pelo Admin)',
          badgeLabel: 'Presença (Revertida pelo Admin)',
          badgeClass: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30',
          color: 'emerald',
          isResolved: true,
        };
      }
      return {
        label: 'Presença Justificada — Resolvida',
        badgeLabel: 'Presença Justificada — Resolvida',
        badgeClass: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30',
        color: 'emerald',
        isResolved: true,
      };
    case 'rejeitada':
      return {
        label: 'Falta Mantida — Resolvida',
        badgeLabel: 'Falta Mantida — Resolvida',
        badgeClass: 'bg-red-500/10 text-red-400 border border-red-500/30',
        color: 'red',
        isResolved: true,
      };
    case 'pendente':
    default:
      return {
        label: 'Aguardando Análise',
        badgeLabel: 'Aguardando Análise',
        badgeClass: 'bg-amber-500/10 text-amber-400 border border-amber-500/30',
        color: 'amber',
        isResolved: false,
      };
  }
}
