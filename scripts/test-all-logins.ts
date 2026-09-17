import { pool } from '../api/_lib/db.js';

async function testLogins() {
  console.log('--- TESTING LOGIN MATCHING AND CREDENTIALS FOR ALL USERS ---');
  try {
    const res = await pool.query(`
      SELECT 
        id, uid, name, email, cpf, tipo, status,
        raw_user
      FROM users
      ORDER BY id ASC;
    `);

    const users = res.rows;
    console.log(`Found ${users.length} users in DB.`);

    const alunosRes = await pool.query(`SELECT id, user_id, nome, cpf, email, raw_student FROM alunos;`);
    const alunos = alunosRes.rows;
    console.log(`Found ${alunos.length} alunos in DB.`);

    let successCount = 0;
    let failCount = 0;
    const failures: any[] = [];

    for (const u of users) {
      const rawUser = typeof u.raw_user === 'string' ? JSON.parse(u.raw_user) : u.raw_user || {};
      const storedSenha = String(rawUser.senha || rawUser.password || '').trim();
      const cpf = String(u.cpf || rawUser.cpf || '').trim();
      const email = String(u.email || rawUser.email || '').trim();

      // Check if user has password
      if (!storedSenha) {
        failCount++;
        failures.push({
          id: u.id,
          name: u.name,
          cpf,
          email,
          reason: 'NO_PASSWORD_IN_RAW_USER'
        });
        continue;
      }

      // Test login with CPF (formatted and unformatted)
      const cpfDigits = cpf.replace(/\D/g, '');
      const loginIdentifiersToTest = [cpf, cpfDigits, email].filter(Boolean);

      let matchedByAny = false;
      for (const ident of loginIdentifiersToTest) {
        // Simulate login matching logic
        const rawInputUpper = ident.toUpperCase().trim();
        const cleanInputDigits = ident.replace(/\D/g, '');
        const isInputEmail = ident.includes('@');

        // Check user match logic in db-routes.ts
        const userCpf = String(u.cpf || rawUser.cpf || '').trim();
        const cleanUserDigits = userCpf.replace(/\D/g, '');
        const rawUserUpper = userCpf.toUpperCase().trim();
        const userUid = String(u.uid || rawUser.uid || '').trim();
        const userDbId = String(u.id || rawUser.id || '').trim();

        const isCurrentProvisorio = Boolean(
          rawUserUpper.startsWith('INF-') ||
          rawUserUpper.startsWith('IIP-') ||
          (cleanUserDigits.length !== 11 && !userCpf.includes('@') && Boolean(rawUser.isCpfProvisorio))
        );

        const isOfficialCpfMatch = (
          cleanInputDigits.length === 11 &&
          cleanUserDigits.length === 11 &&
          cleanInputDigits === cleanUserDigits &&
          !isCurrentProvisorio
        );

        const isExactStringMatch = Boolean(rawInputUpper && rawUserUpper && rawInputUpper === rawUserUpper);
        const isDigitMatch = Boolean(
          cleanInputDigits &&
          cleanUserDigits &&
          cleanInputDigits === cleanUserDigits &&
          !isCurrentProvisorio
        );
        const isEmailMatch = isInputEmail && (
          String(rawUser.email || u.email || '').toLowerCase() === ident.toLowerCase()
        );
        const isIdMatch = Boolean(
          (userUid && userUid === ident) ||
          (userDbId && userDbId === ident)
        );

        if (isOfficialCpfMatch || isExactStringMatch || isDigitMatch || isEmailMatch || isIdMatch) {
          matchedByAny = true;
          break;
        }
      }

      if (matchedByAny) {
        successCount++;
      } else {
        failCount++;
        failures.push({
          id: u.id,
          name: u.name,
          cpf,
          email,
          reason: 'CANNOT_MATCH_IDENTIFIER'
        });
      }
    }

    console.log(`Results: ${successCount} matched successfully, ${failCount} failed.`);
    if (failures.length > 0) {
      console.log('Failures:');
      console.table(failures);
    }

    // Now let's check what audit logs or recent login attempts say!
    const auditRes = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public';
    `);
    console.log('All tables in public schema:', auditRes.rows.map(r => r.table_name));

  } catch (err) {
    console.error('Error testing logins:', err);
  } finally {
    await pool.end();
  }
}

testLogins();
