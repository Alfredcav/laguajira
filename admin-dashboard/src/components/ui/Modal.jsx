import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg',
  theme = 'default'
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onClose);
  }, [open, onClose]);

  if (!open) return null;

  const isSage = theme === 'sage';

  const content = (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs ${
        isSage ? 'bg-[var(--lg-petrol-dark)]/45' : 'bg-slate-950/60'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[92vh] w-full ${maxWidth} flex-col p-6 shadow-2xl ${
          isSage
            ? 'lg-soft-card rounded-[22px] text-[var(--lg-ink)]'
            : 'rounded-2xl border border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div
          className={`flex shrink-0 items-start justify-between gap-4 border-b pb-4 ${
            isSage ? 'border-[var(--lg-border)]' : 'border-slate-100'
          }`}
        >
          <div>
            <h3
              className={`text-lg font-bold ${isSage ? 'text-[var(--lg-ink)]' : 'text-slate-900 font-semibold'}`}
            >
              {title}
            </h3>
            {subtitle && (
              <p className={`mt-0.5 text-sm ${isSage ? 'text-[var(--lg-muted)]' : 'text-slate-500'}`}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-xl p-2 transition ${
              isSage
                ? 'text-[var(--lg-muted)] hover:bg-[var(--lg-cream)] hover:text-[var(--lg-ink)]'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
            }`}
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-5 overflow-y-auto pr-0.5">{children}</div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
}
