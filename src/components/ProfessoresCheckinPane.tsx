import React, { useState, useEffect, useMemo } from 'react';
import { User, ProfessorCheckinRecord, TrainingSchedule, Turma, JustificativaFaltaProfessor } from '../types';
import { getSaoPauloDateInfo, getProfessorClassesForToday } from '../utils/scheduleUtils';
import { getUserCredential } from '../utils/carteirinhaUtils';
import { normalizeText } from '../utils/operationalEligibility';
import { getAuthHeaders } from '../utils/authHeaders';
import { getCurrentUserPosition, validateLocationProximity, fetchActiveCheckinLocations } from '../utils/geoUtils';
import {
  Clock,
  CheckCircle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Search,
  Filter,
  Calendar,
  UserCheck,
  Award,
  Users,
  Eye,
  EyeOff,
  History,
  Check,
  X,
  Plus,
  ChevronDown,
  Shield,
  ShieldCheck,
  FileText,
  RotateCcw,
  Trash2,
  AlertTriangle,
  ScanLine,
  Loader2,
  MapPin,
} from 'lucide-react';

interface ProfessoresCheckinPaneProps {
  currentUser: User;
  professorCheckins: ProfessorCheckinRecord[];
  usuarios?: User[];
  trainingSchedules?: TrainingSchedule[];
  turmas?: Turma[] | any[];
  onAddCheckin: (record: ProfessorCheckinRecord) => void;
  onAprovarCheckin: (id: string, adminNome: string, adminId: number) => void;
  onRejeitarCheckin: (id: string, adminNome: string, adminId: number, motivo?: string) => void;
  onDeleteCheckin?: (id: string) => void;
  themeKey?: string;
}

export default function ProfessoresCheckinPane({
  currentUser,
  professorCheckins,
  usuarios = [],
  trainingSchedules = [],
  turmas = [],
  onAddCheckin,
  onAprovarCheckin,
  onRejeitarCheckin,
  onDeleteCheckin,
  themeKey = 'orange',
}: ProfessoresCheckinPaneProps) {
  const isAdmin =
    currentUser.tipo === 'admin' ||
    (currentUser.tipo as string) === 'administrador' ||
    currentUser.email === 'admin@admin.com';

  // Local Filter & Search States
  const [searchName, setSearchName] = useState('');
  const [filterCargo, setFilterCargo] = useState<'todos' | 'professor' | 'instrutor'>('todos');
  const [filterStatus, setFilterStatus] = useState<'todos' | 'PENDENTE' | 'CONFIRMADO' | 'REJEITADO'>('todos');
  const [filterData, setFilterData] = useState('');
  const [sortOrder, setSortOrder] = useState<'recentes' | 'antigos'>('recentes');

  // Modals States
  const [selectedDetails, setSelectedDetails] = useState<ProfessorCheckinRecord | null>(null);
  const [selectedUserHistory, setSelectedUserHistory] = useState<{ userId: string | number; nome: string } | null>(null);
  const [rejectingCheckinId, setRejectingCheckinId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [deletingRecord, setDeletingRecord] = useState<ProfessorCheckinRecord | null>(null);

  // Manual Attendance (Admin Only) states
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualDocenteId, setManualDocenteId] = useState<string>('');
  const [manualData, setManualData] = useState<string>(getSaoPauloDateInfo().dateStr);
  const [manualHorario, setManualHorario] = useState<string>('19:00');
  const [manualTurma, setManualTurma] = useState<string>('');
  const [manualJustificativa, setManualJustificativa] = useState<string>('');
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);

  const docentesDisponiveis = useMemo(() => {
    return (usuarios || [])
      .filter((u) => u.tipo === 'professor' || u.tipo === 'instrutor')
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [usuarios]);

  // Current Date / Time details
  const hojeStr = getSaoPauloDateInfo().dateStr;
  const anoMesStr = hojeStr.substring(0, 7);

  // Teacher personal filter states
  const [filterPeriodTeacher, setFilterPeriodTeacher] = useState<'todos' | '7dias' | '30dias'>('todos');
  const [filterStatusTeacher, setFilterStatusTeacher] = useState<'todos' | 'CONFIRMADO' | 'PENDENTE' | 'REJEITADO' | 'apenas_faltas'>('todos');
  const [showFaltasTeacher, setShowFaltasTeacher] = useState<boolean>(true);

  // Teacher Justificativas state
  const [justificativasTeacher, setJustificativasTeacher] = useState<JustificativaFaltaProfessor[]>(() => {
    try {
      const saved = localStorage.getItem('arena_justificativas_faltas_professor');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Physical turnstile / portaria attendance records for this teacher
  const [portariaPresencas, setPortariaPresencas] = useState<any[]>([]);

  useEffect(() => {
    const fetchJustificativas = async () => {
      try {
        const profId = currentUser?.id ? String(currentUser.id) : '';
        const res = await fetch(`/api/cloudsql/justificativas-faltas-professor${profId ? `?professorId=${encodeURIComponent(profId)}` : ''}`, { headers: getAuthHeaders() });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.justificativas)) {
            setJustificativasTeacher(json.justificativas);
            try {
              localStorage.setItem('arena_justificativas_faltas_professor', JSON.stringify(json.justificativas));
            } catch {}
          }
        }
      } catch (err) {
        console.warn('Failed to fetch teacher justificativas', err);
      }
    };

    fetchJustificativas();
  }, [currentUser?.id]);

  useEffect(() => {
    const fetchPresencas = async () => {
      try {
        const res = await fetch(`/api/cloudsql/presencas?limit=500`, { headers: getAuthHeaders() });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.presencas)) {
            const activeCred = getUserCredential('user', currentUser.id, currentUser, null);
            const activeAuthCode = (activeCred?.authCode || activeCred?.credentialId || '').toUpperCase();
            const activeCredId = (activeCred?.credentialId || '').toUpperCase();

            const targetUserId = currentUser?.id ? String(currentUser.id) : '';
            const targetUserUid = currentUser?.uid ? String(currentUser.uid) : '';
            const targetNomeClean = normalizeText(currentUser?.nome || '');
            const targetCpfClean = (currentUser?.cpf || '').replace(/\D/g, '');
            const isCpfValid = targetCpfClean.length === 11 && !/^(\d)\1{10}$/.test(targetCpfClean);

            const filtered = json.presencas.filter((p: any) => {
              const pCode = (p.carteirinhaCode || p.authCode || p.credentialId || p.rawCode || '').toUpperCase();
              const pNomeClean = normalizeText(p.nome || p.userNome || '');
              const pCpfClean = (p.cpf || '').replace(/\D/g, '');
              const pUserId = p.userId !== undefined && p.userId !== null ? String(p.userId) : '';
              const pUid = p.uid !== undefined && p.uid !== null ? String(p.uid) : '';

              // Reject legacy residual test codes and mismatched ghost records
              if (pCode === 'ACBJJ-TU81-IT5W') {
                return false;
              }

              // 1. Must match at least one account identifier
              const idMatches = (
                (targetUserId && pUserId && pUserId === targetUserId) ||
                (targetUserUid && pUid && pUid === targetUserUid)
              );

              const cpfMatches = isCpfValid && pCpfClean === targetCpfClean;

              if (!idMatches && !cpfMatches) {
                return false;
              }

              // 2. Anti-Ghost / Anti-Inheritance name verification
              if (pNomeClean && targetNomeClean) {
                const pFirst = pNomeClean.split(' ')[0];
                const targetFirst = targetNomeClean.split(' ')[0];
                if (pFirst && targetFirst && pFirst !== targetFirst && !targetNomeClean.includes(pFirst) && !pNomeClean.includes(targetFirst)) {
                  return false;
                }
              }

              // 3. Credential validation
              if (pCode && activeAuthCode && pCode !== activeAuthCode && pCode !== activeCredId) {
                if (p.faixaCargo && currentUser.faixa && p.faixaCargo !== currentUser.faixa && !p.faixaCargo.includes(currentUser.faixa)) {
                  return false;
                }
              }

              return true;
            });
            setPortariaPresencas(filtered);
          }
        }
      } catch (e) {}
    };

    fetchPresencas();

    const handleSync = () => {
      fetchPresencas();
    };

    window.addEventListener('arena_firestore_sync', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('arena_firestore_sync', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [currentUser.id, currentUser.cpf]);

  // Check if current user already registered checkin today
  const userCheckinHoje = professorCheckins.find(
    (c) => Number(c.usuarioId) === Number(currentUser.id) && c.data === hojeStr
  );

  // Registration Handler
  const [isLocating, setIsLocating] = useState(false);

  const handleRegistrarMinhaPresenca = async () => {
    if (userCheckinHoje) {
      alert(`⚠️ Você já registrou sua presença hoje (${hojeStr})!\nStatus atual: ${userCheckinHoje.status}`);
      return;
    }

    setIsLocating(true);

    try {
      // 1. Fetch active check-in locations
      const locations = await fetchActiveCheckinLocations();
      const activeLocations = (locations || []).filter((l) => l.ativo);

      // 2. Validate GPS coordinates if active locations exist
      if (activeLocations.length > 0) {
        let pos: GeolocationPosition;
        try {
          pos = await getCurrentUserPosition();
        } catch (geoErr: any) {
          setIsLocating(false);
          alert(geoErr?.message || 'LOCALIZAÇÃO NECESSÁRIA. Ative a permissão de localização no navegador para confirmar presença.');
          return;
        }

        const proxValidation = validateLocationProximity(
          pos.coords.latitude,
          pos.coords.longitude,
          activeLocations
        );

        if (!proxValidation.allowed) {
          setIsLocating(false);
          alert(proxValidation.message || 'FORA DA ÁREA DA ACADEMIA. Você precisa estar no local para confirmar presença.');
          return;
        }
      }

      const spInfo = getSaoPauloDateInfo();
      const horaFormatada = spInfo.timeStr;

      let cargoStr: 'professor' | 'instrutor' = 'professor';
      if (currentUser.tipo === 'instrutor' || currentUser.perfilLabel?.toLowerCase().includes('instrutor')) {
        cargoStr = 'instrutor';
      }

      const newRecord: ProfessorCheckinRecord = {
        id: `chk-prof-${currentUser.id}-${spInfo.dateStr}`,
        usuarioId: currentUser.id,
        nome: currentUser.nome,
        cargo: cargoStr,
        data: spInfo.dateStr,
        hora: horaFormatada,
        timestamp: Date.now(),
        status: 'PENDENTE',
      };

      onAddCheckin(newRecord);
      alert('✓ Presença registrada com sucesso!\nSua solicitação foi enviada ao Administrador Principal para homologação.');
    } catch (err: any) {
      console.error('Error during teacher checkin registration:', err);
      alert('⚠️ Ocorreu um erro ao processar sua presença. Tente novamente.');
    } finally {
      setIsLocating(false);
    }
  };

  // Rejection Submission Handler
  const handleConfirmRejection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingCheckinId) return;
    onRejeitarCheckin(
      rejectingCheckinId,
      currentUser.nome || 'Administrador',
      currentUser.id,
      rejectionReason.trim()
    );
    setRejectingCheckinId(null);
    setRejectionReason('');
    alert('Presença rejeitada e registrada com sucesso.');
  };

  const handleDeleteRecord = (record: ProfessorCheckinRecord) => {
    setDeletingRecord(record);
  };

  const confirmDelete = () => {
    if (deletingRecord && onDeleteCheckin) {
      onDeleteCheckin(deletingRecord.id);
      if (selectedDetails?.id === deletingRecord.id) {
        setSelectedDetails(null);
      }
      setDeletingRecord(null);
    }
  };

  const handleConfirmManualPresenca = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualDocenteId) {
      alert('Por favor, selecione o professor ou instrutor.');
      return;
    }
    if (!manualData) {
      alert('Por favor, informe a data da presença.');
      return;
    }

    const selectedDocente = docentesDisponiveis.find((u) => String(u.id) === String(manualDocenteId));
    if (!selectedDocente) {
      alert('Docente não localizado.');
      return;
    }

    setIsSubmittingManual(true);
    try {
      const horaFormatada = manualHorario ? `${manualHorario}:00`.substring(0, 8) : '12:00:00';
      const horaSimples = manualHorario || '12:00';

      const newRecord: ProfessorCheckinRecord = {
        id: `chk-prof-manual-${selectedDocente.id}-${manualData}-${Date.now()}`,
        usuarioId: selectedDocente.id,
        nome: selectedDocente.nome,
        cargo: selectedDocente.tipo === 'instrutor' ? 'instrutor' : 'professor',
        data: manualData,
        hora: horaFormatada,
        timestamp: new Date(`${manualData}T${horaSimples}:00`).getTime() || Date.now(),
        status: 'CONFIRMADO',
        adminResponsavelNome: currentUser.nome,
        adminResponsavelId: currentUser.id,
        dataConfirmacao: new Date().toISOString(),
        turma: manualTurma || '',
        origem: 'manual',
        cpf: selectedDocente.cpf,
        tipoCheckin: selectedDocente.tipo === 'instrutor' ? 'instrutor' : 'professor',
      };

      onAddCheckin(newRecord);
      setShowManualModal(false);
      setManualDocenteId('');
      setManualJustificativa('');
      setManualTurma('');
      alert(`Presença manual de ${selectedDocente.nome} registrada com sucesso na data ${manualData}!`);
    } catch (err) {
      console.error('Erro ao adicionar presença manual de docente:', err);
      alert('Erro ao registrar presença manual.');
    } finally {
      setIsSubmittingManual(false);
    }
  };

  // REGRA 1 DO PROJETO ACBJJ: Cruzar estritamente com a tabela `users`
  // Registros de usuários que não existem ou que são do tipo 'aluno' DEVEM ser descartados/ocultados.
  const sanitizedProfessorCheckins = useMemo(() => {
    if (!usuarios || usuarios.length === 0) return professorCheckins;
    const profUserMap = new Map<string, User>();
    usuarios.forEach((u) => {
      profUserMap.set(String(u.id), u);
      if (u.uid) profUserMap.set(String(u.uid), u);
    });

    return professorCheckins.filter((rec) => {
      const targetId = rec.usuarioId || (rec as any).userId || (rec as any).professorId;
      if (!targetId) return false;
      const u = profUserMap.get(String(targetId));
      if (!u) return false;
      if (u.tipo === 'aluno') return false;
      if (u.tipo !== 'professor' && u.tipo !== 'instrutor' && u.tipo !== 'admin') return false;
      return true;
    });
  }, [professorCheckins, usuarios]);

  // Calculations for Metrics Dashboard
  const totalPendentes = sanitizedProfessorCheckins.filter((c) => c.status === 'PENDENTE').length;
  const totalConfirmadas = sanitizedProfessorCheckins.filter((c) => c.status === 'CONFIRMADO').length;
  const totalRejeitadas = sanitizedProfessorCheckins.filter((c) => c.status === 'REJEITADO').length;
  const totalGeral = sanitizedProfessorCheckins.length;
  const presencasHoje = sanitizedProfessorCheckins.filter((c) => c.data === hojeStr).length;
  const presencasMes = sanitizedProfessorCheckins.filter((c) => c.data && c.data.startsWith(anoMesStr)).length;

  // Filtered List for Admin View
  const filteredList = sanitizedProfessorCheckins
    .filter((record) => {
      // Search Name
      if (searchName.trim()) {
        const query = searchName.toLowerCase().trim();
        if (!record.nome.toLowerCase().includes(query)) return false;
      }
      // Filter Cargo
      if (filterCargo !== 'todos') {
        if (record.cargo !== filterCargo) return false;
      }
      // Filter Status
      if (filterStatus !== 'todos') {
        if (record.status !== filterStatus) return false;
      }
      // Filter Data
      if (filterData.trim()) {
        if (record.data !== filterData.trim()) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortOrder === 'recentes') {
        return b.timestamp - a.timestamp;
      }
      return a.timestamp - b.timestamp;
    });

  // User's Own History List
  const userOwnHistory = sanitizedProfessorCheckins
    .filter((c) => Number(c.usuarioId) === Number(currentUser.id))
    .sort((a, b) => b.timestamp - a.timestamp);

  // User History Modal Data
  const targetUserHistoryList = selectedUserHistory
    ? sanitizedProfessorCheckins
        .filter((c) => Number(c.usuarioId) === Number(selectedUserHistory.userId))
        .sort((a, b) => b.timestamp - a.timestamp)
    : [];

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* HEADER BAR */}
      <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-gradient-to-br from-orange-500/20 to-red-600/20 border border-orange-500/30 rounded-2xl text-orange-500">
            <UserCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
              Controle de Presença - Professores e Instrutores
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Registro autônomo de presença diária e painel de homologação do Administrador Principal
            </p>
          </div>
        </div>

        {/* Action Button to Register Presence - Only available for Teachers / Instructors (Not Admin) */}
        {!isAdmin && (
          <button
            type="button"
            onClick={handleRegistrarMinhaPresenca}
            disabled={Boolean(userCheckinHoje) || isLocating}
            className={`py-3 px-5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 transition cursor-pointer shadow-lg active:scale-95 ${
              userCheckinHoje
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 cursor-not-allowed'
                : isLocating
                ? 'bg-neutral-800 text-neutral-400 border border-neutral-700 cursor-wait'
                : 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-orange-500/20'
            }`}
          >
            {isLocating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-orange-400" />
                <span>Verificando Localização GPS...</span>
              </>
            ) : userCheckinHoje ? (
              <>
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Presença Hoje ({userCheckinHoje.status})</span>
              </>
            ) : (
              <>
                <Clock className="w-4 h-4 shrink-0" />
                <span>Registrar Minha Presença de Hoje</span>
              </>
            )}
          </button>
        )}

        {/* Action Button to Register Manual Presence - Only available for Admin */}
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setManualData(getSaoPauloDateInfo().dateStr);
              setManualHorario('19:00');
              setManualTurma('');
              setManualJustificativa('');
              setShowManualModal(true);
            }}
            className="py-3 px-5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 transition cursor-pointer shadow-lg active:scale-95 bg-gradient-to-r from-orange-500 to-amber-600 hover:brightness-110 text-white shadow-orange-500/20"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Adicionar Presença Manual</span>
          </button>
        )}
      </div>

      {/* METRICS DASHBOARD - EXCLUSIVE/AVAILABLE TO ADMIN OR DISPLAY SUMMARY */}
      {isAdmin && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
          {/* Pendentes */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-amber-500/30 relative overflow-hidden shadow-sm">
            <div className="flex items-center justify-between text-amber-500 mb-2">
              <span className="text-[10px] font-black uppercase tracking-wider">Pendentes</span>
              <Clock className="w-4 h-4 animate-pulse" />
            </div>
            <div className="text-2xl font-black text-white">{totalPendentes}</div>
            <p className="text-[9px] text-amber-400/80 mt-1 font-semibold">Aguardando análise</p>
          </div>

          {/* Confirmadas */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-emerald-500/30 relative overflow-hidden shadow-sm">
            <div className="flex items-center justify-between text-emerald-500 mb-2">
              <span className="text-[10px] font-black uppercase tracking-wider">Confirmadas</span>
              <CheckCircle className="w-4 h-4" />
            </div>
            <div className="text-2xl font-black text-white">{totalConfirmadas}</div>
            <p className="text-[9px] text-emerald-400/80 mt-1 font-semibold">Presenças validadas</p>
          </div>

          {/* Rejeitadas */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-red-500/30 relative overflow-hidden shadow-sm">
            <div className="flex items-center justify-between text-red-500 mb-2">
              <span className="text-[10px] font-black uppercase tracking-wider">Rejeitadas</span>
              <XCircle className="w-4 h-4" />
            </div>
            <div className="text-2xl font-black text-white">{totalRejeitadas}</div>
            <p className="text-[9px] text-red-400/80 mt-1 font-semibold">Indeferidas</p>
          </div>

          {/* Presenças Hoje */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative overflow-hidden shadow-sm">
            <div className="flex items-center justify-between text-orange-500 mb-2">
              <span className="text-[10px] font-black uppercase tracking-wider">Presenças Hoje</span>
              <Calendar className="w-4 h-4" />
            </div>
            <div className="text-2xl font-black text-white">{presencasHoje}</div>
            <p className="text-[9px] text-neutral-400 mt-1 font-semibold">Data: {hojeStr}</p>
          </div>

          {/* Presenças no Mês */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative overflow-hidden shadow-sm">
            <div className="flex items-center justify-between text-purple-400 mb-2">
              <span className="text-[10px] font-black uppercase tracking-wider">Neste Mês</span>
              <Award className="w-4 h-4" />
            </div>
            <div className="text-2xl font-black text-white">{presencasMes}</div>
            <p className="text-[9px] text-neutral-400 mt-1 font-semibold">Competência mensal</p>
          </div>

          {/* Total Geral */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative overflow-hidden shadow-sm">
            <div className="flex items-center justify-between text-blue-400 mb-2">
              <span className="text-[10px] font-black uppercase tracking-wider">Total Geral</span>
              <Users className="w-4 h-4" />
            </div>
            <div className="text-2xl font-black text-white">{totalGeral}</div>
            <p className="text-[9px] text-neutral-400 mt-1 font-semibold">Registros acumulados</p>
          </div>
        </div>
      )}

      {/* DASHBOARD LISTING FOR ADMIN */}
      {isAdmin ? (
        <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-neutral-900 pb-4">
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Shield className="w-5 h-5 text-orange-500" />
                Painel Geral de Solicitações e Histórico
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Aprovação, recusa e histórico consolidado dos docentes da academia
              </p>
            </div>

            {/* Quick Filter Counters */}
            <div className="grid grid-cols-2 sm:flex sm:flex-row gap-2 text-xs w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setFilterStatus('todos')}
                className={`py-1.5 px-3 rounded-lg font-bold border transition text-center justify-center flex items-center ${
                  filterStatus === 'todos'
                    ? 'bg-neutral-800 border-neutral-700 text-white'
                    : 'bg-[#1a1a1a] border-neutral-850 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="truncate">Todos ({totalGeral})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus('PENDENTE')}
                className={`py-1.5 px-3 rounded-lg font-bold border transition text-center justify-center flex items-center ${
                  filterStatus === 'PENDENTE'
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'bg-[#1a1a1a] border-neutral-850 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="truncate">Pendentes ({totalPendentes})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus('CONFIRMADO')}
                className={`py-1.5 px-3 rounded-lg font-bold border transition text-center justify-center flex items-center ${
                  filterStatus === 'CONFIRMADO'
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#1a1a1a] border-neutral-850 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="truncate">Confirmados ({totalConfirmadas})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus('REJEITADO')}
                className={`py-1.5 px-3 rounded-lg font-bold border transition text-center justify-center flex items-center ${
                  filterStatus === 'REJEITADO'
                    ? 'bg-red-500/20 border-red-500/50 text-red-300'
                    : 'bg-[#1a1a1a] border-neutral-850 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="truncate">Rejeitados ({totalRejeitadas})</span>
              </button>
            </div>
          </div>

          {/* SEARCH & FILTERS BAR */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850">
            {/* Search Name */}
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Pesquisar por nome..."
                value={searchName}
                onChange={(e) => setSearchName(e.target.value)}
                className="w-full bg-[#121212] text-white border border-neutral-800 rounded-xl pl-9 pr-3 py-2 text-xs focus:border-orange-500 outline-none transition"
              />
            </div>

            {/* Filter Cargo */}
            <select
              value={filterCargo}
              onChange={(e) => setFilterCargo(e.target.value as any)}
              className="bg-[#121212] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
            >
              <option value="todos">Todos os Cargos</option>
              <option value="professor">Professor</option>
              <option value="instrutor">Instrutor</option>
            </select>

            {/* Filter Status */}
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-[#121212] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
            >
              <option value="todos">Todos os Status</option>
              <option value="PENDENTE">Status: PENDENTE</option>
              <option value="CONFIRMADO">Status: CONFIRMADO</option>
              <option value="REJEITADO">Status: REJEITADO</option>
            </select>

            {/* Filter Date */}
            <input
              type="date"
              value={filterData}
              onChange={(e) => setFilterData(e.target.value)}
              className="bg-[#121212] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
              title="Filtrar por data específica"
            />

            {/* Sort Order */}
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as any)}
              className="bg-[#121212] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
            >
              <option value="recentes">Mais Recentes Primeiro</option>
              <option value="antigos">Mais Antigos Primeiro</option>
            </select>
          </div>

          {/* LIST TABLE */}
          <div className="space-y-3">
            {filteredList.length > 0 ? (
              filteredList.map((record) => {
                const isPendente = record.status === 'PENDENTE';
                const isConfirmado = record.status === 'CONFIRMADO';
                const isRejeitado = record.status === 'REJEITADO';

                return (
                  <div
                    key={record.id}
                    className="bg-[#1a1a1a] p-4 rounded-xl border border-neutral-800 hover:border-neutral-750 transition flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-left"
                  >
                    {/* Left Details */}
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-white text-sm font-bold">{record.nome}</strong>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 border border-neutral-700">
                          {record.cargo === 'instrutor' ? 'Instrutor' : 'Professor'}
                        </span>
                        {/* Status Badge */}
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border flex items-center gap-1 ${
                            isPendente
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                              : isConfirmado
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-red-500/10 text-red-400 border-red-500/30'
                          }`}
                        >
                          {isPendente && <Clock className="w-3 h-3 animate-pulse" />}
                          {isConfirmado && <CheckCircle className="w-3 h-3" />}
                          {isRejeitado && <XCircle className="w-3 h-3" />}
                          <span>{record.status}</span>
                        </span>

                        {/* Manual Badge */}
                        {((record as any).origem === 'manual' || (record as any).isManual) && (
                          <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center gap-1 shadow-sm">
                            <span>Manual</span>
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-neutral-400 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
                        <span>📅 Data: <strong className="text-white">{record.data}</strong></span>
                        <span>⏰ Hora: <strong className="text-white">{record.hora}</strong></span>
                        {record.adminResponsavelNome && (
                          <span className="text-neutral-300 font-sans">
                            Avaliador: <strong className="text-orange-400">{record.adminResponsavelNome}</strong>
                          </span>
                        )}
                        {record.dataConfirmacao && (
                          <span className="text-neutral-500">({record.dataConfirmacao})</span>
                        )}
                      </div>

                      {record.motivoRejeicao && (
                        <div className="text-xs text-red-400/90 bg-red-950/20 border border-red-500/20 p-2 rounded-lg mt-1 leading-relaxed">
                          ⚠️ <strong>Motivo da Recusa:</strong> "{record.motivoRejeicao}"
                        </div>
                      )}
                    </div>

                    {/* Right Actions */}
                    <div className="flex items-center gap-2 shrink-0 flex-wrap w-full md:w-auto justify-end border-t md:border-t-0 pt-3 md:pt-0 border-neutral-850">
                      {isPendente && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAprovarCheckin(record.id, currentUser.nome || 'Administrador', currentUser.id)}
                            className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-md active:scale-95"
                            title="Confirmar presença deste professor"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Confirmar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setRejectingCheckinId(record.id);
                              setRejectionReason('');
                            }}
                            className="py-1.5 px-3 bg-red-600/20 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/30 font-bold text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5 active:scale-95"
                            title="Rejeitar solicitação"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Rejeitar</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedDetails(record)}
                        className="py-1.5 px-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                        title="Ver Detalhes do Registro"
                      >
                        <Eye className="w-3.5 h-3.5 text-orange-500" />
                        <span className="hidden sm:inline">Detalhes</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedUserHistory({ userId: record.usuarioId, nome: record.nome })}
                        className="py-1.5 px-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                        title="Ver histórico de presença deste professor"
                      >
                        <History className="w-3.5 h-3.5 text-blue-400" />
                        <span className="hidden sm:inline">Histórico</span>
                      </button>

                      {isAdmin && onDeleteCheckin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRecord(record)}
                          className="py-1.5 px-2.5 bg-red-950/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1 active:scale-95"
                          title="Excluir este registro de presença"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Excluir</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-xl border border-neutral-850 opacity-60 space-y-2">
                <Clock className="w-8 h-8 mx-auto text-neutral-500" />
                <p className="text-sm font-semibold text-neutral-300">Nenhum registro de presença encontrado.</p>
                <p className="text-xs text-neutral-500">Ajuste os filtros de pesquisa ou aguarde novos check-ins.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* TEACHER / INSTRUCTOR PERSONAL VIEW */
        (() => {
          const activeCred = getUserCredential('user', currentUser.id, currentUser, null);
          const activeAuthCode = (activeCred?.authCode || activeCred?.credentialId || '').toUpperCase();

          // Merge manual check-ins with portaria records
          const mergedRecords: Array<{
            id: string;
            data: string;
            hora: string;
            status: string;
            origem: string;
            carteirinhaCode?: string;
            metodoValidacao?: string;
            turma?: string;
            professorResponsavel?: string;
            faixaCargo?: string;
            adminResponsavelNome?: string;
            dataConfirmacao?: string;
            motivoRejeicao?: string;
            timestamp: number;
          }> = [];

          // Add userOwnHistory
          userOwnHistory.forEach((c) => {
            mergedRecords.push({
              id: c.id,
              data: c.data,
              hora: c.hora,
              status: c.status,
              origem: 'app_manual',
              carteirinhaCode: activeAuthCode,
              metodoValidacao: 'Registro no Aplicativo',
              turma: 'Turma de Ensino',
              faixaCargo: currentUser.faixa || (currentUser.tipo === 'instrutor' ? 'Instrutor' : 'Professor'),
              adminResponsavelNome: c.adminResponsavelNome,
              dataConfirmacao: c.dataConfirmacao,
              motivoRejeicao: c.motivoRejeicao,
              timestamp: c.timestamp,
            });
          });

          // Add portariaPresencas (if not duplicate on same day/origin)
          portariaPresencas.forEach((p) => {
            if (!mergedRecords.some((m) => m.data === p.data && m.origem === 'leitor_portaria')) {
              const statusLabel = (p.status || 'confirmada').toUpperCase();
              mergedRecords.push({
                id: p.id,
                data: p.data,
                hora: p.horario,
                status: statusLabel === 'CONFIRMADA' || statusLabel === 'ATIVO' ? 'CONFIRMADO' : (statusLabel === 'REJEITADA' ? 'REJEITADO' : 'PENDENTE'),
                origem: 'leitor_portaria',
                carteirinhaCode: p.carteirinhaCode || p.authCode || p.credentialId || activeAuthCode,
                metodoValidacao: p.metodoValidacao || 'Leitor Físico (Portaria)',
                turma: p.turma || 'Portaria Principal',
                faixaCargo: p.faixaCargo || currentUser.faixa || 'Professor / Instrutor',
                adminResponsavelNome: p.homologadoPor,
                dataConfirmacao: p.homologadoEm,
                motivoRejeicao: p.motivoRecusa,
                timestamp: typeof p.timestamp === 'number' ? p.timestamp : new Date(`${p.data}T${p.horario}`).getTime(),
              });
            }
          });

          // Sort merged records descending
          mergedRecords.sort((a, b) => b.timestamp - a.timestamp);

          // 1. Calculate past dates to check for scheduled classes and absences
          const maxDays = filterPeriodTeacher === '7dias' ? 7 : filterPeriodTeacher === '30dias' ? 30 : 60;
          const todayInfo = getSaoPauloDateInfo();
          const todayDateStr = todayInfo.dateStr;

          const datesToCheck: string[] = [];
          for (let i = 0; i <= maxDays; i++) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dInfo = getSaoPauloDateInfo(d);
            datesToCheck.push(dInfo.dateStr);
          }

          // Generate teacher faltas
          const teacherFaltas: Array<{
            id: string;
            tipoItem: 'falta';
            data: string;
            horario: string;
            turma: string;
            cargo: string;
            professorResponsavel: string;
            status: string;
            isJustificada: boolean;
            justificativa?: JustificativaFaltaProfessor;
            statusJustificativa?: string;
            motivoJustificativa?: string;
            respostaJustificativa?: string;
            timestamp: number;
          }> = [];

          datesToCheck.forEach((dateStr) => {
            const classRes = getProfessorClassesForToday(
              currentUser,
              null,
              trainingSchedules,
              turmas,
              dateStr
            );

            if (classRes.hasClassToday && classRes.classesToday.length > 0) {
              const isToday = dateStr === todayDateStr;
              if (isToday && classRes.isBeforeStartTime) {
                return;
              }

              // Check if there is confirmed or pending attendance for this date
              const hasConfirmed = mergedRecords.some(
                (r) => r.data === dateStr && (r.status === 'CONFIRMADO' || r.status === 'confirmada' || r.status === 'ATIVO')
              );
              const hasPending = mergedRecords.some(
                (r) => r.data === dateStr && r.status === 'PENDENTE'
              );

              if (!hasConfirmed && !hasPending) {
                classRes.classesToday.forEach((cls, idx) => {
                  const matchedJust = justificativasTeacher.find(
                    (j) => j.data === dateStr && (!j.turma || !cls.nomeTurma || j.turma === cls.nomeTurma)
                  );
                  const isJust = Boolean(matchedJust && (matchedJust.status === 'aprovada' || matchedJust.status === 'pendente'));

                  teacherFaltas.push({
                    id: `falta-prof-${dateStr}-${cls.id || cls.nomeTurma || idx}`,
                    tipoItem: 'falta',
                    data: dateStr,
                    horario: cls.horario || 'Horário da Grade',
                    turma: cls.nomeTurma || 'Turma Regular',
                    cargo: currentUser.tipo === 'instrutor' ? 'Instrutor' : 'Professor',
                    professorResponsavel: currentUser.nome,
                    status: matchedJust
                      ? (matchedJust.status === 'aprovada' ? 'FALTA_JUSTIFICADA' : matchedJust.status === 'rejeitada' ? 'FALTA_REJEITADA' : 'JUSTIFICATIVA_PENDENTE')
                      : 'FALTA_NAO_JUSTIFICADA',
                    isJustificada: isJust,
                    justificativa: matchedJust,
                    statusJustificativa: matchedJust?.status,
                    motivoJustificativa: matchedJust?.motivo,
                    respostaJustificativa: matchedJust?.resposta,
                    timestamp: new Date(`${dateStr}T12:00:00`).getTime(),
                  });
                });
              }
            }
          });

          // Combined unified timeline
          interface TimelineItem {
            id: string;
            tipoItem: 'presenca' | 'falta';
            data: string;
            hora?: string;
            horario?: string;
            status: string;
            origem?: string;
            carteirinhaCode?: string;
            metodoValidacao?: string;
            turma?: string;
            professorResponsavel?: string;
            faixaCargo?: string;
            cargo?: string;
            adminResponsavelNome?: string;
            dataConfirmacao?: string;
            motivoRejeicao?: string;
            isJustificada?: boolean;
            justificativa?: JustificativaFaltaProfessor;
            statusJustificativa?: string;
            motivoJustificativa?: string;
            respostaJustificativa?: string;
            timestamp: number;
          }

          const combinedItems: TimelineItem[] = [];

          // Add presencas if not strictly looking only for faltas
          if (filterStatusTeacher !== 'apenas_faltas') {
            mergedRecords.forEach((r) => {
              if (filterPeriodTeacher !== 'todos') {
                const pDate = new Date(r.data);
                const now = new Date();
                const diffTime = now.getTime() - pDate.getTime();
                const diffDays = diffTime / (1000 * 3600 * 24);
                if (filterPeriodTeacher === '7dias' && diffDays > 7) return;
                if (filterPeriodTeacher === '30dias' && diffDays > 30) return;
              }

              if (filterStatusTeacher !== 'todos') {
                if (r.status !== filterStatusTeacher) return;
              }

              combinedItems.push({
                ...r,
                tipoItem: 'presenca',
              });
            });
          }

          // Add faltas if visible or filter is apenas_faltas
          if (showFaltasTeacher || filterStatusTeacher === 'apenas_faltas') {
            teacherFaltas.forEach((f) => {
              combinedItems.push({
                ...f,
                hora: f.horario,
                status: f.status,
              });
            });
          }

          // Sort descending
          combinedItems.sort((a, b) => b.timestamp - a.timestamp);

          const totalGeralTeacher = mergedRecords.length;
          const totalConfirmadosTeacher = mergedRecords.filter((r) => r.status === 'CONFIRMADO').length;
          const totalPendentesTeacher = mergedRecords.filter((r) => r.status === 'PENDENTE').length;
          const totalFaltasNaoJustificadas = teacherFaltas.filter((f) => !f.isJustificada || f.statusJustificativa === 'rejeitada').length;

          return (
            <div className="space-y-6">
              {/* TOP METRICS (5 CARDS) */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">Total de Presenças</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-black text-white">{totalGeralTeacher}</span>
                    <span className="text-xs text-neutral-500 font-medium">registros</span>
                  </div>
                </div>

                <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
                  <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">Confirmadas</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-black text-emerald-400">{totalConfirmadosTeacher}</span>
                    <span className="text-xs text-emerald-500/70 font-medium">homologadas</span>
                  </div>
                </div>

                <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
                  <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">Pendentes</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-black text-amber-400">{totalPendentesTeacher}</span>
                    <span className="text-xs text-amber-500/70 font-medium">em análise</span>
                  </div>
                </div>

                <div className="bg-[#141414] p-4 rounded-2xl border border-red-500/30 bg-red-950/10 flex flex-col justify-between">
                  <span className="text-[11px] font-bold text-red-400 uppercase tracking-wider">Faltas</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-black text-red-400">{totalFaltasNaoJustificadas}</span>
                    <span className="text-xs text-red-500/70 font-medium">não justificadas</span>
                  </div>
                </div>

                <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
                  <span className="text-[11px] font-bold text-orange-400 uppercase tracking-wider">Credencial Ativa</span>
                  <div className="mt-1 font-mono text-xs font-bold text-white truncate" title={activeAuthCode}>
                    {activeAuthCode || '---'}
                  </div>
                </div>
              </div>

              {/* MAIN CONTAINER */}
              <div className="bg-[#141414] p-5 sm:p-6 rounded-3xl border border-neutral-800 shadow-md space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-900 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <History className="w-5 h-5 text-orange-500" />
                      Meu Histórico de Presenças e Acesso
                    </h3>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Registro completo de todas as suas presenças em aula, entradas na portaria física e faltas
                    </p>
                  </div>

                  <span className="px-3 py-1 text-xs font-mono font-bold bg-neutral-800 text-neutral-300 border border-neutral-700 rounded-xl self-start sm:self-auto">
                    {combinedItems.length} registros exibidos
                  </span>
                </div>

                {/* FILTERS BAR */}
                <div className="bg-[#0c0c0c] p-3.5 rounded-2xl border border-neutral-850 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs text-neutral-400 font-bold uppercase tracking-wider mr-1">
                      <Filter className="w-3.5 h-3.5 text-orange-500" />
                      Filtros:
                    </div>

                    {/* Period Filter */}
                    <div className="flex items-center gap-1 bg-[#161616] p-1 rounded-xl border border-neutral-800">
                      <button
                        type="button"
                        onClick={() => setFilterPeriodTeacher('todos')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                          filterPeriodTeacher === 'todos'
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilterPeriodTeacher('7dias')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                          filterPeriodTeacher === '7dias'
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        7 dias
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilterPeriodTeacher('30dias')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                          filterPeriodTeacher === '30dias'
                            ? 'bg-orange-500 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        30 dias
                      </button>
                    </div>

                    {/* Status Filter */}
                    <select
                      value={filterStatusTeacher}
                      onChange={(e) => setFilterStatusTeacher(e.target.value as any)}
                      className="bg-[#161616] text-white border border-neutral-800 rounded-xl px-3 py-1.5 text-xs font-medium focus:border-orange-500 outline-none transition cursor-pointer"
                    >
                      <option value="todos">Todos os Registros</option>
                      <option value="CONFIRMADO">Confirmadas</option>
                      <option value="PENDENTE">Pendentes</option>
                      <option value="REJEITADO">Rejeitadas</option>
                      <option value="apenas_faltas">Apenas Faltas</option>
                    </select>
                  </div>

                  {/* Toggle Faltas button */}
                  <button
                    type="button"
                    onClick={() => setShowFaltasTeacher((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      showFaltasTeacher
                        ? 'bg-red-500/10 border-red-500/30 text-red-400 hover:bg-red-500/20'
                        : 'bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {showFaltasTeacher ? <Eye className="w-3.5 h-3.5 text-red-400" /> : <EyeOff className="w-3.5 h-3.5 text-neutral-400" />}
                    <span>{showFaltasTeacher ? 'Faltas Visíveis' : 'Faltas Ocultas'}</span>
                  </button>
                </div>

                {/* LIST */}
                <div className="space-y-3.5">
                  {combinedItems.length > 0 ? (
                    combinedItems.map((item) => {
                      if (item.tipoItem === 'falta') {
                        const isJustificada = item.isJustificada;
                        const isPendenteJust = item.statusJustificativa === 'pendente';
                        const isAprovadaJust = item.statusJustificativa === 'aprovada';

                        return (
                          <div
                            key={item.id}
                            className="bg-[#0e0707] border border-red-900/40 hover:border-red-600/50 p-5 rounded-2xl space-y-3.5 transition shadow-sm"
                          >
                            {/* Top Row */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-red-950/60 pb-3">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-red-500/10 border-red-500/30 text-red-400">
                                  <XCircle className="w-5 h-5" />
                                </div>
                                <div>
                                  <div className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                                    <span>Ausência na Aula / Treino Programado</span>
                                    <span
                                      className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                        isAprovadaJust
                                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                          : isPendenteJust
                                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                          : 'bg-red-500/15 text-red-400 border-red-500/30'
                                      }`}
                                    >
                                      {isAprovadaJust
                                        ? 'Falta Justificada'
                                        : isPendenteJust
                                        ? 'Justificativa em Análise'
                                        : 'Falta'}
                                    </span>
                                  </div>
                                  <div className="text-xs text-neutral-400 font-mono mt-0.5">
                                    📅 {item.data} • Horário previsto: <strong className="text-neutral-200">{item.horario || item.hora}</strong>
                                  </div>
                                </div>
                              </div>

                              {/* Status badge */}
                              <div className="text-left sm:text-right">
                                {isAprovadaJust ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-bold text-emerald-400">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Homologada
                                  </span>
                                ) : isPendenteJust ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-400">
                                    <Clock className="w-3.5 h-3.5 animate-pulse" />
                                    Em Análise
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-red-950/30 border border-red-500/20 text-[11px] font-bold text-red-300">
                                    <XCircle className="w-3.5 h-3.5 text-red-400" />
                                    Ausência Registrada
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Grid info */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                              <div className="bg-[#141414]/90 p-3 rounded-xl border border-neutral-850 space-y-1">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Turma / Disciplina</span>
                                <p className="text-neutral-200 font-semibold truncate">
                                  🥋 {item.turma || 'Turma Regular'}
                                </p>
                              </div>

                              <div className="bg-[#141414]/90 p-3 rounded-xl border border-neutral-850 space-y-1">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Docente Responsável</span>
                                <p className="text-neutral-300 font-semibold truncate">
                                  👤 {currentUser.nome} ({item.cargo || 'Professor'})
                                </p>
                              </div>
                            </div>

                            {/* If reason exists */}
                            {item.motivoJustificativa && (
                              <div className="bg-neutral-900/60 p-3 rounded-xl border border-neutral-800 text-xs text-neutral-300 space-y-1">
                                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">Justificativa Registrada</span>
                                <p className="italic text-neutral-200">"{item.motivoJustificativa}"</p>
                                {item.respostaJustificativa && (
                                  <p className="text-emerald-400 text-[11px] mt-1 pt-1 border-t border-neutral-800">
                                    <strong>Retorno da Coordenação:</strong> {item.respostaJustificativa}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      }

                      // Presença Item
                      const record = item;
                      const isPendente = record.status === 'PENDENTE';
                      const isConfirmado = record.status === 'CONFIRMADO';
                      const isRejeitado = record.status === 'REJEITADO';

                      const recordedCode = (record.carteirinhaCode || '').toUpperCase();
                      const isCodeCurrent = Boolean(activeAuthCode && recordedCode && (
                        recordedCode === activeAuthCode ||
                        (activeCred?.credentialId && recordedCode === activeCred.credentialId.toUpperCase())
                      ));

                      return (
                        <div
                          key={record.id}
                          className="bg-[#0c0c0c] border border-neutral-850 hover:border-neutral-750 p-5 rounded-2xl space-y-3.5 transition shadow-sm"
                        >
                          {/* Top Row */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-900 pb-3">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                                  isConfirmado
                                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                                    : isPendente
                                    ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                                    : 'bg-red-500/10 border-red-500/20 text-red-400'
                                }`}
                              >
                                {isConfirmado && <CheckCircle2 className="w-5 h-5" />}
                                {isPendente && <Clock className="w-5 h-5 animate-pulse" />}
                                {isRejeitado && <XCircle className="w-5 h-5" />}
                              </div>
                              <div>
                                <div className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                                  <span>{record.origem === 'leitor_portaria' ? 'Entrada na Portaria' : 'Presença Operacional'}</span>
                                  <span
                                    className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                      isConfirmado
                                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                        : isPendente
                                        ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                        : 'bg-red-500/10 text-red-400 border-red-500/30'
                                    }`}
                                  >
                                    {record.status}
                                  </span>
                                </div>
                                <div className="text-xs text-neutral-400 font-mono mt-0.5">
                                  📅 {record.data} às <strong className="text-white">{record.hora}</strong>
                                </div>
                              </div>
                            </div>

                            {/* Method Badge */}
                            <div className="text-left sm:text-right">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-neutral-900 border border-neutral-800 text-[11px] font-bold text-neutral-300">
                                <ScanLine className="w-3.5 h-3.5 text-orange-400" />
                                {record.metodoValidacao || 'Presença Validada'}
                              </span>
                            </div>
                          </div>

                          {/* Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                              <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Turma / Unidade</span>
                              <p className="text-neutral-200 font-semibold truncate">
                                🥋 {record.turma || 'Turma Regular ACBJJ'}
                              </p>
                            </div>

                            <div className="bg-[#141414] p-3 rounded-xl border border-neutral-900 space-y-1">
                              <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">Graduação / Perfil</span>
                              <p className="text-neutral-300 font-semibold truncate">
                                🎗️ {record.faixaCargo || currentUser.faixa || 'Professor / Instrutor'}
                              </p>
                            </div>
                          </div>

                          {/* Rejection notice */}
                          {record.motivoRejeicao && (
                            <p className="text-xs text-red-400 bg-red-950/20 border border-red-500/20 p-2.5 rounded-xl">
                              ⚠️ <strong>Motivo da Recusa:</strong> "{record.motivoRejeicao}"
                            </p>
                          )}

                          {/* Integrity Seal */}
                          <div className="pt-2 border-t border-neutral-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              {isCodeCurrent ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] font-bold">
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  Credencial Autêntica / Sincronizada
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 text-[11px] font-bold">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  Registro de via anterior
                                </span>
                              )}

                              <span className="text-xs text-neutral-400 font-mono">
                                Código: <strong className="text-neutral-200">{recordedCode || 'N/D'}</strong>
                              </span>
                            </div>

                            {record.adminResponsavelNome && (
                              <div className="text-[11px] text-neutral-400">
                                Homologado por: <strong className="text-neutral-200">{record.adminResponsavelNome}</strong>
                                {record.dataConfirmacao && ` (${record.dataConfirmacao})`}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-12 bg-[#0c0c0c] border border-neutral-850 border-dashed rounded-2xl space-y-2">
                      <History className="w-10 h-10 text-neutral-600 mx-auto animate-pulse" />
                      <h4 className="text-sm font-bold text-neutral-400 uppercase">Nenhum registro encontrado</h4>
                      <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                        {combinedItems.length > 0
                          ? 'Nenhum registro corresponde aos filtros selecionados acima.'
                          : 'Nenhum registro de presença ou falta localizado no período.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()
      )}

      {/* MODAL: REJEITAR PRESENÇA (MOTIVO OPCIONAL) */}
      {rejectingCheckinId && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <button
              onClick={() => setRejectingCheckinId(null)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-red-500 mb-5 pb-2 border-b border-neutral-900">
              <XCircle className="w-6 h-6" />
              <div>
                <h3 className="text-lg font-bold text-white">Rejeitar Presença</h3>
                <p className="text-xs text-neutral-400 mt-0.5">Informe o motivo da recusa (opcional)</p>
              </div>
            </div>

            <form onSubmit={handleConfirmRejection} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs text-neutral-400 font-semibold block">Motivo da Rejeição (opcional)</label>
                <textarea
                  rows={3}
                  placeholder="Ex: Não compareceu à aula / horário divergente / justificativa pendente..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-xs focus:border-red-500 outline-none transition"
                />
              </div>

              <div className="flex gap-3 pt-3 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={() => setRejectingCheckinId(null)}
                  className="flex-1 border border-neutral-800 text-neutral-400 py-2.5 rounded-xl text-xs hover:text-white hover:border-neutral-700 font-bold transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white font-extrabold py-2.5 rounded-xl text-xs transition cursor-pointer shadow-md"
                >
                  Confirmar Rejeição
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VISUALIZAR DETALHES COMPLETOS DO REGISTRO */}
      {selectedDetails && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <button
              onClick={() => setSelectedDetails(null)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-orange-500 mb-5 pb-3 border-b border-neutral-900">
              <FileText className="w-6 h-6" />
              <div>
                <h3 className="text-lg font-extrabold text-white">Detalhes do Registro de Presença</h3>
                <p className="text-xs text-neutral-400 font-mono mt-0.5">ID: {selectedDetails.id}</p>
              </div>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-2">
                <div className="flex justify-between">
                  <span className="text-neutral-400">Nome do Docente:</span>
                  <strong className="text-white font-bold">{selectedDetails.nome}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-400">Cargo:</span>
                  <strong className="text-orange-400 font-bold uppercase">{selectedDetails.cargo}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-400">Status da Solicitação:</span>
                  <strong
                    className={
                      selectedDetails.status === 'CONFIRMADO'
                        ? 'text-emerald-400 font-bold'
                        : selectedDetails.status === 'REJEITADO'
                        ? 'text-red-400 font-bold'
                        : 'text-amber-400 font-bold'
                    }
                  >
                    {selectedDetails.status}
                  </strong>
                </div>
              </div>

              <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-2 font-mono">
                <div className="flex justify-between">
                  <span className="text-neutral-400">Data do Check-in:</span>
                  <span className="text-white font-bold">{selectedDetails.data}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-400">Hora do Check-in:</span>
                  <span className="text-white font-bold">{selectedDetails.hora}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-400">Timestamp Unix:</span>
                  <span className="text-neutral-300">{selectedDetails.timestamp}</span>
                </div>
              </div>

              {selectedDetails.adminResponsavelNome && (
                <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-neutral-400">Administrador Responsável:</span>
                    <strong className="text-white font-bold">{selectedDetails.adminResponsavelNome}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-400">Data/Hora da Análise:</span>
                    <span className="text-neutral-300 font-mono">{selectedDetails.dataConfirmacao}</span>
                  </div>
                </div>
              )}

              {selectedDetails.motivoRejeicao && (
                <div className="bg-red-950/20 border border-red-500/30 p-3.5 rounded-xl space-y-1">
                  <span className="text-red-400 font-bold block">Motivo da Rejeição:</span>
                  <p className="text-red-300 leading-relaxed">{selectedDetails.motivoRejeicao}</p>
                </div>
              )}
            </div>

            <div className="pt-4 mt-5 border-t border-neutral-900 flex items-center justify-between">
              {isAdmin && onDeleteCheckin ? (
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteRecord(selectedDetails);
                  }}
                  className="bg-red-950/30 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 font-bold py-2 px-4 rounded-xl text-xs transition cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Excluir Registro</span>
                </button>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={() => setSelectedDetails(null)}
                className="bg-neutral-800 hover:bg-neutral-700 text-white font-bold py-2 px-5 rounded-xl text-xs transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: HISTÓRICO COMPLETO DO PROFESSOR */}
      {selectedUserHistory && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-2xl w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left flex flex-col max-h-[85vh]">
            <button
              onClick={() => setSelectedUserHistory(null)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-blue-400 mb-4 pb-3 border-b border-neutral-900">
              <History className="w-6 h-6" />
              <div>
                <h3 className="text-lg font-extrabold text-white">Histórico Completo de Presenças</h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Docente: <strong className="text-white">{selectedUserHistory.nome}</strong>
                </p>
              </div>
            </div>

            {/* Quick Stats bar inside history modal */}
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2 mb-4 bg-[#1a1a1a] p-2 sm:p-3 rounded-xl border border-neutral-850 text-center">
              <div>
                <span className="text-[8px] sm:text-[9px] text-neutral-400 block font-bold uppercase truncate">Total</span>
                <span className="text-sm sm:text-base font-black text-white">{targetUserHistoryList.length}</span>
              </div>
              <div>
                <span className="text-[8px] sm:text-[9px] text-emerald-400 block font-bold uppercase truncate">Aprovados</span>
                <span className="text-sm sm:text-base font-black text-emerald-400">
                  {targetUserHistoryList.filter((c) => c.status === 'CONFIRMADO').length}
                </span>
              </div>
              <div>
                <span className="text-[8px] sm:text-[9px] text-amber-400 block font-bold uppercase truncate">Pendentes</span>
                <span className="text-sm sm:text-base font-black text-amber-400">
                  {targetUserHistoryList.filter((c) => c.status === 'PENDENTE').length}
                </span>
              </div>
              <div>
                <span className="text-[8px] sm:text-[9px] text-red-400 block font-bold uppercase truncate">Rejeitados</span>
                <span className="text-sm sm:text-base font-black text-red-400">
                  {targetUserHistoryList.filter((c) => c.status === 'REJEITADO').length}
                </span>
              </div>
            </div>

            {/* Scrollable list */}
            <div className="space-y-2.5 overflow-y-auto pr-1 flex-1">
              {targetUserHistoryList.length > 0 ? (
                targetUserHistoryList.map((record) => (
                  <div
                    key={record.id}
                    className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-850 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">📅 {record.data}</span>
                        <span className="text-neutral-400 font-mono">⏰ {record.hora}</span>
                        <span
                          className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                            record.status === 'CONFIRMADO'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : record.status === 'REJEITADO'
                              ? 'bg-red-500/10 text-red-400 border-red-500/30'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {record.status}
                        </span>
                      </div>
                      {record.adminResponsavelNome && (
                        <p className="text-[11px] text-neutral-400 mt-1">
                          Avaliador: {record.adminResponsavelNome} ({record.dataConfirmacao})
                        </p>
                      )}
                      {record.motivoRejeicao && (
                        <p className="text-[11px] text-red-400 mt-0.5 font-sans">
                          Recusa: "{record.motivoRejeicao}"
                        </p>
                      )}
                    </div>

                    {isAdmin && onDeleteCheckin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRecord(record)}
                        className="py-1 px-2.5 bg-red-950/30 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 shrink-0"
                        title="Excluir este registro"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Excluir</span>
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-center py-8 opacity-50 text-xs">Nenhum histórico registrado para este docente.</div>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-neutral-900 text-right">
              <button
                type="button"
                onClick={() => setSelectedUserHistory(null)}
                className="bg-neutral-800 hover:bg-neutral-700 text-white font-bold py-2 px-5 rounded-xl text-xs transition cursor-pointer"
              >
                Fechar Histórico
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMAÇÃO DE EXCLUSÃO DE REGISTRO DE PRESENÇA */}
      {deletingRecord && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-red-500/30 shadow-2xl relative animate-scale-in text-left space-y-4">
            <button
              type="button"
              onClick={() => setDeletingRecord(null)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-red-500 border-b border-neutral-850 pb-3">
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-2xl shrink-0">
                <AlertTriangle className="w-6 h-6 text-red-500" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">Confirmar Exclusão</h3>
                <p className="text-xs text-neutral-400 mt-0.5">Excluir registro de presença permanente</p>
              </div>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Tem certeza que deseja excluir permanentemente o registro de presença de <strong className="text-white">{deletingRecord.nome}</strong>?
            </p>

            <div className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-800 text-xs space-y-1.5 font-mono">
              <div className="flex justify-between">
                <span className="text-neutral-400">Docente:</span>
                <span className="text-white font-bold">{deletingRecord.nome}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Cargo:</span>
                <span className="text-neutral-300 capitalize">{deletingRecord.cargo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Data / Hora:</span>
                <span className="text-white">{deletingRecord.data} às {deletingRecord.hora}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Status Atual:</span>
                <span className={`font-bold uppercase ${
                  deletingRecord.status === 'CONFIRMADO'
                    ? 'text-emerald-400'
                    : deletingRecord.status === 'REJEITADO'
                    ? 'text-red-400'
                    : 'text-amber-400'
                }`}>
                  {deletingRecord.status}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-amber-400/90 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl">
              ⚠️ Esta ação não pode ser desfeita. O registro será removido e os indicadores/gráficos do Dashboard serão recalculados automaticamente.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setDeletingRecord(null)}
                className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-white font-bold rounded-xl text-xs transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="py-2.5 px-5 bg-gradient-to-r from-red-600 to-red-700 hover:brightness-110 text-white font-extrabold rounded-xl text-xs transition cursor-pointer shadow-lg shadow-red-600/20 active:scale-95 flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Sim, Excluir Registro</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: LANÇAMENTO MANUAL DE PRESENÇA (EXCLUSIVO ADMIN) */}
      {showManualModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-orange-500/40 shadow-2xl relative animate-scale-in text-left space-y-4">
            <button
              type="button"
              onClick={() => setShowManualModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-orange-500 border-b border-neutral-850 pb-3">
              <div className="p-3 bg-orange-500/10 border border-orange-500/20 rounded-2xl shrink-0">
                <Plus className="w-6 h-6 text-orange-500" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">Adicionar Presença Manual</h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Lançamento retroativo para professores e instrutores • Exclusivo Administrador
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmManualPresenca} className="space-y-3.5">
              {/* Seleção do Docente */}
              <div>
                <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Professor / Instrutor *
                </label>
                <select
                  value={manualDocenteId}
                  onChange={(e) => setManualDocenteId(e.target.value)}
                  required
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                >
                  <option value="">Selecione um professor ou instrutor...</option>
                  {docentesDisponiveis.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nome} ({u.tipo === 'instrutor' ? 'Instrutor' : 'Professor'}{u.faixa ? ` - ${u.faixa}` : ''})
                    </option>
                  ))}
                </select>
              </div>

              {/* Data e Horário */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                    Data da Presença *
                  </label>
                  <input
                    type="date"
                    value={manualData}
                    onChange={(e) => setManualData(e.target.value)}
                    required
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                  />
                  <span className="text-[10px] text-neutral-500 mt-1 block">
                    Permite datas retroativas
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                    Horário do Treino
                  </label>
                  <input
                    type="time"
                    value={manualHorario}
                    onChange={(e) => setManualHorario(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                  />
                </div>
              </div>

              {/* Turma (Opcional) */}
              <div>
                <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Turma Vinculada (Opcional)
                </label>
                <select
                  value={manualTurma}
                  onChange={(e) => setManualTurma(e.target.value)}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                >
                  <option value="">Selecione uma turma (ou deixe em branco)...</option>
                  {(turmas || []).map((t: any) => (
                    <option key={t.id} value={t.nome || t.id}>
                      {t.nome} {t.horario ? `(${t.horario})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Justificativa / Observação */}
              <div>
                <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Observação / Justificativa do Lançamento
                </label>
                <textarea
                  value={manualJustificativa}
                  onChange={(e) => setManualJustificativa(e.target.value)}
                  placeholder="Ex.: Presença confirmada no treino de sábado, substituição de aula, etc."
                  rows={2}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl p-3 text-xs focus:border-orange-500 outline-none transition resize-none"
                />
              </div>

              <div className="bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-300/90 leading-relaxed">
                  Este registro entrará com status <strong>CONFIRMADO</strong> com identificação de <strong>origem manual</strong> e validação assinada por {currentUser.nome}.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-850">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-white font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingManual}
                  className="py-2.5 px-5 bg-gradient-to-r from-orange-500 to-amber-600 hover:brightness-110 text-white font-extrabold rounded-xl text-xs transition cursor-pointer shadow-lg shadow-orange-500/20 active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmittingManual ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Confirmar Presença Manual</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
