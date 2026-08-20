import { createContext } from 'react';

export type ToastTone = 'info' | 'pending' | 'success' | 'error';

export type Toast = {
  id: string;
  tone: ToastTone;
  title: string;
  message: string;
  txHash?: `0x${string}`;
};

export type ToastContextValue = {
  upsert: (toast: Toast) => void;
  dismiss: (id: string) => void;
};

export const ToastContext = createContext<ToastContextValue | undefined>(undefined);
