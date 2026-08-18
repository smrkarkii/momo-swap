import { useReadContract } from 'wagmi';
import { type Address } from 'viem';
import { momoPairAbi } from '../contracts/abi/MomoPair';

export function usePoolReserves(pairAddress: Address | undefined) {
  const { data: reserves, isLoading, refetch } = useReadContract({
    address: pairAddress,
    abi: momoPairAbi,
    functionName: 'getReserves',
    query: { enabled: !!pairAddress },
  });

  const { data: token0 } = useReadContract({
    address: pairAddress,
    abi: momoPairAbi,
    functionName: 'token0',
    query: { enabled: !!pairAddress },
  });

  const { data: token1 } = useReadContract({
    address: pairAddress,
    abi: momoPairAbi,
    functionName: 'token1',
    query: { enabled: !!pairAddress },
  });

  return {
    reserve0: reserves?.[0],
    reserve1: reserves?.[1],
    token0: token0 as Address | undefined,
    token1: token1 as Address | undefined,
    isLoading,
    refetch,
  };
}

/** Map pair reserves to a specific input/output token direction. */
export function getDirectedReserves(
  inputToken: Address | undefined,
  outputToken: Address | undefined,
  pairToken0: Address | undefined,
  pairToken1: Address | undefined,
  reserve0: bigint | undefined,
  reserve1: bigint | undefined,
): { reserveIn: bigint; reserveOut: bigint } | undefined {
  if (
    !inputToken ||
    !outputToken ||
    !pairToken0 ||
    !pairToken1 ||
    reserve0 === undefined ||
    reserve1 === undefined
  ) {
    return undefined;
  }

  const inputLower = inputToken.toLowerCase();
  if (inputLower === pairToken0.toLowerCase()) {
    return { reserveIn: reserve0, reserveOut: reserve1 };
  }
  if (inputLower === pairToken1.toLowerCase()) {
    return { reserveIn: reserve1, reserveOut: reserve0 };
  }
  return undefined;
}
