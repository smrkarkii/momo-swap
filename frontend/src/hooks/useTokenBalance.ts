import { useReadContract } from 'wagmi';
import { type Address } from 'viem';
import { erc20Abi } from '../contracts/abi/erc20';

export function useTokenBalance(
  tokenAddress: Address | undefined,
  account: Address | undefined,
) {
  const { data, isLoading, refetch } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: account ? [account] : undefined,
    query: { enabled: !!tokenAddress && !!account },
  });

  return { balance: data, isLoading, refetch };
}

export function useTokenAllowance(
  tokenAddress: Address | undefined,
  owner: Address | undefined,
  spender: Address | undefined,
) {
  const { data, refetch } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: 'allowance',
    args: owner && spender ? [owner, spender] : undefined,
    query: { enabled: !!tokenAddress && !!owner && !!spender },
  });

  return { allowance: data ?? 0n, refetch };
}
