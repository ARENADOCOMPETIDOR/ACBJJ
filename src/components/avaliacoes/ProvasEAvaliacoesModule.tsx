import React, { useState, useEffect, useMemo } from 'react';
import { getAuthHeaders } from '../../utils/authHeaders';
import {
  Student,
  ClassUnit,
  CheckinRequest,
  SentExam,
  User,
  EvaluationCycle,
  EvaluationSettings,
  StudentEvaluationRecord,
  AulaCancelada,
} from '../../types';
import {
  DEFAULT_EVALUATION_SETTINGS,
  DEFAULT_INITIAL_CYCLE,
  safeStorageParse,
  sanitizarEProtegerCriterios,
} from './evaluationUtils';
import {
  canAccessProvasTeoricas,
  canManageEvaluationSettings,
  isInstructor,
  isStrictAdmin,
} from '../../utils/authorizationUtils';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';
import AbaAvaliacoes from './AbaAvaliacoes';
import AbaDashboard from './AbaDashboard';
import AbaHistorico from './AbaHistorico';
import AbaConfiguracoes from './AbaConfiguracoes';
import ProvasPane from '../ProvasPane';
import StaffExamsSection from './StaffExamsSection';
import AvaliacoesProfessoresAdminPane from './AvaliacoesProfessoresAdminPane';
import AbaResultadosProvas from './AbaResultadosProvas';
import {
  Award,
  BarChart3,
  Archive,
  Settings,
  BookOpen,
  ClipboardList,
  FileSpreadsheet,
  Users,
} from 'lucide-react';

interface ProvasEAvaliacoesModuleProps {
  currentUser: User;
  alunos: Student[];
  turmas: ClassUnit[];
  usuarios?: User[];
  checkinsConfirmados?: CheckinRequest[];
  provasEnviadas?: SentExam[];
  onSaveAvaliacaoLegacy?: (alunoId: number, media: number, detalheAvaliacao?: any) => void;
  onEnviarProva?: (novaProva: SentExam) => Promise<boolean> | boolean | void;
  onRemoverProva?: (id: number) => void;
  onLancarNotaProva?: (provaId: number, alunoId: number, nota: number) => Promise<boolean> | boolean | void;
  onLiberarRefazerProva?: (provaId: number, alunoId: number) => void;
  onRefreshExamOnRelease?: (examId: number) => Promise<SentExam | null | void> | void;
  initialTab?: 'provas' | 'avaliacoes' | 'dashboard' | 'historico' | 'resultadosProvas' | 'configuracoes' | 'minhasProvas' | 'avaliacoesEquipe';
  aulasCanceladas?: AulaCancelada[];
  onUpdateAulasCanceladas?: (items: AulaCancelada[]) => Promise<void>;
}

export default function ProvasEAvaliacoesModule({
  currentUser,
  alunos,
  turmas,
  usuarios = [],
  checkinsConfirmados = [],
  provasEnviadas = [],
  onSaveAvaliacaoLegacy,
  onEnviarProva,
  onRemoverProva,
  onLancarNotaProva,
  onLiberarRefazerProva,
  onRefreshExamOnRelease,
  initialTab,
  aulasCanceladas = [],
  onUpdateAulasCanceladas,
}: ProvasEAvaliacoesModuleProps) {
  // Filter EXCLUSIVELY approved students (REGRA 3 & REGRA 5)
  const approvedAlunos = useMemo(() => {
    return alunos.filter((a) => {
      // Must not be inactive/unapproved
      if (a.ativo === false && a.usuarioId !== null && a.usuarioId !== undefined) {
        return false;
      }
      // Check linked user profile strictly by usuarioId
      let matchedUser: User | undefined;
      if (a.usuarioId != null) {
        matchedUser = usuarios.find((u) => Number(u.id) === Number(a.usuarioId));
      }

      if (matchedUser) {
        if (matchedUser.tipo !== 'aluno') return false; // Exclude admin, professor, instrutor
        if (!matchedUser.aprovado) return false; // Exclude pending
      }

      // Exclude Uri Cruz / Admin accounts from Provas & Avaliações
      const isUriOrAdmin =
        (a.nome && (a.nome.toUpperCase().includes('URI CRUZ') || a.nome.toUpperCase().includes('YURI CRUZ') || a.nome.toUpperCase().includes('ADMINISTRADOR'))) ||
        (a.email && (a.email.includes('admin') || a.email.includes('uricruz')));
      if (isUriOrAdmin) return false;

      return true;
    });
  }, [alunos, usuarios]);
  const canAccessProvas = canAccessProvasTeoricas(currentUser);
  const canAccessConfig = canManageEvaluationSettings(currentUser);
  const isAdminMaster = isStrictAdmin(currentUser);
  const canTakeStaffExams = !isAdminMaster && (currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');

  // Top Active Tab inside Provas e Avaliações
  const [activeTab, setActiveTab] = useState<
    'provas' | 'avaliacoes' | 'dashboard' | 'historico' | 'resultadosProvas' | 'configuracoes' | 'minhasProvas' | 'avaliacoesEquipe'
  >(() => {
    if (initialTab === 'minhasProvas' && canTakeStaffExams) return 'minhasProvas';
    if (initialTab === 'avaliacoesEquipe' && isAdminMaster) return 'avaliacoesEquipe';
    if (initialTab === 'resultadosProvas' && canAccessProvas) return 'resultadosProvas';
    if (initialTab) return initialTab;
    return 'avaliacoes';
  });

  useEffect(() => {
    if (initialTab === 'minhasProvas' && canTakeStaffExams) {
      setActiveTab('minhasProvas');
    } else if (initialTab === 'avaliacoesEquipe' && isAdminMaster) {
      setActiveTab('avaliacoesEquipe');
    } else if (initialTab === 'resultadosProvas' && canAccessProvas) {
      setActiveTab('resultadosProvas');
    }
  }, [initialTab, canTakeStaffExams, isAdminMaster, canAccessProvas]);

  // Ensure activeTab is valid for current role
  useEffect(() => {
    if (activeTab === 'provas' && !canAccessProvas) {
      setActiveTab('avaliacoes');
    }
    if (activeTab === 'resultadosProvas' && !canAccessProvas) {
      setActiveTab('avaliacoes');
    }
    if (activeTab === 'configuracoes' && !canAccessConfig) {
      setActiveTab('avaliacoes');
    }
    if (activeTab === 'minhasProvas' && !canTakeStaffExams) {
      setActiveTab('avaliacoes');
    }
    if (activeTab === 'avaliacoesEquipe' && !isAdminMaster) {
      setActiveTab('avaliacoes');
    }
  }, [activeTab, canAccessProvas, canAccessConfig, canTakeStaffExams, isAdminMaster]);

  // Cycles State
  const [cycles, setCycles] = useState<EvaluationCycle[]>(() => {
    const loaded = safeStorageParse<EvaluationCycle[]>('arena_avaliacoes_ciclos', [DEFAULT_INITIAL_CYCLE]);
    if (!loaded || loaded.length === 0) {
      return [DEFAULT_INITIAL_CYCLE];
    }
    return loaded.map((c) => {
      if (c.status === 'ativo' && (c.nome === '1º Semestre 2026' || c.dataInicio === '2026-01-01')) {
        return {
          ...c,
          id: 'ciclo-2026-2',
          nome: '2º Semestre 2026',
          dataInicio: '2026-08-01',
        };
      }
      return c;
    });
  });

  // Settings State
  const [settings, setSettings] = useState<EvaluationSettings>(() => {
    const raw = safeStorageParse('arena_avaliacoes_config', DEFAULT_EVALUATION_SETTINGS);
    return {
      ...DEFAULT_EVALUATION_SETTINGS,
      ...raw,
      notaMinima: Number(raw?.notaMinima ?? 7.0),
      frequenciaMinima: Number(raw?.frequenciaMinima ?? 75),
      criterios: sanitizarEProtegerCriterios(raw?.criterios),
    };
  });

  // Evaluation Records State
  const [records, setRecords] = useState<StudentEvaluationRecord[]>(() => {
    return safeStorageParse('arena_avaliacoes_registros', []);
  });

  // Fetch from Cloud SQL on mount to make PostgreSQL single source of truth
  useEffect(() => {
    let mounted = true;

    async function loadCloudSQLData() {
      try {
        const [cyclesRes, evalsRes, settingsRes] = await Promise.all([
          fetch('/api/cloudsql/evaluation-cycles', { headers: getAuthHeaders() }).then((r) => r.ok ? r.json() : null),
          fetch('/api/cloudsql/evaluations', { headers: getAuthHeaders() }).then((r) => r.ok ? r.json() : null),
          fetch('/api/cloudsql/evaluation-settings', { headers: getAuthHeaders() }).then((r) => r.ok ? r.json() : null),
        ]);

        if (mounted) {
          if (cyclesRes?.cycles && Array.isArray(cyclesRes.cycles) && cyclesRes.cycles.length > 0) {
            setCycles(cyclesRes.cycles);
          }
          if (evalsRes?.evaluations && Array.isArray(evalsRes.evaluations) && evalsRes.evaluations.length > 0) {
            const sanitized = evalsRes.evaluations.map((ev: any) => ({
              ...ev,
              alunoId: Number(ev.alunoId),
              mediaFinal: Number(ev.mediaFinal || 0),
              frequenciaPercent: Number(ev.frequenciaPercent || 0),
              teoriaConceitosNota: ev.teoriaConceitosNota !== undefined && ev.teoriaConceitosNota !== null ? Number(ev.teoriaConceitosNota) : undefined,
            }));
            setRecords(sanitized);
          }
          if (settingsRes?.settings && typeof settingsRes.settings === 'object') {
            const raw = settingsRes.settings;
            setSettings({
              ...DEFAULT_EVALUATION_SETTINGS,
              ...raw,
              notaMinima: Number(raw.notaMinima ?? 7.0),
              frequenciaMinima: Number(raw.frequenciaMinima ?? 75),
              criterios: sanitizarEProtegerCriterios(raw.criterios),
            });
          }
        }
      } catch (err) {
        console.warn('Could not load evaluation data directly from Cloud SQL endpoints:', err);
      }
    }

    loadCloudSQLData();
    return () => { mounted = false; };
  }, []);

  // Sync to LocalStorage as secondary local cache
  useEffect(() => {
    try {
      localStorage.setItem('arena_avaliacoes_ciclos', JSON.stringify(cycles));
    } catch (e) {
      console.warn(e);
    }
  }, [cycles]);

  useEffect(() => {
    try {
      localStorage.setItem('arena_avaliacoes_config', JSON.stringify(settings));
    } catch (e) {
      console.warn(e);
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem('arena_avaliacoes_registros', JSON.stringify(records));
    } catch (e) {
      console.warn(e);
    }
  }, [records]);

  // Active Cycle
  const activeCycle = useMemo(() => {
    const active = cycles.find((c) => c.status === 'ativo');
    if (active) return active;
    // Fallback if none is active
    return cycles[0] || DEFAULT_INITIAL_CYCLE;
  }, [cycles]);

  // Handle Saving an Evaluation
  const handleSaveRecord = (
    rec: StudentEvaluationRecord,
    andNext?: boolean
  ) => {
    const sanitizedRec: StudentEvaluationRecord = {
      ...rec,
      alunoId: Number(rec.alunoId),
      mediaFinal: Number(rec.mediaFinal || 0),
      frequenciaPercent: Number(rec.frequenciaPercent || 0),
      teoriaConceitosNota: rec.teoriaConceitosNota !== undefined && rec.teoriaConceitosNota !== null ? Number(rec.teoriaConceitosNota) : undefined,
    };

    setRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === sanitizedRec.id || (r.alunoId === sanitizedRec.alunoId && r.cicloId === sanitizedRec.cicloId));
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = sanitizedRec;
        return copy;
      }
      return [sanitizedRec, ...prev];
    });

    // Save directly to Cloud SQL
    fetch('/api/cloudsql/evaluations/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(sanitizedRec),
    }).catch((err) => console.error('Error saving evaluation in Cloud SQL:', err));

    // Keep legacy App.tsx state in sync so student list mediaGeral updates
    if (onSaveAvaliacaoLegacy) {
      onSaveAvaliacaoLegacy(sanitizedRec.alunoId, sanitizedRec.mediaFinal, sanitizedRec);
    }
  };

  // Handle Updating Settings
  const handleUpdateSettings = (newSettings: EvaluationSettings) => {
    const safe: EvaluationSettings = {
      ...newSettings,
      notaMinima: Number(newSettings.notaMinima ?? 7.0),
      frequenciaMinima: Number(newSettings.frequenciaMinima ?? 75),
      criterios: sanitizarEProtegerCriterios(newSettings.criterios),
    };
    setSettings(safe);

    fetch('/api/cloudsql/evaluation-settings/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(safe),
    }).catch((err) => console.error('Error saving evaluation settings in Cloud SQL:', err));
  };

  // Handle Encerrar Ciclo
  const handleEncerrarCiclo = (novoCicloNome: string) => {
    const nowIso = getSaoPauloDateInfo().dateStr;

    // 1. Mark current active cycle as archived/encerrado
    const updatedArchivedCycle: EvaluationCycle = {
      ...activeCycle,
      status: 'encerrado' as const,
      dataFim: nowIso,
      dataEncerramento: nowIso,
      encerradoPor: currentUser?.nome || 'Administrador',
    };

    const updatedCycles = cycles.map((c) => {
      if (c.id === activeCycle.id) {
        return updatedArchivedCycle;
      }
      return c;
    });

    // 2. Create new active cycle
    const newCycle: EvaluationCycle = {
      id: `ciclo-${Date.now()}`,
      nome: novoCicloNome,
      status: 'ativo',
      dataInicio: nowIso,
    };

    setCycles([newCycle, ...updatedCycles]);

    // Persist both cycles to Cloud SQL
    fetch('/api/cloudsql/evaluation-cycles/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(updatedArchivedCycle),
    }).catch((err) => console.error('Error archiving cycle in Cloud SQL:', err));

    fetch('/api/cloudsql/evaluation-cycles/save', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(newCycle),
    }).catch((err) => console.error('Error creating new cycle in Cloud SQL:', err));

    alert(`O ciclo "${activeCycle.nome}" foi encerrado e arquivado no histórico. O novo ciclo "${novoCicloNome}" já está ativo!`);
  };

  // Handle Reabrir Ciclo
  const handleReabrirCiclo = (cicloId: string) => {
    let targetCycle: EvaluationCycle | undefined;
    setCycles((prev) =>
      prev.map((c) => {
        if (c.id === cicloId) {
          targetCycle = { ...c, status: 'ativo' as const };
          return targetCycle;
        }
        return c;
      })
    );

    if (targetCycle) {
      fetch('/api/cloudsql/evaluation-cycles/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(targetCycle),
      }).catch((err) => console.error('Error reopening cycle in Cloud SQL:', err));
    }

    alert('Ciclo reaberto com sucesso!');
  };

  // Callback when a turma card is clicked on Dashboard to filter that turma on Avaliações tab
  const handleSelectTurmaForEvaluation = (turmaNome: string) => {
    setActiveTab('avaliacoes');
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* TOP FIVE MAIN TABS NAVIGATION */}
      <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-nowrap sm:overflow-x-auto gap-2 bg-[#141414] p-2 rounded-3xl border border-neutral-800 shadow-xl w-full max-w-none">
        {canAccessProvas && (
          <button
            type="button"
            onClick={() => setActiveTab('provas')}
            className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap ${
              activeTab === 'provas'
                ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
                : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span className="truncate">Provas Teóricas</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('avaliacoes')}
          className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap ${
            activeTab === 'avaliacoes'
              ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
              : 'text-neutral-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Award className="w-4 h-4 shrink-0" />
          <span className="truncate">Avaliações</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap ${
            activeTab === 'dashboard'
              ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
              : 'text-neutral-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" />
          <span className="truncate">Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('historico')}
          className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap ${
            activeTab === 'historico'
              ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
              : 'text-neutral-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Archive className="w-4 h-4 shrink-0" />
          <span className="truncate">Histórico</span>
        </button>

        {canAccessProvas && (
          <button
            type="button"
            onClick={() => setActiveTab('resultadosProvas')}
            className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap ${
              activeTab === 'resultadosProvas'
                ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
                : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span className="truncate">Resultados das Provas</span>
          </button>
        )}

        {canTakeStaffExams && (
          <button
            type="button"
            onClick={() => setActiveTab('minhasProvas')}
            className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap ${
              activeTab === 'minhasProvas'
                ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
                : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span className="truncate">Minhas Provas</span>
          </button>
        )}

        {isAdminMaster && (
          <button
            type="button"
            onClick={() => setActiveTab('avaliacoesEquipe')}
            className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap ${
              activeTab === 'avaliacoesEquipe'
                ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
                : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">Avaliações da Equipe</span>
          </button>
        )}

        {canAccessConfig && (
          <button
            type="button"
            onClick={() => setActiveTab('configuracoes')}
            className={`flex items-center justify-center gap-2 py-3 px-3 sm:px-4 rounded-2xl text-xs font-black transition cursor-pointer text-center sm:shrink-0 sm:whitespace-nowrap col-span-2 sm:col-span-1 ${
              activeTab === 'configuracoes'
                ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
                : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="truncate">Configurações</span>
          </button>
        )}
      </div>

      {/* RENDER ACTIVE TAB */}
      {activeTab === 'provas' && canAccessProvas && (
        <ProvasPane
          alunos={approvedAlunos}
          turmas={turmas}
          usuarios={usuarios}
          provasEnviadas={provasEnviadas}
          onEnviarProva={onEnviarProva!}
          onRemoverProva={onRemoverProva!}
          onLancarNotaProva={onLancarNotaProva}
          onLiberarRefazerProva={onLiberarRefazerProva}
          activeCycle={activeCycle}
          currentUser={currentUser}
        />
      )}

      {activeTab === 'minhasProvas' && canTakeStaffExams && (
        <StaffExamsSection
          currentUser={currentUser}
          provasEnviadas={provasEnviadas}
          onRefreshExamOnRelease={onRefreshExamOnRelease}
        />
      )}

      {activeTab === 'avaliacoesEquipe' && isAdminMaster && (
        <AvaliacoesProfessoresAdminPane
          currentUser={currentUser}
          provasEnviadas={provasEnviadas}
          usuarios={usuarios}
        />
      )}

      {activeTab === 'avaliacoes' && (
        <AbaAvaliacoes
          alunos={approvedAlunos}
          turmas={turmas}
          activeCycle={activeCycle}
          settings={settings}
          records={records}
          checkinsConfirmados={checkinsConfirmados}
          provasEnviadas={provasEnviadas}
          currentUser={currentUser}
          currentUserNome={currentUser?.nome}
          currentUserId={currentUser?.id}
          onSaveRecord={handleSaveRecord}
          onEnviarProva={onEnviarProva}
          onRemoverProva={onRemoverProva}
          onLancarNotaProva={onLancarNotaProva}
        />
      )}

      {activeTab === 'dashboard' && (
        <AbaDashboard
          alunos={approvedAlunos}
          turmas={turmas}
          activeCycle={activeCycle}
          settings={settings}
          records={records}
          checkinsConfirmados={checkinsConfirmados}
          onSelectTurmaForEvaluation={handleSelectTurmaForEvaluation}
        />
      )}

      {activeTab === 'historico' && (
        <AbaHistorico
          cycles={cycles}
          records={records}
          settings={settings}
        />
      )}

      {activeTab === 'resultadosProvas' && canAccessProvas && (
        <AbaResultadosProvas
          currentUser={currentUser}
          provasEnviadas={provasEnviadas}
        />
      )}

      {activeTab === 'configuracoes' && (
        <AbaConfiguracoes
          currentUser={currentUser}
          activeCycle={activeCycle}
          allCycles={cycles}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onEncerrarCiclo={handleEncerrarCiclo}
          onReabrirCiclo={handleReabrirCiclo}
          aulasCanceladas={aulasCanceladas}
          onUpdateAulasCanceladas={onUpdateAulasCanceladas}
        />
      )}
    </div>
  );
}
