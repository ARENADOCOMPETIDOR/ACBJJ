/**
 * AI Authorization Engine - Resources Definition
 * Define os recursos protegidos do sistema, suas propriedades de escopo
 * e funções de validação de entidades.
 */

import type {
  AuthorizationAction,
  AuthorizationResource,
} from './types.js';

export const VALID_RESOURCES: readonly AuthorizationResource[] = [
  'profile',
  'student',
  'class',
  'attendance',
  'graduation',
  'certificate',
  'championship',
  'ticket',
  'financial',
  'system',
] as const;

export const VALID_ACTIONS: readonly AuthorizationAction[] = [
  'read',
  'search',
  'create',
  'update',
  'delete',
  'execute',
] as const;

export interface ResourceMetadata {
  resource: AuthorizationResource;
  displayName: string;
  isOwnerBound: boolean;
  isClassBound: boolean;
  isCompetitionBound: boolean;
  supportsPublicRead: boolean;
}

export const RESOURCES_METADATA: Record<AuthorizationResource, ResourceMetadata> = {
  profile: {
    resource: 'profile',
    displayName: 'Perfil de Usuário',
    isOwnerBound: true,
    isClassBound: false,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
  student: {
    resource: 'student',
    displayName: 'Ficha de Aluno',
    isOwnerBound: true,
    isClassBound: true,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
  class: {
    resource: 'class',
    displayName: 'Turma de Treino',
    isOwnerBound: false,
    isClassBound: true,
    isCompetitionBound: false,
    supportsPublicRead: true, // horários gerais podem ser públicos
  },
  attendance: {
    resource: 'attendance',
    displayName: 'Frequência e Presença',
    isOwnerBound: true,
    isClassBound: true,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
  graduation: {
    resource: 'graduation',
    displayName: 'Graduação e Faixas',
    isOwnerBound: true,
    isClassBound: true,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
  certificate: {
    resource: 'certificate',
    displayName: 'Certificado Oficial',
    isOwnerBound: true,
    isClassBound: true,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
  championship: {
    resource: 'championship',
    displayName: 'Campeonato e Competições',
    isOwnerBound: false,
    isClassBound: false,
    isCompetitionBound: true,
    supportsPublicRead: true, // dados gerais do campeonato são públicos
  },
  ticket: {
    resource: 'ticket',
    displayName: 'Chamado / Protocolo de Atendimento',
    isOwnerBound: true,
    isClassBound: false,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
  financial: {
    resource: 'financial',
    displayName: 'Dados Financeiros',
    isOwnerBound: true,
    isClassBound: false,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
  system: {
    resource: 'system',
    displayName: 'Configurações do Sistema e Auditoria',
    isOwnerBound: false,
    isClassBound: false,
    isCompetitionBound: false,
    supportsPublicRead: false,
  },
};

/**
 * Type guard para validar se uma string corresponde a um recurso conhecido
 */
export function isValidResource(res: unknown): res is AuthorizationResource {
  if (typeof res !== 'string') return false;
  return (VALID_RESOURCES as readonly string[]).includes(res);
}

/**
 * Type guard para validar se uma string corresponde a uma ação conhecida
 */
export function isValidAction(act: unknown): act is AuthorizationAction {
  if (typeof act !== 'string') return false;
  return (VALID_ACTIONS as readonly string[]).includes(act);
}
