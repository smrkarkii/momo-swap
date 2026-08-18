import { useReadContract } from 'wagmi';
import { type Address } from 'viem';
import { chainContracts } from '../config/contracts';
import { momoRouterAbi } from '../contracts/abi/MomoRouter';

export type SwapMode = 'exactIn' | 'exactOut';

export function useQuote(params: {
  mode: SwapMode;
  amount: bigint | undefined;
  inputToken: Address | undefined;
  outputToken: Address | undefined;
  pairAddress: Address | undefined;
}) {
  const { mode, amount, inputToken, outputToken, pairAddress } = params;

  const enabled =
    !!amount &&
    amount > 0n &&
    !!inputToken &&
    !!outputToken &&
    !!pairAddress &&
    inputToken !== outputToken;

  const exactIn = useReadContract({
    address: chainContracts.router,
    abi: momoRouterAbi,
    functionName: 'calculateOutput',
    args:
      enabled && mode === 'exactIn' && amount
        ? [amount, pairAddress!, inputToken!, outputToken!]
        : undefined,
    query: { enabled: enabled && mode === 'exactIn' },
  });

  const exactOut = useReadContract({
    address: chainContracts.router,
    abi: momoRouterAbi,
    functionName: 'calculateInput',
    args:
      enabled && mode === 'exactOut' && amount
        ? [amount, pairAddress!, inputToken!, outputToken!]
        : undefined,
    query: { enabled: enabled && mode === 'exactOut' },
  });

  if (mode === 'exactIn') {
    return {
      quotedAmount: exactIn.data,
      isLoading: exactIn.isLoading,
      isError: exactIn.isError,
      refetch: exactIn.refetch,
    };
  }

  return {
    quotedAmount: exactOut.data,
    isLoading: exactOut.isLoading,
    isError: exactOut.isError,
    refetch: exactOut.refetch,
  };
}
