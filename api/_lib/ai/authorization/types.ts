/**
 * AI Authorization Engine - Type Definitions
 * Etapa 2 da Central de Atendimento com IA - ARENA DO COMPETIDOR
 *
 * Modelo estrito de autorização: ROLE + PERMISSION + RESOURCE + ACTION + SCOPE
 * DENY-BY-DEFAULT em todas as avaliações.
 */

import type { CanonicalContext, CanonicalRole } from '../../canonical-context-service.js';

/**
 * Ações discretas suportadas pelo motor de autorização
 */
export type AuthorizationAction =
  | 'read'
  | 'search'
  | 'create'
  | 'update'
  | 'delete'
  | 'execute';

/**
 * Recursos protegidos do sistema acessíveis via IA
 */
export type AuthorizationResource =
  | 'profile'
  | 'student'
  | 'class'
  | 'attendance'
  | 'graduation'
  | 'certificate'
  | 'championship'
  | 'ticket'
  | 'financial'
  | 'system';

/**
 * Códigos padronizados de decisão de auditoria
 */
export type AuthorizationDecisionCode =
  | 'ALLOW_ADMIN_GLOBAL'
  | 'ALLOW_SELF_RESOURCE'
  | 'ALLOW_LINKED_CLASS'
  | 'ALLOW_LINKED_STUDENT'
  | 'ALLOW_PUBLIC_RESOURCE'
  | 'ALLOW_ROLE_PERMISSION'
  | 'DENY_UNAUTHENTICATED'
  | 'DENY_MISSING_CONTEXT'
  | 'DENY_ROLE_NOT_PERMITTED'
  | 'DENY_PERMISSION_NOT_GRANTED'
  | 'DENY_UNKNOWN_RESOURCE'
  | 'DENY_UNKNOWN_ACTION'
  | 'DENY_OUTSIDE_SCOPE'
  | 'DENY_FOREIGN_STUDENT'
  | 'DENY_FOREIGN_CLASS'
  | 'DENY_FOREIGN_TICKET'
  | 'DENY_MISSING_TARGET'
  | 'DENY_MANIPULATION_DETECTED'
  | 'DENY_ACCOUNT_INACTIVE';

/**
 * Alvo contextual da ação (Scope Target)
 * Identifica a entidade sobre a qual a ação está sendo requerida.
 */
export interface AuthorizationTarget {
  /** ID do aluno alvo (numérico ou string canônica) */
  alunoId?: string | number | null;
  /** UID do usuário alvo */
  userUid?: string | null;
  /** ID interno do usuário alvo */
  userId?: string | number | null;
  /** ID da turma alvo */
  turmaId?: string | number | null;
  /** ID do campeonato alvo */
  campeonatoId?: string | number | null;
  /** ID da inscrição em campeonato */
  inscricaoId?: string | number | null;
  /** ID do checkin alvo */
  checkinId?: string | number | null;
  /** ID do ticket/chamado */
  ticketId?: string | number | null;
  /** UID ou ID do proprietário do ticket */
  ticketOwnerId?: string | number | null;
  /** Se o recurso consultado é explicitamente público */
  isPublic?: boolean;
  /** Metadados adicionais para auditoria */
  metadata?: Record<string, unknown>;
}

/**
 * Resultado explicável e auditável da decisão de autorização
 */
export interface AuthorizationDecision {
  /** Se a ação foi permitida */
  allowed: boolean;
  /** Código canônico da decisão */
  code: AuthorizationDecisionCode;
  /** Motivo descritivo para auditoria interna */
  reason: string;
  /** Papel do usuário avaliado */
  role: CanonicalRole;
  /** Ação solicitada */
  action: AuthorizationAction;
  /** Recurso solicitado */
  resource: AuthorizationResource;
  /** Permissão exigida correspondente */
  permission: string;
  /** Escopo efetivo concedido */
  scopeMatched?: 'global' | 'turmas_vinculadas' | 'proprio_usuario' | 'publico';
  /** Detalhes complementares para trilha de auditoria */
  auditDetails?: {
    userId: string;
    uid: string;
    target?: AuthorizationTarget;
    evaluatedAt: string;
    denialReason?: string;
  };
}

/**
 * Solicitação formal de autorização
 */
export interface AuthorizationRequest {
  /** Contexto canônico confiável gerado pelo backend */
  context: CanonicalContext | null | undefined;
  /** Ação solicitada */
  action: AuthorizationAction;
  /** Recurso solicitado */
  resource: AuthorizationResource;
  /** Alvo específico e escopo desejado (opcional para listagens globais autorizadas) */
  target?: AuthorizationTarget;
  /** Permissão explícita opcional se o solicitante quiser testar um direito específico */
  requiredPermission?: string;
}

/**
 * Definição de uma regra de permissão no catálogo
 */
export interface PermissionDefinition {
  name: string;
  resource: AuthorizationResource;
  action: AuthorizationAction;
  description: string;
  allowedRoles: CanonicalRole[];
  requiresTarget: boolean;
}
