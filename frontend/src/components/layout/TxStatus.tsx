import { ExternalLink, X } from 'lucide-react';
import { useEffect } from 'react';
import { chainContracts } from '../../config/contracts';
import { txPhaseLabel, type TxPhase } from '../../lib/errors';
import { truncateAddress } from '../../lib/format';

type TxStatusProps = {
  phase: TxPhase;
  txHash?: `0x${string}`;
  errorMessage?: string;
  onDismiss?: () => void;
  presentation?: 'inline' | 'toast';
};

export function TxStatus({
  phase,
  txHash,
  errorMessage,
  onDismiss,
  presentation = 'inline',
}: TxStatusProps) {
  useEffect(() => {
    if (presentation !== 'toast' || !onDismiss || (phase !== 'confirmed' && phase !== 'failed')) return;
    const timeout = window.setTimeout(onDismiss, 3_000);
    return () => window.clearTimeout(timeout);
  }, [onDismiss, phase, presentation]);

  if (phase === 'idle') return null;

  const explorerBase = chainContracts.blockExplorerUrl;

  return (
    <div className={`tx-status tx-status--${phase}${presentation === 'toast' ? ' tx-status--toast' : ''}`} role={phase === 'failed' ? 'alert' : 'status'}>
      <div className="tx-status-row">
        <span className="tx-status-label">{txPhaseLabel(phase)}</span>
        {phase === 'failed' && errorMessage && (
          <span className="text-error">{errorMessage}</span>
        )}
        {presentation === 'toast' && onDismiss && (
          <button type="button" className="tx-toast-close" onClick={onDismiss} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        )}
      </div>
      {txHash && (
        <div className="tx-status-row">
          <code className="tx-hash">{truncateAddress(txHash)}</code>
          {explorerBase && (
            <a
              href={`${explorerBase}/tx/${txHash}`}
              target="_blank"
              rel="noreferrer"
              className="link"
            >
              Explorer <ExternalLink size={12} />
            </a>
          )}
        </div>
      )}
      {(phase === 'confirmed' || phase === 'failed') && onDismiss && presentation === 'inline' && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}
