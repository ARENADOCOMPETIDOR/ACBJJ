import { Notification, NotificationReceipt, User, Student } from '../types';
import { replaceTemplatePlaceholders } from './retentionUtils';
import { getSaoPauloDateInfo } from './scheduleUtils';
import { formatProfessorDisplayName } from './professorUtils';

export function getUserKey(user: User | null): string {
  if (!user) return 'guest';
  return String(user.id || user.uid || user.email || user.nome || 'guest');
}

/**
 * Canonically checks whether a notification has already been viewed/read by the given user.
 */
export function isNotificationReadByUser(notif: Notification, user: User | null): boolean {
  if (!user || !notif) return false;
  const userKey = getUserKey(user);
  const readIds = getUserReadNotifIds(userKey);

  if (readIds.includes(notif.id)) return true;

  const userKeyStr = String(userKey).toLowerCase().trim();
  const userIdStr = user.id ? String(user.id).toLowerCase().trim() : '';
  const userEmailStr = user.email ? String(user.email).toLowerCase().trim() : '';
  const userUidStr = user.uid ? String(user.uid).toLowerCase().trim() : '';

  if (notif.lidaPor && Array.isArray(notif.lidaPor)) {
    const isLida = notif.lidaPor.some((k) => {
      const kStr = String(k).toLowerCase().trim();
      return (
        kStr === userKeyStr ||
        (userIdStr && kStr === userIdStr) ||
        (userEmailStr && kStr === userEmailStr) ||
        (userUidStr && kStr === userUidStr)
      );
    });
    if (isLida) return true;
  }

  if (notif.recibos && Array.isArray(notif.recibos)) {
    const receipt = notif.recibos.find((r) => {
      const rIdStr = String(r.userId).toLowerCase().trim();
      const rEmailStr = r.userEmail ? String(r.userEmail).toLowerCase().trim() : '';
      return (
        rIdStr === userKeyStr ||
        (userIdStr && rIdStr === userIdStr) ||
        (userEmailStr && (rIdStr === userEmailStr || rEmailStr === userEmailStr)) ||
        (userUidStr && rIdStr === userUidStr)
      );
    });
    if (receipt && (receipt.status === 'lido' || receipt.status === 'dispensado')) {
      return true;
    }
  }

  return false;
}

/**
 * Asynchronously sends mark-read confirmation to Cloud SQL server.
 */
export async function markNotificationAsReadRemotely(
  notifId: string,
  user: User | null,
  status: 'lido' | 'dispensado' = 'lido'
): Promise<void> {
  if (!notifId || !user) return;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = localStorage.getItem('arena_jwt_token') || sessionStorage.getItem('arena_jwt_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const userKey = getUserKey(user);
    const userNome = user.nome || 'Usuário';
    const userEmail = user.email || '';

    await fetch('/api/cloudsql/notificacoes/mark-read', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: notifId,
        userId: userKey,
        userNome,
        userEmail,
        status,
      }),
    });
  } catch (err) {
    console.warn('Notice syncing notification read status with Cloud SQL:', err);
  }
}

/**
 * Normalizes dates from various formats (YYYY-MM-DD, DD/MM/YYYY, YYYY, ISO string)
 * into standard YYYY-MM-DD for reliable lexical comparison.
 */
export function normalizeDateToISO(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  if (
    !s ||
    s.toLowerCase() === 'sem expiração' ||
    s.toLowerCase() === 'sem_expiracao' ||
    s.toLowerCase() === 'indeterminada' ||
    s.toLowerCase() === 'permanente' ||
    s.toLowerCase() === 'null' ||
    s.toLowerCase() === 'undefined'
  ) {
    return null;
  }

  // DD/MM/YYYY (e.g. "31/12/2099" or "01/01/2099")
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(s)) {
    const parts = s.split('/');
    const d = parts[0].padStart(2, '0');
    const m = parts[1].padStart(2, '0');
    const y = parts[2].substring(0, 4);
    return `${y}-${m}-${d}`;
  }

  // YYYY-MM-DD
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(s)) {
    const parts = s.split('-');
    const y = parts[0];
    const m = parts[1].padStart(2, '0');
    const d = parts[2].substring(0, 2).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Pure Year (e.g. "2099")
  if (/^\d{4}$/.test(s)) {
    return `${s}-12-31`;
  }

  // Fallback via Date parsing
  const parsed = Date.parse(s);
  if (!isNaN(parsed)) {
    const dt = new Date(parsed);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return s;
}

/**
 * Checks if a communication has reached its end/expiration date.
 * If semExpiracao is true, or dataFim is missing/empty/permanente, it NEVER expires.
 */
export function isCommunicationExpired(notif: Notification, currentDateStr?: string): boolean {
  if (notif.semExpiracao === true) return false;
  if (!notif.dataFim || !String(notif.dataFim).trim()) return false;

  const endIso = normalizeDateToISO(notif.dataFim);
  if (!endIso) return false;

  const today = currentDateStr || getSaoPauloDateInfo().dateStr;
  const todayIso = normalizeDateToISO(today) || today;

  return endIso < todayIso;
}

/**
 * Checks if a persistent communication is currently active.
 */
export function isCommunicationActive(notif: Notification, currentDateStr?: string): boolean {
  if (notif.arquivada) return false;
  if (notif.ativo === false) return false;
  if (notif.status === 'Arquivada' || notif.status === 'Desativada') return false;
  if (isCommunicationExpired(notif, currentDateStr)) return false;
  return true;
}

/**
 * Legacy soft-delete helper maintained for backwards compatibility.
 */
export function getUserDeletedNotifIds(userKey: string): string[] {
  try {
    const saved = localStorage.getItem(`arena_deleted_notifs_${userKey}`);
    return saved ? JSON.parse(saved) : [];
  } catch (e) {
    return [];
  }
}

/**
 * Legacy compatibility stub. Returns updated array of deleted IDs for local cache.
 */
export function deleteUserNotification(userKey: string, notifId: string): string[] {
  const current = getUserDeletedNotifIds(userKey);
  if (!current.includes(notifId)) {
    const updated = [...current, notifId];
    try {
      localStorage.setItem(`arena_deleted_notifs_${userKey}`, JSON.stringify(updated));
    } catch (e) {
      console.warn(e);
    }
    return updated;
  }
  return current;
}

/**
 * Legacy compatibility stub.
 */
export function deleteAllUserNotifications(userKey: string, notifIds: string[]): string[] {
  const current = getUserDeletedNotifIds(userKey);
  const updated = Array.from(new Set([...current, ...notifIds]));
  try {
    localStorage.setItem(`arena_deleted_notifs_${userKey}`, JSON.stringify(updated));
  } catch (e) {
    console.warn(e);
  }
  return updated;
}

export function getUserReadNotifIds(userKey: string): string[] {
  try {
    const saved = localStorage.getItem(`arena_read_notifs_${userKey}`);
    return saved ? JSON.parse(saved) : [];
  } catch (e) {
    return [];
  }
}

export function markUserNotifsAsRead(userKey: string, notifIds: string[]): string[] {
  const current = getUserReadNotifIds(userKey);
  const updated = Array.from(new Set([...current, ...notifIds]));
  try {
    localStorage.setItem(`arena_read_notifs_${userKey}`, JSON.stringify(updated));
  } catch (e) {
    console.warn(e);
  }
  return updated;
}

/**
 * Personalizes notification text and title by replacing dynamic placeholders
 * ({{nome}}, {{turma}}, {{faixa}}, {{professor}}, {{academia}}, etc.)
 * with the target user's context.
 */
export function personalizeNotificationForUser(
  notif: Notification,
  user: User | null,
  students: Student[] = []
): Notification {
  if (!user) return notif;

  // Find matching student record if available for rich context
  const student = students.find(
    (s) =>
      (user.id && s.usuarioId && Number(s.usuarioId) === Number(user.id)) ||
      (user.cpf && s.cpf && user.cpf.replace(/\D/g, '') === s.cpf.replace(/\D/g, '')) ||
      (user.email && s.email && user.email.toLowerCase() === s.email.toLowerCase())
  );

  const placeholderData = {
    nome: user.nome || student?.nome || 'Atleta',
    turma: user.turma || student?.turma || 'Geral',
    faixa: user.faixa || student?.faixa || 'sua graduação',
    professor: formatProfessorDisplayName(user.professorResponsavelNome || student?.professorResponsavelNome, 'Professor Yuri Cruz'),
    academia: 'Arena ACBJJ',
    horario: user.turma || student?.turma || 'Horário habitual',
  };

  const hasPlaceholders = (text?: string) => text && /\{\{[a-zA-Z0-9_-]+\}\}/.test(text);

  if (!hasPlaceholders(notif.texto) && !hasPlaceholders(notif.titulo)) {
    return notif;
  }

  return {
    ...notif,
    titulo: notif.titulo ? replaceTemplatePlaceholders(notif.titulo, placeholderData) : notif.titulo,
    texto: notif.texto ? replaceTemplatePlaceholders(notif.texto, placeholderData) : notif.texto,
  };
}

/**
 * Filters and resolves active notifications intended for a specific user,
 * evaluating both traditional notifications and persistent/welcome broadcasts dynamically.
 */
export function getUserScopedNotifications(
  notificacoes: Notification[],
  user: User | null,
  includeArchived: boolean = false,
  students: Student[] = []
): Notification[] {
  if (!user || !notificacoes || notificacoes.length === 0) return [];

  const userKey = getUserKey(user);
  const deletedIds = getUserDeletedNotifIds(userKey);
  const todayStr = getSaoPauloDateInfo().dateStr;

  const uName = (user.nome || '').toLowerCase().trim();
  const uEmail = (user.email || '').toLowerCase().trim();
  const uType = (user.tipo || '').toLowerCase().trim();
  const uId = user.id ? String(user.id).toLowerCase().trim() : '';

  const scoped = notificacoes.filter((n) => {
    if (!n.id) return false;

    // Ignore soft-deleted IDs if any lingering in storage
    if (deletedIds.includes(n.id)) return false;

    // Filter out archived unless explicitly requested
    if (!includeArchived && n.arquivada) return false;

    // Check if communication is persistent
    const isPersistent =
      n.tipoComunicacao === 'boas_vindas' ||
      n.tipoComunicacao === 'institucional_persistente' ||
      n.tipoPersistencia === 'boas_vindas' ||
      n.tipoPersistencia === 'institucional_persistente' ||
      n.tipoPersistencia === 'todos_inclusive_futuros' ||
      n.audienceType === 'todos_inclusive_futuros' ||
      n.audienceType === 'novos_usuarios_primeiro_login' ||
      n.audienceType === 'institucional_persistente' ||
      n.semExpiracao === true ||
      (n.categoria && n.categoria.toLowerCase() === 'boas-vindas') ||
      (n.categoria && n.categoria.toLowerCase() === 'institucional');

    // Check expiration and active state for persistent items
    if (isPersistent) {
      if (isCommunicationExpired(n, todayStr)) {
        return false;
      }
      if (n.ativo === false || n.status === 'Desativada') {
        return false;
      }
    }

    // Check display rules for the user
    const isAlreadyRead = isNotificationReadByUser(n, user);

    if (n.regraExibicao === 'uma_vez' && isAlreadyRead) {
      // If display rule is 'uma_vez' and user already completed/read it,
      // do not present as active notification unless archived view is requested
      if (!includeArchived) return false;
    }

    // Persistent welcome messages target all non-admin users or new users
    if (
      n.tipoComunicacao === 'boas_vindas' ||
      n.tipoPersistencia === 'boas_vindas' ||
      n.audienceType === 'novos_usuarios_primeiro_login' ||
      (n.categoria && n.categoria.toLowerCase() === 'boas-vindas')
    ) {
      return true;
    }

    // Persistent institutional notices target all users
    if (
      n.tipoComunicacao === 'institucional_persistente' ||
      n.tipoPersistencia === 'institucional_persistente' ||
      n.tipoPersistencia === 'todos_inclusive_futuros' ||
      n.audienceType === 'todos_inclusive_futuros' ||
      n.audienceType === 'institucional_persistente' ||
      (n.categoria && n.categoria.toLowerCase() === 'institucional')
    ) {
      return true;
    }

    const rawTarget = (n.para || n.publicoAlvo || '').toLowerCase().trim();
    // Normalize target by removing emojis and extra symbols
    const target = rawTarget.replace(/[^\w\s\u00C0-\u017F]/gi, ' ').replace(/\s+/g, ' ').trim();

    // Universal broadcasts
    if (
      target.includes('todos') ||
      target.includes('todos os') ||
      target.includes('enviar para todos') ||
      target.includes('geral') ||
      target.includes('institucional') ||
      target.includes('atletas ativos') ||
      rawTarget.includes('todos_inclusive_futuros') ||
      rawTarget.includes('novos_usuarios_primeiro_login') ||
      rawTarget.includes('institucional_persistente')
    ) {
      return true;
    }

    // Direct recipient match by name, email or ID
    if (
      (uName && (target === uName || rawTarget === uName)) ||
      (uEmail && (target === uEmail || rawTarget === uEmail)) ||
      (uId && (target === uId || rawTarget === uId))
    ) {
      return true;
    }

    // Role specific
    if (uType === 'aluno') {
      return (
        target.includes('aluno') ||
        target.includes('atletas') ||
        (n.faixaTarget && user.faixa && n.faixaTarget.toLowerCase() === user.faixa.toLowerCase()) ||
        (n.turma && user.turma && n.turma.toLowerCase() === user.turma.toLowerCase())
      );
    } else if (uType === 'professor' || uType === 'instrutor') {
      return (
        target.includes('professor') ||
        target.includes('instrutor') ||
        target.includes('professores') ||
        target.includes('instrutores')
      );
    } else if (uType === 'arbitro') {
      return target.includes('arbitro') || target.includes('árbitro') || target.includes('arbitros') || target.includes('árbitros');
    } else if (uType === 'secretaria') {
      return target.includes('secretaria');
    } else if (uType === 'financeiro') {
      return target.includes('financeiro');
    } else if (uType === 'admin') {
      return true; // Admin sees all system notifications
    }

    return false;
  });

  // Personalize each scoped notification with the user's details
  return scoped.map((n) => personalizeNotificationForUser(n, user, students));
}

export function getUserUnreadCount(
  notificacoes: Notification[],
  user: User | null,
  students: Student[] = []
): number {
  if (!user) return 0;
  const scopedNotifs = getUserScopedNotifications(notificacoes, user, false, students);

  return scopedNotifs.filter((n) => {
    return !isNotificationReadByUser(n, user);
  }).length;
}

/**
 * Returns active welcome messages that a given user has not acknowledged yet.
 */
export function getPendingWelcomeMessagesForUser(
  notificacoes: Notification[],
  user: User | null,
  students: Student[] = []
): Notification[] {
  if (!user) return [];
  const userKey = getUserKey(user);
  const readIds = getUserReadNotifIds(userKey);
  const todayStr = getSaoPauloDateInfo().dateStr;

  return notificacoes
    .filter((n) => {
      const isWelcome =
        n.tipoComunicacao === 'boas_vindas' ||
        n.tipoPersistencia === 'boas_vindas' ||
        n.audienceType === 'novos_usuarios_primeiro_login' ||
        (n.categoria && n.categoria.toLowerCase() === 'boas-vindas');

      if (!isWelcome) return false;
      if (!isCommunicationActive(n, todayStr)) return false;

      // Check if user has already read / dismissed this welcome message
      const isRead =
        readIds.includes(n.id) ||
        (n.lidaPor && n.lidaPor.includes(userKey)) ||
        (n.recibos && n.recibos.some((r) => String(r.userId) === userKey));

      return !isRead;
    })
    .map((n) => personalizeNotificationForUser(n, user, students));
}

/**
 * Returns active urgent/important persistent notices that a given user has not acknowledged yet.
 */
export function getPendingPersistentNoticesForUser(
  notificacoes: Notification[],
  user: User | null,
  students: Student[] = []
): Notification[] {
  if (!user) return [];
  const userKey = getUserKey(user);
  const readIds = getUserReadNotifIds(userKey);
  const todayStr = getSaoPauloDateInfo().dateStr;

  return notificacoes
    .filter((n) => {
      const isPersistentNotice =
        n.semExpiracao === true ||
        n.tipoComunicacao === 'institucional_persistente' ||
        n.tipoPersistencia === 'institucional_persistente' ||
        n.audienceType === 'institucional_persistente' ||
        n.audienceType === 'todos_inclusive_futuros';

      if (!isPersistentNotice) return false;
      if (!isCommunicationActive(n, todayStr)) return false;
      if (n.prioridade !== 'Urgente' && n.prioridade !== 'Importante') return false;

      const isRead =
        readIds.includes(n.id) ||
        (n.lidaPor && n.lidaPor.includes(userKey)) ||
        (n.recibos && n.recibos.some((r) => String(r.userId) === userKey));

      return !isRead;
    })
    .map((n) => personalizeNotificationForUser(n, user, students));
}

/**
 * Registers an individual audit receipt when a user views or reads a notification.
 */
export function recordNotificationReceipt(
  notificacoes: Notification[],
  notifId: string,
  user: User,
  status: 'visualizado' | 'lido' | 'dispensado' = 'lido'
): Notification[] {
  const userKey = getUserKey(user);
  const nowIso = new Date().toISOString();

  // Also cache to local read ids
  markUserNotifsAsRead(userKey, [notifId]);

  // Sync to Cloud SQL in background
  markNotificationAsReadRemotely(notifId, user, status === 'dispensado' ? 'dispensado' : 'lido').catch(() => {});

  return notificacoes.map((n) => {
    if (n.id === notifId) {
      const readers = n.lidaPor || [];
      const currentRecibos = n.recibos || [];

      const updatedReaders = readers.includes(userKey) ? readers : [...readers, userKey];

      const existingReceiptIndex = currentRecibos.findIndex((r) => String(r.userId) === userKey);
      let updatedRecibos: NotificationReceipt[];

      if (existingReceiptIndex >= 0) {
        updatedRecibos = [...currentRecibos];
        updatedRecibos[existingReceiptIndex] = {
          ...updatedRecibos[existingReceiptIndex],
          userNome: user.nome || updatedRecibos[existingReceiptIndex].userNome,
          userEmail: user.email || updatedRecibos[existingReceiptIndex].userEmail,
          readAt: status === 'lido' || status === 'dispensado' ? nowIso : updatedRecibos[existingReceiptIndex].readAt,
          status,
        };
      } else {
        const newReceipt: NotificationReceipt = {
          userId: user.id || user.email || userKey,
          userNome: user.nome,
          userEmail: user.email,
          displayedAt: nowIso,
          readAt: status === 'lido' || status === 'dispensado' ? nowIso : undefined,
          status,
        };
        updatedRecibos = [...currentRecibos, newReceipt];
      }

      return {
        ...n,
        visualizacoes: (n.visualizacoes || 0) + 1,
        lidaPor: updatedReaders,
        recibos: updatedRecibos,
        novosUsuariosAlcancados: (n.novosUsuariosAlcancados || 0) + (readers.includes(userKey) ? 0 : 1),
      };
    }
    return n;
  });
}

/**
 * Calculates real-time metrics for persistent communications and welcome messages.
 */
export function calculatePersistentMetrics(
  notificacoes: Notification[],
  usuarios: User[] = [],
  alunos: Student[] = []
) {
  const todayStr = getSaoPauloDateInfo().dateStr;

  const persistentes = notificacoes.filter(
    (n) =>
      n.tipoComunicacao === 'institucional_persistente' ||
      n.tipoPersistencia === 'institucional_persistente' ||
      n.tipoPersistencia === 'todos_inclusive_futuros' ||
      n.audienceType === 'todos_inclusive_futuros' ||
      n.audienceType === 'institucional_persistente'
  );

  const boasVindas = notificacoes.filter(
    (n) =>
      n.tipoComunicacao === 'boas_vindas' ||
      n.tipoPersistencia === 'boas_vindas' ||
      n.audienceType === 'novos_usuarios_primeiro_login' ||
      (n.categoria && n.categoria.toLowerCase() === 'boas-vindas')
  );

  const persistentesAtivas = persistentes.filter((n) => isCommunicationActive(n, todayStr));
  const boasVindasAtivas = boasVindas.filter((n) => isCommunicationActive(n, todayStr));

  // Calculate unique users reached across persistent communications
  const reachedUserIds = new Set<string>();
  persistentes.concat(boasVindas).forEach((n) => {
    (n.lidaPor || []).forEach((uKey) => reachedUserIds.add(String(uKey)));
    (n.recibos || []).forEach((r) => reachedUserIds.add(String(r.userId)));
  });

  // Calculate new users who viewed welcome messages
  const welcomeReadersCount = new Set<string>();
  boasVindas.forEach((n) => {
    (n.lidaPor || []).forEach((uKey) => welcomeReadersCount.add(String(uKey)));
    (n.recibos || []).forEach((r) => welcomeReadersCount.add(String(r.userId)));
  });

  const totalBaseUsuarios = Math.max(usuarios.length, alunos.length);

  return {
    totalPersistentes: persistentes.length,
    persistentesAtivasCount: persistentesAtivas.length,
    totalBoasVindas: boasVindas.length,
    boasVindasAtivasCount: boasVindasAtivas.length,
    totalUsuariosAlcancados: reachedUserIds.size,
    totalNovosUsuariosVisualizaram: welcomeReadersCount.size,
    totalBaseUsuarios,
    taxaAlcance: totalBaseUsuarios > 0 ? Math.round((reachedUserIds.size / totalBaseUsuarios) * 100) : 0,
  };
}

// --- DEFINITIVE PERMANENT DELETION & MAINTENANCE HELPERS ---

/**
 * Permanently removes a notification by ID from the central notification array.
 */
export function permanentlyDeleteNotification(notificacoes: Notification[], notifId: string): Notification[] {
  return notificacoes.filter((n) => n.id !== notifId);
}

/**
 * Permanently removes multiple notifications by ID list.
 */
export function permanentlyDeleteMultipleNotifications(notificacoes: Notification[], notifIds: string[]): Notification[] {
  const set = new Set(notifIds);
  return notificacoes.filter((n) => !set.has(n.id));
}

/**
 * Permanently removes notifications of a specific category.
 */
export function permanentlyDeleteByCategory(notificacoes: Notification[], categoria: string): Notification[] {
  if (categoria === 'Todas') return [];
  const catLower = categoria.toLowerCase().trim();
  return notificacoes.filter((n) => (n.categoria || 'Aviso').toLowerCase().trim() !== catLower);
}

/**
 * Permanently removes notifications older than a given number of days.
 */
export function permanentlyDeleteByAge(notificacoes: Notification[], days: number): Notification[] {
  const now = Date.now();
  const maxAgeMs = days * 24 * 60 * 60 * 1000;

  return notificacoes.filter((n) => {
    let itemDate = now;
    if (n.data) {
      const parsed = Date.parse(n.data);
      if (!isNaN(parsed)) {
        itemDate = parsed;
      }
    }
    return now - itemDate < maxAgeMs;
  });
}

/**
 * Permanently removes notifications matching a specific read status.
 */
export function permanentlyDeleteByReadStatus(
  notificacoes: Notification[],
  isRead: boolean,
  userKey: string
): Notification[] {
  const readIds = new Set(getUserReadNotifIds(userKey));

  return notificacoes.filter((n) => {
    const itemIsRead = n.status === 'Lida' || readIds.has(n.id) || (n.lidaPor && n.lidaPor.includes(userKey));
    return isRead ? !itemIsRead : itemIsRead;
  });
}

/**
 * Toggles the archived state of a notification.
 */
export function toggleArchiveNotification(notificacoes: Notification[], notifId: string): Notification[] {
  return notificacoes.map((n) => {
    if (n.id === notifId) {
      const isArchived = !n.arquivada;
      return {
        ...n,
        arquivada: isArchived,
        status: isArchived ? 'Arquivada' : 'Enviada',
      };
    }
    return n;
  });
}

/**
 * Toggles the active/paused state of a persistent communication without deleting records.
 */
export function togglePersistentActive(notificacoes: Notification[], notifId: string): Notification[] {
  return notificacoes.map((n) => {
    if (n.id === notifId) {
      const newActive = n.ativo === false ? true : false;
      return {
        ...n,
        ativo: newActive,
        status: newActive ? 'Ativa' : 'Desativada',
      };
    }
    return n;
  });
}

/**
 * Records a user view/read on a notification.
 */
export function markNotificationViewed(
  notificacoes: Notification[],
  notifId: string,
  userKey: string
): Notification[] {
  return notificacoes.map((n) => {
    if (n.id === notifId) {
      const readers = n.lidaPor || [];
      if (!readers.includes(userKey)) {
        return {
          ...n,
          visualizacoes: (n.visualizacoes || 0) + 1,
          lidaPor: [...readers, userKey],
          status: 'Lida',
        };
      }
    }
    return n;
  });
}

