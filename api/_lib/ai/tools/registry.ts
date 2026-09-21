/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 3: REGISTRO CENTRAL DE AI TOOLS (REGISTRY)
 *
 * Centraliza e gerencia todas as ferramentas internas da Central de IA.
 * Gera declarações de função para o Gemini e despacha execuções autorizadas.
 */

import type { CanonicalContext } from '../../canonical-context-service.js';
import { can } from '../authorization/index.js';
import type { GeminiFunctionDeclaration, ToolCategory, ToolContract, ToolExecutionResult } from './types.js';

// Importação das Ferramentas Implementadas
import { getMyProfileTool } from './profile/get_my_profile.js';
import { getStudentTool } from './student/get_student.js';
import { searchStudentsInAuthorizedScopeTool } from './student/search_students.js';
import { getMyClassesTool } from './class/get_my_classes.js';
import { getClassTool } from './class/get_class.js';
import { getClassStudentsTool } from './class/get_class_students.js';
import { getMyAttendanceTool } from './attendance/get_my_attendance.js';
import { getStudentAttendanceTool } from './attendance/get_student_attendance.js';
import { getClassAttendanceTool } from './attendance/get_class_attendance.js';
import { getAuthorizedStudentTrainingStatsTool } from './attendance/get_authorized_student_training_stats.js';
import { approveCheckinTool } from './attendance/approve_checkin.js';
import { getMyGraduationTool } from './graduation/get_my_graduation.js';
import { getStudentGraduationTool } from './graduation/get_student_graduation.js';
import { getMyCertificatesTool } from './certificate/get_my_certificates.js';
import { getStudentCertificatesTool } from './certificate/get_student_certificates.js';
import { getMyChampionshipsTool } from './championship/get_my_championships.js';
import { getChampionshipTool } from './championship/get_championship.js';
import { getMyMatchesTool } from './championship/get_my_matches.js';
import { getChampionshipScheduleTool } from './championship/get_championship_schedule.js';
import { getMyTicketsTool } from './ticket/get_my_tickets.js';
import { getTicketTool } from './ticket/get_ticket.js';
import { createTicketTool } from './ticket/create_ticket.js';
import { getMyFinancialStatusTool } from './financial/get_my_financial_status.js';
import { getAuthorizedFinancialRecordTool } from './financial/get_authorized_financial_record.js';

export class ToolRegistry {
  private static instance: ToolRegistry;
  private tools: Map<string, ToolContract> = new Map();

  private constructor() {
    this.registerDefaults();
  }

  public static getInstance(): ToolRegistry {
    if (!ToolRegistry.instance) {
      ToolRegistry.instance = new ToolRegistry();
    }
    return ToolRegistry.instance;
  }

  private registerDefaults(): void {
    // 1. Perfil
    this.register(getMyProfileTool);

    // 2. Alunos
    this.register(getStudentTool);
    this.register(searchStudentsInAuthorizedScopeTool);

    // 3. Turmas
    this.register(getMyClassesTool);
    this.register(getClassTool);
    this.register(getClassStudentsTool);

    // 4. Presença / Check-ins
    this.register(getMyAttendanceTool);
    this.register(getStudentAttendanceTool);
    this.register(getClassAttendanceTool);
    this.register(getAuthorizedStudentTrainingStatsTool);
    // BLOQUEADO POR ESCOPO — operação mutável exige resolução segura do alvo antes da autorização
    // approveCheckinTool desativada temporariamente do registro público da Central de IA.
    // this.register(approveCheckinTool);

    // 5. Graduação
    this.register(getMyGraduationTool);
    this.register(getStudentGraduationTool);

    // 6. Certificados
    this.register(getMyCertificatesTool);
    this.register(getStudentCertificatesTool);

    // 7. Campeonatos
    this.register(getMyChampionshipsTool);
    this.register(getChampionshipTool);
    this.register(getMyMatchesTool);
    this.register(getChampionshipScheduleTool);

    // 8. Tickets / Chamados
    this.register(getMyTicketsTool);
    this.register(getTicketTool);
    this.register(createTicketTool);

    // 9. Financeiro
    this.register(getMyFinancialStatusTool);
    this.register(getAuthorizedFinancialRecordTool);
  }

  public register(tool: ToolContract): void {
    if (this.tools.has(tool.name)) {
      console.warn(`[ToolRegistry] Sobrescrevendo ferramenta existente: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  public get(name: string): ToolContract | undefined {
    return this.tools.get(name);
  }

  public getAll(): ToolContract[] {
    return Array.from(this.tools.values());
  }

  public getByCategory(category: ToolCategory): ToolContract[] {
    return this.getAll().filter((t) => t.category === category);
  }

  /**
   * Retorna as ferramentas que o usuário sob o contexto fornecido tem potencial de executar.
   * Evita poluir o prompt do Gemini com ferramentas impossíveis para o cargo atual.
   */
  public getAuthorizedToolsForContext(context: CanonicalContext): ToolContract[] {
    return this.getAll().filter((tool) => {
      // Verifica se o papel possui a permissão base para a ação e recurso da ferramenta
      return can(context, tool.action, tool.resource);
    });
  }

  /**
   * Gera o array de declarações de funções para o Gemini (@google/genai)
   * Filtrando apenas as ferramentas autorizadas para a sessão do usuário.
   */
  public getGeminiFunctionDeclarations(context: CanonicalContext): GeminiFunctionDeclaration[] {
    const authorized = this.getAuthorizedToolsForContext(context);

    return authorized.map((tool) => {
      const formattedProperties: Record<string, any> = {};
      if (tool.parameters && tool.parameters.properties) {
        for (const [key, prop] of Object.entries(tool.parameters.properties)) {
          formattedProperties[key] = {
            type: String(prop.type || 'STRING').toUpperCase(),
            description: prop.description || '',
          };
          if (prop.default !== undefined) {
            formattedProperties[key].default = prop.default;
          }
          if (prop.enum) {
            formattedProperties[key].enum = prop.enum;
          }
        }
      }

      return {
        name: tool.name,
        description: tool.description,
        parameters: {
          type: 'OBJECT',
          properties: formattedProperties,
          required: tool.parameters?.required || [],
        },
      };
    });
  }

  /**
   * Executa uma ferramenta com despacho seguro e validação de contexto.
   */
  public async execute(
    name: string,
    params: any,
    context: CanonicalContext
  ): Promise<ToolExecutionResult> {
    const tool = this.get(name);

    if (!tool) {
      return {
        success: false,
        error: {
          code: 'TOOL_NOT_FOUND',
          message: `A ferramenta "${name}" não está registrada na Central de Atendimento.`,
        },
        metadata: {
          toolName: name,
          category: 'profile',
          resource: 'system',
          action: 'read',
          executedAt: new Date().toISOString(),
          durationMs: 0,
          scopeApplied: 'unregistered',
        },
      };
    }

    return tool.execute(params, context);
  }
}

export const toolRegistry = ToolRegistry.getInstance();
