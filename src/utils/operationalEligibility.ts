import { Student, User, ClassUnit } from '../types';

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
 * Regra Canônica de Elegibilidade Operacional:
 * SOMENTE cadastros APROVADOS e ATIVOS são operacionais.
 * Cadastros pendentes, rejeitados, inativos ou bloqueados NÃO devem participar de
 * métricas operacionais, rankings, frequências ou contagens de presença.
 */
export function isAlunoOperacional(aluno?: Student | null, usuarios?: User[]): boolean {
  if (!aluno) return false;

  // 1. Verificação direta de flags booleanas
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

  // 3. Verificação cruzada com o perfil de Usuário vinculado
  if (usuarios && usuarios.length > 0) {
    const alunoCpfClean = aluno.cpf ? aluno.cpf.replace(/\D/g, '') : '';
    const alunoEmailClean = aluno.email ? aluno.email.trim().toLowerCase() : '';

    const matchedUser = usuarios.find((u) => {
      if (aluno.usuarioId && (String(u.id) === String(aluno.usuarioId) || Number(u.id) === Number(aluno.usuarioId))) {
        return true;
      }
      if (alunoCpfClean && u.cpf && u.cpf.replace(/\D/g, '') === alunoCpfClean) {
        return true;
      }
      if (alunoEmailClean && u.email && u.email.trim().toLowerCase() === alunoEmailClean) {
        return true;
      }
      return false;
    });

    if (matchedUser) {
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
    }
  }

  return true;
}

/**
 * Vínculo Canônico Aluno ↔ Turma:
 * Prioriza o ID canônico da turma (turmaId) sobre o nome textual.
 * Se não houver ID, utiliza comparação normalizada e fallback de professor responsável.
 */
export function isAlunoInTurma(aluno: Student, turma: ClassUnit): boolean {
  if (!aluno || !turma) return false;

  // 1. Prioridade Máxima: ID Canônico da Turma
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
