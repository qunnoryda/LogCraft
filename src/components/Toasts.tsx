import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useI18n } from '../i18n';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastsProps {
  items: ToastItem[];
  onDismiss: (id: number) => void;
}

export function Toasts({ items, onDismiss }: ToastsProps) {
  const { t } = useI18n();
  return (
    <div className="toast-region" aria-live="polite" aria-atomic="false">
      {items.map((toast) => {
        const Icon = toast.kind === 'success' ? CircleCheck : toast.kind === 'error' ? CircleAlert : Info;
        return (
          <div key={toast.id} className={`toast toast-${toast.kind}`} role="status" data-testid="toast">
            <span className="toast-icon" aria-hidden="true">
              <Icon size={18} />
            </span>
            <p className="toast-message">{toast.message}</p>
            <button
              type="button"
              className="icon-btn toast-close"
              onClick={() => onDismiss(toast.id)}
              aria-label={t('common.dismissToast')}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
