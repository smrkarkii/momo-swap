import { ChevronDown, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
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
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return tokens;
    return tokens.filter((token) =>
      [token.name, token.symbol, token.address].some((value) => value.toLowerCase().includes(query)),
    );
  }, [search, tokens]);

  const selectToken = (token: TokenConfig) => {
    onSelect(token);
    setSearch('');
    setIsOpen(false);
  };

  const tokenIcon = (token: TokenConfig) => token.icon || token.symbol.slice(0, 2).toUpperCase();
  const isIconImage = (token: TokenConfig) => token.icon?.startsWith('/') || token.icon?.startsWith('https://');
  const TokenIcon = ({ token }: { token: TokenConfig }) => (
    isIconImage(token)
      ? <img className="token-icon token-icon--image" src={token.icon} alt="" />
      : <i className="token-icon" aria-hidden>{tokenIcon(token)}</i>
  );

  return (
    <div className="token-selector">
      <button
        type="button"
        className="token-select"
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        {selected && <TokenIcon token={selected} />}
        {selected?.symbol ?? 'Select token'}
      </button>
      <ChevronDown size={14} className="token-select-icon" aria-hidden />
      {selected && balance !== undefined && (
        <span className="token-balance text-muted">
          Balance: {formatTokenAmount(balance, selected.decimals)}
        </span>
      )}
      {isOpen && (
        <div className="token-menu">
          <label className="token-search">
            <Search size={14} aria-hidden />
            <input
              autoFocus
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tokens"
              aria-label="Search tokens"
            />
          </label>
          <div className="token-options" role="listbox">
            {matches.map((token) => (
              <button
                key={token.address}
                type="button"
                className={`token-option${token.address === selected?.address ? ' token-option--selected' : ''}`}
                role="option"
                aria-selected={token.address === selected?.address}
                onClick={() => selectToken(token)}
              >
                <span className="token-option-name"><TokenIcon token={token} /><span><strong>{token.symbol}</strong><small>{token.name}</small></span></span>
                <code>{token.address.slice(0, 6)}…{token.address.slice(-4)}</code>
              </button>
            ))}
            {matches.length === 0 && <p className="token-empty">No tokens found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
