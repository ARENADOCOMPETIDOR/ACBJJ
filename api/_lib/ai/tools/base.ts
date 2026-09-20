/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 3: BASE PIPELINE PARA EXECUÇÃO DE AI TOOLS
 *
 * Garante a regra inegociável:
 * context -> resolveTarget -> authorize() -> executor -> sanitize -> result
 * Zero consultas ao banco de dados acontecem antes da decisão positiva do AuthorizationEngine.
 */

import type { CanonicalContext } from '../../canonical-context-service.js';
import { authorize } from '../authorization/index.js';
import type { AuthorizationDecision, AuthorizationTarget } from '../authorization/types.js';
import type { ToolContract, ToolExecutionResult } from './types.js';

export async function runToolPipeline<TParams = any, TResult = any>(
  tool: ToolContract<TParams, TResult>,
  params: TParams,
  context: CanonicalContext,
  handler: (
    params: TParams,
    context: CanonicalContext,
    target: AuthorizationTarget,
    decision: AuthorizationDecision
  ) => Promise<{ data: any; pagination?: any }>
): Promise<ToolExecutionResult<TResult>> {
  const startTime = Date.now();
  const executedAt = new Date().toISOString();

  try {
    // 1. Validação prévia de formato e parâmetros
    if (tool.validateParams) {
      const validation = tool.validateParams(params);
      if (!validation.valid) {
        return {
          success: false,
          error: {
            code: 'INVALID_PARAMETERS',
            message: validation.error || 'Parâmetros inválidos fornecidos à ferramenta.',
          },
          metadata: {
            toolName: tool.name,
            category: tool.category,
            resource: tool.resource,
            action: tool.action,
            executedAt,
            durationMs: Date.now() - startTime,
            scopeApplied: 'validation_failed',
          },
        };
      }
    }

    // 2. Resolução segura de alvo (Target)
    const target = tool.resolveTarget(params, context);

    // 3. Verificação OBRIGATÓRIA no AuthorizationEngine
    const decision = authorize({
      context,
      action: tool.action,
      resource: tool.resource,
      target,
    });

    // 4. Bloqueio DENY-BY-DEFAULT se não autorizado
    if (!decision.allowed) {
      return {
        success: false,
        error: {
          code: decision.code,
          message: decision.reason,
          authorizationDecision: decision,
        },
        metadata: {
          toolName: tool.name,
          category: tool.category,
          resource: tool.resource,
          action: tool.action,
          executedAt,
          durationMs: Date.now() - startTime,
          scopeApplied: 'denied',
          authorizationDecision: {
            allowed: false,
            code: decision.code,
            reason: decision.reason,
          },
        },
      };
    }

    // 5. Execução do Handler Autorizado
    const { data, pagination } = await handler(params, context, target, decision);

    return {
      success: true,
      data,
      pagination,
      metadata: {
        toolName: tool.name,
        category: tool.category,
        resource: tool.resource,
        action: tool.action,
        executedAt,
        durationMs: Date.now() - startTime,
        scopeApplied: decision.scopeMatched || 'authorized',
        authorizationDecision: {
          allowed: true,
          code: decision.code,
          reason: decision.reason,
        },
      },
    };
  } catch (err: any) {
    console.error(`[AI Tool Execution Error - ${tool.name}]:`, err);
    return {
      success: false,
      error: {
        code: 'EXECUTION_ERROR',
        message: err?.message || 'Falha interna durante a execução da ferramenta.',
        details: String(err),
      },
      metadata: {
        toolName: tool.name,
        category: tool.category,
        resource: tool.resource,
        action: tool.action,
        executedAt,
        durationMs: Date.now() - startTime,
        scopeApplied: 'error',
      },
    };
  }
}
