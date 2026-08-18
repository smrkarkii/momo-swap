import { formatUnits, parseUnits, type Address } from 'viem';
import type { TokenConfig } from '../config/contracts';

export function formatTokenAmount(
  amount: bigint | undefined,
  decimals: number,
  maxFractionDigits = 6,
): string {
  if (amount === undefined) return '—';
  const formatted = formatUnits(amount, decimals);
  const num = Number(formatted);
  if (!Number.isFinite(num)) return formatted;
  if (num === 0) return '0';
  if (num < 0.000001) return '<0.000001';
  return num.toLocaleString(undefined, {
    maximumFractionDigits: maxFractionDigits,
  });
}

export function parseTokenAmount(value: string, decimals: number): bigint | undefined {
  const trimmed = value.trim();
  if (!trimmed || trimmed === '.') return undefined;
  try {
    return parseUnits(trimmed, decimals);
  } catch {
    return undefined;
  }
}

export function truncateAddress(address: Address): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function findToken(tokens: TokenConfig[], address: Address | undefined): TokenConfig | undefined {
  if (!address) return undefined;
  return tokens.find((t) => t.address.toLowerCase() === address.toLowerCase());
}

export function applySlippage(amount: bigint, slippageBps: number, direction: 'minOut' | 'maxIn'): bigint {
  const factor = BigInt(10_000);
  const bps = BigInt(slippageBps);
  if (direction === 'minOut') {
    return (amount * (factor - bps)) / factor;
  }
  return (amount * (factor + bps)) / factor;
}

export function swapDeadline(secondsFromNow = 1200): bigint {
  return BigInt(Math.floor(Date.now() / 1000) + secondsFromNow);
}

export function computePriceImpact(
  amountIn: bigint,
  amountOut: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
): number | undefined {
  if (amountIn === 0n || reserveIn === 0n || reserveOut === 0n) return undefined;
  const midPrice = Number(reserveOut) / Number(reserveIn);
  const execPrice = Number(amountOut) / Number(amountIn);
  if (midPrice === 0) return undefined;
  return ((midPrice - execPrice) / midPrice) * 100;
}

export function formatPriceImpact(impact: number | undefined): string {
  if (impact === undefined) return '—';
  return `${impact.toFixed(2)}%`;
}

export function formatExchangeRate(
  amountIn: bigint,
  amountOut: bigint,
  inputSymbol: string,
  outputSymbol: string,
  inputDecimals: number,
  outputDecimals: number,
): string {
  if (amountIn === 0n || amountOut === 0n) return '—';
  const inFloat = Number(formatUnits(amountIn, inputDecimals));
  const outFloat = Number(formatUnits(amountOut, outputDecimals));
  if (inFloat === 0) return '—';
  const rate = outFloat / inFloat;
  return `1 ${inputSymbol} <-> ${rate.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${outputSymbol}`;
}
