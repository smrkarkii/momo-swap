import { useMemo } from 'react';
import { type Address, zeroAddress } from 'viem';
import { useReadContract, useReadContracts } from 'wagmi';
import { chainContracts, resolveAssetAddress, type TokenConfig } from '../config/contracts';
import { momoFactoryAbi } from '../contracts/abi/MomoFactory';
import { momoPairAbi } from '../contracts/abi/MomoPair';

export type Pool = {
  address: Address;
  token0: TokenConfig;
  token1: TokenConfig;
  reserve0: bigint;
  reserve1: bigint;
  totalSupply: bigint;
  lpBalance?: bigint;
};

function fallbackToken(address: Address): TokenConfig {
  return { address, name: `${address.slice(0, 6)}…${address.slice(-4)}`, symbol: `${address.slice(0, 4)}…${address.slice(-3)}`, decimals: 18 };
}

function tokenForAddress(address: Address, assets: TokenConfig[], weth: Address | undefined): TokenConfig {
  return assets.find((asset) => resolveAssetAddress(asset, weth)?.toLowerCase() === address.toLowerCase()) ?? fallbackToken(address);
}

export function usePools(assets: TokenConfig[], weth: Address | undefined, account?: Address) {
  const factoryReady = chainContracts.factory !== zeroAddress;
  const { data: countData, isLoading: isLoadingCount } = useReadContract({
    address: chainContracts.factory,
    abi: momoFactoryAbi,
    functionName: 'allPairsLength',
    query: { enabled: factoryReady },
  });
  const count = Number(countData ?? 0n);
  const pairCalls = useMemo(() => Array.from({ length: count }, (_, index) => ({
    address: chainContracts.factory,
    abi: momoFactoryAbi,
    functionName: 'allPairs' as const,
    args: [BigInt(index)] as const,
  })), [count]);
  const { data: pairResults, isLoading: isLoadingPairs, refetch: refetchPairs } = useReadContracts({
    contracts: pairCalls,
    query: { enabled: factoryReady && pairCalls.length > 0 },
  });
  const pairAddresses = useMemo(
    () => (pairResults ?? []).flatMap((result) => result.status === 'success' && result.result !== zeroAddress ? [result.result as Address] : []),
    [pairResults],
  );
  const poolCalls = useMemo(() => pairAddresses.flatMap((address) => [
    { address, abi: momoPairAbi, functionName: 'token0' as const },
    { address, abi: momoPairAbi, functionName: 'token1' as const },
    { address, abi: momoPairAbi, functionName: 'getReserves' as const },
    { address, abi: momoPairAbi, functionName: 'totalSupply' as const },
  ]), [pairAddresses]);
  const { data: poolResults, isLoading: isLoadingPoolData, refetch: refetchPoolData } = useReadContracts({
    contracts: poolCalls,
    query: { enabled: poolCalls.length > 0 },
  });
  const balanceCalls = useMemo(() => account ? pairAddresses.map((address) => ({
    address,
    abi: momoPairAbi,
    functionName: 'balanceOf' as const,
    args: [account] as const,
  })) : [], [account, pairAddresses]);
  const { data: balanceResults, isLoading: isLoadingBalances, refetch: refetchBalances } = useReadContracts({
    contracts: balanceCalls,
    query: { enabled: balanceCalls.length > 0 },
  });

  const pools = useMemo(() => pairAddresses.flatMap((address, index) => {
    const offset = index * 4;
    const token0 = poolResults?.[offset]?.status === 'success' ? poolResults[offset].result as Address : undefined;
    const token1 = poolResults?.[offset + 1]?.status === 'success' ? poolResults[offset + 1].result as Address : undefined;
    const reserves = poolResults?.[offset + 2]?.status === 'success' ? poolResults[offset + 2].result as readonly [bigint, bigint, number] : undefined;
    const totalSupply = poolResults?.[offset + 3]?.status === 'success' ? poolResults[offset + 3].result as bigint : undefined;
    if (!token0 || !token1 || !reserves || totalSupply === undefined) return [];
    const lpBalance = balanceResults?.[index]?.status === 'success' ? balanceResults[index].result as bigint : undefined;
    return [{
      address,
      token0: tokenForAddress(token0, assets, weth),
      token1: tokenForAddress(token1, assets, weth),
      reserve0: reserves[0],
      reserve1: reserves[1],
      totalSupply,
      lpBalance,
    }];
  }), [assets, balanceResults, pairAddresses, poolResults, weth]);

  return {
    pools,
    isLoading: isLoadingCount || isLoadingPairs || isLoadingPoolData || isLoadingBalances,
    refetch: () => {
      void refetchPairs();
      void refetchPoolData();
      void refetchBalances();
    },
  };
}
