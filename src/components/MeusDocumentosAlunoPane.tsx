import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  User,
  Student,
  StudentDocumentItem,
  CategoriaDocumentoAluno,
  DocumentHistoryEntry,
  OfficialContract,
  ContractAcceptanceRecord,
  CertificateItem,
  isAdultPerson
} from '../types';
import { uploadDocumentFile } from '../services/documentService';
import { getSaoPauloDateInfo } from '../utils/scheduleUtils';
import { CONTRATOS_INICIAIS, verificarAceiteDocumento } from '../data/contratosOficiais';
import { mergeOfficialContracts } from '../utils/officialDocumentRequirements';
import {
  FileText,
  Upload,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Eye,
  Download,
  Send,
  Calendar,
  AlertTriangle,
  History,
  RotateCcw,
  Search,
  Check,
  X,
  FileCheck,
  ShieldAlert,
  Info,
  RefreshCw,
  ShieldCheck,
  BookOpen,
  Printer,
} from 'lucide-react';

interface MeusDocumentosAlunoPaneProps {
  user: User;
  currentStudent: Student | null;
  studentDocuments: StudentDocumentItem[];
  contratosOficiais?: OfficialContract[];
  aceitesContratos?: ContractAcceptanceRecord[];
  certificados?: CertificateItem[];
  onRegisterAcceptance?: (record: Omit<ContractAcceptanceRecord, 'id'>) => void;
  onSaveDocument: (doc: StudentDocumentItem) => void;
  themeKey?: string;
}

const CATEGORIAS_CONFIG: { key: CategoriaDocumentoAluno; label: string; color: string }[] = [
  { key: 'atestado_medico', label: 'Saúde & Aptidão Médica', color: 'red' },
  { key: 'contrato', label: 'Contratos & Termos', color: 'purple' },
  { key: 'documento_identidade', label: 'Documentos Pessoais / RG', color: 'blue' },
  { key: 'certificado', label: 'Certificados & Graduações', color: 'amber' },
  { key: 'comprovante', label: 'Comprovantes & Residência', color: 'emerald' },
  { key: 'termo', label: 'Autorizações & Declarações', color: 'orange' },
  { key: 'outro', label: 'Outros Documentos', color: 'neutral' },
];

export default function MeusDocumentosAlunoPane({
  user,
  currentStudent,
  studentDocuments = [],
  contratosOficiais = [],
  aceitesContratos = [],
  certificados = [],
  onRegisterAcceptance,
  onSaveDocument,
  themeKey = 'orange',
}: MeusDocumentosAlunoPaneProps) {
  const [activeSubTab, setActiveSubTab] = useState<'pendentes' | 'enviados' | 'regulamentos'>('pendentes');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('todos');

  // Official Contracts state
  const [selectedContractForView, setSelectedContractForView] = useState<OfficialContract | null>(null);
  const [contractAcceptanceAgreed, setContractAcceptanceAgreed] = useState<boolean>(false);

  // Modals
  const [uploadModalDoc, setUploadModalDoc] = useState<StudentDocumentItem | null>(null);
  const [isVoluntaryUpload, setIsVoluntaryUpload] = useState<boolean>(false);
  const [showViewerModal, setShowViewerModal] = useState<StudentDocumentItem | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState<StudentDocumentItem | null>(null);
  const [uploadSuccessAlert, setUploadSuccessAlert] = useState<string | null>(null);

  // Form states for upload modal
  const [formTitulo, setFormTitulo] = useState('');
  const [formTipoDoc, setFormTipoDoc] = useState('');
  const [formCategoria, setFormCategoria] = useState<CategoriaDocumentoAluno>('atestado_medico');
  const [formDataValidade, setFormDataValidade] = useState('');
  const [formObservacoes, setFormObservacoes] = useState('');
  const [formArquivoBase64, setFormArquivoBase64] = useState('');
  const [formNomeArquivo, setFormNomeArquivo] = useState('');
  const [formTamanhoBytes, setFormTamanhoBytes] = useState(0);
  const [formFileObj, setFormFileObj] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const studentId = currentStudent?.id ?? user.id;
  const studentCpfClean = user.cpf ? user.cpf.replace(/\D/g, '') : (currentStudent?.cpf ? currentStudent.cpf.replace(/\D/g, '') : '');

  // Integração de certificados do aluno à listagem de documentos
  const myCertDocs = useMemo<StudentDocumentItem[]>(() => {
    if (!certificados || certificados.length === 0) return [];
    const targetStudentId = currentStudent?.id != null ? String(currentStudent.id) : String(user.id);
    return certificados
      .filter((c) => {
        if (String(c.alunoId) === targetStudentId || Number(c.alunoId) === Number(targetStudentId)) return true;
        if (currentStudent?.usuarioId && (String(c.alunoId) === String(currentStudent.usuarioId) || Number(c.alunoId) === Number(currentStudent.usuarioId))) return true;
        if (c.alunoNome && user.nome && c.alunoNome.trim().toLowerCase() === user.nome.trim().toLowerCase()) return true;
        return false;
      })
      .map((c) => ({
        id: `cert-${c.id}`,
        alunoId: Number(c.alunoId) || (currentStudent?.id ? Number(currentStudent.id) : 0),
        alunoNome: c.alunoNome || currentStudent?.nome || user.nome,
        alunoCpf: user.cpf || currentStudent?.cpf,
        titulo: c.nomeArquivo?.replace(/\.pdf$/i, '') || 'Certificado Oficial de Graduação',
        tipoDocumento: 'Certificado de Graduação',
        categoria: 'certificado' as CategoriaDocumentoAluno,
        status: 'aprovado' as const,
        arquivoUrl: c.storageUrl || c.arquivoPDF,
        nomeArquivo: c.nomeArquivo || 'certificado.pdf',
        tamanhoBytes: c.fileSizeBytes,
        dataUpload: c.data || '',
        hashSHA256: c.fileHash,
        criadoPor: c.enviadoPor || 'Mestre Carlos Silva',
        observacoes: `Certificado emitido e outorgado por ${c.enviadoPor || 'Administração'}`,
      }));
  }, [certificados, currentStudent, user]);

  // Isolate documents to current student + integrated certificates
  const myDocuments = useMemo(() => {
    const rawMyDocs = studentDocuments.filter((doc) => {
      if (currentStudent && (String(doc.alunoId) === String(currentStudent.id) || Number(doc.alunoId) === Number(currentStudent.id))) return true;
      if (currentStudent?.usuarioId && (String(doc.alunoId) === String(currentStudent.usuarioId) || Number(doc.alunoId) === Number(currentStudent.usuarioId))) return true;
      if (String(doc.alunoId) === String(user.id) || Number(doc.alunoId) === Number(user.id)) return true;
      if (studentCpfClean && doc.alunoCpf && doc.alunoCpf.replace(/\D/g, '') === studentCpfClean) return true;
      if (doc.alunoNome && user.nome && doc.alunoNome.trim().toLowerCase() === user.nome.trim().toLowerCase()) return true;
      return false;
    });

    const existingCertIds = new Set(
      rawMyDocs.filter((d) => d.id.startsWith('cert-') || d.categoria === 'certificado').map((d) => d.id)
    );
    const nonDupCerts = myCertDocs.filter((cd) => !existingCertIds.has(cd.id));
    return [...rawMyDocs, ...nonDupCerts];
  }, [studentDocuments, myCertDocs, currentStudent, user, studentCpfClean]);

  // Pending / Required Action items (status === 'pendente' || status === 'rejeitado')
  const pendingRequests = useMemo(() => {
    return myDocuments.filter((d) => d.status === 'pendente' || d.status === 'rejeitado');
  }, [myDocuments]);

  // In analysis / Approved / Archived items
  const sentDocuments = useMemo(() => {
    return myDocuments.filter((d) => d.status === 'em_analise' || d.status === 'aprovado' || d.status === 'vencido');
  }, [myDocuments]);

  // KPI counts
  const stats = useMemo(() => {
    const today = getSaoPauloDateInfo().dateStr;
    const pendentes = myDocuments.filter((d) => d.status === 'pendente').length;
    const emAnalise = myDocuments.filter((d) => d.status === 'em_analise').length;
    const aprovados = myDocuments.filter((d) => d.status === 'aprovado').length;
    const rejeitados = myDocuments.filter((d) => d.status === 'rejeitado').length;
    const vencidos = myDocuments.filter((d) => d.dataValidade && d.dataValidade < today).length;
    return { pendentes, emAnalise, aprovados, rejeitados, vencidos, total: myDocuments.length };
  }, [myDocuments]);

  // Effective Official Contracts
  const effectiveContratos = useMemo(() => {
    return mergeOfficialContracts(contratosOficiais);
  }, [contratosOficiais]);

  const officialContractsWithStatus = useMemo(() => {
    const isMinor = currentStudent ? !isAdultPerson(currentStudent) : !isAdultPerson(user);
    return effectiveContratos.filter((doc) => {
      if (doc.aplicabilidade === 'menores' && !isMinor) return false;
      return true;
    }).map((doc) => {
      const userAceite = verificarAceiteDocumento(
        doc.id,
        user.id,
        user.cpf || currentStudent?.cpf,
        aceitesContratos,
        doc.versao,
        doc.hashSHA256
      );
      return {
        doc,
        aceite: userAceite,
        isAssinado: Boolean(userAceite),
      };
    });
  }, [effectiveContratos, user, currentStudent, aceitesContratos]);

  const handleSignOfficialContractInPane = async (doc: OfficialContract) => {
    if (!onRegisterAcceptance) {
      alert('Função de registro de aceite não disponível.');
      return;
    }
    const cpfClean = user.cpf || currentStudent?.cpf || '';

    try {
      await onRegisterAcceptance({
        subjectUserId: user.id,
        actorUserId: user.id,
        usuarioId: user.id,
        usuarioNome: user.nome,
        usuarioCpf: cpfClean,
        documentoId: doc.id,
        documentoTitulo: doc.titulo,
        versao: doc.versao,
        hashAssinatura: doc.hashSHA256 || '',
        origem: 'area_aluno_documentos',
        termoAceito: true,
      });

      setUploadSuccessAlert(`Documento "${doc.titulo}" assinado digitalmente com sucesso!`);
      setTimeout(() => setUploadSuccessAlert(null), 4000);
      setSelectedContractForView(null);
      setContractAcceptanceAgreed(false);
    } catch (signErr: any) {
      alert(`Erro ao registrar assinatura oficial: ${signErr?.message || 'Falha na conexão com o servidor'}`);
    }
  };

  // Open modal to submit requested or rejected doc
  const handleOpenSubmitModal = (doc: StudentDocumentItem) => {
    setIsVoluntaryUpload(false);
    setUploadModalDoc(doc);
    setFormTitulo(doc.titulo);
    setFormTipoDoc(doc.tipoDocumento || doc.titulo);
    setFormCategoria(doc.categoria || 'atestado_medico');
    setFormDataValidade(doc.dataValidade || '');
    setFormObservacoes('');
    setFormArquivoBase64('');
    setFormNomeArquivo('');
    setFormTamanhoBytes(0);
    setFormFileObj(null);
    setFormError(null);
  };

  // Open modal to voluntarily upload new doc
  const handleOpenVoluntaryUploadModal = () => {
    setIsVoluntaryUpload(true);
    setUploadModalDoc(null);
    setFormTitulo('');
    setFormTipoDoc('Atestado Médico de Aptidão Física');
    setFormCategoria('atestado_medico');
    setFormDataValidade('');
    setFormObservacoes('');
    setFormArquivoBase64('');
    setFormNomeArquivo('');
    setFormTamanhoBytes(0);
    setFormFileObj(null);
    setFormError(null);
  };

  // Handle file selection with validation
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 15MB)
    if (file.size > 15 * 1024 * 1024) {
      setFormError('O arquivo selecionado é muito grande. O tamanho máximo permitido é de 15MB.');
      e.target.value = '';
      return;
    }

    // Validate extension
    const validExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !validExtensions.includes(ext)) {
      setFormError('Formato inválido. Por favor envie um arquivo em PDF, JPG, JPEG, PNG ou WEBP.');
      e.target.value = '';
      return;
    }

    setFormFileObj(file);
    setFormNomeArquivo(file.name);
    setFormTamanhoBytes(file.size);
    if (isVoluntaryUpload && !formTitulo) {
      setFormTitulo(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  // Confirm file upload / resubmission
  const handleSubmitUpload = async () => {
    if (!formFileObj && !uploadModalDoc?.arquivoUrl) {
      setFormError('Por favor, anexe o arquivo do documento (PDF ou imagem) antes de enviar.');
      return;
    }

    if (!formTitulo.trim()) {
      setFormError('Por favor, informe o título do documento.');
      return;
    }

    const nowStr = new Date().toLocaleDateString('pt-BR');
    const alunoNome = currentStudent?.nome || user.nome || 'Aluno';
    const alunoCpf = currentStudent?.cpf || user.cpf || '';

    let storageFileUrl = uploadModalDoc?.arquivoUrl || '';
    let storageHash = uploadModalDoc?.hashSHA256 || undefined;

    if (formFileObj) {
      try {
        setIsSubmitting(true);
        const uploadRes = await uploadDocumentFile(formFileObj, {
          alunoId: studentId,
          documentId: uploadModalDoc?.id,
        });
        storageFileUrl = uploadRes.storageUrl;
        storageHash = uploadRes.hashSHA256;
      } catch (uploadErr: any) {
        setIsSubmitting(false);
        setFormError(uploadErr.message || 'Erro ao enviar arquivo para o servidor. Verifique a conexão.');
        return;
      }
    }

    if (uploadModalDoc) {
      // Bound to existing request or resubmitting rejected document
      const currentVersaoNum = typeof uploadModalDoc.versao === 'number' 
        ? uploadModalDoc.versao 
        : (uploadModalDoc.versao ? parseInt(String(uploadModalDoc.versao)) || 1 : 1);
      const newVersao = currentVersaoNum + 1;

      const isReenvio = uploadModalDoc.status === 'rejeitado';
      const historyEntry: DocumentHistoryEntry = {
        id: `hist_${Date.now()}`,
        data: nowStr,
        status: 'em_analise',
        acao: isReenvio ? 'Reenviado' : 'Enviado',
        autor: alunoNome,
        nomeArquivo: formNomeArquivo || uploadModalDoc.nomeArquivo || 'documento.pdf',
        arquivoUrl: storageFileUrl,
        tamanhoBytes: formTamanhoBytes || uploadModalDoc.tamanhoBytes,
        observacoes: formObservacoes.trim() || undefined,
      };

      const updatedDoc: StudentDocumentItem = {
        ...uploadModalDoc,
        status: 'em_analise',
        arquivoUrl: storageFileUrl,
        nomeArquivo: formNomeArquivo || uploadModalDoc.nomeArquivo,
        tamanhoBytes: formTamanhoBytes || uploadModalDoc.tamanhoBytes,
        dataUpload: nowStr,
        dataValidade: formDataValidade || uploadModalDoc.dataValidade,
        observacoes: formObservacoes.trim() || uploadModalDoc.observacoes,
        motivoRejeicao: undefined, // Clear rejection reason for fresh review
        versao: newVersao,
        hashSHA256: storageHash || uploadModalDoc.hashSHA256,
        historico: [...(uploadModalDoc.historico || []), historyEntry],
      };

      onSaveDocument(updatedDoc);
      setIsSubmitting(false);
      setUploadSuccessAlert(`✅ Documento "${formTitulo}" enviado com sucesso! O status foi atualizado para "Em Análise".`);
    } else {
      // Voluntary spontaneous upload
      const newDocId = `doc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const historyEntry: DocumentHistoryEntry = {
        id: `hist_${Date.now()}`,
        data: nowStr,
        status: 'em_analise',
        acao: 'Enviado',
        autor: alunoNome,
        nomeArquivo: formNomeArquivo,
        arquivoUrl: storageFileUrl,
        tamanhoBytes: formTamanhoBytes,
        observacoes: formObservacoes.trim() || undefined,
      };

      const newDoc: StudentDocumentItem = {
        id: newDocId,
        alunoId: Number(studentId),
        alunoNome,
        alunoCpf,
        titulo: formTitulo.trim(),
        tipoDocumento: formTipoDoc.trim() || formTitulo.trim(),
        categoria: formCategoria,
        status: 'em_analise',
        arquivoUrl: storageFileUrl,
        nomeArquivo: formNomeArquivo,
        tamanhoBytes: formTamanhoBytes,
        dataUpload: nowStr,
        dataValidade: formDataValidade || undefined,
        observacoes: formObservacoes.trim() || undefined,
        criadoPor: alunoNome,
        versao: 1,
        hashSHA256: storageHash,
        historico: [historyEntry],
      };

      onSaveDocument(newDoc);
      setIsSubmitting(false);
      setUploadSuccessAlert(`✅ Documento "${formTitulo}" enviado com sucesso para análise da administração!`);
    }

    setUploadModalDoc(null);
    setIsVoluntaryUpload(false);
    setFormFileObj(null);
    setActiveSubTab('enviados');
    setTimeout(() => setUploadSuccessAlert(null), 6000);
  };

  // Helper format badge for status
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'aprovado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3.5 h-3.5" /> Aprovado
          </span>
        );
      case 'em_analise':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-500/10 text-blue-400 border border-blue-500/30">
            <Clock className="w-3.5 h-3.5 animate-pulse" /> Em Análise
          </span>
        );
      case 'rejeitado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-red-500/10 text-red-400 border border-red-500/30">
            <XCircle className="w-3.5 h-3.5" /> Rejeitado (Reenvio Necessário)
          </span>
        );
      case 'vencido':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-neutral-700/40 text-neutral-300 border border-neutral-600">
            <AlertTriangle className="w-3.5 h-3.5" /> Vencido
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/10 text-amber-400 border border-amber-500/30">
            <AlertCircle className="w-3.5 h-3.5" /> Pendente de Envio
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* HEADER BANNER */}
      <div className="bg-gradient-to-r from-[#181818] via-[#1c1815] to-[#20150f] p-6 rounded-3xl border border-orange-500/30 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center text-white shadow-lg shadow-orange-500/30 shrink-0">
              <FileText className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                  Documentação Oficial • {currentStudent?.nome || user.nome}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white mt-1">Meus Documentos & Solicitações</h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Envie atestados médicos, documentos pessoais e acompanhe o status de aprovação da academia.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              onClick={handleOpenVoluntaryUploadModal}
              className="bg-orange-500 hover:bg-orange-600 text-black font-extrabold text-xs uppercase tracking-wider py-3 px-5 rounded-xl transition flex items-center gap-2 shadow-lg shadow-orange-500/20 active:scale-95 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>+ Enviar Documento</span>
            </button>
          </div>
        </div>

        {/* STATS COUNTERS */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-6 pt-5 border-t border-neutral-800/80">
          <div className="bg-[#121212]/80 p-3 rounded-xl border border-amber-500/30">
            <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">Pendentes</span>
            <span className="text-xl font-black text-white mt-0.5 block">{stats.pendentes}</span>
          </div>

          <div className="bg-[#121212]/80 p-3 rounded-xl border border-red-500/30">
            <span className="text-[10px] font-bold text-red-400 uppercase tracking-wider block">Para Correção</span>
            <span className="text-xl font-black text-red-400 mt-0.5 block">{stats.rejeitados}</span>
          </div>

          <div className="bg-[#121212]/80 p-3 rounded-xl border border-blue-500/30">
            <span className="text-[10px] font-bold text-blue-400 uppercase tracking-wider block">Em Análise</span>
            <span className="text-xl font-black text-blue-400 mt-0.5 block">{stats.emAnalise}</span>
          </div>

          <div className="bg-[#121212]/80 p-3 rounded-xl border border-emerald-500/30">
            <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">Aprovados</span>
            <span className="text-xl font-black text-emerald-400 mt-0.5 block">{stats.aprovados}</span>
          </div>

          <div className="bg-[#121212]/80 p-3 rounded-xl border border-neutral-800 col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">Total Arquivados</span>
            <span className="text-xl font-black text-neutral-200 mt-0.5 block">{stats.total}</span>
          </div>
        </div>
      </div>

      {/* SUCCESS NOTIFICATION BANNER */}
      {uploadSuccessAlert && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 p-4 rounded-2xl flex items-center justify-between gap-3 shadow-lg animate-fade-in">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span className="text-xs font-bold">{uploadSuccessAlert}</span>
          </div>
          <button onClick={() => setUploadSuccessAlert(null)} className="text-emerald-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* URGENT ACTION ALERT BANNER IF PENDING/REJECTED ITEMS EXIST */}
      {(stats.pendentes > 0 || stats.rejeitados > 0) && (
        <div className="bg-gradient-to-r from-red-500/15 via-amber-500/10 to-orange-500/5 border border-red-500/40 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-red-500/5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
              <AlertTriangle className="w-5 h-5 animate-bounce" />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-white">
                Atenção: Você possui {stats.pendentes + stats.rejeitados} documento(s) com ação necessária
              </h4>
              <p className="text-xs text-neutral-300 mt-0.5">
                {stats.rejeitados > 0 
                  ? `${stats.rejeitados} documento(s) foram rejeitados pela comissão e precisam de correção/reenvio.`
                  : 'A administração solicitou o envio de documentos para manter sua matrícula 100% regularizada.'}
              </p>
            </div>
          </div>

          <button
            onClick={() => setActiveSubTab('pendentes')}
            className="bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider py-2.5 px-4 rounded-xl transition shrink-0 cursor-pointer shadow-md"
          >
            Ver Solicitações Pendentes
          </button>
        </div>
      )}

      {/* TABS SELECTOR */}
      <div className="flex items-center gap-2 border-b border-neutral-800 pb-3">
        <button
          onClick={() => setActiveSubTab('pendentes')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer ${
            activeSubTab === 'pendentes'
              ? 'bg-orange-500 text-black shadow-md shadow-orange-500/20'
              : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
          }`}
        >
          <AlertCircle className="w-4 h-4" />
          <span>Solicitações Pendentes</span>
          {pendingRequests.length > 0 && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
              activeSubTab === 'pendentes' ? 'bg-black text-orange-400' : 'bg-red-500 text-white'
            }`}>
              {pendingRequests.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveSubTab('enviados')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer ${
            activeSubTab === 'enviados'
              ? 'bg-orange-500 text-black shadow-md shadow-orange-500/20'
              : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
          }`}
        >
          <FileCheck className="w-4 h-4" />
          <span>Meus Documentos Enviados</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
            activeSubTab === 'enviados' ? 'bg-black text-orange-400' : 'bg-neutral-800 text-neutral-300'
          }`}>
            {sentDocuments.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('regulamentos')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer ${
            activeSubTab === 'regulamentos'
              ? 'bg-orange-500 text-black shadow-md shadow-orange-500/20'
              : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Regulamentos & Termos Oficiais</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
            activeSubTab === 'regulamentos' ? 'bg-black text-orange-400' : 'bg-neutral-800 text-neutral-300'
          }`}>
            {officialContractsWithStatus.length}
          </span>
        </button>
      </div>

      {/* SUB-TAB 1: SOLICITAÇÕES PENDENTES */}
      {activeSubTab === 'pendentes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-orange-500" />
              <span>Solicitações da Administração Aguardando Envio</span>
            </h3>
            <span className="text-xs text-neutral-400 font-medium">
              Total: {pendingRequests.length} pendente(s)
            </span>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-10 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <h4 className="text-base font-bold text-white">Tudo em dia!</h4>
              <p className="text-xs text-neutral-400 max-w-md mx-auto">
                Você não possui nenhuma solicitação de documento pendente da academia neste momento.
              </p>
              <button
                onClick={handleOpenVoluntaryUploadModal}
                className="mt-2 bg-neutral-900 hover:bg-neutral-800 text-orange-400 border border-orange-500/30 text-xs font-bold py-2.5 px-4 rounded-xl transition cursor-pointer inline-flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Enviar Outro Documento Voluntariamente</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {pendingRequests.map((doc) => {
                const catConfig = CATEGORIAS_CONFIG.find((c) => c.key === doc.categoria);
                const isRejeitado = doc.status === 'rejeitado';

                return (
                  <div
                    key={doc.id}
                    className={`bg-[#141414] rounded-2xl p-5 border transition-all shadow-md text-left ${
                      isRejeitado
                        ? 'border-red-500/50 bg-gradient-to-r from-red-500/5 to-transparent'
                        : doc.obrigatorio
                        ? 'border-orange-500/40 bg-gradient-to-r from-orange-500/5 to-transparent'
                        : 'border-neutral-800'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      {/* Left: Info */}
                      <div className="space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {renderStatusBadge(doc.status)}
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-900 border border-neutral-800 text-neutral-300">
                            {catConfig?.label || doc.categoria}
                          </span>
                          {doc.obrigatorio && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-500/15 text-red-400 border border-red-500/30">
                              ⚠️ Obrigatório
                            </span>
                          )}
                          {doc.versao && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-800 text-neutral-400">
                              Versão {doc.versao}
                            </span>
                          )}
                        </div>

                        <div>
                          <h4 className="text-base font-bold text-white">{doc.titulo}</h4>
                          <p className="text-xs text-neutral-400 mt-0.5">
                            Tipo: <strong className="text-neutral-300">{doc.tipoDocumento}</strong> • Solicitado por:{' '}
                            <strong className="text-neutral-300">{doc.solicitadoPor || doc.criadoPor || 'Administração ACBJJ'}</strong>
                          </p>
                        </div>

                        {/* Request dates & limits */}
                        <div className="flex flex-wrap items-center gap-4 text-[11px] text-neutral-400">
                          {doc.dataSolicitacao && (
                            <span>📅 Data do Pedido: <strong className="text-neutral-200">{doc.dataSolicitacao}</strong></span>
                          )}
                          {doc.dataLimite && (
                            <span className="text-amber-400 font-semibold">
                              ⏰ Prazo Limite: <strong>{doc.dataLimite}</strong>
                            </span>
                          )}
                        </div>

                        {/* Instructions from admin */}
                        {doc.instrucoes && (
                          <div className="bg-neutral-900/90 border border-neutral-800 p-3 rounded-xl text-xs text-neutral-300 flex items-start gap-2">
                            <Info className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                            <div>
                              <strong className="text-white block">Orientações da Coordenação:</strong>
                              <p className="mt-0.5">{doc.instrucoes}</p>
                            </div>
                          </div>
                        )}

                        {/* If Rejected: Show prominent reason */}
                        {isRejeitado && doc.motivoRejeicao && (
                          <div className="bg-red-950/40 border border-red-500/40 p-3.5 rounded-xl text-xs text-red-200 space-y-1">
                            <div className="flex items-center gap-1.5 font-bold text-red-400">
                              <ShieldAlert className="w-4 h-4 shrink-0" />
                              <span>Motivo da Rejeição:</span>
                            </div>
                            <p className="text-red-100 font-medium whitespace-pre-wrap pl-5">
                              "{doc.motivoRejeicao}"
                            </p>
                            <p className="text-[11px] text-red-300/80 pt-1 pl-5">
                              Favor anexar um novo arquivo corrigido e legível clicando no botão ao lado.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Right: Actions */}
                      <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-neutral-850">
                        <button
                          onClick={() => handleOpenSubmitModal(doc)}
                          className={`w-full sm:w-auto font-black text-xs uppercase tracking-wider py-3 px-6 rounded-xl transition flex items-center justify-center gap-2 shadow-lg cursor-pointer ${
                            isRejeitado
                              ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/25 active:scale-95'
                              : 'bg-orange-500 hover:bg-orange-600 text-black shadow-orange-500/25 active:scale-95'
                          }`}
                        >
                          {isRejeitado ? (
                            <>
                              <RotateCcw className="w-4 h-4" />
                              <span>Reenviar Documento Corrigido</span>
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              <span>Enviar Documento</span>
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-2">
                          {doc.historico && doc.historico.length > 0 && (
                            <button
                              onClick={() => setShowHistoryModal(doc)}
                              className="text-[11px] text-neutral-400 hover:text-white flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-neutral-900 transition"
                            >
                              <History className="w-3.5 h-3.5 text-orange-400" />
                              <span>Ver Histórico</span>
                            </button>
                          )}

                          {doc.arquivoUrl && (
                            <button
                              onClick={() => setShowViewerModal(doc)}
                              className="text-[11px] text-neutral-400 hover:text-white flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-neutral-900 transition"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-400" />
                              <span>Ver Envio Anterior</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: MEUS DOCUMENTOS ENVIADOS & ARQUIVADOS */}
      {activeSubTab === 'enviados' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="p-4 bg-[#141414] border border-neutral-800 rounded-2xl flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por título ou tipo..."
                className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full sm:w-auto bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500 cursor-pointer"
              >
                <option value="todos">Todas as Categorias</option>
                {CATEGORIAS_CONFIG.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* List of Sent Documents */}
          {sentDocuments.length === 0 ? (
            <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-12 text-center text-neutral-500 space-y-3">
              <FileText className="w-12 h-12 text-neutral-600 mx-auto" />
              <h4 className="text-base font-bold text-neutral-300">Nenhum documento enviado ainda</h4>
              <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                Quando você enviar atestados, contratos ou certificados, eles aparecerão aqui com o status de análise.
              </p>
              <button
                onClick={handleOpenVoluntaryUploadModal}
                className="bg-orange-500 hover:bg-orange-600 text-black font-extrabold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer inline-flex items-center gap-2 mt-2"
              >
                <Upload className="w-4 h-4" />
                <span>Enviar Primeiro Documento</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sentDocuments
                .filter((doc) => {
                  if (categoryFilter !== 'todos' && doc.categoria !== categoryFilter) return false;
                  if (searchTerm.trim()) {
                    const t = searchTerm.toLowerCase();
                    const pool = `${doc.titulo} ${doc.tipoDocumento} ${doc.observacoes || ''}`.toLowerCase();
                    if (!pool.includes(t)) return false;
                  }
                  return true;
                })
                .map((doc) => {
                  const catConfig = CATEGORIAS_CONFIG.find((c) => c.key === doc.categoria);
                  const isAprovado = doc.status === 'aprovado';
                  const isEmAnalise = doc.status === 'em_analise';

                  return (
                    <div
                      key={doc.id}
                      className="bg-[#141414] border border-neutral-800 hover:border-neutral-700 transition rounded-2xl p-5 flex flex-col justify-between space-y-4 shadow-md text-left"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-900 border border-neutral-800 text-neutral-300">
                            {catConfig?.label || doc.categoria}
                          </span>
                          {renderStatusBadge(doc.status)}
                        </div>

                        <div>
                          <h4 className="text-base font-bold text-white">{doc.titulo}</h4>
                          <p className="text-xs text-neutral-400">{doc.tipoDocumento}</p>
                        </div>

                        <div className="space-y-1 text-[11px] text-neutral-400 pt-1 border-t border-neutral-900">
                          <div>
                            Envio: <strong className="text-neutral-200">{doc.dataUpload}</strong>
                          </div>
                          {doc.dataValidade && (
                            <div>
                              Validade: <strong className="text-neutral-200">{doc.dataValidade}</strong>
                            </div>
                          )}
                          {isAprovado && doc.aprovadoPor && (
                            <div className="text-emerald-400 font-semibold">
                              ✓ Aprovado por: {doc.aprovadoPor} em {doc.dataAprovacao || doc.dataUpload}
                            </div>
                          )}
                          {isEmAnalise && (
                            <div className="text-blue-400 font-medium">
                              ⏳ Em análise pela coordenação técnica
                            </div>
                          )}
                        </div>

                        {doc.observacoes && (
                          <p className="text-xs text-neutral-300 bg-neutral-900/60 p-2.5 rounded-xl border border-neutral-850">
                            {doc.observacoes}
                          </p>
                        )}
                      </div>

                      {/* Footer Actions */}
                      <div className="pt-3 border-t border-neutral-900 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {doc.arquivoUrl && (
                            <button
                              onClick={() => setShowViewerModal(doc)}
                              className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-lg text-xs font-semibold border border-neutral-750 flex items-center gap-1.5 transition cursor-pointer"
                              title="Visualizar Documento"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-400" />
                              <span>Ver</span>
                            </button>
                          )}

                          {doc.arquivoUrl && (
                            <a
                              href={doc.arquivoUrl}
                              download={doc.nomeArquivo || `${doc.titulo}.pdf`}
                              className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-lg text-xs font-semibold border border-neutral-750 flex items-center gap-1.5 transition"
                              title="Baixar Arquivo"
                            >
                              <Download className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Baixar</span>
                            </a>
                          )}
                        </div>

                        {doc.historico && doc.historico.length > 0 && (
                          <button
                            onClick={() => setShowHistoryModal(doc)}
                            className="text-[11px] text-neutral-400 hover:text-white flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-neutral-900 transition cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5 text-orange-400" />
                            <span>Histórico</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: REGULAMENTOS & TERMOS OFICIAIS */}
      {activeSubTab === 'regulamentos' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#141414] p-4 rounded-2xl border border-neutral-800">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                Regulamentos Institucionais, Contratos e Políticas
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Consulte os regulamentos oficiais da academia e assine digitalmente os termos obrigatórios da sua matrícula.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span className="px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-800 font-mono text-[11px] text-neutral-300">
                Auditoria SHA-256
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {officialContractsWithStatus.map(({ doc, aceite, isAssinado }) => (
              <div
                key={doc.id}
                className={`bg-[#141414] border transition rounded-2xl p-5 flex flex-col justify-between space-y-4 shadow-md text-left ${
                  isAssinado
                    ? 'border-neutral-800 hover:border-emerald-500/40'
                    : doc.obrigatorio
                    ? 'border-amber-500/40 hover:border-amber-500/70 bg-gradient-to-b from-[#141414] to-amber-950/10'
                    : 'border-neutral-800 hover:border-orange-500/40'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-900 border border-neutral-800 text-orange-400 uppercase tracking-wider">
                      {doc.tipo || 'regulamento'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        v{doc.versao}
                      </span>
                      {isAssinado ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" /> Assinado
                        </span>
                      ) : doc.obrigatorio ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                          <AlertCircle className="w-3 h-3" /> Assinatura Requerida
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-900 text-neutral-400 border border-neutral-800">
                          Consulta
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h4 className="font-extrabold text-white text-sm leading-snug">{doc.titulo}</h4>
                    {doc.subtitulo && (
                      <p className="text-[11px] text-neutral-400 mt-0.5 font-medium line-clamp-1">{doc.subtitulo}</p>
                    )}
                    <p className="text-xs text-neutral-400 mt-2 line-clamp-3 leading-relaxed">{doc.descricao}</p>
                  </div>

                  <div className="pt-2 border-t border-neutral-850 space-y-1 text-[11px] text-neutral-400">
                    <div className="flex justify-between">
                      <span>Capítulos:</span>
                      <strong className="text-neutral-300">{doc.capitulos?.length || 0} capítulos</strong>
                    </div>
                    {isAssinado && aceite ? (
                      <div className="flex justify-between text-emerald-400">
                        <span>Assinado em:</span>
                        <strong>{aceite.dataHora}</strong>
                      </div>
                    ) : (
                      <div className="flex justify-between text-amber-400">
                        <span>Status:</span>
                        <strong>{doc.obrigatorio ? 'Pendente de Assinatura' : 'Disponível'}</strong>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-850 flex gap-2">
                  <button
                    onClick={() => setSelectedContractForView(doc)}
                    className="flex-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-750 text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                    <span>Ler Regulamento</span>
                  </button>

                  {!isAssinado && (
                    <button
                      onClick={() => {
                        setSelectedContractForView(doc);
                        setContractAcceptanceAgreed(true);
                      }}
                      className="bg-orange-500 hover:bg-orange-600 text-black font-extrabold text-xs py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-orange-500/20"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Assinar Termo</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: SUBMIT / RESUBMIT DOCUMENT */}
      {(uploadModalDoc || isVoluntaryUpload) && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#141414] border border-neutral-800 rounded-3xl shadow-2xl overflow-hidden p-6 sm:p-7 space-y-4 max-h-[92vh] overflow-y-auto animate-scale-in text-left">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Upload className="w-5 h-5 text-orange-500" />
                  {uploadModalDoc?.status === 'rejeitado'
                    ? 'Reenviar Documento Corrigido'
                    : uploadModalDoc
                    ? 'Enviar Documento Solicitado'
                    : 'Enviar Novo Documento'}
                </h3>
                {uploadModalDoc && (
                  <p className="text-[11px] text-orange-400 font-semibold mt-0.5">
                    Vinculado à solicitação oficial: "{uploadModalDoc.titulo}"
                  </p>
                )}
              </div>
              <button
                onClick={() => {
                  setUploadModalDoc(null);
                  setIsVoluntaryUpload(false);
                }}
                className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-3.5 text-xs">
              {/* If Rejected: Show previous reason reminder */}
              {uploadModalDoc?.status === 'rejeitado' && uploadModalDoc.motivoRejeicao && (
                <div className="bg-red-950/40 border border-red-500/40 p-3 rounded-xl text-xs text-red-200">
                  <strong className="text-red-400 block mb-1">Motivo apontado na rejeição anterior:</strong>
                  <p>"{uploadModalDoc.motivoRejeicao}"</p>
                </div>
              )}

              {/* Title */}
              <div>
                <label className="block text-neutral-300 font-bold mb-1">Título do Documento *</label>
                <input
                  type="text"
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  placeholder="Ex: Atestado Médico de Aptidão Física 2026"
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              {/* Category & Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-bold mb-1">Categoria *</label>
                  <select
                    value={formCategoria}
                    onChange={(e) => setFormCategoria(e.target.value as any)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2.5 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    {CATEGORIAS_CONFIG.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-neutral-300 font-bold mb-1">Tipo do Documento</label>
                  <input
                    type="text"
                    value={formTipoDoc}
                    onChange={(e) => setFormTipoDoc(e.target.value)}
                    placeholder="Ex: Atestado, RG, Contrato"
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Data de Validade */}
              <div>
                <label className="block text-neutral-300 font-bold mb-1">
                  Data de Validade <span className="text-neutral-500 font-normal">(Opcional - deixe em branco se não expirar)</span>
                </label>
                <input
                  type="date"
                  value={formDataValidade}
                  onChange={(e) => setFormDataValidade(e.target.value)}
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              {/* File Upload Zone */}
              <div>
                <label className="block text-neutral-300 font-bold mb-1">Arquivo Digital (PDF, JPG, PNG) *</label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-neutral-700 hover:border-orange-500 rounded-2xl p-6 text-center cursor-pointer bg-[#181818] hover:bg-[#1f1f1f] transition-all space-y-2"
                >
                  <Upload className="w-8 h-8 mx-auto text-orange-400" />
                  {formNomeArquivo ? (
                    <div>
                      <p className="text-white font-bold">{formNomeArquivo}</p>
                      <p className="text-[10px] text-emerald-400 font-semibold mt-0.5">
                        ✓ Arquivo carregado com sucesso ({Math.round(formTamanhoBytes / 1024)} KB)
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="text-neutral-200 font-bold">Clique aqui ou arraste o arquivo</p>
                      <p className="text-[11px] text-neutral-500">PDF, JPG, JPEG ou PNG até 8MB</p>
                    </>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,image/png,image/jpeg,image/jpg"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Observações */}
              <div>
                <label className="block text-neutral-300 font-bold mb-1">
                  Observações do Aluno <span className="text-neutral-500 font-normal">(Opcional)</span>
                </label>
                <textarea
                  rows={2}
                  value={formObservacoes}
                  onChange={(e) => setFormObservacoes(e.target.value)}
                  placeholder="Ex: Atestado emitido pelo Dr. Carlos com validade de 12 meses..."
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl p-3 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-850">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setUploadModalDoc(null);
                  setIsVoluntaryUpload(false);
                  setFormFileObj(null);
                }}
                className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmitUpload}
                className="px-6 py-2.5 bg-orange-500 hover:bg-orange-600 text-black font-extrabold rounded-xl text-xs shadow-lg shadow-orange-500/20 active:scale-95 transition flex items-center gap-2 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Enviando Arquivo...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Confirmar e Enviar para Análise</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: VIEW DOCUMENT PREVIEW */}
      {showViewerModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-[#141414] border border-neutral-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-[#181818]">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-orange-400" />
                  {showViewerModal.titulo}
                </h3>
                <p className="text-[11px] text-neutral-400">
                  Enviado em {showViewerModal.dataUpload} • Status: {showViewerModal.status.toUpperCase()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {showViewerModal.arquivoUrl && (
                  <a
                    href={showViewerModal.arquivoUrl}
                    download={showViewerModal.nomeArquivo || `${showViewerModal.titulo}.pdf`}
                    className="px-3 py-1.5 bg-neutral-900 border border-neutral-750 hover:text-white text-neutral-300 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Baixar
                  </a>
                )}
                <button
                  onClick={() => setShowViewerModal(null)}
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 p-4 bg-neutral-950 flex items-center justify-center overflow-auto min-h-[400px]">
              {showViewerModal.arquivoUrl?.startsWith('data:application/pdf') || showViewerModal.nomeArquivo?.toLowerCase().endsWith('.pdf') || showViewerModal.categoria === 'certificado' || showViewerModal.arquivoUrl?.includes('.pdf') ? (
                <iframe
                  src={showViewerModal.arquivoUrl}
                  title={showViewerModal.titulo}
                  className="w-full h-[65vh] rounded-xl border border-neutral-800 bg-white"
                />
              ) : showViewerModal.arquivoUrl ? (
                <img
                  src={showViewerModal.arquivoUrl}
                  alt={showViewerModal.titulo}
                  className="max-h-[65vh] max-w-full object-contain rounded-xl border border-neutral-800 shadow-2xl"
                />
              ) : (
                <div className="text-center text-neutral-500 py-12 space-y-2">
                  <FileText className="w-12 h-12 mx-auto text-neutral-600" />
                  <p className="text-sm">Arquivo não disponível para pré-visualização direta.</p>
                </div>
              )}
            </div>

            <div className="p-3 bg-[#181818] border-t border-neutral-800 text-xs flex items-center justify-between text-neutral-400">
              <div className="flex items-center gap-3">
                <span>Status: <strong className="text-white">{showViewerModal.status.toUpperCase()}</strong></span>
                {showViewerModal.dataValidade && (
                  <span>Validade: <strong className="text-white">{showViewerModal.dataValidade}</strong></span>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: DOCUMENT HISTORY & TIMELINE */}
      {showHistoryModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#141414] border border-neutral-800 rounded-3xl shadow-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <History className="w-5 h-5 text-orange-500" />
                Histórico do Documento
              </h3>
              <button
                onClick={() => setShowHistoryModal(null)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-neutral-300">
              Registro cronológico de solicitações, envios e análises para <strong className="text-white">"{showHistoryModal.titulo}"</strong>:
            </p>

            <div className="space-y-3 pt-2">
              {showHistoryModal.historico && showHistoryModal.historico.length > 0 ? (
                showHistoryModal.historico.map((entry, idx) => (
                  <div
                    key={entry.id || idx}
                    className="p-3.5 rounded-xl bg-[#1a1a1a] border border-neutral-800 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-white flex items-center gap-1.5">
                        {entry.acao === 'Aprovado' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                        {entry.acao === 'Rejeitado' && <XCircle className="w-4 h-4 text-red-400" />}
                        {entry.acao === 'Enviado' && <Upload className="w-4 h-4 text-blue-400" />}
                        {entry.acao === 'Reenviado' && <RotateCcw className="w-4 h-4 text-orange-400" />}
                        {entry.acao === 'Solicitado' && <AlertCircle className="w-4 h-4 text-amber-400" />}
                        {entry.acao}
                      </span>
                      <span className="text-[10px] text-neutral-400 font-mono">📅 {entry.data}</span>
                    </div>

                    <div className="text-[11px] text-neutral-400">
                      Por: <strong className="text-neutral-300">{entry.autor || 'Sistema'}</strong>
                      {entry.nomeArquivo && (
                        <span> • Arquivo: <strong className="text-neutral-300">{entry.nomeArquivo}</strong></span>
                      )}
                    </div>

                    {entry.motivoRejeicao && (
                      <p className="text-red-400 text-[11px] bg-red-500/10 p-2 rounded border border-red-500/20">
                        Motivo da Rejeição: "{entry.motivoRejeicao}"
                      </p>
                    )}

                    {entry.observacoes && (
                      <p className="text-neutral-300 text-[11px] bg-neutral-900 p-2 rounded">
                        {entry.observacoes}
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-center py-6 text-neutral-500 text-xs">
                  Nenhum registro detalhado de histórico gravado.
                </div>
              )}
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setShowHistoryModal(null)}
                className="px-4 py-2 bg-neutral-900 text-neutral-300 hover:text-white rounded-xl text-xs font-bold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Leitura e Assinatura de Regulamento Oficial */}
      {selectedContractForView && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-4xl bg-[#141414] border border-neutral-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-left animate-scale-in">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-neutral-800 flex items-center justify-between bg-[#181818] gap-4">
              <div className="space-y-0.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-500">
                  {selectedContractForView.cabecalhoInstitucional || 'ARENA DO COMPETIDOR — REGULAMENTO OFICIAL'}
                </span>
                <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                  {selectedContractForView.titulo}
                </h3>
                <div className="flex items-center gap-2 text-[11px] text-neutral-400 flex-wrap">
                  <span>Versão {selectedContractForView.versao}</span>
                  <span>•</span>
                  <span>Atualizado: {selectedContractForView.dataAtualizacao}</span>
                  <span>•</span>
                  <span>{selectedContractForView.responsavelNome}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-neutral-900 border border-neutral-750 hover:text-white text-neutral-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  title="Imprimir ou Salvar em PDF"
                >
                  <Printer className="w-3.5 h-3.5 text-orange-400" />
                  <span className="hidden sm:inline">Imprimir</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedContractForView(null);
                    setContractAcceptanceAgreed(false);
                  }}
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Document Content */}
            <div className="flex-1 p-5 sm:p-8 bg-[#0f0f0f] overflow-y-auto space-y-6 text-neutral-200">
              {/* Ementa */}
              <div className="p-4 rounded-2xl bg-[#141414] border border-neutral-800 text-xs text-neutral-300 leading-relaxed italic">
                <strong className="text-white block not-italic mb-1 font-bold">EMENTA / OBJETO DO DOCUMENTO:</strong>
                {selectedContractForView.descricao}
              </div>

              {/* Capítulos */}
              <div className="space-y-6">
                {selectedContractForView.capitulos?.map((cap) => (
                  <div key={cap.id} className="p-5 rounded-2xl bg-[#141414] border border-neutral-850 space-y-3">
                    <div>
                      <span className="text-[10px] font-black uppercase text-orange-400 tracking-wider">
                        {cap.titulo}
                      </span>
                      {cap.subtitulo && (
                        <h4 className="text-sm font-bold text-white mt-0.5">
                          {cap.subtitulo}
                        </h4>
                      )}
                    </div>
                    <div className="text-xs text-neutral-300 leading-relaxed whitespace-pre-wrap font-sans">
                      {cap.conteudo}
                    </div>
                  </div>
                ))}
              </div>

              {/* Histórico de Versões */}
              {selectedContractForView.historicoVersoes && selectedContractForView.historicoVersoes.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#141414] border border-neutral-850 space-y-2 text-xs">
                  <span className="text-[10px] font-black uppercase text-neutral-400 tracking-wider block">
                    Histórico de Revisões e Controle de Versão
                  </span>
                  <div className="space-y-1.5">
                    {selectedContractForView.historicoVersoes.map((hist, idx) => (
                      <div key={idx} className="flex justify-between items-center text-[11px] text-neutral-400 border-b border-neutral-900 pb-1">
                        <span>v{hist.versao} — {hist.descricaoAlteracoes || 'Revisão oficial'}</span>
                        <span className="font-mono text-[10px] text-neutral-500">{hist.data}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Rodapé e Carimbo Criptográfico */}
              <div className="p-4 rounded-2xl bg-[#141414] border border-neutral-850 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-neutral-400">
                <div className="space-y-0.5">
                  <span className="font-bold text-neutral-300 block">
                    {selectedContractForView.rodapeInstitucional || 'Documento Oficial Auditado e Registrado.'}
                  </span>
                  <span className="text-[10px] text-neutral-500 font-mono block">
                    Hash SHA-256: {selectedContractForView.hashSHA256 || 'Calculando hash...'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-bold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Autenticação Oficial</span>
                </div>
              </div>
            </div>

            {/* Footer with Electronic Signing */}
            <div className="p-4 sm:p-5 bg-[#181818] border-t border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {verificarAceiteDocumento(
                selectedContractForView.id,
                user.id,
                user.cpf || currentStudent?.cpf,
                aceitesContratos,
                selectedContractForView.versao,
                selectedContractForView.hashSHA256
              ) ? (
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Você já assinou digitalmente este documento.</span>
                </div>
              ) : (
                <>
                  <label className="flex items-start gap-2.5 cursor-pointer max-w-lg">
                    <input
                      type="checkbox"
                      checked={contractAcceptanceAgreed}
                      onChange={(e) => setContractAcceptanceAgreed(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
                    />
                    <span className="text-xs text-neutral-300 leading-snug">
                      Declaro que li, compreendi e concordo integralmente com todas as cláusulas e condições deste regulamento oficial.
                    </span>
                  </label>

                  <button
                    disabled={!contractAcceptanceAgreed}
                    onClick={() => handleSignOfficialContractInPane(selectedContractForView)}
                    className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-black font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-md shadow-orange-500/20 shrink-0"
                  >
                    Confirmar Assinatura Digital
                  </button>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
