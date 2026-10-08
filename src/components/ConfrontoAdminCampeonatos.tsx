import React, { useState } from 'react';
import { Shield, Plus, Edit, Trash2, Check, Eye, EyeOff, PlusCircle, X, Upload, Image as ImageIcon, AlertTriangle, AlertCircle, Loader2, Calendar, MapPin, Lock, Share2 } from 'lucide-react';
import { getAuthHeaders, getCampAdminAuthHeaders } from '../utils/authHeaders';
import ModalShareCampeonato from './ModalShareCampeonato';
import { formatWhatsApp } from '../utils/formatters';

const maskDate = (val: string) => {
  const digits = val.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};

const maskTime = (val: string) => {
  const digits = val.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
};

const CIDADES_BRASIL_SUGESTOES = [
  'SÃO LUÍS - MA',
  'IMPERATRIZ - MA',
  'SÃO JOSÉ DE RIBAMAR - MA',
  'TIMON - MA',
  'CAXIAS - MA',
  'PAÇO DO LUMIAR - MA',
  'CODÓ - MA',
  'AÇAILÂNDIA - MA',
  'BACABAL - MA',
  'BALSAS - MA',
  'SANTA INÊS - MA',
  'TERESINA - PI',
  'PARNAÍBA - PI',
  'PICOS - PI',
  'FORTALEZA - CE',
  'SOBRAL - CE',
  'JUAZEIRO DO NORTE - CE',
  'BELÉM - PA',
  'ANANINDEUA - PA',
  'SANTARÉM - PA',
  'MARABÁ - PA',
  'NATAL - RN',
  'MOSSORÓ - RN',
  'JOÃO PESSOA - PB',
  'CAMPINA GRANDE - PB',
  'RECIFE - PE',
  'OLINDA - PE',
  'CARUARU - PE',
  'PETROLINA - PE',
  'MACEIÓ - AL',
  'ARAPIRACA - AL',
  'ARACAJU - SE',
  'SALVADOR - BA',
  'FEIRA DE SANTANA - BA',
  'VITÓRIA DA CONQUISTA - BA',
  'ITABUNA - BA',
  'ILHÉUS - BA',
  'PALMAS - TO',
  'ARAGUAÍNA - TO',
  'GOIÂNIA - GO',
  'APARECIDA DE GOIÂNIA - GO',
  'ANÁPOLIS - GO',
  'RIO VERDE - GO',
  'BRASÍLIA - DF',
  'CUIABÁ - MT',
  'VÁRZEA GRANDE - MT',
  'RONDONÓPOLIS - MT',
  'CAMPO GRANDE - MS',
  'DOURADOS - MS',
  'BELO HORIZONTE - MG',
  'UBERLÂNDIA - MG',
  'CONTAGEM - MG',
  'JUIZ DE FORA - MG',
  'BETIM - MG',
  'MONTES CLAROS - MG',
  'VITÓRIA - ES',
  'VILA VELHA - ES',
  'SERRA - ES',
  'RIO DE JANEIRO - RJ',
  'SÃO GONÇALO - RJ',
  'DUQUE DE CAXIAS - RJ',
  'NOVA IGUAÇU - RJ',
  'NITERÓI - RJ',
  'CAMPOS DOS GOYTACAZES - RJ',
  'SÃO PAULO - SP',
  'GUARULHOS - SP',
  'CAMPINAS - SP',
  'SÃO BERNARDO DO CAMPO - SP',
  'SANTO ANDRÉ - SP',
  'OSASCO - SP',
  'SÃO JOSÉ DOS CAMPOS - SP',
  'RIBEIRÃO PRETO - SP',
  'SOROCABA - SP',
  'SANTOS - SP',
  'CURITIBA - PR',
  'LONDRINA - PR',
  'MARINGÁ - PR',
  'PONTA GROSSA - PR',
  'CASCAVEL - PR',
  'FLORIANÓPOLIS - SC',
  'JOINVILLE - SC',
  'BLUMENAU - SC',
  'SÃO JOSÉ - SC',
  'CRICIÚMA - SC',
  'PORTO ALEGRE - RS',
  'CAXIAS DO SUL - RS',
  'CANOAS - RS',
  'PELOTAS - RS',
  'SANTA MARIA - RS',
  'MANAUS - AM',
  'MACAPÁ - AP',
  'PORTO VELHO - RO',
  'BOA VISTA - RR',
  'RIO BRANCO - AC',
];

interface Championship {
  id: string;
  title: string;
  subtitle?: string;
  date: string;
  horario: string;
  location: string;
  city: string;
  modalidades: string[];
  disputa: string;
  price: number;
  status: 'Inscrições Abertas' | 'Oculto' | 'Em Preparação' | 'Inscrições Encerradas';
  limitDate: string;
  maxInscritos?: number;
  whatsapp: string;
  banner: string;
  allowedFaixas?: string[];
  allowedCategories?: string[];
  allowedGeneros?: string[];
  allowedPesos?: string[];
  campeonatoAdminId?: string | null;
  criadoPorAdminGeral?: boolean;
}

interface ConfrontoAdminCampeonatosProps {
  confrontoCampeonatos: Championship[];
  onUpdateCampeonatos: (updated: Championship[]) => void;
  addAuditLog: (action: string, details: string) => void;
  confrontoInscricoes?: any[];
  campAdminUser?: any;
  isTourOpen?: boolean;
  tourStepId?: string | null;
}

export default function ConfrontoAdminCampeonatos({
  confrontoCampeonatos,
  onUpdateCampeonatos,
  addAuditLog,
  confrontoInscricoes = [],
  campAdminUser = null,
  isTourOpen = false,
  tourStepId = null,
}: ConfrontoAdminCampeonatosProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editingChamp, setEditingChamp] = useState<Partial<Championship> | null>(null);
  const [newModality, setNewModality] = useState('');
  const [imageError, setImageError] = useState(false);
  const [champToDelete, setChampToDelete] = useState<Championship | null>(null);
  const [champToShare, setChampToShare] = useState<Championship | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showQuotaModal, setShowQuotaModal] = useState(false);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['image/png', 'image/jpg', 'image/jpeg', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      alert('Apenas formatos compatíveis são aceitos: PNG, JPG, JPEG ou WEBP.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const TARGET_WIDTH = 1200;
        const TARGET_HEIGHT = 630;
        canvas.width = TARGET_WIDTH;
        canvas.height = TARGET_HEIGHT;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          // 1. Fundo neutro de alta fidelidade
          ctx.fillStyle = '#0a0a0a';
          ctx.fillRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);

          const imgAspect = img.width / img.height;
          const targetAspect = TARGET_WIDTH / TARGET_HEIGHT;

          // 2. Se a imagem não for 1.91:1 nativa (ex.: flyer quadrado 1:1 ou retrato), cria ambiência de fundo elegante
          if (Math.abs(imgAspect - targetAspect) > 0.08) {
            ctx.save();
            ctx.filter = 'blur(16px) brightness(0.35)';
            const scaleCover = Math.max(TARGET_WIDTH / img.width, TARGET_HEIGHT / img.height);
            const coverW = img.width * scaleCover;
            const coverH = img.height * scaleCover;
            const coverX = (TARGET_WIDTH - coverW) / 2;
            const coverY = (TARGET_HEIGHT - coverH) / 2;
            ctx.drawImage(img, coverX, coverY, coverW, coverH);
            ctx.restore();
          }

          // 3. Desenha a arte oficial centralizada em escala perfeita
          const scaleFit = Math.min(TARGET_WIDTH / img.width, TARGET_HEIGHT / img.height);
          const drawW = Math.round(img.width * scaleFit);
          const drawH = Math.round(img.height * scaleFit);
          const drawX = Math.round((TARGET_WIDTH - drawW) / 2);
          const drawY = Math.round((TARGET_HEIGHT - drawH) / 2);
          ctx.drawImage(img, drawX, drawY, drawW, drawH);

          const optimizedBase64 = canvas.toDataURL('image/jpeg', 0.85);
          if (editingChamp) {
            setEditingChamp({
              ...editingChamp,
              banner: optimizedBase64
            });
            setImageError(false);
          }
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    if (editingChamp) {
      setEditingChamp({
        ...editingChamp,
        banner: ''
      });
    }
  };

  const handleStartCreate = () => {
    if (campAdminUser && isQuotaReached) {
      setShowQuotaModal(true);
      return;
    }

    setEditingChamp({
      id: `ch-${Date.now()}`,
      title: '',
      subtitle: '',
      date: '',
      horario: '09:00',
      location: '',
      city: '',
      modalidades: ['Gi (Kimono)', 'No-Gi'],
      disputa: 'Absoluto',
      price: 150.0,
      status: 'Em Preparação',
      limitDate: '',
      whatsapp: '',
      banner: '',
      allowedFaixas: ['Branca', 'Cinza', 'Amarela', 'Laranja', 'Verde', 'Azul', 'Roxa', 'Marrom', 'Preta'],
      allowedCategories: [
        'Mirim (6-7 anos)',
        'Infantil (8-9 anos)',
        'Infanto-Juvenil (10-14 anos)',
        'Juvenil (15-17 anos)',
        'Adulto (18-29 anos)',
        'Master 1 (30-35 anos)',
        'Master 2 (Acima de 36)'
      ],
      allowedGeneros: ['Masculino', 'Feminino'],
      allowedPesos: [
        'Pena (-64kg)',
        'Leve (-70kg)',
        'Médio (-76kg)',
        'Meio-Pesado (-82.3kg)',
        'Pesado (-88.3kg)',
        'Super-Pesado (-94.3kg)',
        'Pesadíssimo (+94.3kg)',
        'Absoluto'
      ],
      campeonatoAdminId: campAdminUser ? campAdminUser.id : null,
      criadoPorAdminGeral: !campAdminUser,
    });
    setIsEditing(true);
  };

  const getRequestAuthHeaders = () => {
    return campAdminUser ? getCampAdminAuthHeaders() : getAuthHeaders();
  };

  const handleStartEdit = (champ: Championship) => {
    if (campAdminUser) {
      const isGeral = (champ as any).criadoPorAdminGeral === true || (champ as any).rawCampeonato?.criadoPorAdminGeral === true;
      const ownerId = (champ as any).campeonatoAdminId || (champ as any).rawCampeonato?.campeonatoAdminId;
      if (isGeral || !ownerId || String(ownerId) !== String(campAdminUser.id)) {
        alert('Você não tem permissão para editar campeonatos pertencentes a outro organizador ou à Administração Geral.');
        return;
      }
    }
    setEditingChamp({
      ...champ,
      whatsapp: formatWhatsApp(champ.whatsapp || ''),
    });
    setIsEditing(true);
  };

  const handleOpenDeleteModal = (champ: Championship) => {
    if (campAdminUser) {
      const isGeral = (champ as any).criadoPorAdminGeral === true || (champ as any).rawCampeonato?.criadoPorAdminGeral === true;
      const ownerId = (champ as any).campeonatoAdminId || (champ as any).rawCampeonato?.campeonatoAdminId;
      if (isGeral || !ownerId || String(ownerId) !== String(campAdminUser.id)) {
        alert('Você não tem permissão para excluir campeonatos pertencentes a outro organizador ou à Administração Geral.');
        return;
      }
    }
    setDeleteError(null);
    setChampToDelete(champ);
  };

  const handleConfirmDelete = async () => {
    if (!champToDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/cloudsql/campeonatos/${encodeURIComponent(champToDelete.id)}`, {
        method: 'DELETE',
        headers: getRequestAuthHeaders(),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Erro ao deletar campeonato');
      }
      const updated = confrontoCampeonatos.filter(c => c.id !== champToDelete.id);
      onUpdateCampeonatos(updated);
      addAuditLog('Campeonato Deletado', `Deletou o campeonato: "${champToDelete.title}" (ID: ${champToDelete.id})`);
      setChampToDelete(null);
    } catch (err: any) {
      setDeleteError(`Erro ao excluir no banco: ${err?.message || err}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChamp || !editingChamp.title || !editingChamp.date || !editingChamp.location || !editingChamp.city) {
      alert('Por favor, preencha todos os campos obrigatórios (Título, Data, Local e Cidade)!');
      return;
    }

    try {
      const formattedWhatsapp = formatWhatsApp(editingChamp.whatsapp || '');
      const champAdminId = campAdminUser ? campAdminUser.id : (editingChamp.campeonatoAdminId || null);
      const isCriadoPorAdminGeral = !campAdminUser;
      const payload = {
        id: editingChamp.id,
        nome: editingChamp.title,
        data: editingChamp.date,
        local: editingChamp.location,
        status: editingChamp.status || 'Em Preparação',
        bannerUrl: editingChamp.banner,
        campeonatoAdminId: champAdminId,
        criadoPorAdminGeral: isCriadoPorAdminGeral,
        ...editingChamp,
        whatsapp: formattedWhatsapp,
      };
      const res = await fetch('/api/cloudsql/campeonatos/save', {
        method: 'POST',
        headers: getRequestAuthHeaders(),
        body: JSON.stringify({ campeonato: payload })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Erro ao salvar no banco');
      }

      const savedChampObj: Championship = {
        ...(editingChamp as Championship),
        whatsapp: formattedWhatsapp,
        campeonatoAdminId: champAdminId,
        criadoPorAdminGeral: isCriadoPorAdminGeral,
      };

      const exists = confrontoCampeonatos.some(c => c.id === editingChamp.id);
      let updated: Championship[];

      if (exists) {
        updated = confrontoCampeonatos.map(c => c.id === editingChamp.id ? savedChampObj : c);
        addAuditLog('Campeonato Editado', `Editou o campeonato: "${editingChamp.title}"`);
      } else {
        updated = [...confrontoCampeonatos, savedChampObj];
        addAuditLog('Campeonato Criado', `Criou o campeonato: "${editingChamp.title}"`);
      }

      onUpdateCampeonatos(updated);
      setIsEditing(false);
      setEditingChamp(null);
    } catch (err: any) {
      alert(`Erro ao salvar campeonato: ${err?.message || err}`);
    }
  };

  const handleAddModality = () => {
    if (!newModality.trim() || !editingChamp) return;
    const currentMods = editingChamp.modalidades || [];
    if (!currentMods.includes(newModality.trim())) {
      setEditingChamp({
        ...editingChamp,
        modalidades: [...currentMods, newModality.trim()]
      });
    }
    setNewModality('');
  };

  const handleRemoveModality = (index: number) => {
    if (!editingChamp) return;
    const currentMods = editingChamp.modalidades || [];
    const updatedMods = currentMods.filter((_, i) => i !== index);
    setEditingChamp({
      ...editingChamp,
      modalidades: updatedMods
    });
  };

  const toggleStatus = async (champ: Championship) => {
    if (campAdminUser) {
      const isGeral = (champ as any).criadoPorAdminGeral === true || (champ as any).rawCampeonato?.criadoPorAdminGeral === true;
      const ownerId = (champ as any).campeonatoAdminId || (champ as any).rawCampeonato?.campeonatoAdminId;
      if (isGeral || !ownerId || String(ownerId) !== String(campAdminUser.id)) {
        alert('Você não tem permissão para alterar o status de campeonatos pertencentes a outro organizador ou à Administração Geral.');
        return;
      }
    }

    const nextStatusMap: { [key: string]: 'Inscrições Abertas' | 'Oculto' | 'Em Preparação' | 'Inscrições Encerradas' } = {
      'Em Preparação': 'Inscrições Abertas',
      'Inscrições Abertas': 'Oculto',
      'Oculto': 'Inscrições Encerradas',
      'Inscrições Encerradas': 'Em Preparação'
    };
    const nextStatus = nextStatusMap[champ.status] || 'Inscrições Abertas';
    const updatedChamp = { ...champ, status: nextStatus };

    try {
      const champAdminId = updatedChamp.campeonatoAdminId || (campAdminUser ? campAdminUser.id : null);
      const isCriadoPorAdminGeral = (updatedChamp as any).criadoPorAdminGeral ?? !campAdminUser;
      const payload = {
        id: updatedChamp.id,
        nome: updatedChamp.title,
        data: updatedChamp.date,
        local: updatedChamp.location,
        status: updatedChamp.status,
        bannerUrl: updatedChamp.banner,
        campeonatoAdminId: champAdminId,
        criadoPorAdminGeral: isCriadoPorAdminGeral,
        ...updatedChamp
      };
      const res = await fetch('/api/cloudsql/campeonatos/save', {
        method: 'POST',
        headers: getRequestAuthHeaders(),
        body: JSON.stringify({ campeonato: payload })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Erro ao atualizar status');
      }

      const updated = confrontoCampeonatos.map(c => c.id === champ.id ? updatedChamp : c);
      onUpdateCampeonatos(updated);
      addAuditLog('Status Campeonato Alterado', `Alterou o status do campeonato "${champ.title}" para: "${nextStatus}"`);
    } catch (err: any) {
      alert(`Erro ao atualizar status: ${err?.message || err}`);
    }
  };

  const displayedCampeonatos = campAdminUser
    ? confrontoCampeonatos.filter((c) => {
        const isGeral = (c as any).criadoPorAdminGeral === true || (c as any).rawCampeonato?.criadoPorAdminGeral === true;
        if (isGeral) return false;
        const ownerId = (c as any).campeonatoAdminId || (c as any).rawCampeonato?.campeonatoAdminId;
        return Boolean(ownerId && String(ownerId) === String(campAdminUser.id));
      })
    : confrontoCampeonatos;
  const currentCount = displayedCampeonatos.length;
  const limit = campAdminUser?.limiteCampeonatos ?? 1;
  const isQuotaReached = Boolean(campAdminUser && currentCount >= limit);

  // Quando o organizador não tiver nenhum campeonato real e o tour estiver nas etapas de campeonatos cadastrados ou controles,
  // exibe uma representação visual fictícia estritamente para demonstração no tour guiado (sem salvar, sem API, sem consumir cota)
  const showTourDemoCard = Boolean(
    isTourOpen &&
    (tourStepId === 'campeonatos-lista' || tourStepId === 'campeonatos-acoes') &&
    displayedCampeonatos.length === 0
  );

  return (
    <div className="space-y-6 text-left">
      {!isEditing ? (
        <div className="space-y-4">
          <div className="flex justify-between items-center flex-wrap gap-2.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-black text-white uppercase tracking-wider">
                Campeonatos Cadastrados ({displayedCampeonatos.length})
              </span>
              {campAdminUser && (
                <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                  isQuotaReached
                    ? 'bg-red-500/10 text-red-400 border-red-500/20'
                    : 'bg-orange-500/10 text-orange-400 border-orange-500/20'
                }`}>
                  Cota: {currentCount} / {limit} {limit === 1 ? 'evento' : 'eventos'}
                </span>
              )}
            </div>
            <button
              data-tour="champ-btn-novo"
              onClick={handleStartCreate}
              title={isQuotaReached ? `Cota atingida (${currentCount}/${limit}). Clique para ver detalhes e solicitar ampliação.` : 'Criar novo campeonato'}
              className={`text-white text-[11px] font-black uppercase py-2 px-4 rounded-xl transition flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer ${
                isQuotaReached
                  ? 'bg-gradient-to-r from-orange-600/30 to-amber-600/20 text-orange-400 border border-orange-500/40 hover:border-orange-500 hover:text-white'
                  : 'bg-orange-500 hover:bg-orange-600 shadow-orange-500/15'
              }`}
            >
              {isQuotaReached ? <Lock className="w-3.5 h-3.5 text-orange-400" /> : <Plus className="w-3.5 h-3.5" />}
              Novo Campeonato
            </button>
          </div>

          {isQuotaReached && (
            <div className="p-3.5 bg-red-950/30 border border-red-800/40 rounded-2xl flex items-start gap-3 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="leading-snug space-y-1">
                <strong className="block text-red-300 font-bold">Limite de Cota de Campeonatos Atingido ({currentCount}/{limit})</strong>
                <span className="text-neutral-300 text-[11px] block">
                  Sua conta de organizador já utilizou toda a cota de campeonatos permitida. Para cadastrar e publicar novos eventos, entre em contato com o Administrador Geral do ACBJJ para ampliação da sua cota.
                </span>
              </div>
            </div>
          )}

          <div data-tour="champ-list-container" className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {displayedCampeonatos.map((champ, index) => (
              <div
                key={champ.id}
                data-tour={index === 0 ? 'champ-card' : undefined}
                className="bg-neutral-900/60 border border-neutral-850 rounded-2xl p-4 flex flex-col justify-between hover:border-neutral-750 transition duration-200"
              >
                <div className="flex gap-4 items-start">
                  <img
                    src={champ.banner || 'https://images.unsplash.com/photo-1517649763962-0c623066013b?q=80&w=600&auto=format&fit=crop'}
                    alt={champ.title}
                    className="w-16 h-16 rounded-xl object-cover border border-neutral-800 shrink-0"
                  />
                  <div className="space-y-1 min-w-0 flex-1">
                    <strong className="text-white text-xs block truncate uppercase font-black tracking-wide">{champ.title}</strong>
                    {champ.subtitle && <span className="text-[10px] text-neutral-400 block truncate">{champ.subtitle}</span>}
                    <span className="text-[10px] text-neutral-500 block truncate">📅 {champ.date} às {champ.horario} • {champ.city}</span>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      {(() => {
                        const confirmedCount = (confrontoInscricoes || []).filter(
                          r => r.campeonatoId === champ.id && r.status === 'Pagamento Confirmado'
                        ).length;
                        const isFull = champ.maxInscritos ? (confirmedCount >= champ.maxInscritos) : false;
                        
                        let hasExpired = false;
                        if (champ.limitDate) {
                          try {
                            const parts = champ.limitDate.split('/');
                            if (parts.length === 3) {
                              const limit = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]), 23, 59, 59);
                              if (new Date() > limit) {
                                hasExpired = true;
                              }
                            }
                          } catch (e) {
                            console.error(e);
                          }
                        }

                        const isClosed = (champ.status as string) === 'Inscrições Encerradas' || (champ.status as string) === 'Encerrado' || isFull || hasExpired;
                        const isPrep = (champ.status as string) === 'Em Preparação' || (champ.status as string) === 'Em preparação';
                        
                        const statusText = isPrep 
                          ? 'Em Preparação' 
                          : isClosed 
                          ? 'Inscrições Encerradas' 
                          : champ.status === 'Oculto' 
                          ? 'Oculto' 
                          : 'Inscrições Abertas';
                        
                        const statusBg = isPrep 
                          ? 'bg-orange-500' 
                          : isClosed 
                          ? 'bg-red-600' 
                          : champ.status === 'Oculto' 
                          ? 'bg-neutral-700' 
                          : 'bg-emerald-600';

                        return (
                          <span className={`text-[9px] font-black uppercase py-1 px-2 rounded text-white shadow-md ${statusBg}`}>
                            {statusText}
                          </span>
                        );
                      })()}
                      <span className="text-[9px] text-orange-500 font-bold">R$ {champ.price.toFixed(2).replace('.', ',')}</span>
                    </div>
                  </div>
                </div>

                <div data-tour={index === 0 ? 'champ-action-controls' : undefined} className="flex justify-end gap-2 mt-4 pt-3 border-t border-neutral-900">
                  <button
                    data-tour={index === 0 ? 'champ-share-btn' : undefined}
                    onClick={() => setChampToShare(champ)}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-orange-500/50 hover:text-orange-400 rounded-lg text-neutral-400 transition cursor-pointer"
                    title="Compartilhar Campeonato"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => toggleStatus(champ)}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-neutral-700 rounded-lg text-neutral-400 hover:text-white transition cursor-pointer"
                    title="Mudar Status"
                  >
                    {champ.status === 'Inscrições Abertas' ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => handleStartEdit(champ)}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-neutral-700 rounded-lg text-neutral-400 hover:text-white transition cursor-pointer"
                    title="Editar"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    id={`btn-excluir-campeonato-${champ.id}`}
                    onClick={() => handleOpenDeleteModal(champ)}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-red-900 rounded-lg text-neutral-500 hover:text-red-500 transition cursor-pointer"
                    title="Excluir Campeonato"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {/* Representação visual fictícia para o Tour Guiado quando não houver campeonatos reais cadastrados */}
            {displayedCampeonatos.length === 0 && showTourDemoCard && (
              <div
                key="tour-demo-championship"
                data-tour="champ-card"
                className="bg-neutral-900/60 border border-neutral-850 rounded-2xl p-4 flex flex-col justify-between hover:border-neutral-750 transition duration-200"
              >
                <div className="flex gap-4 items-start">
                  <img
                    src="/jiujitsu.png"
                    alt="Copa ACBJJ"
                    className="w-16 h-16 rounded-xl object-cover border border-neutral-800 shrink-0 bg-neutral-950"
                  />
                  <div className="space-y-1 min-w-0 flex-1">
                    <strong className="text-white text-xs block truncate uppercase font-black tracking-wide">
                      Copa ACBJJ
                    </strong>
                    <span className="text-[10px] text-neutral-400 block truncate">
                      Campeonato Regional
                    </span>
                    <span className="text-[10px] text-neutral-500 block truncate">
                      📅 15/12/2026 às 09:00 • SÃO PAULO - SP
                    </span>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-[9px] font-black uppercase py-1 px-2 rounded text-white shadow-md bg-emerald-600">
                        ATIVO
                      </span>
                      <span className="text-[9px] text-orange-500 font-bold">
                        R$ 120,00
                      </span>
                    </div>
                  </div>
                </div>

                <div
                  data-tour="champ-action-controls"
                  className="flex justify-end gap-2 mt-4 pt-3 border-t border-neutral-900"
                >
                  <button
                    data-tour="champ-share-btn"
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-neutral-700 rounded-lg text-neutral-400 hover:text-white transition cursor-default"
                    title="Compartilhar Campeonato"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-neutral-700 rounded-lg text-neutral-400 hover:text-white transition cursor-default"
                    title="Mudar Status"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-neutral-750 rounded-lg text-neutral-400 hover:text-white transition cursor-default"
                    title="Editar"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="p-1.5 bg-neutral-950 border border-neutral-850 hover:border-red-900 rounded-lg text-neutral-500 hover:text-red-500 transition cursor-default"
                    title="Excluir Campeonato"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        editingChamp && (
          <form onSubmit={handleSave} className="bg-neutral-900/40 border border-neutral-850 p-6 rounded-3xl space-y-6">
            <h4 className="text-sm font-black text-white uppercase tracking-wider border-b border-neutral-950 pb-3">
              {editingChamp.id ? '✏️ Editar Campeonato' : '🏆 Criar Campeonato'}
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Nome do Campeonato</label>
                <input
                  type="text"
                  required
                  placeholder="EX: COPA SUL-AMERICANA ACBJJ PRO 2026"
                  value={editingChamp.title}
                  onChange={(e) => setEditingChamp({ ...editingChamp, title: e.target.value.toUpperCase() })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none uppercase font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Subtítulo (Opcional)</label>
                <input
                  type="text"
                  placeholder="EX: EDIÇÃO ESPECIAL DE PRIMAVERA"
                  value={editingChamp.subtitle || ''}
                  onChange={(e) => setEditingChamp({ ...editingChamp, subtitle: e.target.value.toUpperCase() })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none uppercase"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Data do Campeonato</label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  placeholder="DD/MM/AAAA (Ex: 15/11/2026)"
                  value={editingChamp.date}
                  onChange={(e) => setEditingChamp({ ...editingChamp, date: maskDate(e.target.value) })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Horário de Início</label>
                <input
                  type="text"
                  required
                  maxLength={5}
                  placeholder="HH:MM (Ex: 09:00)"
                  value={editingChamp.horario}
                  onChange={(e) => setEditingChamp({ ...editingChamp, horario: maskTime(e.target.value) })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Local (Ginásio/Arena)</label>
                <input
                  type="text"
                  required
                  placeholder="EX: ARENA CARIOCA 1"
                  value={editingChamp.location}
                  onChange={(e) => setEditingChamp({ ...editingChamp, location: e.target.value.toUpperCase() })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none uppercase"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Cidade - UF</label>
                <input
                  type="text"
                  required
                  list="lista-cidades-brasil"
                  placeholder="EX: SÃO LUÍS - MA"
                  value={editingChamp.city}
                  onChange={(e) => setEditingChamp({ ...editingChamp, city: e.target.value.toUpperCase() })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none uppercase font-semibold"
                />
                <datalist id="lista-cidades-brasil">
                  {CIDADES_BRASIL_SUGESTOES.map((cid) => (
                    <option key={cid} value={cid} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Valor da Inscrição (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={editingChamp.price || 0}
                  onChange={(e) => setEditingChamp({ ...editingChamp, price: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Situação</label>
                <select
                  value={editingChamp.status}
                  onChange={(e) => setEditingChamp({ ...editingChamp, status: e.target.value as any })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none cursor-pointer"
                >
                  <option value="Em Preparação">Em Preparação</option>
                  <option value="Inscrições Abertas">Inscrições Abertas</option>
                  <option value="Oculto">Oculto</option>
                  <option value="Inscrições Encerradas">Inscrições Encerradas</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Data Limite de Inscrição</label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  placeholder="DD/MM/AAAA (Ex: 10/11/2026)"
                  value={editingChamp.limitDate}
                  onChange={(e) => setEditingChamp({ ...editingChamp, limitDate: maskDate(e.target.value) })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Quantidade Máxima de Inscritos (Opcional)</label>
                <input
                  type="number"
                  placeholder="Ex: 200 (deixe vazio para ilimitado)"
                  value={editingChamp.maxInscritos || ''}
                  onChange={(e) => setEditingChamp({ ...editingChamp, maxInscritos: e.target.value ? parseInt(e.target.value) : undefined })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Contato WhatsApp</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: (98) 9 7014-9967"
                  value={editingChamp.whatsapp}
                  onChange={(e) => setEditingChamp({ ...editingChamp, whatsapp: formatWhatsApp(e.target.value) })}
                  onBlur={() => setEditingChamp({ ...editingChamp, whatsapp: formatWhatsApp(editingChamp.whatsapp || '') })}
                  maxLength={24}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider">Tipo de Disputa</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Absoluto, Não Absoluto, Absoluto Opcional"
                  value={editingChamp.disputa}
                  onChange={(e) => setEditingChamp({ ...editingChamp, disputa: e.target.value })}
                  className="w-full bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-3 px-4 outline-none"
                />
              </div>

              <div className="space-y-1 col-span-1 md:col-span-2">
                <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider block">Foto de Capa (Upload)</label>
                <div className="border border-neutral-850 rounded-xl p-3 bg-[#1c1c1c] flex flex-col items-center justify-center gap-3 min-h-[140px] relative overflow-hidden group">
                  {editingChamp.banner ? (
                    <div className="w-full h-36 relative rounded-lg overflow-hidden border border-neutral-800">
                      <img 
                        src={editingChamp.banner} 
                        alt="Banner Preview" 
                        className="w-full h-full object-cover"
                        onError={() => setImageError(true)}
                      />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                        <label className="bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-bold py-1.5 px-3 rounded-lg cursor-pointer flex items-center gap-1 transition">
                          <Upload className="w-3 h-3" />
                          Substituir
                          <input 
                            type="file" 
                            accept=".png,.jpg,.jpeg,.webp" 
                            onChange={handleImageUpload} 
                            className="hidden" 
                          />
                        </label>
                        <button 
                          type="button" 
                          onClick={handleRemoveImage}
                          className="bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold py-1.5 px-3 rounded-lg flex items-center gap-1 transition cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          Remover
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="w-full flex flex-col items-center justify-center gap-2 py-4 border border-dashed border-neutral-800 hover:border-orange-500/50 rounded-lg cursor-pointer transition text-center group">
                      <div className="p-2.5 rounded-full bg-neutral-900 group-hover:bg-orange-500/10 text-neutral-500 group-hover:text-orange-500 transition">
                        <Upload className="w-5 h-5" />
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-xs font-bold text-white block">Escolha uma imagem</span>
                        <span className="text-[9px] text-neutral-500 block">PNG, JPG, JPEG, WEBP • Otimização automática</span>
                      </div>
                      <input 
                        type="file" 
                        accept=".png,.jpg,.jpeg,.webp" 
                        onChange={handleImageUpload} 
                        className="hidden" 
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>

            {/* Modalities sub-management */}
            <div className="space-y-2 border-t border-neutral-850 pt-4">
              <label className="text-[9px] uppercase font-black text-neutral-400 tracking-wider block">Modalidades do Campeonato</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ex: No-Gi, Kids, Juvenil"
                  value={newModality}
                  onChange={(e) => setNewModality(e.target.value)}
                  className="flex-1 bg-[#1c1c1c] text-white text-xs border border-neutral-850 focus:border-orange-500 rounded-xl py-2 px-3 outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddModality}
                  className="bg-neutral-850 hover:bg-neutral-850 border border-neutral-800 text-orange-500 text-xs font-bold py-2 px-4 rounded-xl flex items-center gap-1 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  Adicionar
                </button>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                {(editingChamp.modalidades || []).map((mod, idx) => (
                  <span key={idx} className="bg-orange-500/10 border border-orange-500/20 text-orange-400 text-[10px] font-bold py-1 px-2.5 rounded-lg flex items-center gap-1.5">
                    {mod}
                    <button type="button" onClick={() => handleRemoveModality(idx)} className="text-red-500 hover:text-red-400 shrink-0">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Authorized Categories Filters */}
            <div className="space-y-4 border-t border-neutral-850 pt-6">
              <div>
                <h5 className="text-[11px] font-black text-orange-500 uppercase tracking-wider flex items-center gap-1">
                  <span>🔒 Filtros de Categorias Autorizadas</span>
                </h5>
                <p className="text-[10px] text-neutral-400">Marque apenas as opções que estarão habilitadas para inscrição dos atletas neste campeonato.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 bg-neutral-950/60 border border-neutral-850 p-5 rounded-2xl">
                {/* Gêneros */}
                <div className="space-y-2">
                  <span className="text-[9px] uppercase font-black text-neutral-300 tracking-wider block border-b border-neutral-900 pb-1.5">Gêneros</span>
                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {['Masculino', 'Feminino'].map((gen) => {
                      const list = editingChamp.allowedGeneros || ['Masculino', 'Feminino'];
                      const checked = list.includes(gen);
                      return (
                        <label key={gen} className="flex items-center gap-2 text-xs font-bold text-neutral-400 hover:text-white transition cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const newList = checked ? list.filter(g => g !== gen) : [...list, gen];
                              setEditingChamp({ ...editingChamp, allowedGeneros: newList });
                            }}
                            className="accent-orange-500 h-3.5 w-3.5 rounded border-neutral-800 bg-[#1c1c1c] text-orange-500 focus:ring-0 cursor-pointer"
                          />
                          <span>{gen}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Faixas */}
                <div className="space-y-2">
                  <span className="text-[9px] uppercase font-black text-neutral-300 tracking-wider block border-b border-neutral-900 pb-1.5">Graduações (Faixas)</span>
                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {['Branca', 'Cinza', 'Amarela', 'Laranja', 'Verde', 'Azul', 'Roxa', 'Marrom', 'Preta'].map((faixa) => {
                      const list = editingChamp.allowedFaixas || ['Branca', 'Cinza', 'Amarela', 'Laranja', 'Verde', 'Azul', 'Roxa', 'Marrom', 'Preta'];
                      const checked = list.includes(faixa);
                      return (
                        <label key={faixa} className="flex items-center gap-2 text-xs font-bold text-neutral-400 hover:text-white transition cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const newList = checked ? list.filter(f => f !== faixa) : [...list, faixa];
                              setEditingChamp({ ...editingChamp, allowedFaixas: newList });
                            }}
                            className="accent-orange-500 h-3.5 w-3.5 rounded border-neutral-800 bg-[#1c1c1c] text-orange-500 focus:ring-0 cursor-pointer"
                          />
                          <span>{faixa}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Categorias de Idade */}
                <div className="space-y-2">
                  <span className="text-[9px] uppercase font-black text-neutral-300 tracking-wider block border-b border-neutral-900 pb-1.5">Idades</span>
                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {[
                      'Mirim (6-7 anos)',
                      'Infantil (8-9 anos)',
                      'Infanto-Juvenil (10-14 anos)',
                      'Juvenil (15-17 anos)',
                      'Adulto (18-29 anos)',
                      'Master 1 (30-35 anos)',
                      'Master 2 (Acima de 36)'
                    ].map((cat) => {
                      const list = editingChamp.allowedCategories || [
                        'Mirim (6-7 anos)',
                        'Infantil (8-9 anos)',
                        'Infanto-Juvenil (10-14 anos)',
                        'Juvenil (15-17 anos)',
                        'Adulto (18-29 anos)',
                        'Master 1 (30-35 anos)',
                        'Master 2 (Acima de 36)'
                      ];
                      const checked = list.includes(cat);
                      return (
                        <label key={cat} className="flex items-center gap-2 text-[11px] font-bold text-neutral-400 hover:text-white transition cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const newList = checked ? list.filter(c => c !== cat) : [...list, cat];
                              setEditingChamp({ ...editingChamp, allowedCategories: newList });
                            }}
                            className="accent-orange-500 h-3.5 w-3.5 rounded border-neutral-800 bg-[#1c1c1c] text-orange-500 focus:ring-0 cursor-pointer"
                          />
                          <span>{cat}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Categorias de Peso */}
                <div className="space-y-2">
                  <span className="text-[9px] uppercase font-black text-neutral-300 tracking-wider block border-b border-neutral-900 pb-1.5">Pesos</span>
                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {[
                      'Pena (-64kg)',
                      'Leve (-70kg)',
                      'Médio (-76kg)',
                      'Meio-Pesado (-82.3kg)',
                      'Pesado (-88.3kg)',
                      'Super-Pesado (-94.3kg)',
                      'Pesadíssimo (+94.3kg)',
                      'Absoluto'
                    ].map((peso) => {
                      const list = editingChamp.allowedPesos || [
                        'Pena (-64kg)',
                        'Leve (-70kg)',
                        'Médio (-76kg)',
                        'Meio-Pesado (-82.3kg)',
                        'Pesado (-88.3kg)',
                        'Super-Pesado (-94.3kg)',
                        'Pesadíssimo (+94.3kg)',
                        'Absoluto'
                      ];
                      const checked = list.includes(peso);
                      return (
                        <label key={peso} className="flex items-center gap-2 text-xs font-bold text-neutral-400 hover:text-white transition cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const newList = checked ? list.filter(p => p !== peso) : [...list, peso];
                              setEditingChamp({ ...editingChamp, allowedPesos: newList });
                            }}
                            className="accent-orange-500 h-3.5 w-3.5 rounded border-neutral-800 bg-[#1c1c1c] text-orange-500 focus:ring-0 cursor-pointer"
                          />
                          <span>{peso}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-3 justify-end pt-4 border-t border-neutral-950">
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setEditingChamp(null);
                }}
                className="bg-neutral-950 border border-neutral-850 text-neutral-300 hover:text-white font-extrabold text-xs py-3 px-6 rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs py-3 px-6 rounded-xl transition cursor-pointer shadow-md shadow-orange-500/15"
              >
                Salvar Campeonato
              </button>
            </div>
          </form>
        )
      )}

      {/* MODAL MODERNO DE CONFIRMAÇÃO DE EXCLUSÃO DE CAMPEONATO */}
      {champToDelete && (
        <div
          id="modal-excluir-campeonato-backdrop"
          className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeleting) {
              setChampToDelete(null);
            }
          }}
        >
          <div
            id="modal-excluir-campeonato-card"
            className="bg-[#141414] border border-red-500/30 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl shadow-black/80 space-y-5 text-center relative overflow-hidden animate-scale-up"
          >
            {/* Brilho Superior Suave de Alerta */}
            <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-32 bg-red-500/10 rounded-full blur-2xl pointer-events-none" />

            {/* Botão de Fechar Superior */}
            <button
              id="btn-fechar-modal-excluir"
              type="button"
              disabled={isDeleting}
              onClick={() => setChampToDelete(null)}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-850 transition disabled:opacity-50 cursor-pointer"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Ícone de Destaque */}
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-500 mx-auto flex items-center justify-center shadow-lg shadow-red-500/10">
              <Trash2 className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>

            {/* Título e Subtítulo */}
            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                Excluir Campeonato?
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed max-w-xs mx-auto">
                Esta ação é irreversível e removerá este campeonato e suas configurações do sistema.
              </p>
            </div>

            {/* Card com Detalhes do Campeonato Selecionado */}
            <div className="bg-[#0f0f0f] border border-neutral-800/90 rounded-2xl p-3.5 text-left flex items-center gap-3.5">
              {champToDelete.banner ? (
                <img
                  src={champToDelete.banner}
                  alt={champToDelete.title}
                  className="w-14 h-14 rounded-xl object-cover shrink-0 border border-neutral-800 bg-neutral-950"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-14 h-14 rounded-xl bg-neutral-950 border border-neutral-800 flex items-center justify-center shrink-0 text-neutral-600">
                  <ImageIcon className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-black text-white truncate" title={champToDelete.title}>
                  {champToDelete.title}
                </p>
                {champToDelete.subtitle && (
                  <p className="text-[10px] text-neutral-400 truncate">
                    {champToDelete.subtitle}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] text-neutral-400">
                  {champToDelete.date && (
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-orange-500 shrink-0" />
                      <span>{champToDelete.date}</span>
                    </span>
                  )}
                  {champToDelete.city && (
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-neutral-500 shrink-0" />
                      <span className="truncate">{champToDelete.city}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Alerta de Erro caso a exclusão falhe */}
            {deleteError && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-xl text-xs text-left flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span className="leading-snug">{deleteError}</span>
              </div>
            )}

            {/* Botões de Ação */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                id="btn-cancelar-exclusao-campeonato"
                type="button"
                disabled={isDeleting}
                onClick={() => setChampToDelete(null)}
                className="py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-750 text-neutral-300 hover:text-white rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                id="btn-confirmar-exclusao-campeonato"
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="py-3 px-4 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-red-600/25 active:scale-95 disabled:opacity-50"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Excluindo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Excluir</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Limite de Cota Atingido */}
      {showQuotaModal && campAdminUser && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in text-left">
          <div className="bg-[#141414] border border-orange-500/40 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5 relative overflow-hidden">
            {/* Glow de fundo */}
            <div className="absolute -top-20 -right-20 w-48 h-48 bg-orange-500/15 rounded-full blur-3xl pointer-events-none" />

            {/* Cabeçalho do Modal */}
            <div className="flex items-start justify-between gap-3 relative z-10 border-b border-neutral-850 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0 shadow-lg shadow-orange-500/10">
                  <Lock className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider leading-snug">
                    Limite de Cota Atingido
                  </h3>
                  <span className="text-[10px] font-bold text-orange-400 uppercase tracking-widest block mt-0.5">
                    Cota: {currentCount} de {limit} evento(s) utilizado(s)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuotaModal(false)}
                className="p-1.5 text-neutral-400 hover:text-white bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 rounded-xl transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Conteúdo Explicativo */}
            <div className="space-y-3.5 relative z-10 text-xs">
              <p className="text-neutral-300 leading-relaxed">
                Você já atingiu o limite máximo de campeonatos permitidos para publicação pela sua conta de organizador parceiro.
              </p>

              <div className="bg-[#0f0f0f] border border-neutral-800/90 rounded-2xl p-4 space-y-2.5">
                <div className="flex justify-between items-center text-[11px] border-b border-neutral-900 pb-2">
                  <span className="text-neutral-400">Organizador:</span>
                  <strong className="text-white font-bold">{campAdminUser.nome}</strong>
                </div>
                {campAdminUser.projetoNome && (
                  <div className="flex justify-between items-center text-[11px] border-b border-neutral-900 pb-2">
                    <span className="text-neutral-400">Equipe / Projeto:</span>
                    <strong className="text-white font-bold">{campAdminUser.projetoNome}</strong>
                  </div>
                )}
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-neutral-400">Status da Cota:</span>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30">
                    Cota Esgotada ({currentCount}/{limit})
                  </span>
                </div>
              </div>

              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-start gap-2.5 text-[11px] text-amber-200">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span className="leading-snug">
                  Para cadastrar e publicar novos eventos esportivos, solicite a ampliação de cota diretamente ao <strong>Administrador Geral do ACBJJ</strong>.
                </span>
              </div>
            </div>

            {/* Rodapé / Ação */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850 relative z-10">
              <button
                type="button"
                onClick={() => setShowQuotaModal(false)}
                className="w-full py-3 bg-orange-600 hover:bg-orange-500 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg shadow-orange-600/20 active:scale-95 text-center"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Compartilhamento do Campeonato (Painel Administrativo do Organizador / Yuri Cruz) */}
      <ModalShareCampeonato
        isOpen={!!champToShare}
        onClose={() => setChampToShare(null)}
        campeonato={champToShare}
        allChampionships={confrontoCampeonatos}
        accountKey={campAdminUser ? String(campAdminUser.id) : 'admin_geral'}
        organizerName={campAdminUser?.nome || 'Administrador Geral'}
        shareContext="admin"
        canCustomize={Boolean(
          !campAdminUser || // Administrador Geral / Yuri Cruz (autorizado para todos os campeonatos da plataforma)
          (campAdminUser && champToShare && (
            !champToShare.campeonatoAdminId ||
            String(champToShare.campeonatoAdminId) === String(campAdminUser.id)
          ))
        )}
      />
    </div>
  );
}
