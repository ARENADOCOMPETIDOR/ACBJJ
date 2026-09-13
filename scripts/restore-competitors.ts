import { pool } from '../api/_lib/db.js';

async function run() {
  console.log('Iniciando restauração e correção no banco de dados...');

  // 1. Atualizar Aluno 420 (Gabriel de Freitas Bezerra)
  const a420Res = await pool.query("SELECT * FROM alunos WHERE id = '420'");
  if (a420Res.rows.length > 0) {
    const a = a420Res.rows[0];
    const raw = a.raw_student || {};
    raw.aprovado = true;
    raw.ativo = true;
    raw.status = 'ativo';
    raw.tipo = 'aluno';
    raw.isHistorico = false;
    raw.usuarioId = 422;
    raw.userId = 'usr-1788406253145-64595';

    await pool.query(
      "UPDATE alunos SET status = 'ativo', raw_student = $1, updated_at = NOW() WHERE id = '420'",
      [raw]
    );
    console.log('✅ Aluno 420 (Gabriel de Freitas Bezerra) atualizado para aprovado e ativo com sucesso.');
  } else {
    console.log('❌ Aluno 420 não encontrado!');
  }

  // 2. Restaurar User de Carlos Wesllet Ferreira Reis
  const uCarlosRes = await pool.query("SELECT * FROM users WHERE uid = 'usr-1788395721839-560105' OR cpf = '60976508338'");
  let userCarlosId = 429;
  if (uCarlosRes.rows.length === 0) {
    const rawUserCarlos = {
      id: userCarlosId,
      cpf: '60976508338',
      uid: 'usr-1788395721839-560105',
      nome: 'CARLOS WESLLET FERREIRA REIS',
      tipo: 'aluno',
      email: 'cwcarlossteam90@gmail.com',
      faixa: 'Faixa Branca',
      graus: 4,
      rawId: userCarlosId,
      senha: '87158684Cw@',
      turma: 'ADULTO GI E NO-GI',
      genero: 'Masculino',
      status: 'ativo',
      turmas: ['ADULTO GI E NO-GI'],
      horario: '20:00',
      turmaId: '1788402051078',
      academia: 'Arena do competidor',
      alergico: '',
      aprovado: true,
      endereco: '',
      turmaIds: ['1788402051078'],
      whatsapp: '(98) 98830-1272',
      createdAt: '2026-08-31T23:00:25.881Z',
      fotoPerfil: null,
      tipoSangue: '',
      perfilLabel: null,
      dataCadastro: '2026-08-31',
      notificacoes: [],
      dataAprovacao: '2026-08-31',
      dataNascimento: '1999-11-13',
      responsavelCpf: '',
      isCpfProvisorio: false,
      responsavelNome: '',
      dataInicioTreino: '2026-08-31',
      responsavelEmail: '',
      naoPossuiWhatsapp: false,
      responsavelTelefone: '',
      contatoEmergenciaNome: 'AUGUSTO',
      professorResponsavelId: 349,
      cpfProvisorioDataCriacao: '',
      professorResponsavelNome: 'YURI CRUZ',
      contatoEmergenciaTelefone: '(98) 98139-4449'
    };

    await pool.query(
      "INSERT INTO users (id, uid, email, name, tipo, status, cpf, raw_user, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '2026-08-31T23:00:25.881Z', NOW())",
      [
        userCarlosId,
        'usr-1788395721839-560105',
        'cwcarlossteam90@gmail.com',
        'CARLOS WESLLET FERREIRA REIS',
        'aluno',
        'ativo',
        '60976508338',
        rawUserCarlos
      ]
    );
    console.log('✅ User Carlos Wesllet Ferreira Reis inserido na tabela users com ID ' + userCarlosId);
  } else {
    userCarlosId = uCarlosRes.rows[0].id;
    console.log('ℹ️ User Carlos já existe com ID:', userCarlosId);
  }

  // 3. Restaurar Aluno Carlos Wesllet Ferreira Reis
  const aCarlosRes = await pool.query("SELECT * FROM alunos WHERE id = '416' OR cpf = '60976508338'");
  if (aCarlosRes.rows.length === 0) {
    const rawStudentCarlos = {
      id: '416',
      cpf: '60976508338',
      uid: 'usr-1788395721839-560105',
      nome: 'CARLOS WESLLET FERREIRA REIS',
      tipo: 'aluno',
      ativo: true,
      email: 'cwcarlossteam90@gmail.com',
      faixa: 'Faixa Branca',
      graus: 4,
      idade: 26,
      senha: '87158684Cw@',
      turma: 'ADULTO GI E NO-GI',
      genero: 'Masculino',
      status: 'ativo',
      turmas: ['ADULTO GI E NO-GI'],
      userId: 'usr-1788395721839-560105',
      horario: '20:00',
      turmaId: '1788402051078',
      academia: 'Arena do competidor',
      alergico: '',
      aprovado: true,
      checkins: ['2026-08-31'],
      endereco: '',
      telefone: '(98) 98830-1272',
      turmaIds: ['1788402051078'],
      whatsapp: '(98) 98830-1272',
      createdAt: '2026-08-31T23:00:26.761Z',
      graduacao: 'Faixa Branca',
      usuarioId: userCarlosId,
      fotoPerfil: '',
      mediaGeral: 0,
      tipoSangue: '',
      isHistorico: false,
      dataCadastro: '2026-08-31',
      medalhasOuro: 0,
      dataAprovacao: '2026-08-31',
      medalhasPrata: 0,
      notaAvaliacao: null,
      dataNascimento: '1999-11-13',
      medalhasBronze: 0,
      responsavelCpf: '',
      historicoProvas: [],
      isCpfProvisorio: false,
      responsavelNome: '',
      dataInicioTreino: '2026-08-31',
      pontosCompeticao: 0,
      responsavelEmail: '',
      naoPossuiWhatsapp: false,
      historicoGraduacoes: [],
      responsavelTelefone: '',
      contatoEmergenciaNome: 'AUGUSTO',
      professorResponsavelId: 349,
      cpfProvisorioDataCriacao: '',
      professorResponsavelNome: 'YURI CRUZ',
      contatoEmergenciaTelefone: '(98) 98139-4449'
    };

    await pool.query(
      "INSERT INTO alunos (id, user_id, nome, cpf, email, telefone, data_nascimento, faixa, graus, status, professor_responsavel, raw_student, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, '2026-08-31T23:00:26.761Z', NOW())",
      [
        '416',
        'usr-1788395721839-560105',
        'CARLOS WESLLET FERREIRA REIS',
        '60976508338',
        'cwcarlossteam90@gmail.com',
        '(98) 98830-1272',
        '1999-11-13',
        'Faixa Branca',
        4,
        'ativo',
        'YURI CRUZ',
        rawStudentCarlos
      ]
    );
    console.log('✅ Aluno Carlos Wesllet Ferreira Reis inserido na tabela alunos com ID 416');
  } else {
    console.log('ℹ️ Aluno Carlos já existe com ID:', aCarlosRes.rows[0].id);
  }

  // 4. Vincular na tabela usuario_turmas
  const utRes = await pool.query("SELECT * FROM usuario_turmas WHERE usuario_id = $1 AND turma_id = '1788402051078'", [String(userCarlosId)]);
  if (utRes.rows.length === 0) {
    await pool.query("INSERT INTO usuario_turmas (usuario_id, turma_id, created_at) VALUES ($1, '1788402051078', NOW())", [String(userCarlosId)]);
    console.log('✅ usuario_turmas vinculado para user ' + userCarlosId);
  }

  // 5. Vincular o checkin de Carlos Wesllet
  const chkUpdate = await pool.query(
    "UPDATE checkins SET aluno_id = '416', user_id = $1 WHERE id = 'chk-aluno-357-2026-08-31' AND (raw_checkin->>'nome' ILIKE '%wesllet%' OR raw_checkin->>'alunoNome' ILIKE '%wesllet%' OR raw_checkin->>'nome' ILIKE '%weslley%')",
    [String(userCarlosId)]
  );
  console.log('✅ Checkins atualizados para Carlos Wesllet:', chkUpdate.rowCount);

  // 6. Registrar em audit_logs
  await pool.query(
    "INSERT INTO audit_logs (id, user_id, acao, detalhe, raw_log, created_at) VALUES ($1, '1', 'RECONCILIACAO_COMPETIDORES', $2, $3, NOW())",
    [
      'audit-recon-' + Date.now(),
      'Restauração de Carlos Wesllet Ferreira Reis (Aluno 416, User 429) e correção de aprovação de Gabriel de Freitas Bezerra (Aluno 420, User 422)',
      JSON.stringify({
        restaurado: 'CARLOS WESLLET FERREIRA REIS',
        alunoId: '416',
        userId: userCarlosId,
        uid: 'usr-1788395721839-560105',
        aprovado: 'GABRIEL DE FREITAS BEZERRA',
        gabrielAlunoId: '420',
        gabrielUserId: 422
      })
    ]
  );
  console.log('✅ Audit log registrado.');

  await pool.end();
}

run().catch(e => {
  console.error('Erro na execução:', e);
  process.exit(1);
});
