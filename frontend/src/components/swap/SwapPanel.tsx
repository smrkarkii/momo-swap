import { ArrowDown, ChevronDown, CircleDot, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useConnection, useChainId } from 'wagmi';
import { chainContracts, contractsConfigured, resolveAssetAddress, swapAssets } from '../../config/contracts';
import type { TokenConfig } from '../../config/contracts';
import { TokenSelector } from './TokenSelector';
import { useTransactionToast } from '../layout/useTransactionToast';
import { usePair } from '../../hooks/usePair';
import { useNativeBalance, useTokenAllowance, useTokenBalance } from '../../hooks/useTokenBalance';
import { useRouterWeth } from '../../hooks/useRouterWeth';
import { usePoolReserves, getDirectedReserves } from '../../hooks/usePoolReserves';
import { useQuote, type SwapMode } from '../../hooks/useQuote';
import { useSwap } from '../../hooks/useSwap';
import { usePools } from '../../hooks/usePools';
import { Link } from 'react-router-dom';
import {
  applySlippage,
  computePriceImpact,
  formatExchangeRate,
  formatPriceImpact,
  formatTokenAmount,
  parseTokenAmount,
} from '../../lib/format';

const DEFAULT_SLIPPAGE_BPS = 50; // 0.5%
const SLIPPAGE_PRESETS = [10, 50, 100];

function deriveSwapFee(
  amountIn: bigint | undefined,
  amountOut: bigint | undefined,
  reserveIn: bigint | undefined,
  reserveOut: bigint | undefined,
) {
  if (!amountIn || !amountOut || !reserveIn || !reserveOut || amountOut >= reserveOut) return undefined;
  // Solve the constant-product output for the input that reached the reserves.
  // This uses the router's live quote, so it remains aligned with its fee logic.
  const effectiveInput = (reserveIn * amountOut) / (reserveOut - amountOut);
  if (effectiveInput >= amountIn) return undefined;
  const amount = amountIn - effectiveInput;
  const bps = Number((amount * 10_000n) / amountIn);
  return { amount, percentage: bps / 100 };
}

export function SwapPanel() {
  const { address, isConnected } = useConnection();
  const chainId = useChainId();
  const { weth } = useRouterWeth();
  const tokens = useMemo(() => swapAssets(weth), [weth]);

  const [mode, setMode] = useState<SwapMode>('exactIn');
  const [inputToken, setInputToken] = useState<TokenConfig | undefined>();
  const [outputToken, setOutputToken] = useState<TokenConfig | undefined>();
  const [inputValue, setInputValue] = useState('');
  const [outputValue, setOutputValue] = useState('');
  const [slippageBps, setSlippageBps] = useState(DEFAULT_SLIPPAGE_BPS);
  const [showSettings, setShowSettings] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [hasSelectedInitialPair, setHasSelectedInitialPair] = useState(false);
  const { pools, isLoading: isLoadingPools } = usePools(tokens, weth);

  const availablePools = useMemo(
    () => pools.filter((pool) => pool.reserve0 > 0n && pool.reserve1 > 0n),
    [pools],
  );
  const assetMatches = useCallback((first: TokenConfig | undefined, second: TokenConfig | undefined) =>
    !!first && !!second && resolveAssetAddress(first, weth)?.toLowerCase() === resolveAssetAddress(second, weth)?.toLowerCase(), [weth]);
  const availableInputTokens = useMemo(
    () => tokens.filter((token) => availablePools.some((pool) => assetMatches(token, pool.token0) || assetMatches(token, pool.token1))),
    [assetMatches, availablePools, tokens],
  );
  const availableOutputTokens = useMemo(() => {
    if (!inputToken) return [];
    const options = availablePools.flatMap((pool) => {
      if (assetMatches(inputToken, pool.token0)) return [pool.token1];
      if (assetMatches(inputToken, pool.token1)) return [pool.token0];
      return [];
    });
    return options.filter((token, index) => options.findIndex((candidate) => assetMatches(token, candidate)) === index);
  }, [assetMatches, availablePools, inputToken]);

  const inputAmount = parseTokenAmount(inputValue, inputToken?.decimals ?? 18);
  const outputAmount = parseTokenAmount(outputValue, outputToken?.decimals ?? 18);

  const quoteAmount = mode === 'exactIn' ? inputAmount : outputAmount;
  const resolvedInputToken = resolveAssetAddress(inputToken, weth);
  const resolvedOutputToken = resolveAssetAddress(outputToken, weth);

  useEffect(() => {
    if (!tokens.length || isLoadingPools) return;
    if (!hasSelectedInitialPair) {
      const availablePool = availablePools[0];
      if (availablePool) {
        setInputToken(availablePool.token0);
        setOutputToken(availablePool.token1);
      }
      setHasSelectedInitialPair(true);
      return;
    }
    const inputStillAvailable = availableInputTokens.some((token) => assetMatches(inputToken, token));
    const nextInput = inputStillAvailable ? inputToken : availableInputTokens[0];
    const outputs = nextInput ? availablePools.flatMap((pool) => assetMatches(nextInput, pool.token0) ? [pool.token1] : assetMatches(nextInput, pool.token1) ? [pool.token0] : []) : [];
    const outputStillAvailable = outputs.some((token) => assetMatches(outputToken, token));
    if (!inputStillAvailable) setInputToken(nextInput);
    if (!outputStillAvailable) setOutputToken(outputs[0]);
  }, [assetMatches, availableInputTokens, availablePools, hasSelectedInitialPair, inputToken, isLoadingPools, outputToken, tokens]);

  const { pairAddress, pairExists, refetch: refetchPair } = usePair(
    resolvedInputToken,
    resolvedOutputToken,
  );

  const { reserve0, reserve1, token0, token1, refetch: refetchReserves } = usePoolReserves(pairAddress);

  const directed = getDirectedReserves(
    resolvedInputToken,
    resolvedOutputToken,
    token0,
    token1,
    reserve0 !== undefined ? BigInt(reserve0) : undefined,
    reserve1 !== undefined ? BigInt(reserve1) : undefined,
  );

  const { quotedAmount, isLoading: isQuoteLoading, isError: isQuoteError, refetch: refetchQuote } = useQuote({
    mode,
    amount: quoteAmount,
    inputToken: resolvedInputToken,
    outputToken: resolvedOutputToken,
    pairAddress,
  });

  const { balance: inputBalance, refetch: refetchInputBalance } = useTokenBalance(
    inputToken?.isNative ? undefined : inputToken?.address,
    address,
  );
  const { balance: outputBalance, refetch: refetchOutputBalance } = useTokenBalance(
    outputToken?.isNative ? undefined : outputToken?.address,
    address,
  );
  const { balance: nativeBalance, refetch: refetchNativeBalance } = useNativeBalance(address);
  const { allowance, refetch: refetchAllowance } = useTokenAllowance(inputToken?.isNative ? undefined : inputToken?.address, address, chainContracts.router);
  const displayedInputBalance = inputToken?.isNative ? nativeBalance : inputBalance;
  const displayedOutputBalance = outputToken?.isNative ? nativeBalance : outputBalance;

  const refreshAfterSuccess = useCallback(() => {
    void refetchInputBalance();
    void refetchOutputBalance();
    void refetchNativeBalance();
    void refetchAllowance();
    void refetchPair();
    void refetchReserves();
    void refetchQuote();
  }, [refetchAllowance, refetchInputBalance, refetchNativeBalance, refetchOutputBalance, refetchPair, refetchQuote, refetchReserves]);

  const { executeSwap, reset, phase, errorMessage, txHash, isBusy, approvalStatus, approvalHash } = useSwap(
    refreshAfterSuccess,
  );
  useTransactionToast({ id: 'swap', operation: 'Swap', phase, txHash, errorMessage });

  const displayOutput =
    mode === 'exactIn'
      ? quotedAmount !== undefined
        ? formatTokenAmount(quotedAmount, outputToken?.decimals ?? 18)
        : ''
      : outputValue;

  const displayInput =
    mode === 'exactOut'
      ? quotedAmount !== undefined
        ? formatTokenAmount(quotedAmount, inputToken?.decimals ?? 18)
        : ''
      : inputValue;

  const slippageDisplay = useMemo(() => {
    if (!quotedAmount || quotedAmount === 0n) return '—';
    if (mode === 'exactIn') {
      const minOut = applySlippage(quotedAmount, slippageBps, 'minOut');
      return `${formatTokenAmount(minOut, outputToken?.decimals ?? 18)} ${outputToken?.symbol ?? ''}`;
    }
    const maxIn = applySlippage(quotedAmount, slippageBps, 'maxIn');
    return `${formatTokenAmount(maxIn, inputToken?.decimals ?? 18)} ${inputToken?.symbol ?? ''}`;
  }, [quotedAmount, mode, slippageBps, inputToken, outputToken]);

  const priceImpact = useMemo(() => {
    if (!quotedAmount || !quoteAmount || quoteAmount === 0n || !directed) {
      return undefined;
    }
    if (mode === 'exactIn') {
      return computePriceImpact(
        quoteAmount,
        quotedAmount,
        directed.reserveIn,
        directed.reserveOut,
      );
    }
    return computePriceImpact(
      quotedAmount,
      quoteAmount,
      directed.reserveIn,
      directed.reserveOut,
    );
  }, [quotedAmount, quoteAmount, directed, mode]);

  const swapFee = useMemo(() => {
    if (mode === 'exactIn') {
      return deriveSwapFee(quoteAmount, quotedAmount, directed?.reserveIn, directed?.reserveOut);
    }
    return deriveSwapFee(quotedAmount, quoteAmount, directed?.reserveIn, directed?.reserveOut);
  }, [directed, mode, quoteAmount, quotedAmount]);

  const exchangeRate = useMemo(() => {
    if (!quotedAmount || !quoteAmount || quoteAmount === 0n) return '—';
    if (mode === 'exactIn') {
      return formatExchangeRate(
        quoteAmount,
        quotedAmount,
        inputToken?.symbol ?? '',
        outputToken?.symbol ?? '',
        inputToken?.decimals ?? 18,
        outputToken?.decimals ?? 18,
      );
    }
    return formatExchangeRate(
      quotedAmount,
      quoteAmount,
      inputToken?.symbol ?? '',
      outputToken?.symbol ?? '',
      inputToken?.decimals ?? 18,
      outputToken?.decimals ?? 18,
    );
  }, [quotedAmount, quoteAmount, mode, inputToken, outputToken]);

  const handleSwapTokens = () => {
    const prevInput = inputToken;
    const prevOutput = outputToken;
    setInputToken(prevOutput);
    setOutputToken(prevInput);
    setMode('exactIn');
    setInputValue(displayOutput);
    setOutputValue('');
    reset();
  };

  const handleSwap = async () => {
    if (!inputToken || !outputToken || !pairAddress || !quoteAmount) return;
    if (!resolvedInputToken || !resolvedOutputToken) return;
    await executeSwap({ mode, inputIsNative: !!inputToken.isNative, outputIsNative: !!outputToken.isNative, inputToken: resolvedInputToken, outputToken: resolvedOutputToken, pairAddress, amount: quoteAmount, slippageBps });
  };

  const wrongNetwork = isConnected && chainId !== chainContracts.chainId;
  const canSwap =
    contractsConfigured() &&
    isConnected &&
    !wrongNetwork &&
    pairExists &&
    !!quotedAmount &&
    quotedAmount > 0n &&
    !!quoteAmount &&
    quoteAmount > 0n &&
    !isBusy &&
    !isQuoteLoading &&
    inputToken &&
    outputToken;

  const insufficientBalance =
    mode === 'exactIn' &&
    inputAmount !== undefined &&
    displayedInputBalance !== undefined &&
    inputAmount > displayedInputBalance;

  const insufficientBalanceExactOut =
    mode === 'exactOut' &&
    quotedAmount !== undefined &&
    displayedInputBalance !== undefined &&
    applySlippage(quotedAmount, slippageBps, 'maxIn') > displayedInputBalance;
  const hasLiquidity = !!directed && directed.reserveIn > 0n && directed.reserveOut > 0n;
  const requiredAllowance = mode === 'exactIn' ? inputAmount : quotedAmount === undefined ? undefined : applySlippage(quotedAmount, slippageBps, 'maxIn');
  const needsApproval = !inputToken?.isNative && requiredAllowance !== undefined && allowance < requiredAllowance;

  if (!contractsConfigured()) {
    return (
      <div className="panel">
        <h1 className="page-title">Swap</h1>
        <p className="config-warning">
          Contract addresses are not configured. Set{' '}
          <code>VITE_FACTORY_ADDRESS</code>, <code>VITE_ROUTER_ADDRESS</code>, and{' '}
          <code>VITE_TOKENS</code> in <code>frontend/.env</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h1 className="page-title">Swap</h1>
          <span className="swap-live-badge"><CircleDot size={13} /> {availablePools.length} live {availablePools.length === 1 ? 'pair' : 'pairs'}</span>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label="Swap settings"
          onClick={() => setShowSettings((v) => !v)}
        >
          <Settings2 size={16} />
        </button>
      </div>

      {showSettings && (
        <div className="settings-panel">
          <label className="field-label" htmlFor="slippage">
            Slippage tolerance (%)
          </label>
          <div className="slippage-presets" aria-label="Slippage tolerance presets">
            {SLIPPAGE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`slippage-preset${slippageBps === preset ? ' slippage-preset--active' : ''}`}
                onClick={() => setSlippageBps(preset)}
              >
                {preset / 100}%
              </button>
            ))}
          </div>
          <input
            id="slippage"
            type="number"
            className="input"
            min={0.01}
            max={50}
            step={0.01}
            value={slippageBps / 100}
            onChange={(e) => {
              const pct = parseFloat(e.target.value);
              if (!Number.isNaN(pct)) setSlippageBps(Math.max(0, Math.min(5_000, Math.round(pct * 100))));
            }}
          />
        </div>
      )}

      <div className={`swap-field${mode === 'exactIn' ? ' swap-field--active' : ''}`}>
        <div className="swap-field-header">
          <span className="field-label">
            {mode === 'exactIn' ? 'You pay' : 'Maximum you will pay'}
          </span>
        </div>
        <div className="swap-field-row">
          <TokenSelector
            tokens={availableInputTokens}
            selected={inputToken}
            onSelect={(t) => {
              const nextOutputs = availablePools.flatMap((pool) => assetMatches(t, pool.token0) ? [pool.token1] : assetMatches(t, pool.token1) ? [pool.token0] : []);
              setInputToken(t);
              if (!outputToken || !nextOutputs.some((candidate) => candidate.address.toLowerCase() === outputToken.address.toLowerCase())) setOutputToken(nextOutputs[0]);
              setInputValue('');
              setOutputValue('');
              reset();
            }}
            balance={displayedInputBalance}
          />
          <input
            type="text"
            inputMode="decimal"
            className="amount-input"
            placeholder="0.0"
            value={displayInput}
            aria-label={`Amount of ${inputToken?.symbol ?? 'input token'}`}
            onChange={(e) => {
              setMode('exactIn');
              setInputValue(e.target.value);
              setOutputValue('');
              reset();
            }}
          />
        </div>
      </div>

      <div className="swap-direction">
        <button
          type="button"
          className="btn btn-ghost btn-icon swap-flip"
          aria-label="Flip tokens"
          onClick={handleSwapTokens}
        >
          <ArrowDown size={16} />
        </button>
      </div>

      <div className={`swap-field swap-field--output${mode === 'exactOut' ? ' swap-field--active' : ''}`}>
        <div className="swap-field-header">
          <span className="field-label">
            {mode === 'exactIn' ? 'You receive approximately' : 'You receive'}
          </span>
        </div>
        <div className="swap-field-row">
          <TokenSelector
            tokens={availableOutputTokens}
            selected={outputToken}
            onSelect={(t) => {
              setOutputToken(t);
              setInputValue('');
              setOutputValue('');
              reset();
            }}
            balance={displayedOutputBalance}
          />
          <input
            type="text"
            inputMode="decimal"
            className="amount-input"
            placeholder="0.0"
            value={displayOutput}
            aria-label={`Amount of ${outputToken?.symbol ?? 'output token'}`}
            onChange={(e) => {
              setMode('exactOut');
              setOutputValue(e.target.value);
              setInputValue('');
              reset();
            }}
          />
        </div>
      </div>

      <div className="swap-details">
        <div className="detail-row">
          <span className="text-muted">Rate</span>
          <span>{exchangeRate}</span>
        </div>
        <div className="detail-row">
          <span className="text-muted">Fee</span>
          <span>{swapFee ? `${formatTokenAmount(swapFee.amount, inputToken?.decimals ?? 18)} ${inputToken?.symbol ?? ''}` : '—'}</span>
        </div>
        <button type="button" className="swap-details-toggle" onClick={() => setShowDetails((visible) => !visible)} aria-expanded={showDetails}>
          Trade details <ChevronDown size={14} className={showDetails ? 'swap-details-chevron--open' : undefined} />
        </button>
        {showDetails && (
          <div className="swap-details-expanded">
            <div className="detail-row"><span className="text-muted">Price impact</span><span>{formatPriceImpact(priceImpact)}</span></div>
            <div className="detail-row"><span className="text-muted">Slippage tolerance</span><span>{(slippageBps / 100).toFixed(slippageBps % 100 === 0 ? 0 : 2)}%</span></div>
            <div className="detail-row"><span className="text-muted">{mode === 'exactIn' ? 'Minimum received' : 'Maximum sold'}</span><span>{slippageDisplay}</span></div>
            <div className="detail-row"><span className="text-muted">Route</span><span>{inputToken?.symbol} → {outputToken?.symbol}{!pairExists && ' (no pool)'}</span></div>
          </div>
        )}
      </div>

      {isConnected && !inputToken?.isNative && requiredAllowance !== undefined && (
        <div className="swap-approval text-muted">
          <span>Approval: {approvalStatus === 'idle' ? (needsApproval ? 'required' : 'ready') : approvalStatus.replace('_', ' ')}</span>
          {approvalHash && chainContracts.blockExplorerUrl && <a className="link" href={`${chainContracts.blockExplorerUrl}/tx/${approvalHash}`} target="_blank" rel="noreferrer">View approval</a>}
        </div>
      )}

      {!isConnected && (
        <p className="hint text-muted">Connect wallet to swap.</p>
      )}

      {availablePools.length === 0 && !isLoadingPools && (
        <p className="hint text-muted">No live pools are available yet. <Link to="/liquidity" className="link">Create a pool</Link> to begin swapping.</p>
      )}

      {pairExists && !hasLiquidity && <p className="hint text-error">This pool has zero liquidity.</p>}
      {quoteAmount === undefined && (inputValue || outputValue) && <p className="hint text-error">Enter a valid amount.</p>}
      {isQuoteError && <p className="hint text-error">Quote unavailable. Check pool liquidity and try again.</p>}
      {isConnected && wrongNetwork && <p className="hint text-error">Switch to the configured network before swapping.</p>}

      {insufficientBalance && (
        <p className="hint text-error">Insufficient {inputToken?.isNative ? 'ETH for the sent value (gas is additional).' : 'token balance.'}</p>
      )}

      {insufficientBalanceExactOut && (
        <p className="hint text-error">Insufficient {inputToken?.isNative ? 'ETH for the maximum sent value (gas is additional).' : 'token balance for maximum input.'}</p>
      )}

      <button
        type="button"
        className="btn btn-primary btn-full"
        disabled={
          !canSwap || !hasLiquidity || isQuoteError || insufficientBalance || insufficientBalanceExactOut
        }
        onClick={handleSwap}
      >
        {isBusy ? 'Processing…' : needsApproval ? 'Approve & swap' : 'Swap'}
      </button>
    </div>
  );
}
