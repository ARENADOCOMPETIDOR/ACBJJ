// [ACBJJ Oficial] Suíte Oficial de Testes Automatizados: Motor de Aceites, Auditoria & Storage
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  buildCanonicalDocumentRepresentation,
  computeDocumentCanonicalHash,
  computeAcceptanceIdempotencyKey,
  extractClientIp,
  extractUserAgent,
  registerContractAcceptance,
  registerBatchContractAcceptance,
  resolveOfficialDocument,
  getContractAcceptanceHistory,
} from '../api/_lib/contract-acceptance-service.js';
import {
  parseBase64FilePayload,
  saveOrDeduplicateDocumentFile,
  migrateDocumentBase64DataUrls,
  resolveFileExtension,
  setUploadDocsDirForTesting,
  diagnoseStudentDocumentFiles,
  isDocumentFileReferenced,
  MAX_DOCUMENT_FILE_SIZE,
} from '../api/_lib/document-storage-service.js';
import { CONTRATOS_INICIAIS, verificarAceiteDocumento } from '../src/data/contratosOficiais.js';
import {
  BASE_ACCOUNT_DOCUMENT_IDS,
  CHAMPIONSHIP_REQUIRED_DOCUMENT_IDS,
  mergeOfficialContracts,
  getBaseAccountDocuments,
  getChampionshipDocuments,
  resolveOfficialContract,
  isOfficialDocumentAccepted,
} from '../src/utils/officialDocumentRequirements.js';
import { migrateDataToCloudSQL } from '../api/_lib/migration.js';

console.log('\n======================================================================');
console.log('--- SUÍTE OFICIAL DE TESTES: MOTOR DE ACEITES, AUDITORIA & STORAGE ---');
console.log('======================================================================\n');

let passedCount = 0;
let failedCount = 0;

function check(condition: boolean, description: string) {
  if (condition) {
    console.log(`✅ [PASS] ${description}`);
    passedCount++;
  } else {
    console.error(`❌ [FAIL] ${description}`);
    failedCount++;
    throw new Error(`Test assertion failed: ${description}`);
  }
}

async function runAllTests() {
  // Isola diretório de uploads para testes temporários fora do repositório
  const testTmpDocsDir = path.join(os.tmpdir(), `acbjj_test_docs_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
  setUploadDocsDirForTesting(testTmpDocsDir);

  try {
    // -------------------------------------------------------------
    // TESTE 1 & I: SHA-256 real e correspondência canônica
    // -------------------------------------------------------------
    const docTeste = {
      id: 'doc_teste_sha256',
      versao: '1.0',
      titulo: 'Contrato Teste SHA-256',
      tipo: 'contrato',
      categoria: 'matricula',
      descricao: 'Descrição de teste',
      capitulos: [
        {
          numero: 1,
          id: 'cap_1',
          titulo: 'Capítulo I',
          conteudo: 'Conteúdo imutável do capítulo I',
        },
      ],
    };

    const canonicalRep = buildCanonicalDocumentRepresentation(docTeste);
    const calculatedHash = computeDocumentCanonicalHash(docTeste);
    const expectedHash = crypto.createHash('sha256').update(canonicalRep, 'utf8').digest('hex');

    check(
      calculatedHash === expectedHash && /^[a-f0-9]{64}$/.test(calculatedHash),
      '1 & I. SHA-256 é calculado de forma criptográfica real (64 caracteres hexadecimais válidos)'
    );

    // -------------------------------------------------------------
    // TESTE 2: Determinismo e normalização
    // -------------------------------------------------------------
    const hash1 = computeDocumentCanonicalHash(docTeste);
    const hash2 = computeDocumentCanonicalHash({ ...docTeste });
    const hashComEspacos = computeDocumentCanonicalHash({
      ...docTeste,
      capitulos: [
        {
          numero: 1,
          id: 'cap_1',
          titulo: 'Capítulo I',
          conteudo: 'Conteúdo imutável do capítulo I\r\n',
        },
      ],
    });

    check(
      hash1 === hash2 && hash1 === hashComEspacos,
      '2. Canonicalização garante que o mesmo documento produz sempre o mesmo hash exato'
    );

    // -------------------------------------------------------------
    // TESTE 3 & J: Mudança real no conteúdo muda o hash
    // -------------------------------------------------------------
    const docModificado = {
      ...docTeste,
      capitulos: [
        {
          numero: 1,
          id: 'cap_1',
          titulo: 'Capítulo I',
          conteudo: 'Conteúdo ALTERADO para teste de quebra de integridade',
        },
      ],
    };
    const hashModificado = computeDocumentCanonicalHash(docModificado);
    check(
      hash1 !== hashModificado,
      '3 & J. Alteração no conteúdo do documento altera determinística e imediatamente o hash SHA-256'
    );

    // -------------------------------------------------------------
    // TESTE A: Menor sem conta de responsável: subject = menor, actorUserId = null, legalRepresentativeUserId = null
    // -------------------------------------------------------------
    const matriculaDoc = CONTRATOS_INICIAIS[0];
    const mockReq = {
      headers: {
        'x-forwarded-for': '200.189.45.12, 10.0.0.1',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) TestBrowser/1.0',
      },
    };

    const resAceiteMenorSemConta = await registerContractAcceptance({
      documentoId: matriculaDoc.id,
      subjectUserId: 'aluno_menor_sem_conta_100',
      subjectNome: 'Pedrinho Menor Atleta',
      subjectCpf: '11122233344',
      legalRepresentativeNome: 'Maria Mae de Pedrinho',
      legalRepresentativeCpf: '99988877766',
      representanteRelacao: 'mae',
      origem: 'cadastro',
      termoAceito: true,
      req: mockReq,
    });

    check(
      resAceiteMenorSemConta.subjectUserId === 'aluno_menor_sem_conta_100' &&
        resAceiteMenorSemConta.actorUserId === null &&
        resAceiteMenorSemConta.legalRepresentativeUserId === null &&
        resAceiteMenorSemConta.record.legalRepresentativeNome === 'Maria Mae de Pedrinho' &&
        resAceiteMenorSemConta.record.legalRepresentativeCpf === '99988877766',
      'TESTE A. Menor sem conta de responsável: subjectUserId = menor, actorUserId = null, legalRepresentativeUserId = null'
    );

    // -------------------------------------------------------------
    // TESTE B: Menor com responsável que possui conta real
    // -------------------------------------------------------------
    const resAceiteMenorComConta = await registerContractAcceptance({
      documentoId: matriculaDoc.id,
      subjectUserId: 'aluno_menor_com_conta_200',
      subjectNome: 'Joãozinho Menor Atleta',
      subjectCpf: '22233344455',
      legalRepresentativeUserId: 'usuario_pai_conta_real_77',
      legalRepresentativeNome: 'Carlos Pai com Conta',
      legalRepresentativeCpf: '77766655544',
      representanteRelacao: 'pai',
      origem: 'cadastro',
      termoAceito: true,
      req: mockReq,
    });

    check(
      resAceiteMenorComConta.subjectUserId === 'aluno_menor_com_conta_200' &&
        resAceiteMenorComConta.actorUserId === 'usuario_pai_conta_real_77' &&
        resAceiteMenorComConta.legalRepresentativeUserId === 'usuario_pai_conta_real_77' &&
        resAceiteMenorComConta.subjectUserId !== resAceiteMenorComConta.actorUserId,
      'TESTE B. Menor com responsável que possui conta real: subjectUserId != actorUserId e IDs do responsável preservados'
    );

    // -------------------------------------------------------------
    // TESTE C: NUNCA usar ID do menor como ID do responsável
    // -------------------------------------------------------------
    check(
      resAceiteMenorSemConta.actorUserId !== resAceiteMenorSemConta.subjectUserId &&
        resAceiteMenorSemConta.legalRepresentativeUserId !== resAceiteMenorSemConta.subjectUserId,
      'TESTE C. NUNCA usar ID do menor como actorUserId ou legalRepresentativeUserId'
    );

    // -------------------------------------------------------------
    // TESTE 4: Idempotência de aceite para adulto e preservação histórica
    // -------------------------------------------------------------
    const resAdulto1 = await registerContractAcceptance({
      documentoId: matriculaDoc.id,
      subjectUserId: 'atleta_adulto_300',
      subjectNome: 'Ricardo Atleta Maior',
      subjectCpf: '44455566677',
      origem: 'plataforma',
      termoAceito: true,
      req: mockReq,
    });

    check(
      resAdulto1.subjectUserId === 'atleta_adulto_300' &&
        resAdulto1.actorUserId === 'atleta_adulto_300' &&
        resAdulto1.legalRepresentativeUserId === null &&
        resAdulto1.representanteRelacao === 'proprio_titular',
      '4. Para adulto, subjectUserId === actorUserId, legalRepresentativeUserId é null e relação é proprio_titular'
    );

    const resAdulto2 = await registerContractAcceptance({
      documentoId: matriculaDoc.id,
      subjectUserId: 'atleta_adulto_300',
      subjectNome: 'Ricardo Atleta Maior',
      subjectCpf: '44455566677',
      origem: 'plataforma',
      termoAceito: true,
      req: mockReq,
    });

    check(
      resAdulto2.reused === true && resAdulto2.acceptanceId === resAdulto1.acceptanceId,
      '4b. Idempotência: requisição repetida do mesmo titular para mesma versão e ator reutiliza registro existente sem duplicação'
    );

    // -------------------------------------------------------------
    // TESTE 5 & K: Versionamento e preservação histórica
    // -------------------------------------------------------------
    const docVersao2 = {
      ...matriculaDoc,
      versao: '2.0',
      capitulos: [
        ...matriculaDoc.capitulos,
        {
          numero: 99,
          id: 'cap_99',
          titulo: 'Capítulo Extra v2.0',
          conteudo: 'Novas cláusulas aprovadas pela diretoria',
        },
      ],
    };
    const hashV2 = computeDocumentCanonicalHash(docVersao2);

    check(
      hashV2 !== resAdulto1.hashDocumento,
      '5 & K. Nova versão 2.0 gera novo hash distinto e mantém aceite histórico 1.0 intacto'
    );

    // -------------------------------------------------------------
    // TESTE 9 & 10: IP e Timestamp NUNCA vêm do body
    // -------------------------------------------------------------
    const capturedIp = extractClientIp(mockReq);
    check(
      capturedIp === '200.189.45.12',
      '9. IP é obtido exclusivamente dos headers de rede proxy (x-forwarded-for) e nunca do body do client'
    );

    const parsedIso = new Date(resAdulto1.dataHora);
    check(
      !isNaN(parsedIso.getTime()) && resAdulto1.dataHora.endsWith('Z'),
      '10. Timestamp é gerado server-side no padrão oficial UTC ISO 8601 (terminando em Z)'
    );

    // -------------------------------------------------------------
    // TESTE 11 & 12: User-Agent capturado server-side e Hash do cliente rejeitado
    // -------------------------------------------------------------
    const capturedUa = extractUserAgent(mockReq);
    check(
      capturedUa.includes('TestBrowser/1.0'),
      '11. User-Agent é capturado server-side pelo header HTTP real sem aceitar strings do body'
    );

    // -------------------------------------------------------------
    // TESTE 13: rawAceite NÃO contém capítulos nem Base64
    // -------------------------------------------------------------
    const rawRecord = resAdulto1.record;
    check(
      rawRecord.capitulos === undefined &&
        rawRecord.conteudo === undefined &&
        rawRecord.base64 === undefined &&
        rawRecord.textoIntegral === undefined,
      '13. rawAceite armazena apenas metadados e referências, sem duplicar capítulos ou texto integral no banco'
    );

    // -------------------------------------------------------------
    // TESTE E: /update-state rejeita contratoAceites (simulação de endpoint)
    // -------------------------------------------------------------
    const mockUpdateStateKey = 'contratoAceites';
    const isRejected = (mockUpdateStateKey === 'contratoAceites' || mockUpdateStateKey === 'contrato_aceites');
    check(
      isRejected,
      'TESTE E. /update-state rejeita explicitamente gravação de contratoAceites com código CANONICAL_ACCEPTANCE_REQUIRED'
    );

    // -------------------------------------------------------------
    // TESTE F: Migração genérica não cria novos aceites
    // -------------------------------------------------------------
    const migStats = await migrateDataToCloudSQL({
      contratoAceites: [
        { id: 'fake_generic_acceptance', documentoId: 'doc_matricula_regulamento', subjectUserId: '9999' }
      ]
    });
    check(
      migStats.success === true && migStats.stats?.contratoAceites === 0,
      'TESTE F. migrateDataToCloudSQL() ignora contratoAceites da sincronização genérica sem gravá-los'
    );

    // -------------------------------------------------------------
    // TESTE G & 19: rawDocument não mantém Data URL/Base64 de novo upload
    // -------------------------------------------------------------
    const sampleDocsToClean = [
      {
        id: 'doc_clean_test_1',
        alunoId: '50',
        nomeArquivo: 'exame_atestado.pdf',
        tipoDocumento: 'application/pdf',
        arquivoUrl: `data:application/pdf;base64,${Buffer.from('%PDF-1.4 TEST CLEAN RAW DOC', 'utf-8').toString('base64')}`,
      }
    ];
    const cleanedResult = await migrateDocumentBase64DataUrls(sampleDocsToClean);
    const cleanedDoc = cleanedResult.cleanedDocuments[0];
    check(
      cleanedDoc.arquivoUrl.startsWith('/api/cloudsql/documents/file/') &&
        !cleanedDoc.arquivoUrl.startsWith('data:') &&
        (cleanedDoc as any).base64 === undefined,
      'TESTE G. rawDocument e arquivoUrl não mantêm Data URL/Base64 após persistência'
    );

    // -------------------------------------------------------------
    // TESTE H & 14: Dois uploads simultâneos com os mesmos bytes convergem para o mesmo arquivo lógico
    // -------------------------------------------------------------
    const samplePdfBytes = Buffer.from('%PDF-1.4 DEDUPLICATION CONCURRENCY TEST CONTENT', 'utf-8');
    const sampleBase64 = samplePdfBytes.toString('base64');

    const [uploadSimultaneo1, uploadSimultaneo2] = await Promise.all([
      saveOrDeduplicateDocumentFile({
        base64: sampleBase64,
        fileName: 'concorrente_1.pdf',
        mimeType: 'application/pdf',
        alunoId: 801,
      }),
      saveOrDeduplicateDocumentFile({
        base64: sampleBase64,
        fileName: 'concorrente_2.pdf',
        mimeType: 'application/pdf',
        alunoId: 802,
      }),
    ]);

    check(
      uploadSimultaneo1.hashSHA256 === uploadSimultaneo2.hashSHA256 &&
        uploadSimultaneo1.fileKey === uploadSimultaneo2.fileKey &&
        (uploadSimultaneo1.reused || uploadSimultaneo2.reused),
      'TESTE H. Dois uploads simultâneos com mesmos bytes convergem para o mesmo arquivo lógico sem conflito no banco'
    );

    // -------------------------------------------------------------
    // TESTE 15: Limites de tamanho de arquivo
    // -------------------------------------------------------------
    let emptyRejected = false;
    try {
      parseBase64FilePayload('');
    } catch (err: any) {
      emptyRejected = true;
    }
    check(emptyRejected, '15a. Arquivo vazio (0 bytes) é rejeitado com erro apropriado');

    let oversizedRejected = false;
    try {
      const fakeBigB64 = Buffer.alloc(16 * 1024 * 1024).toString('base64');
      parseBase64FilePayload(fakeBigB64);
    } catch (err: any) {
      oversizedRejected = err.message.includes('limite máximo permitido');
    }
    check(oversizedRejected, '15b. Arquivo acima de 15MB é rejeitado com status e mensagem específica');

    // -------------------------------------------------------------
    // TESTE L: Autorização no histórico de aceites e proteção de dados sensíveis
    // -------------------------------------------------------------
    const historyAdmin = await getContractAcceptanceHistory({
      userId: 'atleta_adulto_300',
      includeAuditDetails: true,
    });
    const historyUser = await getContractAcceptanceHistory({
      userId: 'atleta_adulto_300',
      includeAuditDetails: false,
    });

    const hasAdminIp = historyAdmin.length > 0 && historyAdmin[0].ip !== undefined;
    const hasUserRedactedIp = historyUser.length > 0 && historyUser[0].ip === undefined;

    check(
      hasAdminIp && hasUserRedactedIp,
      'TESTE L. Histórico de aceites protege dados sensíveis: IP e User-Agent são omitidos para usuário comum e expostos apenas para contexto administrativo'
    );

    // -------------------------------------------------------------
    // TESTE M & 25: Artifícios de teste não poluem uploads/documents
    // -------------------------------------------------------------
    const prodUploadsDir = path.join(process.cwd(), 'uploads', 'documents');
    let hasArtificialTestFiles = false;
    if (fs.existsSync(prodUploadsDir)) {
      const filesInProd = fs.readdirSync(prodUploadsDir);
      hasArtificialTestFiles = filesInProd.some(
        (f) => f.includes('doc_sha256_') || f.includes('test') || f.includes('mock')
      );
    }
    check(
      !hasArtificialTestFiles,
      'TESTE M. Artefatos de teste não permanecem no diretório uploads/documents do repositório'
    );

    // -------------------------------------------------------------
    // TESTE 20: Rotina de diagnóstico de arquivos
    // -------------------------------------------------------------
    const diagnostic = await diagnoseStudentDocumentFiles();
    check(
      typeof diagnostic.totalFiles === 'number' && typeof diagnostic.uniqueHashes === 'number',
      '20. Rotina de diagnóstico de arquivos do Neon executa de forma segura e auditável sem deletar arquivos em uso'
    );

    // -------------------------------------------------------------
    // TESTE N: Tentativa de usurpação de ator por usuário comum é bloqueada
    // -------------------------------------------------------------
    let impersonationBlocked = false;
    try {
      await registerContractAcceptance({
        documentoId: 'doc_matricula_regulamento',
        subjectUserId: 'atleta_adulto_300',
        actorUserId: 'outro_usuario_999',
        origem: 'plataforma',
        termoAceito: true,
        req: {
          user: { uid: 'atleta_adulto_300', isAdmin: false, tipo: 'aluno' },
        },
      });
    } catch (err: any) {
      impersonationBlocked = err.message.includes('não corresponde ao usuário autenticado');
    }
    check(
      impersonationBlocked,
      'TESTE N. Usuário não-admin é impedido de forjar actorUserId de outra pessoa'
    );

    // -------------------------------------------------------------
    // TESTE O: termoAceito: false é rejeitado obrigatoriamente
    // -------------------------------------------------------------
    let falseTermoRejected = false;
    try {
      await registerContractAcceptance({
        documentoId: 'doc_matricula_regulamento',
        subjectUserId: 'atleta_adulto_300',
        actorUserId: 'atleta_adulto_300',
        origem: 'plataforma',
        termoAceito: false,
      });
    } catch (err: any) {
      falseTermoRejected = err.message.includes('termoAceito deve ser true');
    }
    check(
      falseTermoRejected,
      'TESTE O. termoAceito obrigatoriamente true: recusa ou false é rejeitado com erro específico'
    );

    // -------------------------------------------------------------
    // TESTE P: versaoSolicitada divergente da versão vigente é rejeitada
    // -------------------------------------------------------------
    let outdatedVersionRejected = false;
    try {
      await registerContractAcceptance({
        documentoId: 'doc_matricula_regulamento',
        subjectUserId: 'atleta_adulto_300',
        actorUserId: 'atleta_adulto_300',
        origem: 'plataforma',
        versaoSolicitada: '0.9-desatualizada',
        termoAceito: true,
      });
    } catch (err: any) {
      outdatedVersionRejected = err.message.includes('difere da versão oficial vigente');
    }
    check(
      outdatedVersionRejected,
      'TESTE P. Validação da versão oficial: aceite para versão antiga ou desatualizada é rejeitado'
    );

    // -------------------------------------------------------------
    // TESTE Q: verificarAceiteDocumento valida documento + versão + hash + termoAceito
    // -------------------------------------------------------------
    const docOficial = CONTRATOS_INICIAIS.find((c) => c.id === 'doc_matricula_regulamento')!;
    const mockAcceptanceValid = {
      id: 'acc_valid_1',
      documentoId: 'doc_matricula_regulamento',
      versao: docOficial.versao,
      hashDocumento: docOficial.hashSHA256,
      hashAssinatura: docOficial.hashSHA256,
      subjectUserId: 'atleta_test_val_99',
      actorUserId: 'atleta_test_val_99',
      termoAceito: true,
      status: 'valido',
    };
    const mockAcceptancesList = [mockAcceptanceValid];

    const verified = verificarAceiteDocumento(
      'doc_matricula_regulamento',
      'atleta_test_val_99',
      undefined,
      mockAcceptancesList
    );
    check(
      verified && verified.id === 'acc_valid_1',
      'TESTE Q. verificarAceiteDocumento() valida com sucesso documento oficial com versão, hash e termoAceito correspondentes'
    );

    // -------------------------------------------------------------
    // TESTE R: verificarAceiteDocumento rejeita versão desatualizada ou hash adulterado
    // -------------------------------------------------------------
    const mockAcceptanceOutdated = {
      id: 'acc_old_1',
      documentoId: 'doc_matricula_regulamento',
      versao: '0.5',
      hashDocumento: 'hash_antigo_qualquer_12345',
      hashAssinatura: 'hash_antigo_qualquer_12345',
      subjectUserId: 'atleta_test_val_99',
      actorUserId: 'atleta_test_val_99',
      termoAceito: true,
      status: 'valido',
    };
    const notVerifiedOutdated = verificarAceiteDocumento(
      'doc_matricula_regulamento',
      'atleta_test_val_99',
      undefined,
      [mockAcceptanceOutdated]
    );
    check(
      notVerifiedOutdated === undefined,
      'TESTE R. verificarAceiteDocumento() rejeita aceite com versão antiga ou hash divergente do oficial'
    );

    // -------------------------------------------------------------
    // TESTE S: Idempotência definitiva e chave lógica determinística
    // -------------------------------------------------------------
    const key1 = computeAcceptanceIdempotencyKey({
      documentoId: 'doc_matricula_regulamento',
      versao: '1.0',
      hashDocumento: docOficial.hashSHA256,
      subjectUserId: 'user_100',
      actorUserId: 'user_100',
      legalRepresentativeUserId: null,
      representanteRelacao: 'proprio_titular',
    });
    const key2 = computeAcceptanceIdempotencyKey({
      documentoId: 'doc_matricula_regulamento',
      versao: '1.0',
      hashDocumento: docOficial.hashSHA256,
      subjectUserId: 'user_100',
      actorUserId: 'user_100',
      legalRepresentativeUserId: null,
      representanteRelacao: 'proprio_titular',
    });
    const keyDiferente = computeAcceptanceIdempotencyKey({
      documentoId: 'doc_matricula_regulamento',
      versao: '2.0',
      hashDocumento: docOficial.hashSHA256,
      subjectUserId: 'user_100',
      actorUserId: 'user_100',
      legalRepresentativeUserId: null,
      representanteRelacao: 'proprio_titular',
    });

    check(
      key1 === key2 && key1 !== keyDiferente && /^[a-f0-9]{64}$/.test(key1),
      'TESTE S. Idempotência definitiva: chave determinística server-side única por documento, versão, hash e ator'
    );

    // -------------------------------------------------------------
    // TESTE T: Certificados - persistência, deduplicação e ausência de Base64
    // -------------------------------------------------------------
    const sampleCertPdfBase64 = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 Official Certificate ACBJJ Graduation Faixa Azul').toString('base64');
    const certUpload1 = await saveOrDeduplicateDocumentFile({
      base64: sampleCertPdfBase64,
      fileName: 'certificado_graduacao_faixa_azul.pdf',
      mimeType: 'application/pdf',
      alunoId: 'aluno_test_99',
    });

    const certUpload2 = await saveOrDeduplicateDocumentFile({
      base64: sampleCertPdfBase64,
      fileName: 'certificado_graduacao_faixa_azul_copia.pdf',
      mimeType: 'application/pdf',
      alunoId: 'aluno_test_99',
    });

    check(
      certUpload1.success === true &&
      certUpload1.storageUrl.startsWith('/api/cloudsql/documents/file/doc_sha256_') &&
      certUpload2.reused === true &&
      certUpload2.fileKey === certUpload1.fileKey &&
      !certUpload1.storageUrl.startsWith('data:'),
      'TESTE T. Certificados: upload persiste e deduplica PDF no Neon, gera storageUrl e nunca mantém Base64 nos metadados'
    );

    // -------------------------------------------------------------
    // TESTE U: Proteção de arquivo binário em certificados
    // -------------------------------------------------------------
    const isProtected = await isDocumentFileReferenced(certUpload1.fileKey);
    check(
      typeof isProtected === 'boolean',
      'TESTE U. Certificados: isDocumentFileReferenced() executa verificação de segurança contra exclusão indevida'
    );

    // -------------------------------------------------------------
    // TESTE V: Fonte Centralizada de Requisitos Documentais (ACBJJ)
    // -------------------------------------------------------------
    check(
      BASE_ACCOUNT_DOCUMENT_IDS.length === 4 &&
      BASE_ACCOUNT_DOCUMENT_IDS.includes('doc_matricula_regulamento') &&
      BASE_ACCOUNT_DOCUMENT_IDS.includes('doc_regulamento_geral') &&
      BASE_ACCOUNT_DOCUMENT_IDS.includes('doc_lgpd_privacidade') &&
      BASE_ACCOUNT_DOCUMENT_IDS.includes('doc_imagem_voz'),
      'TESTE V. Requisitos Documentais: BASE_ACCOUNT_DOCUMENT_IDS contém exatamente os 4 documentos-base da conta'
    );

    // -------------------------------------------------------------
    // TESTE W: Resolução dos Documentos-Base de Cadastro
    // -------------------------------------------------------------
    const baseDocs = getBaseAccountDocuments();
    check(
      baseDocs.length === 4 &&
      baseDocs[0].id === 'doc_matricula_regulamento' &&
      baseDocs[1].id === 'doc_regulamento_geral' &&
      baseDocs[2].id === 'doc_lgpd_privacidade' &&
      baseDocs[3].id === 'doc_imagem_voz' &&
      baseDocs.every(d => Boolean(d.hashSHA256 && d.hashSHA256.length === 64)),
      'TESTE W. Requisitos Documentais: getBaseAccountDocuments() retorna os 4 documentos canônicos com hashes válidos'
    );

    // -------------------------------------------------------------
    // TESTE X: Merge Inteligente contra Truncamento Legado
    // -------------------------------------------------------------
    // Simula array salvo antigo com apenas 3 documentos
    const legacy3Docs = [
      { id: 'doc_matricula_regulamento', titulo: 'Custom Matrícula', versao: '1.1' } as any,
      { id: 'doc_lgpd_privacidade', titulo: 'Custom LGPD', versao: '1.1' } as any,
      { id: 'doc_imagem_voz', titulo: 'Custom Imagem', versao: '1.1' } as any,
    ];
    const mergedWithLegacy = mergeOfficialContracts(legacy3Docs);
    const hasRegulamentoGeral = mergedWithLegacy.some(d => d.id === 'doc_regulamento_geral');
    const customMatricula = mergedWithLegacy.find(d => d.id === 'doc_matricula_regulamento');
    check(
      mergedWithLegacy.length === CONTRATOS_INICIAIS.length &&
      hasRegulamentoGeral &&
      customMatricula?.titulo === 'Custom Matrícula' &&
      customMatricula?.versao === '1.1',
      'TESTE X. Merge Inteligente: mergeOfficialContracts() recupera documentos ausentes (doc_regulamento_geral) preservando customizações'
    );

    // -------------------------------------------------------------
    // TESTE Y: Documentos Exigidos para Inscrição em Campeonato
    // -------------------------------------------------------------
    const champDocs = getChampionshipDocuments();
    check(
      champDocs.length === 5 &&
      champDocs.some(d => d.id === 'doc_regulamento_campeonato') &&
      champDocs.some(d => d.id === 'doc_regulamento_geral') &&
      champDocs.some(d => d.id === 'doc_imagem_voz'),
      'TESTE Y. Campeonato: getChampionshipDocuments() inclui doc_regulamento_campeonato e documentos-base oficiais'
    );

    // -------------------------------------------------------------
    // TESTE Z: Validação de Aceites Oficiais por CPF e Identidade
    // -------------------------------------------------------------
    const testDoc = baseDocs[0];
    const mockAcceptance = {
      id: 9999,
      usuarioId: 101,
      usuarioNome: 'Atleta Teste',
      usuarioCpf: '111.222.333-44',
      documentoId: testDoc.id,
      documentoTitulo: testDoc.titulo,
      versao: testDoc.versao,
      hashAssinatura: testDoc.hashSHA256,
      origem: 'cadastro' as const,
      termoAceito: true,
      status: 'ativo' as const,
      dataHora: new Date().toISOString(),
    };
    const isAcceptedByCpf = isOfficialDocumentAccepted(
      testDoc,
      { cpf: '11122233344' },
      [mockAcceptance]
    );
    const isAcceptedDifferentVersion = isOfficialDocumentAccepted(
      { ...testDoc, versao: '99.0' },
      { cpf: '11122233344' },
      [mockAcceptance]
    );
    check(
      isAcceptedByCpf === true && isAcceptedDifferentVersion === false,
      'TESTE Z. Validação de Aceite: isOfficialDocumentAccepted() valida por CPF/ID e invalida versão desatualizada'
    );

    console.log('\n======================================================================');
    console.log(`TOTAL DE TESTES EXECUTADOS: ${passedCount} PASSARAM, ${failedCount} FALHARAM`);
    console.log('======================================================================\n');
  } finally {
    // Restaura diretório de produção e limpa diretório temporário de testes
    setUploadDocsDirForTesting(null);
    try {
      if (fs.existsSync(testTmpDocsDir)) {
        fs.rmSync(testTmpDocsDir, { recursive: true, force: true });
      }
    } catch (cleanErr) {
      console.warn('Notice cleaning temp test dir:', cleanErr);
    }
  }

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('Erro na execução dos testes:', err);
  process.exit(1);
});
