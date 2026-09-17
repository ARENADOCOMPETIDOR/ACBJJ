import React, { useState, useMemo } from 'react';
import {
  History,
  Search,
  Filter,
  Calendar,
  Clock,
  User,
  Users,
  CheckCircle2,
  PhoneCall,
  Bell,
  Megaphone,
  Download,
  Eye,
  Tag,
  Shield,
} from 'lucide-react';
import { Notification, RenewalRecord, RegistroRetencao, Student, NewsItem } from '../../types';

interface HistoricoTabProps {
  notificacoes: Notification[];
  registrosRenovacao?: RenewalRecord[];
  registrosRetencao?: RegistroRetencao[];
  alunos: Student[];
  noticias?: NewsItem[];
}

export const HistoricoTab: React.FC<HistoricoTabProps> = ({
  notificacoes,
  registrosRenovacao = [],
  registrosRetencao = [],
  alunos,
  noticias = [],
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState<string>('todos');
  const [periodFilter, setPeriodFilter] = useState<'todos' | '7d' | '30d'>('todos');

  // Unified communication log entries
  const allLogs = useMemo(() => {
    const logs: Array<{
      id: string;
      data: string;
      hora?: string;
      titulo: string;
      detalhes: string;
      destinatario: string;
      autor: string;
      canal: 'app' | 'whatsapp' | 'campanha' | 'retencao' | 'renovacao' | 'noticia';
      status: string;
    }> = [];

    // News Items
    (noticias || []).forEach((news) => {
      logs.push({
        id: `news-${news.id}`,
        data: news.data || '',
        hora: '',
        titulo: `Notícia / Mural: ${news.titulo}`,
        detalhes: news.conteudo,
        destinatario: 'Todos os Alunos & Professores',
        autor: news.autor || 'Administrador',
        canal: 'noticia',
        status: 'Publicada',
      });
    });

    // Notifications
    (notificacoes || []).forEach((n) => {
      logs.push({
        id: n.id || `notif-${Math.random()}`,
        data: n.data || '',
        hora: n.hora || '',
        titulo: n.titulo || 'Notificação',
        detalhes: n.texto || '',
        destinatario: n.para || 'Todos',
        autor: n.autorNome || n.de || 'Sistema',
        canal: n.tipo === 'whatsapp' ? 'whatsapp' : n.tipo === 'campanha' ? 'campanha' : 'app',
        status: n.status || 'Enviada',
      });
    });

    // Retention interaction logs
    (registrosRetencao || []).forEach((r: any) => {
      (r?.historicoAcoes || []).forEach((act: any) => {
        const dataHoraStr = act?.dataHora || r?.data || r?.dataAlerta || '';
        const parts = dataHoraStr.split(' ');
        logs.push({
          id: act?.id || `act-${Math.random()}`,
          data: parts[0] || r?.data || r?.dataAlerta || '',
          hora: parts[1] || '',
          titulo: `Ação de Retenção: ${r?.alunoNome || 'Atleta'}`,
          detalhes: act?.observacao || act?.descricao || r?.motivo || 'Contato realizado',
          destinatario: r?.alunoNome || 'Atleta',
          autor: act?.responsavel || r?.responsavel || 'Administrador',
          canal: 'retencao',
          status: 'Executada',
        });
      });
    });

    // Renewal interaction logs
    (registrosRenovacao || []).forEach((rn) => {
      (rn?.historicoAcoes || []).forEach((act: any) => {
        logs.push({
          id: act?.id || `rn-${Math.random()}`,
          data: act?.data || rn?.dataVencimento || '',
          hora: '',
          titulo: `Renovação: ${rn?.alunoNome || 'Atleta'}`,
          detalhes: act?.descricao || act?.observacao || rn?.status || 'Renovação registrada',
          destinatario: rn?.alunoNome || 'Atleta',
          autor: act?.responsavel || 'Administrador',
          canal: 'renovacao',
          status: 'Executada',
        });
      });
    });

    // Sort descending by date
    return logs.sort((a, b) => ((b.data || '') + (b.hora || '')).localeCompare((a.data || '') + (a.hora || '')));
  }, [notificacoes, registrosRetencao, registrosRenovacao]);

  // Filtered logs
  const filteredLogs = useMemo(() => {
    return allLogs.filter((log) => {
      if (channelFilter !== 'todos' && log.canal !== channelFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const tMatch = log.titulo.toLowerCase().includes(q);
        const dMatch = log.detalhes.toLowerCase().includes(q);
        const destMatch = log.destinatario.toLowerCase().includes(q);
        const aMatch = log.autor.toLowerCase().includes(q);
        if (!tMatch && !dMatch && !destMatch && !aMatch) return false;
      }
      return true;
    });
  }, [allLogs, channelFilter, searchQuery]);

  // Export CSV
  const handleExportCSV = () => {
    const headers = ['Data', 'Hora', 'Canal', 'Titulo', 'Destinatario', 'Autor', 'Status', 'Detalhes'];
    const rows = filteredLogs.map((l) => [
      `"${l.data}"`,
      `"${l.hora || ''}"`,
      `"${l.canal}"`,
      `"${l.titulo.replace(/"/g, '""')}"`,
      `"${l.destinatario.replace(/"/g, '""')}"`,
      `"${l.autor.replace(/"/g, '""')}"`,
      `"${l.status}"`,
      `"${l.detalhes.replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `historico-comunicacao-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getCanalBadge = (canal: string) => {
    switch (canal) {
      case 'whatsapp':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
            <PhoneCall className="w-3 h-3" /> WhatsApp
          </span>
        );
      case 'campanha':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center gap-1">
            <Megaphone className="w-3 h-3" /> Campanha
          </span>
        );
      case 'retencao':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30 flex items-center gap-1">
            <Shield className="w-3 h-3" /> Retenção
          </span>
        );
      case 'renovacao':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center gap-1">
            <Calendar className="w-3 h-3" /> Renovação
          </span>
        );
      case 'noticia':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center gap-1">
            <Megaphone className="w-3 h-3" /> Notícia / Mural
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30 flex items-center gap-1">
            <Bell className="w-3 h-3" /> App
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* 1. HEADER & EXPORT */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-neutral-300" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Histórico & Trilha de Auditoria de Comunicações
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Registro cronológico consolidado de todas as mensagens, disparos e interações com atletas.
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-xs rounded-xl border border-neutral-700 transition cursor-pointer flex items-center gap-2"
        >
          <Download className="w-4 h-4 text-orange-400" /> Exportar Relatório CSV
        </button>
      </div>

      {/* 2. FILTERS */}
      <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Buscar por atleta, assunto ou conteúdo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 pl-9 pr-3 focus:border-orange-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
          >
            <option value="todos">Todos os Canais</option>
            <option value="noticia">📰 Notícias / Mural</option>
            <option value="app">Notificações App</option>
            <option value="whatsapp">WhatsApp Direct</option>
            <option value="campanha">Campanhas</option>
            <option value="retencao">Ações de Retenção</option>
            <option value="renovacao">Ações de Renovação</option>
          </select>
        </div>
      </div>

      {/* 3. LOG TABLE */}
      <div className="bg-[#141414] rounded-2xl border border-neutral-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0c0c0c] text-neutral-400 uppercase tracking-wider text-[10px] border-b border-neutral-800">
              <tr>
                <th className="py-3 px-4">Data / Hora</th>
                <th className="py-3 px-4">Canal</th>
                <th className="py-3 px-4">Título / Ação</th>
                <th className="py-3 px-4">Destinatário</th>
                <th className="py-3 px-4">Responsável</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-900">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-neutral-500">
                    Nenhum registro de comunicação encontrado.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-neutral-900/40 transition">
                    <td className="py-3 px-4 text-neutral-300 font-mono text-[11px] whitespace-nowrap">
                      {l.data} {l.hora && <span className="text-neutral-500">às {l.hora}</span>}
                    </td>
                    <td className="py-3 px-4">{getCanalBadge(l.canal)}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-white max-w-xs truncate">{l.titulo}</div>
                      <div className="text-[11px] text-neutral-400 max-w-md truncate mt-0.5">{l.detalhes}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-white whitespace-nowrap">{l.destinatario}</td>
                    <td className="py-3 px-4 text-neutral-400 whitespace-nowrap">{l.autor}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        {l.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
