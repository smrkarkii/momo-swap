import { ArrowDown, Check, Droplets, ExternalLink, Info, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useChainId, useConnection, useReadContract } from 'wagmi';
import { chainContracts, contractsConfigured, resolveAssetAddress, swapAssets, type TokenConfig } from '../config/contracts';
import { momoChain } from '../config/chains';
import { momoPairAbi } from '../contracts/abi/MomoPair';
import { useAddLiquidity } from '../hooks/useAddLiquidity';
import { usePair } from '../hooks/usePair';
import { getDirectedReserves, usePoolReserves } from '../hooks/usePoolReserves';
import { useNativeBalance, useTokenBalance } from '../hooks/useTokenBalance';
import { useRouterWeth } from '../hooks/useRouterWeth';
import { applySlippage, formatExchangeRate, formatTokenAmount, parseTokenAmount } from '../lib/format';
import { TxStatus } from '../components/layout/TxStatus';

const DEFAULT_SLIPPAGE_BPS = 50;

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
        <select
          className="token-select token-select--compact"
          value={token.address}
          onChange={(event) => {
            const next = tokens.find((item) => item.address === event.target.value);
            if (next) onTokenChange(next);
          }}
          aria-label={`${label} token`}
        >
          {tokens.map((item) => <option key={item.address} value={item.address}>{item.symbol}</option>)}
        </select>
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

export function LiquidityPage() {
  const { address, isConnected } = useConnection();
  const chainId = useChainId();
  const { weth } = useRouterWeth();
  const tokens = useMemo(() => swapAssets(weth), [weth]);
  const [tokenA, setTokenA] = useState<TokenConfig | undefined>(tokens[0]);
  const [tokenB, setTokenB] = useState<TokenConfig | undefined>(tokens[1]);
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
  }, [refetchBalanceA, refetchBalanceB, refetchLpBalance, refetchNativeBalance, refetchPair, refetchReserves]);
  const liquidityState = useAddLiquidity(refreshAfterSuccess);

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
      <section className="page-intro page-intro--split">
        <div>
          <div className="eyebrow"><Droplets size={14} /> Liquidity milestone</div>
          <h1>Add liquidity</h1>
          <p>Seed a MomoSwap pool and receive LP tokens for your position.</p>
        </div>
        <div className="network-badge"><span className="network-dot" /> {momoChain.name}</div>
      </section>

      <div className="liquidity-layout">
        <section className="panel liquidity-panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Deposit tokens</h2>
              <p className="panel-subtitle">Choose a pair and enter the amounts to supply.</p>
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

          {(tokenA.isNative || tokenB.isNative) && (
            <p className="form-message">ETH is wrapped to WETH first, then supplied. If the pool accepts less ETH than entered, the remainder stays as WETH in your wallet.</p>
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
            <div className="summary-heading"><h2>Deposit summary</h2><span className="summary-icon"><Droplets size={16} /></span></div>
            <div className="summary-amount"><span>{tokenA.symbol}</span><strong>{formatTokenAmount(estimate?.amountA, tokenA.decimals)}</strong></div>
            <div className="summary-amount"><span>{tokenB.symbol}</span><strong>{formatTokenAmount(estimate?.amountB, tokenB.decimals)}</strong></div>
            <div className="summary-divider" />
            <div className="detail-row"><span>Minimum received</span><span>{formatTokenAmount(minAmountA, tokenA.decimals)} / {formatTokenAmount(minAmountB, tokenB.decimals)}</span></div>
            <div className="detail-row"><span>LP balance</span><span>{pairExists ? formatTokenAmount(lpBalance, 18) : '—'}</span></div>
          </section>

          <section className="panel transaction-panel">
            <h2>Transaction steps</h2>
            {tokenA.isNative && <StepStatus label="Wrap ETH" status={liquidityState.wrapAStatus} hash={liquidityState.wrapAHash} />}
            {tokenB.isNative && <StepStatus label="Wrap ETH" status={liquidityState.wrapBStatus} hash={liquidityState.wrapBHash} />}
            <StepStatus label={`Approve ${tokenA.isNative ? 'WETH' : tokenA.symbol}`} status={liquidityState.approvalAStatus} hash={liquidityState.approvalAHash} />
            <StepStatus label={`Approve ${tokenB.isNative ? 'WETH' : tokenB.symbol}`} status={liquidityState.approvalBStatus} hash={liquidityState.approvalBHash} />
            <StepStatus label="Add liquidity" status={liquidityState.liquidityStatus} hash={liquidityState.liquidityHash} />
            <TxStatus phase={liquidityState.phase} errorMessage={liquidityState.errorMessage} onDismiss={liquidityState.reset} />
          </section>

          {liquidityState.phase === 'confirmed' && (
            <section className="success-panel">
              <Check size={18} />
              <div><strong>Liquidity added</strong><p>{tokenA.symbol}/{tokenB.symbol} is now live.</p></div>
              {pairAddress && chainContracts.blockExplorerUrl && <a href={`${chainContracts.blockExplorerUrl}/address/${pairAddress}`} target="_blank" rel="noreferrer" className="link"><ExternalLink size={14} /> Pair</a>}
              {liquidityState.liquidityHash && chainContracts.blockExplorerUrl && <a href={`${chainContracts.blockExplorerUrl}/tx/${liquidityState.liquidityHash}`} target="_blank" rel="noreferrer" className="link"><ExternalLink size={14} /> Transaction</a>}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
