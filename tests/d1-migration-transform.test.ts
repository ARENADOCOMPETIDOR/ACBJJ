import assert from 'node:assert/strict';
import { sanitizeMigrationRow } from '../scripts/migrate-neon-to-d1.js';

const student = sanitizeMigrationRow('alunos', {
  id: 'student-1',
  nome: 'Example Student',
  raw_student: {
    senha: 'must-remain',
    faixa: 'azul',
    graus: 2,
    historicoGraduacoes: [{ faixa: 'branca' }],
    checkins: [{ data: 'old' }],
    presencas: [{ data: 'old' }],
    historicoProvas: [{ nota: 9 }],
    historicoMedalhas: [{ tipo: 'ouro' }],
    medalhasBronze: 1,
    medalhasOuro: 2,
    medalhasPrata: 3,
    mediaGeral: 8.5,
    notaAvaliacao: 9,
    pontosCompeticao: 100,
    xpTotal: 500,
  },
});

assert.equal(student.raw_student.senha, 'must-remain');
assert.equal(student.raw_student.faixa, 'azul');
assert.equal(student.raw_student.graus, 2);
assert.deepEqual(student.raw_student.historicoGraduacoes, [{ faixa: 'branca' }]);
for (const key of ['checkins','presencas','historicoProvas','historicoMedalhas','medalhasBronze','medalhasOuro','medalhasPrata','mediaGeral','notaAvaliacao','pontosCompeticao','xpTotal']) {
  assert.equal(Object.hasOwn(student.raw_student, key), false, 'history key should be removed: ' + key);
}

const exam = sanitizeMigrationRow('provas_enviadas', {
  id: 'exam-1',
  aluno_id: 'student-1',
  user_nome: 'Example Student',
  nota: '9',
  status: 'objetiva',
  raw_prova: {
    tituloProva: 'Knowledge test',
    questoes: Array.from({ length: 30 }, (_, index) => ({ id: index + 1 })),
    publicoAlvoTipo: 'todos_alunos',
    respostas: { 'student-1': [] },
    notas: { 'student-1': 9 },
    pontuacaoTotal: 9,
    antifraudeFlags: { 'student-1': [] },
    alunoId: 'student-1',
    cicloId: 'cycle-old',
    refazerLiberadoFlags: { 'student-1': true },
  },
});

assert.equal(exam.aluno_id, null);
assert.equal(exam.user_nome, null);
assert.equal(exam.nota, null);
assert.equal(exam.status, 'objetiva');
assert.equal(exam.raw_prova.questoes.length, 30);
assert.equal(exam.raw_prova.tituloProva, 'Knowledge test');
assert.equal(exam.raw_prova.publicoAlvoTipo, 'todos_alunos');
for (const key of ['respostas','notas','pontuacaoTotal','antifraudeFlags','alunoId','cicloId','refazerLiberadoFlags']) {
  assert.equal(Object.hasOwn(exam.raw_prova, key), false, 'exam result key should be removed: ' + key);
}

const cleanUser = sanitizeMigrationRow('users', {
  id: 77,
  raw_user: {
    senha: 'keep',
    faixa: 'azul',
    graus: 2,
    historicoGraduacoes: [{ faixa: 'branca' }],
    notificacoes: [{ id: 'notification-keep' }],
    checkins: [{ data: 'old' }],
    historicoProvas: [{ nota: 9 }],
    medalhasBronze: 1,
    medalhasOuro: 2,
    medalhasPrata: 3,
    mediaGeral: 8.5,
    notaAvaliacao: 9,
    pontosCompeticao: 100,
    xpTotal: 500,
  },
});
assert.equal(cleanUser.raw_user.senha, 'keep');
assert.equal(cleanUser.raw_user.faixa, 'azul');
assert.equal(cleanUser.raw_user.graus, 2);
assert.deepEqual(cleanUser.raw_user.historicoGraduacoes, [{ faixa: 'branca' }]);
assert.deepEqual(cleanUser.raw_user.notificacoes, [{ id: 'notification-keep' }]);
for (const key of ['checkins','presencas','historicoProvas','historicoMedalhas','medalhasBronze','medalhasOuro','medalhasPrata','mediaGeral','notaAvaliacao','pontosCompeticao','xpTotal']) {
  assert.equal(Object.hasOwn(cleanUser.raw_user, key), false, 'duplicate user history key should be removed: ' + key);
}


const cardFixes = { remapped: 0, unresolved: 0 };
const validUserUids = new Set(['uid-live-1']);
const studentUserUidById = new Map<string, string | null>([
  ['student-legacy-1', 'uid-live-1'],
  ['student-legacy-2', null],
]);
const mappedCardSource = {
  id: 'card-1',
  user_id: 'student-legacy-1',
  entity_id: 'student-legacy-1',
  raw_carteirinha: { userId: 'student-legacy-1', registro: 'preserve' },
};
const mappedCard = sanitizeMigrationRow('carteirinhas', mappedCardSource, {
  validUserUids,
  studentUserUidById,
  cardFixes,
});
assert.equal(mappedCard.user_id, 'uid-live-1');
assert.equal(mappedCard.raw_carteirinha.userId, 'uid-live-1');
assert.equal(mappedCard.raw_carteirinha.registro, 'preserve');
assert.equal(mappedCardSource.user_id, 'student-legacy-1', 'source card must not be mutated');

const orphanCard = sanitizeMigrationRow('carteirinhas', {
  id: 'card-2',
  user_id: 'deleted-user-id',
  raw_carteirinha: { userId: 'deleted-user-id', registro: 'preserve' },
}, { validUserUids, studentUserUidById, cardFixes });
assert.equal(orphanCard.user_id, 'deleted-user-id');
assert.equal(orphanCard.raw_carteirinha.userId, 'deleted-user-id');
assert.equal(orphanCard.raw_carteirinha.registro, 'preserve');
assert.deepEqual(cardFixes, { remapped: 1, unresolved: 1 });

const alreadyLinkedCard = sanitizeMigrationRow('carteirinhas', {
  id: 'card-3',
  user_id: 'uid-live-1',
  raw_carteirinha: { userId: 'uid-live-1' },
}, { validUserUids, studentUserUidById, cardFixes });
assert.equal(alreadyLinkedCard.user_id, 'uid-live-1');
assert.deepEqual(cardFixes, { remapped: 1, unresolved: 1 });


const historyConfig = sanitizeMigrationRow('system_configs', {
  key: 'studentAchievements',
  value: [{ alunoId: 'old-student', conquista: 'old-achievement' }],
});
assert.deepEqual(historyConfig.value, []);
const terminalLayout = sanitizeMigrationRow('system_configs', {
  key: 'terminal_presenca_layout',
  value: { columns: 3, showPhoto: true },
});
assert.deepEqual(terminalLayout.value, { columns: 3, showPhoto: true });

const oversizedPhoto = 'data:image/jpeg;base64,' + 'x'.repeat(500_100);
const compactPhoto = 'data:image/jpeg;base64,' + 'x'.repeat(100);
const auditSource = {
  raw_log: {
    user349: { nome: 'Preserve audit identity', fotoPerfil: oversizedPhoto },
    aluno1: { nome: 'Preserve student snapshot', fotoPerfil: compactPhoto },
  },
};
const auditFixes = { oversizedProfilePhotosRemoved: 0 };
const cleanAudit = sanitizeMigrationRow('audit_logs', auditSource, { auditFixes });
assert.equal(cleanAudit.raw_log.user349.fotoPerfil, null);
assert.equal(cleanAudit.raw_log.aluno1.fotoPerfil, compactPhoto);
assert.equal(cleanAudit.raw_log.user349.nome, 'Preserve audit identity');
assert.equal(auditSource.raw_log.user349.fotoPerfil, oversizedPhoto, 'source audit snapshot must not be mutated');
assert.equal(auditFixes.oversizedProfilePhotosRemoved, 1);


const backupSource = {
  raw_backup: {
    id: 'backup-1',
    backupType: 'reconciliation',
    timestamp: '2026-08-01T12:00:00.000Z',
    tablesIncluded: ['presencas', 'justificativas'],
    snapshots: { presencas: [{ id: 'old-presence' }], justificativas: [{ id: 'old-justification' }] },
    alunosAfetados: [{ id: 'student-1', rawStudent: { senha: 'not-to-copy-in-backup' } }],
    notificacoesParaRemover: [{ id: 'notification-1' }],
    justificativasParaRemover: [{ id: 'justification-1' }],
    metadata: { reason: 'test backup metadata remains' },
  },
};
const cleanBackup = sanitizeMigrationRow('backup_records', backupSource);
assert.equal(cleanBackup.raw_backup.id, 'backup-1');
assert.equal(cleanBackup.raw_backup.backupType, 'reconciliation');
assert.deepEqual(cleanBackup.raw_backup.tablesIncluded, ['presencas', 'justificativas']);
assert.deepEqual(cleanBackup.raw_backup.metadata, { reason: 'test backup metadata remains' });
for (const key of ['snapshots','alunosAfetados','notificacoesParaRemover','justificativasParaRemover','presencasParaRemover','antiEvasionParaRemover']) {
  assert.equal(Object.hasOwn(cleanBackup.raw_backup, key), false, 'old backup payload should be removed: ' + key);
}
assert.ok(backupSource.raw_backup.snapshots.presencas.length === 1, 'source backup must not be mutated');

console.log('D1 migration sanitization tests passed.');
