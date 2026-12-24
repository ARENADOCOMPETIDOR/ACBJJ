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

const untouched = sanitizeMigrationRow('users', { raw_user: { senha: 'keep', notificacoes: [] } });
assert.deepEqual(untouched.raw_user, { senha: 'keep', notificacoes: [] });

console.log('D1 migration sanitization tests passed.');
