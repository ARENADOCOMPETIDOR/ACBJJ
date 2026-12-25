import { getCancelledClassesForStudent, getGlobalAcademyRecessForDate, isAulaCancelada, isClassOccurrenceAttendanceRequired, isGlobalAcademyRecessForDate, isGlobalAcademyRecessCancellation } from '../src/utils/aulasCanceladasUtils.js';
import type { AulaCancelada } from '../src/types.js';
import { filterGlobalCalendarCancellations } from '../api/_lib/global-calendar-scope.js';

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

const recessoTerminal = getGlobalAcademyRecessForDate('2027-01-02', [recesso]);
assert(
  Boolean(recessoTerminal) &&
    recessoTerminal?.data === '2026-12-24' &&
    recessoTerminal?.dataFim === '2027-01-03',
  'O terminal consegue obter as datas inicial e final do recesso ativo',
);

assert(
  isGlobalAcademyRecessForDate('2027-01-02', [recesso]),
  'O recesso geral ativo é reconhecido em qualquer data incluída no intervalo',
);

assert(
  isGlobalAcademyRecessCancellation(recesso),
  'O registro de recesso geral é identificado como não reversível pelo calendário',
);


assert(
  !isGlobalAcademyRecessForDate('2027-01-04', [recesso]),
  'O recesso geral deixa de suprimir avisos depois da data final',
);

const globalSingleDayCancellation: AulaCancelada = {
  ...recesso,
  id: 'cancelamento-geral-2026-12-24',
  data: '2026-12-24',
  dataFim: '2026-12-24',
  motivo: 'Manutenção extraordinária da academia',
};
assert(
  !isGlobalAcademyRecessForDate('2026-12-24', [globalSingleDayCancellation]),
  'Cancelamento global comum continua elegível ao aviso de aula cancelada',
);

assert(
  !isGlobalAcademyRecessCancellation(globalSingleDayCancellation),
  'Cancelamento global comum não é confundido com recesso e continua reversível',
);

const normalClassCancellation: AulaCancelada = {
  ...globalSingleDayCancellation,
  id: 'cancelamento-turma-2026-12-24',
  turmaId: 'turma-noite',
  turmaNome: 'TREINO NOTURNO',
  motivo: 'Aula cancelada por manutenção',
};
assert(
  !isGlobalAcademyRecessCancellation(normalClassCancellation),
  'Cancelamentos comuns de turma continuam elegíveis à reversão',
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

assert(
  !isGlobalAcademyRecessCancellation(recessoRetirado),
  'Um registro de recesso já revertido não é tratado como bloqueio ativo',
);


const otherTurmaCancellation = {
  id: 'cancelamento-turma-alheia',
  turmaId: 'turma-outra',
  turmaNome: 'TURMA OUTRA',
  data: '2026-12-24',
  motivo: 'Aula cancelada',
  status: 'cancelada',
};
const studentCalendar = filterGlobalCalendarCancellations(
  [recesso, otherTurmaCancellation],
  () => false
);
assert(
  studentCalendar.length === 1 && studentCalendar[0].id === recesso.id,
  'O estado do aluno recebe o recesso global, mas não recebe cancelamento de turma alheia',
);
const professorCalendar = filterGlobalCalendarCancellations(
  [recesso, otherTurmaCancellation],
  (row) => row.id === otherTurmaCancellation.id
);
assert(
  professorCalendar.length === 2,
  'Professor recebe o recesso global e também cancelamento das turmas autorizadas',
);

console.log('Todos os testes do calendário de recesso passaram.');
