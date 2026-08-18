import { ChevronDown } from 'lucide-react';
import type { TokenConfig } from '../../config/contracts';
import { formatTokenAmount } from '../../lib/format';

type TokenSelectorProps = {
  tokens: TokenConfig[];
  selected: TokenConfig | undefined;
  onSelect: (token: TokenConfig) => void;
  balance?: bigint;
};

export function TokenSelector({
  tokens,
  selected,
  onSelect,
  balance,
}: TokenSelectorProps) {
  return (
    <div className="token-selector">
      <select
        className="token-select"
        value={selected?.address ?? ''}
        onChange={(e) => {
          const token = tokens.find((t) => t.address === e.target.value);
          if (token) onSelect(token);
        }}
      >
        {tokens.map((token) => (
          <option key={token.address} value={token.address}>
            {token.symbol}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="token-select-icon" aria-hidden />
      {selected && balance !== undefined && (
        <span className="token-balance text-muted">
          Balance: {formatTokenAmount(balance, selected.decimals)}
        </span>
      )}
    </div>
  );
}
