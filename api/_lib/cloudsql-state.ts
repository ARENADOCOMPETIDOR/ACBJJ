import { eq } from 'drizzle-orm';
import { getTurmaBusinessSignature } from './turma-dedup.js';
import { db, pool, ensureSchema, ensureProvasEnviadasSchema, isDatabaseConfigured, isConnectionError } from './db.js';
import * as schema from './schema.js';
import {
  INITIAL_USERS,
  INITIAL_STUDENTS,
  INITIAL_PROFESSORS,
  INITIAL_TURMAS,
  INITIAL_TRAINING_SCHEDULES,
  INITIAL_GRADE,
  INITIAL_NEWS,
  INITIAL_VIDEOS,
  INITIAL_CAROUSEL_FOTOS,
  INITIAL_LIVE_STREAMS,
  INITIAL_REWARDS,
} from './initial-data.js';
import { CONTRATOS_INICIAIS } from '../../src/data/contratosOficiais.js';
import { runServerAbsenceReconciliation } from './absence-reconciliation-service.js';
import { syncAndNormalizeExamRows } from './exam-schedule-service.js';

export const defaultState: Record<string, any> = {
  usuarios: INITIAL_USERS,
  alunos: INITIAL_STUDENTS,
  professores: INITIAL_PROFESSORS,
  turmas: INITIAL_TURMAS,
  trainingSchedules: INITIAL_TRAINING_SCHEDULES,
  grade: INITIAL_GRADE,
  noticias: INITIAL_NEWS,
  videos: INITIAL_VIDEOS,
  carouselFotos: INITIAL_CAROUSEL_FOTOS,
  liveStreams: [],
  contratosOficiais: CONTRATOS_INICIAIS,
  recompensas: INITIAL_REWARDS,
  gratificacoesRecompensas: INITIAL_REWARDS,
  resgatesRecompensas: [],
  aulasExperimentais: [],
  carteirinhasCoringa: [],
  competidoresExperimentais: [],

  checkinsPendentes: [],
  checkinsConfirmados: [],
  professorCheckins: [],
  justificativasFaltas: [],
  carteirinhasMap: {},
  notificacoes: [],
  publicidades: []¶»§q«^