import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  User,
  Users,
  Calendar,
  FileText,
  CheckSquare,
  Award,
  ArrowRight,
  Sparkles,
  Command,
  Clock,
  ChevronRight,
  Filter,
  Shield,
  BookOpen,
  FolderOpen,
  Layers,
  AlertCircle
} from 'lucide-react';
import {
  User as UserType,
  Student,
  Professor,
  ClassUnit,
  OfficialContract,
  AulaExperimental,
  StudentDocumentItem,
  OperationalTask,
  CalendarEventItem,
  Campeonato,
  GlobalSearchResult,
  TipoItemBuscaGlobal
} from '../types';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserType;
  alunos: Student[];
  professores: Professor[];
  turmas: ClassUnit[];
  contratosOficiais?: OfficialContract[];
  aulasExperimentais?: AulaExperimental[];
  studentDocuments?: StudentDocumentItem[];
  operationalTasks?: OperationalTask[];
  customCalendarEvents?: CalendarEventItem[];
  confrontoCampeonatos?: Campeonato[];
  onNavigateToTab: (tabKey: string, subTabKey?: string, targetEntityId?: string | number) => void;
}

export default function GlobalSearchModal({
  isOpen,
  onClose,
  currentUser,
  alunos = [],
  professores = [],
  turmas = [],
  contratosOficiais = [],
  aulasExperimentais = [],
  studentDocuments = [],
  operationalTasks = [],
  customCalendarEvents = [],
  confrontoCampeonatos = [],
  onNavigateToTab,
}: GlobalSearchModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<'todos' | 'alunos' | 'professores' | 'turmas' | 'documentos' | 'tarefas' | 'agenda'>('todos');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [serverResults, setServerResults] = useState<GlobalSearchResult[] | null>(null);
  const [isSearchingServer, setIsSearchingServer] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const isStaff = currentUser.tipo === 'admin' || currentUser.tipo === 'professor' || currentUser.tipo === 'instrutor';
  const currentStudentId = currentUser.tipo === 'aluno' ? alunos.find((a) => a.usuarioId === currentUser.id || a.email === currentUser.email || a.cpf === currentUser.cpf)?.id : null;

  // Focus on input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      setSelectedIndex(0);
    } else {
      setSearchTerm('');
      setServerResults(null);
    }
  }, [isOpen]);

  // Debounced server search for maximum backend scale
  useEffect(() => {
    if (!searchTerm.trim() || searchTerm.length < 2) {
      setServerResults(null);
      setIsSearchingServer(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearchingServer(true);
        const res = await fetch(`/api/cloudsql/search?q=${encodeURIComponent(searchTerm)}&type=${activeCategory}&limit=30`);
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.results)) {
            setServerResults(json.results);
          }
        }
      } catch (err) {
        // Fallback gracefully to client-side search
      } finally {
        setIsSearchingServer(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [searchTerm, activeCategory]);

  // Client-side search engine over in-memory state
  const clientSearchResults = useMemo<GlobalSearchResult[]>(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return [];

    const terms = term.split(/\s+/).filter(Boolean);
    const cleanDigits = term.replace(/\D/g, '');

    const matches = (txt: string) => {
      if (!txt) return false;
      const lower = txt.toLowerCase();
      return terms.every((t) => lower.includes(t));
    };

    const results: GlobalSearchResult[] = [];

    // 1. Alunos
    if (activeCategory === 'todos' || activeCategory === 'alunos') {
      alunos.forEach((a) => {
        // If logged in as student, only permit matching their own student record
        if (!isStaff && a.id !== currentStudentId && a.usuarioId !== currentUser.id && a.email !== currentUser.email && a.cpf !== currentUser.cpf) {
          return;
        }
        const fullTxt = `${a.nome || ''} ${a.cpf || ''} ${a.email || ''} ${a.whatsapp || ''} ${a.faixa || ''} ${a.turma || ''} ${a.academia || ''}`;
        const aDigits = (a.cpf || '').replace(/\D/g, '');
        if (matches(fullTxt) || (cleanDigits.length >= 3 && aDigits.includes(cleanDigits))) {
          results.push({
            id: `aluno-${a.id}`,
            tipo: 'aluno',
            titulo: a.nome,
            subtitulo: `Faixa ${a.faixa || 'Branca'} • ${a.graus ? `${a.graus}º Grau` : '0 Graus'} • CPF: ${isStaff ? (a.cpf || '—') : 'Protegido'}`,
            descricao: `Turma: ${a.turma || a.academia || 'Geral'} • Status: ${a.status || (a.ativo ? 'Ativo' : 'Inativo')}`,
            targetTab: isStaff ? 'alunos' : 'minhaCarteirinha',
            targetEntityId: a.id,
            badge: a.faixa ? `Faixa ${a.faixa}` : 'Aluno',
            badgeColor: 'orange',
            dados: a,
          });
        }
      });
    }

    // 2. Professores
    if (activeCategory === 'todos' || activeCategory === 'professores') {
      professores.forEach((p) => {
        const fullTxt = `${p.nome || ''} ${p.email || ''} ${p.whatsapp || ''} ${p.faixa || ''}`;
        if (matches(fullTxt)) {
          results.push({
            id: `prof-${p.id}`,
            tipo: 'professor',
            titulo: p.nome,
            subtitulo: `Professor / Instrutor • Faixa ${p.faixa || 'Preta'}`,
            descricao: `Contato: ${p.email || p.whatsapp || '—'}`,
            targetTab: isStaff ? 'professores' : 'turmas',
            targetEntityId: p.id,
            badge: 'Professor',
            badgeColor: 'blue',
            dados: p,
          });
        }
      });
    }

    // 3. Turmas
    if (activeCategory === 'todos' || activeCategory === 'turmas') {
      turmas.forEach((t) => {
        const diasStr = t.diaSemana || (t as any).dias || '';
        const profStr = t.professorNome || (t as any).professor || '';
        const fullTxt = `${t.nome || ''} ${t.horario || ''} ${diasStr} ${profStr}`;
        if (matches(fullTxt)) {
          results.push({
            id: `turma-${t.id}`,
            tipo: 'turma',
            titulo: t.nome,
            subtitulo: `Horário: ${t.horario || '—'} • Dias: ${diasStr || '—'}`,
            descricao: `Responsável: ${profStr || '—'} • Status: ${t.status || 'Ativo'}`,
            targetTab: isStaff ? 'turmas' : 'checkin',
            targetEntityId: t.id,
            badge: 'Turma',
            badgeColor: 'emerald',
            dados: t,
          });
        }
      });
    }

    // 4. Documentos & Contratos
    if (activeCategory === 'todos' || activeCategory === 'documentos') {
      // Student documents (permission scoped: students only see their own docs)
      studentDocuments.forEach((d) => {
        if (!isStaff) {
          const belongsToStudent = (currentStudentId && d.alunoId === currentStudentId) ||
            (d.alunoCpf && currentUser.cpf && d.alunoCpf === currentUser.cpf) ||
            (d.alunoNome && currentUser.nome && d.alunoNome.toLowerCase() === currentUser.nome.toLowerCase());
          if (!belongsToStudent) return;
        }
        const fullTxt = `${d.titulo || ''} ${d.tipoDocumento || ''} ${d.alunoNome || ''} ${d.alunoCpf || ''} ${d.categoria || ''} ${d.status || ''}`;
        if (matches(fullTxt)) {
          results.push({
            id: `doc-${d.id}`,
            tipo: 'documento',
            titulo: d.titulo || d.tipoDocumento,
            subtitulo: `Aluno: ${d.alunoNome} • Categoria: ${d.categoria}`,
            descricao: `Status: ${d.status.toUpperCase()} • Validade: ${d.dataValidade || 'Vitalício'}`,
            targetTab: isStaff ? 'centralDocumentos' : 'certificados',
            targetSubTab: 'documentos',
            targetEntityId: d.id,
            badge: d.categoria,
            badgeColor: d.status === 'aprovado' ? 'emerald' : d.status === 'pendente' ? 'amber' : 'purple',
            dados: d,
          });
        }
      });

      // Official contracts
      contratosOficiais.forEach((c) => {
        const fullTxt = `${c.titulo || ''} ${c.descricao || ''} ${c.versao || ''} ${c.categoria || ''}`;
        if (matches(fullTxt)) {
          results.push({
            id: `contrato-${c.id}`,
            tipo: 'contrato',
            titulo: c.titulo,
            subtitulo: `Versão ${c.versao} • ${c.categoria.toUpperCase()}`,
            descricao: c.descricao || 'Contrato Oficial Registrado ACBJJ',
            targetTab: 'certificados',
            targetSubTab: 'contratos',
            targetEntityId: c.id,
            badge: 'Contrato Oficial',
            badgeColor: 'purple',
            dados: c,
          });
        }
      });
    }

    // 5. Tarefas Operacionais (permission scoped: students only see tasks regarding them)
    if (activeCategory === 'todos' || activeCategory === 'tarefas') {
      operationalTasks.forEach((t) => {
        if (!isStaff) {
          const relatesToStudent = currentStudentId && t.alunoId === currentStudentId;
          if (!relatesToStudent) return;
        }
        const fullTxt = `${t.titulo || ''} ${t.descricao || ''} ${t.categoria || ''} ${t.alunoNome || ''} ${t.responsavelNome || ''} ${t.prioridade || ''}`;
        if (matches(fullTxt)) {
          results.push({
            id: `tarefa-${t.id}`,
            tipo: 'tarefa',
            titulo: t.titulo,
            subtitulo: `Prioridade: ${t.prioridade.toUpperCase()} • Status: ${t.status.toUpperCase()}`,
            descricao: t.alunoNome ? `Aluno: ${t.alunoNome} • Resp: ${t.responsavelNome || 'Equipe'}` : (t.descricao || 'Sem descrição'),
            targetTab: isStaff ? 'filaTarefas' : 'dashboard',
            targetEntityId: t.id,
            badge: t.prioridade,
            badgeColor: t.prioridade === 'urgente' ? 'red' : 'indigo',
            dados: t,
          });
        }
      });
    }

    // 6. Agenda, Eventos & Campeonatos
    if (activeCategory === 'todos' || activeCategory === 'agenda') {
      // Custom Calendar Events
      customCalendarEvents.forEach((ev) => {
        const fullTxt = `${ev.titulo || ''} ${ev.descricao || ''} ${ev.local || ''} ${ev.tipo || ''} ${ev.dataInicio || ''}`;
        if (matches(fullTxt)) {
          results.push({
            id: `cal-ev-${ev.id}`,
            tipo: 'evento',
            titulo: ev.titulo,
            subtitulo: `Data: ${ev.dataInicio}${ev.horarioInicio ? ` às ${ev.horarioInicio}` : ''} • Local: ${ev.local || 'Tatame'}`,
            descricao: ev.descricao || `Tipo: ${ev.tipo.replace('_', ' ').toUpperCase()}`,
            targetTab: 'calendarioCompleto',
            targetEntityId: ev.id,
            badge: ev.tipo.replace('_', ' '),
            badgeColor: 'orange',
            dados: ev,
          });
        }
      });

      // Campeonatos
      confrontoCampeonatos.forEach((camp) => {
        const fullTxt = `${camp.nome || (camp as any).title || ''} ${(camp as any).subtitle || ''} ${camp.local || (camp as any).location || ''} ${(camp as any).city || ''} ${camp.data || (camp as any).date || ''}`;
        if (matches(fullTxt)) {
          results.push({
            id: `camp-${camp.id}`,
            tipo: 'evento',
            titulo: camp.nome || (camp as any).title,
            subtitulo: `Campeonato • Data: ${camp.data || (camp as any).date || 'Em breve'} • Local: ${camp.local || (camp as any).location || 'Arena'}`,
            descricao: (camp as any).subtitle || camp.descricao || 'Torneio Oficial ACBJJ',
            targetTab: 'calendarioCompleto',
            targetEntityId: camp.id,
            badge: 'Campeonato',
            badgeColor: 'amber',
            dados: camp,
          });
        }
      });

      // Aulas Experimentais (staff only or relevant contact)
      if (isStaff) {
        aulasExperimentais.forEach((exp) => {
          const fullTxt = `${exp.nome || ''} ${exp.email || ''} ${exp.whatsapp || ''} ${exp.turma || ''} ${exp.dataAula || ''} ${exp.status || ''}`;
          if (matches(fullTxt)) {
            results.push({
              id: `exp-${exp.id}`,
              tipo: 'evento',
              titulo: `Aula Experimental: ${exp.nome}`,
              subtitulo: `Data: ${exp.dataAula || '—'} às ${exp.horario || '—'} • Turma: ${exp.turma || 'Geral'}`,
              descricao: `WhatsApp: ${exp.whatsapp} • Status: ${exp.status}`,
              targetTab: 'agenda',
              targetEntityId: exp.id,
              badge: 'Experimental',
              badgeColor: 'amber',
              dados: exp,
            });
          }
        });
      }
    }

    return results.slice(0, 40);
  }, [searchTerm, activeCategory, alunos, professores, turmas, studentDocuments, contratosOficiais, operationalTasks, aulasExperimentais, customCalendarEvents, confrontoCampeonatos, isStaff, currentStudentId, currentUser]);

  // Combine & de-duplicate results
  const displayedResults = useMemo(() => {
    if (serverResults && serverResults.length > 0) {
      const map = new Map<string, GlobalSearchResult>();
      clientSearchResults.forEach((r) => map.set(r.id, r));
      serverResults.forEach((r) => map.set(r.id, r));
      return Array.from(map.values()).slice(0, 40);
    }
    return clientSearchResults;
  }, [clientSearchResults, serverResults]);

  // Handle keyboard navigation inside the search list
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < displayedResults.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : displayedResults.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (displayedResults[selectedIndex]) {
        handleSelectResult(displayedResults[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const handleSelectResult = (result: GlobalSearchResult) => {
    onClose();
    if (result.targetTab) {
      onNavigateToTab(result.targetTab, result.targetSubTab, result.targetEntityId);
    }
  };

  if (!isOpen) return null;

  const getResultIcon = (tipo: TipoItemBuscaGlobal) => {
    switch (tipo) {
      case 'aluno':
        return <User className="w-4 h-4 text-orange-400" />;
      case 'professor':
        return <Award className="w-4 h-4 text-blue-400" />;
      case 'turma':
        return <Users className="w-4 h-4 text-emerald-400" />;
      case 'documento':
      case 'contrato':
        return <FileText className="w-4 h-4 text-purple-400" />;
      case 'tarefa':
        return <CheckSquare className="w-4 h-4 text-indigo-400" />;
      case 'evento':
        return <Calendar className="w-4 h-4 text-amber-400" />;
      default:
        return <BookOpen className="w-4 h-4 text-neutral-400" />;
    }
  };

  return createPortal(
    <div
      id="global-search-modal"
      className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-start justify-center p-4 pt-16 sm:pt-24 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#121212] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Header Bar */}
        <div className="p-4 border-b border-neutral-800 flex items-center gap-3 bg-[#181818]">
          <Search className="w-5 h-5 text-orange-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Pesquisar alunos, professores, turmas, documentos, tarefas, agenda..."
            className="w-full bg-transparent text-white text-base placeholder-neutral-500 focus:outline-none"
          />
          {searchTerm && (
            <button
              onClick={() => {
                setSearchTerm('');
                inputRef.current?.focus();
              }}
              className="p-1 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono text-neutral-400 bg-neutral-900 border border-neutral-700 rounded-md">
            ESC
          </kbd>
        </div>

        {/* Category Filters Bar */}
        <div className="px-4 py-2.5 bg-[#141414] border-b border-neutral-850 flex items-center gap-1.5 overflow-x-auto scrollbar-none text-xs">
          {[
            { key: 'todos', label: 'Todos' },
            { key: 'alunos', label: 'Alunos', count: alunos.length },
            { key: 'professores', label: 'Professores', count: professores.length },
            { key: 'turmas', label: 'Turmas', count: turmas.length },
            { key: 'documentos', label: 'Documentos', count: studentDocuments.length + contratosOficiais.length },
            { key: 'tarefas', label: 'Tarefas', count: operationalTasks.length },
            { key: 'agenda', label: 'Agenda', count: aulasExperimentais.length },
          ].map((cat) => (
            <button
              key={cat.key}
              onClick={() => {
                setActiveCategory(cat.key as any);
                setSelectedIndex(0);
              }}
              className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeCategory === cat.key
                  ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20'
                  : 'bg-neutral-900/80 text-neutral-400 hover:text-white hover:bg-neutral-800'
              }`}
            >
              <span>{cat.label}</span>
              {typeof cat.count === 'number' && cat.count > 0 && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  activeCategory === cat.key ? 'bg-white/20 text-white' : 'bg-neutral-800 text-neutral-400'
                }`}>
                  {cat.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Results List View */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-2 divide-y divide-neutral-900">
          {!searchTerm.trim() ? (
            <div className="py-12 px-6 text-center text-neutral-500 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center mx-auto text-neutral-400">
                <Command className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-neutral-300">Busca Global do Sistema</p>
                <p className="text-xs text-neutral-500 max-w-md mx-auto">
                  Digite para localizar qualquer aluno por nome, CPF ou faixa, turmas, contratos, tarefas da equipe e aulas experimentais.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-[11px] text-neutral-400">
                <span className="px-2.5 py-1 rounded-md bg-neutral-900 border border-neutral-800">Dica: Digite o nome do aluno</span>
                <span className="px-2.5 py-1 rounded-md bg-neutral-900 border border-neutral-800">Dica: Digite CPF com ou sem pontos</span>
                <span className="px-2.5 py-1 rounded-md bg-neutral-900 border border-neutral-800">Dica: Digite o nome da turma</span>
              </div>
            </div>
          ) : displayedResults.length === 0 ? (
            <div className="py-12 px-6 text-center text-neutral-500 space-y-3">
              <AlertCircle className="w-8 h-8 mx-auto text-neutral-600" />
              <p className="text-sm font-medium text-neutral-400">Nenhum resultado encontrado para "{searchTerm}"</p>
              <p className="text-xs text-neutral-600">Verifique a ortografia ou mude o filtro de categoria.</p>
            </div>
          ) : (
            displayedResults.map((result, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={result.id}
                  onClick={() => handleSelectResult(result)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`p-3 rounded-xl cursor-pointer transition-all flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-orange-500/10 border border-orange-500/30 text-white'
                      : 'hover:bg-neutral-900/60 border border-transparent text-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className={`p-2.5 rounded-xl border shrink-0 ${
                      isSelected
                        ? 'bg-orange-500/20 border-orange-500/40 text-orange-400'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                    }`}>
                      {getResultIcon(result.tipo)}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-white truncate">
                          {result.titulo}
                        </span>
                        {result.badge && (
                          <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border shrink-0 ${
                            result.badgeColor === 'orange' ? 'bg-orange-500/10 text-orange-400 border-orange-500/30' :
                            result.badgeColor === 'blue' ? 'bg-blue-500/10 text-blue-400 border-blue-500/30' :
                            result.badgeColor === 'emerald' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' :
                            result.badgeColor === 'purple' ? 'bg-purple-500/10 text-purple-400 border-purple-500/30' :
                            result.badgeColor === 'red' ? 'bg-red-500/10 text-red-400 border-red-500/30' :
                            result.badgeColor === 'amber' ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' :
                            'bg-neutral-800 text-neutral-300 border-neutral-700'
                          }`}>
                            {result.badge}
                          </span>
                        )}
                      </div>
                      {result.subtitulo && (
                        <p className="text-xs text-neutral-400 truncate">{result.subtitulo}</p>
                      )}
                      {result.descricao && (
                        <p className="text-[11px] text-neutral-500 truncate">{result.descricao}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-neutral-500 hidden sm:inline-flex items-center gap-1 font-mono">
                      Abrir <ChevronRight className="w-3 h-3" />
                    </span>
                    <div className={`p-1.5 rounded-lg transition-colors ${
                      isSelected ? 'bg-orange-500 text-black' : 'text-neutral-600'
                    }`}>
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Navigation Bar */}
        <div className="p-3 bg-[#161616] border-t border-neutral-800 text-neutral-400 text-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-neutral-900 border border-neutral-700 rounded text-[10px] font-mono">↑</kbd>
              <kbd className="px-1.5 py-0.5 bg-neutral-900 border border-neutral-700 rounded text-[10px] font-mono">↓</kbd>
              <span className="text-[11px] text-neutral-500">Navegar</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-neutral-900 border border-neutral-700 rounded text-[10px] font-mono">ENTER</kbd>
              <span className="text-[11px] text-neutral-500">Acessar</span>
            </span>
          </div>
          <div className="text-[11px] text-neutral-500 font-mono">
            {displayedResults.length} resultados {isSearchingServer ? '• buscando...' : ''}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
