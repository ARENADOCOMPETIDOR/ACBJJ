import React, { useState, useMemo } from 'react';
import {
  PhoneCall,
  Send,
  User,
  Users,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Calendar,
  Layers,
  Sparkles,
  ExternalLink,
  MessageSquare,
  Search,
  Filter,
  RefreshCw,
  Tag,
} from 'lucide-react';
import {
  Student,
  User as UserType,
  ClassUnit,
  CommunicationTemplate,
  RenewalRecord,
  RegistroRetencao,
  RetentionRiskStudent,
  OfficialContract,
  StatusRetencao,
  StatusRenovacao,
  Notification,
} from '../../types';
import {
  calculateRetentionRisks,
  calculateRenewals,
  replaceTemplatePlaceholders,
  DEFAULT_COMMUNICATION_TEMPLATES,
} from '../../utils/retentionUtils';
import { formatProfessorDisplayName } from '../../utils/professorUtils';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';

interface WhatsAppTabProps {
  user: UserType;
  alunos?: Student[];
  usuarios?: UserType[];
  turmas?: ClassUnit[];
  templates?: CommunicationTemplate[];
  registrosRenovacao?: RenewalRecord[];
  registrosRetencao?: RegistroRetencao[];
  contratosOficiais?: OfficialContract[];
  onSaveRegistroRetencao?: (registro: RegistroRetencao) => void;
  onSaveRegistroRenovacao?: (registro: RenewalRecord) => void;
  onEnviarNotificacao: (notif: Notification) => void;
}

export const WhatsAppTab: React.FC<WhatsAppTabProps> = ({
  user,
  alunos = [],
  usuarios = [],
  turmas = [],
  templates = [],
  registrosRenovacao = [],
  registrosRetencao = [],
  contratosOficiais = [],
  onSaveRegistroRetencao,
  onSaveRegistroRenovacao,
  onEnviarNotificacao,
}) => {
  const [subTab, setSubTab] = useState<'direto' | 'retencao' | 'convocacao'>('retencao');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Combined templates
  const allTemplates = useMemo(() => {
    const customIds = new Set((templates || []).map((t) => t.id));
    const defaults = DEFAULT_COMMUNICATION_TEMPLATES.filter((t) => !customIds.has(t.id));
    return [...(templates || []), ...defaults];
  }, [templates]);

  // Retention Risks calculation
  const retentionRisks = useMemo(() => {
    return calculateRetentionRisks(alunos || []);
  }, [alunos]);

  // Direct WhatsApp Form State
  const [selectedStudentId, setSelectedStudentId] = useState<number>(alunos[0]?.id || 0);
  const [directPhone, setDirectPhone] = useState<string>('');
  const [directMessage, setDirectMessage] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');

  const selectedStudent = useMemo(() => {
    return alunos.find((a) => a.id === selectedStudentId);
  }, [alunos, selectedStudentId]);

  // Update phone when student changes
  const handleStudentSelect = (id: number) => {
    setSelectedStudentId(id);
    const st = alunos.find((a) => a.id === id);
    if (st) {
      setDirectPhone(st.whatsapp || st.telefone || '');
    }
  };

  // Apply template
  const handleApplyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    if (!tplId) return;
    const tpl = allTemplates.find((t) => t.id === tplId);
    if (tpl && selectedStudent) {
      const replaced = replaceTemplatePlaceholders(tpl.conteudo, {
        nome: selectedStudent.nome,
        turma: selectedStudent.turma,
        faixa: selectedStudent.faixa,
        diasSemTreino: (selectedStudent as any).diasSemTreino || 0,
        professor: formatProfessorDisplayName(
          selectedStudent.professor || selectedStudent.professorResponsavelNome,
          'Professor Yuri Cruz'
        ),
        academia: 'Arena ACBJJ',
        horario: '19:00',
      });
      setDirectMessage(replaced);
    }
  };

  // Dispatch direct WhatsApp link
  const handleSendDirectWhatsApp = () => {
    const rawPhone = (directPhone || selectedStudent?.whatsapp || selectedStudent?.telefone || '').replace(/\D/g, '');
    if (!rawPhone) {
      setToastMessage('Informe um número de telefone com DDD válido para o WhatsApp.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }
    if (!directMessage.trim()) {
      setToastMessage('Digite o texto da mensagem.');
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    const fullPhone = rawPhone.startsWith('55') ? rawPhone : `55${rawPhone}`;
    const encoded = encodeURIComponent(directMessage.trim());
    window.open(`https://wa.me/${fullPhone}?text=${encoded}`, '_blank');

    // Register notification event
    const spInfo = getSaoPauloDateInfo();
    const newNotif: Notification = {
      id: `notif-wa-${Date.now()}`,
      titulo: `WhatsApp para ${selectedStudent?.nome || 'Atleta'}`,
      texto: directMessage.trim(),
      data: spInfo.dateStr,
      hora: `${spInfo.hour < 10 ? '0' : ''}${spInfo.hour}:${spInfo.minute < 10 ? '0' : ''}${spInfo.minute}`,
      para: selectedStudent?.nome || 'WhatsApp',
      de: user.nome || 'Administrador',
      categoria: 'Aviso',
      prioridade: 'Normal',
      status: 'Enviada',
      tipo: 'enviada',
    };
    onEnviarNotificacao(newNotif);
    setToastMessage('Janela do WhatsApp iniciada e registro salvo.');
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Quick WhatsApp for Retention Risk Student
  const handleQuickWhatsAppRetention = (r: RetentionRiskStudent) => {
    const st = alunos.find((a) => a.id === r.alunoId);
    const rawPhone = (st?.whatsapp || (st as any)?.telefone || '').replace(/\D/g, '');
    if (!rawPhone) {
      setToastMessage(`O atleta ${r.alunoNome} não possui telefone/WhatsApp cadastrado.`);
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    // Pick appropriate template
    let tpl = allTemplates.find((t) => t.id === 'tpl-ausencia-14d') || allTemplates.find((t) => t.categoria === 'recuperacao') || allTemplates[0];
    if (r.diasSemTreino < 10) {
      tpl = allTemplates.find((t) => t.id === 'tpl-ausencia-7d') || tpl;
    } else if (r.diasSemTreino >= 30) {
      tpl = allTemplates.find((t) => t.id === 'tpl-ausencia-30d') || tpl;
    }

    const msg = replaceTemplatePlaceholders(tpl ? tpl.conteudo : `Olá ${r.alunoNome}, sentimos sua falta nos treinos!`, {
      nome: r.alunoNome,
      turma: r.turma,
      faixa: r.faixa,
      diasSemTreino: r.diasSemTreino,
      professor: formatProfessorDisplayName(r.professorNome, 'Professor Yuri Cruz'),
      academia: 'Arena ACBJJ',
    });

    const fullPhone = rawPhone.startsWith('55') ? rawPhone : `55${rawPhone}`;
    window.open(`https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`, '_blank');

    // Register retention action
    if (onSaveRegistroRetencao) {
      const spInfo = getSaoPauloDateInfo();
      const novoRegistro: RegistroRetencao = {
        id: `ret-${Date.now()}`,
        alunoId: r.alunoId,
        alunoNome: r.alunoNome,
        data: spInfo.dateStr,
        nivelRisco: r.nivelRisco,
        motivo: `Ausência de ${r.diasSemTreino} dias sem treino`,
        acaoRealizada: `Envio de WhatsApp para retenção (${r.diasSemTreino} dias ausente)`,
        canal: 'whatsapp',
        responsavel: user.nome || 'Administrador',
        resultado: 'Mensagem enviada via WhatsApp',
        statusFinal: 'em_contato',
        observacao: `Disparo via Central de Comunicação (${r.turma})`,
        createdAt: spInfo.dateStr,
      };
      onSaveRegistroRetencao(novoRegistro);
    }
  };

  // Quick WhatsApp for Convocação / Treino Especial
  const handleQuickWhatsAppConvocacao = (st: Student) => {
    const rawPhone = (st.whatsapp || st.telefone || '').replace(/\D/g, '');
    if (!rawPhone) {
      setToastMessage(`O atleta ${st.nome} não possui WhatsApp cadastrado.`);
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    const tpl = allTemplates.find((t) => t.id === 'tpl-treino-especial') || allTemplates.find((t) => t.categoria === 'treino') || allTemplates[0];

    const msg = replaceTemplatePlaceholders(tpl ? tpl.conteudo : `Olá ${st.nome}, convidamos você para o treino especial na turma ${st.turma}! OSS!`, {
      nome: st.nome,
      turma: st.turma,
      faixa: st.faixa,
      professor: formatProfessorDisplayName(st.professor || st.professorResponsavelNome, 'Professor Yuri Cruz'),
      academia: 'Arena ACBJJ',
    });

    const fullPhone = rawPhone.startsWith('55') ? rawPhone : `55${rawPhone}`;
    window.open(`https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    setToastMessage(`Disparo de convocação enviado para ${st.nome}.`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Toast feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1e1e1e] border border-emerald-500/50 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in text-xs font-semibold">
          <div className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. HEADER & SUB-NAVIGATION */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <PhoneCall className="w-5 h-5 text-emerald-500" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Central de Disparos WhatsApp (wa.me)
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Comunicação direta com atletas em risco de ausência, convocações de treinos e mensagens personalizadas.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-[#0c0c0c] p-1 rounded-xl border border-neutral-800">
          <button
            onClick={() => setSubTab('retencao')}
            className={`py-1.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
              subTab === 'retencao'
                ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            ⚠️ Ausência ({retentionRisks.length})
          </button>
          <button
            onClick={() => setSubTab('convocacao')}
            className={`py-1.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
              subTab === 'convocacao'
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            🥋 Convocação ({alunos.length})
          </button>
          <button
            onClick={() => setSubTab('direto')}
            className={`py-1.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
              subTab === 'direto'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            💬 Disparo Livre
          </button>
        </div>
      </div>

      {/* 2. SUBTAB: RETENÇÃO / RISCO DE EVASÃO */}
      {subTab === 'retencao' && (
        <div className="space-y-4">
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex items-center justify-between">
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              Atletas com Alerta de Ausência & Evasão
            </span>
            <span className="text-[10px] text-neutral-400">
              Clique em "Disparar WhatsApp" para abrir mensagem personalizada com contagem de dias
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {retentionRisks.length === 0 ? (
              <div className="col-span-3 p-8 text-center bg-[#141414] rounded-2xl border border-neutral-800 text-neutral-500">
                🎉 Nenhum atleta em risco de evasão identificado no momento!
              </div>
            ) : (
              retentionRisks.map((r) => (
                <div
                  key={r.alunoId}
                  className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-3 text-left"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white text-xs">{r.alunoNome}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                        r.nivelRisco === 'alto'
                          ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                          : r.nivelRisco === 'medio'
                          ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                          : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      }`}
                    >
                      {r.nivelRisco} risco ({r.diasSemTreino}d ausente)
                    </span>
                  </div>

                  <div className="text-[11px] text-neutral-400">
                    <div>Turma: {r.turma} • Faixa: {r.faixa}</div>
                    <div>Prof: {formatProfessorDisplayName(r.professorNome, 'Professor Yuri Cruz')}</div>
                  </div>

                  <button
                    onClick={() => handleQuickWhatsAppRetention(r)}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20"
                  >
                    <PhoneCall className="w-3.5 h-3.5" /> Disparar WhatsApp
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 3. SUBTAB: CONVOCAÇÃO PARA TREINOS / EVENTOS */}
      {subTab === 'convocacao' && (
        <div className="space-y-4">
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex items-center justify-between">
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              Convocação para Treinos, Sparring & Eventos
            </span>
            <span className="text-[10px] text-neutral-400">
              Disparo rápido de convocação oficial da academia
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {alunos.length === 0 ? (
              <div className="col-span-3 p-8 text-center bg-[#141414] rounded-2xl border border-neutral-800 text-neutral-500">
                Nenhum atleta cadastrado.
              </div>
            ) : (
              alunos.slice(0, 15).map((st) => (
                <div
                  key={st.id}
                  className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-3 text-left"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white text-xs">{st.nome}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30">
                      {st.faixa}
                    </span>
                  </div>

                  <div className="text-[11px] text-neutral-400">
                    <div>Turma: {st.turma}</div>
                    <div>Tel/WhatsApp: {st.whatsapp || st.telefone || 'Não informado'}</div>
                  </div>

                  <button
                    onClick={() => handleQuickWhatsAppConvocacao(st)}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20"
                  >
                    <PhoneCall className="w-3.5 h-3.5" /> Convidar via WhatsApp
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 4. SUBTAB: DISPARO LIVRE / FORMULÁRIO DIRETO */}
      {subTab === 'direto' && (
        <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 space-y-4 max-w-2xl">
          <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-emerald-500" /> Redigir Mensagem WhatsApp
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                Selecionar Atleta
              </label>
              <select
                value={selectedStudentId}
                onChange={(e) => handleStudentSelect(Number(e.target.value))}
                className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-emerald-500 outline-none"
              >
                {alunos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome} ({a.faixa})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                Número com DDD (WhatsApp)
              </label>
              <input
                type="text"
                placeholder="(11) 99999-9999"
                value={directPhone}
                onChange={(e) => setDirectPhone(e.target.value)}
                className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
              Carregar Template Rápido
            </label>
            <select
              value={selectedTemplateId}
              onChange={(e) => handleApplyTemplate(e.target.value)}
              className="w-full bg-neutral-900 text-emerald-400 text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-emerald-500 outline-none font-bold"
            >
              <option value="">⚡ Selecione um modelo pronto...</option>
              {allTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.titulo} ({t.categoria})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
              Texto da Mensagem
            </label>
            <textarea
              rows={4}
              placeholder="Digite o texto da mensagem a ser enviada no WhatsApp..."
              value={directMessage}
              onChange={(e) => setDirectMessage(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-emerald-500 outline-none font-sans"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              onClick={handleSendDirectWhatsApp}
              className="py-3 px-8 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-600/20"
            >
              <ExternalLink className="w-4 h-4" /> Abrir no WhatsApp Web / App
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
