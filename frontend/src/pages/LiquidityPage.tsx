import { ArrowDown, Check, CircleHelp, Droplets, ExternalLink, Info, Plus, Search, Settings2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useChainId, useConnection, useReadContract } from 'wagmi';
import { chainContracts, contractsConfigured, resolveAssetAddress, swapAssets, type TokenConfig } from '../config/contracts';
import { momoChain } from '../config/chains';
import { momoPairAbi } from '../contracts/abi/MomoPair';
import { useAddLiquidity } from '../hooks/useAddLiquidity';
import { useRemoveLiquidity } from '../hooks/useRemoveLiquidity';
import { usePair } from '../hooks/usePair';
import { getDirectedReserves, usePoolReserves } from '../hooks/usePoolReserves';
import { useNativeBalance, useTokenBalance } from '../hooks/useTokenBalance';
import { useRouterWeth } from '../hooks/useRouterWeth';
import { type Pool, usePools } from '../hooks/usePools';
import { applySlippage, formatExchangeRate, formatTokenAmount, parseTokenAmount } from '../lib/format';
import { useTransactionToast } from '../components/layout/useTransactionToast';
import { TokenSelector } from '../components/swap/TokenSelector';

const DEFAULT_SLIPPAGE_BPS = 50;

function TokenIcon({ token }: { token: TokenConfig }) {
  const hasImage = token.icon?.startsWith('/') || token.icon?.startsWith('https://');
  return hasImage
    ? <img className="token-icon token-icon--image" src={token.icon} alt="" />
    : <i className="token-icon" aria-hidden>{token.symbol.slice(0, 2).toUpperCase()}</i>;
}

type DepositEstimate = {
  amountA: bigint;
  amountB: bigint;
  ratio: string;
};

function estimateDeposit(
  amountA: bigint | undefined,
  amountB: bigint | undefined,
  reserveA: bigint | undefined,
  reserveB: bigint | undefined,
  tokenA: TokenConfig,
  tokenB: TokenConfig,
): DepositEstimate | undefined {
  if (amountA === undefined || amountB === undefined || amountA <= 0n || amountB <= 0n) {
    return undefined;
  }

  if (!reserveA || !reserveB || reserveA === 0n || reserveB === 0n) {
    return { amountA, amountB, ratio: 'New pool — you set the opening ratio' };
  }

  const optimalB = (amountA * reserveB) / reserveA;
  if (optimalB <= amountB) {
    return {
      amountA,
      amountB: optimalB,
      ratio: formatExchangeRate(reserveA, reserveB, tokenA.symbol, tokenB.symbol, tokenA.decimals, tokenB.decimals),
    };
  }

  const optimalA = (amountB * reserveA) / reserveB;
  return {
    amountA: optimalA,
    amountB,
    ratio: formatExchangeRate(reserveA, reserveB, tokenA.symbol, tokenB.symbol, tokenA.decimals, tokenB.decimals),
  };
}

function TokenInput({
  label,
  token,
  tokens,
  value,
  balance,
  onTokenChange,
  onAmountChange,
  onMax,
}: {
  label: string;
  token: TokenConfig;
  tokens: TokenConfig[];
  value: string;
  balance: bigint | undefined;
  onTokenChange: (token: TokenConfig) => void;
  onAmountChange: (value: string) => void;
  onMax: () => void;
}) {
  return (
    <div className="liquidity-input-card">
      <div className="input-card-header">
        <span>{label}</span>
        <span className="input-balance">
          Balance {formatTokenAmount(balance, token.decimals)}
          <button type="button" className="max-button" onClick={onMax}>MAX</button>
        </span>
      </div>
      <div className="liquidity-input-row">
        <input
          className="liquidity-amount"
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={value}
          onChange={(event) => onAmountChange(event.target.value)}
          aria-label={`${label} amount`}
        />
        <TokenSelector
          tokens={tokens}
          selected={token}
          balance={balance}
          onSelect={onTokenChange}
        />
      </div>
    </div>
  );
}

function StepStatus({ label, status, hash }: { label: string; status: string; hash?: `0x${string}` }) {
  const statusText = status === 'idle' ? 'Not needed yet' : status.replace('_', ' ');
  return (
    <div className="step-row">
      <span className={`step-icon step-icon--${status}`}>
        {status === 'confirmed' ? <Check size={13} /> : <span />}
      </span>
      <span className="step-label">{label}</span>
      <span className="step-status">{statusText}</span>
      {hash && chainContracts.blockExplorerUrl && (
        <a className="link" href={`${chainContracts.blockExplorerUrl}/tx/${hash}`} target="_blank" rel="noreferrer" aria-label={`View ${label} transaction`}>
          <ExternalLink size={13} />
        </a>
      )}
    </div>
  );
}

function PoolTokens({ pool }: { pool: Pool }) {
  return (
    <span className="pool-name">
      <span className="pool-icons"><TokenIcon token={pool.token0} /><TokenIcon token={pool.token1} /></span>
      <span><strong>{pool.token0.symbol}/{pool.token1.symbol}</strong><small>{pool.token0.name} · {pool.token1.name}</small></span>
    </span>
  );
}

function PoolReserves({ pool }: { pool: Pool }) {
  return <span className="pool-reserves">{formatTokenAmount(pool.reserve0, pool.token0.decimals)} {pool.token0.symbol}<br />{formatTokenAmount(pool.reserve1, pool.token1.decimals)} {pool.token1.symbol}</span>;
}

export function LiquidityPage() {
  const { address, isConnected } = useConnection();
  const chainId = useChainId();
  const { weth } = useRouterWeth();
  const tokens = useMemo(() => swapAssets(weth), [weth]);
  const [tokenA, setTokenA] = useState<TokenConfig | undefined>(tokens[0]);
  const [tokenB, setTokenB] = useState<TokenConfig | undefined>(tokens[1]);
  const [activeTab, setActiveTab] = useState<'pools' | 'positions'>('pools');
  const [search, setSearch] = useState('');
  const [composerMode, setComposerMode] = useState<'add' | 'create' | undefined>();
  const [removePool, setRemovePool] = useState<Pool | undefined>();
  const [removePercent, setRemovePercent] = useState('100');
  const [valueA, setValueA] = useState('');
  const [valueB, setValueB] = useState('');
  const [slippage, setSlippage] = useState((DEFAULT_SLIPPAGE_BPS / 100).toString());

  useEffect(() => {
    if (!tokens.length) return;
    if (!tokenA || !tokens.some((token) => token.address.toLowerCase() === tokenA.address.toLowerCase())) setTokenA(tokens[0]);
    if (!tokenB || !tokens.some((token) => token.address.toLowerCase() === tokenB.address.toLowerCase())) setTokenB(tokens[1] ?? tokens[0]);
  }, [tokenA, tokenB, tokens]);

  const wrongNetwork = isConnected && chainId !== chainContracts.chainId;
  const amountA = parseTokenAmount(valueA, tokenA?.decimals ?? 18);
  const amountB = parseTokenAmount(valueB, tokenB?.decimals ?? 18);
  const resolvedTokenA = resolveAssetAddress(tokenA, weth);
  const resolvedTokenB = resolveAssetAddress(tokenB, weth);
  const { balance: erc20BalanceA, refetch: refetchBalanceA } = useTokenBalance(tokenA?.isNative ? undefined : tokenA?.address, address);
  const { balance: erc20BalanceB, refetch: refetchBalanceB } = useTokenBalance(tokenB?.isNative ? undefined : tokenB?.address, address);
  const { balance: nativeBalance, refetch: refetchNativeBalance } = useNativeBalance(address);
  const balanceA = tokenA?.isNative ? nativeBalance : erc20BalanceA;
  const balanceB = tokenB?.isNative ? nativeBalance : erc20BalanceB;
  const { pools, isLoading: isLoadingPools, refetch: refetchPools } = usePools(tokens, weth, address);
  const { pairAddress, pairExists, isLoading: isPairLoading, refetch: refetchPair } = usePair(resolvedTokenA, resolvedTokenB);
  const { reserve0, reserve1, token0, token1, refetch: refetchReserves } = usePoolReserves(pairAddress);
  const directed = getDirectedReserves(resolvedTokenA, resolvedTokenB, token0, token1, reserve0, reserve1);
  const { data: lpBalance, refetch: refetchLpBalance } = useReadContract({
    address: pairAddress,
    abi: momoPairAbi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    query: { enabled: !!pairAddress && !!address },
  });

  const estimate = useMemo(
    () => tokenA && tokenB ? estimateDeposit(amountA, amountB, directed?.reserveIn, directed?.reserveOut, tokenA, tokenB) : undefined,
    [amountA, amountB, directed, tokenA, tokenB],
  );
  const slippageBps = Math.max(0, Math.min(5_000, Math.round((Number.parseFloat(slippage) || 0) * 100)));
  const minAmountA = estimate ? applySlippage(estimate.amountA, slippageBps, 'minOut') : undefined;
  const minAmountB = estimate ? applySlippage(estimate.amountB, slippageBps, 'minOut') : undefined;

  const refreshAfterSuccess = useCallback(() => {
    void refetchBalanceA();
    void refetchBalanceB();
    void refetchNativeBalance();
    void refetchPair();
    void refetchReserves();
    void refetchLpBalance();
    refetchPools();
  }, [refetchBalanceA, refetchBalanceB, refetchLpBalance, refetchNativeBalance, refetchPair, refetchPools, refetchReserves]);
  const liquidityState = useAddLiquidity(refreshAfterSuccess);
  const removeState = useRemoveLiquidity(refreshAfterSuccess);
  useTransactionToast({ id: 'add-liquidity', operation: 'Add liquidity', phase: liquidityState.phase, txHash: liquidityState.liquidityHash ?? liquidityState.approvalBHash ?? liquidityState.approvalAHash, errorMessage: liquidityState.errorMessage });
  useTransactionToast({ id: 'remove-liquidity', operation: 'Remove liquidity', phase: removeState.phase, txHash: removeState.removeHash ?? removeState.approvalHash, errorMessage: removeState.errorMessage });

  useEffect(() => {
    if (liquidityState.phase === 'confirmed') {
      void refetchPair();
      void refetchReserves();
      void refetchLpBalance();
    }
  }, [liquidityState.phase, refetchLpBalance, refetchPair, refetchReserves]);

  const insufficientBalanceA = amountA !== undefined && balanceA !== undefined && amountA > balanceA;
  const insufficientBalanceB = amountB !== undefined && balanceB !== undefined && amountB > balanceB;
  const sameToken = tokenA?.address.toLowerCase() === tokenB?.address.toLowerCase();
  const canAdd = Boolean(
    contractsConfigured() && isConnected && !wrongNetwork && tokenA && tokenB && !sameToken &&
    amountA && amountA > 0n && amountB && amountB > 0n && estimate && minAmountA !== undefined &&
    minAmountB !== undefined && !insufficientBalanceA && !insufficientBalanceB && !liquidityState.isBusy,
  );

  const selectTokenA = (next: TokenConfig) => {
    if (next.address.toLowerCase() === tokenB?.address.toLowerCase()) setTokenB(tokenA);
    setTokenA(next);
    liquidityState.reset();
  };
  const selectTokenB = (next: TokenConfig) => {
    if (next.address.toLowerCase() === tokenA?.address.toLowerCase()) setTokenA(tokenB);
    setTokenB(next);
    liquidityState.reset();
  };
  const filteredPools = useMemo(() => {
    const query = search.trim().toLowerCase();
    return pools.filter((pool) => {
      if (activeTab === 'positions' && (!pool.lpBalance || pool.lpBalance === 0n)) return false;
      return !query || [pool.token0.name, pool.token0.symbol, pool.token1.name, pool.token1.symbol].some((value) => value.toLowerCase().includes(query));
    });
  }, [activeTab, pools, search]);
  const openComposer = (mode: 'add' | 'create', pool?: Pool) => {
    if (pool) {
      setTokenA(pool.token0);
      setTokenB(pool.token1);
    }
    setComposerMode(mode);
    liquidityState.reset();
    window.requestAnimationFrame(() => document.getElementById('liquidity-composer')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const openRemove = (pool: Pool) => {
    setRemovePool(pool);
    setRemovePercent('100');
    removeState.reset();
    window.requestAnimationFrame(() => document.getElementById('remove-liquidity')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const removalBps = Math.max(0, Math.min(10_000, Math.round((Number.parseFloat(removePercent) || 0) * 100)));
  const removalLiquidity = removePool?.lpBalance ? (removePool.lpBalance * BigInt(removalBps)) / 10_000n : 0n;
  const removalAmount0 = removePool && removePool.totalSupply > 0n ? (removePool.reserve0 * removalLiquidity) / removePool.totalSupply : 0n;
  const removalAmount1 = removePool && removePool.totalSupply > 0n ? (removePool.reserve1 * removalLiquidity) / removePool.totalSupply : 0n;
  const removalMin0 = applySlippage(removalAmount0, slippageBps, 'minOut');
  const removalMin1 = applySlippage(removalAmount1, slippageBps, 'minOut');

  if (!contractsConfigured()) {
    return (
      <div className="page page-narrow">
        <div className="panel config-panel">
          <div className="eyebrow"><Droplets size={14} /> Liquidity</div>
          <h1>Configure the test deployment</h1>
          <p className="config-warning">Set <code>VITE_FACTORY_ADDRESS</code>, <code>VITE_ROUTER_ADDRESS</code>, and the branded <code>VITE_TOKENS</code> in <code>frontend/.env</code>.</p>
        </div>
      </div>
    );
  }

  if (!tokenA || !tokenB) return null;

  return (
    <div className="page page-wide">
      <section className="lp-hero">
        <div>
          <div className="eyebrow"><Droplets size={14} /> Liquidity pools</div>
          <h1>Earn from LP</h1>
          <p>Supply token pairs, receive LP tokens, and earn a share of the fees from swaps in your pool.</p>
          <a className="lp-learn-link" href="/help#liquidity"><CircleHelp size={15} /> Learn how liquidity works</a>
        </div>
        <div className="lp-hero-actions">
          <div className="network-badge"><span className="network-dot" /> {momoChain.name}</div>
          <div><button type="button" className="btn btn-secondary" onClick={() => openComposer('create')}><Plus size={16} /> Create pool</button><button type="button" className="btn btn-primary" onClick={() => openComposer('add')}><Droplets size={16} /> Add liquidity</button></div>
        </div>
      </section>

      <section className="pool-directory">
        <div className="pool-directory-top">
          <div className="pool-tabs" role="tablist" aria-label="Liquidity views">
            <button type="button" role="tab" aria-selected={activeTab === 'pools'} className={activeTab === 'pools' ? 'pool-tab pool-tab--active' : 'pool-tab'} onClick={() => setActiveTab('pools')}>All pools</button>
            <button type="button" role="tab" aria-selected={activeTab === 'positions'} className={activeTab === 'positions' ? 'pool-tab pool-tab--active' : 'pool-tab'} onClick={() => setActiveTab('positions')}>My positions</button>
          </div>
          <label className="pool-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search pools" aria-label="Search pools" /></label>
        </div>
        <div className="pool-directory-note"><Info size={14} /> <span>Each swap charges a 0.30% fee. Returns depend on pool activity and your share of liquidity.</span></div>
        <div className="pool-table" role="table" aria-label={activeTab === 'pools' ? 'Available pools' : 'Your liquidity positions'}>
          <div className="pool-row pool-row--header" role="row"><span>Pool</span><span>Reserves</span><span>Swap fee</span><span>{activeTab === 'pools' ? 'LP supply' : 'Your position'}</span><span /></div>
          {filteredPools.map((pool) => {
            const share = pool.lpBalance && pool.totalSupply > 0n ? Number((pool.lpBalance * 10_000n) / pool.totalSupply) / 100 : 0;
            const underlying0 = pool.lpBalance && pool.totalSupply > 0n ? (pool.reserve0 * pool.lpBalance) / pool.totalSupply : 0n;
            const underlying1 = pool.lpBalance && pool.totalSupply > 0n ? (pool.reserve1 * pool.lpBalance) / pool.totalSupply : 0n;
            return <div className="pool-row" role="row" key={pool.address}>
              <PoolTokens pool={pool} />
              <PoolReserves pool={pool} />
              <span className="fee-pill">0.30%</span>
              {activeTab === 'pools' ? <span>{formatTokenAmount(pool.totalSupply, 18)} LP</span> : <span className="position-value"><strong>{formatTokenAmount(pool.lpBalance, 18)} LP · {share.toLocaleString(undefined, { maximumFractionDigits: 2 })}%</strong><small>{formatTokenAmount(underlying0, pool.token0.decimals)} {pool.token0.symbol} + {formatTokenAmount(underlying1, pool.token1.decimals)} {pool.token1.symbol}</small></span>}
              {activeTab === 'positions' ? <span className="pool-actions"><button type="button" className="btn btn-secondary btn-sm" onClick={() => openComposer('add', pool)}>Add</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => openRemove(pool)}>Remove</button></span> : <button type="button" className="btn btn-secondary btn-sm" onClick={() => openComposer('add', pool)}>Add liquidity</button>}
            </div>;
          })}
          {!isLoadingPools && filteredPools.length === 0 && <div className="pool-empty">{activeTab === 'positions' ? (isConnected ? 'You do not have LP tokens in any available pool yet.' : 'Connect your wallet to view your liquidity positions.') : 'No pools match your search.'}</div>}
          {isLoadingPools && <div className="pool-empty">Loading pools…</div>}
        </div>
      </section>

      {removePool && <section id="remove-liquidity" className="remove-panel panel">
        <div className="composer-heading remove-heading"><div className="remove-heading-copy"><span className="pool-icons remove-pair-icons"><TokenIcon token={removePool.token0} /><TokenIcon token={removePool.token1} /></span><div><div className="eyebrow"><Droplets size={14} /> Withdraw liquidity</div><h2>Remove {removePool.token0.symbol}/{removePool.token1.symbol} liquidity</h2><p>Burn LP tokens to receive your proportional share of the pool. ETH is returned as native ETH.</p></div></div><button type="button" className="btn btn-ghost btn-icon" onClick={() => setRemovePool(undefined)} aria-label="Close remove liquidity form"><X size={17} /></button></div>
        <div className="remove-layout">
          <div className="remove-input-summary">
            <div className="remove-section-label">Amount to remove</div>
            <div className="remove-percentages" role="group" aria-label="Liquidity percentage to remove">
              {[25, 50, 75, 100].map((percent) => <button key={percent} type="button" className={Number.parseFloat(removePercent) === percent ? 'remove-percentage remove-percentage--active' : 'remove-percentage'} onClick={() => setRemovePercent(percent.toString())}>{percent}%</button>)}
              <label className="remove-custom"><span>Custom</span><input type="number" min="0" max="100" step="0.01" value={removePercent} onChange={(event) => setRemovePercent(event.target.value)} />%</label>
            </div>
            <div className="remove-lp-balance"><span>LP tokens to burn</span><strong>{formatTokenAmount(removalLiquidity, 18)} LP</strong><small>Available: {formatTokenAmount(removePool.lpBalance, 18)} LP</small></div>
          </div>
          <div className="remove-receive"><span className="remove-section-label">You receive approximately</span><div className="remove-token-amount"><TokenIcon token={removePool.token0} /><strong>{formatTokenAmount(removalAmount0, removePool.token0.decimals)} <small>{removePool.token0.symbol}</small></strong></div><div className="remove-token-amount"><TokenIcon token={removePool.token1} /><strong>{formatTokenAmount(removalAmount1, removePool.token1.decimals)} <small>{removePool.token1.symbol}</small></strong></div><small className="remove-minimum">Minimum received · {(slippageBps / 100).toFixed(2)}% slippage<br />{formatTokenAmount(removalMin0, removePool.token0.decimals)} {removePool.token0.symbol} · {formatTokenAmount(removalMin1, removePool.token1.decimals)} {removePool.token1.symbol}</small></div>
        </div>
        {!isConnected && <p className="form-message">Connect your wallet to remove liquidity.</p>}
        {wrongNetwork && <p className="form-message form-message--error">Switch to {momoChain.name} before removing liquidity.</p>}
        {removalBps <= 0 && <p className="form-message form-message--error">Choose an amount greater than 0%.</p>}
        <button type="button" className="btn btn-danger btn-full btn-large" disabled={!isConnected || wrongNetwork || removalLiquidity === 0n || !removePool.lpBalance || removeState.isBusy} onClick={() => {
          const removeToken0 = resolveAssetAddress(removePool.token0, weth);
          const removeToken1 = resolveAssetAddress(removePool.token1, weth);
          if (!removeToken0 || !removeToken1) return;
          void removeState.removeLiquidity({ pair: removePool.address, tokenA: removeToken0, tokenB: removeToken1, liquidity: removalLiquidity, minAmountA: removalMin0, minAmountB: removalMin1, nativeA: !!removePool.token0.isNative, nativeB: !!removePool.token1.isNative });
        }}>{removeState.isBusy ? 'Processing…' : removeState.approvalStatus === 'idle' ? 'Approve LP & remove' : 'Remove liquidity'}</button>
      </section>}

      {composerMode && <div id="liquidity-composer" className="liquidity-composer">
        <div className="composer-heading"><div><div className="eyebrow"><Droplets size={14} /> {composerMode === 'create' ? 'New pool' : 'Liquidity deposit'}</div><h2>{composerMode === 'create' ? 'Create a pool' : 'Add liquidity'}</h2><p>{composerMode === 'create' ? 'Choose two supported tokens and provide the first liquidity for this pair.' : 'Choose a pair and enter the amounts to supply.'}</p></div><button type="button" className="btn btn-ghost btn-icon" onClick={() => setComposerMode(undefined)} aria-label="Close liquidity form"><X size={17} /></button></div>
      <div className="liquidity-layout">
        <section className="panel liquidity-panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Deposit tokens</h2>
              <p className="panel-subtitle">The router creates a new pair automatically if it does not exist.</p>
            </div>
            <button type="button" className="btn btn-ghost btn-icon" aria-label="Liquidity settings">
              <Settings2 size={17} />
            </button>
          </div>

          <TokenInput label="Token A" token={tokenA} tokens={tokens} value={valueA} balance={balanceA} onTokenChange={selectTokenA} onAmountChange={setValueA} onMax={() => setValueA(balanceA === undefined ? '' : formatTokenAmount(balanceA, tokenA.decimals, 18).replaceAll(',', ''))} />
          <div className="pair-divider"><span><ArrowDown size={15} /></span></div>
          <TokenInput label="Token B" token={tokenB} tokens={tokens} value={valueB} balance={balanceB} onTokenChange={selectTokenB} onAmountChange={setValueB} onMax={() => setValueB(balanceB === undefined ? '' : formatTokenAmount(balanceB, tokenB.decimals, 18).replaceAll(',', ''))} />

          <div className="liquidity-settings">
            <div className="detail-row"><span>Slippage tolerance</span><label className="slippage-input"><input type="number" min="0" max="50" step="0.1" value={slippage} onChange={(event) => setSlippage(event.target.value)} /> %</label></div>
            <div className="detail-row"><span>Pool</span><span className="detail-value">{isPairLoading ? 'Looking up…' : pairExists ? 'Existing pair' : 'New pair on deposit'}</span></div>
          </div>

          {directed && directed.reserveIn > 0n && directed.reserveOut > 0n ? (
            <div className="ratio-callout"><Info size={15} /><span>Deposit ratio: <strong>{estimate?.ratio ?? `1 ${tokenA.symbol} follows the current pool ratio`}</strong></span></div>
          ) : (
            <div className="ratio-callout"><Info size={15} /><span>This is a new pool. Your deposit establishes the initial price.</span></div>
          )}

          {sameToken && <p className="form-message form-message--error">Choose two different tokens.</p>}
          {insufficientBalanceA && <p className="form-message form-message--error">Insufficient {tokenA.symbol} balance.</p>}
          {insufficientBalanceB && <p className="form-message form-message--error">Insufficient {tokenB.symbol} balance.</p>}
          {!isConnected && <p className="form-message">Connect your wallet to add liquidity.</p>}
          {wrongNetwork && <p className="form-message form-message--error">Switch to {momoChain.name} before supplying.</p>}

          <button
            type="button"
            className="btn btn-primary btn-full btn-large"
            disabled={!canAdd}
            onClick={() => {
              if (amountA && amountB && minAmountA !== undefined && minAmountB !== undefined) {
                if (!resolvedTokenA || !resolvedTokenB) return;
                void liquidityState.addLiquidity({ tokenA: resolvedTokenA, tokenB: resolvedTokenB, amountA, amountB, minAmountA, minAmountB, wrapNativeA: !!tokenA.isNative, wrapNativeB: !!tokenB.isNative });
              }
            }}
          >
            {liquidityState.isBusy ? 'Processing…' : 'Add liquidity'}
          </button>
        </section>

        <aside className="liquidity-sidebar">
          <section className="panel summary-panel">
            <div className="summary-heading"><h2>Estimated deposit</h2><span className="summary-icon"><Droplets size={16} /></span></div>
            <div className="summary-amount"><span className="summary-token"><TokenIcon token={tokenA} />{tokenA.symbol}</span><strong>{formatTokenAmount(estimate?.amountA, tokenA.decimals)}</strong></div>
            <div className="summary-amount"><span className="summary-token"><TokenIcon token={tokenB} />{tokenB.symbol}</span><strong>{formatTokenAmount(estimate?.amountB, tokenB.decimals)}</strong></div>
            {estimate && <><div className="summary-divider" />
              {/* <div className="detail-row"><span>Minimum deposit after slippage</span><span>{formatTokenAmount(minAmountA, tokenA.decimals)} {tokenA.symbol} / {formatTokenAmount(minAmountB, tokenB.decimals)} {tokenB.symbol}</span></div> */}
            </>}
            {pairExists && lpBalance !== undefined && <div className="detail-row"><span>Your current LP tokens</span><span>{formatTokenAmount(lpBalance, 18)} LP</span></div>}
          </section>

          <section className="panel transaction-panel">
            <h2>Transaction steps</h2>
            {!tokenA.isNative && <StepStatus label={`Approve ${tokenA.symbol}`} status={liquidityState.approvalAStatus} hash={liquidityState.approvalAHash} />}
            {!tokenB.isNative && <StepStatus label={`Approve ${tokenB.symbol}`} status={liquidityState.approvalBStatus} hash={liquidityState.approvalBHash} />}
            <StepStatus label="Add liquidity" status={liquidityState.liquidityStatus} hash={liquidityState.liquidityHash} />
          </section>

        </aside>
      </div>
      </div>}
    </div>
  );
}
