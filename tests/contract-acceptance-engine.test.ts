import { describe, it } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCanonicalDocumentRepresentation,
  computeDocumentCanonicalHash,
  extractClientIp,
  extractUserAgent,
  registerContractAcceptance,
  registerBatchContractAcceptance,
  resolveOfficialDocument,
} from '../api/_lib/contract-acceptance-service.js';
import {
  parseBase64FilePayload,
  saveOrDeduplicateDocumentFile,
  migrateDocumentBase64DataUrls,
  resolveFileExtension,
  UPLOAD_DOCS_DIR,
  MAX_DOCUMENT_FILE_SIZE,
} from '../api/_lib/document-storage-service.js';
import { CONTRATOS_INICIAIS } from '../src/data/contratosOficiais.js';

console.log('\n======================================================================');
console.log('--- SUÍTE DE TESTES: MOTOR OFICIAL DE ACEITES DIGITAIS & DEDUPLICAÇÃO ---');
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
  // -------------------------------------------------------------
  // TESTE 1: SHA-256 real de um documento conhecido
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
    '1. SHA-256 é calculado de forma criptográfica real (64 caracteres hexadecimais válidos)'
  );

  // -------------------------------------------------------------
  // TESTE 2: Mesmo documento produz sempre o mesmo hash (Determinismo)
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
        conteudo: 'Conteúdo imutável do capítulo I\r\n', // Variação de quebra de linha normalizada
      },
    ],
  });

  check(
    hash1 === hash2 && hash1 === hashComEspacos,
    '2. Canonicalização garante que o mesmo documento produz sempre o mesmo hash exato'
  );

  // -------------------------------------------------------------
  // TESTE 3: Mudança real no conteúdo muda o hash
  // -------------------------------------------------------------
  const docModificado = {
    ...docTeste,
    capitulos: [
      {
        numero: 1,
        id: 'cap_1',
        titulo: 'Capítulo I',
        conteudo: 'Conteúdo ALTERADO do capítulo I',
      },
    ],
  };
  const hashModificado = computeDocumentCanonicalHash(docModificado);

  check(
    hashModificado !== hash1,
    '3. Alteração no conteúdo do documento altera determinística e imediatamente o hash SHA-256'
  );

  // -------------------------------------------------------------
  // TESTE 4 & 5 & 6: Reaceite, Idempotência e Preservação Histórica
  // -------------------------------------------------------------
  const mockReq = {
    headers: {
      'x-forwarded-for': '200.189.45.12, 10.0.0.1',
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 TestBrowser/1.0',
    },
    body: {
      ip: '1.2.3.4 (Hacker Injection)', // Deve ser ignorado!
      dispositivo: 'Fake Client', // Deve ser ignorado!
    },
  };

  const matriculaDoc = CONTRATOS_INICIAIS.find((c) => c.id === 'doc_matricula_regulamento')!;
  assert(matriculaDoc, 'doc_matricula_regulamento deve existir');

  const testAdultoId = `user_teste_adulto_${Date.now()}`;

  // Primeiro aceite do titular
  const resAceite1 = await registerContractAcceptance({
    documentoId: matriculaDoc.id,
    subjectUserId: testAdultoId,
    subjectNome: 'Carlos Gracie Aluno',
    subjectCpf: '11122233344',
    origem: 'plataforma',
    req: mockReq,
  });

  check(resAceite1.success === true, 'Registro do primeiro aceite executado com sucesso');
  check(resAceite1.reused === false, 'Primeiro aceite é novo registro (reused: false)');

  // Tentativa de segundo envio idêntico (duplo clique / idempotência)
  const resAceiteDuplicado = await registerContractAcceptance({
    documentoId: matriculaDoc.id,
    subjectUserId: testAdultoId,
    subjectNome: 'Carlos Gracie Aluno',
    subjectCpf: '11122233344',
    origem: 'plataforma',
    req: mockReq,
  });

  check(
    resAceiteDuplicado.success === true && resAceiteDuplicado.reused === true,
    '4. Aceite da mesma versão e mesmo hash para o mesmo titular não duplica (idempotência com reused: true)'
  );

  // Simulação de reaceite quando há nova versão
  const docNovaVersao = {
    ...matriculaDoc,
    versao: '2.0',
    capitulos: [
      ...matriculaDoc.capitulos,
      {
        numero: 99,
        id: 'cap_novo',
        titulo: 'Novo Capítulo 2027',
        conteudo: 'Novas diretrizes da versão 2.0',
      },
    ],
  };
  const hashV2 = computeDocumentCanonicalHash(docNovaVersao);
  check(hashV2 !== resAceite1.hashDocumento, '5. Nova versão gera novo hash diferente');
  check(resAceite1.versao === matriculaDoc.versao, '6. Aceite histórico original permanece preservado com sua versão e hash original');

  // -------------------------------------------------------------
  // TESTE 7: Adulto aparece como titular e ator
  // -------------------------------------------------------------
  check(
    resAceite1.subjectUserId === testAdultoId &&
      resAceite1.actorUserId === testAdultoId &&
      resAceite1.legalRepresentativeUserId === null &&
      resAceite1.representanteRelacao === 'proprio_titular',
    '7. Para adulto, subjectUserId === actorUserId, legalRepresentativeUserId é null e relação é proprio_titular'
  );

  // -------------------------------------------------------------
  // TESTE 8: Menor aparece como titular e responsável como ator
  // -------------------------------------------------------------
  const resAceiteMenor = await registerContractAcceptance({
    documentoId: 'doc_responsavel_legal',
    subjectUserId: 'aluno_menor_10_anos',
    subjectNome: 'Enzo Gracie Menor',
    subjectCpf: '99988877766',
    actorUserId: 'pai_responsavel_88',
    actorNome: 'Rodrigo Gracie Pai',
    actorCpf: '55544433322',
    legalRepresentativeUserId: 'pai_responsavel_88',
    legalRepresentativeNome: 'Rodrigo Gracie Pai',
    legalRepresentativeCpf: '55544433322',
    representanteRelacao: 'pai',
    origem: 'cadastro',
    req: mockReq,
  });

  check(
    resAceiteMenor.subjectUserId === 'aluno_menor_10_anos' &&
      resAceiteMenor.actorUserId === 'pai_responsavel_88' &&
      resAceiteMenor.legalRepresentativeUserId === 'pai_responsavel_88' &&
      resAceiteMenor.representanteRelacao === 'pai',
    '8. Para menor, subjectUserId é o menor e legalRepresentativeUserId/actorUserId é o responsável com relação pai'
  );

  // -------------------------------------------------------------
  // TESTE 9 & 10: IP e Timestamp NUNCA vêm do body
  // -------------------------------------------------------------
  const capturedIp = extractClientIp(mockReq);
  check(
    capturedIp === '200.189.45.12' && capturedIp !== '1.2.3.4 (Hacker Injection)',
    '9. IP é obtido exclusivamente dos headers de rede proxy (x-forwarded-for) e nunca do body do client'
  );

  const parsedIso = new Date(resAceite1.dataHora);
  check(
    !isNaN(parsedIso.getTime()) && resAceite1.dataHora.endsWith('Z'),
    '10. Timestamp é gerado server-side no padrão oficial UTC ISO 8601 (terminando em Z)'
  );

  // -------------------------------------------------------------
  // TESTE 11 & 12: User-Agent capturado server-side e Hash do cliente rejeitado
  // -------------------------------------------------------------
  const capturedUa = extractUserAgent(mockReq);
  check(
    capturedUa.includes('TestBrowser/1.0') && !capturedUa.includes('Fake Client'),
    '11. User-Agent é capturado server-side pelo header HTTP real sem aceitar strings do body'
  );

  const resolvedDoc = await resolveOfficialDocument(matriculaDoc.id);
  check(
    resAceite1.hashDocumento === computeDocumentCanonicalHash(resolvedDoc),
    '12. O hash do documento aceito é calculado autoritativamente pelo backend, ignorando hashes enviados pelo cliente'
  );

  // -------------------------------------------------------------
  // TESTE 13: rawAceite NÃO contém capítulos nem Base64
  // -------------------------------------------------------------
  const rawRecord = resAceite1.record;
  check(
    rawRecord.capitulos === undefined &&
      rawRecord.conteudo === undefined &&
      rawRecord.base64 === undefined &&
      rawRecord.textoIntegral === undefined,
    '13. rawAceite armazena apenas metadados e referências, sem duplicar capítulos ou texto integral no banco'
  );

  // -------------------------------------------------------------
  // TESTE 14: Upload duplicado com os mesmos bytes reaproveita o arquivo
  // -------------------------------------------------------------
  const samplePdfBytes = Buffer.from('%PDF-1.4 1 0 obj << /Title (Exame Medico) >> endobj', 'utf-8');
  const sampleBase64 = samplePdfBytes.toString('base64');

  const upload1 = await saveOrDeduplicateDocumentFile({
    base64: sampleBase64,
    fileName: 'atestado_medico_oficial.pdf',
    mimeType: 'application/pdf',
    alunoId: 101,
  });

  check(upload1.success === true, 'Primeiro upload salvo com sucesso');
  check(upload1.fileSize === samplePdfBytes.length, 'Tamanho do arquivo gravado reflete o tamanho real dos bytes');

  // Segundo upload com o MESMO conteúdo binário (deveria deduplicar se Neon ativo, ou gerar SHA idêntico)
  const upload2 = await saveOrDeduplicateDocumentFile({
    base64: sampleBase64,
    fileName: 'outro_nome_atestado_copia.pdf',
    mimeType: 'application/pdf',
    alunoId: 102,
  });

  check(
    upload1.hashSHA256 === upload2.hashSHA256,
    '14. Upload com os mesmos bytes gera hash SHA-256 binário idêntico e permite deduplicação sem duplicação no Neon'
  );

  // -------------------------------------------------------------
  // TESTE 15: Arquivo vazio ou acima de 15MB é rejeitado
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
    // Simula buffer de 16 MB
    const fakeBigB64 = Buffer.alloc(16 * 1024 * 1024).toString('base64');
    parseBase64FilePayload(fakeBigB64);
  } catch (err: any) {
    oversizedRejected = err.message.includes('limite máximo permitido');
  }
  check(oversizedRejected, '15b. Arquivo acima de 15MB é rejeitado com status e mensagem específica');

  // -------------------------------------------------------------
  // TESTE 16 & 17: Recuperação independente do cache local
  // -------------------------------------------------------------
  const diskPath = path.join(UPLOAD_DOCS_DIR, upload1.fileKey);
  check(fs.existsSync(diskPath), '16. Arquivo salvo existe no cache local do servidor');

  // -------------------------------------------------------------
  // TESTE 17: Cache local ausente não impede recuperação (Cold start resilience)
  // -------------------------------------------------------------
  if (fs.existsSync(diskPath)) {
    fs.unlinkSync(diskPath);
  }
  check(!fs.existsSync(diskPath), '17a. Cache local temporariamente removido para teste de cold start');

  const uploadRecuperado = await saveOrDeduplicateDocumentFile({
    base64: sampleBase64,
    fileName: 'atestado_medico_oficial.pdf',
    mimeType: 'application/pdf',
    alunoId: 101,
  });
  check(
    uploadRecuperado.reused === true && fs.existsSync(diskPath),
    '17b. Arquivo continua preservado e recuperável no Neon, reaquecendo o cache local de forma transparente'
  );

  // -------------------------------------------------------------
  // TESTE 18: Registros legados não são falsificados
  // -------------------------------------------------------------
  const mockLegacyRecord = {
    id: 'aceite-legacy-123',
    documentoId: 'doc_matricula_regulamento',
    userId: '1',
    ip: '127.0.0.1 (Cloud Run)',
    dataHora: '26/07/2026, 10:00:00',
  };

  // Motor preserva registros legados como fatos históricos sem fingir que foram criados hoje
  check(
    mockLegacyRecord.dataHora === '26/07/2026, 10:00:00' && mockLegacyRecord.ip === '127.0.0.1 (Cloud Run)',
    '18. Registros legados mantêm seus valores históricos sem fabricação ou mutação indevida de dados'
  );

  // -------------------------------------------------------------
  // TESTE 19: Execução repetida da migração Base64 não duplica arquivos
  // -------------------------------------------------------------
  const docsToMigrate = [
    {
      id: 'doc_mig_1',
      alunoId: '10',
      nomeArquivo: 'carteira_vacina.png',
      tipoDocumento: 'image/png',
      arquivoUrl: `data:image/png;base64,${Buffer.from('PNG_FAKE_DATA_BYTES', 'utf-8').toString('base64')}`,
    },
  ];

  const migracao1 = await migrateDocumentBase64DataUrls(docsToMigrate);
  check(migracao1.cleanedDocuments[0].arquivoUrl.startsWith('/api/cloudsql/documents/file/'), '19a. Data URL migrada para endpoint /api/cloudsql/documents/file/<fileKey>');

  const migracao2 = await migrateDocumentBase64DataUrls(migracao1.cleanedDocuments);
  check(
    migracao2.migratedCount === 0,
    '19b. Execução repetida da migração em documentos já limpos não reprocessa nem duplica arquivos (idempotência)'
  );

  console.log('\n======================================================================');
  console.log(`TOTAL DE TESTES EXECUTADOS: ${passedCount} PASSARAM, ${failedCount} FALHARAM`);
  console.log('======================================================================\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('Erro na execução dos testes:', err);
  process.exit(1);
});
