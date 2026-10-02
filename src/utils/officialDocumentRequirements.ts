// [ACBJJ Oficial] Fonte Centralizada de Requisitos Documentais e Governança Contratual
import { OfficialContract, ContractAcceptanceRecord } from '../types';
import { CONTRATOS_INICIAIS, verificarAceiteDocumento } from '../data/contratosOficiais';

/**
 * IDs Canônicos dos 4 Documentos-Base Obrigatórios para Criação de Conta
 */
export const BASE_ACCOUNT_DOCUMENT_IDS = [
  'doc_matricula_regulamento',
  'doc_regulamento_geral',
  'doc_lgpd_privacidade',
  'doc_imagem_voz',
] as const;

export type BaseAccountDocumentId = typeof BASE_ACCOUNT_DOCUMENT_IDS[number];

/**
 * IDs Canônicos dos Documentos Exigidos para Inscrição em Campeonatos
 * (Compreende os 4 documentos-base + o regulamento específico do campeonato)
 */
export const CHAMPIONSHIP_REQUIRED_DOCUMENT_IDS = [
  'doc_matricula_regulamento',
  'doc_regulamento_geral',
  'doc_lgpd_privacidade',
  'doc_imagem_voz',
  'doc_regulamento_campeonato',
] as const;

export type ChampionshipDocumentId = typeof CHAMPIONSHIP_REQUIRED_DOCUMENT_IDS[number];

/**
 * ID Canônico do Termo do Responsável Legal (obrigatório para atletas menores de 18 anos)
 */
export const LEGAL_REPRESENTATIVE_DOCUMENT_ID = 'doc_responsavel_legal';

/**
 * Realiza o merge inteligente dos contratos oficiais por ID, garantindo que
 * o catálogo oficial canônico (CONTRATOS_INICIAIS) seja a fonte de verdade perene,
 * impedindo que arrays legados truncados (com apenas 3 itens) suprimam documentos novos.
 * 
 * Regra de Merge:
 * 1. Inicializa com todos os documentos canônicos de CONTRATOS_INICIAIS.
 * 2. Aplica por cima os registros persistidos com mesmo ID (preservando edições e customizações).
 * 3. Incorpora novos documentos válidos presentes no array persistido.
 * 4. Retorna a lista completa ordenada por ordemApresentacao.
 */
export function mergeOfficialContracts(
  persistedContracts?: OfficialContract[] | null
): OfficialContract[] {
  const contractMap = new Map<string, OfficialContract>();

  // 1. Inicia com a lista oficial de verdade
  for (const initialDoc of CONTRATOS_INICIAIS) {
    if (initialDoc && initialDoc.id) {
      contractMap.set(initialDoc.id, { ...initialDoc });
    }
  }

  // 2. Mescla registros persistidos por ID
  if (Array.isArray(persistedContracts) && persistedContracts.length > 0) {
    for (const persistedDoc of persistedContracts) {
      if (!persistedDoc || !persistedDoc.id) continue;
      const initialDoc = contractMap.get(persistedDoc.id);
      if (initialDoc) {
        contractMap.set(persistedDoc.id, {
          ...initialDoc,
          ...persistedDoc,
          // Preserva capítulos canônicos se o persistido estiver vazio acidentalmente
          capitulos:
            Array.isArray(persistedDoc.capitulos) && persistedDoc.capitulos.length > 0
              ? persistedDoc.capitulos
              : initialDoc.capitulos,
          hashSHA256: persistedDoc.hashSHA256 || initialDoc.hashSHA256,
          vigencia: {
            ...initialDoc.vigencia,
            ...(persistedDoc.vigencia || {}),
          },
          ordemApresentacao:
            persistedDoc.ordemApresentacao !== undefined
              ? persistedDoc.ordemApresentacao
              : initialDoc.ordemApresentacao,
        });
      } else {
        // Documento adicional válido
        contractMap.set(persistedDoc.id, { ...persistedDoc });
      }
    }
  }

  // 3. Ordenação estável por ordem de apresentação
  return Array.from(contractMap.values()).sort(
    (a, b) => (a.ordemApresentacao ?? 99) - (b.ordemApresentacao ?? 99)
  );
}

/**
 * Resolve um documento oficial pelo seu ID canônico, consultando o catálogo unificado.
 */
export function resolveOfficialContract(
  id: string,
  catalog?: OfficialContract[] | null
): OfficialContract | undefined {
  if (!id) return undefined;
  const merged = mergeOfficialContracts(catalog);
  return merged.find((c) => c.id === id);
}

/**
 * Retorna os quatro documentos-base obrigatórios para a criação de conta
 * na ordem canônica estipulada pelo regulamento oficial.
 */
export function getBaseAccountDocuments(
  catalog?: OfficialContract[] | null
): OfficialContract[] {
  const merged = mergeOfficialContracts(catalog);
  const docs: OfficialContract[] = [];

  for (const id of BASE_ACCOUNT_DOCUMENT_IDS) {
    const doc = merged.find((c) => c.id === id);
    if (doc) {
      docs.push(doc);
    }
  }

  return docs;
}

/**
 * Retorna a lista de documentos necessários para o módulo de campeonatos.
 */
export function getChampionshipDocuments(
  catalog?: OfficialContract[] | null
): OfficialContract[] {
  const merged = mergeOfficialContracts(catalog);
  const docs: OfficialContract[] = [];

  for (const id of CHAMPIONSHIP_REQUIRED_DOCUMENT_IDS) {
    const doc = merged.find((c) => c.id === id);
    if (doc) {
      docs.push(doc);
    }
  }

  return docs;
}

/**
 * Retorna o Termo de Responsabilidade do Responsável Legal (para menores de idade).
 */
export function getLegalRepresentativeDocument(
  catalog?: OfficialContract[] | null
): OfficialContract | undefined {
  return resolveOfficialContract(LEGAL_REPRESENTATIVE_DOCUMENT_ID, catalog);
}

/**
 * Verifica se um documento oficial já foi aceito e se o aceite permanece válido
 * (mesma versão e mesmo hash SHA-256 criptográfico).
 */
export function isOfficialDocumentAccepted(
  doc: OfficialContract,
  userIdent: { id?: string | number; uid?: string; cpf?: string },
  acceptances: ContractAcceptanceRecord[] = []
): boolean {
  if (!doc || !doc.id) return false;
  if (!userIdent.id && !userIdent.uid && !userIdent.cpf) return false;

  const validAcceptance = verificarAceiteDocumento(
    doc.id,
    userIdent.id || userIdent.uid,
    userIdent.cpf,
    acceptances,
    doc.versao,
    doc.hashSHA256
  );

  return Boolean(validAcceptance);
}

/**
 * IDs Canônicos dos Documentos Oficiais Pertinentes ao Cadastro de Administradores de Campeonatos (Organizadores Terceiros)
 * Critério de pertinência:
 * - doc_regulamento_geral: Normas de ética, conduta institucional e diretrizes gerais da ACBJJ.
 * - doc_lgpd_privacidade: Governança, tratamento de dados de atletas e organizadores (LGPD).
 * - doc_imagem_voz: Direitos de imagem, captação audiovisual e transmissões em eventos esportivos.
 * - doc_politica_transmissoes_estudio: Diretrizes de cobertura ao vivo, streaming e estúdio de campeonatos.
 * 
 * NOTA JURÍDICA E DE ESCOPO:
 * Documentos como 'doc_matricula_regulamento' (matrícula escolar de alunos), 'doc_saude_aptidao' (anamnese médica de atletas),
 * 'doc_regulamento_campeonato' (regras de luta do competidor no tatame) e 'doc_responsavel_legal' (menores de idade)
 * NÃO são pertinentes ao papel operacional de organizador de eventos e foram expressamente desconsiderados.
 * Um instrumento contratual específico de parceria/afiliação de organizadores terceiros poderá ser adicionado
 * ao catálogo oficial futuramente sob novo ID canônico sem quebrar a esteira atual.
 */
export const CHAMPIONSHIP_ADMIN_DOCUMENT_IDS = [
  'doc_regulamento_geral',
  'doc_lgpd_privacidade',
  'doc_imagem_voz',
  'doc_politica_transmissoes_estudio',
] as const;

export type ChampionshipAdminDocumentId = typeof CHAMPIONSHIP_ADMIN_DOCUMENT_IDS[number];

/**
 * Retorna a lista de documentos oficiais pertinentes ao cadastro de Administradores de Campeonatos.
 */
export function getChampionshipAdminDocuments(
  catalog?: OfficialContract[] | null
): OfficialContract[] {
  const merged = mergeOfficialContracts(catalog);
  const docs: OfficialContract[] = [];

  for (const id of CHAMPIONSHIP_ADMIN_DOCUMENT_IDS) {
    const doc = merged.find((c) => c.id === id);
    if (doc) {
      docs.push(doc);
    }
  }

  return docs;
}
