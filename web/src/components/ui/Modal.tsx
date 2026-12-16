import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  headerExtra?: ReactNode;
  /** center: 居中对话框；side: 右侧抽屉 */
  placement?: 'center' | 'side';
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  /** 正在保存等情况下禁止关闭 */
  dismissible?: boolean;
}

const SIZE: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
  '2xl': 'max-w-5xl',
};

export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  headerExtra,
  placement = 'center',
  size = 'md',
  dismissible = true,
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismissible]);

  const isSide = placement === 'side';

  return (
    <div
      className={`fixed inset-0 z-50 flex bg-board-deep/45 ${
        isSide ? 'justify-end' : 'items-end justify-center p-0 sm:items-center sm:p-4'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissible) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex w-full flex-col bg-white shadow-[0_20px_60px_-20px_rgb(23_48_41/0.45)] outline-none ${
          isSide
            ? 'h-full max-w-md animate-slide-in'
            : `max-h-[92vh] animate-pop rounded-t-2xl sm:max-h-[86vh] sm:rounded-2xl ${SIZE[size]}`
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-bold text-ink">
              {title}
            </h3>
            {description && <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{description}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerExtra}
            {dismissible && (
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="-mr-1.5 rounded-lg p-1.5 text-faint hover:bg-paper hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</div>
        )}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmText: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmText,
  danger,
  busy,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            取消
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmText}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 text-sm leading-relaxed text-muted">{message}</div>
    </Modal>
  );
}
