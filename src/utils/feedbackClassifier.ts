import { FeedbackItem, FeedbackType } from '../types/feedback';

/**
 * Normaliza e remove emojis ou prefixos decorativos redundantes da mensagem bruta.
 */
function stripDecorativePrefixes(msg: string): string {
  if (!msg) return '';
  let cleaned = msg.trim();

  // Remove emojis comuns usados no início de alerts legados
  cleaned = cleaned.replace(/^[\s✅✓⚠️🚨❌ℹ️🥋📌🔔]+/, '');
  
  // Remove tags textuais comuns no início
  cleaned = cleaned.replace(/^\[(SUCESSO|ERRO|AVISO|ALERTA|INFO)\]\s*/i, '');

  return cleaned.trim();
}

/**
 * Classificador inteligente de mensagens de alerta legadas (window.alert).
 * Converte strings brutas em objetos estruturados de feedback para o ArenaFeedbackModal.
 */
export function classifyAlertMessage(rawMessage: string, explicitId?: string): FeedbackItem {
  const original = String(rawMessage || '').trim();
  const stripped = stripDecorativePrefixes(original);
  const lower = stripped.toLowerCase();
  const id = explicitId || `fb-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

  let type: FeedbackType = 'info';
  let category = 'INFORMAÇÃO DO SISTEMA';
  let title = 'Aviso do Sistema';
  let confirmLabel = 'Entendi';
  let cleanMessage = stripped;

  // -------------------------------------------------------------------------
  // 1. CHECAGEM DE SUCESSO
  // -------------------------------------------------------------------------
  const isSuccess =
    original.startsWith('✅') ||
    original.startsWith('✓') ||
    lower.includes('com sucesso') ||
    lower.includes('presença aprovada') ||
    lower.includes('presenças aprovadas') ||
    lower.includes('homologado') ||
    lower.includes('reaberto com sucesso') ||
    lower.includes('enviada com sucesso') ||
    lower.includes('transmitida com sucesso') ||
    lower.includes('salvo com sucesso') ||
    lower.includes('salva com sucesso') ||
    lower.includes('atualizado com sucesso') ||
    lower.includes('atualizada com sucesso') ||
    lower.includes('cadastrado com sucesso') ||
    lower.includes('excluído com sucesso') ||
    lower.includes('excluída com sucesso') ||
    lower.includes('restaurado com sucesso') ||
    lower.includes('enviada com carinho') ||
    lower.includes('já está ativo');

  // -------------------------------------------------------------------------
  // 2. CHECAGEM DE CONFIRMAÇÃO / AÇÃO DESTRUTIVA
  // -------------------------------------------------------------------------
  const isConfirm =
    lower.includes('tem certeza que deseja') ||
    lower.includes('tem certeza de que deseja') ||
    lower.includes('têm certeza que deseja') ||
    lower.includes('deseja realmente') ||
    lower.includes('deseja estornar') ||
    lower.includes('deseja excluir');

  // -------------------------------------------------------------------------
  // 3. CHECAGEM DE ERRO
  // -------------------------------------------------------------------------
  const isError =
    original.startsWith('❌') ||
    lower.includes('erro') ||
    lower.includes('falha') ||
    lower.includes('impossível') ||
    lower.includes('não foi possível') ||
    lower.includes('bloqueado') ||
    lower.includes('rejeitado') ||
    lower.includes('rejeitada') ||
    lower.includes('inválido') ||
    lower.includes('inválida') ||
    lower.includes('não encontrado') ||
    lower.includes('não localizada') ||
    lower.includes('não localizado') ||
    lower.includes('não possui permissão') ||
    lower.includes('violação') ||
    lower.includes('erro de conexão') ||
    lower.includes('falha ao salvar') ||
    lower.includes('não pode ser excluída') ||
    lower.includes('não confere');

  // -------------------------------------------------------------------------
  // 4. CHECAGEM DE ATENÇÃO / AVISO
  // -------------------------------------------------------------------------
  const isWarning =
    original.startsWith('⚠️') ||
    lower.includes('atenção') ||
    lower.includes('aviso') ||
    lower.includes('já possui presença') ||
    lower.includes('já está cadastrado') ||
    lower.includes('já cadastrado') ||
    lower.includes('obrigatório') ||
    lower.includes('obrigatória') ||
    lower.includes('preencha os seguintes') ||
    lower.includes('preencha') ||
    lower.includes('não coincidem') ||
    lower.includes('mínimo de') ||
    lower.includes('mínimo 8 caracteres') ||
    lower.includes('não pode ser igual') ||
    lower.includes('aguardando aprovação') ||
    lower.includes('deve manter ao menos') ||
    lower.includes('você deve ler e aceitar');

  // Determinar Tipo Final e Metadados
  if (isConfirm) {
    const isDestructive =
      lower.includes('excluir') ||
      lower.includes('remover') ||
      lower.includes('apagar') ||
      lower.includes('cancelar') ||
      lower.includes('estornar');

    type = isDestructive ? 'destructive' : 'confirmation';
    category = isDestructive ? 'AÇÃO IRREVERSÍVEL' : 'CONFIRMAÇÃO';
    title = isDestructive ? 'Confirmar Exclusão' : 'Confirmar Ação';
    confirmLabel = isDestructive ? 'Excluir Registro' : 'Confirmar';
  } else if (isSuccess) {
    type = 'success';
    category = 'OPERAÇÃO CONCLUÍDA';
    confirmLabel = 'Entendi';

    if (lower.includes('cadastro') || lower.includes('perfil')) {
      title = 'Cadastro Atualizado';
    } else if (lower.includes('presença') || lower.includes('checkin')) {
      title = 'Presença Registrada';
    } else if (lower.includes('ficha')) {
      title = 'Ficha Salva';
    } else if (lower.includes('configuração') || lower.includes('configurações')) {
      title = 'Configurações Atualizadas';
    } else if (lower.includes('excluído') || lower.includes('excluída')) {
      title = 'Registro Removido';
    } else if (lower.includes('mensagem') || lower.includes('notificação')) {
      title = 'Notificação Transmitida';
    } else if (lower.includes('ciclo')) {
      title = 'Ciclo Atualizado';
    } else {
      title = 'Operação Realizada';
    }
  } else if (isError) {
    type = 'error';
    category = 'NÃO FOI POSSÍVEL CONCLUIR';
    confirmLabel = 'Entendi';

    if (lower.includes('conexão') || lower.includes('rede') || lower.includes('servidor')) {
      title = 'Falha de Conexão';
    } else if (lower.includes('permissão') || lower.includes('acesso')) {
      title = 'Acesso Negado';
    } else if (lower.includes('excluir') || lower.includes('exclusão')) {
      title = 'Erro ao Excluir';
    } else if (lower.includes('salvar') || lower.includes('gravar')) {
      title = 'Erro ao Salvar';
    } else if (lower.includes('senha') || lower.includes('credenciais')) {
      title = 'Falha de Autenticação';
    } else if (lower.includes('não localizado') || lower.includes('não encontrado')) {
      title = 'Registro Não Localizado';
    } else if (lower.includes('justificativa')) {
      title = 'Erro na Justificativa';
    } else {
      title = 'Erro na Operação';
    }
  } else if (isWarning) {
    type = 'warning';
    category = 'ATENÇÃO';
    confirmLabel = 'Entendi';

    if (lower.includes('já possui presença') || lower.includes('presença de hoje já está confirmada')) {
      title = 'Presença Já Registrada';
    } else if (lower.includes('cpf já está cadastrado') || lower.includes('cpf já cadastrado')) {
      title = 'CPF Já Cadastrado';
    } else if (lower.includes('e-mail já está cadastrado') || lower.includes('e-mail já cadastrado')) {
      title = 'E-mail Já Cadastrado';
    } else if (lower.includes('campos obrigatórios') || lower.includes('preencha os seguintes') || lower.includes('preencha o nome')) {
      title = 'Dados Incompletos';
    } else if (lower.includes('não coincidem') || lower.includes('senha deve')) {
      title = 'Validação de Senha';
    } else if (lower.includes('emergência')) {
      title = 'Contato de Emergência Inválido';
    } else if (lower.includes('responsável legal')) {
      title = 'Responsável Obrigatório';
    } else if (lower.includes('turma')) {
      title = 'Seleção de Turma';
    } else if (lower.includes('aguardando aprovação')) {
      title = 'Aguardando Liberação';
    } else {
      title = 'Atenção Necessária';
    }
  } else {
    // Info fallback
    type = 'info';
    category = 'INFORMAÇÃO DO SISTEMA';
    title = 'Informação';
    confirmLabel = 'Entendi';

    if (lower.includes('popup') || lower.includes('navegador')) {
      title = 'Permissão do Navegador';
    } else if (lower.includes('bem-vindo')) {
      title = 'Boas-vindas';
    }
  }

  // Refinamento de texto: se o texto original começa com uma exclamação forte redundante,
  // ou já traz o título na primeira linha, formatamos com elegância
  let finalMessage = stripped;
  if (finalMessage.toLowerCase().startsWith('atenção!')) {
    finalMessage = finalMessage.replace(/^atenção!\s*/i, '');
  }

  return {
    id,
    type,
    category,
    title,
    message: finalMessage || original,
    confirmLabel,
    destructive: type === 'destructive',
    timestamp: Date.now(),
  };
}
