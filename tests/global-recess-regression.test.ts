import { getCancelledClassesForStudent, isAulaCancelada, isClassOccurrenceAttendanceRequired } from '../src/utils/aulasCanceladasUtils.js';
import type { AulaCancelada } from '../src/types.js';

const recesso: AulaCancelada = {
  id: 'recesso-geral-2026-12-24',
  turmaId: '*',
  turmaNome: 'TODAS AS TURMAS',
  data: '2026-12-24',
  dataFim: '2027-01-03',
  motivo: 'Recesso geral da academia',
  status: 'cancelada',
  canceladoPorId: 'admin',
  canceladoPorNome: 'Administração',
  canceladoPorTipo: 'admin',
  criadoEm: '2026-12-25T05:00:00.000Z',
};

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log('PASS:', message);
}

assert(
  isAulaCancelada('turma-manha', '2026-12-24', '07:00', [recesso]) !== null &&
    isAulaCancelada('turma-noite', '2026-12-24', '20:00', [recesso]) !== null,
  'Recesso geral bloqueia qualquer turma e horário na data selecionada',
);

assert(
  isClassOccurrenceAttendanceRequired({
    turmaId: 'turma-noite',
    turmaNome: 'TREINO NOTURNO',
    date: '2026-12-24',
    horario: '20:00',
    aulasCanceladasList: [recesso],
  }).attendanceRequired === false,
  'Dia de recesso não exige check-in nem pode gerar falta automática',
);

assert(
  isAulaCancelada('turma-noite', '2027-01-02', '20:00', [recesso]) !== null,
  'O recesso por período também protege os dias intermediários',
);

assert(
  isClassOccurrenceAttendanceRequired({
    date: '2026-12-24',
    aulasCanceladasList: [recesso],
  }).attendanceRequired === false,
  'Recesso global bloqueia a presença mesmo quando o registro não informa turma',
);

const suspensoesNoMeioDoRecesso = getCancelledClassesForStudent(
  { id: 'aluno-1', turma: 'turma-noite' },
  { id: 'aluno-1', turma: 'turma-noite' },
  [],
  [],
  '2027-01-02',
  [recesso],
);
assert(
  suspensoesNoMeioDoRecesso.length === 1 && suspensoesNoMeioDoRecesso[0].dateStr === '2027-01-02',
  'A área do aluno reconhece o período de recesso também nos dias intermediários',
);

assert(
  isAulaCancelada('turma-noite', '2027-01-04', '20:00', [recesso]) === null,
  'O bloqueio termina após a data final do período',
);

const recessoRetirado: AulaCancelada = {
  ...recesso,
  status: 'revertida',
  revertidoEm: '2026-12-25T06:00:00.000Z',
};

assert(
  isClassOccurrenceAttendanceRequired({
    turmaId: 'turma-noite',
    date: '2026-12-24',
    horario: '20:00',
    aulasCanceladasList: [recessoRetirado],
  }).attendanceRequired === true,
  'Retirar o recesso reativa a exigência normal de presença',
);

console.log('Todos os testes do calendário de recesso passaram.');
