// [ACBJJ Oficial] App Principal: EliminaÃ§Ã£o de Fallback Otimista de Aceites e Estado Server-Owned
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Zap, MapPin, CalendarDays } from 'lucide-react';
import {
  User,
  Student,
  Professor,
  ClassUnit,
  NewsItem,
  VideoItem,
  CertificateItem,
  Notification,
  CheckinRequest,
  SentExam,
  TrainingSchedule,
  PublicidadeItem,
  JustificativaFalta,
  RecuperacaoSenha,
  AulaExperimental,
  LiveStreamItem,
  AuditLog,
  HealthRecord,
  AntiEvasionAlert,
  TimelineEvent,
  TeacherAiAnalysis,
  StudentGoal,
  StudentAchievement,
  CrmInteraction,
  DigitalContract,
  UserDigitalDocument,
  BackupRecord,
  OfficialContract,
  ContractAcceptanceRecord,
  ProfessorCheckinRecord,
  MensalidadeAluno,
  isAdultPerson,
  calculatePersonAge,
  UserRole,
  Campaign,
  MessageTemplate,
  RenewalRecord,
  RetentionRecord,
  StudentDocumentItem,
  OperationalTask,
  CalendarEventItem,
  getRandomHonorQuote,
  HistoricoMedalha,
  stripTurmaFields,
} from './types';
import { sanitizeDocumentsForStorage, migrateLegacyDocuments, deleteDocumentFromServer, saveDocumentToServer } from './services/documentService';
import { CONTRATOS_INICIAIS } from './data/contratosOficiais';
import { mergeOfficialContracts } from './utils/officialDocumentRequirements';
import { hasPublicChampionshipLive } from './utils/liveStreamProviderUtils';
import { stableStringify, getStabl¶»§q«^