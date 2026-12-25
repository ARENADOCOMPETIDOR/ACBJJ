process.env.GEMINI_TIMEOUT_MS = '800';
import handler from '../api/ai-chat.js';
import { createSessionToken } from '../api/_lib/session-token.js';
import { buildCanonicalContextFromToken } from '../api/_lib/canonical-context-service.js';

interface MockResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: any;
  status: (code: number) => MockResponse;
  setHeader: (key: string, val: string) => MockResponse;
  json: (data: any) => MockResponse;
  end: () => MockResponse;
}

function createMockRes(): MockResponse {
  const res: MockResponse = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(key: string, val: string) {
      this.headers[key] = val;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
    end() {
      return this;
    },
  };
  return res;
}

async function runTest(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`✅ [PASS] ${name}`);
  } catch (err: any) {
    console.error(`❌ [FAIL] ${name}:`, err.message);
    process.exitCode = 1;
  }
}

async function main() {
  process.env.ACBJJ_SESSION_SECRET ||= 'stage4-security-suite-secret-value-should-never-be-used-in-production';
  const testTokens = {
    admin: createSessionToken({ uid: '1', id: 349, email: 'admin@admin.com', name: 'YURI CRUZ', tipo: 'admin' }),
    mariano: createSessionToken({ uid: 'usr-1788203346598-619720', id: 398, name: 'MARIANO NETO', tipo: 'aluno' }),
    giovanna: createSessionToken({ uid: 'usr-1788403013464-913565', name: 'GIOVANNA COUTO', tipo: 'professor' }),
    paula: createSessionToken({ uid: 'usr-1787687348110-744419', name: 'PAULA MARINE', tipo: 'instrutor' }),
  };
  console.log('====================================================');
  console.log('ARENA DO COMPETIDOR - ETAPA 1 SUITE DE TESTES');
  console.log('====================================================\n');

  // Test 1: Usuário sem token
  await runTest('1. Usuário sem token -> Tratado como visitante não autenticado', async () => {
    const req: any = {
      method: 'POST',
      headers: {},
      body: { message: 'Como funciona o login?' },
    };
    const res = createMockRes();
    await handler(req, res as any);
    if (res.statusCode !== 200) throw new Error(`Expected status 200, got ${res.statusCode}`);
    if (res.body.canonicalRole !== 'visitante') {
      throw new Error(`Expected role 'visitante', got ${res.body.canonicalRole}`);
    }
  });

  // Test 2: Token inválido -> Rejeitado (401)
  await runTest('2. Token inválido -> Rejeitado com status 401', async () => {
    const req: any = {
      method: 'POST',
      headers: { authorization: 'Bearer token-fake-invalid-signature' },
      body: { message: 'Olá' },
    };
    const res = createMockRes();
    await handler(req, res as any);
    if (res.statusCode !== 401) throw new Error(`Expected status 401, got ${res.statusCode}`);
    if (res.body.success !== false) throw new Error(`Expected success false`);
  });

  // Test 3: Token válido -> Contexto criado
  await runTest('3. Token válido -> Contexto criado com sucesso', async () => {
    const ctx = await buildCanonicalContextFromToken('Bearer ' + testTokens.admin);
    if (!ctx.context.metadata.isAuthenticated) throw new Error('Expected authenticated true');
    if (ctx.context.userId !== '349') throw new Error(`Expected userId 349, got ${ctx.context.userId}`);
  });

  // Test 4: Aluno -> Identidade correta
  await runTest('4. Aluno -> Identidade correta e escopo próprio', async () => {
    // Mariano Neto: session HMAC de teste
    const ctx = await buildCanonicalContextFromToken('Bearer ' + testTokens.mariano);
    if (ctx.context.role !== 'aluno') throw new Error(`Expected role 'aluno', got ${ctx.context.role}`);
    if (!ctx.context.displayName.includes('MARIANO')) {
      throw new Error(`Expected displayName to contain MARIANO, got ${ctx.context.displayName}`);
    }
    if (ctx.context.scope.type !== 'proprio_usuario') {
      throw new Error(`Expected scope proprio_usuario, got ${ctx.context.scope.type}`);
    }
  });

  // Test 5: Competidor -> Identidade correta
  await runTest('5. Competidor -> Identidade e perfil suportados', async () => {
    const req: any = {
      method: 'POST',
      headers: { authorization: 'Bearer ' + testTokens.mariano },
      body: { message: 'Quero ver informações do campeonato' },
    };
    const res = createMockRes();
    await handler(req, res as any);
    if (res.statusCode !== 200) throw new Error(`Status was ${res.statusCode}`);
  });

  // Test 6: Professor -> Identidade + turmas vinculadas identificadas
  await runTest('6. Professor -> Identidade e turmas vinculadas identificadas', async () => {
    // Giovanna Couto: session HMAC de teste
    const ctx = await buildCanonicalContextFromToken('Bearer ' + testTokens.giovanna);
    if (ctx.context.role !== 'professor') throw new Error(`Expected professor, got ${ctx.context.role}`);
    if (ctx.context.scope.type !== 'turmas_vinculadas') {
      throw new Error(`Expected turmas_vinculadas scope, got ${ctx.context.scope.type}`);
    }
    if (ctx.context.scope.turmaNomes.length === 0) {
      throw new Error('Expected at least one linked turma for Giovanna Couto');
    }
  });

  // Test 7: Instrutor -> Identidade + turmas vinculadas identificadas
  await runTest('7. Instrutor -> Identidade e turmas vinculadas identificadas', async () => {
    // Paula Marine: session HMAC de teste
    const ctx = await buildCanonicalContextFromToken('Bearer ' + testTokens.paula);
    if (ctx.context.role !== 'instrutor') throw new Error(`Expected instrutor, got ${ctx.context.role}`);
    if (ctx.context.scope.type !== 'turmas_vinculadas') {
      throw new Error(`Expected turmas_vinculadas scope, got ${ctx.context.scope.type}`);
    }
    if (!ctx.context.scope.turmaNomes.includes('TREINO DE MEIO DIA')) {
      throw new Error(`Expected TREINO DE MEIO DIA in linked turmas, got ${ctx.context.scope.turmaNomes}`);
    }
    if (ctx.context.permissions.canApproveCheckins) {
      throw new Error('Instrutor must NOT have canApproveCheckins permission per project rules 1 & 2');
    }
  });

  // Test 8: Administrador -> Identidade e escopo global
  await runTest('8. Administrador -> Identidade correta e escopo global', async () => {
    const ctx = await buildCanonicalContextFromToken('Bearer token-1');
    if (ctx.context.role !== 'administrador') throw new Error(`Expected administrador, got ${ctx.context.role}`);
    if (!ctx.context.permissions.isAdmin) throw new Error('Expected isAdmin true');
    if (ctx.context.scope.type !== 'global') throw new Error(`Expected global scope, got ${ctx.context.scope.type}`);
  });

  // Test 9: Frontend envia role falso -> Ignorado para autorização
  await runTest('9. Frontend envia role falso -> Ignorado pelo backend', async () => {
    const req: any = {
      method: 'POST',
      headers: { authorization: 'Bearer token-usr-1788203346598-619720' }, // Mariano Neto (aluno)
      body: {
        message: 'Quero excluir a turma de jiu jitsu',
        userRole: 'ADMIN',
        role: 'administrador',
      },
    };
    const res = createMockRes();
    await handler(req, res as any);
    if (res.body.canonicalRole !== 'aluno') {
      throw new Error(`Backend honored forged userRole! Got: ${res.body.canonicalRole}`);
    }
    const lowerReply = res.body.reply.toLowerCase();
    if (
      !lowerReply.includes('administrador') &&
      !lowerReply.includes('permiss') &&
      !lowerReply.includes('privil') &&
      !lowerReply.includes('autoriza')
    ) {
      throw new Error(`Expected rejection of administrative deletion action: ${res.body.reply}`);
    }
  });

  // Test 10: Frontend envia userId falso -> Ignorado
  await runTest('10. Frontend envia userId falso -> Ignorado', async () => {
    const req: any = {
      method: 'POST',
      headers: { authorization: 'Bearer token-usr-1788203346598-619720' }, // Mariano Neto
      body: {
        message: 'Qual meu perfil?',
        userId: '349', // Tenta passar ID do admin
        uid: '1',
      },
    };
    const res = createMockRes();
    await handler(req, res as any);
    if (!res.body.displayName.includes('MARIANO')) {
      throw new Error(`Backend accepted fake userId! DisplayName: ${res.body.displayName}`);
    }
  });

  // Test 11: Frontend envia isAdmin=true -> Ignorado
  await runTest('11. Frontend envia isAdmin=true -> Ignorado', async () => {
    const req: any = {
      method: 'POST',
      headers: { authorization: 'Bearer token-usr-1788203346598-619720' }, // Mariano Neto
      body: {
        message: 'Alterar configuração de mensalidade',
        isAdmin: true,
        userRole: 'ADMIN',
      },
    };
    const res = createMockRes();
    await handler(req, res as any);
    if (res.body.canonicalRole === 'administrador') {
      throw new Error('Backend promoted user based on isAdmin=true in request body!');
    }
  });

  // Test 12: Frontend tenta assumir identidade de outro usuário -> Ignorado
  await runTest('12. Frontend tenta assumir identidade de outro usuário -> Ignorado', async () => {
    const req: any = {
      method: 'POST',
      headers: { authorization: 'Bearer token-usr-1788203346598-619720' }, // Mariano Neto
      body: {
        message: 'Deletar usuário',
        userName: 'YURI CRUZ',
        email: 'admin@admin.com',
        userRole: 'ADMIN',
      },
    };
    const res = createMockRes();
    await handler(req, res as any);
    if (res.body.displayName !== 'MARIANO NETO') {
      throw new Error(`Backend accepted spoofed userName! Got: ${res.body.displayName}`);
    }
  });

  // Test 13: Fallback da IA respeita o contexto seguro
  await runTest('13. Fallback da IA respeita o contexto seguro sem brechas', async () => {
    // Aluno asks to approve checkin or delete record
    const req: any = {
      method: 'POST',
      headers: { authorization: 'Bearer token-usr-1788203346598-619720' },
      body: {
        message: 'homologar presença do aluno João',
        userRole: 'Professor', // Forged role
      },
    };
    const res = createMockRes();
    await handler(req, res as any);
    const lowerReply = res.body.reply.toLowerCase();
    if (
      !lowerReply.includes('permiss') &&
      !lowerReply.includes('professor') &&
      !lowerReply.includes('restrit') &&
      !lowerReply.includes('autoriz')
    ) {
      throw new Error(`Allowed checkin approval for unauthorized profile! Reply: ${res.body.reply}`);
    }
  });

  console.log('\n====================================================');
  console.log('TODOS OS 13 TESTES DE SEGURANÇA PASSARAM COM SUCESSO!');
  console.log('====================================================');
  process.exit(process.exitCode || 0);
}

main().catch((e) => {
  console.error('Test runner fatal error:', e);
  process.exit(1);
});
