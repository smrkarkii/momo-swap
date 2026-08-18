import { ArrowDown, Settings2 } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useConnection, useChainId } from 'wagmi';
import { chainContracts, contractsConfigured } from '../../config/contracts';
import type { TokenConfig } from '../../config/contracts';
import { TokenSelector } from './TokenSelector';
import { TxStatus } from '../layout/TxStatus';
import { usePair } from '../../hooks/usePair';
import { useTokenBalance } from '../../hooks/useTokenBalance';
import { usePoolReserves, getDirectedReserves } from '../../hooks/usePoolReserves';
import { useQuote, type SwapMode } from '../../hooks/useQuote';
import { useSwap } from '../../hooks/useSwap';
import {
  applySlippage,
  computePriceImpact,
  formatExchangeRate,
  formatPriceImpact,
  formatTokenAmount,
  parseTokenAmount,
} from '../../lib/format';

const DEFAULT_SLIPPAGE_BPS = 50; // 0.5%

export function SwapPanel() {
  const { address, isConnected } = useConnection();
  const chainId = useChainId();
  const tokens = chainContracts.tokens;

  const [mode, setMode] = useState<SwapMode>('exactIn');
  const [inputToken, setInputToken] = useState<TokenConfig | undefined>(tokens[0]);
  const [outputToken, setOutputToken] = useState<TokenConfig | undefined>(tokens[1]);
  const [inputValue, setInputValue] = useState('');
  const [outputValue, setOutputValue] = useState('');
  const [slippageBps, setSlippageBps] = useState(DEFAULT_SLIPPAGE_BPS);
  const [showSettings, setShowSettings] = useState(false);

  const inputAmount = parseTokenAmount(inputValue, inputToken?.decimals ?? 18);
  const outputAmount = parseTokenAmount(outputValue, outputToken?.decimals ?? 18);

  const quoteAmount = mode === 'exactIn' ? inputAmount : outputAmount;

  const { pairAddress, pairExists } = usePair(
    inputToken?.address,
    outputToken?.address,
  );

  const { reserve0, reserve1, token0, token1 } = usePoolReserves(pairAddress);

  const directed = getDirectedReserves(
    inputToken?.address,
    outputToken?.address,
    token0,
    token1,
    reserve0 !== undefined ? BigInt(reserve0) : undefined,
    reserve1 !== undefined ? BigInt(reserve1) : undefined,
  );

  const { quotedAmount, isLoading: isQuoteLoading } = useQuote({
    mode,
    amount: quoteAmount,
    inputToken: inputToken?.address,
    outputToken: outputToken?.address,
    pairAddress,
  });

  const { balance: inputBalance, refetch: refetchInputBalance } = useTokenBalance(
    inputToken?.address,
    address,
  );
  const { balance: outputBalance, refetch: refetchOutputBalance } = useTokenBalance(
    outputToken?.address,
    address,
  );

  const refetchBalances = useCallback(() => {
    void refetchInputBalance();
    void refetchOutputBalance();
  }, [refetchInputBalance, refetchOutputBalance]);

  const { executeSwap, reset, phase, errorMessage, txHash, isBusy } = useSwap(
    refetchBalances,
  );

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
    if (mode === 'exactIn') {
      setInputValue(displayOutput);
      setOutputValue('');
    } else {
      setOutputValue(displayInput);
      setInputValue('');
    }
    reset();
  };

  const handleSwap = async () => {
    if (!inputToken || !outputToken || !quotedAmount || !quoteAmount) return;

    if (mode === 'exactIn') {
      await executeSwap({
        mode: 'exactIn',
        inputToken: inputToken.address,
        outputToken: outputToken.address,
        inputAmount: quoteAmount,
        outputAmount: quotedAmount,
        slippageBps,
      });
    } else {
      await executeSwap({
        mode: 'exactOut',
        inputToken: inputToken.address,
        outputToken: outputToken.address,
        inputAmount: quotedAmount,
        outputAmount: quoteAmount,
        slippageBps,
      });
    }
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
    inputBalance !== undefined &&
    inputAmount > inputBalance;

  const insufficientBalanceExactOut =
    mode === 'exactOut' &&
    quotedAmount !== undefined &&
    inputBalance !== undefined &&
    applySlippage(quotedAmount, slippageBps, 'maxIn') > inputBalance;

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
        <h1 className="page-title">Swap</h1>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label="Swap settings"
          onClick={() => setShowSettings((v) => !v)}
        >
          <Settings2 size={16} />
        </button>
      </div>

      <div className="mode-toggle">
        <button
          type="button"
          className={`mode-btn${mode === 'exactIn' ? ' mode-btn--active' : ''}`}
          onClick={() => {
            setMode('exactIn');
            setOutputValue('');
            reset();
          }}
        >
          Exact input
        </button>
        <button
          type="button"
          className={`mode-btn${mode === 'exactOut' ? ' mode-btn--active' : ''}`}
          onClick={() => {
            setMode('exactOut');
            setInputValue('');
            reset();
          }}
        >
          Exact output
        </button>
      </div>

      {showSettings && (
        <div className="settings-panel">
          <label className="field-label" htmlFor="slippage">
            Slippage tolerance (%)
          </label>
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
              if (!Number.isNaN(pct)) setSlippageBps(Math.round(pct * 100));
            }}
          />
        </div>
      )}

      <div className="swap-field">
        <div className="swap-field-header">
          <span className="field-label">
            {mode === 'exactIn' ? 'You pay' : 'Maximum you will pay'}
          </span>
        </div>
        <div className="swap-field-row">
          <TokenSelector
            tokens={tokens}
            selected={inputToken}
            onSelect={(t) => {
              setInputToken(t);
              reset();
            }}
            balance={inputBalance}
          />
          <input
            type="text"
            inputMode="decimal"
            className="amount-input"
            placeholder="0"
            value={mode === 'exactIn' ? inputValue : displayInput}
            readOnly={mode === 'exactOut'}
            onChange={(e) => {
              if (mode === 'exactIn') {
                setInputValue(e.target.value);
                reset();
              }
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

      <div className="swap-field">
        <div className="swap-field-header">
          <span className="field-label">
            {mode === 'exactIn' ? 'You receive approximately' : 'You receive'}
          </span>
        </div>
        <div className="swap-field-row">
          <TokenSelector
            tokens={tokens}
            selected={outputToken}
            onSelect={(t) => {
              setOutputToken(t);
              reset();
            }}
            balance={outputBalance}
          />
          <input
            type="text"
            inputMode="decimal"
            className="amount-input"
            placeholder="0"
            value={mode === 'exactOut' ? outputValue : displayOutput}
            readOnly={mode === 'exactIn'}
            onChange={(e) => {
              if (mode === 'exactOut') {
                setOutputValue(e.target.value);
                reset();
              }
            }}
          />
        </div>
      </div>

      <div className="swap-details">
        <div className="detail-row">
          <span className="text-muted">Estimated price</span>
          <span>{exchangeRate}</span>
        </div>
        <div className="detail-row">
          <span className="text-muted">Price impact</span>
          <span>{formatPriceImpact(priceImpact)}</span>
        </div>
        <div className="detail-row">
          <span className="text-muted">
            {mode === 'exactIn' ? 'Minimum received' : 'Maximum input'}
          </span>
          <span>{slippageDisplay}</span>
        </div>
        <div className="detail-row">
          <span className="text-muted">Route</span>
          <span>
            {inputToken?.symbol} → {outputToken?.symbol}
            {!pairExists && ' (no pool)'}
          </span>
        </div>
      </div>

      <TxStatus
        phase={phase}
        txHash={txHash}
        errorMessage={errorMessage}
        onDismiss={reset}
      />

      {!isConnected && (
        <p className="hint text-muted">Connect wallet to swap.</p>
      )}

      {isConnected && !pairExists && inputToken && outputToken && (
        <p className="hint text-error">No liquidity pool for this pair.</p>
      )}

      {insufficientBalance && (
        <p className="hint text-error">Insufficient token balance.</p>
      )}

      {insufficientBalanceExactOut && (
        <p className="hint text-error">Insufficient token balance for maximum input.</p>
      )}

      <button
        type="button"
        className="btn btn-primary btn-full"
        disabled={
          !canSwap || insufficientBalance || insufficientBalanceExactOut
        }
        onClick={handleSwap}
      >
        {isBusy ? 'Processing…' : 'Swap'}
      </button>
    </div>
  );
}
