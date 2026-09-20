/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 3: CONTRATOS E TIPOS PARA FERRAMENTAS INTERNAS (AI TOOLS)
 *
 * Princípios:
 * 1. DENY-BY-DEFAULT: Nenhuma ferramenta executa sem prévia autorização.
 * 2. IDENTIDADE CANÔNICA: Acesso a dados "MY" ignora IDs do LLM e usa o CanonicalContext.
 * 3. RETORNO ESTRUTURADO: Resultados sanitizados, com suporte a paginação e metadados.
 */

import type { CanonicalContext } from '../../canonical-context-service.js';
import type {
  AuthorizationAction,
  AuthorizationResource,
  AuthorizationTarget,
  AuthorizationDecision,
} from '../authorization/types.js';

export type ToolCategory =
  | 'profile'
  | 'student'
  | 'class'
  | 'attendance'
  | 'graduation'
  | 'certificate'
  | 'championship'
  | 'ticket'
  | 'financial';

export interface ToolPropertySchema {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  description: string;
  enum?: string[];
  items?: {
    type: 'string' | 'number' | 'integer' | 'boolean';
  };
  default?: any;
}

export interface ToolParametersSchema {
  type: 'object';
  properties: Record<string, ToolPropertySchema>;
  required?: string[];
}

export interface ToolPaginationInfo {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface ToolExecutionMetadata {
  toolName: string;
  category: ToolCategory;
  resource: AuthorizationResource;
  action: AuthorizationAction;
  executedAt: string;
  durationMs: number;
  scopeApplied: string;
  authorizationDecision?: {
    allowed: boolean;
    code: string;
    reason: string;
  };
}

export interface ToolExecutionResult<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: string;
    authorizationDecision?: AuthorizationDecision;
  };
  pagination?: ToolPaginationInfo;
  metadata?: ToolExecutionMetadata;
}

export interface ToolContract<TParams = any, TResult = any> {
  /** Nome canônico único da ferramenta no formato snake_case */
  name: string;

  /** Descrição detalhada do propósito da ferramenta para o LLM */
  description: string;

  /** Categoria temática da ferramenta */
  category: ToolCategory;

  /** Recurso canônico protegido */
  resource: AuthorizationResource;

  /** Ação requerida sobre o recurso */
  action: AuthorizationAction;

  /** JSON Schema dos parâmetros aceitos */
  parameters: ToolParametersSchema;

  /**
   * Resolução segura do alvo (target) da autorização.
   * IMPORTANTE: Para ferramentas 'MY', o target DEVE ser extraído diretamente
   * do CanonicalContext (ignora qualquer ID arbitrário enviado pelo LLM).
   */
  resolveTarget(params: TParams, context: CanonicalContext): AuthorizationTarget;

  /** Validação estrutural e semântica prévia dos parâmetros */
  validateParams?(params: TParams): { valid: boolean; error?: string };

  /**
   * Executa a ferramenta sob contexto autorizado.
   * O pipeline executa: validação -> resolveTarget -> authorize() -> consulta/operação -> sanitização.
   */
  execute(params: TParams, context: CanonicalContext): Promise<ToolExecutionResult<TResult>>;
}

/** Formato de declaração de função para o Gemini API (@google/genai) */
export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, any>;
    required?: string[];
  };
}
