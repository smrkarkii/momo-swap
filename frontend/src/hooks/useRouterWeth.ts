import { useReadContract } from 'wagmi';
import { type Address, zeroAddress } from 'viem';
import { chainContracts } from '../config/contracts';
import { momoRouterAbi } from '../contracts/abi/MomoRouter';

/** Reads the Router's WETH address so deployments never need a duplicate WETH setting. */
export function useRouterWeth() {
  const { data, isLoading, isError, refetch } = useReadContract({
    address: chainContracts.router,
    abi: momoRouterAbi,
    functionName: 'WETH',
    query: { enabled: chainContracts.router !== zeroAddress },
  });

  return { weth: data as Address | undefined, isLoading, isError, refetch };
}
