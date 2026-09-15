/**
 * AI Authorization Engine - Core Engine
 * Etapa 2 da Central de Atendimento com IA - ARENA DO COMPETIDOR
 *
 * Princípio Fundamental: DENY-BY-DEFAULT.
 * Todo acesso a recursos protegidos é negado a menos que explicitamente autorizado
 * pela tupla: ROLE + PERMISSION + RESOURCE + ACTION + SCOPE.
 *
 * Consome estritamente o CanonicalContext da Etapa 1.
 */

import type { CanonicalContext } from '../../canonical-context-service.js';
import type {
  AuthorizationAction,
  AuthorizationDecision,
  AuthorizationDecisionCode,
  AuthorizationRequest,
  AuthorizationResource,
  AuthorizationTarget,
} from './types.js';
import {
  PERMISSIONS_CATALOG,
  isRoleAllowedPermission,
  resolvePermissionName,
} from './permissions.js';
import {
  RESOURCES_METADATA,
  isValidAction,
  isValidResource,
} from './resources.js';

/**
 * Função central de autorização da Central de Atendimento com IA.
 * Avalia se o usuário autenticado pode executar a ação solicitada
 * sobre o recurso dentro do escopo requerido.
 */
export function authorize(request: AuthorizationRequest): AuthorizationDecision {
  const evaluatedAt = new Date().toISOString();
  const rawContext = request.context;
  const action = request.action;
  const resource = request.resource;
  const target = request.target;

  // 1. DENY-BY-DEFAULT: Validação de Contexto Canônico
  if (!rawContext) {
    return createDenial(
      'DENY_MISSING_CONTEXT',
      'Contexto canônico ausente ou não fornecido. Acesso estritamente negado por padrão.',
      'visitante',
      action,
      resource,
      '',
      undefined,
      { evaluatedAt, target }
    );
  }

  // 2. Validação da Autenticidade e Status do Usuário
  const status = rawContext.identity?.status || 'ativo';
  if (status === 'bloqueado' || status === 'inativo') {
    return createDenial(
      'DENY_ACCOUNT_INACTIVE',
      `Conta do usuário com status '${status}'. Acesso negado.`,
      rawContext.role,
      action,
      resource,
      '',
      rawContext,
      { evaluatedAt, target, status }
    );
  }

  // 3. Validação de Recurso Conhecido
  if (!isValidResource(resource)) {
    return createDenial(
      'DENY_UNKNOWN_RESOURCE',
      `Recurso '${String(resource)}' desconhecido ou não registrado no catálogo de segurança da IA.`,
      rawContext.role,
      action,
      resource,
      '',
      rawContext,
      { evaluatedAt, target }
    );
  }

  // 4. Validação de Ação Conhecida
  if (!isValidAction(action)) {
    return createDenial(
      'DENY_UNKNOWN_ACTION',
      `Ação '${String(action)}' desconhecida ou inválida no catálogo de segurança da IA.`,
      rawContext.role,
      action,
      resource,
      '',
      rawContext,
      { evaluatedAt, target }
    );
  }

  // 5. Resolução de Permissão Canônica
  const resolvedPermission = resolvePermissionName(resource, action);
  const permissionToVerify = request.requiredPermission || resolvedPermission;

  if (!permissionToVerify || !PERMISSIONS_CATALOG[permissionToVerify]) {
    return createDenial(
      'DENY_PERMISSION_NOT_GRANTED',
      `Nenhuma permissão cadastrada para o par recurso '${resource}' e ação '${action}'.`,
      rawContext.role,
      action,
      resource,
      permissionToVerify || 'unknown',
      rawContext,
      { evaluatedAt, target }
    );
  }

  const permDef = PERMISSIONS_CATALOG[permissionToVerify];

  // 6. Verificação de Acesso por Papel (Role-Based Access Control)
  if (!isRoleAllowedPermission(rawContext.role, permissionToVerify)) {
    return createDenial(
      'DENY_ROLE_NOT_PERMITTED',
      `O perfil '${rawContext.role}' não possui a permissão '${permissionToVerify}'.`,
      rawContext.role,
      action,
      resource,
      permissionToVerify,
      rawContext,
      { evaluatedAt, target }
    );
  }

  // 7. Avaliação de Escopo e Relacionamento (Attribute/Scope-Based Access Control)
  const isTargetPublic = Boolean(target?.isPublic);
  const resMeta = RESOURCES_METADATA[resource];

  // Caso especial: Recurso público permitido explicitamente para leitura
  if (isTargetPublic && resMeta.supportsPublicRead && (action === 'read' || action === 'search')) {
    return {
      allowed: true,
      code: 'ALLOW_PUBLIC_RESOURCE',
      reason: `Acesso público concedido para consulta de ${resMeta.displayName}.`,
      role: rawContext.role,
      action,
      resource,
      permission: permissionToVerify,
      scopeMatched: 'publico',
      auditDetails: {
        userId: rawContext.userId,
        uid: rawContext.uid,
        target,
        evaluatedAt,
      },
    };
  }

  // Visitante não pode acessar nada além de recursos estritamente públicos
  if (rawContext.role === 'visitante' && !isTargetPublic && resource !== 'ticket') {
    return createDenial(
      'DENY_UNAUTHENTICATED',
      'Usuários não autenticados (visitantes) não possuem acesso a dados internos ou protegidos.',
      rawContext.role,
      action,
      resource,
      permissionToVerify,
      rawContext,
      { evaluatedAt, target }
    );
  }

  // === REGRA ADMINISTRADOR: Contexto Canônico com Escopo Global ===
  if (rawContext.permissions.isAdmin && rawContext.scope.type === 'global') {
    return {
      allowed: true,
      code: 'ALLOW_ADMIN_GLOBAL',
      reason: `Acesso administrativo global autorizado para ${resMeta.displayName}.`,
      role: rawContext.role,
      action,
      resource,
      permission: permissionToVerify,
      scopeMatched: 'global',
      auditDetails: {
        userId: rawContext.userId,
        uid: rawContext.uid,
        target,
        evaluatedAt,
      },
    };
  }

  // === REGRA: Ação que Exige Alvo Específico mas Alvo Não Foi Informado ===
  if (permDef.requiresTarget && !target) {
    return createDenial(
      'DENY_MISSING_TARGET',
      `A permissão '${permissionToVerify}' exige a especificação de um alvo de escopo (ID de aluno, turma, etc.).`,
      rawContext.role,
      action,
      resource,
      permissionToVerify,
      rawContext,
      { evaluatedAt }
    );
  }

  // === REGRA: ALUNO e COMPETIDOR (Escopo Próprio Usuário) ===
  if (rawContext.role === 'aluno' || rawContext.role === 'competidor') {
    return evaluateStudentOrCompetitorScope(
      rawContext,
      action,
      resource,
      permissionToVerify,
      target,
      evaluatedAt
    );
  }

  // === REGRA: PROFESSOR (Escopo de Turmas Vinculadas + Próprio) ===
  if (rawContext.role === 'professor') {
    return evaluateProfessorScope(
      rawContext,
      action,
      resource,
      permissionToVerify,
      target,
      evaluatedAt
    );
  }

  // === REGRA: INSTRUTOR (Escopo de Turmas Vinculadas - Sem Homologação) ===
  if (rawContext.role === 'instrutor') {
    return evaluateInstructorScope(
      rawContext,
      action,
      resource,
      permissionToVerify,
      target,
      evaluatedAt
    );
  }

  // === DEMAIS PERFIS (Secretaria, Financeiro, Árbitro, Organizador) ===
  return evaluateSpecializedRoleScope(
    rawContext,
    action,
    resource,
    permissionToVerify,
    target,
    evaluatedAt
  );
}

/**
 * Avaliação de escopo para Alunos e Competidores.
 * Estritamente limitado aos próprios registros (alunoId, userId, turmas matriculadas, próprios tickets).
 */
function evaluateStudentOrCompetitorScope(
  context: CanonicalContext,
  action: AuthorizationAction,
  resource: AuthorizationResource,
  permission: string,
  target?: AuthorizationTarget,
  evaluatedAt = new Date().toISOString()
): AuthorizationDecision {
  const ownAlunoId = context.identity.alunoId ? String(context.identity.alunoId) : null;
  const ownUserId = String(context.userId);
  const ownUid = String(context.uid);

  // Se não foi passado target para leitura geral autorizada (ex: class.read de suas turmas)
  if (!target) {
    return {
      allowed: true,
      code: 'ALLOW_SELF_RESOURCE',
      reason: `Consulta autorizada dentro do próprio escopo de ${context.role}.`,
      role: context.role,
      action,
      resource,
      permission,
      scopeMatched: 'proprio_usuario',
      auditDetails: { userId: ownUserId, uid: ownUid, evaluatedAt },
    };
  }

  // 1. Verificação de ID do Aluno Alvo
  if (target.alunoId !== undefined && target.alunoId !== null) {
    const targetAlunoStr = String(target.alunoId).trim();
    const isSelfAluno =
      (ownAlunoId && targetAlunoStr === ownAlunoId) ||
      targetAlunoStr === ownUserId ||
      targetAlunoStr === ownUid;

    if (!isSelfAluno) {
      return createDenial(
        'DENY_FOREIGN_STUDENT',
        `Alunos/competidores não possuem permissão para acessar dados de outro aluno (#${targetAlunoStr}).`,
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target, ownAlunoId }
      );
    }
  }

  // 2. Verificação de User UID / ID Alvo
  if (target.userUid || target.userId) {
    const targetUid = target.userUid ? String(target.userUid).trim() : '';
    const targetUserId = target.userId ? String(target.userId).trim() : '';
    const isSelfUser =
      (targetUid && targetUid === ownUid) ||
      (targetUserId && (targetUserId === ownUserId || targetUserId === ownAlunoId));

    if (!isSelfUser) {
      return createDenial(
        'DENY_OUTSIDE_SCOPE',
        'Acesso negado a dados de outro usuário.',
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target }
      );
    }
  }

  // 3. Verificação de Turma Alvo
  if (target.turmaId !== undefined && target.turmaId !== null) {
    const targetTurmaStr = String(target.turmaId).trim();
    const isEnrolled = context.scope.turmaIds.includes(targetTurmaStr);

    if (!isEnrolled) {
      return createDenial(
        'DENY_FOREIGN_CLASS',
        `O aluno/competidor não está matriculado na turma #${targetTurmaStr}.`,
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target, matriculas: context.scope.turmaIds }
      );
    }
  }

  // 4. Verificação de Ticket Alvo
  if (target.ticketOwnerId !== undefined && target.ticketOwnerId !== null) {
    const ownerStr = String(target.ticketOwnerId).trim();
    const isOwnTicket = ownerStr === ownUid || ownerStr === ownUserId || ownerStr === ownAlunoId;

    if (!isOwnTicket) {
      return createDenial(
        'DENY_FOREIGN_TICKET',
        'Acesso negado a tickets/protocolos de terceiros.',
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target }
      );
    }
  }

  return {
    allowed: true,
    code: 'ALLOW_SELF_RESOURCE',
    reason: `Acesso aos próprios dados autorizado para ${context.displayName}.`,
    role: context.role,
    action,
    resource,
    permission,
    scopeMatched: 'proprio_usuario',
    auditDetails: {
      userId: ownUserId,
      uid: ownUid,
      target,
      evaluatedAt,
    },
  };
}

/**
 * Avaliação de escopo para Professores.
 * Permite acesso a:
 * - Seus próprios dados cadastrais;
 * - Turmas sob sua responsabilidade (context.scope.turmaIds);
 * - Alunos vinculados às suas turmas (context.scope.alunoIds).
 * Nega terminantemente alunos ou turmas fora de suas atribuições.
 */
function evaluateProfessorScope(
  context: CanonicalContext,
  action: AuthorizationAction,
  resource: AuthorizationResource,
  permission: string,
  target?: AuthorizationTarget,
  evaluatedAt = new Date().toISOString()
): AuthorizationDecision {
  const ownUserId = String(context.userId);
  const ownUid = String(context.uid);

  // Sem target -> listagens de suas turmas e alunos autorizados
  if (!target) {
    return {
      allowed: true,
      code: 'ALLOW_ROLE_PERMISSION',
      reason: `Operação de ${action} autorizada para o professor dentro de suas atribuições.`,
      role: context.role,
      action,
      resource,
      permission,
      scopeMatched: 'turmas_vinculadas',
      auditDetails: { userId: ownUserId, uid: ownUid, evaluatedAt },
    };
  }

  // 1. Se for sobre o próprio professor -> ALLOW
  const isSelf =
    (target.userId && (String(target.userId) === ownUserId || String(target.userId) === ownUid)) ||
    (target.userUid && String(target.userUid) === ownUid);

  if (isSelf && (resource === 'profile' || resource === 'ticket')) {
    return {
      allowed: true,
      code: 'ALLOW_SELF_RESOURCE',
      reason: 'Acesso aos próprios dados do professor autorizado.',
      role: context.role,
      action,
      resource,
      permission,
      scopeMatched: 'proprio_usuario',
      auditDetails: { userId: ownUserId, uid: ownUid, target, evaluatedAt },
    };
  }

  // 2. Se a ação envolver uma turma específica -> deve estar em turmaIds
  if (target.turmaId !== undefined && target.turmaId !== null) {
    const targetTurmaStr = String(target.turmaId).trim();
    if (!context.scope.turmaIds.includes(targetTurmaStr)) {
      return createDenial(
        'DENY_FOREIGN_CLASS',
        `Professor não possui atribuição sobre a turma #${targetTurmaStr}.`,
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target, turmasAutorizadas: context.scope.turmaIds }
      );
    }
  }

  // 3. Se a ação envolver um aluno específico -> deve estar em alunoIds
  if (target.alunoId !== undefined && target.alunoId !== null) {
    const targetAlunoStr = String(target.alunoId).trim();
    const isAlunoVinculado = context.scope.alunoIds.includes(targetAlunoStr);

    if (!isAlunoVinculado) {
      return createDenial(
        'DENY_FOREIGN_STUDENT',
        `O aluno #${targetAlunoStr} não pertence a nenhuma turma atribuída a este professor.`,
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target, totalVinculados: context.scope.alunoIds.length }
      );
    }
  }

  // 4. Se a ação for homologação de presença (`attendance.execute`), verificar se tem permissão explícita
  if (permission === 'attendance.execute' && !context.permissions.canApproveCheckins) {
    return createDenial(
      'DENY_PERMISSION_NOT_GRANTED',
      'Professor não possui permissão explícita para homologar presenças no contexto canônico.',
      context.role,
      action,
      resource,
      permission,
      context,
      { evaluatedAt, target }
    );
  }

  return {
    allowed: true,
    code: target.alunoId ? 'ALLOW_LINKED_STUDENT' : 'ALLOW_LINKED_CLASS',
    reason: `Operação autorizada para o professor sobre recurso vinculado às suas turmas.`,
    role: context.role,
    action,
    resource,
    permission,
    scopeMatched: 'turmas_vinculadas',
    auditDetails: {
      userId: ownUserId,
      uid: ownUid,
      target,
      evaluatedAt,
    },
  };
}

/**
 * Avaliação de escopo para Instrutores.
 * Regras cruciais de segurança:
 * - Apenas consulta de alunos de suas turmas autorizadas;
 * - NUNCA aprova presenças de alunos (conforme Regras Permanentes 1 & 2 e canApproveCheckins);
 * - NUNCA altera configurações ou graduações de outros professores.
 */
function evaluateInstructorScope(
  context: CanonicalContext,
  action: AuthorizationAction,
  resource: AuthorizationResource,
  permission: string,
  target?: AuthorizationTarget,
  evaluatedAt = new Date().toISOString()
): AuthorizationDecision {
  const ownUserId = String(context.userId);
  const ownUid = String(context.uid);

  // REGRA CRÍTICA: Instrutor NUNCA executa aprovação de presenças
  if (permission === 'attendance.execute') {
    return createDenial(
      'DENY_ROLE_NOT_PERMITTED',
      'Conforme regras permanentes do sistema, instrutores não possuem autorização para homologar check-ins de alunos.',
      context.role,
      action,
      resource,
      permission,
      context,
      { evaluatedAt, target }
    );
  }

  // Sem target -> listagem autorizada de suas turmas/alunos
  if (!target) {
    return {
      allowed: true,
      code: 'ALLOW_ROLE_PERMISSION',
      reason: 'Consulta autorizada para o instrutor dentro de suas turmas atribuídas.',
      role: context.role,
      action,
      resource,
      permission,
      scopeMatched: 'turmas_vinculadas',
      auditDetails: { userId: ownUserId, uid: ownUid, evaluatedAt },
    };
  }

  // 1. Se for sobre o próprio instrutor -> ALLOW
  const isSelf =
    (target.userId && (String(target.userId) === ownUserId || String(target.userId) === ownUid)) ||
    (target.userUid && String(target.userUid) === ownUid);

  if (isSelf && (resource === 'profile' || resource === 'ticket')) {
    return {
      allowed: true,
      code: 'ALLOW_SELF_RESOURCE',
      reason: 'Acesso aos próprios dados do instrutor autorizado.',
      role: context.role,
      action,
      resource,
      permission,
      scopeMatched: 'proprio_usuario',
      auditDetails: { userId: ownUserId, uid: ownUid, target, evaluatedAt },
    };
  }

  // 2. Turma alvo
  if (target.turmaId !== undefined && target.turmaId !== null) {
    const targetTurmaStr = String(target.turmaId).trim();
    if (!context.scope.turmaIds.includes(targetTurmaStr)) {
      return createDenial(
        'DENY_FOREIGN_CLASS',
        `Instrutor não atua na turma #${targetTurmaStr}.`,
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target }
      );
    }
  }

  // 3. Aluno alvo
  if (target.alunoId !== undefined && target.alunoId !== null) {
    const targetAlunoStr = String(target.alunoId).trim();
    const isAlunoVinculado = context.scope.alunoIds.includes(targetAlunoStr);

    if (!isAlunoVinculado) {
      return createDenial(
        'DENY_FOREIGN_STUDENT',
        `O aluno #${targetAlunoStr} não faz parte de nenhuma turma sob instrução deste usuário.`,
        context.role,
        action,
        resource,
        permission,
        context,
        { evaluatedAt, target }
      );
    }
  }

  return {
    allowed: true,
    code: target.alunoId ? 'ALLOW_LINKED_STUDENT' : 'ALLOW_LINKED_CLASS',
    reason: 'Consulta autorizada para o instrutor sobre alunos de suas turmas.',
    role: context.role,
    action,
    resource,
    permission,
    scopeMatched: 'turmas_vinculadas',
    auditDetails: {
      userId: ownUserId,
      uid: ownUid,
      target,
      evaluatedAt,
    },
  };
}

/**
 * Avaliação de escopo para perfis especializados (Financeiro, Secretaria, Árbitro, Organizador).
 */
function evaluateSpecializedRoleScope(
  context: CanonicalContext,
  action: AuthorizationAction,
  resource: AuthorizationResource,
  permission: string,
  target?: AuthorizationTarget,
  evaluatedAt = new Date().toISOString()
): AuthorizationDecision {
  const ownUserId = String(context.userId);
  const ownUid = String(context.uid);

  // Financeiro
  if (context.role === 'financeiro') {
    if (resource === 'financial' || resource === 'profile' || resource === 'ticket') {
      return {
        allowed: true,
        code: 'ALLOW_ROLE_PERMISSION',
        reason: 'Acesso financeiro autorizado para o operador financeiro.',
        role: context.role,
        action,
        resource,
        permission,
        scopeMatched: 'global',
        auditDetails: { userId: ownUserId, uid: ownUid, target, evaluatedAt },
      };
    }
  }

  // Secretaria
  if (context.role === 'secretaria') {
    if (resource === 'student' || resource === 'class' || resource === 'ticket' || resource === 'profile') {
      return {
        allowed: true,
        code: 'ALLOW_ROLE_PERMISSION',
        reason: 'Acesso administrativo de secretaria autorizado.',
        role: context.role,
        action,
        resource,
        permission,
        scopeMatched: 'global',
        auditDetails: { userId: ownUserId, uid: ownUid, target, evaluatedAt },
      };
    }
  }

  // Árbitro e Organizador
  if (context.role === 'arbitro' || context.role === 'organizador') {
    if (resource === 'championship' || resource === 'ticket' || resource === 'profile') {
      return {
        allowed: true,
        code: 'ALLOW_ROLE_PERMISSION',
        reason: 'Acesso ao módulo de competições autorizado.',
        role: context.role,
        action,
        resource,
        permission,
        scopeMatched: 'global',
        auditDetails: { userId: ownUserId, uid: ownUid, target, evaluatedAt },
      };
    }
  }

  return createDenial(
    'DENY_OUTSIDE_SCOPE',
    `Ação não permitida para o perfil especializado '${context.role}' neste recurso.`,
    context.role,
    action,
    resource,
    permission,
    context,
    { evaluatedAt, target }
  );
}

/**
 * Função utilitária de conveniência no formato simplificado:
 * can(context, action, resource, targetScope?)
 *
 * Retorna true se a ação for permitida, false caso contrário.
 */
export function can(
  context: CanonicalContext | null | undefined,
  action: AuthorizationAction,
  resource: AuthorizationResource,
  target?: AuthorizationTarget
): boolean {
  const decision = authorize({ context, action, resource, target });
  return decision.allowed;
}

/**
 * Construtor padronizado de negativas com auditoria interna
 */
function createDenial(
  code: AuthorizationDecisionCode,
  reason: string,
  role: any,
  action: AuthorizationAction,
  resource: AuthorizationResource,
  permission: string,
  context?: CanonicalContext,
  auditExtra?: Record<string, unknown>
): AuthorizationDecision {
  return {
    allowed: false,
    code,
    reason,
    role: role || 'visitante',
    action,
    resource,
    permission: permission || `${resource}.${action}`,
    auditDetails: {
      userId: context?.userId || 'unknown',
      uid: context?.uid || 'unknown',
      evaluatedAt: new Date().toISOString(),
      denialReason: reason,
      ...auditExtra,
    },
  };
}
