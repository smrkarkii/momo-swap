import { ExternalLink } from 'lucide-react';
import { chainContracts } from '../../config/contracts';
import { txPhaseLabel, type TxPhase } from '../../lib/errors';
import { truncateAddress } from '../../lib/format';

type TxStatusProps = {
  phase: TxPhase;
  txHash?: `0x${string}`;
  errorMessage?: string;
  onDismiss?: () => void;
};

export function TxStatus({ phase, txHash, errorMessage, onDismiss }: TxStatusProps) {
  if (phase === 'idle') return null;

  const explorerBase = chainContracts.blockExplorerUrl;

  return (
    <div className={`tx-status tx-status--${phase}`}>
      <div className="tx-status-row">
        <span className="tx-status-label">{txPhaseLabel(phase)}</span>
        {phase === 'failed' && errorMessage && (
          <span className="text-error">{errorMessage}</span>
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
      {(phase === 'confirmed' || phase === 'failed') && onDismiss && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}
