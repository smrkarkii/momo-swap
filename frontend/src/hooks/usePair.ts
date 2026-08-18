import { useReadContract } from 'wagmi';
import { type Address, zeroAddress } from 'viem';
import { chainContracts } from '../config/contracts';
import { momoFactoryAbi } from '../contracts/abi/MomoFactory';

export function usePair(tokenA: Address | undefined, tokenB: Address | undefined) {
  const enabled =
    !!tokenA &&
    !!tokenB &&
    tokenA !== tokenB &&
    chainContracts.factory !== zeroAddress;

  const { data, isLoading, isError, refetch } = useReadContract({
    address: chainContracts.factory,
    abi: momoFactoryAbi,
    functionName: 'getPair',
    args: tokenA && tokenB ? [tokenA, tokenB] : undefined,
    query: { enabled },
  });

  const pairAddress =
    data && data !== zeroAddress ? (data as Address) : undefined;

  return {
    pairAddress,
    pairExists: !!pairAddress,
    isLoading,
    isError,
    refetch,
  };
}
