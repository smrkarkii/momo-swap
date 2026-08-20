import { useContext, useEffect } from 'react';
import type { TxPhase } from '../../lib/errors';
import { ToastContext } from './toastContext';

type TransactionToastOptions = {
  id: string;
  operation: string;
  phase: TxPhase;
  txHash?: `0x${string}`;
  errorMessage?: string;
};

export function useTransactionToast({ id, operation, phase, txHash, errorMessage }: TransactionToastOptions) {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useTransactionToast must be used within ToastProvider');

  useEffect(() => {
    if (phase === 'idle') {
      context.dismiss(id);
      return;
    }

    const details = phase === 'awaiting_wallet'
      ? { tone: 'info' as const, title: `${operation}: confirm in wallet`, message: 'Confirm the request in your wallet to continue.' }
      : phase === 'preparing'
        ? { tone: 'info' as const, title: `${operation}: preparing`, message: 'Checking the latest transaction details.' }
        : phase === 'pending'
          ? { tone: 'pending' as const, title: `${operation}: pending`, message: 'Your transaction has been submitted and is awaiting confirmation.' }
          : phase === 'confirmed'
            ? { tone: 'success' as const, title: `${operation} complete`, message: 'The transaction was confirmed on-chain.' }
            : { tone: 'error' as const, title: `${operation} failed`, message: errorMessage ?? 'The transaction could not be completed.' };

    context.upsert({ id, ...details, txHash });
  }, [context, errorMessage, id, operation, phase, txHash]);
}
