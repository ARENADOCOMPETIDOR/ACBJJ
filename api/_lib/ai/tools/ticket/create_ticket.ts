/**
 * AI TOOL: create_ticket
 * Abre um novo chamado/protocolo de suporte na Central de Atendimento.
 * Ação mutável autorizada para Alunos, Professores, Instrutores e Administradores.
 *
 * REGRAS DE SEGURANÇA:
 * - A identidade do solicitante é extraída do CanonicalContext (impossível forjar autor).
 * - O protocolo canônico é gerado no backend com carimbo de data/hora.
 */

import { db, schema } from '../../../db.js';
import { runToolPipeline } from '../base.js';
import { sanitizeTicket } from '../sanitizer.js';
import type { ToolContract } from '../types.js';

export interface CreateTicketParams {
  descricao: string;
  modulo?: string;
  prioridade?: 'Baixa' | 'Normal' | 'Alta' | 'Urgente';
  aiDiagnosis?: string;
}

export const createTicketTool: ToolContract<CreateTicketParams> = {
  name: 'create_ticket',
  description: 'Abre um novo chamado de suporte ou protocolo para a coordenação ou suporte técnico do Arena do Competidor.',
  category: 'ticket',
  resource: 'ticket',
  action: 'create',
  parameters: {
    type: 'object',
    properties: {
      descricao: {
        type: 'string',
        description: 'Descrição detalhada do problema, dúvida ou solicitação (mínimo 10 caracteres). Obrigatório.',
      },
      modulo: {
        type: 'string',
        description: 'Módulo relacionado ao chamado (ex: "Presença", "Graduação", "Financeiro", "Campeonatos", "Geral"). Padrão: "Geral".',
        default: 'Geral',
      },
      prioridade: {
        type: 'string',
        description: 'Nível de prioridade do chamado ("Baixa", "Normal", "Alta", "Urgente"). Padrão: "Normal".',
        enum: ['Baixa', 'Normal', 'Alta', 'Urgente'],
        default: 'Normal',
      },
      aiDiagnosis: {
        type: 'string',
        description: 'Diagnóstico preliminar ou resumo técnico apurado pela IA durante a conversa.',
      },
    },
    required: ['descricao'],
  },

  validateParams(params) {
    if (!params || !params.descricao || typeof params.descricao !== 'string' || params.descricao.trim().length < 5) {
      return { valid: false, error: 'O parâmetro "descricao" é obrigatório e deve ter no mínimo 5 caracteres.' };
    }
    return { valid: true };
  },

  resolveTarget(_params, context) {
    return {
      isSelf: true,
      userId: context.userId,
      userUid: context.uid,
    };
  },

  async execute(params, context) {
    return runToolPipeline(this, params, context, async (p, ctx) => {
      const timestamp = Date.now();
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const protocolo = `PROTO-${timestamp}-${randomSuffix}`;
      const ticketId = `ticket_${timestamp}_${randomSuffix}`;
      const dataIso = new Date().toISOString();

      const rawTicket = {
        id: ticketId,
        protocol: protocolo,
        protocolo: protocolo,
        ticket: true,
        tipo: 'ticket',
        categoria: 'ticket',
        modulo: p.modulo || 'Geral',
        prioridade: p.prioridade || 'Normal',
        status: 'Aberto',
        descricao: p.descricao.trim(),
        aiDiagnosis: p.aiDiagnosis || null,
        solicitante: ctx.displayName || ctx.userId,
        solicitanteId: String(ctx.userId || ''),
        solicitanteUid: ctx.uid || '',
        solicitanteRole: ctx.role,
        data: dataIso,
        respostas: [
          {
            autor: 'Central de IA (Arena)',
            tipo: 'sistema',
            texto: `Protocolo #${protocolo} registrado com sucesso na Central de Atendimento. A coordenação foi notificada.`,
            data: dataIso,
          },
        ],
      };

      await db.insert(schema.notificacoes).values({
        id: ticketId,
        texto: `[Chamado #${protocolo}] ${p.descricao.trim().slice(0, 150)}...`,
        data: dataIso,
        para: 'admin',
        de: ctx.displayName || String(ctx.userId || 'Usuário'),
        createdById: String(ctx.userId || ''),
        autorId: String(ctx.userId || ''),
        autorNome: ctx.displayName || '',
        autorTipo: ctx.role,
        categoria: 'ticket',
        prioridade: p.prioridade || 'Normal',
        status: 'Aberto',
        lida: false,
        arquivada: false,
        rawNotificacao: rawTicket,
      });

      return {
        data: {
          success: true,
          protocolo,
          ticketId,
          status: 'Aberto',
          modulo: p.modulo || 'Geral',
          message: `Chamado registrado com sucesso com o protocolo #${protocolo}.`,
          ticket: sanitizeTicket(rawTicket),
        },
      };
    });
  },
};
