import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, inArray, or } from 'drizzle-orm';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  isProtectedMasterAdminUser,
} from './master-admin-guard.js';
import { verifySessionToken } from './session-token.js';

export type CanonicalRole =
  | 'visitante'
  | 'aluno'
  | 'competidor'
  | 'professor'
  | 'instrutor'
  | 'administrador'
  | 'arbitro'
  | 'secretaria'
  | 'financeiro'
  | 'organizador';

export interface CanonicalIdentity {
  tipo: string;
  email: string | null;
  status: string;
  cpfMascarado: string | null;
  faixa: string | null;
  graus: number;
  alunoId: string | null;
  professorId: string | null;
}

export interface CanonicalPermissions {
  isAdmin: boolean;
  isStrictAdmin: boolean;
  isProfessor: boolean;
  isInstrutor: boolean;
  isAluno: boolean;
  isCompetidor: boolean;
  canManageUsers: boolean;
  canManageClasses: boolean;
  canApproveCheckins: boolean;
  canViewFinancials: boolean;
  canManageCompetitions: boolean;
  canGenerateCertificates: boolean;
  allowedActions: string[];
}

export interface TurmaVinculada {
  id: string;
  nome: string;
  horario?: string;
  dias?: string;
  papel: 'professor_responsavel' | 'instrutor' | 'aluno_matriculado';
}

export interface CanonicalScope {
  type: 'global' | 'turmas_vinculadas' | 'proprio_usuario' | 'publico';
  turmaIds: string[];
  turmaNomes: string[];
  alunoIds: string[];
  competicaoIds: string[];
}

export interface CanonicalRelationships {
  turmas: TurmaVinculada[];
  professoresResponsaveis: Array<{ id: string; nome: string }>;
  totalAlunosVinculados: number;
}

export interface CanonicalMetadata {
  isAuthenticated: boolean;
  authMethod: 'bearer_token' | 'none';
  generatedAt: string;
}

export interface CanonicalContext {
  userId: string;
  uid: string;
  role: CanonicalRole;
  displayName: string;
  identity: CanonicalIdentity;
  permissions: CanonicalPermissions;
  scope: CanonicalScope;
  relationships: CanonicalRelationships;
  metadata: CanonicalMetadata;
}

function maskCpf(cpf?: string | null): string | null {
  if (!cpf) return null;
  const digits = String(cpf).replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.***.***-${digits.slice(9, 11)}`;
  }
  if (digits.length > 4) {
    return `${digits.slice(0, 3)}***${digits.slice(-2)}`;
  }
  return '***';
}

export function createVisitorContext(): CanonicalContext {
  return {
    userId: 'visitante',
    uid: 'visitante',
    role: 'visitante',
    displayName: 'Visitante',
    identity: {
      tipo: 'visitante',
      email: null,
      status: 'ativo',
      cpfMascarado: null,
      faixa: null,
      graus: 0,
      alunoId: null,
      professorId: null,
    },
    permissions: {
      isAdmin: false,
      isStrictAdmin: false,
      isProfessor: false,
      isInstrutor: false,
      isAluno: false,
      isCompetidor: false,
      canManageUsers: false,
      canManageClasses: false,
      canApproveCheckins: false,
      canViewFinancials: false,
      canManageCompetitions: false,
      canGenerateCertificates: false,
      allowedActions: ['visualizar_publico', 'solicitar_cadastro', 'consultar_regras_gerais'],
    },
    scope: {
      type: 'publico',
      turmaIds: [],
      turmaNomes: [],
      alunoIds: [],
      competicaoIds: [],
    },
    relationships: {
      turmas: [],
      professoresResponsaveis: [],
      totalAlunosVinculados: 0,
    },
    metadata: {
      isAuthenticated: false,
      authMethod: 'none',
      generatedAt: new Date().toISOString(),
    },
  };
}

/**
 * Resolves authentication token strictly against the Neon PostgreSQL database.
 * Throws an error if a token is provided but invalid/expired.
 * Returns visitor context if no token is provided.
 */
export async function buildCanonicalContextFromToken(
  rawTokenHeader?: string | null
): Promise<{ context: CanonicalContext; error?: string; statusCode?: number }> {
  const tokenHeader = String(rawTokenHeader || '').trim();

  // If no token at all, return visitor context
  if (!tokenHeader) {
    return { context: createVisitorContext() };
  }

  // Normalize Bearer token
  let token = tokenHeader;
  if (token.toLowerCase().startsWith('bearer ')) {
    token = token.slice(7).trim();
  }

  if (!token) {
    return {
      context: createVisitorContext(),
      error: 'Token ausente ou malformatado',
      statusCode: 401,
    };
  }

  const claims = verifySessionToken(token);
  if (!claims) {
    return {
      context: createVisitorContext(),
      error: 'Sessão inválida ou expirada',
      statusCode: 401,
    };
  }
  const tokenUid = claims.uid;

  if (!isDatabaseUrlConfigured) {
    return {
      context: createVisitorContext(),
      error: 'Banco de dados não configurado',
      statusCode: 503,
    };
  }

  try {
    let matchedUserRow: any = null;
    let matchedAlunoRow: any = null;

    // 1. Search in users table by uid
    const usersByUid = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.uid, tokenUid))
      .limit(1)
      .catch(() => []);

    if (usersByUid.length > 0) {
      matchedUserRow = usersByUid[0];
    } else {
      // 2. Search in users table by numeric ID if numeric
      const numId = parseInt(tokenUid, 10);
      if (!isNaN(numId) && numId > 0) {
        const usersById = await db
          .select()
          .from(schema.users)
          .where(eq(schema.users.id, numId))
          .limit(1)
          .catch(() => []);
        if (usersById.length > 0) {
          matchedUserRow = usersById[0];
        }
      }
    }

    // 3. Search in alunos table by id or userId
    const alunosMatched = await db
      .select()
      .from(schema.alunos)
      .where(
        or(
          eq(schema.alunos.id, tokenUid),
          eq(schema.alunos.userId, tokenUid)
        )
      )
      .limit(1)
      .catch(() => []);

    if (alunosMatched.length > 0) {
      matchedAlunoRow = alunosMatched[0];
      // If no users row was found directly by token, try linking to users by aluno.userId
      if (!matchedUserRow && matchedAlunoRow.userId) {
        const usersByAluno = await db
          .select()
          .from(schema.users)
          .where(eq(schema.users.uid, matchedAlunoRow.userId))
          .limit(1)
          .catch(() => []);
        if (usersByAluno.length > 0) {
          matchedUserRow = usersByAluno[0];
        }
      }
    }

    // Special Master Admin fallback if token matches Master Admin UID
    if (!matchedUserRow && (tokenUid === MASTER_ADMIN_UID || tokenUid === 'usr-admin' || tokenUid === 'admin' || tokenUid === String(MASTER_ADMIN_USER_ID))) {
      matchedUserRow = {
        id: MASTER_ADMIN_USER_ID,
        uid: MASTER_ADMIN_UID,
        name: 'YURI CRUZ',
        email: MASTER_ADMIN_EMAIL,
        tipo: 'admin',
        status: 'ativo',
        rawUser: { tipo: 'admin' },
      };
    }

    // If still no user or aluno found -> Invalid token
    if (!matchedUserRow && !matchedAlunoRow) {
      return {
        context: createVisitorContext(),
        error: 'Sessão inválida ou usuário não localizado no banco de dados',
        statusCode: 401,
      };
    }

    // If user row is inactive or blocked, reject
    const userStatus = matchedUserRow?.status || matchedAlunoRow?.status || 'ativo';
    if (userStatus === 'bloqueado' || userStatus === 'inativo') {
      return {
        context: createVisitorContext(),
        error: 'Acesso bloqueado ou inativo. Contate o Administrador.',
        statusCode: 403,
      };
    }

    // Resolve canonical user ID, UID, and Name
    const userId = String(matchedUserRow?.id || matchedAlunoRow?.id || tokenUid);
    const uid = String(matchedUserRow?.uid || matchedAlunoRow?.userId || tokenUid);
    const displayName = String(
      matchedUserRow?.name || matchedAlunoRow?.nome || 'Usuário Autenticado'
    ).trim();

    const rawUser = typeof matchedUserRow?.rawUser === 'object' && matchedUserRow?.rawUser !== null
      ? matchedUserRow.rawUser
      : {};
    const rawStudent = typeof matchedAlunoRow?.rawStudent === 'object' && matchedAlunoRow?.rawStudent !== null
      ? matchedAlunoRow.rawStudent
      : {};

    const dbTipo = String(matchedUserRow?.tipo || rawUser.tipo || (matchedAlunoRow ? 'aluno' : 'aluno')).toLowerCase().trim();

    // Determine if strict master admin
    const isStrict =
      isProtectedMasterAdminUser(matchedUserRow || { id: Number(userId), uid, email: matchedUserRow?.email }) ||
      dbTipo === 'admin' ||
      uid === MASTER_ADMIN_UID ||
      Number(userId) === MASTER_ADMIN_USER_ID ||
      String(matchedUserRow?.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase();

    // Determine Canonical Role
    let role: CanonicalRole = 'aluno';
    if (isStrict || dbTipo === 'admin') {
      role = 'administrador';
    } else if (dbTipo === 'professor') {
      role = 'professor';
    } else if (dbTipo === 'instrutor') {
      role = 'instrutor';
    } else if (dbTipo === 'arbitro') {
      role = 'arbitro';
    } else if (dbTipo === 'secretaria') {
      role = 'secretaria';
    } else if (dbTipo === 'financeiro') {
      role = 'financeiro';
    } else if (dbTipo === 'organizador') {
      role = 'organizador';
    } else {
      // Check if student is actively marked as competidor or has tournament registrations
      const isCompetidorFlag = Boolean(
        rawStudent.isCompetidor === true ||
        rawStudent.competidor === true ||
        rawUser.isCompetidor === true ||
        rawUser.competidor === true
      );

      let hasInscricoes = false;
      const alunoIdCan = matchedAlunoRow?.id ? String(matchedAlunoRow.id) : null;
      if (alunoIdCan) {
        try {
          const inscricoes = await db
            .select()
            .from(schema.campeonatoInscricoes)
            .where(
              or(
                eq(schema.campeonatoInscricoes.atletaId, alunoIdCan),
                eq(schema.campeonatoInscricoes.atletaId, uid)
              )
            )
            .limit(1);
          hasInscricoes = inscricoes.length > 0;
        } catch {}
      }

      role = (isCompetidorFlag || hasInscricoes) ? 'competidor' : 'aluno';
    }

    // Build permissions object
    const isAdmin = role === 'administrador';
    const isProfessor = role === 'professor';
    const isInstrutor = role === 'instrutor';
    const isAluno = role === 'aluno';
    const isCompetidor = role === 'competidor';

    const permissions: CanonicalPermissions = {
      isAdmin,
      isStrictAdmin: isStrict,
      isProfessor,
      isInstrutor,
      isAluno,
      isCompetidor,
      canManageUsers: isAdmin,
      canManageClasses: isAdmin || isProfessor,
      canApproveCheckins: isAdmin || isProfessor, // Per project rule 1 & 2: Instrutores cannot approve student checkins
      canViewFinancials: isAdmin || role === 'financeiro',
      canManageCompetitions: isAdmin || role === 'organizador' || role === 'arbitro',
      canGenerateCertificates: isAdmin || isProfessor,
      allowedActions: [],
    };

    if (isAdmin) {
      permissions.allowedActions = [
        'gerenciar_tudo',
        'aprovar_usuarios',
        'bloquear_usuarios',
        'redefinir_senhas',
        'gerenciar_turmas',
        'aprovar_presencas',
        'gerenciar_financeiro',
        'emitir_certificados',
        'auditar_sistema',
      ];
    } else if (isProfessor) {
      permissions.allowedActions = [
        'visualizar_turmas_vinculadas',
        'visualizar_alunos_vinculados',
        'aprovar_presencas_turma',
        'acompanhar_desempenho_tecnico',
        'emitir_certificados_turma',
        'editar_dados_pessoais',
      ];
    } else if (isInstrutor) {
      permissions.allowedActions = [
        'visualizar_turmas_vinculadas',
        'visualizar_alunos_vinculados',
        'acompanhar_treinos',
        'registrar_atividades_treino',
        'editar_dados_pessoais',
      ];
    } else if (isAluno || isCompetidor) {
      permissions.allowedActions = [
        'visualizar_proprio_perfil',
        'editar_dados_pessoais_autorizados',
        'solicitar_checkin',
        'justificar_falta',
        'visualizar_graduacoes',
        'visualizar_certificados',
        'inscricao_campeonatos',
      ];
    }

    // Build Scope and Relationships from database
    const turmasVinculadas: TurmaVinculada[] = [];
    let turmaIds: string[] = [];
    let turmaNomes: string[] = [];
    let alunoIds: string[] = [];
    let totalAlunosVinculados = 0;
    const professoresResponsaveis: Array<{ id: string; nome: string }> = [];

    // Load all turmas once for fast resolution
    const allTurmas = await db.select().from(schema.turmas).catch(() => []);

    if (isAdmin) {
      turmaIds = allTurmas.map((t) => String(t.id));
      turmaNomes = allTurmas.map((t) => t.nome);
      for (const t of allTurmas) {
        turmasVinculadas.push({
          id: String(t.id),
          nome: t.nome,
          horario: t.horario || undefined,
          dias: t.dias || undefined,
          papel: 'professor_responsavel',
        });
      }
    } else if (isProfessor || isInstrutor) {
      // 1. Check schema.turmaProfessores for this user
      const profKeys = [uid, userId];
      const matchedTurmaProfs = await db
        .select()
        .from(schema.turmaProfessores)
        .where(inArray(schema.turmaProfessores.professorId, profKeys))
        .catch(() => []);

      const linkedTurmaIds = new Set<string>();
      for (const tp of matchedTurmaProfs) {
        linkedTurmaIds.add(String(tp.turmaId));
      }

      // 2. Check schema.usuarioTurmas
      const userTurmas = await db
        .select()
        .from(schema.usuarioTurmas)
        .where(inArray(schema.usuarioTurmas.usuarioId, profKeys))
        .catch(() => []);
      for (const ut of userTurmas) {
        linkedTurmaIds.add(String(ut.turmaId));
      }

      // 3. Check legacy professorId / instrutorId in schema.turmas
      for (const t of allTurmas) {
        if (
          profKeys.includes(String(t.professorId)) ||
          profKeys.includes(String(t.instrutorId))
        ) {
          linkedTurmaIds.add(String(t.id));
        }
      }

      // Build turmasVinculadas list
      for (const t of allTurmas) {
        const tid = String(t.id);
        if (linkedTurmaIds.has(tid)) {
          turmaIds.push(tid);
          turmaNomes.push(t.nome);
          turmasVinculadas.push({
            id: tid,
            nome: t.nome,
            horario: t.horario || undefined,
            dias: t.dias || undefined,
            papel: isProfessor ? 'professor_responsavel' : 'instrutor',
          });
        }
      }

      // 4. Find alunos belonging to these turmas
      if (turmaIds.length > 0) {
        // Query usuarioTurmas for students in these turmas
        const studentTurmaLinks = await db
          .select()
          .from(schema.usuarioTurmas)
          .where(inArray(schema.usuarioTurmas.turmaId, turmaIds))
          .catch(() => []);

        const candidateStudentUids = new Set(studentTurmaLinks.map((l) => String(l.usuarioId)));

        // Also check all alunos
        const allAlunos = await db.select().from(schema.alunos).catch(() => []);
        for (const al of allAlunos) {
          const rawAl = typeof al.rawStudent === 'object' && al.rawStudent !== null ? (al.rawStudent as any) : {};
          const alTurmaIds = Array.isArray(rawAl.turmaIds) ? rawAl.turmaIds.map((x: any) => String(x)) : [];
          const isLinkedByTurmaId = alTurmaIds.some((id: string) => turmaIds.includes(id));
          const isLinkedByUid = candidateStudentUids.has(String(al.id)) || (al.userId && candidateStudentUids.has(String(al.userId)));

          if (isLinkedByTurmaId || isLinkedByUid) {
            alunoIds.push(String(al.id));
          }
        }
        alunoIds = Array.from(new Set(alunoIds));
        totalAlunosVinculados = alunoIds.length;
      }
    } else {
      // Aluno or Competidor
      const alunoId = matchedAlunoRow ? String(matchedAlunoRow.id) : userId;
      alunoIds = [alunoId];

      // Find which turmas the student attends
      const studentKeys = [alunoId, uid, userId];
      const studentTurmaLinks = await db
        .select()
        .from(schema.usuarioTurmas)
        .where(inArray(schema.usuarioTurmas.usuarioId, studentKeys))
        .catch(() => []);

      const studentTurmaIdSet = new Set(studentTurmaLinks.map((l) => String(l.turmaId)));
      const rawAl = rawStudent as any;
      if (Array.isArray(rawAl.turmaIds)) {
        for (const tid of rawAl.turmaIds) {
          studentTurmaIdSet.add(String(tid));
        }
      }

      for (const t of allTurmas) {
        const tid = String(t.id);
        if (studentTurmaIdSet.has(tid)) {
          turmaIds.push(tid);
          turmaNomes.push(t.nome);
          turmasVinculadas.push({
            id: tid,
            nome: t.nome,
            horario: t.horario || undefined,
            dias: t.dias || undefined,
            papel: 'aluno_matriculado',
          });
        }
      }

      // Identify responsible professors
      if (matchedAlunoRow?.professorResponsavel) {
        professoresResponsaveis.push({
          id: String(matchedAlunoRow.professorResponsavel),
          nome: String(matchedAlunoRow.professorResponsavel),
        });
      }
    }

    const scopeType = isAdmin
      ? 'global'
      : (isProfessor || isInstrutor)
      ? 'turmas_vinculadas'
      : 'proprio_usuario';

    const context: CanonicalContext = {
      userId,
      uid,
      role,
      displayName,
      identity: {
        tipo: dbTipo,
        email: matchedUserRow?.email || matchedAlunoRow?.email || null,
        status: userStatus,
        cpfMascarado: maskCpf(matchedUserRow?.cpf || matchedAlunoRow?.cpf),
        faixa: matchedAlunoRow?.faixa || (rawStudent as any).faixa || (rawUser as any).faixa || null,
        graus: Number(matchedAlunoRow?.graus || (rawStudent as any).graus || 0),
        alunoId: matchedAlunoRow ? String(matchedAlunoRow.id) : null,
        professorId: isProfessor || isInstrutor ? userId : null,
      },
      permissions,
      scope: {
        type: scopeType,
        turmaIds,
        turmaNomes,
        alunoIds,
        competicaoIds: [],
      },
      relationships: {
        turmas: turmasVinculadas,
        professoresResponsaveis,
        totalAlunosVinculados,
      },
      metadata: {
        isAuthenticated: true,
        authMethod: 'bearer_token',
        generatedAt: new Date().toISOString(),
      },
    };

    return { context };
  } catch (err: any) {
    console.error('[buildCanonicalContextFromToken Error]:', err);
    return {
      context: createVisitorContext(),
      error: 'Erro interno ao consultar o banco de dados Neon',
      statusCode: 500,
    };
  }
}
