import { StudentDocumentItem } from '../types';
import { getAuthHeaders } from '../utils/authHeaders';

export interface UploadDocumentResult {
  storageUrl: string;
  fileKey: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  hashSHA256?: string;
}

/**
 * Reads a File object as base64 string
 */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads a document file to the backend file storage system.
 * Returns the permanent storage URL (e.g. /api/cloudsql/documents/file/doc_...)
 */
export async function uploadDocumentFile(
  file: File,
  meta?: { alunoId?: string | number; documentId?: string }
): Promise<UploadDocumentResult> {
  if (!file) {
    throw new Error('Nenhum arquivo selecionado.');
  }

  // Max 15MB file size limit
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('O arquivo excede o limite máximo permitido de 15MB.');
  }

  const base64Data = await fileToBase64(file);

  try {
    const response = await fetch('/api/cloudsql/documents/upload', {
      method: 'POST',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({
        base64: base64Data,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        alunoId: meta?.alunoId,
        documentId: meta?.documentId,
      }),
    });

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || errJson.details || `Falha no upload (HTTP ${response.status})`);
    }

    const data = await response.json();
    if (!data.success || !data.storageUrl) {
      throw new Error(data.error || 'Servidor não retornou a URL de armazenamento do arquivo.');
    }

    return {
      storageUrl: data.storageUrl,
      fileKey: data.fileKey,
      fileName: data.fileName || file.name,
      mimeType: data.mimeType || file.type,
      fileSize: data.fileSize || file.size,
      hashSHA256: data.hashSHA256,
    };
  } catch (err: any) {
    console.error('[DocumentService] Upload failed:', err);
    throw new Error(
      err.message ||
        'Não foi possível salvar o arquivo no servidor de armazenamento. Verifique a conexão e tente novamente.'
    );
  }
}

/**
 * Strips any heavy Base64 (data: URLs) from document items before storing in localStorage.
 * Keeps only safe metadata and URL references.
 */
export function sanitizeDocumentsForStorage(docs: StudentDocumentItem[]): StudentDocumentItem[] {
  if (!Array.isArray(docs)) return [];

  return docs.map((doc) => {
    const isBase64 = typeof doc.arquivoUrl === 'string' && doc.arquivoUrl.startsWith('data:');
    
    // Clean historico items
    const cleanedHistorico = Array.isArray(doc.historico)
      ? doc.historico.map((h) => {
          if (h && typeof h.arquivoUrl === 'string' && h.arquivoUrl.startsWith('data:')) {
            const { arquivoUrl, ...cleanH } = h;
            return cleanH;
          }
          return h;
        })
      : doc.historico;

    if (isBase64) {
      // Exclude base64 from localStorage
      const { arquivoUrl, ...cleanDoc } = doc;
      return {
        ...cleanDoc,
        historico: cleanedHistorico,
      };
    }

    return {
      ...doc,
      historico: cleanedHistorico,
    };
  });
}

/**
 * Checks if documents contain legacy Base64 files and migrates them to backend storage
 */
export async function migrateLegacyDocuments(docs: StudentDocumentItem[]): Promise<StudentDocumentItem[]> {
  if (!Array.isArray(docs) || docs.length === 0) return docs;

  const hasLegacyBase64 = docs.some(
    (d) =>
      (typeof d.arquivoUrl === 'string' && d.arquivoUrl.startsWith('data:')) ||
      (Array.isArray(d.historico) && d.historico.some((h) => typeof h.arquivoUrl === 'string' && h.arquivoUrl.startsWith('data:')))
  );

  if (!hasLegacyBase64) {
    return docs;
  }

  try {
    const response = await fetch('/api/cloudsql/documents/migrate-base64', {
      method: 'POST',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ documents: docs }),
    });

    if (response.ok) {
      const result = await response.json();
      if (result.success && Array.isArray(result.documents)) {
        return result.documents;
      }
    }
  } catch (err) {
    console.warn('[DocumentService] Base64 migration notice:', err);
  }

  return docs;
}

/**
 * Permanently deletes a student document from the backend Cloud SQL database and storage.
 */
export async function deleteDocumentFromServer(docId: string): Promise<boolean> {
  if (!docId) return false;

  try {
    const res = await fetch(`/api/cloudsql/documents/${encodeURIComponent(docId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ id: docId }),
    });

    if (!res.ok) {
      // Try POST fallback
      const postRes = await fetch('/api/cloudsql/documents/delete', {
        method: 'POST',
        headers: getAuthHeaders({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({ id: docId }),
      });
      return postRes.ok;
    }

    return true;
  } catch (err) {
    console.error('[DocumentService] Permanent deletion notice:', err);
    return false;
  }
}

/**
 * Saves or updates a student document in the backend Cloud SQL database.
 */
export async function saveDocumentToServer(doc: StudentDocumentItem): Promise<boolean> {
  if (!doc || !doc.id) return false;

  try {
    const res = await fetch('/api/cloudsql/documents/save', {
      method: 'POST',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ document: doc }),
    });
    return res.ok;
  } catch (err) {
    console.error('[DocumentService] Save document notice:', err);
    return false;
  }
}

/**
 * Fetches all student documents directly from the backend Cloud SQL database.
 */
export async function fetchDocumentsFromServer(): Promise<StudentDocumentItem[] | null> {
  try {
    const res = await fetch('/api/cloudsql/documents', {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.documents)) {
        return data.documents;
      }
    }
    return null;
  } catch (err) {
    console.warn('[DocumentService] Fetch documents notice:', err);
    return null;
  }
}

