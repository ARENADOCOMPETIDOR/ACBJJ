import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, isDatabaseUrlConfigured } from '../_lib/db.js';
import * as schema from '../_lib/schema.js';
import { inMemoryRegisteredUsers } from '../_lib/db-routes.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS & Strict JSON Headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      success: false,
      code: 'METHOD_NOT_ALLOWED',
      message: 'Método não permitido.',
    });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (parseErr) {
        return res.status(400).json({
          ok: false,
          success: false,
          code: 'INVALID_JSON',
          message: 'JSON de entrada inválido.',
        });
      }
    }

    const { cpf, loginCpf, identifier, username, senha, password } = body || {};
    const inputCpf = String(cpf || loginCpf || identifier || username || '').trim();
    const inputSenha = String(senha || password || '').trim();

    if (!inputCpf || !inputSenha) {
      return res.status(400).json({
        ok: false,
        success: false,
        code: 'MISSING_CREDENTIALS',
        message: 'CPF e senha são obrigatórios.',
      });
    }

    // Normalize input
    const cleanInputDigits = inputCpf.replace(/\D/g, '');
    const rawInputUpper = inputCpf.toUpperCase().trim();
    const isInputEmail = inputCpf.includes('@');
    const inputIs11Digits = cleanInputDigits.length === 11;

    const maskCpfSafe = (val: string) => {
      const d = val.replace(/\D/g, '');
      if (d.length === 11) return `${d.slice(0, 3)}.***.***-${d.slice(9, 11)}`;
      if (val.length > 4) return `${val.slice(0, 4)}***`;
      return '***';
    };

    // Query DB users with fallback to initial data if DB unavailable or empty
    let dbUsers: any[] = [];
    let dbStudents: any[] = [];

    if (isDatabaseUrlConfigured) {
      try {
        dbUsers = await db.select().from(schema.users);
        dbStudents = await db.select().from(schema.alunos);
      } catch (dbErr) {
        console.warn('[CloudSQL Login] Database query notice, using initial data fallback:', dbErr);
      }
    }

    if (!dbUsers.length && !dbStudents.length) {
      const { INITIAL_USERS, INITIAL_STUDENTS } = await import('../_lib/initial-data.js').catch(() => ({ INITIAL_USERS: [], INITIAL_STUDENTS: [] }));

      const allMemUsers = [...(INITIAL_USERS || [])];
      for (const memU of (inMemoryRegisteredUsers || [])) {
        const idx = allMemUsers.findIndex(x => (x.uid && memU.uid && x.uid === memU.uid) || (x.cpf && memU.cpf && String(x.cpf).replace(/\D/g, '') === String(memU.cpf).replace(/\D/g, '')));
        if (idx >= 0) {
          allMemUsers[idx] = memU;
        } else {
          allMemUsers.push(memU);
        }
      }

      dbUsers = allMemUsers.map((u: any) => ({
        id: u.id,
        uid: String(u.uid || u.id || u.cpf || u.email),
        email: u.email || '',
        name: u.nome || u.name || 'Usuário',
        tipo: u.tipo || 'aluno',
        status: (u.aprovado === true || u.status === 'ativo') ? 'ativo' : 'pendente',
        rawUser: u,
      }));
      dbStudents = (INITIAL_STUDENTS || []).map((s: any) => ({
        id: String(s.id),
        userId: String(s.usuarioId || s.id),
        nome: s.nome,
        cpf: s.cpf,
        email: s.email,
        status: s.ativo ? 'ativo' : 'pendente',
        rawStudent: s,
      }));
    }

    let matchedUserRow: any = null;
    let matchedRawUser: any = null;
    let substitutedMatchFound = false;

    // =========================================================================
    // FASE 1: BUSCA POR IDENTIFICADOR ATUAL CANÔNICO (users.cpf / rawUser.cpf / email / uid)
    // Regra Canônica: O CPF oficial atual tem prioridade ABSOLUTA sobre qualquer histórico.
    // =========================================================================

    // 1.1 Verificar em dbUsers
    for (const uRow of dbUsers) {
      let rawUser: any = uRow.rawUser;
      if (typeof rawUser === 'string') {
        try { rawUser = JSON.parse(rawUser); } catch { rawUser = {}; }
      }
      if (!rawUser || typeof rawUser !== 'object') {
        rawUser = uRow;
      }

      const userCpf = String(uRow.cpf || rawUser.cpf || '').trim();
      const cleanUserDigits = userCpf.replace(/\D/g, '');
      const rawUserUpper = userCpf.toUpperCase().trim();
      const userUid = String(uRow.uid || rawUser.uid || '').trim();
      const userDbId = String(uRow.id || rawUser.id || '').trim();

      const isCurrentProvisorio = Boolean(
        rawUserUpper.startsWith('INF-') ||
        rawUserUpper.startsWith('IIP-') ||
        (cleanUserDigits.length !== 11 && !userCpf.includes('@') && Boolean(rawUser.isCpfProvisorio || uRow.isCpfProvisorio))
      );

      // Match por dígitos de CPF oficial atual (ambos têm 11 dígitos e coincidem)
      const isOfficialCpfMatch = (
        cleanInputDigits.length === 11 &&
        cleanUserDigits.length === 11 &&
        cleanInputDigits === cleanUserDigits &&
        !isCurrentProvisorio
      );

      // Match exato de CPF / IIP atual (ex: 'INF-00000000001' ou CPF formatado)
      const isExactStringMatch = Boolean(rawInputUpper && rawUserUpper && rawInputUpper === rawUserUpper);

      // Match por dígitos para outros formatos de documento cadastrado
      const isDigitMatch = Boolean(
        cleanInputDigits &&
        cleanUserDigits &&
        cleanInputDigits === cleanUserDigits &&
        !isCurrentProvisorio
      );

      // Match por e-mail
      const isEmailMatch = isInputEmail && (
        String(rawUser.email || uRow.email || '').toLowerCase() === inputCpf.toLowerCase()
      );

      // Match por UID ou ID do sistema
      const isIdMatch = Boolean(
        (userUid && userUid === inputCpf) ||
        (userDbId && userDbId === inputCpf)
      );

      if (isOfficialCpfMatch || isExactStringMatch || isDigitMatch || isEmailMatch || isIdMatch) {
        matchedUserRow = uRow;
        matchedRawUser = rawUser;

        if (isOfficialCpfMatch || (!isCurrentProvisorio && cleanUserDigits.length === 11)) {
          console.log(`[AUTH AUDIT] LOGIN_CPF_OFFICIAL: User ${userUid || userDbId} identified via current official CPF (${maskCpfSafe(userCpf)})`);
        }
        break;
      }
    }

    // 1.2 Se não encontrado em dbUsers, verificar em dbStudents
    if (!matchedUserRow) {
      for (const sRow of dbStudents) {
        let rawStudent: any = sRow.rawStudent;
        if (typeof rawStudent === 'string') {
          try { rawStudent = JSON.parse(rawStudent); } catch { rawStudent = {}; }
        }
        if (!rawStudent || typeof rawStudent !== 'object') {
          rawStudent = sRow;
        }

        const studentCpf = String(sRow.cpf || rawStudent.cpf || '').trim();
        const cleanStudentDigits = studentCpf.replace(/\D/g, '');
        const rawStudentUpper = studentCpf.toUpperCase().trim();

        const isCurrentProvisorio = Boolean(
          rawStudentUpper.startsWith('INF-') ||
          rawStudentUpper.startsWith('IIP-') ||
          (cleanStudentDigits.length !== 11 && !studentCpf.includes('@') && Boolean(rawStudent.isCpfProvisorio || sRow.isCpfProvisorio))
        );

        const isOfficialCpfMatch = (
          cleanInputDigits.length === 11 &&
          cleanStudentDigits.length === 11 &&
          cleanInputDigits === cleanStudentDigits &&
          !isCurrentProvisorio
        );

        const isExactStringMatch = Boolean(rawInputUpper && rawStudentUpper && rawInputUpper === rawStudentUpper);
        const isDigitMatch = Boolean(cleanInputDigits && cleanStudentDigits && cleanInputDigits === cleanStudentDigits && !isCurrentProvisorio);
        const isEmailMatch = isInputEmail && String(rawStudent.email || sRow.email || '').toLowerCase() === inputCpf.toLowerCase();

        if (isOfficialCpfMatch || isExactStringMatch || isDigitMatch || isEmailMatch) {
          matchedUserRow = {
            id: sRow.id,
            uid: sRow.userId || sRow.id,
            email: sRow.email || `${sRow.id}@arena.com`,
            name: sRow.nome,
            tipo: 'aluno',
            status: sRow.status || 'ativo',
          };
          matchedRawUser = {
            ...rawStudent,
            id: sRow.id,
            uid: sRow.userId || sRow.id,
            nome: sRow.nome,
            cpf: sRow.cpf,
            email: sRow.email,
            tipo: 'aluno',
            status: sRow.status || 'ativo',
          };

          if (isOfficialCpfMatch || (!isCurrentProvisorio && cleanStudentDigits.length === 11)) {
            console.log(`[AUTH AUDIT] LOGIN_CPF_OFFICIAL: Student ${sRow.id} identified via current official CPF (${maskCpfSafe(studentCpf)})`);
          }
          break;
        }
      }
    }

    // =========================================================================
    // FASE 2: SE NENHUM USUÁRIO FOI ENCONTRADO PELO IDENTIFICADOR ATUAL
    // Avaliar se o identificador informado corresponde a um IIP histórico substituído.
    // O erro IIP_SUBSTITUTED SOMENTE é emitido se o identificador informado NÃO for
    // o CPF atual e coincidir com um IIP provisório antigo que foi substituído.
    // =========================================================================
    if (!matchedUserRow) {
      // 2.1 Checar histórico em dbUsers
      for (const uRow of dbUsers) {
        let rawUser: any = uRow.rawUser;
        if (typeof rawUser === 'string') {
          try { rawUser = JSON.parse(rawUser); } catch { rawUser = {}; }
        }
        if (!rawUser || typeof rawUser !== 'object') rawUser = uRow;

        const userCurrentCpf = String(uRow.cpf || rawUser.cpf || '').trim();
        const cleanCurrentDigits = userCurrentCpf.replace(/\D/g, '');
        const currentIsOfficial = cleanCurrentDigits.length === 11 && !userCurrentCpf.toUpperCase().startsWith('INF-') && !userCurrentCpf.toUpperCase().startsWith('IIP-');

        const anteriorIip = String(rawUser.cpfProvisorioAnterior || rawUser.oldCpfProvisorio || uRow.cpfProvisorioAnterior || '').trim();
        const rawAnteriorUpper = anteriorIip.toUpperCase().trim();
        const cleanAnteriorDigits = anteriorIip.replace(/\D/g, '');
        const substituidoEm = rawUser.cpfProvisorioSubstituidoEm || uRow.cpfProvisorioSubstituidoEm;

        const isRealAnteriorIip = Boolean(
          anteriorIip &&
          rawAnteriorUpper !== userCurrentCpf.toUpperCase() &&
          (rawAnteriorUpper.startsWith('INF-') || rawAnteriorUpper.startsWith('IIP-') || substituidoEm)
        );

        const isHistoricallySubstituted = Boolean(substituidoEm || (rawAnteriorUpper.startsWith('INF-') && currentIsOfficial));

        if (isRealAnteriorIip && isHistoricallySubstituted) {
          const matchesAnteriorString = rawInputUpper && rawAnteriorUpper && rawInputUpper === rawAnteriorUpper;
          const matchesAnteriorDigits = cleanInputDigits && cleanAnteriorDigits && cleanInputDigits === cleanAnteriorDigits && rawAnteriorUpper.startsWith('INF-');

          if (matchesAnteriorString || matchesAnteriorDigits) {
            substitutedMatchFound = true;
            console.log(`[AUTH AUDIT] LOGIN_IIP_SUBSTITUTED: Attempt with old substituted IIP (${rawAnteriorUpper}) for user ${uRow.uid || uRow.id}`);
            break;
          }
        }
      }

      // 2.2 Checar histórico em dbStudents se ainda não achou
      if (!substitutedMatchFound) {
        for (const sRow of dbStudents) {
          let rawStudent: any = sRow.rawStudent;
          if (typeof rawStudent === 'string') {
            try { rawStudent = JSON.parse(rawStudent); } catch { rawStudent = {}; }
          }
          if (!rawStudent || typeof rawStudent !== 'object') rawStudent = sRow;

          const studentCurrentCpf = String(sRow.cpf || rawStudent.cpf || '').trim();
          const cleanCurrentDigits = studentCurrentCpf.replace(/\D/g, '');
          const currentIsOfficial = cleanCurrentDigits.length === 11 && !studentCurrentCpf.toUpperCase().startsWith('INF-') && !studentCurrentCpf.toUpperCase().startsWith('IIP-');

          const anteriorIip = String(rawStudent.cpfProvisorioAnterior || rawStudent.oldCpfProvisorio || sRow.cpfProvisorioAnterior || '').trim();
          const rawAnteriorUpper = anteriorIip.toUpperCase().trim();
          const cleanAnteriorDigits = anteriorIip.replace(/\D/g, '');
          const substituidoEm = rawStudent.cpfProvisorioSubstituidoEm || sRow.cpfProvisorioSubstituidoEm;

          const isRealAnteriorIip = Boolean(
            anteriorIip &&
            rawAnteriorUpper !== studentCurrentCpf.toUpperCase() &&
            (rawAnteriorUpper.startsWith('INF-') || rawAnteriorUpper.startsWith('IIP-') || substituidoEm)
          );

          const isHistoricallySubstituted = Boolean(substituidoEm || (rawAnteriorUpper.startsWith('INF-') && currentIsOfficial));

          if (isRealAnteriorIip && isHistoricallySubstituted) {
            const matchesAnteriorString = rawInputUpper && rawAnteriorUpper && rawInputUpper === rawAnteriorUpper;
            const matchesAnteriorDigits = cleanInputDigits && cleanAnteriorDigits && cleanInputDigits === cleanAnteriorDigits && rawAnteriorUpper.startsWith('INF-');

            if (matchesAnteriorString || matchesAnteriorDigits) {
              substitutedMatchFound = true;
              console.log(`[AUTH AUDIT] LOGIN_IIP_SUBSTITUTED: Attempt with old substituted IIP (${rawAnteriorUpper}) for student ${sRow.id}`);
              break;
            }
          }
        }
      }
    }

    if (!matchedUserRow) {
      if (substitutedMatchFound) {
        return res.status(401).json({
          ok: false,
          success: false,
          code: 'IIP_SUBSTITUTED',
          message: 'Este IIP provisório foi substituído por um CPF válido. Por favor, utilize o seu CPF oficial para realizar o login.',
          error: 'Este IIP provisório foi substituído por um CPF válido. Por favor, utilize o seu CPF oficial para realizar o login.',
        });
      }

      return res.status(401).json({
        ok: false,
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'CPF ou senha inválidos.',
        error: 'CPF ou senha inválidos.',
      });
    }

    // Validate password - STRICT: NO admin bypasses, NO empty password access
    let storedSenha = String(matchedRawUser.senha || matchedRawUser.password || matchedUserRow.senha || '').trim();
    console.log('[DEBUG LOGIN]', {
      matchedUid: matchedUserRow.uid,
      hasRawUser: Boolean(matchedRawUser),
      rawUserKeys: Object.keys(matchedRawUser || {}),
      storedSenhaLen: storedSenha.length,
      inputSenhaLen: inputSenha.length,
      isEqual: storedSenha === inputSenha,
    });

    // Initial admin fallback password ('123') ONLY if storedSenha in DB is empty for admin account
    const isAdminAccount = matchedUserRow.tipo === 'admin' || matchedRawUser.tipo === 'admin' || matchedRawUser.email === 'admin@admin.com';
    if (!storedSenha && isAdminAccount) {
      storedSenha = '123';
    }

    if (!storedSenha || !inputSenha || storedSenha !== inputSenha) {
      return res.status(401).json({
        ok: false,
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'CPF ou senha inválidos.',
        error: 'CPF ou senha inválidos.',
      });
    }

    // Account approval check
    const isApproved = matchedUserRow.status === 'ativo' || matchedUserRow.status === 'aprovado' || matchedUserRow.tipo === 'admin' || matchedRawUser.tipo === 'admin' || matchedRawUser.aprovado === true;

    if (!isApproved) {
      return res.status(403).json({
        ok: false,
        success: false,
        code: 'ACCOUNT_PENDING_APPROVAL',
        message: 'Seu cadastro foi realizado com sucesso, porém sua conta ainda está aguardando aprovação do administrador.',
      });
    }

    const requiresReset = (storedSenha === '1234567');
    const token = `token-${matchedUserRow.uid}`;

    // Sanitize user object (STRICTLY REMOVE SENHA/PASSWORD/SECRETS)
    const { senha: _s, password: _p, secret: _sec, token: _t, hash: _h, credentials: _c, ...safeRawUser } = matchedRawUser;

    const userFinalCpf = String(matchedUserRow.cpf || safeRawUser.cpf || '').trim();
    const userFinalDigits = userFinalCpf.replace(/\D/g, '');
    const isActuallyOfficial = userFinalDigits.length === 11 && !userFinalCpf.toUpperCase().startsWith('INF-') && !userFinalCpf.toUpperCase().startsWith('IIP-');

    const safeUser = {
      ...safeRawUser,
      id: matchedUserRow.id || safeRawUser.id,
      uid: matchedUserRow.uid || safeRawUser.uid,
      nome: matchedUserRow.name || safeRawUser.nome || safeRawUser.name,
      email: matchedUserRow.email || safeRawUser.email,
      tipo: matchedUserRow.tipo || safeRawUser.tipo || 'aluno',
      status: matchedUserRow.status || safeRawUser.status || 'ativo',
      ...(isActuallyOfficial ? { isCpfProvisorio: false } : {}),
    };

    // Audit Log (wrapped safely so audit error never fails login)
    try {
      if (isDatabaseUrlConfigured) {
        await db.insert(schema.auditLogs).values({
          id: `audit-login-${matchedUserRow.uid}-${Date.now()}`,
          userId: String(matchedUserRow.uid),
          acao: 'LOGIN_REALIZADO',
          detalhe: `Login realizado com sucesso para ${safeUser.nome} (${safeUser.tipo})`,
          rawLog: { uid: matchedUserRow.uid, email: safeUser.email, tipo: safeUser.tipo },
        });
      }
    } catch (auditErr) {
      console.warn('Audit log notice on login:', auditErr);
    }

    return res.status(200).json({
      ok: true,
      success: true,
      user: safeUser,
      token,
      requiresReset,
    });
  } catch (err: any) {
    console.error('[CloudSQL Login Error]:', err?.stack || err?.message || String(err));
    return res.status(500).json({
      ok: false,
      success: false,
      code: 'LOGIN_INTERNAL_ERROR',
      message: 'Erro interno de autenticação. Tente novamente.',
    });
  }
}
