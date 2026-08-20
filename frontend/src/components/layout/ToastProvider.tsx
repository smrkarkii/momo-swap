import { AlertCircle, CheckCircle2, ExternalLink, Info, LoaderCircle, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { chainContracts } from '../../config/contracts';
import { truncateAddress } from '../../lib/format';

import { ToastContext, type Toast, type ToastTone } from './toastContext';

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') return <CheckCircle2 size={18} />;
  if (tone === 'error') return <AlertCircle size={18} />;
  if (tone === 'pending') return <LoaderCircle size={18} className="toast-spinner" />;
  return <Info size={18} />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const upsert = useCallback((nextToast: Toast) => {
    setToasts((current) => {
      const existing = current.find((toast) => toast.id === nextToast.id);
      if (!existing) return [...current, nextToast];
      return current.map((toast) => toast.id === nextToast.id ? nextToast : toast);
    });
  }, []);

  const value = useMemo(() => ({ upsert, dismiss }), [dismiss, upsert]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" aria-live="polite" aria-label="Transaction notifications">
        {toasts.map((toast) => <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />)}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  useEffect(() => {
    if (toast.tone !== 'success' && toast.tone !== 'error') return;
    const timeout = window.setTimeout(() => onDismiss(toast.id), 5_000);
    return () => window.clearTimeout(timeout);
  }, [onDismiss, toast.id, toast.tone]);

  return (
    <section className={`toast toast--${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <span className="toast-icon"><ToastIcon tone={toast.tone} /></span>
      <div className="toast-copy">
        <strong>{toast.title}</strong>
        <p>{toast.message}</p>
        {toast.txHash && <div className="toast-transaction">
          <code>{truncateAddress(toast.txHash)}</code>
          {chainContracts.blockExplorerUrl && <a className="link" href={`${chainContracts.blockExplorerUrl}/tx/${toast.txHash}`} target="_blank" rel="noreferrer">Explorer <ExternalLink size={12} /></a>}
        </div>}
      </div>
      <button type="button" className="toast-close" onClick={() => onDismiss(toast.id)} aria-label="Dismiss notification"><X size={16} /></button>
    </section>
  );
}
