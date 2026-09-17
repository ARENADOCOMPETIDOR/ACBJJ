import { pool } from '../api/_lib/db.js';

async function checkAuditAndRecentChanges() {
  console.log('--- RECENT AUDIT LOGS AND SESSIONS ---');
  try {
    const logs = await pool.query(`
      SELECT id, usuario_id, acao, detalhe, created_at
      FROM audit_logs
      ORDER BY created_at DESC NULLS LAST, id DESC
      LIMIT 15;
    `);
    console.log('Latest 15 audit logs:');
    for (const row of logs.rows) {
      console.log(`[${row.created_at?.toISOString()}] ACAO: ${row.acao} | USUARIO: ${row.usuario_id} | DETALHE: ${row.detalhe}`);
    }

    // Check sessions or password_resets
    const resets = await pool.query(`
      SELECT * FROM password_resets ORDER BY id DESC LIMIT 20;
    `);
    console.log('Password resets:');
    console.table(resets.rows);

  } catch (err) {
    console.error('Error querying audit logs:', err);
  } finally {
    await pool.end();
  }
}

checkAuditAndRecentChanges();
