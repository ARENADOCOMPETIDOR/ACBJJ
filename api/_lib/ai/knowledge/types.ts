/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 4: CAMADA DE CONHECIMENTO OFICIAL (TYPES)
 *
 * Define os tipos e estruturas que padronizam o conhecimento oficial da plataforma,
 * rastreando as fontes reais no código e garantindo que nenhuma regra seja inventada.
 */

export type KnowledgeCategory =
  | 'attendance'
  | 'ranking'
  | 'gamification'
  | 'graduation'
  | 'championship'
  | 'class'
  | 'certificate'
  | 'ticket'
  | 'financial'
  | 'account'
  | 'general';

export interface OfficialRule {
  id: string;
  name: string;
  description: string;
  source: string; // Arquivo ou regra permanente de origem
  ruleType: 'calculation' | 'workflow' | 'permission' | 'restriction' | 'eligibility';
  details: string[];
}

export interface OfficialKnowledgeEntry {
  topic: string;
  category: KnowledgeCategory;
  title: string;
  sourceFiles: string[];
  summary: string;
  workflow: string[];
  rules: OfficialRule[];
  faq: Array<{
    question: string;
    answer: string;
  }>;
  restrictions: string[];
  isDetermined: boolean; // false se for KNOWLEDGE_GAP
  gapNotice?: string;
}

export interface KnowledgeResolutionResult {
  hasMatch: boolean;
  entries: OfficialKnowledgeEntry[];
  formattedKnowledgeText: string;
  isGap: boolean;
  gapDetails?: string;
}
