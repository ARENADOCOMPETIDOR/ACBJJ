// [ACBJJ Oficial] Rotas da API para Administradores de Campeonatos (Terceiros) e Governança de Eventos
import { Router, Request, Response } from 'express';
import crypto from 'node:crypto';
import { db, pool, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, and, or, sql, inArray, desc } from 'drizzle-orm';
import { requireStrictAdmin, requireAdmin, isStrictAdmin } from './auth.js';
import {
  requireCampeonatoAdmin,
  requireCampeonatoAdminOrGeneralAdmin,
  assertChampionshipOwnership,
  checkChampionshipCreationLimit,
  logCampeonatoAdminAction,
  hashAdminPassword,
  verifyAdminPassword,
  generateAdminSessionToken,
  extractRequestToken,
  extractClientNetwork,
  CampeonatoAdminAuthRequest,
  CampeonatoAdminRecord,
  normalizeEmail,
  formatWhatsApp,
  calculatePasswordStrength,
  CHAMPIONSHIP_ADMIN_DOCUMENT_IDS,
  resolveRequestAuth,
  isChampionshipOwnedBy,
  auditChampionshipIsolation,
  computeDeterministicRepairs,
} from './campeonato-admin-service.js';
import { validateCPF } from './input-validation.js';
import { registerBatchContractAcceptance, ContractAcceptanceInput } from './contract-acceptance-service.js';

const router = Router();

// =========================================================================
// 1. ENDPOINTS PÚBLICOS DE AUTENTICAÇÃO E CADASTRO DO ORGANIZADOR
// =========================================================================

/**
 * Solicitação pública de cadastro de Administrador de Campeonato
 */
router.post('/campeonato-admins/register', async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Banco de dados não disponível no momento.', code: 'DB_UNAVAILABLE' });
    }

    const { nome, cpf, email, telefone, dataNascimento, projetoNome, senha, documentosAceitos } = req.body || {};

    if (!nome || typeof nome !== 'string' || nome.trim().length < 3) {
      return res.status(400).json({ error: 'Nome completo é obrigatório (mínimo 3 caracteres).', code: 'INVALID_NAME' });
    }
    // Normalização canônica obrigatória em maiúsculas conforme especificação
    const cleanNome = nome.trim().toUpperCase();

    const cleanCpf = String(cpf || '').replace(/\D/g, '');
    if (!cleanCpf || cleanCpf.length !== 11 || !validateCPF(cleanCpf)) {
      return res.status(400).json({ error: 'CPF informado é inválido.', code: 'INVALID_CPF' });
    }

    const cleanEmail = normalizeEmail(String(email || ''));
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      return res.status(400).json({ error: 'E-mail informado é inválido.', code: 'INVALID_EMAIL' });
    }

    // Telefone / WhatsApp com validação e formatação no padrão (99) 9 9999-9999
    let formattedPhone: string | null = null;
    if (telefone) {
      const cleanPhoneDigits = String(telefone).replace(/\D/g, '');
      if (cleanPhoneDigits.length < 10 || cleanPhoneDigits.length > 11) {
        return res.status(400).json({ error: 'Telefone/WhatsApp informado é inválido (deve conter DDD + 8 ou 9 dígitos).', code: 'INVALID_PHONE' });
      }
      formattedPhone = formatWhatsApp(cleanPhoneDigits);
    }

    const rawSenha = String(senha || '').trim();
    if (!rawSenha) {
      return res.status(400).json({ error: 'A senha de acesso é obrigatória.', code: 'INVALID_PASSWORD' });
    }

    // Validação de força de senha idêntica ao Criar Conta
    const passwordStrength = calculatePasswordStrength(rawSenha);
    if (!passwordStrength.isStrongEnough) {
      return res.status(400).json({
        error: 'A senha informada não atende aos requisitos mínimos de segurança (mínimo 8 caracteres, mesclando letras e números, sem padrões repetitivos óbvios).',
        code: 'WEAK_PASSWORD',
      });
    }

    // Validação obrigatória de aceite dos documentos oficiais pertinentes ao Organizador
    if (!Array.isArray(documentosAceitos) || documentosAceitos.length === 0) {
      return res.status(400).json({
        error: 'É obrigatório ler e aceitar todos os documentos oficiais do Organizador de Campeonatos.',
        code: 'DOCUMENTS_REQUIRED',
      });
    }

    const acceptedMap = new Map<string, any>();
    for (const item of documentosAceitos) {
      if (item && item.documentoId && item.termoAceito === true) {
        acceptedMap.set(String(item.documentoId), item);
      }
    }

    for (const requiredDocId of CHAMPIONSHIP_ADMIN_DOCUMENT_IDS) {
      if (!acceptedMap.has(requiredDocId)) {
        return res.status(400).json({
          error: `O documento oficial obrigatório '${requiredDocId}' não foi aceito. Todos os termos devem ser aceitos para criar a conta.`,
          code: 'DOCUMENT_ACCEPTANCE_MISSING',
        });
      }
    }

    // Checagem de duplicidade por CPF na tabela exclusiva de administradores de campeonatos
    const existing = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.cpf, cleanCpf)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      if (current.status === 'pendente') {
        return res.status(409).json({
          error: 'Já existe uma solicitação de cadastro com este CPF em análise pelo Administrador Geral.',
          code: 'DUPLICATE_CPF_PENDING',
        });
      }
      return res.status(409).json({
        error: 'Já existe um cadastro de Administrador de Campeonato registrado para este CPF.',
        code: 'DUPLICATE_CPF',
      });
    }

    const adminId = `camp_admin_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const { hash, salt } = hashAdminPassword(rawSenha);

    const newAdminData = {
      id: adminId,
      cpf: cleanCpf,
      nome: cleanNome,
      email: cleanEmail,
      telefone: formattedPhone,
      dataNascimento: dataNascimento ? String(dataNascimento).trim() : null,
      projetoNome: projetoNome ? String(projetoNome).trim() : null,
      senhaHash: hash,
      senhaSalt: salt,
      status: 'pendente',
      limiteCampeonatos: 1, // Limite inicial padrão
      resetStatus: 'nenhum',
      rawAdmin: {
        nome: cleanNome,
        cpf: cleanCpf,
        email: cleanEmail,
        telefone: formattedPhone,
        dataNascimento: dataNascimento ? String(dataNascimento).trim() : null,
        projetoNome: projetoNome ? String(projetoNome).trim() : null,
        dataCadastro: new Date().toISOString(),
        documentosAceitos: CHAMPIONSHIP_ADMIN_DOCUMENT_IDS.map((docId) => ({
          documentoId: docId,
          versao: acceptedMap.get(docId)?.versao || '1.0',
          dataAceite: new Date().toISOString(),
          termoAceito: true,
        })),
      },
    };

    // Monta lote de aceites canônicos com identidade clara de campeonato_admin
    const batchAcceptanceInputs: ContractAcceptanceInput[] = CHAMPIONSHIP_ADMIN_DOCUMENT_IDS.map((docId) => {
      const item = acceptedMap.get(docId);
      return {
        documentoId: docId,
        subjectType: 'campeonato_admin',
        campeonatoAdminId: adminId,
        subjectUserId: adminId,
        subjectNome: cleanNome,
        subjectCpf: cleanCpf,
        versaoSolicitada: String(item?.versao || '1.0'),
        origem: 'cadastro_organizador',
        termoAceito: true,
        req,
      };
    });

    // Atomicidade estrita: executa dentro de transação e com rollback compensatório
    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.campeonatoAdmins).values(newAdminData);
        await registerBatchContractAcceptance(batchAcceptanceInputs, { abortOnError: true, tx });
      });
    } catch (atomicErr: any) {
      // Compensating cleanup para garantir que NENHUM registro órfão ou parcial persista
      await db.delete(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, adminId)).catch(() => {});
      await db.delete(schema.contratoAceites).where(
        or(
          eq(schema.contratoAceites.campeonatoAdminId, adminId),
          eq(schema.contratoAceites.subjectUserId, adminId)
        )
      ).catch(() => {});
      console.error('[RegisterCampeonatoAdmin] Falha atômica ao salvar cadastro de organizador e aceites:', atomicErr);
      return res.status(500).json({
        error: 'Falha ao registrar os termos de responsabilidade do organizador. O cadastro não foi concluído para garantir integridade jurídica.',
        details: atomicErr?.message || String(atomicErr),
        code: 'REGISTRATION_TRANSACTION_FAILED',
      });
    }

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId,
      adminNome: cleanNome,
      acao: 'CADASTRO_SOLICITADO',
      alvoTipo: 'admin',
      alvoId: adminId,
      detalhe: `Solicitação de cadastro de organizador para o projeto '${projetoNome || 'Geral'}' (CPF: ${cleanCpf}) com ${CHAMPIONSHIP_ADMIN_DOCUMENT_IDS.length} documentos aceitos.`,
      ip,
      userAgent,
    });

    return res.status(201).json({
      success: true,
      message: 'Solicitação de cadastro enviada com sucesso! Aguarde a aprovação do Administrador Geral do ACBJJ.',
      adminId,
    });
  } catch (err: any) {
    console.error('[RegisterCampeonatoAdmin] Erro no cadastro:', err);
    return res.status(500).json({ error: 'Erro interno ao processar cadastro de organizador.', details: err?.message || String(err) });
  }
});

/**
 * Login de Administrador de Campeonato
 */
router.post('/campeonato-admins/login', async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Banco de dados não disponível no momento.', code: 'DB_UNAVAILABLE' });
    }

    const { cpf, senha } = req.body || {};
    const cleanCpf = String(cpf || '').replace(/\D/g, '');
    const rawSenha = String(senha || '').trim();

    if (!cleanCpf || !rawSenha) {
      return res.status(400).json({ error: 'CPF e senha são obrigatórios.', code: 'MISSING_CREDENTIALS' });
    }

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.cpf, cleanCpf)).limit(1);
    if (matches.length === 0) {
      return res.status(401).json({ error: 'CPF ou senha inválidos.', code: 'INVALID_CREDENTIALS' });
    }

    const admin = matches[0];
    const isPasswordValid = verifyAdminPassword(rawSenha, admin.senhaHash, admin.senhaSalt);

    const { ip, userAgent } = extractClientNetwork(req);

    if (!isPasswordValid) {
      await logCampeonatoAdminAction({
        adminId: admin.id,
        adminNome: admin.nome,
        acao: 'LOGIN_FALHOU',
        detalhe: 'Tentativa de login com senha incorreta.',
        ip,
        userAgent,
      });
      return res.status(401).json({ error: 'CPF ou senha inválidos.', code: 'INVALID_CREDENTIALS' });
    }

    // Validações de Status
    if (admin.status === 'pendente') {
      return res.status(403).json({
        error: 'Seu cadastro de Administrador de Campeonato está pendente de aprovação pelo Administrador Geral do ACBJJ.',
        code: 'ACCOUNT_PENDING_APPROVAL',
      });
    }

    if (admin.status === 'rejeitado') {
      return res.status(403).json({
        error: `Seu cadastro de Administrador de Campeonato foi recusado. Motivo: ${admin.motivoRejeicao || 'Não informado.'}`,
        code: 'ACCOUNT_REJECTED',
      });
    }

    if (admin.status === 'bloqueado' || admin.status === 'inativo') {
      return res.status(403).json({
        error: `Sua conta de Administrador de Campeonato está bloqueada ou inativa. Motivo: ${admin.motivoBloqueio || 'Contate a administração geral.'}`,
        code: 'ACCOUNT_BLOCKED',
      });
    }

    if (admin.status !== 'aprovado') {
      return res.status(403).json({
        error: 'Acesso não autorizado para o status atual da sua conta.',
        code: 'FORBIDDEN',
      });
    }

    // Gera nova sessão isolada
    const token = generateAdminSessionToken(admin.id);
    await db.update(schema.campeonatoAdmins)
      .set({ token, updatedAt: new Date() })
      .where(eq(schema.campeonatoAdmins.id, admin.id));

    await logCampeonatoAdminAction({
      adminId: admin.id,
      adminNome: admin.nome,
      acao: 'LOGIN_SUCESSO',
      alvoTipo: 'admin',
      alvoId: admin.id,
      detalhe: `Login bem-sucedido do organizador ${admin.nome}.`,
      ip,
      userAgent,
    });

    return res.json({
      success: true,
      token,
      admin: {
        id: admin.id,
        nome: admin.nome,
        cpf: admin.cpf,
        email: admin.email,
        telefone: admin.telefone,
        projetoNome: admin.projetoNome,
        status: admin.status,
        limiteCampeonatos: admin.limiteCampeonatos ?? 1,
        pixKey: admin.pixKey || (admin.rawAdmin as any)?.pixKey || '',
      },
    });
  } catch (err: any) {
    console.error('[LoginCampeonatoAdmin] Erro no login:', err);
    return res.status(500).json({ error: 'Erro interno ao realizar login.', details: err?.message || String(err) });
  }
});

/**
 * Solicitação de Recuperação de Senha (Esqueci minha senha)
 */
router.post('/campeonato-admins/forgot-password', async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Banco de dados não disponível.', code: 'DB_UNAVAILABLE' });
    }

    const { cpf, email } = req.body || {};
    const cleanCpf = String(cpf || '').replace(/\D/g, '');
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanCpf && !cleanEmail) {
      return res.status(400).json({ error: 'Informe o CPF ou e-mail cadastrado.', code: 'MISSING_FIELD' });
    }

    const matches = await db.select().from(schema.campeonatoAdmins).where(
      or(
        cleanCpf ? eq(schema.campeonatoAdmins.cpf, cleanCpf) : undefined,
        cleanEmail ? eq(schema.campeonatoAdmins.email, cleanEmail) : undefined
      )
    ).limit(1);

    if (matches.length === 0) {
      return res.status(404).json({ error: 'Organizador não localizado com os dados informados.', code: 'USER_NOT_FOUND' });
    }

    const admin = matches[0];
    const resetToken = crypto.randomBytes(24).toString('hex');
    const resetExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 horas

    await db.update(schema.campeonatoAdmins).set({
      resetStatus: 'solicitado',
      resetToken,
      resetTokenExpiresAt: resetExpiresAt,
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, admin.id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: admin.id,
      adminNome: admin.nome,
      acao: 'RESET_SENHA_SOLICITADO',
      alvoTipo: 'admin',
      alvoId: admin.id,
      detalhe: `Solicitação de redefinição de senha para ${admin.nome} (CPF: ${admin.cpf}).`,
      ip,
      userAgent,
    });

    return res.json({
      success: true,
      message: 'Solicitação de recuperação de acesso registrada com sucesso! O Administrador Geral analisará e liberará a redefinição.',
      resetToken,
    });
  } catch (err: any) {
    console.error('[ForgotPasswordCampeonatoAdmin] Erro:', err);
    return res.status(500).json({ error: 'Erro ao solicitar recuperação de senha.', details: err?.message || String(err) });
  }
});

/**
 * Execução do Reset de Senha pelo Organizador
 */
router.post('/campeonato-admins/reset-password', async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Banco de dados não disponível.', code: 'DB_UNAVAILABLE' });
    }

    const { cpf, resetToken, novaSenha } = req.body || {};
    const cleanCpf = String(cpf || '').replace(/\D/g, '');
    const token = String(resetToken || '').trim();
    const password = String(novaSenha || '').trim();

    if (!cleanCpf || !token || !password) {
      return res.status(400).json({ error: 'CPF, código de recuperação e nova senha são obrigatórios.', code: 'INVALID_PAYLOAD' });
    }

    const passwordStrength = calculatePasswordStrength(password);
    if (!passwordStrength.isStrongEnough) {
      return res.status(400).json({
        error: 'A nova senha deve possuir no mínimo 8 caracteres mesclando letras e números, sem padrões repetitivos óbvios.',
        code: 'WEAK_PASSWORD',
      });
    }

    const matches = await db.select().from(schema.campeonatoAdmins).where(
      and(
        eq(schema.campeonatoAdmins.cpf, cleanCpf),
        eq(schema.campeonatoAdmins.resetToken, token)
      )
    ).limit(1);

    if (matches.length === 0) {
      return res.status(400).json({ error: 'Código de recuperação inválido ou inexistente.', code: 'INVALID_RESET_TOKEN' });
    }

    const admin = matches[0];
    if (admin.resetTokenExpiresAt && new Date() > new Date(admin.resetTokenExpiresAt)) {
      return res.status(400).json({ error: 'O código de recuperação expirou. Solicite um novo.', code: 'RESET_TOKEN_EXPIRED' });
    }

    const { hash, salt } = hashAdminPassword(password);

    // [ACBJJ Oficial] Governança e Segurança: A nova senha NÃO é ativada imediatamente.
    // Ela fica armazenada seguramente em hash/salt pendente e aguarda aprovação obrigatória do Administrador Geral (Yuri Cruz).
    // A senha antiga do organizador permanece válida até a homologação.
    await db.update(schema.campeonatoAdmins).set({
      senhaHashPendente: hash,
      senhaSaltPendente: salt,
      resetStatus: 'aguardando_aprovacao',
      resetSolicitadoEm: new Date(),
      resetToken: null,
      resetTokenExpiresAt: null,
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, admin.id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: admin.id,
      adminNome: admin.nome,
      acao: 'RESET_SENHA_AGUARDANDO_APROVACAO',
      alvoTipo: 'admin',
      alvoId: admin.id,
      detalhe: `Solicitação de nova senha para ${admin.nome} (CPF: ${admin.cpf}) enviada para análise e aprovação do Administrador Geral.`,
      ip,
      userAgent,
    });

    return res.json({
      success: true,
      pendingApproval: true,
      message: 'Solicitação de nova senha enviada com sucesso! Por segurança, a alteração aguarda aprovação do Administrador Geral (Yuri Cruz). Sua senha anterior continuará ativa até a validação.',
    });
  } catch (err: any) {
    console.error('[ResetPasswordCampeonatoAdmin] Erro:', err);
    return res.status(500).json({ error: 'Erro ao redefinir senha.', details: err?.message || String(err) });
  }
});

/**
 * Consulta de Perfil do Organizador Autenticado
 */
router.get('/campeonato-admins/me', requireCampeonatoAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const admin = req.campeonatoAdmin!;
    const { currentCount, limit, canCreate } = await checkChampionshipCreationLimit(admin.id);

    return res.json({
      success: true,
      admin: {
        id: admin.id,
        nome: admin.nome,
        cpf: admin.cpf,
        email: admin.email,
        telefone: admin.telefone,
        dataNascimento: admin.dataNascimento,
        projetoNome: admin.projetoNome,
        status: admin.status,
        limiteCampeonatos: limit,
        campeonatosCriados: currentCount,
        podeCriarNovo: canCreate,
        pixKey: admin.pixKey || (admin.rawAdmin as any)?.pixKey || '',
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao consultar perfil.', details: err?.message || String(err) });
  }
});

/**
 * Consulta segura de Campeonatos pertencentes exclusivamente ao Organizador Autenticado
 */
router.get('/campeonato-admins/me/campeonatos', requireCampeonatoAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const admin = req.campeonatoAdmin!;
    const adminId = admin.id;

    const list = await db.select().from(schema.campeonatos);
    const pixKey = admin.pixKey || (admin.rawAdmin as any)?.pixKey || null;

    const owned = list
      .filter((c) => isChampionshipOwnedBy(c, adminId))
      .map((c) => {
        const raw = (c.rawCampeonato as any) || c;
        return {
          ...raw,
          campeonatoAdminId: adminId,
          criadoPorAdminGeral: false,
          pixKey: pixKey || raw.pixKey || null,
        };
      });

    return res.json({
      success: true,
      campeonatos: owned,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao consultar campeonatos do organizador.', details: err?.message || String(err) });
  }
});

/**
 * Consulta a chave Pix configurada do próprio organizador logado
 */
router.get(['/campeonato-admins/me/pix-key', '/campeonato-admins/pix-key'], async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Banco de dados não disponível.', code: 'DB_UNAVAILABLE' });
    }

    const token = extractRequestToken(req);
    const queryAdminId = (req.query.adminId as string) || '';

    let adminRecord: any = null;
    if (token) {
      const directMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.token, token)).limit(1);
      if (directMatches.length > 0) {
        adminRecord = directMatches[0];
      } else if (token.startsWith('token-campadmin-')) {
        const parts = token.replace('token-campadmin-', '').split('-');
        const id = parts[0];
        if (id) {
          const idMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
          if (idMatches.length > 0 && idMatches[0].token && idMatches[0].token === token) {
            adminRecord = idMatches[0];
          }
        }
      }
    }

    if (!adminRecord) {
      return res.status(401).json({ error: 'Organizador não autenticado ou sessão inválida.', code: 'UNAUTHORIZED' });
    }

    const pixKey = adminRecord.pixKey || (adminRecord.rawAdmin as any)?.pixKey || '';
    return res.json({
      success: true,
      adminId: adminRecord.id,
      pixKey,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao consultar chave Pix.', details: err?.message || String(err) });
  }
});

/**
 * Atualiza e persiste a chave Pix exclusiva do organizador no PostgreSQL
 */
router.post(['/campeonato-admins/me/pix-key', '/campeonato-admins/pix-key'], async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Banco de dados não disponível.', code: 'DB_UNAVAILABLE' });
    }

    const token = extractRequestToken(req);
    const { pixKey } = req.body || {};
    const cleanPixKey = typeof pixKey === 'string' ? pixKey.trim() : '';

    let adminRecord: any = null;
    if (token) {
      const directMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.token, token)).limit(1);
      if (directMatches.length > 0) {
        adminRecord = directMatches[0];
      } else if (token.startsWith('token-campadmin-')) {
        const parts = token.replace('token-campadmin-', '').split('-');
        const id = parts[0];
        if (id) {
          const idMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
          if (idMatches.length > 0 && idMatches[0].token && idMatches[0].token === token) {
            adminRecord = idMatches[0];
          }
        }
      }
    }

    if (!adminRecord) {
      return res.status(401).json({ error: 'Organizador não autenticado ou sessão inválida.', code: 'UNAUTHORIZED' });
    }

    const existingRaw = (adminRecord.rawAdmin as any) || {};
    const updatedRaw = { ...existingRaw, pixKey: cleanPixKey };

    await db.update(schema.campeonatoAdmins)
      .set({
        pixKey: cleanPixKey,
        rawAdmin: updatedRaw,
        updatedAt: new Date(),
      })
      .where(eq(schema.campeonatoAdmins.id, adminRecord.id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: adminRecord.id,
      adminNome: adminRecord.nome,
      acao: 'ATUALIZAR_PIX_KEY',
      alvoTipo: 'admin',
      alvoId: adminRecord.id,
      detalhe: `Chave Pix atualizada para: ${cleanPixKey ? cleanPixKey : '(vazia)'}`,
      ip,
      userAgent,
    });

    return res.json({
      success: true,
      adminId: adminRecord.id,
      pixKey: cleanPixKey,
      message: 'Chave Pix atualizada com sucesso no servidor.',
    });
  } catch (err: any) {
    console.error('[pix-key] Erro ao salvar chave Pix do organizador:', err);
    return res.status(500).json({ error: 'Erro ao salvar chave Pix.', details: err?.message || String(err) });
  }
});

// =========================================================================
// 2. ENDPOINTS DO PAINEL DO ADMINISTRADOR GERAL (YURI CRUZ / ADMIN MASTER)
// =========================================================================

/**
 * Lista todos os administradores de campeonatos com métricas consolidadas
 */
router.get('/campeonato-admins/list', requireAdmin, async (_req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Banco de dados não disponível.', code: 'DB_UNAVAILABLE' });
    }

    const admins = await db.select().from(schema.campeonatoAdmins).orderBy(desc(schema.campeonatoAdmins.createdAt));
    const allChamps = await db.select().from(schema.campeonatos);
    const allInscricoes = await db.select().from(schema.campeonatoInscricoes);

    const enriched = admins.map((adm) => {
      // Campeonatos pertencentes a este organizador
      const myChamps = allChamps.filter((c) => {
        const ownerId = c.campeonatoAdminId || (c.rawCampeonato as any)?.campeonatoAdminId;
        return ownerId && String(ownerId) === String(adm.id);
      });
      const myChampIds = new Set(myChamps.map((c) => String(c.id)));

      // Inscrições nesses campeonatos
      const myInscricoes = allInscricoes.filter((ins) => ins.campeonatoId && myChampIds.has(String(ins.campeonatoId)));
      const pagas = myInscricoes.filter((i) => {
        const status = String(i.statusPagamento || (i.rawInscricao as any)?.status || '').toLowerCase();
        return status === 'pago' || status === 'confirmado' || status === 'aprovado';
      });

      return {
        id: adm.id,
        nome: adm.nome,
        cpf: adm.cpf,
        email: adm.email,
        telefone: adm.telefone,
        dataNascimento: adm.dataNascimento,
        projetoNome: adm.projetoNome,
        status: adm.status,
        limiteCampeonatos: adm.limiteCampeonatos ?? 1,
        motivoRejeicao: adm.motivoRejeicao,
        motivoBloqueio: adm.motivoBloqueio,
        resetStatus: adm.resetStatus,
        resetSolicitadoEm: adm.resetSolicitadoEm,
        temNovaSenhaPendente: !!adm.senhaHashPendente || adm.resetStatus === 'aguardando_aprovacao',
        aprovadoPor: adm.aprovadoPor,
        aprovadoEm: adm.aprovadoEm,
        createdAt: adm.createdAt,
        totalCampeonatos: myChamps.length,
        totalInscricoes: myInscricoes.length,
        totalInscricoesPagas: pagas.length,
        pixKey: adm.pixKey || (adm.rawAdmin as any)?.pixKey || '',
      };
    });

    return res.json({ success: true, admins: enriched });
  } catch (err: any) {
    console.error('[ListCampeonatoAdmins] Erro:', err);
    return res.status(500).json({ error: 'Erro ao listar administradores de campeonatos.', details: err?.message || String(err) });
  }
});

/**
 * Aprovar Administrador de Campeonato
 */
router.post('/campeonato-admins/:id/approve', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { limiteCampeonatos } = req.body || {};
    const limit = Number.isInteger(Number(limiteCampeonatos)) && Number(limiteCampeonatos) >= 0 ? Number(limiteCampeonatos) : 1;

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const current = matches[0];
    await db.update(schema.campeonatoAdmins).set({
      status: 'aprovado',
      limiteCampeonatos: limit,
      motivoRejeicao: null,
      motivoBloqueio: null,
      aprovadoPor: (req as any).user?.name || 'Administrador Geral',
      aprovadoEm: new Date(),
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'ORGANIZADOR_APROVADO',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Organizador ${current.nome} aprovado com limite de ${limit} campeonato(s) por ${(req as any).user?.name || 'Admin'}.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, message: `Organizador ${current.nome} aprovado com sucesso!`, status: 'aprovado', limiteCampeonatos: limit });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao aprovar organizador.', details: err?.message || String(err) });
  }
});

/**
 * Rejeitar Administrador de Campeonato
 */
router.post('/campeonato-admins/:id/reject', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body || {};

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const current = matches[0];
    await db.update(schema.campeonatoAdmins).set({
      status: 'rejeitado',
      motivoRejeicao: motivo ? String(motivo).trim() : 'Cadastro recusado pela administração.',
      token: null,
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'ORGANIZADOR_REJEITADO',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Organizador ${current.nome} rejeitado. Motivo: ${motivo || 'Sem justificativa adicional'}.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, message: `Organizador ${current.nome} rejeitado com sucesso.`, status: 'rejeitado' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao rejeitar organizador.', details: err?.message || String(err) });
  }
});

/**
 * Bloquear Administrador de Campeonato
 */
router.post('/campeonato-admins/:id/block', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body || {};

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const current = matches[0];
    await db.update(schema.campeonatoAdmins).set({
      status: 'bloqueado',
      motivoBloqueio: motivo ? String(motivo).trim() : 'Conta bloqueada administrativamente.',
      token: null, // Invalida qualquer sessão ativa
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'ORGANIZADOR_BLOQUEADO',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Conta de ${current.nome} bloqueada. Motivo: ${motivo || 'Administrativo'}.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, message: `Organizador ${current.nome} bloqueado com sucesso.`, status: 'bloqueado' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao bloquear organizador.', details: err?.message || String(err) });
  }
});

/**
 * Desbloquear Administrador de Campeonato
 */
router.post('/campeonato-admins/:id/unblock', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const current = matches[0];
    await db.update(schema.campeonatoAdmins).set({
      status: 'aprovado',
      motivoBloqueio: null,
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'ORGANIZADOR_DESBLOQUEADO',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Conta de ${current.nome} desbloqueada e reativada.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, message: `Organizador ${current.nome} desbloqueado com sucesso!`, status: 'aprovado' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao desbloquear organizador.', details: err?.message || String(err) });
  }
});

/**
 * Atualizar Limite de Campeonatos
 * (Nota arquitetural: reduzir o limite NUNCA apaga campeonatos já criados)
 */
router.post('/campeonato-admins/:id/update-limit', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { limiteCampeonatos } = req.body || {};

    const limit = Number(limiteCampeonatos);
    if (!Number.isInteger(limit) || limit < 0) {
      return res.status(400).json({ error: 'Limite de campeonatos deve ser um número inteiro maior ou igual a zero.' });
    }

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const current = matches[0];
    await db.update(schema.campeonatoAdmins).set({
      limiteCampeonatos: limit,
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'LIMITE_CAMPEONATOS_ALTERADO',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Limite de campeonatos alterado de ${current.limiteCampeonatos} para ${limit} para ${current.nome}.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, message: `Limite de campeonatos atualizado para ${limit}.`, limiteCampeonatos: limit });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao atualizar limite.', details: err?.message || String(err) });
  }
});

/**
 * Redefinir Senha pelo Admin Geral
 */
router.post('/campeonato-admins/:id/admin-reset-password', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { novaSenha } = req.body || {};
    const password = String(novaSenha || '').trim();

    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve possuir no mínimo 6 caracteres.' });
    }

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const current = matches[0];
    const { hash, salt } = hashAdminPassword(password);

    await db.update(schema.campeonatoAdmins).set({
      senhaHash: hash,
      senhaSalt: salt,
      resetStatus: 'concluido',
      resetToken: null,
      resetTokenExpiresAt: null,
      token: null,
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'SENHA_REDEFINIDA_ADMIN_GERAL',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Senha do organizador ${current.nome} foi redefinida pelo Administrador Geral.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, message: `Senha do organizador ${current.nome} redefinida com sucesso!` });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao redefinir senha.', details: err?.message || String(err) });
  }
});

/**
 * Aprovar Solicitação de Redefinição de Senha de Organizador (Admin Geral)
 */
router.post('/campeonato-admins/:id/approve-password-reset', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Organizador não encontrado.' });
    }

    const current = matches[0];
    if (!current.senhaHashPendente && current.resetStatus !== 'aguardando_aprovacao') {
      return res.status(400).json({
        error: 'Este organizador não possui solicitação de redefinição de senha aguardando aprovação.',
        code: 'NO_PENDING_RESET',
      });
    }

    // Aplica a nova senha, limpa campos pendentes e invalida sessões antigas (token = null)
    await db.update(schema.campeonatoAdmins).set({
      senhaHash: current.senhaHashPendente,
      senhaSalt: current.senhaSaltPendente || null,
      senhaHashPendente: null,
      senhaSaltPendente: null,
      resetStatus: 'concluido',
      resetToken: null,
      resetTokenExpiresAt: null,
      token: null, // Invalida todas as sessões anteriores ativas
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'RESET_SENHA_APROVADO_ADMIN_GERAL',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Solicitação de redefinição de senha de ${current.nome} aprovada pelo Administrador Geral. Nova senha ativada e sessões anteriores encerradas.`,
      ip,
      userAgent,
    });

    return res.json({
      success: true,
      message: `Redefinição de senha de ${current.nome} aprovada com sucesso! A nova credencial está ativa e sessões antigas foram invalidadas.`,
    });
  } catch (err: any) {
    console.error('[ApprovePasswordReset] Erro:', err);
    return res.status(500).json({ error: 'Erro ao aprovar redefinição de senha.', details: err?.message || String(err) });
  }
});

/**
 * Recusar Solicitação de Redefinição de Senha de Organizador (Admin Geral)
 */
router.post('/campeonato-admins/:id/reject-password-reset', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body || {};

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Organizador não encontrado.' });
    }

    const current = matches[0];
    if (current.resetStatus !== 'aguardando_aprovacao' && !current.senhaHashPendente) {
      return res.status(400).json({
        error: 'Este organizador não possui solicitação de redefinição aguardando aprovação.',
        code: 'NO_PENDING_RESET',
      });
    }

    // Limpa a proposta pendente e mantém a senha anterior inalterada
    await db.update(schema.campeonatoAdmins).set({
      senhaHashPendente: null,
      senhaSaltPendente: null,
      resetStatus: 'rejeitado',
      resetToken: null,
      resetTokenExpiresAt: null,
      updatedAt: new Date(),
    }).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'RESET_SENHA_REJEITADO_ADMIN_GERAL',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Solicitação de redefinição de senha de ${current.nome} recusada pelo Administrador Geral.${motivo ? ` Motivo: ${motivo}` : ''} Senha anterior mantida.`,
      ip,
      userAgent,
    });

    return res.json({
      success: true,
      message: `Solicitação de redefinição de senha de ${current.nome} foi recusada. A senha anterior continua ativa.`,
    });
  } catch (err: any) {
    console.error('[RejectPasswordReset] Erro:', err);
    return res.status(500).json({ error: 'Erro ao recusar redefinição de senha.', details: err?.message || String(err) });
  }
});

/**
 * Logout do Organizador: Invalida o token no banco de dados imediatamente
 */
router.post('/campeonato-admins/logout', async (req: Request, res: Response) => {
  try {
    const token = extractRequestToken(req);
    if (token) {
      await db.update(schema.campeonatoAdmins)
        .set({ token: null, updatedAt: new Date() })
        .where(eq(schema.campeonatoAdmins.token, token));
    }
    return res.json({ success: true, message: 'Sessão encerrada com sucesso no servidor.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao encerrar sessão.', details: err?.message || String(err) });
  }
});

/**
 * Editar dados cadastrais do Administrador Terceiro
 */
router.post('/campeonato-admins/:id/edit', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { nome, email, telefone, dataNascimento, projetoNome, limiteCampeonatos } = req.body || {};

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const current = matches[0];
    const updatePayload: any = { updatedAt: new Date() };

    if (nome && typeof nome === 'string') updatePayload.nome = nome.trim().toUpperCase();
    if (email && typeof email === 'string') updatePayload.email = email.trim().toLowerCase();
    if (telefone !== undefined) updatePayload.telefone = telefone ? String(telefone).trim() : null;
    if (dataNascimento !== undefined) updatePayload.dataNascimento = dataNascimento ? String(dataNascimento).trim() : null;
    if (projetoNome !== undefined) updatePayload.projetoNome = projetoNome ? String(projetoNome).trim() : null;
    if (limiteCampeonatos !== undefined && Number.isInteger(Number(limiteCampeonatos)) && Number(limiteCampeonatos) >= 0) {
      updatePayload.limiteCampeonatos = Number(limiteCampeonatos);
    }

    await db.update(schema.campeonatoAdmins).set(updatePayload).where(eq(schema.campeonatoAdmins.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: current.id,
      adminNome: current.nome,
      acao: 'DADOS_EDITADOS_ADMIN_GERAL',
      alvoTipo: 'admin',
      alvoId: current.id,
      detalhe: `Dados cadastrais de ${current.nome} foram atualizados pelo Administrador Geral.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, message: 'Dados do organizador atualizados com sucesso!' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao editar organizador.', details: err?.message || String(err) });
  }
});

/**
 * Detalhes 360 do Administrador Terceiro
 */
router.get('/campeonato-admins/:id/details', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const matches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, id)).limit(1);
    if (matches.length === 0) {
      return res.status(404).json({ error: 'Administrador não encontrado.' });
    }

    const admin = matches[0];
    const allChamps = await db.select().from(schema.campeonatos);
    const myChamps = allChamps.filter((c) => {
      const ownerId = c.campeonatoAdminId || (c.rawCampeonato as any)?.campeonatoAdminId;
      return ownerId && String(ownerId) === String(admin.id);
    });

    const myChampIds = new Set(myChamps.map((c) => String(c.id)));
    const allInscricoes = await db.select().from(schema.campeonatoInscricoes);
    const myInscricoes = allInscricoes.filter((ins) => ins.campeonatoId && myChampIds.has(String(ins.campeonatoId)));

    const logs = await db.select().from(schema.campeonatoAdminLogs).where(
      or(
        eq(schema.campeonatoAdminLogs.adminId, admin.id),
        eq(schema.campeonatoAdminLogs.alvoId, admin.id)
      )
    ).orderBy(desc(schema.campeonatoAdminLogs.createdAt)).limit(50);

    return res.json({
      success: true,
      admin: {
        id: admin.id,
        nome: admin.nome,
        cpf: admin.cpf,
        email: admin.email,
        telefone: admin.telefone,
        dataNascimento: admin.dataNascimento,
        projetoNome: admin.projetoNome,
        status: admin.status,
        limiteCampeonatos: admin.limiteCampeonatos ?? 1,
        motivoRejeicao: admin.motivoRejeicao,
        motivoBloqueio: admin.motivoBloqueio,
        resetStatus: admin.resetStatus,
        aprovadoPor: admin.aprovadoPor,
        aprovadoEm: admin.aprovadoEm,
        createdAt: admin.createdAt,
      },
      campeonatos: myChamps.map((c) => (c.rawCampeonato as any) || c),
      inscricoes: myInscricoes.map((i) => (i.rawInscricao as any) || i),
      logs,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao carregar detalhes.', details: err?.message || String(err) });
  }
});

/**
 * Consulta de Logs de Auditoria do Ecossistema
 */
router.get('/campeonato-admins/logs', requireAdmin, async (req: Request, res: Response) => {
  try {
    const logs = await db.select().from(schema.campeonatoAdminLogs).orderBy(desc(schema.campeonatoAdminLogs.createdAt)).limit(100);
    return res.json({ success: true, logs });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao buscar logs.', details: err?.message || String(err) });
  }
});

// =========================================================================
// 3. ROTAS DE GESTÃO DE CUPONS E MODALIDADES POR ORGANIZADOR/CAMPEONATO
// =========================================================================

/**
 * Listagem de Cupons (com isolamento por organizador)
 */
router.get('/campeonatos/cupons', async (req: Request, res: Response) => {
  try {
    const { campeonatoId, code } = req.query || {};

    // 1. Busca por cupom público específico (no checkout da inscrição)
    if (code && typeof code === 'string') {
      const cleanCode = code.trim().toUpperCase();
      const allCupons = await db.select().from(schema.campeonatoCupons).where(eq(schema.campeonatoCupons.active, true));
      const found = allCupons.find((c) => {
        if (c.code.toUpperCase() !== cleanCode) return false;
        // Se o cupom tiver campeonatoId específico, deve bater com o campeonato do checkout
        if (c.campeonatoId && campeonatoId && String(c.campeonatoId) !== String(campeonatoId)) return false;
        return true;
      });

      if (!found) {
        return res.status(404).json({ error: 'Cupom inválido ou inexistente para este campeonato.', code: 'COUPON_NOT_FOUND' });
      }
      return res.json({ success: true, cupom: found });
    }

    // 2. Identificação robusta de permissão/escopo
    const auth = await resolveRequestAuth(req);

    if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
      const list = await db.select().from(schema.campeonatoCupons).where(eq(schema.campeonatoCupons.campeonatoAdminId, auth.campeonatoAdminId));
      return res.json({ success: true, cupons: list });
    }

    if (auth.isGeneralAdmin) {
      const list = await db.select().from(schema.campeonatoCupons);
      return res.json({ success: true, cupons: list });
    }

    // Fallback: cupons ativos gerais
    const list = await db.select().from(schema.campeonatoCupons).where(eq(schema.campeonatoCupons.active, true));
    return res.json({ success: true, cupons: list });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao buscar cupons.', details: err?.message || String(err) });
  }
});

/**
 * Salvar/Criar Cupom (com validação estrita de propriedade)
 */
router.post('/campeonatos/cupons/save', requireCampeonatoAdminOrGeneralAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const { id, code, discount, active, campeonatoId } = req.body?.cupom || req.body || {};
    if (!code || discount === undefined) {
      return res.status(400).json({ error: 'Código e percentual de desconto são obrigatórios.' });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const cleanDiscount = Math.min(100, Math.max(1, Number(discount) || 10));
    const cupomId = id ? String(id) : `cupom_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const targetChampId = campeonatoId ? String(campeonatoId) : null;

    // Se for organizador terceiro, verifica se o campeonato pertence a ele
    if (!req.isGeneralAdmin) {
      if (targetChampId) {
        const ownership = await assertChampionshipOwnership(targetChampId, req.campeonatoAdminId, false);
        if (!ownership.allowed) {
          return res.status(403).json({ error: 'Você não pode criar cupons para campeonatos de outros organizadores.', code: 'FORBIDDEN' });
        }
      }
    }

    const adminOwnerId = req.isGeneralAdmin ? (req.body?.campeonatoAdminId || null) : req.campeonatoAdminId;

    const values = {
      id: cupomId,
      campeonatoAdminId: adminOwnerId,
      campeonatoId: targetChampId,
      code: cleanCode,
      discount: cleanDiscount,
      active: active !== false,
      rawCupom: { id: cupomId, code: cleanCode, discount: cleanDiscount, active: active !== false, campeonatoId: targetChampId },
      updatedAt: new Date(),
    };

    const saved = await db.insert(schema.campeonatoCupons).values(values).onConflictDoUpdate({
      target: schema.campeonatoCupons.id,
      set: values,
    }).returning();

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: req.campeonatoAdminId || 'admin_geral',
      adminNome: req.campeonatoAdmin?.nome || 'Admin Geral',
      acao: 'CUPOM_SALVO',
      alvoTipo: 'cupom',
      alvoId: cupomId,
      detalhe: `Cupom '${cleanCode}' (${cleanDiscount}%) criado/atualizado.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, cupom: saved[0] });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao salvar cupom.', details: err?.message || String(err) });
  }
});

/**
 * Excluir Cupom
 */
router.delete('/campeonatos/cupons/:id', requireCampeonatoAdminOrGeneralAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'ID do cupom é obrigatório.' });

    const matches = await db.select().from(schema.campeonatoCupons).where(eq(schema.campeonatoCupons.id, id)).limit(1);
    if (matches.length === 0) return res.status(404).json({ error: 'Cupom não encontrado.' });

    const cupom = matches[0];
    if (!req.isGeneralAdmin) {
      if (cupom.campeonatoAdminId && String(cupom.campeonatoAdminId) !== String(req.campeonatoAdminId)) {
        return res.status(403).json({ error: 'Você não tem permissão para excluir cupons de outro organizador.', code: 'FORBIDDEN' });
      }
    }

    await db.delete(schema.campeonatoCupons).where(eq(schema.campeonatoCupons.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: req.campeonatoAdminId || 'admin_geral',
      adminNome: req.campeonatoAdmin?.nome || 'Admin Geral',
      acao: 'CUPOM_EXCLUIDO',
      alvoTipo: 'cupom',
      alvoId: id,
      detalhe: `Cupom '${cupom.code}' excluído.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, deletedId: id });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao excluir cupom.', details: err?.message || String(err) });
  }
});

/**
 * Listagem de Modalidades (com isolamento por organizador)
 */
router.get('/campeonatos/modalidades', async (req: Request, res: Response) => {
  try {
    const auth = await resolveRequestAuth(req);

    if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
      const list = await db.select().from(schema.campeonatoModalidades).where(eq(schema.campeonatoModalidades.campeonatoAdminId, auth.campeonatoAdminId));
      if (list.length > 0) return res.json({ success: true, modalidades: list });
      return res.json({
        success: true,
        modalidades: [
          { id: '1', nome: 'Gi', ativa: true, campeonatoAdminId: auth.campeonatoAdminId },
          { id: '2', nome: 'No-Gi', ativa: true, campeonatoAdminId: auth.campeonatoAdminId },
        ],
      });
    }

    if (auth.isGeneralAdmin) {
      const list = await db.select().from(schema.campeonatoModalidades);
      if (list.length > 0) return res.json({ success: true, modalidades: list });
    }

    // Modalidades padrão públicas
    const list = await db.select().from(schema.campeonatoModalidades);
    if (list.length === 0) {
      return res.json({
        success: true,
        modalidades: [
          { id: '1', nome: 'Gi', ativa: true },
          { id: '2', nome: 'No-Gi', ativa: true },
        ],
      });
    }

    return res.json({ success: true, modalidades: list });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao buscar modalidades.', details: err?.message || String(err) });
  }
});

/**
 * Salvar Modalidade
 */
router.post('/campeonatos/modalidades/save', requireCampeonatoAdminOrGeneralAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const { id, nome, ativa, campeonatoId } = req.body?.modalidade || req.body || {};
    if (!nome) return res.status(400).json({ error: 'Nome da modalidade é obrigatório.' });

    const modId = id ? String(id) : `mod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const cleanNome = String(nome).trim();
    const targetChampId = campeonatoId ? String(campeonatoId) : null;

    if (!req.isGeneralAdmin && targetChampId) {
      const ownership = await assertChampionshipOwnership(targetChampId, req.campeonatoAdminId, false);
      if (!ownership.allowed) {
        return res.status(403).json({ error: 'Você não pode criar modalidades para campeonatos de outros organizadores.', code: 'FORBIDDEN' });
      }
    }

    const adminOwnerId = req.isGeneralAdmin ? (req.body?.campeonatoAdminId || null) : req.campeonatoAdminId;

    const values = {
      id: modId,
      campeonatoAdminId: adminOwnerId,
      campeonatoId: targetChampId,
      nome: cleanNome,
      ativa: ativa !== false,
      rawModalidade: { id: modId, nome: cleanNome, ativa: ativa !== false, campeonatoId: targetChampId },
      updatedAt: new Date(),
    };

    const saved = await db.insert(schema.campeonatoModalidades).values(values).onConflictDoUpdate({
      target: schema.campeonatoModalidades.id,
      set: values,
    }).returning();

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: req.campeonatoAdminId || 'admin_geral',
      adminNome: req.campeonatoAdmin?.nome || 'Admin Geral',
      acao: 'MODALIDADE_SALVA',
      alvoTipo: 'modalidade',
      alvoId: modId,
      detalhe: `Modalidade '${cleanNome}' salva com sucesso.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, modalidade: saved[0] });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao salvar modalidade.', details: err?.message || String(err) });
  }
});

/**
 * Excluir Modalidade
 */
router.delete('/campeonatos/modalidades/:id', requireCampeonatoAdminOrGeneralAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'ID da modalidade é obrigatório.' });

    const matches = await db.select().from(schema.campeonatoModalidades).where(eq(schema.campeonatoModalidades.id, id)).limit(1);
    if (matches.length === 0) return res.status(404).json({ error: 'Modalidade não encontrada.' });

    const mod = matches[0];
    if (!req.isGeneralAdmin) {
      if (mod.campeonatoAdminId && String(mod.campeonatoAdminId) !== String(req.campeonatoAdminId)) {
        return res.status(403).json({ error: 'Você não tem permissão para excluir modalidades de outro organizador.', code: 'FORBIDDEN' });
      }
    }

    await db.delete(schema.campeonatoModalidades).where(eq(schema.campeonatoModalidades.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: req.campeonatoAdminId || 'admin_geral',
      adminNome: req.campeonatoAdmin?.nome || 'Admin Geral',
      acao: 'MODALIDADE_EXCLUIDA',
      alvoTipo: 'modalidade',
      alvoId: id,
      detalhe: `Modalidade '${mod.nome}' excluída.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, deletedId: id });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao excluir modalidade.', details: err?.message || String(err) });
  }
});

/**
 * 7. AUDITORIA CENTRAL DE ISOLAMENTO DE CAMPEONATOS (Exclusivo Administrador Geral)
 */
router.get('/campeonato-admins/isolation-audit', requireAdmin, async (req: Request, res: Response) => {
  try {
    const [championships, organizers, inscricoes] = await Promise.all([
      db.select().from(schema.campeonatos),
      db.select().from(schema.campeonatoAdmins),
      db.select().from(schema.campeonatoInscricoes),
    ]);

    const audit = auditChampionshipIsolation(championships, organizers, inscricoes);

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: 'admin_geral',
      adminNome: 'Admin Geral Yuri Cruz',
      acao: 'AUDITORIA_ISOLAMENTO_EXECUTADA',
      alvoTipo: 'auditoria',
      alvoId: 'global',
      detalhe: audit.resumo,
      ip,
      userAgent,
    });

    return res.json({ success: true, audit });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao executar auditoria de isolamento.', details: err?.message || String(err) });
  }
});

/**
 * 8. REPARO DETERMINÍSTICO SEGURO DE INCONSISTÊNCIAS DE ISOLAMENTO (Exclusivo Administrador Geral)
 */
router.post('/campeonato-admins/isolation-audit/repair', requireAdmin, async (req: Request, res: Response) => {
  try {
    const [championships, organizers] = await Promise.all([
      db.select().from(schema.campeonatos),
      db.select().from(schema.campeonatoAdmins),
    ]);

    const repairResult = computeDeterministicRepairs(championships, organizers);
    const { ip, userAgent } = extractClientNetwork(req);

    // Aplica cada correção determinística no banco
    for (const item of repairResult.correcoes) {
      const champRow = championships.find((c) => String(c.id) === String(item.champId));
      if (!champRow) continue;

      const raw = (champRow.rawCampeonato as any) || {};
      const updatedRaw = { ...raw };

      let updatedNome = champRow.nome;
      let updatedOwner = champRow.campeonatoAdminId;
      let updatedCriadoGeral = champRow.criadoPorAdminGeral;

      for (const [key, change] of Object.entries(item.alteracoes)) {
        if (key === 'nome') updatedNome = change.depois;
        if (key === 'campeonatoAdminId') updatedOwner = change.depois;
        if (key === 'criadoPorAdminGeral') updatedCriadoGeral = change.depois;
        if (key.startsWith('rawCampeonato.')) {
          const subKey = key.replace('rawCampeonato.', '');
          updatedRaw[subKey] = change.depois;
        }
      }

      await db.update(schema.campeonatos)
        .set({
          nome: updatedNome,
          campeonatoAdminId: updatedOwner,
          criadoPorAdminGeral: updatedCriadoGeral,
          rawCampeonato: updatedRaw,
        })
        .where(eq(schema.campeonatos.id, item.champId));

      await logCampeonatoAdminAction({
        adminId: 'admin_geral',
        adminNome: 'Admin Geral Yuri Cruz',
        acao: 'ISOLAMENTO_CORRECAO_EXECUTADA',
        alvoTipo: 'campeonato',
        alvoId: item.champId,
        detalhe: `${item.descricao} Alterações: ${JSON.stringify(item.alteracoes)}`,
        ip,
        userAgent,
      });
    }

    // Registra auditoria para itens bloqueados
    for (const b of repairResult.bloqueados) {
      await logCampeonatoAdminAction({
        adminId: 'admin_geral',
        adminNome: 'Admin Geral Yuri Cruz',
        acao: 'ISOLAMENTO_CORRECAO_BLOQUEADA',
        alvoTipo: 'campeonato',
        alvoId: b.champId,
        detalhe: `Correção automática bloqueada: ${b.motivo}`,
        ip,
        userAgent,
      });
    }

    return res.json({ success: true, repair: repairResult });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao executar reparo de isolamento.', details: err?.message || String(err) });
  }
});

export default router;
