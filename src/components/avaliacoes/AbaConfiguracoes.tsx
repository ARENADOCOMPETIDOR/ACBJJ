import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  EvaluationCycle,
  EvaluationSettings,
  User,
  AulaCancelada,
} from '../../types';
import {
  Settings,
  ShieldCheck,
  Lock,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Calendar,
} from 'lucide-react';
import {
  sanitizarEProtegerCriterios,
  isCriterioOficial,
  criarCriterioManual,
  restaurarCriteriosOficiais,
  CRITERIOS_OFICIAIS,
} from './criteriosProtegidos';

interface AbaConfiguracoesProps {
  currentUser: User;
  activeCycle: EvaluationCycle;
  allCycles: EvaluationCycle[];
  settings: EvaluationSettings;
  onUpdateSettings: (newSettings: EvaluationSettings) => void;
  onEncerrarCiclo: (nomeNovoCiclo: string) => void;
  onReabrirCiclo?: (cicloId: string) => void;
  aulasCanceladas?: AulaCancelada[];
  onUpdateAulasCanceladas?: (items: AulaCancelada[]) => Promise<void>;
}

export default function AbaConfiguracoes({
  currentUser,
  activeCycle,
  allCycles,
  settings,
  onUpdateSettings,
  onEncerrarCiclo,
  onReabrirCiclo,
  aulasCanceladas = [],
  onUpdateAulasCanceladas,
}: AbaConfiguracoesProps) {
  const isAdmin = currentUser?.tipo === 'admin';

  // Settings Local State (protegido contra os 2 critérios errados e garantindo os 3 oficiais)
  const [notaMinima, setNotaMinima] = useState<number>(Number(settings?.notaMinima ?? 7.0));
  const [frequenciaMinima, setFrequenciaMinima] = useState<number>(
    Number(settings?.frequenciaMinima ?? 75)
  );
  const [criterios, setCriterios] = useState(() => sanitizarEProtegerCriterios(settings?.criterios));

  useEffect(() => {
    if (settings) {
      setNotaMinima(Number(settings.notaMinima ?? 7.0));
      setFrequenciaMinima(Number(settings.frequenciaMinima ?? 75));
      if (Array.isArray(settings.criterios)) {
        setCriterios(sanitizarEProtegerCriterios(settings.criterios));
      }
    }
  }, [settings]);

  // Encerrar Ciclo Modal state
  const [showEncerrarModal, setShowEncerrarModal] = useState(false);
  const [novoCicloNome, setNovoCicloNome] = useState('');

  // Delete Criterion Confirmation Modal state
  const [deletingCrit, setDeletingCrit] = useState<{ id: string; nome: string } | null>(null);

  // Restore Official Criteria Modal state (bonito e elegante)
  const [showRestaurarModal, setShowRestaurarModal] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Reopen Cycle Confirmation Modal state
  const [cicloToReopen, setCicloToReopen] = useState<EvaluationCycle | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [novaDataInicioRecesso, setNovaDataInicioRecesso] = useState('2026-12-24');
  const [novaDataFimRecesso, setNovaDataFimRecesso] = useState('2027-01-03');
  const [recessoSaving, setRecessoSaving] = useState(false);
  const [recessoMessage, setRecessoMessage] = useState<string | null>(null);
  const [recessoError, setRecessoError] = useState<string | null>(null);
  const [recessoToRemove, setRecessoToRemove] = useState<AulaCancelada | null>(null);

  const recessosAtivos = aulasCanceladas
    .filter((item) =>
      item.status !== 'revertida' &&
      (String(item.turmaId) === '*' || String(item.turmaNome || '').trim().toLowerCase() === 'todas as turmas') &&
      item.motivo?.toLowerCase().includes('recesso geral')
    )
    .sort((a, b) => a.data.localeCompare(b.data));

  const handleAddRecesso = async () => {
    if (!isAdmin || !onUpdateAulasCanceladas) return;

    const validarData = (valor: string) => {
      const [ano, mes, dia] = valor.split('-').map(Number);
      return valor.length === 10 &&
        Number.isInteger(ano) && Number.isInteger(mes) && Number.isInteger(dia) &&
        new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10) === valor;
    };

    if (!validarData(novaDataInicioRecesso) || !validarData(novaDataFimRecesso)) {
      setRecessoError('Informe uma data de início e uma data de fim válidas.');
      return;
    }

    if (novaDataFimRecesso < novaDataInicioRecesso) {
      setRecessoError('A data de fim não pode ser anterior à data de início.');
      return;
    }

    const inicio = new Date(`${novaDataInicioRecesso}T12:00:00Z`);
    const fim = new Date(`${novaDataFimRecesso}T12:00:00Z`);
    const totalDias = Math.round((fim.getTime() - inicio.getTime()) / 86400000) + 1;

    if (totalDias > 366) {
      setRecessoError('O período de recesso não pode ultrapassar 366 dias.');
      return;
    }

    const datas: string[] = [];
    for (let dia = new Date(inicio); dia <= fim; dia.setUTCDate(dia.getUTCDate() + 1)) {
      datas.push(dia.toISOString().slice(0, 10));
    }

    const agora = new Date().toISOString();
    const registrosPorData = new Map(
      aulasCanceladas
        .filter((item) =>
          item.turmaId === '*' &&
          item.motivo?.toLowerCase().includes('recesso geral')
        )
        .map((item) => [item.data, item])
    );

    const novosRegistros: AulaCancelada[] = [];
    let jaProtegidos = 0;

    for (const data of datas) {
      const existente = registrosPorData.get(data);
      if (existente?.status !== 'revertida') {
        if (existente) {
          jaProtegidos++;
          continue;
        }
      }

      const novoRegistro: AulaCancelada = {
        ...(existente || {}),
        id: existente?.id || `recesso-geral-${data}`,
        turmaId: '*',
        turmaNome: 'TODAS AS TURMAS',
        data,
        motivo: 'Recesso geral da academia',
        canceladoPorId: String(currentUser.id),
        canceladoPorNome: currentUser.nome || 'Administração',
        canceladoPorTipo: 'admin',
        criadoEm: existente?.criadoEm || agora,
        status: 'cancelada',
      };
      novosRegistros.push(novoRegistro);
    }

    if (novosRegistros.length === 0) {
      setRecessoError('Todas as datas desse período já estão protegidas pelo recesso.');
      return;
    }

    const idsAtualizados = new Set(novosRegistros.map((item) => item.id));
    const next = [
      ...novosRegistros,
      ...aulasCanceladas.filter((item) => !idsAtualizados.has(item.id)),
    ];

    setRecessoSaving(true);
    setRecessoError(null);
    setRecessoMessage(null);
    try {
      await onUpdateAulasCanceladas(next);
      const dataInicioFormatada = new Date(`${novaDataInicioRecesso}T12:00:00`).toLocaleDateString('pt-BR');
      const dataFimFormatada = new Date(`${novaDataFimRecesso}T12:00:00`).toLocaleDateString('pt-BR');
      const totalProtegidas = novosRegistros.length + jaProtegidos;
      setRecessoMessage(
        `Recesso aplicado de ${dataInicioFormatada} até ${dataFimFormatada}: ${totalProtegidas} dia(s) protegido(s).`
      );
    } catch (error) {
      setRecessoError(error instanceof Error ? error.message : 'Não foi possível salvar o recesso.');
    } finally {
      setRecessoSaving(false);
    }
  };

  const handleConfirmRemoveRecesso = async () => {
    if (!recessoToRemove || !isAdmin || !onUpdateAulasCanceladas) return;
    const removed = {
      ...recessoToRemove,
      status: 'revertida' as const,
      revertidoEm: new Date().toISOString(),
      revertidoPorId: String(currentUser.id),
      revertidoPorNome: currentUser.nome || 'Administração',
    };
    const next = aulasCanceladas.map((item) => item.id === recessoToRemove.id ? removed : item);

    setRecessoSaving(true);
    setRecessoError(null);
    setRecessoMessage(null);
    try {
      await onUpdateAulasCanceladas(next);
      setRecessoMessage(`Recesso de ${new Date(`${recessoToRemove.data}T12:00:00`).toLocaleDateString('pt-BR')} retirado. A apuração normal foi reativada para essa data.`);
      setRecessoToRemove(null);
    } catch (error) {
      setRecessoError(error instanceof Error ? error.message : 'Não foi possível retirar o recesso.');
    } finally {
      setRecessoSaving(false);
    }
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const criteriosProtegidos = sanitizarEProtegerCriterios(criterios);

    if (criteriosProtegidos.length === 0) {
      setConfigError('Você deve manter ao menos um critério de avaliação!');
      return;
    }
    setConfigError(null);

    // Garante que o estado local reflita os critérios protegidos
    setCriterios(criteriosProtegidos);

    onUpdateSettings({
      notaMinima: Number(notaMinima),
      frequenciaMinima: Number(frequenciaMinima),
      criterios: criteriosProtegidos,
    });

    setSaveSuccess(true);
    setTimeout(() => {
      setSaveSuccess(false);
    }, 4000);
  };

  const handleAddCrit = () => {
    const novoCrit = criarCriterioManual('Novo Critério');
    setCriterios([
      ...criterios,
      novoCrit,
    ]);
    setConfigError(null);
  };

  const handleRestaurarOficiais = () => {
    setShowRestaurarModal(true);
  };

  const handleConfirmRestaurar = () => {
    setCriterios(restaurarCriteriosOficiais());
    setShowRestaurarModal(false);
    setConfigError(null);
  };

  const handleConfirmRemoveCrit = () => {
    if (!deletingCrit) return;
    if (isCriterioOficial(deletingCrit.id)) {
      setDeletingCrit(null);
      return;
    }
    if (criterios.length <= 1) {
      setConfigError('Você deve manter ao menos um critério de avaliação!');
      setDeletingCrit(null);
      return;
    }
    setCriterios(criterios.filter((c) => c.id !== deletingCrit.id));
    setDeletingCrit(null);
  };

  const handleConfirmEncerrar = () => {
    if (!novoCicloNome.trim()) {
      alert('Digite o nome do novo ciclo (ex: 2º Semestre 2026)!');
      return;
    }

    onEncerrarCiclo(novoCicloNome.trim());
    setShowEncerrarModal(false);
    setNovoCicloNome('');
  };

  // Generate suggested next cycle name (e.g. 1º Semestre 2026 -> 2º Semestre 2026 -> 1º Semestre 2027)
  const getSuggestedNextCycleName = (currentName: string) => {
    if (currentName.includes('1º Semestre')) {
      return currentName.replace('1º Semestre', '2º Semestre');
    }
    if (currentName.includes('2º Semestre')) {
      const parts = currentName.split(' ');
      const year = parseInt(parts[parts.length - 1], 10) || new Date().getFullYear();
      return `1º Semestre ${year + 1}`;
    }
    return `Novo Ciclo ${new Date().getFullYear()}`;
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* HEADER */}
      <div className="bg-[#141414] border border-neutral-800 p-6 rounded-3xl flex items-center justify-between flex-wrap gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="p-3.5 bg-gradient-to-tr from-neutral-800 to-neutral-700 border border-neutral-700 rounded-2xl text-white shadow-lg">
            <Settings className="w-6 h-6 text-orange-400" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-orange-400 tracking-wider block">
              Gestão de Parâmetros e Regras do Sistema
            </span>
            <h2 className="text-lg font-extrabold text-white">
              Configurações & Gestão de Ciclos
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Defina a nota e frequência mínimas para aprovação, gerencie critérios e encerre semestres.
            </p>
          </div>
        </div>

        {!isAdmin && (
          <div className="bg-amber-500/10 border border-amber-500/20 text-amber-400 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Lock className="w-4 h-4" /> Somente Leitura (Apenas Admin pode editar)
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* PARAMETERS FORM */}
        <form
          onSubmit={handleSaveConfig}
          className="bg-[#141414] border border-neutral-800 p-6 rounded-3xl space-y-6"
        >
          <div className="border-b border-neutral-850 pb-4">
            <h3 className="text-base font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-orange-500" />
              Critérios Mínimos de Aprovação
            </h3>
            <p className="text-xs text-neutral-400 mt-1">
              Para ser APROVADO, o aluno deve atender a AMBOS os critérios simultaneamente.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-neutral-300">
                Nota Mínima (Média Final):
              </label>
              <input
                type="number"
                min="0"
                max="10"
                step="0.5"
                disabled={!isAdmin}
                value={notaMinima}
                onChange={(e) => setNotaMinima(parseFloat(e.target.value) || 0)}
                className="w-full bg-black border border-neutral-800 rounded-xl p-3 text-xs text-white font-extrabold focus:border-orange-500 outline-none disabled:opacity-50"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-neutral-300">
                Frequência Mínima (%):
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="5"
                disabled={!isAdmin}
                value={frequenciaMinima}
                onChange={(e) => setFrequenciaMinima(parseFloat(e.target.value) || 0)}
                className="w-full bg-black border border-neutral-800 rounded-xl p-3 text-xs text-white font-extrabold focus:border-orange-500 outline-none disabled:opacity-50"
              />
            </div>
          </div>

          {/* CRITERIA LIST */}
          {/* CRITERIA LIST COM PROTEÇÃO BLINDADA */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-2">
              <div>
                <h4 className="text-xs font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Critérios do Lançamento ({criterios.length})
                </h4>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Protegido: apenas os 3 critérios oficiais são padrão. Novos critérios apenas se adicionados manualmente.
                </p>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestaurarOficiais}
                    title="Restaurar apenas os 3 critérios oficiais"
                    className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-xs font-bold rounded-lg transition flex items-center gap-1 cursor-pointer border border-neutral-700"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-orange-400" /> Restaurar Oficiais
                  </button>
                  <button
                    type="button"
                    onClick={handleAddCrit}
                    className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-orange-400 text-xs font-bold rounded-lg transition flex items-center gap-1 cursor-pointer border border-neutral-700"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Critério
                  </button>
                </div>
              )}
            </div>

            {/* BARRA DESTATUS DOS 3 CRITÉRIOS OFICIAIS */}
            <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-2xl flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-neutral-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>
                  <strong className="text-white">3 Oficiais Ativos:</strong> Média Técnica & Posições • Desenvolvimento & Postura • Disciplina & Assiduidade
                </span>
              </div>
              <span className="text-[10px] text-neutral-500 uppercase font-black">
                Arquivo .ts Protegido
              </span>
            </div>

            <div className="space-y-3">
              {criterios.map((c, idx) => {
                const isOficial = isCriterioOficial(c.id);
                return (
                  <div
                    key={c.id}
                    className="bg-[#181818] border border-neutral-850 p-3.5 rounded-2xl flex items-start gap-3 transition-colors hover:border-neutral-750"
                  >
                    <span className="text-xs font-black text-neutral-500 pt-2 w-5 shrink-0">
                      #{idx + 1}
                    </span>
                    <div className="flex-1 space-y-2 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          {isOficial ? (
                            <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-extrabold rounded-md uppercase flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3" /> Oficial Blindado
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-orange-500/10 border border-orange-500/20 text-orange-400 text-[10px] font-extrabold rounded-md uppercase flex items-center gap-1">
                              <Plus className="w-3 h-3" /> Adicionado Manualmente
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-neutral-500">
                            id: {c.id}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          disabled={!isAdmin}
                          value={c.nome}
                          placeholder="Nome do critério"
                          onChange={(e) => {
                            const copy = [...criterios];
                            copy[idx].nome = e.target.value;
                            setCriterios(copy);
                          }}
                          className="flex-1 bg-black border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:border-orange-500 outline-none disabled:opacity-50"
                        />
                        <div className="w-24 shrink-0 flex items-center gap-1 bg-black border border-neutral-800 rounded-xl px-2 py-1.5" title="Peso do critério no cálculo da média ponderada">
                          <span className="text-[10px] font-bold text-neutral-500 uppercase">Peso:</span>
                          <input
                            type="number"
                            min="1"
                            max="10"
                            step="1"
                            disabled={!isAdmin}
                            value={c.peso || 1}
                            onChange={(e) => {
                              const copy = [...criterios];
                              copy[idx].peso = Math.max(1, parseInt(e.target.value, 10) || 1);
                              setCriterios(copy);
                            }}
                            className="w-full bg-transparent text-xs font-bold text-white focus:outline-none text-center disabled:opacity-50"
                          />
                        </div>
                      </div>

                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={c.descricao || ''}
                        placeholder="Descrição do critério (ex: Avaliação técnica de postura e execuções)..."
                        onChange={(e) => {
                          const copy = [...criterios];
                          copy[idx].descricao = e.target.value;
                          setCriterios(copy);
                        }}
                        className="w-full bg-[#121212] border border-neutral-800 rounded-xl px-3 py-1.5 text-[11px] text-neutral-300 placeholder-neutral-550 focus:border-orange-500/70 outline-none disabled:opacity-50"
                      />
                    </div>
                    {isAdmin && !isOficial && (
                      <button
                        type="button"
                        onClick={() => setDeletingCrit({ id: c.id, nome: c.nome })}
                        className="p-2 text-neutral-500 hover:text-red-400 transition cursor-pointer shrink-0 mt-1"
                        title="Excluir critério manual"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {configError && (
            <div className="p-3 bg-red-950/40 border border-red-500/30 rounded-xl text-xs text-red-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{configError}</span>
            </div>
          )}

          {saveSuccess && (
            <div className="p-3.5 bg-emerald-950/60 border border-emerald-500/40 rounded-2xl text-xs text-emerald-400 flex items-center gap-2.5 animate-fade-in shadow-lg">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
              <div>
                <strong className="block font-bold">Parâmetros Salvos com Sucesso!</strong>
                <span className="text-[11px] text-emerald-300/80">Critérios de avaliação atualizados e sincronizados no sistema.</span>
              </div>
            </div>
          )}

          {isAdmin && (
            <button
              type="submit"
              className="w-full py-3 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" /> Salvar Parâmetros
            </button>
          )}
        </form>

        {/* CYCLE MANAGEMENT */}
        <div className="bg-[#141414] border border-neutral-800 p-6 rounded-3xl space-y-6 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="border-b border-neutral-850 pb-4">
              <h3 className="text-base font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
                <Calendar className="w-5 h-5 text-orange-500" />
                Gerenciamento do Ciclo Atual
              </h3>
              <p className="text-xs text-neutral-400 mt-1">
                Controle do período semestral vigente na academia.
              </p>
            </div>

            <div className="bg-[#181818] border border-neutral-800 p-5 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
                  Ciclo Ativo
                </span>
                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-black rounded-full uppercase">
                  ● Ativo Em Andamento
                </span>
              </div>

              <h4 className="text-xl font-black text-white">{activeCycle.nome}</h4>
              <p className="text-xs text-neutral-400">
                Iniciado em: {activeCycle.dataInicio || '01/01/2026'}
              </p>

              <div className="p-3 bg-neutral-900 border border-neutral-850 rounded-xl text-xs text-neutral-400 leading-relaxed">
                ℹ️ Ao encerrar o ciclo, todas as avaliações atuais serão arquivadas no histórico permanente e um novo ciclo zerado será iniciado para os alunos.
              </div>
            </div>
            {/* CALENDÁRIO DE RECESSO GERAL */}
            <section className="bg-[#141414] border border-neutral-800 p-6 rounded-3xl space-y-5">
              <div className="flex items-center gap-3 border-b border-neutral-850 pb-4">
                <div className="p-3 bg-orange-500/10 border border-orange-500/20 rounded-2xl text-orange-400">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white uppercase tracking-wider">Calendário de Recesso</h3>
                  <p className="text-xs text-neutral-400 mt-1">Informe a data de início e a data de fim. Todos os dias do intervalo, inclusive as duas pontas, serão protegidos para todas as turmas.</p>
                </div>
              </div>

              <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-2xl space-y-3">
                <p className="text-xs text-neutral-300 leading-relaxed">
                  Todos os dias entre o início e o fim ficam sem cobrança de presença, justificativas de ausência e faltas automáticas. Você pode retirar qualquer data individualmente na lista abaixo.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Data de início</label>
                    <input
                      type="date"
                      value={novaDataInicioRecesso}
                      onChange={(e) => setNovaDataInicioRecesso(e.target.value)}
                      disabled={!isAdmin || recessoSaving}
                      className="w-full bg-black border border-neutral-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-orange-500 disabled:opacity-50"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Data de fim</label>
                    <input
                      type="date"
                      value={novaDataFimRecesso}
                      min={novaDataInicioRecesso}
                      onChange={(e) => setNovaDataFimRecesso(e.target.value)}
                      disabled={!isAdmin || recessoSaving}
                      className="w-full bg-black border border-neutral-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-orange-500 disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddRecesso()}
                    disabled={!isAdmin || !onUpdateAulasCanceladas || recessoSaving}
                    className="w-full sm:w-auto px-5 py-3 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider transition disabled:opacity-50 cursor-pointer"
                  >
                    {recessoSaving ? 'Salvando...' : 'Aplicar período'}
                  </button>
                </div>
                {!isAdmin && <p className="text-[10px] text-amber-400">Somente o administrador pode alterar o calendário de recesso.</p>}
                {recessoError && <p role="alert" className="text-xs text-red-400">{recessoError}</p>}
                {recessoMessage && <p className="text-xs text-emerald-400">{recessoMessage}</p>}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold text-white uppercase tracking-wider">Dias protegidos</h4>
                  <span className="text-[10px] text-neutral-500">{recessosAtivos.length} dia(s) ativo(s)</span>
                </div>
                {recessosAtivos.length === 0 ? (
                  <div className="text-xs text-neutral-500 bg-neutral-900/60 border border-neutral-800 rounded-xl p-4">
                    Nenhum dia de recesso cadastrado.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {recessosAtivos.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-3 bg-[#181818] border border-neutral-800 rounded-xl p-3">
                        <div className="min-w-0">
                          <strong className="block text-sm text-white">{new Date(`${item.data}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</strong>
                          <span className="text-[10px] text-emerald-400">Todas as turmas • Recesso ativo</span>
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setRecessoToRemove(item)}
                            disabled={recessoSaving}
                            className="shrink-0 px-3 py-2 text-[10px] font-bold uppercase rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 transition disabled:opacity-50 cursor-pointer"
                          >
                            Retirar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {isAdmin && (
            <div className="pt-4 border-t border-neutral-850 space-y-3">
              <button
                type="button"
                onClick={() => {
                  setNovoCicloNome(getSuggestedNextCycleName(activeCycle.nome));
                  setShowEncerrarModal(true);
                }}
                className="w-full py-3.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-orange-400 font-extrabold text-xs uppercase tracking-wider rounded-2xl transition cursor-pointer flex items-center justify-center gap-2 shadow-md"
              >
                <Lock className="w-4 h-4 text-orange-400" />
                Encerrar Ciclo Atual & Iniciar Novo
              </button>

              {allCycles.filter((c) => c.status === 'encerrado').length > 0 && onReabrirCiclo && (
                <div className="pt-2">
                  <span className="text-[10px] font-bold text-neutral-500 uppercase block mb-1">
                    Reabrir ciclo encerrado:
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) {
                        const found = allCycles.find((c) => c.id === e.target.value);
                        if (found) {
                          setCicloToReopen(found);
                        }
                      }
                    }}
                    className="w-full bg-black border border-neutral-800 rounded-xl p-2.5 text-xs text-white outline-none cursor-pointer"
                  >
                    <option value="">-- Selecione para reabrir --</option>
                    {allCycles
                      .filter((c) => c.status === 'encerrado')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          Reabrir: {c.nome}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>
      </div>



      {recessoToRemove && createPortal(
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-red-500/30 rounded-3xl w-full max-w-md p-6 space-y-5 shadow-2xl text-left">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">Retirar dia de recesso?</h3>
                <p className="text-xs text-neutral-400 mt-1">{new Date(`${recessoToRemove.data}T12:00:00`).toLocaleDateString('pt-BR')}</p>
              </div>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed">
              Ao retirar, a data volta a ser considerada pelo sistema de presença e poderá gerar pendência ou falta conforme as regras normais.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRecessoToRemove(null)} disabled={recessoSaving} className="px-4 py-2.5 rounded-xl border border-neutral-700 text-neutral-300 text-xs font-bold hover:bg-neutral-800 transition cursor-pointer">Manter recesso</button>
              <button type="button" onClick={() => void handleConfirmRemoveRecesso()} disabled={recessoSaving} className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer">{recessoSaving ? 'Salvando...' : 'Confirmar retirada'}</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CONFIRMATION MODAL FOR ENCERRAMENTO DO CICLO */}
      {showEncerrarModal && createPortal(
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in select-none">
          <div className="bg-[#141414] border border-orange-500/30 rounded-3xl w-full max-w-lg p-6 space-y-5 shadow-2xl text-left">
            <div className="flex items-center gap-3 border-b border-neutral-800 pb-4">
              <div className="p-3 bg-orange-500/10 border border-orange-500/20 text-orange-400 rounded-2xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white uppercase tracking-wider">
                  Encerrar Ciclo {activeCycle.nome}
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Confirmar arquivamento semestral e início do próximo ciclo.
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-neutral-300 leading-relaxed bg-[#181818] p-4 rounded-2xl border border-neutral-850">
              <p>Ao encerrar este ciclo:</p>
              <ul className="list-disc list-inside space-y-1 text-neutral-400">
                <li>Todas as notas e frequências atuais serão <strong>arquivadas no Histórico</strong>.</li>
                <li>Nenhum dado será apagado.</li>
                <li>Um novo ciclo limpo será ativado para os alunos.</li>
              </ul>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white">
                Nome do Novo Ciclo que será Criado:
              </label>
              <input
                type="text"
                value={novoCicloNome}
                onChange={(e) => setNovoCicloNome(e.target.value)}
                placeholder="Ex: 2º Semestre 2026"
                className="w-full bg-black border border-neutral-800 rounded-xl p-3 text-xs text-white font-extrabold focus:border-orange-500 outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setShowEncerrarModal(false)}
                className="px-4 py-2.5 rounded-xl border border-neutral-700 text-neutral-300 text-xs font-bold hover:bg-neutral-800 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmEncerrar}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white text-xs font-extrabold shadow-lg transition cursor-pointer"
              >
                Confirmar e Encerrar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CONFIRMATION MODAL FOR DELETING A CRITERION */}
      {deletingCrit && createPortal(
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in select-none">
          <div className="bg-[#141414] border border-red-500/40 rounded-3xl w-full max-w-md p-6 space-y-5 shadow-2xl text-left">
            <div className="flex items-center gap-3 border-b border-neutral-800 pb-4">
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white uppercase tracking-wider">
                  Excluir Critério?
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Confirmar exclusão do critério de lançamento.
                </p>
              </div>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed bg-[#181818] p-4 rounded-2xl border border-neutral-850">
              Tem certeza de que deseja excluir o critério <strong className="text-white font-bold">"{deletingCrit.nome}"</strong>? Esta ação não afetará os lançamentos já finalizados em ciclos passados.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setDeletingCrit(null)}
                className="px-4 py-2.5 rounded-xl border border-neutral-700 text-neutral-300 text-xs font-bold hover:bg-neutral-800 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveCrit}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow-lg transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Sim, Excluir</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL ELEGANTE DE RESTAURAÇÃO DOS CRITÉRIOS OFICIAIS */}
      {showRestaurarModal && createPortal(
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in select-none">
          <div className="bg-[#141414] border border-emerald-500/30 rounded-3xl w-full max-w-lg p-6 space-y-5 shadow-2xl text-left">
            <div className="flex items-center gap-3 border-b border-neutral-800 pb-4">
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white uppercase tracking-wider">
                  Restaurar Critérios Oficiais
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Blindagem e redefinição padrão do sistema ACBJJ
                </p>
              </div>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Deseja restaurar os <strong className="text-white font-extrabold">3 critérios oficiais</strong> da Arena do Competidor? Quaisquer critérios criados manualmente fora da regra oficial serão removidos.
            </p>

            <div className="bg-[#181818] p-4 rounded-2xl border border-neutral-850 space-y-2.5">
              <span className="text-[10px] font-black uppercase text-neutral-500 tracking-wider block">
                Critérios Oficiais que serão ativados:
              </span>
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 bg-neutral-900/80 p-2.5 rounded-xl border border-neutral-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="text-xs font-bold text-white block">1. Média Técnica & Posições</span>
                    <span className="text-[11px] text-neutral-400 block truncate">Avaliação de domínio técnico e execução das posições fundamentais</span>
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-black rounded uppercase shrink-0">Oficial</span>
                </div>

                <div className="flex items-center gap-2.5 bg-neutral-900/80 p-2.5 rounded-xl border border-neutral-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="text-xs font-bold text-white block">2. Desenvolvimento & Postura</span>
                    <span className="text-[11px] text-neutral-400 block truncate">Evolução constante, maturidade desportiva e atitude no tatame</span>
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-black rounded uppercase shrink-0">Oficial</span>
                </div>

                <div className="flex items-center gap-2.5 bg-neutral-900/80 p-2.5 rounded-xl border border-neutral-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="text-xs font-bold text-white block">3. Disciplina & Assiduidade</span>
                    <span className="text-[11px] text-neutral-400 block truncate">Respeito à doutrina marcial, colegas, pontualidade e assiduidade</span>
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-black rounded uppercase shrink-0">Oficial</span>
                </div>
              </div>
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-300/90 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <span>Esta ação redefine a lista ativa exclusivamente para os 3 oficiais protegidos. Lançamentos arquivados de ciclos passados permanecem inalterados.</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setShowRestaurarModal(false)}
                className="px-4 py-2.5 rounded-xl border border-neutral-700 text-neutral-300 text-xs font-bold hover:bg-neutral-800 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRestaurar}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-extrabold shadow-lg transition cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Sim, Restaurar Oficiais</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CONFIRMATION MODAL FOR REOPENING CYCLE */}
      {cicloToReopen && createPortal(
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in select-none">
          <div className="bg-[#141414] border border-orange-500/30 rounded-3xl w-full max-w-md p-6 space-y-5 shadow-2xl text-left">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center shrink-0">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  Reabrir Ciclo
                </h3>
                <p className="text-xs text-neutral-400">
                  Confirmar reabertura do ciclo encerrado.
                </p>
              </div>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed bg-[#181818] p-4 rounded-2xl border border-neutral-850">
              Tem certeza de que deseja reabrir o ciclo <strong className="text-white font-bold">"{cicloToReopen.nome}"</strong> para edição?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setCicloToReopen(null)}
                className="px-4 py-2.5 rounded-xl border border-neutral-700 text-neutral-300 text-xs font-bold hover:bg-neutral-800 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onReabrirCiclo) {
                    onReabrirCiclo(cicloToReopen.id);
                  }
                  setCicloToReopen(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white text-xs font-extrabold shadow-lg transition cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Sim, Reabrir Ciclo</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
