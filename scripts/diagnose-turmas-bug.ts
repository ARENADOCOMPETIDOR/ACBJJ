import 'dotenv/config';
import { pool } from '../api/_lib/db.js';

async function diagnose() {
  const client = await pool.connect();
  try {
    console.log('=== 1. BUSCA DE ALUNOS (Cândida, Thaynara, Pedro Thiago) ===');
    const alunosRes = await client.query(`
      SELECT id, user_id, nome, cpf, email, faixa, status, raw_student
      FROM alunos 
      WHERE lower(nome) ILIKE '%candida%' 
         OR lower(nome) ILIKE '%cândida%'
         OR lower(nome) ILIKE '%thaynara%' 
         OR lower(nome) ILIKE '%pedro%thiago%'
         OR lower(nome) ILIKE '%pedro%tiago%'
      ORDER BY id
    `);
    console.log(`Total alunos encontrados: ${alunosRes.rows.length}`);
    for (const a of alunosRes.rows) {
      console.log('--------------------------------------------------');
      console.log(`ALUNO ID: ${a.id} | NOME: ${a.nome} | CPF: ${a.cpf} | EMAIL: ${a.email} | USER_ID: ${a.user_id}`);
      let raw: any = a.raw_student;
      if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch {}
      }
      console.log('raw_student campos relevantes:', {
        turma: raw?.turma,
        turmaId: raw?.turmaId,
        turmas: raw?.turmas,
        turmaIds: raw?.turmaIds,
        usuarioId: raw?.usuarioId,
        uid: raw?.uid,
        id: raw?.id
      });
    }

    const cpfs = alunosRes.rows.map(r => r.cpf).filter(Boolean);
    const emails = alunosRes.rows.map(r => r.email).filter(Boolean);
    const userIds = alunosRes.rows.map(r => r.user_id).filter(Boolean);

    console.log('\n=== 2. BUSCA DE USERS ===');
    const usersRes = await client.query(`
      SELECT id, uid, name, email, tipo, cpf, raw_user
      FROM users 
      WHERE cpf = ANY($1) 
         OR email = ANY($2) 
         OR uid = ANY($3)
         OR lower(name) ILIKE '%candida%' 
         OR lower(name) ILIKE '%cândida%'
         OR lower(name) ILIKE '%thaynara%' 
         OR lower(name) ILIKE '%pedro%thiago%'
         OR lower(name) ILIKE '%pedro%tiago%'
      ORDER BY id
    `, [cpfs, emails, userIds]);

    console.log(`Total users encontrados: ${usersRes.rows.length}`);
    for (const u of usersRes.rows) {
      console.log('--------------------------------------------------');
      console.log(`USER ID: ${u.id} | UID: ${u.uid} | NAME: ${u.name} | CPF: ${u.cpf} | EMAIL: ${u.email} | TIPO: ${u.tipo}`);
      let raw: any = u.raw_user;
      if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch {}
      }
      console.log('raw_user campos de turma/usuario:', {
        turma: raw?.turma,
        turmaId: raw?.turmaId,
        turmas: raw?.turmas,
        turmaIds: raw?.turmaIds,
        usuarioId: raw?.usuarioId,
        uid: raw?.uid
      });
    }

    // Collect all candidate keys that might be in usuario_turmas
    const searchKeys = new Set<string>();
    for (const a of alunosRes.rows) {
      if (a.id) searchKeys.add(String(a.id));
      if (a.user_id) searchKeys.add(String(a.user_id));
      let raw: any = a.raw_student;
      if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch {} }
      if (raw?.usuarioId) searchKeys.add(String(raw.usuarioId));
      if (raw?.uid) searchKeys.add(String(raw.uid));
    }
    for (const u of usersRes.rows) {
      if (u.id) searchKeys.add(String(u.id));
      if (u.uid) searchKeys.add(String(u.uid));
      let raw: any = u.raw_user;
      if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch {} }
      if (raw?.usuarioId) searchKeys.add(String(raw.usuarioId));
      if (raw?.uid) searchKeys.add(String(raw.uid));
    }

    console.log('\n=== COLUNAS DA TABELA turmas ===');
    const colsTurmas = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'turmas'
      ORDER BY ordinal_position
    `);
    console.log(colsTurmas.rows.map(r => r.column_name).join(', '));

    console.log('\n=== 3. BUSCA EM usuario_turmas ===');
    console.log('Chaves pesquisadas em usuario_turmas.usuario_id:', Array.from(searchKeys));
    const utRes = await client.query(`
      SELECT ut.*, t.nome as turma_nome, t.horario
      FROM usuario_turmas ut
      LEFT JOIN turmas t ON t.id::text = ut.turma_id::text
      WHERE ut.usuario_id = ANY($1)
      ORDER BY ut.usuario_id, ut.id
    `, [Array.from(searchKeys)]);

    console.log(`Total vínculos encontrados em usuario_turmas: ${utRes.rows.length}`);
    for (const row of utRes.rows) {
      console.log(`  -> usuario_id: "${row.usuario_id}" | turma_id: "${row.turma_id}" | turma_nome: "${row.turma_nome}" (${row.horario || ''})`);
    }

    console.log('\n=== 4. TODAS AS TURMAS DISPONÍVEIS ===');
    const turmasRes = await client.query(`SELECT id, nome, horario FROM turmas ORDER BY id`);
    for (const t of turmasRes.rows) {
      console.log(`Turma ID: ${t.id} | Nome: ${t.nome} | Horário: ${t.horario}`);
    }

  } catch (err) {
    console.error('Erro no diagnóstico:', err);
  } finally {
    client.release();
    process.exit(0);
  }
}

diagnose();
