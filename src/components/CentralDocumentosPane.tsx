import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  Upload,
  Download,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Search,
  Filter,
  Plus,
  Trash2,
  FileCheck,
  ShieldCheck,
  Calendar,
  User,
  X,
  FileSpreadsheet,
  Layers,
  Send,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Shield,
  FileCode,
  Check,
  BookOpen,
  Printer,
  Sparkles,
  ChevronRight,
  Award,
  Bookmark
} from 'lucide-react';
import {
  User as UserType,
  Student,
  StudentDocumentItem,
  CategoriaDocumentoAluno,
  StatusDocumentoAluno,
  OfficialContract,
  ContractAcceptanceRecord,
  CertificateItem
} from '../types';
import { uploadDocumentFile } from '../services/documentService';
import { getSaoPauloDateInfo } from '../utils/scheduleUtils';
import { CONTRATOS_INICIAIS, verificarAceiteDocumento } from '../data/contratosOficiais';
import { mergeOfficialContracts } from '../utils/officialDocumentRequirements';

interface CentralDocumentosPaneProps {
  currentUser: UserType;
  alunos?: Student[];
  documents: StudentDocumentItem[];
  contratosOficiais?: OfficialContract[];
  aceitesContratos?: ContractAcceptanceRecord[];
  certificados?: CertificateItem[];
  onSaveDocument: (doc: StudentDocumentItem) => void;
  onDeleteDocument?: (docId: string) => void;
  onApproveDocument?: (docId: string, aprovadoPor: string) => void;
  onRejectDocument?: (docId: string, motivo: string) => void;
  onRequestDocument?: (alunoId: number, tipoDoc: string, categoria: CategoriaDocumentoAluno, obrigatorio: boolean, instrucoes?: string, dataLimite?: string) => void;
  onRegisterAcceptance?: (record: Omit<ContractAcceptanceRecord, 'id'>) => void;
  themeKey?: string;
}

const CATEGORIAS_CONFIG: { key: CategoriaDocumentoAluno; label: string; icon: string; color: string }[] = [
  { key: 'atestado_medico', label: 'Saúde & Aptidão', icon: 'heart', color: 'red' },
  { key: 'contrato', label: 'Contratos & Termos', icon: 'file-text', color: 'purple' },
  { key: 'documento_identidade', label: 'Documentos Pessoais', icon: 'id-card', color: 'blue' },
  { key: 'certificado', label: 'Certificados & Faixas', icon: 'award', color: 'amber' },
  { key: 'comprovante', label: 'Comprovantes', icon: 'check-square', color: 'emerald' },
  { key: 'termo', label: 'Autorizações', icon: 'shield', color: 'orange' },
  { key: 'outro', label: 'Outros Documentos', icon: 'folder', color: 'neutral' },
];

export default function CentralDocumentosPane({
  currentUser,
  alunos = [],
  documents = [],
  contratosOficiais = [],
  aceitesContratos = [],
  certificados = [],
  onSaveDocument,
  onDeleteDocument = () => {},
  onApproveDocument,
  onRejectDocument,
  onRequestDocument,
  onRegisterAcceptance,
  themeKey = 'orange',
}: CentralDocumentosPaneProps) {
  const isAdmin = currentUser.tipo === 'admin';
  const isProfessor = currentUser.tipo === 'professor' || currentUser.tipo === 'instrutor';
  const isStaff = isAdmin || isProfessor;
  const currentStudent = !isStaff
    ? alunos.find((a) => a.usuarioId === currentUser.id || a.email === currentUser.email || a.cpf === currentUser.cpf || a.id === currentUser.id)
    : null;

  // Primary Section Tab: Alunos Docs vs Regulamentos Oficiais
  const [centralSection, setCentralSection] = useState<'documentos_alunos' | 'regulamentos_oficiais'>('documentos_alunos');

  // Official Contracts Filters & Modals
  const [regSearch, setRegSearch] = useState('');
  const [regCategory, setRegCategory] = useState<string>('todas');
  const [regContext, setRegContext] = useState<string>('todos');
  const [regTipo, setRegTipo] = useState<string>('todos');
  const [selectedContractForView, setSelectedContractForView] = useState<OfficialContract | null>(null);
  const [contractAcceptanceAgreed, setContractAcceptanceAgreed] = useState(false);

  // View Filter states
  const [selectedStudentFilter, setSelectedStudentFilter] = useState<string>(
    isStaff ? 'todos' : String(currentStudent?.id || currentUser.id)
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('todos');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [validityFilter, setValidityFilter] = useState<string>('todos');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modals
  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [showRequestModal, setShowRequestModal] = useState<boolean>(false);
  const [showViewerModal, setShowViewerModal] = useState<StudentDocumentItem | null>(null);
  const [showRejectModal, setShowRejectModal] = useState<StudentDocumentItem | null>(null);
  const [docToDelete, setDocToDelete] = useState<StudentDocumentItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Form states for upload
  const [uploadAlunoId, setUploadAlunoId] = useState<number>(
    !isStaff ? Number(currentUser.id) : (alunos[0]?.id || 0)
  );
  const [uploadTitulo, setUploadTitulo] = useState<string>('');
  const [uploadTipoDoc, setUploadTipoDoc] = useState<string>('Atestado Médico de Aptidão Física');
  const [uploadCategoria, setUploadCategoria] = useState<CategoriaDocumentoAluno>('atestado_medico');
  const [uploadDataValidade, setUploadDataValidade] = useState<string>('');
  const [uploadObservacoes, setUploadObservacoes] = useState<string>('');
  const [uploadArquivoBase64, setUploadArquivoBase64] = useState<string>('');
  const [uploadNomeArquivo, setUploadNomeArquivo] = useState<string>('');
  const [uploadTamanhoBytes, setUploadTamanhoBytes] = useState<number>(0);
  const [uploadFileObj, setUploadFileObj] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isObrigatorio, setIsObrigatorio] = useState<boolean>(false);

  // Form states for request
  const [reqAlunoId, setReqAlunoId] = useState<number>(alunos[0]?.id || 0);
  const [reqTipoDoc, setReqTipoDoc] = useState<string>('Atestado Médico de Aptidão Física Atualizado');
  const [reqCategoria, setReqCategoria] = useState<CategoriaDocumentoAluno>('atestado_medico');
  const [reqObrigatorio, setReqObrigatorio] = useState<boolean>(true);
  const [reqInstrucoes, setReqInstrucoes] = useState<string>('');
  const [reqDataLimite, setReqDataLimite] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Integração unificada de Certificados oficiais à Central de Documentos como categoria 'certificado'
  const certDocs = useMemo<StudentDocumentItem[]>(() => {
    return (certificados || []).map((c) => {
      const student = alunos.find(
        (a) => Number(a.id) === Number(c.alunoId) || String(a.id) === String(c.alunoId)
      );
      const fileRef = c.storageUrl || c.arquivoPDF || '';
      return {
        id: `cert-${c.id}`,
        alunoId: Number(c.alunoId) || (student ? Number(student.id) : 0),
        alunoNome: c.alunoNome || student?.nome || 'Aluno',
        alunoCpf: student?.cpf,
        titulo: c.nomeArquivo?.replace(/\.pdf$/i, '') || 'Certificado Oficial de Graduação',
        tipoDocumento: 'Certificado de Graduação',
        categoria: 'certificado' as CategoriaDocumentoAluno,
        status: 'aprovado' as StatusDocumentoAluno,
        arquivoUrl: fileRef,
        nomeArquivo: c.nomeArquivo || 'certificado.pdf',
        tamanhoBytes: c.fileSizeBytes,
        dataUpload: c.data || '',
        hashSHA256: c.fileHash,
        criadoPor: c.enviadoPor || 'Mestre Carlos Silva',
        observacoes: `Certificado emitido e outorgado por ${c.enviadoPor || 'Administração'}`,
      };
    });
  }, [certificados, alunos]);

  // Lista consolidada de documentos (sem duplicar instâncias existentes)
  const allDocuments = useMemo<StudentDocumentItem[]>(() => {
    const existingCertIds = new Set(
      documents.filter((d) => d.id.startsWith('cert-') || d.categoria === 'certificado').map((d) => d.id)
    );
    const nonDuplicateCertDocs = certDocs.filter((cd) => !existingCertIds.has(cd.id));
    return [...documents, ...nonDuplicateCertDocs];
  }, [documents, certDocs]);

  // Filtered documents list
  const filteredDocuments = useMemo(() => {
    return allDocuments.filter((doc) => {
      // User permission filter
      if (!isStaff) {
        const matchesStudent = 
          (currentStudent && (String(doc.alunoId) === String(currentStudent.id) || Number(doc.alunoId) === Number(currentStudent.id))) ||
          (currentStudent?.usuarioId && (String(doc.alunoId) === String(currentStudent.usuarioId) || Number(doc.alunoId) === Number(currentStudent.usuarioId))) ||
          (String(doc.alunoId) === String(currentUser.id) || Number(doc.alunoId) === Number(currentUser.id)) ||
          (currentUser.uid && String(doc.alunoId) === String(currentUser.uid)) ||
          (doc.alunoCpf && currentUser.cpf && doc.alunoCpf.replace(/\D/g, '') === currentUser.cpf.replace(/\D/g, '')) ||
          (doc.alunoNome && currentUser.nome && doc.alunoNome.trim().toLowerCase() === currentUser.nome.trim().toLowerCase());
        if (!matchesStudent) return false;
      } else {
        if (selectedStudentFilter !== 'todos' && String(doc.alunoId) !== selectedStudentFilter) {
          return false;
        }
      }

      // Category filter
      if (categoryFilter !== 'todos' && doc.categoria !== categoryFilter) {
        return false;
      }

      // Status filter
      if (statusFilter !== 'todos' && doc.status !== statusFilter) {
        return false;
      }

      // Validity filter
      if (validityFilter !== 'todos') {
        const today = getSaoPauloDateInfo().dateStr;
        if (validityFilter === 'vencido') {
          if (!doc.dataValidade || doc.dataValidade >= today) return false;
        } else if (validityFilter === 'a_vencer') {
          if (!doc.dataValidade) return false;
          const diffDays = Math.ceil((new Date(doc.dataValidade).getTime() - new Date(today).getTime()) / (1000 * 3600 * 24));
          if (diffDays < 0 || diffDays > 30) return false;
        } else if (validityFilter === 'valido') {
          if (doc.dataValidade && doc.dataValidade < today) return false;
        }
      }

      // Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const searchPool = `${doc.titulo} ${doc.tipoDocumento} ${doc.alunoNome} ${doc.alunoCpf || ''} ${doc.observacoes || ''}`.toLowerCase();
        if (!searchPool.includes(term)) return false;
      }

      return true;
    });
  }, [allDocuments, isStaff, currentUser, selectedStudentFilter, categoryFilter, statusFilter, validityFilter, searchTerm]);

  // Statistics KPI
  const stats = useMemo(() => {
    const relevantDocs = isStaff
      ? allDocuments
      : allDocuments.filter((d) => {
          return (currentStudent && Number(d.alunoId) === Number(currentStudent.id)) ||
            Number(d.alunoId) === Number(currentUser.id) ||
            (d.alunoCpf && currentUser.cpf && d.alunoCpf === currentUser.cpf) ||
            (d.alunoNome && currentUser.nome && d.alunoNome.toLowerCase() === currentUser.nome.toLowerCase());
        });

    const total = relevantDocs.length;
    const aprovados = relevantDocs.filter((d) => d.status === 'aprovado').length;
    const pendentes = relevantDocs.filter((d) => d.status === 'pendente' || d.status === 'em_analise').length;
    const rejeitados = relevantDocs.filter((d) => d.status === 'rejeitado').length;

    const today = getSaoPauloDateInfo().dateStr;
    const vencidos = relevantDocs.filter((d) => d.dataValidade && d.dataValidade < today).length;

    return { total, aprovados, pendentes, rejeitados, vencidos };
  }, [allDocuments, isStaff, currentUser]);

  // Official Contracts list & filtering
  const effectiveContratos: OfficialContract[] = useMemo(() => {
    return mergeOfficialContracts(contratosOficiais);
  }, [contratosOficiais]);

  const filteredOfficialContracts = useMemo(() => {
    return effectiveContratos.filter((doc) => {
      if (regCategory !== 'todas' && doc.categoria !== regCategory) return false;
      if (regContext !== 'todos' && doc.contextoAplicacao !== regContext && doc.contextoAplicacao !== 'geral') return false;
      if (regTipo !== 'todos' && doc.tipo !== regTipo) return false;
      if (regSearch.trim()) {
        const q = regSearch.toLowerCase();
        const inTitle = doc.titulo.toLowerCase().includes(q);
        const inDesc = doc.descricao?.toLowerCase().includes(q);
        const inSub = doc.subtitulo?.toLowerCase().includes(q);
        const inChap = doc.capitulos?.some((c) => c.titulo.toLowerCase().includes(q) || c.conteudo.toLowerCase().includes(q));
        if (!inTitle && !inDesc && !inSub && !inChap) return false;
      }
      return true;
    }).sort((a, b) => (a.ordemApresentacao || 99) - (b.ordemApresentacao || 99));
  }, [effectiveContratos, regCategory, regContext, regTipo, regSearch]);

  const handleSignOfficialContractInPane = async (doc: OfficialContract) => {
    if (!onRegisterAcceptance) {
      alert('Função de aceite não disponível nesta sessão.');
      return;
    }
    const cpfClean = currentUser.cpf || currentStudent?.cpf || '';

    try {
      await onRegisterAcceptance({
        subjectUserId: currentUser.id,
        actorUserId: currentUser.id,
        usuarioId: currentUser.id,
        usuarioNome: currentUser.nome,
        usuarioCpf: cpfClean,
        documentoId: doc.id,
        documentoTitulo: doc.titulo,
        versao: doc.versao,
        hashAssinatura: doc.hashSHA256 || '',
        origem: 'central_documentos',
        termoAceito: true,
      });

      setSuccessToast(`Documento "${doc.titulo}" assinado digitalmente com sucesso!`);
      setTimeout(() => setSuccessToast(null), 4000);
      setSelectedContractForView(null);
      setContractAcceptanceAgreed(false);
    } catch (signErr: any) {
      alert(`Erro ao registrar assinatura oficial: ${signErr?.message || 'Falha na conexão com o servidor'}`);
    }
  };

  // Handle File Input Selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      setUploadError('O arquivo selecionado é muito grande. O limite máximo é de 15MB.');
      e.target.value = '';
      return;
    }

    setUploadFileObj(file);
    setUploadNomeArquivo(file.name);
    setUploadTamanhoBytes(file.size);
    if (!uploadTitulo) {
      setUploadTitulo(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  // Submit new document upload
  const handleSaveNewDocument = async () => {
    setUploadError(null);
    if (!uploadTitulo.trim()) {
      setUploadError('Por favor, informe o título do documento.');
      return;
    }

    const selectedAluno = alunos.find((a) => Number(a.id) === Number(uploadAlunoId));
    const alunoNome = !isStaff ? (currentUser.nome || 'Aluno') : (selectedAluno?.nome || 'Aluno');
    const alunoCpf = !isStaff ? (currentUser.cpf || '') : (selectedAluno?.cpf || '');

    let finalArquivoUrl: string | undefined = undefined;
    let finalHash: string | undefined = undefined;

    // If a file was selected, upload it to the backend server storage
    if (uploadFileObj) {
      try {
        setIsUploading(true);
        const uploadResult = await uploadDocumentFile(uploadFileObj, {
          alunoId: uploadAlunoId,
        });
        finalArquivoUrl = uploadResult.storageUrl;
        finalHash = uploadResult.hashSHA256;
      } catch (uploadErr: any) {
        setIsUploading(false);
        setUploadError(uploadErr.message || 'Falha ao fazer upload do arquivo. Tente novamente.');
        return;
      }
    }

    const newDoc: StudentDocumentItem = {
      id: `doc-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      alunoId: Number(uploadAlunoId),
      alunoNome,
      alunoCpf,
      titulo: uploadTitulo.trim(),
      tipoDocumento: uploadTipoDoc,
      categoria: uploadCategoria,
      status: isStaff ? 'aprovado' : 'pendente',
      arquivoUrl: finalArquivoUrl,
      nomeArquivo: uploadNomeArquivo || undefined,
      tamanhoBytes: uploadTamanhoBytes || undefined,
      dataUpload: getSaoPauloDateInfo().dateStr,
      dataValidade: uploadDataValidade || undefined,
      observacoes: uploadObservacoes.trim() || undefined,
      obrigatorio: isObrigatorio,
      criadoPor: currentUser.nome,
      aprovadoPor: isStaff ? currentUser.nome : undefined,
      dataAprovacao: isStaff ? new Date().toISOString() : undefined,
      hashSHA256: finalHash || undefined,
    };

    onSaveDocument(newDoc);
    setIsUploading(false);
    setShowUploadModal(false);
    setSuccessToast(`Documento "${uploadTitulo.trim()}" cadastrado com sucesso!`);
    setTimeout(() => setSuccessToast(null), 4000);

    // Reset fields
    setUploadTitulo('');
    setUploadFileObj(null);
    setUploadArquivoBase64('');
    setUploadNomeArquivo('');
    setUploadTamanhoBytes(0);
    setUploadDataValidade('');
    setUploadObservacoes('');
    setUploadError(null);
  };

  // Approve handler
  const handleApprove = (doc: StudentDocumentItem) => {
    if (onApproveDocument) {
      onApproveDocument(doc.id, currentUser.nome);
    } else {
      const updated: StudentDocumentItem = {
        ...doc,
        status: 'aprovado',
        aprovadoPor: currentUser.nome,
        dataAprovacao: new Date().toISOString(),
        motivoRejeicao: undefined,
      };
      onSaveDocument(updated);
    }
    setSuccessToast(`Documento "${doc.titulo}" aprovado com sucesso!`);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // Reject handler
  const handleConfirmReject = () => {
    if (!showRejectModal) return;
    setRejectError(null);
    if (!rejectReason.trim()) {
      setRejectError('Por favor, informe o motivo da rejeição para orientar o aluno.');
      return;
    }

    if (onRejectDocument) {
      onRejectDocument(showRejectModal.id, rejectReason.trim());
    } else {
      const updated: StudentDocumentItem = {
        ...showRejectModal,
        status: 'rejeitado',
        motivoRejeicao: rejectReason.trim(),
      };
      onSaveDocument(updated);
    }

    setSuccessToast(`Documento "${showRejectModal.titulo}" marcado como rejeitado.`);
    setTimeout(() => setSuccessToast(null), 4000);
    setShowRejectModal(null);
    setRejectReason('');
    setRejectError(null);
  };

  // Request document handler
  const handleSendRequest = () => {
    setRequestError(null);
    if (!reqTipoDoc.trim()) {
      setRequestError('Informe o tipo de documento solicitado.');
      return;
    }

    if (onRequestDocument) {
      onRequestDocument(reqAlunoId, reqTipoDoc.trim(), reqCategoria, reqObrigatorio, reqInstrucoes.trim() || undefined, reqDataLimite || undefined);
    } else {
      const targetAluno = alunos.find((a) => Number(a.id) === Number(reqAlunoId));
      const requestedDoc: StudentDocumentItem = {
        id: `doc-req-${Date.now()}`,
        alunoId: Number(reqAlunoId),
        alunoNome: targetAluno?.nome || 'Aluno',
        alunoCpf: targetAluno?.cpf || '',
        titulo: `Solicitado: ${reqTipoDoc.trim()}`,
        tipoDocumento: reqTipoDoc.trim(),
        categoria: reqCategoria,
        status: 'pendente',
        dataUpload: getSaoPauloDateInfo().dateStr,
        dataSolicitacao: new Date().toISOString(),
        dataLimite: reqDataLimite || undefined,
        solicitadoPor: currentUser.nome,
        instrucoes: reqInstrucoes.trim() || undefined,
        obrigatorio: reqObrigatorio,
        criadoPor: currentUser.nome,
        observacoes: reqInstrucoes.trim() || `Documento formalmente solicitado pela administração em ${new Date().toLocaleDateString('pt-BR')}.`,
        historico: [
          {
            id: `h-${Date.now()}`,
            data: new Date().toISOString(),
            status: 'pendente',
            autor: currentUser.nome,
            mensagem: `Solicitação emitida: ${reqTipoDoc.trim()}${reqInstrucoes ? ` - Instruções: ${reqInstrucoes}` : ''}`,
          },
        ],
      };
      onSaveDocument(requestedDoc);
    }

    setShowRequestModal(false);
    setReqInstrucoes('');
    setReqDataLimite('');
    setRequestError(null);
    setSuccessToast('Solicitação de documento enviada com sucesso ao aluno!');
    setTimeout(() => setSuccessToast(null), 4000);
  };

  const getStatusBadge = (status: StatusDocumentoAluno) => {
    switch (status) {
      case 'aprovado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3.5 h-3.5" /> Aprovado
          </span>
        );
      case 'em_analise':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-500/10 text-blue-400 border border-blue-500/30">
            <Clock className="w-3.5 h-3.5" /> Em Análise
          </span>
        );
      case 'pendente':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
            <Clock className="w-3.5 h-3.5" /> Pendente
          </span>
        );
      case 'rejeitado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/10 text-red-400 border border-red-500/30">
            <XCircle className="w-3.5 h-3.5" /> Rejeitado
          </span>
        );
      case 'vencido':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-neutral-800 text-neutral-400 border border-neutral-700">
            <AlertTriangle className="w-3.5 h-3.5" /> Vencido
          </span>
        );
    }
  };

  const getValidityBadge = (dataValidade?: string) => {
    if (!dataValidade) {
      return (
        <span className="text-[11px] font-medium text-neutral-400">Vitalício / Indeterminado</span>
      );
    }
    const today = getSaoPauloDateInfo().dateStr;
    const isExpired = dataValidade < today;
    const diffDays = Math.ceil((new Date(dataValidade).getTime() - new Date(today).getTime()) / (1000 * 3600 * 24));

    if (isExpired) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-400">
          <AlertCircle className="w-3 h-3" /> Vencido ({dataValidade.split('-').reverse().join('/')})
        </span>
      );
    }
    if (diffDays <= 30) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400">
          <Clock className="w-3 h-3" /> Vence em {diffDays} dias ({dataValidade.split('-').reverse().join('/')})
        </span>
      );
    }
    return (
      <span className="text-[11px] font-medium text-emerald-400">
        Válido até {dataValidade.split('-').reverse().join('/')}
      </span>
    );
  };

  return (
    <div id="central-documentos-module" className="space-y-6 animate-fade-in">
      {/* Toast de Sucesso */}
      {successToast && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 p-4 rounded-2xl flex items-center justify-between gap-3 shadow-lg animate-fade-in">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
            <span className="text-xs font-bold">{successToast}</span>
          </div>
          <button onClick={() => setSuccessToast(null)} className="text-emerald-400 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header & Primary Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-[#141414] border border-neutral-800 rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-orange-500/10 border border-orange-500/20 text-orange-500 rounded-xl">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">Central de Documentos do Aluno</h2>
              <p className="text-xs text-neutral-400">
                Gestão centralizada de atestados médicos, termos de responsabilidade, contratos, certificados e comprovantes.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isStaff && (
            <button
              onClick={() => setShowRequestModal(true)}
              className="px-4 py-2.5 bg-neutral-900 border border-neutral-700 hover:border-neutral-500 text-neutral-200 hover:text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition-all"
            >
              <Send className="w-4 h-4 text-orange-400" />
              Solicitar Documento
            </button>
          )}

          <button
            onClick={() => {
              setShowUploadModal(true);
              setUploadAlunoId(!isStaff ? Number(currentUser.id) : (alunos[0]?.id || 0));
            }}
            className="px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-black font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-md shadow-orange-500/20"
          >
            <Upload className="w-4 h-4" />
            {isStaff ? 'Novo Documento' : 'Enviar Meu Documento'}
          </button>
        </div>
      </div>

      {/* TABS DE NAVEGAÇÃO DA CENTRAL DE DOCUMENTOS */}
      <div className="flex border-b border-neutral-800 gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCentralSection('documentos_alunos')}
          className={`flex items-center gap-2 py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition ${
            centralSection === 'documentos_alunos'
              ? 'bg-orange-500 text-black shadow-md shadow-orange-500/20'
              : 'text-neutral-400 hover:text-white bg-[#141414] border border-neutral-800'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Documentos dos Alunos (Saúde, RG & Comprovantes)</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] ${centralSection === 'documentos_alunos' ? 'bg-black/20 text-black font-extrabold' : 'bg-neutral-800 text-neutral-300'}`}>
            {stats.total}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCentralSection('regulamentos_oficiais')}
          className={`flex items-center gap-2 py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition ${
            centralSection === 'regulamentos_oficiais'
              ? 'bg-orange-500 text-black shadow-md shadow-orange-500/20'
              : 'text-neutral-400 hover:text-white bg-[#141414] border border-neutral-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Regulamentos, Contratos & Governança Oficial</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] ${centralSection === 'regulamentos_oficiais' ? 'bg-black/20 text-black font-extrabold' : 'bg-neutral-800 text-neutral-300'}`}>
            {effectiveContratos.length}
          </span>
        </button>
      </div>

      {centralSection === 'documentos_alunos' && (
        <>
          {/* KPI Stats Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 bg-[#141414] border border-neutral-800 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">Total</span>
          <p className="text-2xl font-black text-white">{stats.total}</p>
        </div>
        <div className="p-4 bg-[#141414] border border-emerald-500/20 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">Aprovados</span>
          <p className="text-2xl font-black text-emerald-400">{stats.aprovados}</p>
        </div>
        <div className="p-4 bg-[#141414] border border-amber-500/20 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider">Pendentes</span>
          <p className="text-2xl font-black text-amber-400">{stats.pendentes}</p>
        </div>
        <div className="p-4 bg-[#141414] border border-red-500/20 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-red-400 uppercase tracking-wider">Rejeitados</span>
          <p className="text-2xl font-black text-red-400">{stats.rejeitados}</p>
        </div>
        <div className="p-4 bg-[#141414] border border-neutral-700 rounded-xl space-y-1 col-span-2 sm:col-span-1">
          <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">Vencidos</span>
          <p className="text-2xl font-black text-neutral-300">{stats.vencidos}</p>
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
              placeholder="Buscar título, aluno ou CPF..."
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            />
          </div>

          {/* Student Filter (Staff only) */}
          {isStaff && (
            <div>
              <select
                value={selectedStudentFilter}
                onChange={(e) => setSelectedStudentFilter(e.target.value)}
                className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
              >
                <option value="todos">Todos os Alunos ({alunos.length})</option>
                {alunos.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.nome} ({a.faixa || 'Branca'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Category Filter */}
          <div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Todas as Categorias</option>
              {CATEGORIAS_CONFIG.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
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
              <option value="aprovado">Aprovados</option>
              <option value="pendente">Pendentes</option>
              <option value="em_analise">Em Análise</option>
              <option value="rejeitado">Rejeitados</option>
              <option value="vencido">Vencidos</option>
            </select>
          </div>

          {/* Validity Filter */}
          <div>
            <select
              value={validityFilter}
              onChange={(e) => setValidityFilter(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Qualquer Validade</option>
              <option value="valido">Válidos</option>
              <option value="a_vencer">A Vencer (&lt; 30 dias)</option>
              <option value="vencido">Vencidos</option>
            </select>
          </div>
        </div>
      </div>

      {/* Documents Table / Grid */}
      <div className="bg-[#141414] border border-neutral-800 rounded-2xl overflow-hidden shadow-xl">
        {filteredDocuments.length === 0 ? (
          <div className="py-16 px-6 text-center text-neutral-500 space-y-3">
            <FileText className="w-12 h-12 mx-auto text-neutral-600" />
            <h3 className="text-base font-bold text-neutral-300">Nenhum documento encontrado</h3>
            <p className="text-xs text-neutral-500 max-w-sm mx-auto">
              Nenhum documento atende aos filtros atuais. Clique em "Novo Documento" para registrar atestados ou contratos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-neutral-300 border-collapse">
              <thead>
                <tr className="bg-[#181818] border-b border-neutral-800 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  <th className="py-3.5 px-4">Documento / Tipo</th>
                  {isStaff && <th className="py-3.5 px-4">Aluno</th>}
                  <th className="py-3.5 px-4">Categoria</th>
                  <th className="py-3.5 px-4">Data Envio / Validade</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-850">
                {filteredDocuments.map((doc) => {
                  const catConfig = CATEGORIAS_CONFIG.find((c) => c.key === doc.categoria);
                  return (
                    <tr key={doc.id} className="hover:bg-neutral-900/50 transition-colors">
                      {/* Document info */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white text-sm">{doc.titulo}</span>
                            {doc.obrigatorio && (
                              <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase bg-red-500/10 text-red-400 border border-red-500/25 rounded">
                                Obrigatório
                              </span>
                            )}
                          </div>
                          <p className="text-neutral-400 text-xs">{doc.tipoDocumento}</p>
                          {doc.motivoRejeicao && (
                            <p className="text-red-400 text-[11px] flex items-center gap-1 font-medium bg-red-500/10 p-1.5 rounded border border-red-500/20">
                              <AlertCircle className="w-3 h-3 shrink-0" /> Motivo: {doc.motivoRejeicao}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Student info */}
                      {isStaff && (
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-neutral-200">{doc.alunoNome}</div>
                          {doc.alunoCpf && <div className="text-[10px] text-neutral-500 font-mono">CPF: {doc.alunoCpf}</div>}
                        </td>
                      )}

                      {/* Category */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.8 rounded-md bg-neutral-900 border border-neutral-750 text-neutral-300 text-[11px] font-medium">
                          {catConfig?.label || doc.categoria}
                        </span>
                      </td>

                      {/* Dates */}
                      <td className="py-3.5 px-4 space-y-0.5">
                        <div className="text-[11px] text-neutral-400">
                          Envio: <strong className="text-neutral-200">{doc.dataUpload.split('-').reverse().join('/')}</strong>
                        </div>
                        <div>{getValidityBadge(doc.dataValidade)}</div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div>{getStatusBadge(doc.status)}</div>
                          {doc.aprovadoPor && (
                            <div className="text-[10px] text-neutral-500">
                              Por: {doc.aprovadoPor}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* View Document */}
                          {doc.arquivoUrl && (
                            <button
                              onClick={() => setShowViewerModal(doc)}
                              title="Visualizar Documento"
                              className="p-1.5 rounded-lg bg-neutral-900 border border-neutral-750 text-neutral-300 hover:text-white hover:border-neutral-600 transition-all"
                            >
                              <Eye className="w-4 h-4 text-blue-400" />
                            </button>
                          )}

                          {/* Download Document */}
                          {doc.arquivoUrl && (
                            <a
                              href={doc.arquivoUrl}
                              download={doc.nomeArquivo || `${doc.titulo}.pdf`}
                              title="Baixar Arquivo"
                              className="p-1.5 rounded-lg bg-neutral-900 border border-neutral-750 text-neutral-300 hover:text-white hover:border-neutral-600 transition-all"
                            >
                              <Download className="w-4 h-4 text-emerald-400" />
                            </a>
                          )}

                          {/* Admin Approval */}
                          {isStaff && doc.status !== 'aprovado' && (
                            <button
                              onClick={() => handleApprove(doc)}
                              title="Aprovar Documento"
                              className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500 hover:text-black transition-all"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}

                          {/* Admin Rejection */}
                          {isStaff && doc.status !== 'rejeitado' && (
                            <button
                              onClick={() => setShowRejectModal(doc)}
                              title="Rejeitar com Motivo"
                              className="p-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500 hover:text-white transition-all"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}

                          {/* Delete Document */}
                          {isStaff && (
                            <button
                              onClick={() => setDocToDelete(doc)}
                              title="Excluir Documento"
                              className="p-1.5 rounded-lg bg-neutral-900 border border-neutral-750 text-neutral-500 hover:text-red-400 hover:border-red-500/30 transition-all cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )}

  {centralSection === 'regulamentos_oficiais' && (
    <div className="space-y-6 animate-fade-in">
      {/* BANNER INSTITUCIONAL DE GOVERNANÇA */}
      <div className="bg-gradient-to-r from-[#181818] via-[#1a1614] to-[#20150f] p-6 rounded-2xl border border-orange-500/20 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                Governança Institucional & Regulamentos Oficiais
                <span className="text-[10px] uppercase font-black px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                  Vigentes 2026
                </span>
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5 max-w-2xl leading-relaxed">
                Normas e diretrizes jurídicas da Arena do Competidor: Matrícula, Código de Conduta Geral, Privacidade LGPD, Cessão de Imagem, Saúde e Aptidão Física, Proteção ao Menor, Graduação, Campeonato O Confronto, Frequência, Carteirinha, Gamificação XP e Transmissões.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <span className="px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-800 font-mono text-[11px] text-neutral-300">
              SHA-256 Validado
            </span>
          </div>
        </div>

        {/* METRICS OFICIAIS */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-neutral-850">
          <div className="p-3 bg-[#121212]/80 rounded-xl border border-neutral-800">
            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Documentos Oficiais</span>
            <span className="text-xl font-black text-white mt-0.5 block">{effectiveContratos.length}</span>
          </div>
          <div className="p-3 bg-[#121212]/80 rounded-xl border border-neutral-800">
            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Capítulos Regulamentares</span>
            <span className="text-xl font-black text-orange-400 mt-0.5 block">
              {effectiveContratos.reduce((acc, c) => acc + (c.capitulos?.length || 0), 0)}
            </span>
          </div>
          <div className="p-3 bg-[#121212]/80 rounded-xl border border-neutral-800">
            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Obrigatórios na Matrícula</span>
            <span className="text-xl font-black text-amber-400 mt-0.5 block">
              {effectiveContratos.filter((c) => c.obrigatorio).length}
            </span>
          </div>
          <div className="p-3 bg-[#121212]/80 rounded-xl border border-neutral-800">
            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Total de Aceites Registrados</span>
            <span className="text-xl font-black text-emerald-400 mt-0.5 block">
              {aceitesContratos.length}
            </span>
          </div>
        </div>
      </div>

      {/* BARRA DE FILTROS DOS REGULAMENTOS */}
      <div className="p-4 bg-[#141414] border border-neutral-800 rounded-2xl space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Busca */}
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar termo ou capítulo..."
              value={regSearch}
              onChange={(e) => setRegSearch(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            />
          </div>

          {/* Categoria */}
          <div>
            <select
              value={regCategory}
              onChange={(e) => setRegCategory(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todas">Todas as Categorias</option>
              <option value="matricula">Matrícula & Prestação Desportiva</option>
              <option value="regulamento">Regulamentos Gerais & Ética</option>
              <option value="lgpd">Privacidade & LGPD</option>
              <option value="imagem">Uso de Imagem & Voz</option>
              <option value="saude">Saúde, Riscos & Aptidão</option>
              <option value="menor">Menores & Responsável Legal</option>
              <option value="graduacao">Graduação & Avaliações</option>
              <option value="campeonato">Competições & O Confronto</option>
              <option value="frequencia">Frequência & Portaria</option>
              <option value="carteirinha">Carteirinha Digital</option>
              <option value="recompensas">Gamificação & Recompensas</option>
              <option value="transmissao">Transmissões & Estúdio Arena</option>
            </select>
          </div>

          {/* Contexto de Aplicação */}
          <div>
            <select
              value={regContext}
              onChange={(e) => setRegContext(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Todos os Contextos</option>
              <option value="cadastro">Cadastro & Ingresso</option>
              <option value="presenca">Presença & Acesso Físico</option>
              <option value="saude">Saúde & Integridade</option>
              <option value="graduacao">Graduação & Exames</option>
              <option value="campeonato">Competições Oficiais</option>
              <option value="recompensas">Gamificação & XP</option>
              <option value="transmissao">Transmissão & Aulas Ao Vivo</option>
              <option value="geral">Governança Geral</option>
            </select>
          </div>

          {/* Tipo de Documento */}
          <div>
            <select
              value={regTipo}
              onChange={(e) => setRegTipo(e.target.value)}
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
            >
              <option value="todos">Todos os Tipos</option>
              <option value="contrato">Contratos</option>
              <option value="regulamento">Regulamentos</option>
              <option value="termo">Termos de Adesão/Consentimento</option>
              <option value="politica">Políticas Institucionais</option>
              <option value="anexo">Anexos Técnicos</option>
            </select>
          </div>
        </div>
      </div>

      {/* GRID DE CARDS DOS REGULAMENTOS OFICIAIS */}
      {filteredOfficialContracts.length === 0 ? (
        <div className="p-12 text-center text-neutral-500 bg-[#141414] border border-neutral-800 rounded-2xl space-y-2">
          <FileText className="w-10 h-10 mx-auto text-neutral-600" />
          <p className="text-sm font-semibold text-neutral-300">Nenhum documento encontrado para estes filtros.</p>
          <p className="text-xs text-neutral-500">Tente limpar a pesquisa ou selecionar "Todas as Categorias".</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredOfficialContracts.map((doc) => {
            const userAceite = verificarAceiteDocumento(
              doc.id,
              currentUser.id,
              currentUser.cpf || currentStudent?.cpf,
              aceitesContratos,
              doc.versao,
              doc.hashSHA256
            );
            const isAssinado = Boolean(userAceite);
            const docTotalAceites = aceitesContratos.filter((a) => a.documentoId === doc.id).length;

            return (
              <div
                key={doc.id}
                className={`bg-[#141414] p-5 rounded-2xl border transition-all flex flex-col justify-between space-y-4 shadow-lg group relative overflow-hidden ${
                  isAssinado
                    ? 'border-neutral-800 hover:border-emerald-500/40'
                    : doc.obrigatorio && !isStaff
                    ? 'border-amber-500/40 hover:border-amber-500/70 bg-gradient-to-b from-[#141414] to-amber-950/10'
                    : 'border-neutral-800 hover:border-orange-500/40'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Badges */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-orange-400">
                      {doc.tipo ? doc.tipo.toUpperCase() : 'DOCUMENTO'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        v{doc.versao}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-400">
                        {doc.capitulos?.length || 0} {doc.capitulos?.length === 1 ? 'Capítulo' : 'Capítulos'}
                      </span>
                    </div>
                  </div>

                  {/* Title & Subtitle */}
                  <div>
                    <h4 className="font-black text-white text-sm group-hover:text-orange-400 transition leading-snug">
                      {doc.titulo}
                    </h4>
                    {doc.subtitulo && (
                      <p className="text-[11px] text-neutral-400 mt-0.5 font-medium line-clamp-1">
                        {doc.subtitulo}
                      </p>
                    )}
                    <p className="text-xs text-neutral-400 mt-2 line-clamp-3 leading-relaxed">
                      {doc.descricao}
                    </p>
                  </div>

                  {/* Meta Information */}
                  <div className="pt-2 border-t border-neutral-850 space-y-1.5 text-[11px] text-neutral-400">
                    <div className="flex justify-between items-center">
                      <span>Aplicabilidade:</span>
                      <strong className="text-neutral-300 capitalize">
                        {doc.aplicabilidade === 'menores'
                          ? 'Menores de 18 Anos'
                          : doc.aplicabilidade === 'competidores'
                          ? 'Competidores'
                          : doc.aplicabilidade === 'professores'
                          ? 'Professores / Instrutores'
                          : 'Todos os Alunos'}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Contexto:</span>
                      <strong className="text-neutral-300 capitalize">{doc.contextoAplicacao || 'Geral'}</strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Vigência:</span>
                      <strong className="text-emerald-400 font-bold">Vigente (Desde 2026)</strong>
                    </div>

                    {/* Status for Staff vs Student */}
                    {isStaff ? (
                      <div className="flex justify-between items-center pt-1 border-t border-neutral-900">
                        <span>Adesões Registradas:</span>
                        <strong className="text-orange-400 font-bold">{docTotalAceites} praticantes</strong>
                      </div>
                    ) : (
                      <div className="pt-1.5 border-t border-neutral-900">
                        {isAssinado ? (
                          <div className="flex items-center justify-between text-emerald-400">
                            <span className="flex items-center gap-1 font-bold text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Assinado Digitalmente
                            </span>
                            <span className="text-[10px] text-neutral-400">{userAceite.dataHora?.split(' ')[0]}</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between text-amber-400">
                            <span className="flex items-center gap-1 font-bold text-[11px]">
                              <AlertCircle className="w-3.5 h-3.5" />
                              {doc.obrigatorio ? 'Assinatura Pendente (Obrigatória)' : 'Consulta Disponível'}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-neutral-850 flex gap-2">
                  <button
                    onClick={() => setSelectedContractForView(doc)}
                    className="flex-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-750 text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                    <span>Ver Regulamento</span>
                  </button>

                  {!isStaff && !isAssinado && (
                    <button
                      onClick={() => {
                        setSelectedContractForView(doc);
                        setContractAcceptanceAgreed(true);
                      }}
                      className="bg-orange-500 hover:bg-orange-600 text-black font-extrabold text-xs py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-orange-500/20"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Assinar</span>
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

      {/* MODAL: Upload / Add Document */}
      {showUploadModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#141414] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-orange-500" />
                {isStaff ? 'Cadastrar Documento do Aluno' : 'Enviar Meu Documento'}
              </h3>
              <button onClick={() => { setShowUploadModal(false); setUploadError(null); }} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {uploadError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              {/* Aluno Selector (Admin only) */}
              {isStaff && (
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Aluno Responsável *</label>
                  <select
                    value={uploadAlunoId}
                    onChange={(e) => setUploadAlunoId(Number(e.target.value))}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    {alunos.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} (CPF: {a.cpf || '—'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Title */}
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Título do Documento *</label>
                <input
                  type="text"
                  value={uploadTitulo}
                  onChange={(e) => setUploadTitulo(e.target.value)}
                  placeholder="Ex: Atestado Médico Anual de Aptidão Física 2026"
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              {/* Category & Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Categoria *</label>
                  <select
                    value={uploadCategoria}
                    onChange={(e) => setUploadCategoria(e.target.value as any)}
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    {CATEGORIAS_CONFIG.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Tipo de Documento</label>
                  <input
                    type="text"
                    value={uploadTipoDoc}
                    onChange={(e) => setUploadTipoDoc(e.target.value)}
                    placeholder="Ex: Atestado, RG, Contrato, Exame"
                    className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Validity Date */}
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Data de Validade (Deixe em branco se vitalício)</label>
                <input
                  type="date"
                  value={uploadDataValidade}
                  onChange={(e) => setUploadDataValidade(e.target.value)}
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              {/* File Upload Box */}
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Arquivo Digital (PDF, JPG, PNG)</label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-neutral-750 hover:border-orange-500/50 rounded-xl p-5 text-center cursor-pointer bg-[#181818] transition-all space-y-2"
                >
                  <Upload className="w-6 h-6 mx-auto text-orange-400" />
                  {uploadNomeArquivo ? (
                    <p className="text-white font-medium">{uploadNomeArquivo}</p>
                  ) : (
                    <>
                      <p className="text-neutral-300 font-semibold">Clique para selecionar o arquivo</p>
                      <p className="text-[11px] text-neutral-500">Limite de até 8MB em formato PDF, JPEG ou PNG</p>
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

              {/* Observations */}
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Observações Adicionais</label>
                <textarea
                  rows={2}
                  value={uploadObservacoes}
                  onChange={(e) => setUploadObservacoes(e.target.value)}
                  placeholder="Informações relevantes sobre este documento..."
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              {/* Mandatory flag (staff only) */}
              {isStaff && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="chk-obrigatorio"
                    checked={isObrigatorio}
                    onChange={(e) => setIsObrigatorio(e.target.checked)}
                    className="rounded border-neutral-700 bg-neutral-800 text-orange-500 focus:ring-orange-500"
                  />
                  <label htmlFor="chk-obrigatorio" className="text-neutral-300 text-xs cursor-pointer font-medium">
                    Marcar como Documento Obrigatório para o Aluno
                  </label>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-800">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => { setShowUploadModal(false); setUploadError(null); }}
                className="px-4 py-2 bg-neutral-900 text-neutral-400 hover:text-white rounded-xl text-xs font-semibold disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isUploading}
                onClick={handleSaveNewDocument}
                className="px-5 py-2 bg-orange-500 hover:bg-orange-600 text-black rounded-xl text-xs font-bold shadow-md shadow-orange-500/20 disabled:opacity-50 flex items-center gap-2"
              >
                {isUploading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Enviando Arquivo...</span>
                  </>
                ) : (
                  <span>Salvar Documento</span>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Request Document from Student */}
      {showRequestModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#141414] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Send className="w-5 h-5 text-orange-500" />
                Solicitar Documento ao Aluno
              </h3>
              <button onClick={() => { setShowRequestModal(false); setRequestError(null); }} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {requestError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{requestError}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Aluno Destinatário *</label>
                <select
                  value={reqAlunoId}
                  onChange={(e) => setReqAlunoId(Number(e.target.value))}
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                >
                  {alunos.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome} (CPF: {a.cpf || '—'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Tipo de Documento Solicitado *</label>
                <input
                  type="text"
                  value={reqTipoDoc}
                  onChange={(e) => setReqTipoDoc(e.target.value)}
                  placeholder="Ex: Atestado Médico de Aptidão Física 2026"
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Categoria *</label>
                <select
                  value={reqCategoria}
                  onChange={(e) => setReqCategoria(e.target.value as any)}
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                >
                  {CATEGORIAS_CONFIG.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Prazo / Data Limite (Opcional)</label>
                <input
                  type="date"
                  value={reqDataLimite}
                  onChange={(e) => setReqDataLimite(e.target.value)}
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Instruções / Observações para o Aluno (Opcional)</label>
                <textarea
                  rows={3}
                  value={reqInstrucoes}
                  onChange={(e) => setReqInstrucoes(e.target.value)}
                  placeholder="Ex: Favor anexar atestado com carimbo legível do CRM e data não superior a 30 dias..."
                  className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl p-3 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="chk-req-obrigatorio"
                  checked={reqObrigatorio}
                  onChange={(e) => setReqObrigatorio(e.target.checked)}
                  className="rounded border-neutral-700 bg-neutral-800 text-orange-500 focus:ring-orange-500"
                />
                <label htmlFor="chk-req-obrigatorio" className="text-neutral-300 text-xs cursor-pointer font-medium">
                  Documento Obrigatório (gera alerta destacado na área do aluno)
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-800">
              <button
                onClick={() => { setShowRequestModal(false); setRequestError(null); }}
                className="px-4 py-2 bg-neutral-900 text-neutral-400 hover:text-white rounded-xl text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                onClick={handleSendRequest}
                className="px-5 py-2 bg-orange-500 hover:bg-orange-600 text-black rounded-xl text-xs font-bold shadow-md shadow-orange-500/20 flex items-center gap-2"
              >
                <Send className="w-3.5 h-3.5" /> Enviar Solicitação
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Reject Reason */}
      {showRejectModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#141414] border border-red-500/30 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-bold text-red-400 flex items-center gap-2">
                <XCircle className="w-5 h-5" />
                Rejeitar Documento
              </h3>
              <button onClick={() => { setShowRejectModal(null); setRejectError(null); }} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {rejectError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{rejectError}</span>
              </div>
            )}

            <p className="text-xs text-neutral-300">
              Informe o motivo da não aceitação do documento <strong className="text-white">"{showRejectModal.titulo}"</strong> de <strong className="text-white">{showRejectModal.alunoNome}</strong>:
            </p>

            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ex: Assinatura ou carimbo do médico ilegível, atestado vencido, foto sem nitidez..."
              className="w-full bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl p-3 text-xs focus:border-red-500 focus:outline-none"
            />

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => { setShowRejectModal(null); setRejectError(null); }}
                className="px-4 py-2 bg-neutral-900 text-neutral-400 hover:text-white rounded-xl text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmReject}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold"
              >
                Confirmar Rejeição
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Custom Delete Confirmation */}
      {docToDelete && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#141414] border border-red-500/40 rounded-3xl shadow-2xl overflow-hidden p-6 space-y-4 animate-scale-in text-left">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-3 text-red-400">
                <div className="p-2.5 bg-red-500/10 border border-red-500/20 rounded-2xl">
                  <Trash2 className="w-6 h-6 text-red-500" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Excluir Documento</h3>
                  <p className="text-[11px] text-neutral-400">Esta ação é irreversível</p>
                </div>
              </div>
              <button
                onClick={() => setDocToDelete(null)}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-neutral-300 leading-relaxed">
                Tem certeza de que deseja excluir permanentemente o documento abaixo do cadastro?
              </p>

              <div className="bg-[#1a1a1a] border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div>
                  <span className="text-[10px] uppercase font-bold text-neutral-500 block">Título do Documento</span>
                  <span className="text-sm font-bold text-white block mt-0.5">{docToDelete.titulo}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-850 text-[11px]">
                  <div>
                    <span className="text-neutral-500 block">Aluno:</span>
                    <strong className="text-neutral-200">{docToDelete.alunoNome}</strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Tipo / Categoria:</span>
                    <strong className="text-neutral-200">{docToDelete.tipoDocumento}</strong>
                  </div>
                </div>
              </div>

              <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 flex items-start gap-2.5 text-red-300 text-[11px]">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>O registro será removido da base de dados e o aluno não terá mais acesso a este arquivo.</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
              <button
                onClick={() => setDocToDelete(null)}
                className="px-4 py-2.5 bg-neutral-900 border border-neutral-750 text-neutral-300 hover:text-white hover:border-neutral-600 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (docToDelete) {
                    onDeleteDocument(docToDelete.id);
                    setSuccessToast(`Documento "${docToDelete.titulo}" excluído com sucesso.`);
                    setTimeout(() => setSuccessToast(null), 4000);
                    setDocToDelete(null);
                  }
                }}
                className="px-5 py-2.5 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white rounded-xl text-xs font-black shadow-lg shadow-red-600/30 flex items-center gap-2 transition cursor-pointer active:scale-95"
              >
                <Trash2 className="w-4 h-4" />
                Sim, Excluir Documento
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: View Document / PDF / Image */}
      {showViewerModal && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-[#141414] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-[#181818]">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-orange-400" />
                  {showViewerModal.titulo}
                </h3>
                <p className="text-[11px] text-neutral-400">
                  Aluno: {showViewerModal.alunoNome} • Enviado em {showViewerModal.dataUpload}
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
              {showViewerModal.hashSHA256 && (
                <span className="font-mono text-[10px] text-neutral-500">
                  Hash: {showViewerModal.hashSHA256.slice(0, 16)}...
                </span>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: Leitura e Assinatura de Regulamento Oficial */}
      {selectedContractForView && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-4xl bg-[#141414] border border-neutral-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-left">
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

            {/* Footer with Electronic Signing if Student */}
            {!isStaff && (
              <div className="p-4 sm:p-5 bg-[#181818] border-t border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                {verificarAceiteDocumento(
                  selectedContractForView.id,
                  currentUser.id,
                  currentUser.cpf || currentStudent?.cpf,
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
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
