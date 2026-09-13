import { getPersonCandidateTurmas, resolveCarteirinhaRelationship, isFictitiousTurma } from '../src/utils/carteirinhaUtils';
import { User, Student, ClassUnit } from '../src/types';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

console.log('--- Running Carteirinha Fixed Turma Regression Tests ---');

// 1. Test isFictitiousTurma
assert(isFictitiousTurma('Todas as Turmas') === true, 'Todas as Turmas should be fictitious');
assert(isFictitiousTurma('TODAS') === true, 'TODAS should be fictitious');
assert(isFictitiousTurma('Nenhuma') === true, 'Nenhuma should be fictitious');
assert(isFictitiousTurma('Jiu-Jitsu Noite') === false, 'Jiu-Jitsu Noite is a real turma');

// Sample turmas
const turmas: ClassUnit[] = [
  { id: 't1', nome: 'Jiu-Jitsu Manhã', horario: '08:00', diaSemana: 'Seg/Qua/Sex' },
  { id: 't2', nome: 'Jiu-Jitsu Noite', horario: '19:30', diaSemana: 'Ter/Qui' },
  { id: 't3', nome: 'Competição Kids', horario: '17:00', diaSemana: 'Seg/Qua' },
];

// Sample student linked to t1 and t2
const studentWith2Turmas: Student = {
  id: 101,
  nome: 'Lucas Silva',
  turmaIds: ['t1', 't2'],
  turmas: ['Jiu-Jitsu Manhã', 'Jiu-Jitsu Noite'],
  turma: 'Jiu-Jitsu Manhã / Jiu-Jitsu Noite',
} as any;

const userWith2Turmas: User = {
  id: 101,
  nome: 'Lucas Silva',
  tipo: 'aluno',
  email: 'lucas@test.com',
} as any;

// 2. Test candidate extraction
const candidates = getPersonCandidateTurmas(userWith2Turmas, studentWith2Turmas, turmas);
assert(candidates.length === 2, `Expected 2 candidates, got ${candidates.length}`);
assert(candidates[0].id === 't1' && candidates[1].id === 't2', 'Candidates should match t1 and t2');

// 3. Test default resolution (no fixed turma)
const resDefault = resolveCarteirinhaRelationship(userWith2Turmas, studentWith2Turmas, turmas);
assert(resDefault.isTurmaFixada === false, 'Default resolution should have isTurmaFixada = false');
assert(
  resDefault.turmaNome.toUpperCase().includes('MANHÃ') && resDefault.turmaNome.toUpperCase().includes('NOITE'),
  'Default should contain both turmas'
);

// 4. Test fixed turma resolution
const studentWithFixedTurma: Student = {
  ...studentWith2Turmas,
  carteirinhaTurmaFixadaId: 't2',
};
const resFixed = resolveCarteirinhaRelationship(userWith2Turmas, studentWithFixedTurma, turmas);
assert(resFixed.isTurmaFixada === true, 'Resolution should report isTurmaFixada = true');
assert(resFixed.turmaNome.toUpperCase() === 'JIU-JITSU NOITE', `Expected JIU-JITSU NOITE, got: ${resFixed.turmaNome}`);
assert(resFixed.turmaId === 't2', `Expected turmaId = t2, got: ${resFixed.turmaId}`);

// 5. Test fixed turma on User object (e.g. Professor / Instrutor)
const profTurma1: ClassUnit = { id: 'pt1', nome: 'Avançados Noite', horario: '20:00', professorId: 202 };
const profTurma2: ClassUnit = { id: 'pt2', nome: 'Iniciantes Tarde', horario: '15:00', professorId: 202 };
const profTurmas = [profTurma1, profTurma2];

const profUser: User = {
  id: 202,
  nome: 'Prof. Carlos Rocha',
  tipo: 'professor',
  email: 'carlos@test.com',
  carteirinhaTurmaFixadaId: 'pt1',
} as any;

const profCandidates = getPersonCandidateTurmas(profUser, null, profTurmas);
assert(profCandidates.length === 2, `Professor should have 2 candidate turmas, got ${profCandidates.length}`);

const resProf = resolveCarteirinhaRelationship(profUser, null, profTurmas);
assert(resProf.isTurmaFixada === true, 'Professor should have fixed turma');
assert(resProf.turmaNome.toUpperCase() === 'AVANÇADOS NOITE', `Professor fixed turma should be Avançados Noite, got ${resProf.turmaNome}`);

// 6. Test invalid fixed turma id fallback
const studentWithInvalidFixed: Student = {
  ...studentWith2Turmas,
  carteirinhaTurmaFixadaId: 'non-existent-id',
};
const resFallback = resolveCarteirinhaRelationship(userWith2Turmas, studentWithInvalidFixed, turmas);
assert(resFallback.isTurmaFixada === false, 'Fallback should have isTurmaFixada = false');
assert(resFallback.turmaNome.toUpperCase().includes('MANHÃ'), 'Should fall back gracefully to default');

console.log(' All Carteirinha Fixed Turma Regression Tests PASSED!');
