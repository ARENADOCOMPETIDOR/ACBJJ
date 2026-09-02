import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckSquare,
  Square,
  Plus,
  Filter,
  Search,
  Calendar,
  Clock,
  User,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Edit2,
  Layers,
  Sparkles,
  ChevronRight,
  MoreVertical,
  X,
  Send,
  Flag,
  ArrowRight,
  ListTodo,
  Kanban,
  Check
} from 'lucide-react';
import {
  User as UserType,
  Student,
  Professor,
  ClassUnit,
  OperationalTask,
  CategoriaTarefa,
  PrioridadeTarefa,
  StatusTarefa,
  StudentDocumentItem,
  RenewalRecord,
  RetentionRiskStudent,
  AulaExperimental
} from '../types';
import { getSaoPauloDateInfo } from '../utils/scheduleUtils';

interface FilaTarefasPaneProps {
  currentUser: UserType;
  tasks: OperationalTask[];
  alunos?: Student[];
  professores?: Professor[];
  turmas?: ClassUnit[];
  studentDocuments?: StudentDocumentItem[];
  registrosRenovacao?: RenewalRecord[];
  alunosRiscoRetencao?: RetentionRiskStudent[];
  aulasExperimentais?: AulaExperimental[];
  onSaveTask: (task: OperationalTask) => void;
  onDeleteTask?: (taskId: string) => void;
  onToggleTaskStatus?: (taskId: string) => void;
  themeKey?: string;
}

const CATEGORIAS_TAREFAS: { key: CategoriaTarefa; label: string; color: string }[] = [
  { key: 'documento', label: 'Validação de Documentos', color: 'blue' },
  { key: 'renovacao', label: 'Renovação de Matrícula', color: 'amber' },
  { key: 'retencao', label: 'Retenção & Evasão', color: 'red' },
  { key: 'aula_experimental', label: 'Aula Experimental', color: 'orange' },
  { key: 'graduacao', label: 'Graduação & Provas', color: 'purple' },
  { key: 'cobranca', label: 'Cobrança & Financeiro', color: 'emerald' },
  { key: 'atendimento', label: 'Atendimento & Recepção', color: 'cyan' },
  { key: 'geral', label: 'Geral & Administrativo', color: 'neutral' },
];

export default function FilaTarefasPane({
  currentUser,
  tasks = [],
  alunos = [],
  professores = [],
  turmas = [],
  studentDocuments = [],
  registrosRenovacao = [],
  alunosRiscoRetencao = [],
  aulasExperimentais = [],
  onSaveTask,
  onDeleteTask = () => {},
  onToggleTaskStatus,
  themeKey = 'orange',
}: FilaTarefasPaneProps) {
  const isAdmin = currentUser.tipo === 'admin';

  // View state: 'kanban' | 'lista'
  const [viewMode, setViewMode] = useState<'kanban' | 'lista'>('kanban');

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [priorityFilter, setPriorityFilter] = useState<string>('todos');
  const [categoryFilter, setCategoryFilter] = useState<string>('todos');
  const [responsibleFilter, setResponsibleFilter] = useState<string>('todos');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modals
  const [showNewTaskModal, setShowNewTaskModal] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<OperationalTask | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<OperationalTask | null>(null);

  // Form states for Create/Edit
  const [formTitulo, setFormTitulo] = useState('');
  const [formDescricao, setFormDescricao] = useState('');
  const [formCategoria, setFormCategoria] = useState<CategoriaTarefa>('geral');
  const [formPrioridade, setFormPrioridade] = useState<PrioridadeTarefa>('media');
  const [formStatus, setFormStatus] = useState<StatusTarefa>('pendente');
  const [formDataVencimento, setFormDataVencimento] = useState('');
  const [formResponsavelId, setFormResponsavelId] = useState<string>('');
  const [formAlunoId, setFormAlunoId] = useState<string>('');
  const [formChecklist, setFormChecklist] = useState<{ id: string; texto: string; concluido: boolean }[]>([]);
  const [newChecklistText, setNewChecklistText] = useState('');

  // Open modal for new task
  const handleOpenNewTask = () => {
    setEditingTask(null);
    setFormTitulo('');
    setFormDescricao('');
    setFormCategoria('geral');
    setFormPrioridade('media');
    setFormStatus('pendente');
    setFormDataVencimento('');
    setFormResponsavelId(String(currentUser.id));
    setFormAlunoId('');
    setFormChecklist([]);
    setNewChecklistText('');
    setShowNewTaskModal(true);
  };

  // Open modal for editing existing task
  const handleOpenEditTask = (task: OperationalTask) => {
    setEditingTask(task);
    setFormTitulo(task.titulo);
    setFormDescricao(task.descricao || '');
    setFormCategoria(task.categoria);
    setFormPrioridade(task.prioridade);
    setFormStatus(task.status);
    setFormDataVencimento(task.dataVencimento || '');
    setFormResponsavelId(task.responsavelId ? String(task.responsavelId) : '');
    setFormAlunoId(task.alunoId ? String(task.alunoId) : '');
    setFormChecklist(task.checklist || []);
    setNewChecklistText('');
    setShowNewTaskModal(true);
  };

  // Add checklist item in modal
  const handleAddChecklistItem = () => {
    if (!newChecklistText.trim()) return;
    setFormChecklist((prev) => [
      ...prev,
      { id: `chk-${Date.now()}-${Math.random()}`, texto: newChecklistText.trim(), concluido: false },
    ]);
    setNewChecklistText('');
  };

  // Toggle checklist item in modal
  const handleToggleModalChecklistItem = (id: string) => {
    setFormChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, concluido: !item.concluido } : item))
    );
  };

  // Remove checklist item
  const handleRemoveChecklistItem = (id: string) => {
    setFormChecklist((prev) => prev.filter((item) => item.id !== id));
  };

  // Save Task
  const handleSaveForm = () => {
    if (!formTitulo.trim()) {
      alert('Por favor, informe o título da tarefa.');
      return;
    }

    const selectedAluno = alunos.find((a) => String(a.id) === formAlunoId);
    let responsavelNome = currentUser.nome;
    if (formResponsavelId) {
      const p = professores.find((prof) => String(prof.id) === formResponsavelId);
      if (p) responsavelNome = p.nome;
    }

    const taskToSave: OperationalTask = {
      id: editingTask ? editingTask.id : `task-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      titulo: formTitulo.trim(),
      descricao: formDescricao.trim() || undefined,
      categoria: formCategoria,
      prioridade: formPrioridade,
      status: formStatus,
      dataCriacao: editingTask ? editingTask.dataCriacao : getSaoPauloDateInfo().dateStr,
      dataVencimento: formDataVencimento || undefined,
      responsavelId: formResponsavelId || undefined,
      responsavelNome,
      criadoPorId: editingTask ? editingTask.criadoPorId : currentUser.id,
      criadoPorNome: editingTask ? editingTask.criadoPorNome : currentUser.nome,
      alunoId: formAlunoId ? Number(formAlunoId) : undefined,
      alunoNome: selectedAluno?.nome || undefined,
      checklist: formChecklist.length > 0 ? formChecklist : undefined,
      dataConclusao: formStatus === 'concluida' ? (editingTask?.dataConclusao || new Date().toISOString()) : undefined,
    };

    onSaveTask(taskToSave);
    setShowNewTaskModal(false);
  };

  // Quick Toggle Status in View
  const handleQuickToggle = (task: OperationalTask) => {
    if (onToggleTaskStatus) {
      onToggleTaskStatus(task.id);
    } else {
      const nextStatus: StatusTarefa =
        task.status === 'pendente'
          ? 'em_andamento'
          : task.status === 'em_andamento'
          ? 'concluida'
          : 'pendente';
      onSaveTask({
        ...task,
        status: nextStatus,
        dataConclusao: nextStatus === 'concluida' ? new Date().toISOString() : undefined,
      });
    }
  };

  // Smart Auto-Generator of tasks based on real system state
  const handleAutoGenerateSmartTasks = () => {
    let createdCount = 0;
    const today = getSaoPauloDateInfo().dateStr;

    // 1. Pending Documents to Validate
    const pendingDocs = studentDocuments.filter((d) => d.status === 'pendente');
    pendingDocs.forEach((doc) => {
      const alreadyHasTask = tasks.some((t) => t.documentoId === doc.id || t.titulo.includes(doc.titulo));
      if (!alreadyHasTask) {
        onSaveTask({
          id: `task-smart-doc-${doc.id}`,
          titulo: `Validar Documento: ${doc.titulo} (${doc.alunoNome})`,
          descricao: `Documento "${doc.tipoDocumento}" enviado pelo aluno em ${doc.dataUpload}. Verificar autenticidade e validade.`,
          categoria: 'documento',
          prioridade: doc.obrigatorio ? 'alta' : 'media',
          status: 'pendente',
          dataCriacao: today,
          dataVencimento: today,
          responsavelNome: currentUser.nome,
          alunoId: doc.alunoId,
          alunoNome: doc.alunoNome,
          documentoId: doc.id,
          checklist: [
            { id: 'c1', texto: 'Abrir e visualizar documento no sistema', concluido: false },
            { id: 'c2', texto: 'Verificar carimbo/assinatura ou dados', concluido: false },
            { id: 'c3', texto: 'Aprovar ou solicitar reenvio com justificativa', concluido: false },
          ],
        });
        createdCount++;
      }
    });

    // 2. High Risk Absent Students to Contact
    const highRiskStudents = alunosRiscoRetencao.filter((r) => r.nivelRisco === 'alto' && r.statusRetencao !== 'recuperado');
    highRiskStudents.slice(0, 5).forEach((st) => {
      const alreadyHasTask = tasks.some((t) => t.alunoId === st.alunoId && t.categoria === 'retencao' && t.status !== 'concluida');
      if (!alreadyHasTask) {
        onSaveTask({
          id: `task-smart-ret-${st.alunoId}`,
          titulo: `Contato de Retenção: ${st.alunoNome} (${st.diasSemTreino} dias ausente)`,
          descricao: `Aluno da turma ${st.turma} não comparece há ${st.diasSemTreino} dias. Realizar ligação humanizada ou WhatsApp de acolhimento.`,
          categoria: 'retencao',
          prioridade: 'alta',
          status: 'pendente',
          dataCriacao: today,
          dataVencimento: today,
          responsavelNome: st.professorNome || currentUser.nome,
          alunoId: st.alunoId,
          alunoNome: st.alunoNome,
          checklist: [
            { id: 'c1', texto: 'Enviar mensagem pelo WhatsApp de acolhimento', concluido: false },
            { id: 'c2', texto: 'Identificar motivo da ausência (saúde, horário, trabalho)', concluido: false },
            { id: 'c3', texto: 'Agendar data de retorno aos treinos', concluido: false },
          ],
        });
        createdCount++;
      }
    });

    // 3. Contracts Expiring Soon (< 15 days)
    const expiringSoon = registrosRenovacao.filter((r) => r.diasRestantes <= 15 && r.status !== 'renovado');
    expiringSoon.slice(0, 5).forEach((ren) => {
      const alreadyHasTask = tasks.some((t) => t.alunoId === ren.alunoId && t.categoria === 'renovacao' && t.status !== 'concluida');
      if (!alreadyHasTask) {
        onSaveTask({
          id: `task-smart-ren-${ren.alunoId}`,
          titulo: `Renovação de Matrícula: ${ren.alunoNome} (Vence em ${ren.diasRestantes} dias)`,
          descricao: `Plano ${ren.planoNome} com vencimento em ${ren.dataVencimento}. Apresentar condições especiais para renovação antecipada.`,
          categoria: 'renovacao',
          prioridade: ren.diasRestantes <= 7 ? 'urgente' : 'media',
          status: 'pendente',
          dataCriacao: today,
          dataVencimento: ren.dataVencimento,
          responsavelNome: currentUser.nome,
          alunoId: ren.alunoId,
          alunoNome: ren.alunoNome,
        });
        createdCount++;
      }
    });

    // 4. Follow-up of Experimental Classes
    const pendingExperimentais = aulasExperimentais.filter((exp) => exp.status === 'Pendente');
    pendingExperimentais.slice(0, 5).forEach((exp) => {
      const alreadyHasTask = tasks.some((t) => t.titulo.includes(exp.nome) && t.categoria === 'aula_experimental' && t.status !== 'concluida');
      if (!alreadyHasTask) {
        onSaveTask({
          id: `task-smart-exp-${exp.id}`,
          titulo: `Confirmar Aula Experimental: ${exp.nome}`,
          descricao: `Lead agendado para a data ${exp.dataAula} às ${exp.horario} na turma ${exp.turma}. Contato: ${exp.whatsapp}.`,
          categoria: 'aula_experimental',
          prioridade: 'media',
          status: 'pendente',
          dataCriacao: today,
          dataVencimento: exp.dataAula,
          responsavelNome: currentUser.nome,
        });
        createdCount++;
      }
    });

    if (createdCount > 0) {
      alert(`✨ ${createdCount} tarefas operacionais inteligentes foram geradas automaticamente a partir do banco de dados!`);
    } else {
      alert('Tudo em dia! Nenhuma nova tarefa pendente identificada no momento.');
    }
  };

  // Filtered Tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (statusFilter !== 'todos' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'todos' && t.prioridade !== priorityFilter) return false;
      if (categoryFilter !== 'todos' && t.categoria !== categoryFilter) return false;
      if (responsibleFilter !== 'todos') {
        if (responsibleFilter === 'minhas' && Number(t.responsavelId) !== Number(currentUser.id)) return false;
      }
      if (searchTerm.trim()) {
        const pool = `${t.titulo} ${t.descricao || ''} ${t.alunoNome || ''} ${t.responsavelNome || ''}`.toLowerCase();
        if (!pool.includes(searchTerm.toLowerCase())) return false;
      }
      return true;
    });
  }, [tasks, statusFilter, priorityFilter, categoryFilter, responsibleFilter, searchTerm, currentUser]);

  // Priority color badge
  const getPriorityBadge = (p: PrioridadeTarefa) => {
    switch (p) {
      case 'urgente':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-red-500/10 text-red-400 border border-red-500/30">
            <AlertCircle className="w-3 h-3" /> Urgente
          </span>
        );
      case 'alta':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/30">
            <Flag className="w-3 h-3" /> Alta
          </span>
        );
      case 'media':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-400 border border-blue-500/30">
            Média
          </span>
        );
      case 'baixa':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-neutral-800 text-neutral-400 border border-neutral-700">
            Baixa
          </span>
        );
    }
  };

  // Due date status badge
  const getDueDateBadge = (due?: string, status?: StatusTarefa) => {
    if (status === 'concluida') {
      return <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-1"><Check className="w-3 h-3" /> Concluída</span>;
    }
    if (!due) return <span className="text-[11px] text-neutral-500">Sem prazo</span>;

    const today = getSaoPauloDateInfo().dateStr;
    if (due < today) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-400">
          <Clock className="w-3 h-3" /> Atrasada ({due.split('-').reverse().join('/')})
        </span>
      );
    }
    if (due === today) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400">
          <Clock className="w-3 h-3" /> Vence Hoje
        </span>
      );
    }
    return (
      <span className="text-[11px] text-neutral-400">
        Prazo: {due.split('-').reverse().join('/')}
      </span>
    );
  };

  // Render Kanban Column
  const renderKanbanColumn = (colStatus: StatusTarefa, title: string, countBadgeColor: string) => {
    const colTasks = filteredTasks.filter((t) => t.status === colStatus);

    return (
      <div className="flex-1 min-w-[280px] bg-[#141414] border border-neutral-800 rounded-2xl flex flex-col max-h-[75vh]">
        {/* Column Header */}
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-[#181818] rounded-t-2xl">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-white">{title}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${countBadgeColor}`}>
              {colTasks.length}
            </span>
          </div>
        </div>

        {/* Task Cards List */}
        <div className="p-3 flex-1 overflow-y-auto space-y-3">
          {colTasks.length === 0 ? (
            <div className="py-8 text-center text-neutral-600 text-xs">Nenhuma tarefa nesta etapa.</div>
          ) : (
            colTasks.map((task) => {
              const catObj = CATEGORIAS_TAREFAS.find((c) => c.key === task.categoria);
              const completedCount = task.checklist?.filter((c) => c.concluido).length || 0;
              const totalChecklist = task.checklist?.length || 0;

              return (
                <div
                  key={task.id}
                  className="p-3.5 bg-[#1a1a1a] hover:bg-[#202020] border border-neutral-800 hover:border-neutral-700 rounded-xl transition-all space-y-2.5 shadow-sm group"
                >
                  {/* Category & Priority */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">
                      {catObj?.label || task.categoria}
                    </span>
                    {getPriorityBadge(task.prioridade)}
                  </div>

                  {/* Title & Quick Status Toggle */}
                  <div className="flex items-start gap-2.5">
                    <button
                      onClick={() => handleQuickToggle(task)}
                      className="mt-0.5 text-neutral-400 hover:text-orange-400 shrink-0 transition-colors"
                    >
                      {task.status === 'concluida' ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <h4
                        onClick={() => handleOpenEditTask(task)}
                        className={`text-xs font-bold text-white hover:text-orange-400 cursor-pointer leading-tight line-clamp-2 ${
                          task.status === 'concluida' ? 'line-through text-neutral-500' : ''
                        }`}
                      >
                        {task.titulo}
                      </h4>
                      {task.alunoNome && (
                        <p className="text-[11px] text-neutral-400 mt-0.5">Aluno: {task.alunoNome}</p>
                      )}
                    </div>
                  </div>

                  {/* Checklist summary */}
                  {totalChecklist > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center justify-between text-[10px] text-neutral-400 font-mono">
                        <span>Checklist</span>
                        <span>
                          {completedCount}/{totalChecklist}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-orange-500 rounded-full transition-all"
                          style={{ width: `${(completedCount / totalChecklist) * 100}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Footer & Meta */}
                  <div className="pt-2 border-t border-neutral-850 flex items-center justify-between text-[11px]">
                    <div>{getDueDateBadge(task.dataVencimento, task.status)}</div>
                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => handleOpenEditTask(task)}
                        title="Editar Tarefa"
                        className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-800"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setTaskToDelete(task)}
                        title="Excluir"
                        className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-neutral-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <div id="fila-tarefas-module" className="space-y-6 animate-fade-in">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-[#141414] border border-neutral-800 rounded-2xl">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-orange-500/10 border border-orange-500/20 text-orange-500 rounded-xl">
            <CheckSquare className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight">Fila de Tarefas & Gestão Operacional</h2>
            <p className="text-xs text-neutral-400">
              Acompanhamento de demandas administrativas, validação de documentos, renovações e retenção.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Smart Task Generator */}
          <button
            onClick={handleAutoGenerateSmartTasks}
            className="px-4 py-2.5 bg-neutral-900 border border-orange-500/30 hover:border-orange-500 text-orange-400 hover:text-orange-300 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-sm"
          >
            <Sparkles className="w-4 h-4" />
            Gerar Tarefas Inteligentes
          </button>

          {/* View Toggle */}
          <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-xl p-1">
            <button
              onClick={() => setViewMode('kanban')}
              className={`p-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                viewMode === 'kanban' ? 'bg-orange-500 text-black font-bold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Kanban className="w-4 h-4" />
              Kanban
            </button>
            <button
              onClick={() => setViewMode('lista')}
              className={`p-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                viewMode === 'lista' ? 'bg-orange-500 text-black font-bold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <ListTodo className="w-4 h-4" />
              Lista
            </button>
          </div>

          {/* New Task Button */}
          <button
            onClick={handleOpenNewTask}
            className="px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-black font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-md shadow-orange-500/20"
          >
            <Plus className="w-4 h-4" />
            Nova Tarefa
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 bg-[#141414] border border-neutral-800 rounded-2xl space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por título ou aluno..."
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            />
          </div>

          {/* Category Filter */}
          <div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Todas as Categorias</option>
              {CATEGORIAS_TAREFAS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {/* Priority Filter */}
          <div>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Todas as Prioridades</option>
              <option value="urgente">Urgente</option>
              <option value="alta">Alta</option>
              <option value="media">Média</option>
              <option value="baixa">Baixa</option>
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Todos os Status</option>
              <option value="pendente">Pendente</option>
              <option value="em_andamento">Em Andamento</option>
              <option value="concluida">Concluída</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>

          {/* Responsible Filter */}
          <div>
            <select
              value={responsibleFilter}
              onChange={(e) => setResponsibleFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Todos os Responsáveis</option>
              <option value="minhas">Atribuídas a Mim ({currentUser.nome})</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main View Area: Kanban vs Table */}
      {viewMode === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-none">
          {renderKanbanColumn('pendente', 'A Fazer (Pendente)', 'bg-amber-500/20 text-amber-400')}
          {renderKanbanColumn('em_andamento', 'Em Andamento', 'bg-blue-500/20 text-blue-400')}
          {renderKanbanColumn('concluida', 'Concluídas', 'bg-emerald-500/20 text-emerald-400')}
          {renderKanbanColumn('cancelada', 'Canceladas / Arquivadas', 'bg-neutral-800 text-neutral-400')}
        </div>
      ) : (
        <div className="bg-[#141414] border border-neutral-800 rounded-2xl overflow-hidden shadow-xl">
          {filteredTasks.length === 0 ? (
            <div className="py-16 text-center text-neutral-500 space-y-2">
              <CheckSquare className="w-10 h-10 mx-auto text-neutral-600" />
              <p className="text-sm font-semibold text-neutral-300">Nenhuma tarefa encontrada</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-neutral-300 border-collapse">
                <thead>
                  <tr className="bg-[#181818] border-b border-neutral-800 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    <th className="py-3.5 px-4 w-10"></th>
                    <th className="py-3.5 px-4">Tarefa & Descrição</th>
                    <th className="py-3.5 px-4">Categoria</th>
                    <th className="py-3.5 px-4">Prioridade</th>
                    <th className="py-3.5 px-4">Prazo / Vencimento</th>
                    <th className="py-3.5 px-4">Responsável</th>
                    <th className="py-3.5 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-850">
                  {filteredTasks.map((task) => (
                    <tr key={task.id} className="hover:bg-neutral-900/50 transition-colors">
                      <td className="py-3.5 px-4">
                        <button onClick={() => handleQuickToggle(task)} className="text-neutral-400 hover:text-orange-400">
                          {task.status === 'concluida' ? (
                            <CheckSquare className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <span
                            onClick={() => handleOpenEditTask(task)}
                            className={`font-semibold text-white cursor-pointer hover:text-orange-400 text-sm ${
                              task.status === 'concluida' ? 'line-through text-neutral-500' : ''
                            }`}
                          >
                            {task.titulo}
                          </span>
                          {task.alunoNome && <p className="text-[11px] text-neutral-400">Aluno: {task.alunoNome}</p>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.8 rounded-md bg-neutral-900 border border-neutral-750 text-neutral-300 text-[11px]">
                          {CATEGORIAS_TAREFAS.find((c) => c.key === task.categoria)?.label || task.categoria}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">{getPriorityBadge(task.prioridade)}</td>
                      <td className="py-3.5 px-4">{getDueDateBadge(task.dataVencimento, task.status)}</td>
                      <td className="py-3.5 px-4 text-neutral-300 font-medium">{task.responsavelNome || 'Equipe'}</td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleOpenEditTask(task)}
                            className="p-1.5 rounded-lg bg-neutral-900 border border-neutral-750 text-neutral-300 hover:text-white"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setTaskToDelete(task)}
                            className="p-1.5 rounded-lg bg-neutral-900 border border-neutral-750 text-neutral-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: Create / Edit Task */}
      {showNewTaskModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#141414] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-orange-500" />
                {editingTask ? 'Editar Tarefa Operacional' : 'Criar Nova Tarefa'}
              </h3>
              <button onClick={() => setShowNewTaskModal(false)} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Título da Tarefa *</label>
                <input
                  type="text"
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  placeholder="Ex: Ligar para o aluno e alinhar renovação de plano"
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Descrição / Instruções</label>
                <textarea
                  rows={2}
                  value={formDescricao}
                  onChange={(e) => setFormDescricao(e.target.value)}
                  placeholder="Detalhes ou passos específicos..."
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Categoria</label>
                  <select
                    value={formCategoria}
                    onChange={(e) => setFormCategoria(e.target.value as any)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    {CATEGORIAS_TAREFAS.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Prioridade</label>
                  <select
                    value={formPrioridade}
                    onChange={(e) => setFormPrioridade(e.target.value as any)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    <option value="baixa">Baixa</option>
                    <option value="media">Média</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>

                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as any)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    <option value="pendente">Pendente</option>
                    <option value="em_andamento">Em Andamento</option>
                    <option value="concluida">Concluída</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Data de Vencimento</label>
                  <input
                    type="date"
                    value={formDataVencimento}
                    onChange={(e) => setFormDataVencimento(e.target.value)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Responsável</label>
                  <select
                    value={formResponsavelId}
                    onChange={(e) => setFormResponsavelId(e.target.value)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    <option value={String(currentUser.id)}>Eu ({currentUser.nome})</option>
                    {professores.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        Prof. {p.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Vincular Aluno (Opcional)</label>
                  <select
                    value={formAlunoId}
                    onChange={(e) => setFormAlunoId(e.target.value)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    <option value="">Nenhum Aluno Específico</option>
                    {alunos.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Sub-task checklist */}
              <div className="space-y-2 pt-2 border-t border-neutral-800">
                <label className="block text-neutral-300 font-semibold">Sub-tarefas (Checklist)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newChecklistText}
                    onChange={(e) => setNewChecklistText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddChecklistItem())}
                    placeholder="Adicionar item ao checklist..."
                    className="flex-1 bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddChecklistItem}
                    className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl text-xs font-semibold"
                  >
                    Adicionar
                  </button>
                </div>

                {formChecklist.length > 0 && (
                  <div className="space-y-1.5 pt-1 max-h-36 overflow-y-auto">
                    {formChecklist.map((item) => (
                      <div key={item.id} className="flex items-center justify-between p-2 bg-[#181818] rounded-lg border border-neutral-800 text-xs">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={item.concluido}
                            onChange={() => handleToggleModalChecklistItem(item.id)}
                            className="rounded border-neutral-700 bg-neutral-800 text-orange-500"
                          />
                          <span className={item.concluido ? 'line-through text-neutral-500' : 'text-neutral-200'}>
                            {item.texto}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveChecklistItem(item.id)}
                          className="text-neutral-500 hover:text-red-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-800">
              <button
                onClick={() => setShowNewTaskModal(false)}
                className="px-4 py-2 bg-neutral-900 text-neutral-400 hover:text-white rounded-xl text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveForm}
                className="px-5 py-2 bg-orange-500 hover:bg-orange-600 text-black rounded-xl text-xs font-bold shadow-md shadow-orange-500/20"
              >
                {editingTask ? 'Salvar Alterações' : 'Criar Tarefa'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Confirmation Modal for Deleting Task */}
      {taskToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto animate-fade-in">
            <div
              className="bg-neutral-900 border border-neutral-700/90 rounded-2xl w-full max-w-md p-6 shadow-2xl shadow-black/90 flex flex-col gap-5 relative z-[1000000]"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-red-950/80 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0 shadow-lg shadow-red-950/50">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-neutral-100 leading-snug">
                    Excluir Tarefa
                  </h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Tem certeza que deseja excluir a tarefa{' '}
                    <strong className="text-white font-bold">"{taskToDelete.titulo}"</strong>?
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-neutral-950/90 border border-neutral-800/90 rounded-xl text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-400 font-semibold text-[11px]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Aviso:
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  Esta ação removerá a tarefa definitivamente da fila de tarefas da equipe.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setTaskToDelete(null)}
                  className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl border border-neutral-700 transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTask(taskToDelete.id);
                    setTaskToDelete(null);
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-red-950/50 transition active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
