// [ACBJJ Oficial] Storage Unificado e Deduplicação Atômica por Hash SHA-256 no Neon
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { eq, or } from 'drizzle-orm';
import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';

let customUploadDocsDir: string | null = null;

/**
 * Determina se o cache local em disco deve ser utilizado.
 * Em ambientes serverless de produção (como Vercel) o sistema de arquivos raiz é read-only (/var/task),
 * portanto o cache local é desabilitado e a persistência opera exclusivamente via Neon.
 */
export function isLocalDiskCacheEnabled(): boolean {
  if (customUploadDocsDir) return true;
  if (process.env.DOCS_UPLOAD_DIR) return true;
  const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  const isProd = process.env.NODE_ENV === 'production';
  return !isVercel && !isProd;
}

export function getUploadDocsDir(): string {
  if (customUploadDocsDir) return customUploadDocsDir;
  return process.env.DOCS_UPLOAD_DIR || path.join(process.cwd(), 'uploads', 'documents');
}

export function setUploadDocsDirForTesting(dir?: string | null): void {
  customUploadDocsDir = dir || null;
  if (customUploadDocsDir) {
    const targetDir = getUploadDocsDir();
    try {
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
    } catch (e) {
      console.warn('[Doc Storage] Notice creating test documents directory:', e);
    }
  }
}

export const UPLOAD_DOCS_DIR = path.join(process.cwd(), 'uploads', 'documents');
if (isLocalDiskCacheEnabled()) {
  try {
    const defaultDir = getUploadDocsDir();
    if (!fs.existsSync(defaultDir)) {
      fs.mkdirSync(defaultDir, { recursive: true });
    }
  } catch (e) {
    console.warn('[Doc Storage] Notice creating documents directory:', e);
  }
}

export const MAX_DOCUMENT_FILE_SIZE = 15 * 1024 * 1024; // 15 MB

export interface SaveDocumentFileInput {
  base64: string;
  fileName?: string;
  mimeType?: string;
  alunoId?: string | number;
  documentId?: string;
}

export interface SaveDocumentFileResult {
  success: boolean;
  reused: boolean;
  fileKey: string;
  storageUrl: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  hashSHA256: string;
  persistent: boolean;
  error?: string;
}

/**
 * Determina a extensão do arquivo a partir do nome ou MIME type.
 */
export function resolveFileExtension(fileName?: string, mimeType?: string): string {
  if (fileName && fileName.includes('.')) {
    return path.extname(fileName).toLowerCase();
  }
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('pdf')) return '.pdf';
  if (mime.includes('jpeg') || mime.includes('jpg')) return '.jpg';
  if (mime.includes('png')) return '.png';
  if (mime.includes('webp')) return '.webp';
  if (mime.includes('svg')) return '.svg';
  return '.bin';
}

/**
 * Extrai o buffer puro e o MIME type a partir de uma string Base64 ou Data URL.
 */
export function parseBase64FilePayload(
  rawBase64: string,
  declaredMime?: string
): { buffer: Buffer; cleanBase64: string; mimeType: string } {
  if (!rawBase64 || typeof rawBase64 !== 'string') {
    throw new Error('Arquivo Base64 é obrigatório');
  }

  let cleanBase64 = rawBase64;
  let detectedMime = declaredMime || 'application/octet-stream';

  if (rawBase64.startsWith('data:')) {
    const parts = rawBase64.split(';base64,');
    if (parts.length === 2) {
      detectedMime = parts[0].replace('data:', '') || detectedMime;
      cleanBase64 = parts[1];
    }
  }

  // Remove quebras de linha e espaços acidentais no Base64
  cleanBase64 = cleanBase64.replace(/\s+/g, '');

  if (cleanBase64.length === 0) {
    throw new Error('O arquivo enviado está vazio (0 bytes)');
  }

  // Valida sintaxe estrita de Base64
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    throw new Error('Payload Base64 inválido: contém caracteres ilegais para codificação Base64');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('O arquivo enviado está vazio (0 bytes)');
  }

  if (buffer.length > MAX_DOCUMENT_FILE_SIZE) {
    throw new Error(`Arquivo excede o limite máximo permitido de ${MAX_DOCUMENT_FILE_SIZE / (1024 * 1024)}MB`);
  }

  // Validação e detecção de assinatura binária real (Magic Numbers)
  let verifiedMime = detectedMime;
  if (buffer.length >= 4) {
    const headerAscii = buffer.subarray(0, 5).toString('ascii');
    if (headerAscii.startsWith('%PDF')) {
      verifiedMime = 'application/pdf';
    } else if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      verifiedMime = 'image/png';
    } else if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      verifiedMime = 'image/jpeg';
    } else if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
      verifiedMime = 'image/webp';
    }
  }

  // Se o client declarou explicitamente ser PDF mas os bytes não contêm o cabeçalho PDF
  if ((detectedMime.includes('pdf') || detectedMime === 'application/pdf') && buffer.length > 50) {
    if (!buffer.subarray(0, 1024).toString('ascii').includes('%PDF')) {
      throw new Error('Assinatura binária incompatível com formato PDF (cabeçalho %PDF ausente ou corrompido)');
    }
  }

  return { buffer, cleanBase64, mimeType: verifiedMime };
}

/**
 * SERVIÇO DE SALVAMENTO E DEDUPLICAÇÃO DE ARQUIVOS DE DOCUMENTOS NO NEON
 * 
 * Regra Arquitetural Obrigatória (Seções 16 e 17):
 * O mesmo conteúdo binário NUNCA deve ser gravado repetidamente no Neon.
 * 
 * 1. Converte Base64 para Buffer e valida limite de 15MB
 * 2. Calcula SHA-256 dos bytes reais
 * 3. Procura no banco se já existe arquivo com o mesmo hash
 * 4. Se existir, reutiliza o fileKey existente sem gravar nova cópia de Base64
 * 5. Se não existir, gera fileKey derivado do hash e persiste
 * 6. Grava em cache local como camada auxiliar (sem depender dele para durabilidade)
 */
export async function saveOrDeduplicateDocumentFile(
  input: SaveDocumentFileInput
): Promise<SaveDocumentFileResult> {
  const { buffer, cleanBase64, mimeType } = parseBase64FilePayload(input.base64, input.mimeType);
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const ext = resolveFileExtension(input.fileName, mimeType);
  const effectiveFileName = input.fileName || `documento_${hash.substring(0, 8)}${ext}`;

  // 1. Checagem de deduplicação no banco Neon
  if (isDatabaseUrlConfigured) {
    try {
      const existingRows = await db
        .select()
        .from(schema.studentDocumentFiles)
        .where(eq(schema.studentDocumentFiles.hashSHA256, hash))
        .limit(1);

      if (existingRows.length > 0 && existingRows[0]) {
        const existing = existingRows[0];
        const existingKey = existing.fileKey;
        const activeDir = getUploadDocsDir();
        const filePath = path.join(activeDir, path.basename(existingKey));

        // Assegura cache local se estiver em desenvolvimento e ausente por cold start
        if (isLocalDiskCacheEnabled()) {
          try {
            if (!fs.existsSync(filePath)) {
              if (!fs.existsSync(activeDir)) {
                fs.mkdirSync(activeDir, { recursive: true });
              }
              await fs.promises.writeFile(filePath, buffer);
            }
          } catch (cacheErr) {
            console.warn('[Doc Storage] Local cache warm notice (continuing to Neon):', cacheErr);
          }
        }

        return {
          success: true,
          reused: true,
          fileKey: existingKey,
          storageUrl: `/api/cloudsql/documents/file/${existingKey}`,
          fileName: existing.fileName || effectiveFileName,
          mimeType: existing.mimeType || mimeType,
          fileSize: existing.fileSize || buffer.length,
          hashSHA256: hash,
          persistent: true,
        };
      }
    } catch (dbErr) {
      console.warn('[Doc Storage] Notice querying existing file hash in Neon:', dbErr);
    }
  }

  // 2. Novo arquivo binário: chave canônica determinística derivada do SHA-256
  const fileKey = `doc_sha256_${hash.substring(0, 16)}_${Date.now()}${ext}`;
  const activeDir = getUploadDocsDir();
  const filePath = path.join(activeDir, fileKey);

  // Cache local em disco (opcional, somente em desenvolvimento/local)
  if (isLocalDiskCacheEnabled()) {
    try {
      if (!fs.existsSync(activeDir)) {
        fs.mkdirSync(activeDir, { recursive: true });
      }
      await fs.promises.writeFile(filePath, buffer);
    } catch (fsErr) {
      console.warn('[Doc Storage] Disk write warning (continuing to Neon):', fsErr);
    }
  }

  // Persistência canônica durável no Neon
  let persistent = false;
  if (isDatabaseUrlConfigured) {
    try {
      await db.insert(schema.studentDocumentFiles)
        .values({
          fileKey,
          fileName: effectiveFileName,
          mimeType,
          fileSize: buffer.length,
          hashSHA256: hash,
          dataBase64: cleanBase64,
          createdAt: new Date(),
        });
      persistent = true;
    } catch (persistErr: any) {
      // Proteção contra condição de corrida concorrente:
      // Se duas requisições simultâneas tentarem inserir o mesmo hash_sha256,
      // a restrição UNIQUE dispara código 23505.
      const errCode = persistErr?.code || persistErr?.cause?.code;
      if (errCode === '23505' || String(persistErr?.message).includes('unique') || String(persistErr?.message).includes('duplicate key')) {
        console.log('[Doc Storage] Concorrência detectada em inserção de hash idêntico, reutilizando arquivo canônico:', hash);
        const canonRows = await db
          .select()
          .from(schema.studentDocumentFiles)
          .where(eq(schema.studentDocumentFiles.hashSHA256, hash))
          .limit(1);

        if (canonRows.length > 0 && canonRows[0]) {
          const canon = canonRows[0];
          return {
            success: true,
            reused: true,
            fileKey: canon.fileKey,
            storageUrl: `/api/cloudsql/documents/file/${canon.fileKey}`,
            fileName: canon.fileName || effectiveFileName,
            mimeType: canon.mimeType || mimeType,
            fileSize: canon.fileSize || buffer.length,
            hashSHA256: hash,
            persistent: true,
          };
        }
      }
      console.error('[Doc Storage] Error persisting file in Neon:', persistErr);
      throw persistErr;
    }
  }

  return {
    success: true,
    reused: false,
    fileKey,
    storageUrl: `/api/cloudsql/documents/file/${fileKey}`,
    fileName: effectiveFileName,
    mimeType,
    fileSize: buffer.length,
    hashSHA256: hash,
    persistent,
  };
}

/**
 * MIGRAÇÃO IDEMPOTENTE DE DOCUMENTOS LEGADOS COM DATA URL
 * 
 * Transforma Data URLs em referências ao endpoint `/api/cloudsql/documents/file/<fileKey>`,
 * reutilizando arquivos com o mesmo hash para não duplicar consumo no Neon.
 */
export async function migrateDocumentBase64DataUrls(documentsList: any[]): Promise<{
  migratedCount: number;
  reusedCount: number;
  cleanedDocuments: any[];
}> {
  let migratedCount = 0;
  let reusedCount = 0;
  const cleanedDocuments: any[] = [];

  for (const rawDoc of documentsList) {
    if (!rawDoc || typeof rawDoc !== 'object') continue;
    const docCopy = { ...rawDoc };

    // 1. Trata campo arquivoUrl principal
    if (typeof docCopy.arquivoUrl === 'string' && docCopy.arquivoUrl.startsWith('data:')) {
      try {
        const saved = await saveOrDeduplicateDocumentFile({
          base64: docCopy.arquivoUrl,
          fileName: docCopy.nomeArquivo,
          mimeType: docCopy.tipoDocumento,
          alunoId: docCopy.alunoId,
          documentId: docCopy.id,
        });

        docCopy.arquivoUrl = saved.storageUrl;
        docCopy.hashSHA256 = saved.hashSHA256;
        docCopy.tamanhoBytes = saved.fileSize;
        if (saved.reused) reusedCount++;
        else migratedCount++;
      } catch (err) {
        console.warn(`[Doc Migration] Error migrating document ${docCopy.id}:`, err);
      }
    }

    // 2. Trata histórico de versões do documento
    if (Array.isArray(docCopy.historico)) {
      docCopy.historico = await Promise.all(
        docCopy.historico.map(async (hist: any) => {
          if (hist && typeof hist.arquivoUrl === 'string' && hist.arquivoUrl.startsWith('data:')) {
            try {
              const savedHist = await saveOrDeduplicateDocumentFile({
                base64: hist.arquivoUrl,
                fileName: hist.nomeArquivo,
                documentId: docCopy.id,
              });
              if (savedHist.reused) reusedCount++;
              else migratedCount++;
              return {
                ...hist,
                arquivoUrl: savedHist.storageUrl,
                hashSHA256: savedHist.hashSHA256,
                tamanhoBytes: savedHist.fileSize,
              };
            } catch (hErr) {
              console.warn('[Doc Migration] Error migrating history entry:', hErr);
              return hist;
            }
          }
          return hist;
        })
      );
    }

    cleanedDocuments.push(docCopy);
  }

  return { migratedCount, reusedCount, cleanedDocuments };
}

export interface DocumentFilesDiagnostic {
  totalFiles: number;
  uniqueHashes: number;
  duplicateHashes: Array<{ hash: string; count: number; fileKeys: string[] }>;
  unreferencedFiles: string[];
}

/**
 * ROTINA DE DIAGNÓSTICO SEGURO DE ARQUIVOS (NEON)
 * 
 * Identifica hashes duplicados, arquivos sem referência e inconsistências
 * sem deletar nada de forma destrutiva.
 */
export async function diagnoseStudentDocumentFiles(): Promise<DocumentFilesDiagnostic> {
  if (!isDatabaseUrlConfigured) {
    return { totalFiles: 0, uniqueHashes: 0, duplicateHashes: [], unreferencedFiles: [] };
  }

  const allFiles = await db.select().from(schema.studentDocumentFiles);
  const totalFiles = allFiles.length;

  const hashGroups = new Map<string, string[]>();
  for (const f of allFiles) {
    if (!f.hashSHA256) continue;
    const list = hashGroups.get(f.hashSHA256) || [];
    list.push(f.fileKey);
    hashGroups.set(f.hashSHA256, list);
  }

  const duplicateHashes: Array<{ hash: string; count: number; fileKeys: string[] }> = [];
  for (const [hash, fileKeys] of hashGroups.entries()) {
    if (fileKeys.length > 1) {
      duplicateHashes.push({ hash, count: fileKeys.length, fileKeys });
    }
  }

  // Checa referências ativas em student_documents (incluindo versões históricas)
  const allDocs = await db.select({
    arquivoUrl: schema.studentDocuments.arquivoUrl,
    historico: schema.studentDocuments.historico,
    rawDocument: schema.studentDocuments.rawDocument,
  }).from(schema.studentDocuments);

  const referencedKeys = new Set<string>();
  const extractKeyFromUrl = (url?: string | null) => {
    if (url && typeof url === 'string' && url.includes('/documents/file/')) {
      const key = url.split('/documents/file/')[1]?.trim();
      if (key) referencedKeys.add(key);
    }
  };

  for (const doc of allDocs) {
    extractKeyFromUrl(doc.arquivoUrl);

    if (Array.isArray(doc.historico)) {
      for (const h of doc.historico) {
        extractKeyFromUrl(h?.arquivoUrl);
      }
    }

    const raw = (doc.rawDocument as any) || {};
    extractKeyFromUrl(raw.arquivoUrl);
    if (Array.isArray(raw.historico)) {
      for (const h of raw.historico) {
        extractKeyFromUrl(h?.arquivoUrl);
      }
    }
  }

  // Checa referências ativas em certificados oficiais
  const allCerts = await db.select({
    rawCertificado: schema.certificados.rawCertificado,
  }).from(schema.certificados);

  for (const cert of allCerts) {
    const raw = (cert.rawCertificado as any) || {};
    extractKeyFromUrl(raw.arquivoPDF || raw.arquivoUrl);
  }

  const unreferencedFiles = allFiles
    .filter((f) => !referencedKeys.has(f.fileKey))
    .map((f) => f.fileKey);

  return {
    totalFiles,
    uniqueHashes: hashGroups.size,
    duplicateHashes,
    unreferencedFiles,
  };
}

/**
 * Verifica se um determinado fileKey ainda possui referências ativas no sistema:
 * - Em student_documents.arquivoUrl
 * - Em student_documents.historico (versões anteriores do documento)
 * - Em student_documents.rawDocument (arquivoUrl e histórico)
 * - Em certificados.rawCertificado (arquivoPDF e arquivoUrl)
 * - Em system_configs (studentDocuments / arena_student_documents / certificados)
 * 
 * Retorna true se houver qualquer referência persistida, impedindo exclusão indevida de arquivos históricos.
 */
export async function isDocumentFileReferenced(fileKey: string): Promise<boolean> {
  if (!isDatabaseUrlConfigured || !fileKey) return false;
  const safeKey = path.basename(fileKey).trim();
  if (!safeKey) return false;

  const targetPattern = `/documents/file/${safeKey}`;

  try {
    const allDocs = await db.select({
      arquivoUrl: schema.studentDocuments.arquivoUrl,
      historico: schema.studentDocuments.historico,
      rawDocument: schema.studentDocuments.rawDocument,
    }).from(schema.studentDocuments);

    for (const doc of allDocs) {
      if (doc.arquivoUrl && doc.arquivoUrl.includes(targetPattern)) return true;

      if (Array.isArray(doc.historico)) {
        for (const h of doc.historico) {
          if (h?.arquivoUrl && String(h.arquivoUrl).includes(targetPattern)) return true;
        }
      }

      const raw = (doc.rawDocument as any) || {};
      if (raw.arquivoUrl && String(raw.arquivoUrl).includes(targetPattern)) return true;
      if (Array.isArray(raw.historico)) {
        for (const h of raw.historico) {
          if (h?.arquivoUrl && String(h.arquivoUrl).includes(targetPattern)) return true;
        }
      }
    }

    // Checagem em certificados oficiais
    const certs = await db.select({
      rawCertificado: schema.certificados.rawCertificado,
    }).from(schema.certificados);

    for (const cert of certs) {
      const serialized = JSON.stringify(cert.rawCertificado || '');
      if (serialized.includes(targetPattern)) return true;
    }

    // Checagem em system_configs
    const configs = await db
      .select({ value: schema.systemConfigs.value })
      .from(schema.systemConfigs)
      .where(or(
        eq(schema.systemConfigs.key, 'studentDocuments'),
        eq(schema.systemConfigs.key, 'arena_student_documents'),
        eq(schema.systemConfigs.key, 'certificados'),
        eq(schema.systemConfigs.key, 'arena_certificados')
      ));

    for (const c of configs) {
      const serialized = JSON.stringify(c.value || '');
      if (serialized.includes(targetPattern)) return true;
    }
  } catch (err) {
    console.warn('[Doc Storage] Notice checking file references:', err);
    return true; // Conservador: assume referenciado em caso de falha de leitura
  }

  return false;
}


