import { FeedbackItem, ShowConfirmationOptions, ShowFeedbackOptions } from '../types/feedback';
import { classifyAlertMessage } from './feedbackClassifier';

type FeedbackListener = (item: FeedbackItem) => void;

class FeedbackManager {
  private listeners: Set<FeedbackListener> = new Set();
  private pendingPromises: Map<string, { resolve: (val: boolean) => void }> = new Map();

  /**
   * Registra um ouvinte para a fila global de feedbacks.
   */
  public subscribe(listener: FeedbackListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Dispara um feedback estruturado para exibição no modal global.
   */
  public showFeedback(options: ShowFeedbackOptions): string {
    const id = `fb-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    // Se o tipo ou título não foram informados, o classificador auto-detecta
    let item: FeedbackItem;
    if (!options.type || !options.title) {
      const detected = classifyAlertMessage(options.message, id);
      item = {
        ...detected,
        type: options.type || detected.type,
        category: options.category || detected.category,
        title: options.title || detected.title,
        message: options.message || detected.message,
        confirmLabel: options.confirmLabel || detected.confirmLabel,
        cancelLabel: options.cancelLabel || detected.cancelLabel,
        destructive: options.destructive ?? detected.destructive,
        onConfirm: options.onConfirm,
        onCancel: options.onCancel,
        onClose: options.onClose,
        details: options.details,
      };
    } else {
      item = {
        id,
        type: options.type,
        category: options.category || this.getDefaultCategory(options.type),
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel || (options.type === 'confirmation' || options.type === 'destructive' ? 'Confirmar' : 'Entendi'),
        cancelLabel: options.cancelLabel || (options.type === 'confirmation' || options.type === 'destructive' ? 'Cancelar' : undefined),
        destructive: options.destructive ?? (options.type === 'destructive'),
        onConfirm: options.onConfirm,
        onCancel: options.onCancel,
        onClose: options.onClose,
        details: options.details,
        timestamp: Date.now(),
      };
    }

    this.notify(item);
    return id;
  }

  /**
   * Dispara um diálogo modal de confirmação retornando uma Promise<boolean>.
   * Perfeito para substituir `if (!window.confirm(...)) return;` com elegância assíncrona.
   */
  public showConfirmation(options: ShowConfirmationOptions): Promise<boolean> {
    const id = `confirm-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const isDestructive = options.destructive ?? options.title.toLowerCase().includes('excluir');

    return new Promise<boolean>((resolve) => {
      this.pendingPromises.set(id, { resolve });

      const item: FeedbackItem = {
        id,
        type: isDestructive ? 'destructive' : 'confirmation',
        category: options.category || (isDestructive ? 'AÇÃO IRREVERSÍVEL' : 'CONFIRMAÇÃO'),
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel || (isDestructive ? 'Excluir Registro' : 'Confirmar'),
        cancelLabel: options.cancelLabel || 'Cancelar',
        destructive: isDestructive,
        details: options.details,
        onConfirm: () => {
          const pending = this.pendingPromises.get(id);
          if (pending) {
            pending.resolve(true);
            this.pendingPromises.delete(id);
          }
        },
        onCancel: () => {
          const pending = this.pendingPromises.get(id);
          if (pending) {
            pending.resolve(false);
            this.pendingPromises.delete(id);
          }
        },
        onClose: () => {
          const pending = this.pendingPromises.get(id);
          if (pending) {
            pending.resolve(false);
            this.pendingPromises.delete(id);
          }
        },
        timestamp: Date.now(),
      };

      this.notify(item);
    });
  }

  /**
   * Atalhos de conveniência
   */
  public showSuccess(title: string, message?: string, options?: Partial<ShowFeedbackOptions>): string {
    return this.showFeedback({
      type: 'success',
      category: options?.category || 'OPERAÇÃO CONCLUÍDA',
      title,
      message: message || '',
      confirmLabel: options?.confirmLabel || 'Entendi',
      ...options,
    });
  }

  public showError(title: string, message?: string, options?: Partial<ShowFeedbackOptions>): string {
    return this.showFeedback({
      type: 'error',
      category: options?.category || 'NÃO FOI POSSÍVEL CONCLUIR',
      title,
      message: message || '',
      confirmLabel: options?.confirmLabel || 'Entendi',
      ...options,
    });
  }

  public showWarning(title: string, message?: string, options?: Partial<ShowFeedbackOptions>): string {
    return this.showFeedback({
      type: 'warning',
      category: options?.category || 'ATENÇÃO',
      title,
      message: message || '',
      confirmLabel: options?.confirmLabel || 'Entendi',
      ...options,
    });
  }

  public showInfo(title: string, message?: string, options?: Partial<ShowFeedbackOptions>): string {
    return this.showFeedback({
      type: 'info',
      category: options?.category || 'INFORMAÇÃO DO SISTEMA',
      title,
      message: message || '',
      confirmLabel: options?.confirmLabel || 'Entendi',
      ...options,
    });
  }

  /**
   * Resolução de promessas pendentes
   */
  public resolvePending(id: string, result: boolean) {
    const pending = this.pendingPromises.get(id);
    if (pending) {
      pending.resolve(result);
      this.pendingPromises.delete(id);
    }
  }

  private notify(item: FeedbackItem) {
    this.listeners.forEach((listener) => {
      try {
        listener(item);
      } catch (err) {
        console.error('[FeedbackManager] Erro ao notificar listener:', err);
      }
    });
  }

  private getDefaultCategory(type: string): string {
    switch (type) {
      case 'success':
        return 'OPERAÇÃO CONCLUÍDA';
      case 'error':
        return 'NÃO FOI POSSÍVEL CONCLUIR';
      case 'warning':
        return 'ATENÇÃO';
      case 'confirmation':
        return 'CONFIRMAÇÃO';
      case 'destructive':
        return 'AÇÃO IRREVERSÍVEL';
      case 'info':
      default:
        return 'INFORMAÇÃO DO SISTEMA';
    }
  }
}

export const feedbackManager = new FeedbackManager();

// Exportações diretas de funções para importação simplificada
export const showFeedback = (options: ShowFeedbackOptions) => feedbackManager.showFeedback(options);
export const showConfirmation = (options: ShowConfirmationOptions) => feedbackManager.showConfirmation(options);
export const showSuccess = (title: string, message?: string, options?: Partial<ShowFeedbackOptions>) =>
  feedbackManager.showSuccess(title, message, options);
export const showError = (title: string, message?: string, options?: Partial<ShowFeedbackOptions>) =>
  feedbackManager.showError(title, message, options);
export const showWarning = (title: string, message?: string, options?: Partial<ShowFeedbackOptions>) =>
  feedbackManager.showWarning(title, message, options);
export const showInfo = (title: string, message?: string, options?: Partial<ShowFeedbackOptions>) =>
  feedbackManager.showInfo(title, message, options);
