// [ACBJJ Oficial] Servi√ßo de Governan√ßa, Autentica√ß√£o e Autoriza√ß√£o de Administradores de Campeonatos (Terceiros)
import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { db, pool, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, and, or, sql } from 'drizzle-orm';
import { isStrictAdmin } from './auth.js';
import { verifySessionToken } from './session-token.js';
import { isVerifiedGeneralAdminRequestUser } from './system-state-auth.js';

export interface CampeonatoAdminRecord {
  id: string;
  cpf: string;
  nome: string;
  email: string;
  telefone?: string | null;
  dataNascimento?: string | null;
  projetoNome?: string | null;
  senhaHash: string;
  senhaSalt?: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado' | 'bloqueado' | 'inativo';
  limiteCampeonatos: number;
  token?: string | null;
  pixKey?: string | null;
  motivoRejeicao?: string | null;
  motivoBloqueio?: string | null;
  resetStatus?: string | null;
  resetToken?: string | null;
  resetTokenExpiresAt?: Date | null;
  aprovadoPor?: string | null;
  aprovadoEm?: Date | null;
  rawAdmin?: any;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface CampeonatoAdminAuthRequest extends Request {
  campeonatoAdmin?: CampeonatoAdminRecord;
  campeonatoAdminId?: string;
  isGeneralAdmin?: boolean;
}

/**
 * Utilit√°rio de Hashing seguro com Salt para senhas de administradores terceiros
 */
exp∂ªßq´^