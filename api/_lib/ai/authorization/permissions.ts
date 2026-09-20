/**
 * AI Authorization Engine - Permissions Catalog
 * Centraliza e cataloga todas as permissões concedidas pela IA na Central de Atendimento.
 *
 * Princípio: DENY-BY-DEFAULT e Menor Privilégio.
 */

import type {
  AuthorizationAction,
  AuthorizationResource,
  PermissionDefinition,
} from './types.js';
import type { CanonicalRole } from '../../canonical-context-service.js';

/**
 * Catálogo Canônico de Permissões da Central de IA
 */
export const PERMISSIONS_CATALOG: Record<string, PermissionDefinition> = {
  // === PROFILE / USUÁRIO ===
  'profile.read': {
    name: 'profile.read',
    resource: 'profile',
    action: 'read',
    description: 'Consultar dados do perfil cadastral próprio ou autorizado',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor', 'secretaria', 'financeiro', 'arbitro', 'organizador'],
    requiresTarget: false,
  },
  'profile.update': {
    name: 'profile.update',
    resource: 'profile',
    action: 'update',
    description: 'Atualizar dados cadastrais pessoais autorizados',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor'],
    requiresTarget: true,
  },

  // === ALUNO / COMPETIDOR ===
  'student.read': {
    name: 'student.read',
    resource: 'student',
    action: 'read',
    description: 'Consultar ficha e dados de aluno/competidor',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor', 'secretaria'],
    requiresTarget: true,
  },
  'student.search': {
    name: 'student.search',
    resource: 'student',
    action: 'search',
    description: 'Pesquisar e listar alunos dentro do escopo autorizado',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'secretaria'],
    requiresTarget: false,
  },
  'student.create': {
    name: 'student.create',
    resource: 'student',
    action: 'create',
    description: 'Cadastrar novos alunos no sistema',
    allowedRoles: ['administrador', 'secretaria'],
    requiresTarget: false,
  },
  'student.update': {
    name: 'student.update',
    resource: 'student',
    action: 'update',
    description: 'Atualizar dados cadastrais de alunos',
    allowedRoles: ['administrador', 'secretaria'],
    requiresTarget: true,
  },
  'student.delete': {
    name: 'student.delete',
    resource: 'student',
    action: 'delete',
    description: 'Excluir ou desativar cadastro de aluno',
    allowedRoles: ['administrador'],
    requiresTarget: true,
  },

  // === TURMAS / CLASSES ===
  'class.read': {
    name: 'class.read',
    resource: 'class',
    action: 'read',
    description: 'Visualizar detalhes de turmas, horários e dias de treino',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor', 'secretaria'],
    requiresTarget: false,
  },
  'class.search': {
    name: 'class.search',
    resource: 'class',
    action: 'search',
    description: 'Listar turmas disponíveis no sistema',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'secretaria'],
    requiresTarget: false,
  },
  'class.create': {
    name: 'class.create',
    resource: 'class',
    action: 'create',
    description: 'Criar novas turmas de treino',
    allowedRoles: ['administrador'],
    requiresTarget: false,
  },
  'class.update': {
    name: 'class.update',
    resource: 'class',
    action: 'update',
    description: 'Atualizar horários, dias ou professores de turmas',
    allowedRoles: ['administrador'],
    requiresTarget: true,
  },
  'class.delete': {
    name: 'class.delete',
    resource: 'class',
    action: 'delete',
    description: 'Excluir turmas do sistema',
    allowedRoles: ['administrador'],
    requiresTarget: true,
  },

  // === FREQUÊNCIA / CHECK-INS / PRESENÇA ===
  'attendance.read': {
    name: 'attendance.read',
    resource: 'attendance',
    action: 'read',
    description: 'Consultar histórico de presenças, faltas e estatísticas de treino',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor'],
    requiresTarget: false,
  },
  'attendance.search': {
    name: 'attendance.search',
    resource: 'attendance',
    action: 'search',
    description: 'Filtrar registros de frequência por data, turma ou aluno',
    allowedRoles: ['administrador', 'professor', 'instrutor'],
    requiresTarget: false,
  },
  'attendance.create': {
    name: 'attendance.create',
    resource: 'attendance',
    action: 'create',
    description: 'Disparar check-in de treino ou justificar falta',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor'],
    requiresTarget: false,
  },
  'attendance.execute': {
    name: 'attendance.execute',
    resource: 'attendance',
    action: 'execute',
    description: 'Homologar/aprovar check-ins ou abonar faltas justificadas',
    // REGRA PERMANENTE 1 & 2: Instrutor NUNCA aprova presenças de alunos
    allowedRoles: ['administrador', 'professor'],
    requiresTarget: true,
  },

  // === GRADUAÇÃO / FAIXAS / GRAUS ===
  'graduation.read': {
    name: 'graduation.read',
    resource: 'graduation',
    action: 'read',
    description: 'Consultar histórico de graduações, faixas, graus e carência de treinos',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor'],
    requiresTarget: false,
  },
  'graduation.update': {
    name: 'graduation.update',
    resource: 'graduation',
    action: 'update',
    description: 'Promover faixa, atribuir graus ou atualizar histórico técnico',
    allowedRoles: ['administrador', 'professor'],
    requiresTarget: true,
  },

  // === CERTIFICADOS ===
  'certificate.read': {
    name: 'certificate.read',
    resource: 'certificate',
    action: 'read',
    description: 'Consultar e baixar certificados emitidos',
    allowedRoles: ['administrador', 'professor', 'aluno', 'competidor'],
    requiresTarget: false,
  },
  'certificate.execute': {
    name: 'certificate.execute',
    resource: 'certificate',
    action: 'execute',
    description: 'Gerar e emitir novo certificado oficial',
    allowedRoles: ['administrador', 'professor'],
    requiresTarget: true,
  },

  // === CAMPEONATOS / INSCRIÇÕES / CONFRONTOS ===
  'championship.read': {
    name: 'championship.read',
    resource: 'championship',
    action: 'read',
    description: 'Consultar dados de campeonatos, regulamentos, chaves e cronograma',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor', 'arbitro', 'organizador', 'visitante'],
    requiresTarget: false,
  },
  'championship.search': {
    name: 'championship.search',
    resource: 'championship',
    action: 'search',
    description: 'Pesquisar inscrições, categorias e chaveamento',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor', 'arbitro', 'organizador'],
    requiresTarget: false,
  },
  'championship.create': {
    name: 'championship.create',
    resource: 'championship',
    action: 'create',
    description: 'Realizar inscrição em campeonato ou criar nova competição',
    allowedRoles: ['administrador', 'organizador', 'aluno', 'competidor'],
    requiresTarget: false,
  },
  'championship.update': {
    name: 'championship.update',
    resource: 'championship',
    action: 'update',
    description: 'Alterar chaveamento, categoria, peso ou lançar resultados de lutas',
    allowedRoles: ['administrador', 'organizador', 'arbitro'],
    requiresTarget: true,
  },

  // === TICKETS / PROTOCOLOS DE SUPORTE ===
  'ticket.read': {
    name: 'ticket.read',
    resource: 'ticket',
    action: 'read',
    description: 'Consultar status e histórico de protocolos de atendimento',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor', 'secretaria', 'financeiro'],
    requiresTarget: false,
  },
  'ticket.create': {
    name: 'ticket.create',
    resource: 'ticket',
    action: 'create',
    description: 'Abrir novo protocolo de suporte na Central de Atendimento',
    allowedRoles: ['administrador', 'professor', 'instrutor', 'aluno', 'competidor', 'visitante', 'secretaria', 'financeiro', 'arbitro', 'organizador'],
    requiresTarget: false,
  },
  'ticket.update': {
    name: 'ticket.update',
    resource: 'ticket',
    action: 'update',
    description: 'Responder, alterar status ou arquivar protocolo de atendimento',
    allowedRoles: ['administrador'],
    requiresTarget: true,
  },

  // === FINANCEIRO ===
  'financial.read': {
    name: 'financial.read',
    resource: 'financial',
    action: 'read',
    description: 'Consultar mensalidades, faturas e relatórios financeiros',
    allowedRoles: ['administrador', 'financeiro', 'aluno', 'competidor'],
    requiresTarget: false,
  },
  'financial.update': {
    name: 'financial.update',
    resource: 'financial',
    action: 'update',
    description: 'Registrar pagamentos, conciliar recebíveis e emitir recibos',
    allowedRoles: ['administrador', 'financeiro'],
    requiresTarget: true,
  },

  // === SISTEMA / AUDITORIA / CONFIGURAÇÕES GLOBAIS ===
  'system.read': {
    name: 'system.read',
    resource: 'system',
    action: 'read',
    description: 'Consultar logs de auditoria e status de infraestrutura',
    allowedRoles: ['administrador'],
    requiresTarget: false,
  },
  'system.execute': {
    name: 'system.execute',
    resource: 'system',
    action: 'execute',
    description: 'Executar comandos de manutenção ou alteração de configurações globais',
    allowedRoles: ['administrador'],
    requiresTarget: false,
  },
};

/**
 * Resolve o nome canônico da permissão a partir de recurso e ação.
 * Retorna null se não houver permissão correspondente registrada.
 */
export function resolvePermissionName(
  resource: AuthorizationResource,
  action: AuthorizationAction
): string | null {
  const permKey = `${resource}.${action}`;
  if (PERMISSIONS_CATALOG[permKey]) {
    return permKey;
  }
  return null;
}

/**
 * Verifica se um papel específico possui a permissão no catálogo
 */
export function isRoleAllowedPermission(
  role: CanonicalRole,
  permissionName: string
): boolean {
  const def = PERMISSIONS_CATALOG[permissionName];
  if (!def) return false;
  return def.allowedRoles.includes(role);
}
