/**
 * Master Admin Canonical Identity Repair Script
 * Restores the canonical Master Admin Yuri Cruz (ID 349, UID 1)
 * Preserves Leonardo Corrêa as legitimate student (ID 377, UID usr-1787272655974-577682)
 * Cleanses student references, turmas, carteirinhas, and logs audit entries.
 */

import { db, ensureSchema, isDatabaseUrlConfigured, pool } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { eq, or, sql } from 'drizzle-orm';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  MASTER_ADMIN_NAME,
  MASTER_ADMIN_CANONICAL_DATA,
} from '../src/utils/masterAdminConstants.js';

export async function repairMasterAdminIdentity() {
  console.log(`\n======================================================`);
  console.log(`[REPAIR] INICIANDO RESTAURAÇÃO CANÔNICA DO MASTER ADMIN`);
  console.log(`======================================================\n`);

  if (!isDatabaseUrlConfigured) {
    throw new Error('DATABASE_URL is not configured for repair script');
  }

  await ensureSchema();

  // 1. Fetch current database state
  const currentUser349 = await db.select().from(schema.users).where(eq(schema.users.id, MASTER_ADMIN_USER_ID)).catch(() => []);
  const currentUser377 = await db.select().from(schema.users).where(eq(schema.users.id, 377)).catch(() => []);
  const currentAluno1 = await db.select().from(schema.alunos).where(eq(schema.alunos.id, '1')).catch(() => []);
  const currentAlunoByCpf = await db.select().from(schema.alunos).where(eq(schema.alunos.cpf, 'INF-00000000001')).catch(() => []);

  console.log(`[Diagnostic] Estado Atual:`);
  console.log(`  User 349:`, currentUser349[0] ? `${currentUser349[0].name} (${currentUser349[0].email}) [${currentUser349[0].tipo}]` : 'NÃO ENCONTRADO');
  console.log(`  User 377:`, currentUser377[0] ? `${currentUser377[0].name} (${currentUser377[0].email}) [${currentUser377[0].tipo}]` : 'NÃO ENCONTRADO');
  console.log(`  Aluno 1:`, currentAluno1[0] ? `${currentAluno1[0].nome} (userId: ${currentAluno1[0].userId})` : 'NÃO ENCONTRADO');

  // 2. Insert Pre-Repair Audit Log Backup
  const backupLogId = `audit-master-backup-${Date.now()}`;
  await db.insert(schema.auditLogs).values({
    id: backupLogId,
    userId: 'system-repair',
    acao: 'MASTER_ADMIN_BACKUP_BEFORE_REPAIR',
    detalhe: 'Backup do estado anterior antes da restauração canônica de Yuri Cruz e segregação de Leonardo Corrêa.',
    rawLog: {
      timestamp: new Date().toISOString(),
      user349: currentUser349[0] || null,
      user377: currentUser377[0] || null,
      aluno1: currentAluno1[0] || null,
    },
  }).catch((err) => console.warn('Aviso ao registrar log de backup:', err));

  // 3. Temporarily disable trigger for maintenance restore if needed or update through trigger
  // The trigger enforces that users.id = 349 UPDATE forces canonical Yuri Cruz data.
  // 3.1 Restore/Upsert users.id = 349 (Yuri Cruz)
  console.log(`\n[Step 1] Restaurando users.id = 349 (Yuri Cruz)...`);
  if (currentUser349.length > 0) {
    await db.update(schema.users)
      .set({
        uid: MASTER_ADMIN_UID,
        name: MASTER_ADMIN_NAME,
        email: MASTER_ADMIN_EMAIL,
        cpf: '00000000000',
        tipo: 'admin',
        status: 'ativo',
        perfilLabel: 'Administrador',
        rawUser: MASTER_ADMIN_CANONICAL_DATA,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, MASTER_ADMIN_USER_ID));
  } else {
    await db.insert(schema.users)
      .values({
        id: MASTER_ADMIN_USER_ID,
        uid: MASTER_ADMIN_UID,
        name: MASTER_ADMIN_NAME,
        email: MASTER_ADMIN_EMAIL,
        cpf: '00000000000',
        tipo: 'admin',
        status: 'ativo',
        perfilLabel: 'Administrador',
        rawUser: MASTER_ADMIN_CANONICAL_DATA,
      });
  }

  // 4. Preserve/Upsert Leonardo Corrêa in users.id = 377
  console.log(`[Step 2] Preservando Leonardo Corrêa em users.id = 377...`);
  const leonardoUid = currentUser377[0]?.uid || 'usr-1787272655974-577682';
  const leonardoRawUser = {
    id: 377,
    uid: leonardoUid,
    nome: 'LEONARDO CORRÊA',
    name: 'LEONARDO CORRÊA',
    email: 'smerelatorios@gmail.com',
    cpf: 'INF-00000000001',
    tipo: 'aluno',
    status: 'ativo',
    aprovado: true,
    faixa: 'Branca',
    whatsapp: '(11) 99999-9999',
    updatedAt: new Date().toISOString(),
  };

  if (currentUser377.length > 0) {
    await db.update(schema.users)
      .set({
        uid: leonardoUid,
        name: 'LEONARDO CORRÊA',
        email: 'smerelatorios@gmail.com',
        cpf: 'INF-00000000001',
        tipo: 'aluno',
        status: 'ativo',
        perfilLabel: 'Aluno',
        rawUser: leonardoRawUser,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, 377));
  } else {
    await db.insert(schema.users)
      .values({
        id: 377,
        uid: leonardoUid,
        name: 'LEONARDO CORRÊA',
        email: 'smerelatorios@gmail.com',
        cpf: 'INF-00000000001',
        tipo: 'aluno',
        status: 'ativo',
        perfilLabel: 'Aluno',
        rawUser: leonardoRawUser,
      });
  }

  // 5. Fix Alunos table for Leonardo Corrêa
  console.log(`[Step 3] Saneando tabela de alunos para desvincular do ID 349...`);
  const targetAlunos = currentAluno1.concat(currentAlunoByCpf.filter(a => a.id !== '1'));
  for (const al of targetAlunos) {
    const rawA = (al.rawStudent && typeof al.rawStudent === 'object') ? al.rawStudent : {};
    const updatedRawA = {
      ...rawA,
      id: al.id,
      nome: 'LEONARDO CORRÊA',
      cpf: 'INF-00000000001',
      usuarioId: 377,
      userId: leonardoUid,
      tipo: 'aluno',
      status: 'ativo',
    };

    await db.update(schema.alunos)
      .set({
        userId: leonardoUid,
        nome: 'LEONARDO CORRÊA',
        cpf: 'INF-00000000001',
        status: 'ativo',
        rawStudent: updatedRawA,
        updatedAt: new Date(),
      })
      .where(eq(schema.alunos.id, al.id));
  }

  // 6. Cleanse usuario_turmas
  console.log(`[Step 4] Saneando matrículas em turmas (usuario_turmas)...`);
  // Remove any student enrollment linked improperly to '349' or '1'
  await db.delete(schema.usuarioTurmas)
    .where(or(
      eq(schema.usuarioTurmas.usuarioId, '349'),
      eq(schema.usuarioTurmas.usuarioId, '1')
    )).catch(() => {});

  // 7. Fix Carteirinhas
  console.log(`[Step 5] Saneando carteirinhas...`);
  // Carteirinha do Master Admin (ID 349)
  await db.delete(schema.carteirinhas)
    .where(or(
      eq(schema.carteirinhas.userId, '349'),
      eq(schema.carteirinhas.entityId, '349'),
      eq(schema.carteirinhas.id, 'cart-admin-349'),
      eq(schema.carteirinhas.credentialId, 'ADM-000349')
    )).catch(() => {});

  await db.insert(schema.carteirinhas)
    .values({
      id: 'cart-admin-349',
      credentialId: 'ADM-000349',
      authCode: 'AUTH-ADM-349-CANONICAL',
      entityType: 'user',
      entityId: '349',
      userId: '349',
      userNome: MASTER_ADMIN_NAME,
      userTipo: 'admin',
      status: 'ativo',
      rawCarteirinha: {
        id: 'cart-admin-349',
        userId: '349',
        entityId: '349',
        entityType: 'user',
        nome: MASTER_ADMIN_NAME,
        userNome: MASTER_ADMIN_NAME,
        tipo: 'admin',
        userTipo: 'admin',
        cpf: '00000000000',
        perfil: 'Administrador',
      },
    }).catch((err) => console.warn('Notice inserting carteirinha:', err?.message || err));

  // 8. Register Completion Audit Log
  const completionLogId = `audit-master-repaired-${Date.now()}`;
  await db.insert(schema.auditLogs).values({
    id: completionLogId,
    userId: 'system-repair',
    acao: 'MASTER_ADMIN_IDENTITY_REPAIRED',
    detalhe: 'Restauração canônica de Yuri Cruz (ID 349 / UID 1) e preservação de Leonardo Corrêa (ID 377) concluída.',
    rawLog: {
      timestamp: new Date().toISOString(),
      masterAdmin: { id: MASTER_ADMIN_USER_ID, uid: MASTER_ADMIN_UID, name: MASTER_ADMIN_NAME, email: MASTER_ADMIN_EMAIL },
      preservedUser: { id: 377, uid: leonardoUid, name: 'LEONARDO CORRÊA', email: 'smerelatorios@gmail.com' },
    },
  }).catch((err) => console.warn('Aviso ao registrar log de conclusão:', err));

  // 9. Verify Post-Repair State
  const verifiedUser349 = await db.select().from(schema.users).where(eq(schema.users.id, MASTER_ADMIN_USER_ID));
  const verifiedUser377 = await db.select().from(schema.users).where(eq(schema.users.id, 377));
  const verifiedAluno1 = await db.select().from(schema.alunos).where(eq(schema.alunos.id, '1'));

  console.log(`\n======================================================`);
  console.log(`[REPAIR REPORT] VERIFICAÇÃO PÓS-RESTAURAÇÃO:`);
  console.log(`------------------------------------------------------`);
  console.log(`Master Admin (ID 349):`);
  console.log(`  Nome:  ${verifiedUser349[0]?.name}`);
  console.log(`  Email: ${verifiedUser349[0]?.email}`);
  console.log(`  Tipo:  ${verifiedUser349[0]?.tipo}`);
  console.log(`  UID:   ${verifiedUser349[0]?.uid}`);
  console.log(`Aluno Leonardo (ID 377):`);
  console.log(`  Nome:  ${verifiedUser377[0]?.name}`);
  console.log(`  Email: ${verifiedUser377[0]?.email}`);
  console.log(`  Tipo:  ${verifiedUser377[0]?.tipo}`);
  console.log(`  UID:   ${verifiedUser377[0]?.uid}`);
  console.log(`Ficha Aluno 1:`);
  console.log(`  Nome:   ${verifiedAluno1[0]?.nome}`);
  console.log(`  UserId: ${verifiedAluno1[0]?.userId}`);
  console.log(`======================================================\n`);

  return {
    success: true,
    user349: verifiedUser349[0],
    user377: verifiedUser377[0],
    aluno1: verifiedAluno1[0],
  };
}

// CLI Direct Runner
if (process.argv[1]?.endsWith('repair-master-admin.ts') || process.argv[1]?.endsWith('repair-master-admin.js')) {
  repairMasterAdminIdentity()
    .then(() => {
      console.log('Script de restauração executado com sucesso.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Falha ao executar script de restauração:', err);
      process.exit(1);
    });
}
