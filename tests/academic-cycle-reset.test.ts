import assert from 'node:assert/strict';
import { ACADEMIC_CYCLE_START_DATE, isWithinCurrentAcademicCycle } from '../src/utils/academicCycle.js';

assert.equal(ACADEMIC_CYCLE_START_DATE, '2027-01-11');
assert.equal(isWithinCurrentAcademicCycle('2026-12-31'), false);
assert.equal(isWithinCurrentAcademicCycle('2027-01-10'), false);
assert.equal(isWithinCurrentAcademicCycle('2027-01-11'), true);
assert.equal(isWithinCurrentAcademicCycle('2027-01-12'), true);
assert.equal(isWithinCurrentAcademicCycle(undefined), false);
assert.equal(isWithinCurrentAcademicCycle('data inválida'), false);

console.log('Testes de corte do ciclo acadêmico de 2027 passaram.');
