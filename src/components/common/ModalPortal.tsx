import React from 'react';
import { createPortal } from 'react-dom';

export interface ModalPortalProps {
  children: React.ReactNode;
  container?: Element | DocumentFragment;
}

/**
 * Reusable wrapper that renders children directly into document.body (or a custom container)
 * via React createPortal. This guarantees that modals break out of any stacking context
 * created by parent elements (such as sticky headers, overflow-hidden containers, or relative wrappers).
 */
export function ModalPortal({ children, container }: ModalPortalProps) {
  if (typeof document === 'undefined') {
    return null;
  }
  return createPortal(children, container || document.body);
}

export default ModalPortal;
