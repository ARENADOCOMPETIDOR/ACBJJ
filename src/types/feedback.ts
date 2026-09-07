export type FeedbackType = 'success' | 'error' | 'warning' | 'info' | 'confirmation' | 'destructive';

export interface FeedbackItem {
  id: string;
  type: FeedbackType;
  category?: string;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
  onClose?: () => void;
  details?: string;
  timestamp?: number;
}

export interface ShowFeedbackOptions {
  type?: FeedbackType;
  category?: string;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
  onClose?: () => void;
  details?: string;
}

export interface ShowConfirmationOptions {
  category?: string;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  details?: string;
}
