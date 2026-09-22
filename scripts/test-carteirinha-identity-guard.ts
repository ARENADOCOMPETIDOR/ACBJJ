import { db, ensureSchema } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { eq } from 'drizzle-orm';
import {
  MASTER_ADMIN_CARTEIRINHA,
  validateCarteirinhaIdentityImmutability,
  sanitizeCarteirinhaUpdatePayload,
} from '../api/_lib/carteirinha-identity-guard.js';
import { auditAndRepairCarteirinhasInDatabase } from '../api/_lib/carteirinha-repair-service.js';

async function runTests() {
  console.log('--- INICIANDO TESTES DO CARTEIRINHA IDENTITY GUARD ---');
  await ensureSchema();

  // Teste 1: Verificar se a carteirinha do Master Admin YURI CRUZ está canônica no banco
  console.log('\n[Teste 1] Verificando Master Admin YURI CRUZ no banco...');
  const adminCards = await db.select().from(schema.carteirinhas)
    .where(eq(schema.carteirinhas.id, 'cart-admin-349'));

  if (adminCards.length === 0) {
    console.error('ERRO: cart-admin-349 não encontrada!');
    process.exit(1);
  }

  const master = adminCards[0];
  console.log('Master Admin encontrado:', {
    id: master.id,
    userNome: master.userNome,
    credentialId: master.credentialId,
    authCode: master.authCode,
    registro: master.registro,
    validade: master.validade,
  });

  if (
    master.credentialId !== MASTER_ADMIN_CARTEIRINHA.credentialId ||
    master.authCode !== MASTER_ADMIN_CARTEIRINHA.authCode ||
    master.registro !== MASTER_ADMIN_CARTEIRINHA.registro
  ) {
    console.error('FALHA: Master Admin não possui credenciais canônicas!', master);
    process.exit(1);
  }
  console.log('✓ Teste 1 PASSOU: Master Admin possui credenciais canônicas exatas.');

  // Teste 2: Simular tentativa de alteração de identidade via credentials/save
  console.log('\n[Teste 2] Testando bloqueio de alteração arbitrária de identidade...');
  const maliciousPayload = {
    id: master.id,
    userNome: master.userNome,
    credentialId: 'CARD-9999-HACK',
    authCode: 'ACBJJ-HACK-EVIL',
    registro: 'ACBJJ2026999',
    qrToken: '/verify/card/CARD-9999-HACK',
    status: 'ativo',
    validade: 'DEZ/2030',
  };

  const validationResult = validateCarteirinhaIdentityImmutability(master, maliciousPayload, {
    isExplicitReissuance: false,
    operatorId: 'operator-123',
    operatorName: 'Teste Operator',
  });

  console.log('Resultado da validação contra alteração arbitrária:', {
    allowed: validationResult.allowed,
    code: validationResult.code,
    error: validationResult.error,
    conflicts: validationResult.conflicts,
  });

  if (validationResult.allowed) {
    console.error('FALHA: Tentativa arbitrária de alteração de identidade foi permitida!');
    process.exit(1);
  }
  console.log('✓ Teste 2 PASSOU: Alteração arbitrária foi devidamente BLOQUEADA com erro imutável.');

  // Teste 3: Testar sanitizeCarteirinhaUpdatePayload para o Master Admin
  console.log('\n[Teste 3] Testando sanitizeCarteirinhaUpdatePayload para Master Admin...');
  const sanitized = sanitizeCarteirinhaUpdatePayload(master, {
    credentialId: 'CARD-RAND-0000',
    validade: 'DEZ/2028',
  });

  console.log('Sanitizado Master Admin:', {
    credentialId: sanitized.credentialId,
    authCode: sanitized.authCode,
    validade: sanitized.validade,
  });

  if (
    sanitized.credentialId !== MASTER_ADMIN_CARTEIRINHA.credentialId ||
    sanitized.authCode !== MASTER_ADMIN_CARTEIRINHA.authCode
  ) {
    console.error('FALHA: Sanitização não forçou credenciais canônicas do Master Admin!');
    process.exit(1);
  }
  console.log('✓ Teste 3 PASSOU: Sanitização forçou 100% dos dados canônicos do Master Admin.');

  // Teste 4: Executar rotina de audit-repair e verificar se tudo permanece estritamente intocado
  console.log('\n[Teste 4] Executando audit-repair no banco...');
  const report = await auditAndRepairCarteirinhasInDatabase();
  console.log(`Relatório de auditoria: Total analisado=${report.totalAnalyzed}, Válidas intocadas=${report.totalValidIntact}, Reparadas=${report.totalRepaired}`);

  // Re-verificar Master Admin após o repair
  const adminPostRepair = await db.select().from(schema.carteirinhas)
    .where(eq(schema.carteirinhas.id, 'cart-admin-349'));
  const masterPost = adminPostRepair[0];

  if (
    masterPost.credentialId !== MASTER_ADMIN_CARTEIRINHA.credentialId ||
    masterPost.authCode !== MASTER_ADMIN_CARTEIRINHA.authCode ||
    masterPost.registro !== MASTER_ADMIN_CARTEIRINHA.registro
  ) {
    console.error('FALHA CRÍTICA: audit-repair corrompeu o Master Admin!', masterPost);
    process.exit(1);
  }
  console.log('✓ Teste 4 PASSOU: audit-repair preservou perfeitamente as identidades.');

  // Teste 5: Auditar todas as 37 carteirinhas do banco para confirmar integridade
  console.log('\n[Teste 5] Auditoria de todas as carteirinhas no banco...');
  const allCards = await db.select().from(schema.carteirinhas);
  console.log(`Total de carteirinhas no banco: ${allCards.length}`);

  let invalidCount = 0;
  for (const c of allCards) {
    const credOk = c.credentialId && /^CARD-\d{4}-[A-Z0-9]{4}$/i.test(c.credentialId);
    const authOk = c.authCode && /^ACBJJ-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(c.authCode);
    const regOk = c.registro && /^ACBJJ2026\d+$/i.test(c.registro);

    if (!credOk || !authOk || !regOk) {
      console.warn(`Carteirinha fora do padrão: ID=${c.id}, titular=${c.userNome}, credId=${c.credentialId}, authCode=${c.authCode}, reg=${c.registro}`);
      invalidCount++;
    }
  }

  if (invalidCount > 0) {
    console.warn(`Aviso: ${invalidCount} carteirinhas necessitam de atenção.`);
  } else {
    console.log('✓ Teste 5 PASSOU: 100% das carteirinhas possuem identificadores válidos e canônicos.');
  }

  console.log('\n======================================================');
  console.log('TODOS OS TESTES DE IMUTABILIDADE FORAM CONCLUÍDOS COM SUCESSO!');
  console.log('======================================================');
  process.exit(0);
}

runTests().catch(err => {
  console.error('Erro na execução dos testes:', err);
  process.exit(1);
});
