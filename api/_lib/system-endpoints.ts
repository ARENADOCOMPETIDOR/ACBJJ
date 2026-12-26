// [ACBJJ Oficial] ProteÃ§Ãµes de Estado Global e Bloqueio de GravaÃ§Ã£o Direta de Aceites
import type { Request, Response } from 'express';
import crypto from 'crypto';
import { pool, isDatabaseUrlConfigured, checkSchemaExists } from './db.js';
import { fetchStateFromCloudSQL, defaultState } from './cloudsql-state.js';
import { migrateDataToCloudSQL } from './migration.js';
import { resolveRequestAuth } from './campeonato-admin-service.js';
import {
  filterChampionshipsForOrganizer,
  filterInscricoesForOrganizer,
} from './campeonato-isolation-shield.js';
import { resolveExamCaller, sanitizeExamsForCaller } from './exam-schedule-service.js';
import { applyVerifiedGeneralAdminScope, getSystemStateHydrationScope } from './system-state-auth.js';
import { isStrictAdmin } from './auth.js';
import { filterGlobalCalendarCancellations } from './global-calendar-scope.js';

type SystemStateCaller = Awaited<ReturnType<typeof resolveExamCaller>>;

const PUBLIC_STATE_KEYS = [
  'grade',
  'noticias',
  'videos',
  'carouselFotos',
  // liveStreams Ã© carregado pelo endpoint prÃ³prio, que filtra a audiÃªncia e remove os dados SFU.
  'contratosOficiais',
  'recompensas',
  'gratificacoesRecompensas',
  'publicidades',
  'confrontoCampeonatos',
  'confrontoModalidades',
  'confrontoManutencao',
  'evaluationSettings',
  'themeKey',
  'logoApp',
];

const IDENTITY_FIELDS = [
  'id', 'uid', 'userId', 'usuarioId', 'alunoId', 'studentId', 'professorId',
  'ownerId', 'destinatarioId', 'created¶»§q«^