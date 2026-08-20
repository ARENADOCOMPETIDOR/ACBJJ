import React, { useState, useMemo } from 'react';
import {
  Layers,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Check,
  Search,
  Tag,
  Eye,
  Sparkles,
  X,
  PhoneCall,
  Bell,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { CommunicationTemplate, CanalComunicacao, Student } from '../../types';
import { DEFAULT_COMMUNICATION_TEMPLATES, replaceTemplatePlaceholders } from '../../utils/retentionUtils';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';

interface TemplatesTabProps {
  templates?: CommunicationTemplate[];
  alunos?: Student[];
  onSaveTemplate?: (template: CommunicationTemplate) => void;
  onExcluirTemplate?: (templateId: string) => void;
}

export const TemplatesTab: React.FC<TemplatesTabProps> = ({
  templates = [],
  alunos = [],
  onSaveTemplate,
  onExcluirTemplate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todas');
  const [showModal, setShowModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CommunicationTemplate | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Custom Modal & Toast States
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Form State
  const [formTitulo, setFormTitulo] = useState('');
  const [formCategoria, setFormCategoria] = useState('aviso_geral');
  const [formAssunto, setFormAssunto] = useState('');
  const [formConteudo, setFormConteudo] = useState('');
  const [formCanal, setFormCanal] = useState<CanalComunicacao>('notificacao_app');

  // Combined Templates (Defaults + User Added)
  const allTemplates = useMemo(() => {
    const customIds = new Set((templates || []).map((t) => t.id));
    const defaults = DEFAULT_COMMUNICATION_TEMPLATES.filter((t) => !customIds.has(t.id));
    return [...(templates || []), ...defaults];
  }, [templates]);

  // Filtered
  const filteredTemplates = useMemo(() => {
    return allTemplates.filter((t) => {
      if (categoryFilter !== 'todas' && t.categoria !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const tMatch = (t.titulo || '').toLowerCase().includes(q);
        const cMatch = (t.conteudo || '').toLowerCase().includes(q);
        const aMatch = (t.assunto || '').toLowerCase().includes(q);
        if (!tMatch && !cMatch && !aMatch) return false;
      }
      return true;
    });
  }, [allTemplates, categoryFilter, searchQuery]);

  const handleOpenCreate = () => {
    setEditingTemplate(null);
    setFormTitulo('');
    setFormCategoria('aviso_geral');
    setFormAssunto('');
    setFormConteudo('');
    setFormCanal('notificacao_app');
    setShowModal(true);
  };

  const handleOpenEdit = (t: CommunicationTemplate) => {
    setEditingTemplate(t);
    setFormTitulo(t.titulo);
    setFormCategoria(t.categoria);
    setFormAssunto(t.assunto || '');
    setFormConteudo(t.conteudo);
    setFormCanal(t.canalSugerido);
    setShowModal(true);
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitulo.trim() || !formConteudo.trim()) {
      showToast('Informe o título e o conteúdo do modelo.');
      return;
    }

    const spInfo = getSaoPauloDateInfo();
    const newTpl: CommunicationTemplate = {
      id: editingTemplate ? editingTemplate.id : `tpl-custom-${Date.now()}`,
      titulo: formTitulo.trim(),
      categoria: formCategoria,
      assunto: formAssunto.trim() || undefined,
      conteudo: formConteudo.trim(),
      canalSugerido: formCanal,
      padrao: false,
      dataCriacao: editingTemplate ? editingTemplate.dataCriacao : spInfo.dateStr,
    };

    if (onSaveTemplate) {
      onSaveTemplate(newTpl);
    }
    setShowModal(false);
    showToast('Modelo de mensagem salvo com sucesso!');
  };

  const handleCopyText = (t: CommunicationTemplate) => {
    navigator.clipboard.writeText(t.conteudo);
    setCopiedId(t.id);
    showToast('Texto do modelo copiado!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1e1e1e] border border-emerald-500/50 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in text-xs font-semibold">
          <div className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#181818] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-4 animate-scale-in text-left">
            <div className="flex items-center gap-3 text-emerald-400">
              <div className="p-2.5 bg-emerald-500/10 rounded-2xl border border-emerald-500/20">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">{confirmModal.title}</h4>
                <p className="text-xs text-neutral-400 mt-0.5">Confirmação de ação</p>
              </div>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed bg-[#101010] p-3.5 rounded-xl border border-neutral-850">
              {confirmModal.message}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                className="py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-750 text-neutral-300 font-bold text-xs transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg transition cursor-pointer"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. HEADER & NEW BUTTON */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-emerald-500" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Biblioteca de Modelos (Templates)
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Modelos padronizados com suporte a tags automáticas de dados do aluno para agilizar comunicações.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="py-2.5 px-5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Novo Modelo
        </button>
      </div>

      {/* 2. SEARCH & CATEGORY FILTERS */}
      <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Buscar modelo por título ou conteúdo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 pl-9 pr-3 focus:border-emerald-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-emerald-500 outline-none"
          >
            <option value="todas">Todas as Categorias</option>
            <option value="engajamento">Engajamento & Presença</option>
            <option value="ausencia">Ausência / Faltas</option>
            <option value="recuperacao">Retenção & Resgate</option>
            <option value="graduacao">Graduação & Exame</option>
            <option value="evento">Eventos & Seminários</option>
            <option value="campeonato">Campeonatos & Convocação</option>
            <option value="boas_vindas">Boas-Vindas</option>
            <option value="aviso_geral">Aviso Geral</option>
          </select>
        </div>
      </div>

      {/* 3. TEMPLATES GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredTemplates.map((t) => {
          const isDefault = t.padrao;

          return (
            <div
              key={t.id}
              className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 hover:border-neutral-750 transition space-y-3 text-left flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {t.categoria}
                  </span>
                  {isDefault ? (
                    <span className="text-[10px] text-neutral-500 font-bold uppercase">Padrão Sistema</span>
                  ) : (
                    <span className="text-[10px] text-orange-400 font-bold uppercase">Personalizado</span>
                  )}
                </div>

                <h4 className="text-sm font-bold text-white">{t.titulo}</h4>

                <div className="bg-[#0c0c0c] p-3 rounded-xl border border-neutral-850 text-xs text-neutral-300 leading-relaxed font-sans min-h-[90px] whitespace-pre-line">
                  {t.conteudo}
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-2 border-t border-neutral-900">
                <div className="flex items-center gap-1 text-[11px] text-neutral-500">
                  {t.canalSugerido === 'whatsapp' ? (
                    <span className="text-emerald-400 flex items-center gap-1 font-semibold">
                      <PhoneCall className="w-3 h-3" /> WhatsApp
                    </span>
                  ) : (
                    <span className="text-orange-400 flex items-center gap-1 font-semibold">
                      <Bell className="w-3 h-3" /> App
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleCopyText(t)}
                    className="p-1.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-300 rounded-lg transition cursor-pointer"
                    title="Copiar texto do template"
                  >
                    {copiedId === t.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    onClick={() => handleOpenEdit(t)}
                    className="p-1.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-300 rounded-lg transition cursor-pointer"
                    title="Editar ou Clonar"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>

                  {!isDefault && onExcluirTemplate && (
                    <button
                      onClick={() => {
                        setConfirmModal({
                          isOpen: true,
                          title: 'Excluir Modelo',
                          message: `Deseja realmente excluir o modelo "${t.titulo}"?`,
                          onConfirm: () => {
                            onExcluirTemplate(t.id);
                            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                            showToast(`Modelo "${t.titulo}" excluído.`);
                          },
                        });
                      }}
                      className="p-1.5 bg-red-950/40 hover:bg-red-900 text-red-400 rounded-lg transition cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. MODAL CRIAR / EDITAR MODELO */}
      {showModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSubmit}
            className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-emerald-500" />
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  {editingTemplate ? 'Editar Modelo' : 'Novo Modelo de Mensagem'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-neutral-500 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                  Título do Modelo *
                </label>
                <input
                  type="text"
                  placeholder="Ex: Convocação para Treino Especial"
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-emerald-500 outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Categoria</label>
                  <select
                    value={formCategoria}
                    onChange={(e) => setFormCategoria(e.target.value)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-emerald-500 outline-none"
                  >
                    <option value="engajamento">Engajamento & Presença</option>
                    <option value="ausencia">Ausência / Faltas</option>
                    <option value="recuperacao">Retenção / Recuperação</option>
                    <option value="graduacao">Graduação & Exame</option>
                    <option value="evento">Evento & Seminário</option>
                    <option value="campeonato">Campeonato & Convocação</option>
                    <option value="boas_vindas">Boas-Vindas</option>
                    <option value="aviso_geral">Aviso Geral</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Canal Sugerido</label>
                  <select
                    value={formCanal}
                    onChange={(e) => setFormCanal(e.target.value as any)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-emerald-500 outline-none"
                  >
                    <option value="notificacao_app">Notificação no App</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="todos">Ambos</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Assunto Padrão</label>
                <input
                  type="text"
                  placeholder="Ex: Treino Especial de Sparring neste Sábado"
                  value={formAssunto}
                  onChange={(e) => setFormAssunto(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                  Texto do Modelo *
                </label>
                <textarea
                  rows={5}
                  placeholder="Olá {{nome}}, convidamos você para o treino especial da turma {{turma}}..."
                  value={formConteudo}
                  onChange={(e) => setFormConteudo(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-emerald-500 outline-none"
                  required
                />
              </div>

              {/* Tags inserter */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {['{{nome}}', '{{turma}}', '{{faixa}}', '{{diasSemTreino}}', '{{professor}}'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFormConteudo((prev) => `${prev} ${t}`)}
                    className="px-2 py-1 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 text-[10px] font-mono rounded border border-neutral-800 cursor-pointer"
                  >
                    + {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="py-2 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="py-2 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer"
              >
                Salvar Modelo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
