/**
 * STORAGE CACHE UTILITY — LIGHTWEIGHT DTO CACHING & QUOTA SAFETY
 * 
 * Regra Arquitetural:
 * - CLOUD SQL = Fonte de verdade oficial de todos os dados
 * - REACT STATE = Estado da interface
 * - localStorage = Cache leve, opcional e descartável (apenas DTOs essenciais)
 * 
 * NUNCA armazenar no localStorage:
 * - Imagens, Base64 (data:image/...)
 * - rawUser, rawAluno, rawProfessor
 * - Documentos, PDFs, Contratos, Blobs
 * - Históricos massivos duplicados
 */

export interface LightweightUserCache {
  id: number | string;
  uid?: string;
  nome: string;
  email: string;
  tipo: string;
  aprovado?: boolean;
  status?: string;
  cpf?: string;
  isCpfProvisorio?: boolean;
  professorResponsavelId?: number | null;
  professorResponsavelNome?: string;
  turmaId?: string;
  turma?: string;
  dataInicioTreino?: string;
  dataCadastro?: string;
  dataNascimento?: string;
  whatsapp?: string;
  faixa?: string;
}

export interface LightweightStudentCache {
  id: number | string;
  usuarioId?: number | string | null;
  userId?: string;
  nome: string;
  email?: string;
  cpf?: string;
  faixa?: string;
  graduacao?: string;
  turma?: string;
  turmaId?: string;
  dataInicioTreino?: string;
  dataCadastro?: string;
  professorResponsavelId?: number | null;
  professorResponsavelNome?: string;
  status?: string;
  ativo?: boolean;
  tipo?: string;
  whatsapp?: string;
  dataNascimento?: string;
}

export interface LightweightProfessorCache {
  id: number | string;
  nome: string;
  email?: string;
  tipo?: string;
  aprovado?: boolean;
  faixa?: string;
}

// In-memory fallback if localStorage is disabled or completely unavailable
const memoryFallbackStore: Record<string, string> = {};

/**
 * Projeta um objeto de Usuário para um DTO leve, removendo fotos, rawUser e objetos pesados.
 */
export function toLightweightUser(u: any): LightweightUserCache | null {
  if (!u || typeof u !== 'object') return null;
  return {
    id: u.id,
    uid: u.uid ? String(u.uid) : (u.id !== undefined && u.id !== null ? String(u.id) : undefined),
    nome: u.nome || u.name || 'Usuário',
    email: u.email || '',
    tipo: u.tipo || 'aluno',
    aprovado: u.aprovado !== undefined ? Boolean(u.aprovado) : true,
    status: u.status || 'ativo',
    cpf: u.cpf ? String(u.cpf).trim() : '',
    isCpfProvisorio: u.isCpfProvisorio ? Boolean(u.isCpfProvisorio) : undefined,
    professorResponsavelId: u.professorResponsavelId !== undefined ? u.professorResponsavelId : null,
    professorResponsavelNome: u.professorResponsavelNome || '',
    turmaId: u.turmaId ? String(u.turmaId) : '',
    turma: u.turma || '',
    dataInicioTreino: u.dataInicioTreino || '',
    dataCadastro: u.dataCadastro || '',
    dataNascimento: u.dataNascimento || '',
    whatsapp: u.whatsapp || u.telefone || '',
    faixa: u.faixa || u.graduacao || '',
  };
}

/**
 * Projeta um objeto de Aluno para um DTO leve, removendo fotos, checkins, rawStudent e documentos.
 */
export function toLightweightStudent(s: any): LightweightStudentCache | null {
  if (!s || typeof s !== 'object') return null;
  return {
    id: s.id,
    usuarioId: s.usuarioId !== undefined ? s.usuarioId : null,
    userId: s.userId ? String(s.userId) : (s.id !== undefined && s.id !== null ? String(s.id) : undefined),
    nome: s.nome || 'Aluno Arena',
    email: s.email || '',
    cpf: s.cpf ? String(s.cpf).trim() : '',
    faixa: s.faixa || s.graduacao || 'Branca',
    graduacao: s.graduacao || s.faixa || 'Branca',
    turma: s.turma || '',
    turmaId: s.turmaId ? String(s.turmaId) : '',
    dataInicioTreino: s.dataInicioTreino || s.dataCadastro || '',
    dataCadastro: s.dataCadastro || '',
    professorResponsavelId: s.professorResponsavelId !== undefined ? s.professorResponsavelId : null,
    professorResponsavelNome: s.professorResponsavelNome || '',
    status: s.status || (s.ativo ? 'ativo' : 'pendente'),
    ativo: s.ativo !== undefined ? Boolean(s.ativo) : true,
    tipo: s.tipo || 'aluno',
    whatsapp: s.whatsapp || s.telefone || '',
    dataNascimento: s.dataNascimento || '',
  };
}

/**
 * Projeta um objeto de Professor para um DTO leve.
 */
export function toLightweightProfessor(p: any): LightweightProfessorCache | null {
  if (!p || typeof p !== 'object') return null;
  return {
    id: p.id,
    nome: p.nome || 'Professor',
    email: p.email || '',
    tipo: p.tipo || 'professor',
    aprovado: p.aprovado !== undefined ? Boolean(p.aprovado) : true,
    faixa: p.faixa || '',
  };
}

/**
 * Lista de chaves legadas ou pesadas que NUNCA devem ocupar o localStorage.
 */
export const BLOATED_STORAGE_KEYS = [
  'arena_carteirinha_credentials',
  'arena_carteirinha_usuarios',
  'arena_carteirinha_auth_logs',
  'arena_usuarios_master',
  'arena_alunos_master',
  'arena_usuarios',
  'arena_carousel',
  'arena_publicidades',
  'arena_noticias',
  'arena_videos',
  'arena_live_streams',
  'arena_provas',
  'arena_certificados',
  'arena_student_documents',
  'arena_contratos_oficiais',
  'arena_contrato_aceites',
  'arena_audit_logs',
  'arena_health_records',
  'arena_anti_evasion_alerts',
  'arena_timeline_events',
  'arena_teacher_ai_analyses',
  'arena_student_goals',
  'arena_student_achievements',
  'arena_crm_interactions',
  'arena_digital_contracts',
  'arena_user_digital_documents',
  'arena_backup_records',
  'arena_mensalidades',
  'arena_campanhas',
  'arena_message_templates',
  'arena_registros_renovacao',
  'arena_registros_retencao',
  'arena_aulas_experimentais',
  'arena_confronto_inscricoes',
  'arena_confronto_campeonatos',
  'arena_presencas',
  'arena_state',
  'arena_data',
  'usuarios',
  'alunos',
  'professores',
  'contratosOficiais',
  'contratoAceites',
  'publicidades',
  'carouselFotos',
  'studentDocuments',
];

/**
 * Remove proativamente caches legados e pesados do localStorage.
 */
export function purgeAllBloatedStorageKeys(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    for (const key of BLOATED_STORAGE_KEYS) {
      try {
        localStorage.removeItem(key);
      } catch {}
    }

    // Verificar se chaves existentes contêm base64 ou dados pesados antigos
    const keysToCheck = ['arena_users', 'arena_alunos', 'arena_professores'];
    for (const k of keysToCheck) {
      try {
        const raw = localStorage.getItem(k);
        if (raw) {
          if (raw.includes('data:image') || raw.includes('rawUser') || raw.includes('rawAluno') || raw.length > 300000) {
            localStorage.removeItem(k);
          }
        }
      } catch {}
    }
  } catch (err) {
    console.warn('[Storage Cache] Non-blocking cleanup notice:', err);
  }
}

/**
 * Grava de forma segura no localStorage com fallback gracioso em caso de QuotaExceededError.
 */
export function safeSetStorageItem(key: string, value: string): boolean {
  memoryFallbackStore[key] = value;
  if (typeof window === 'undefined' || !window.localStorage) return true;

  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err: any) {
    console.warn(`[Storage Quota Safety] Aviso controlado ao salvar "${key}":`, err?.message || err);
    // Limpeza de emergência preventiva
    purgeAllBloatedStorageKeys();
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (retryErr) {
      console.warn(`[Storage Quota Safety] Persistência local ignorada para "${key}". Dados mantidos na memória e Cloud SQL como fonte de verdade.`);
      return false;
    }
  }
}

/**
 * Lê do localStorage com fallback para o armazenamento em memória.
 */
export function safeGetStorageItem(key: string): string | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const val = localStorage.getItem(key);
      if (val !== null) return val;
    } catch (e) {
      console.warn(`[Storage Quota Safety] Notice reading "${key}":`, e);
    }
  }
  return memoryFallbackStore[key] || null;
}

/**
 * Persiste o cache DTO leve de Usuários (`arena_users`).
 */
export function persistLightweightUsersCache(users: any[]): void {
  if (!Array.isArray(users)) return;
  try {
    const lightList = users
      .map(toLightweightUser)
      .filter((u): u is LightweightUserCache => u !== null);
    safeSetStorageItem('arena_users', JSON.stringify(lightList));
  } catch (e) {
    console.warn('[Storage Cache] Notice persisting arena_users:', e);
  }
}

/**
 * Persiste o cache DTO leve de Alunos (`arena_alunos`).
 */
export function persistLightweightAlunosCache(students: any[]): void {
  if (!Array.isArray(students)) return;
  try {
    const lightList = students
      .map(toLightweightStudent)
      .filter((s): s is LightweightStudentCache => s !== null);
    safeSetStorageItem('arena_alunos', JSON.stringify(lightList));
  } catch (e) {
    console.warn('[Storage Cache] Notice persisting arena_alunos:', e);
  }
}

/**
 * Persiste o cache DTO leve de Professores (`arena_professores`).
 */
export function persistLightweightProfessoresCache(professores: any[]): void {
  if (!Array.isArray(professores)) return;
  try {
    const lightList = professores
      .map(toLightweightProfessor)
      .filter((p): p is LightweightProfessorCache => p !== null);
    safeSetStorageItem('arena_professores', JSON.stringify(lightList));
  } catch (e) {
    console.warn('[Storage Cache] Notice persisting arena_professores:', e);
  }
}

/**
 * Recupera o cache DTO leve de Usuários.
 */
export function getLightweightUsersCache(): LightweightUserCache[] | null {
  try {
    const raw = safeGetStorageItem('arena_users') || safeGetStorageItem('arena_usuarios');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .map(toLightweightUser)
      .filter((u): u is LightweightUserCache => u !== null);
  } catch {
    return null;
  }
}

/**
 * Recupera o cache DTO leve de Alunos.
 */
export function getLightweightAlunosCache(): LightweightStudentCache[] | null {
  try {
    const raw = safeGetStorageItem('arena_alunos');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .map(toLightweightStudent)
      .filter((s): s is LightweightStudentCache => s !== null);
  } catch {
    return null;
  }
}

/**
 * Recupera o cache DTO leve de Professores.
 */
export function getLightweightProfessoresCache(): LightweightProfessorCache[] | null {
  try {
    const raw = safeGetStorageItem('arena_professores');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .map(toLightweightProfessor)
      .filter((p): p is LightweightProfessorCache => p !== null);
  } catch {
    return null;
  }
}

// Execução imediata da limpeza na avaliação do módulo
purgeAllBloatedStorageKeys();
