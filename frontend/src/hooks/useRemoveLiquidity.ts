import { useCallback, useState } from 'react';
import { maxUint256, type Address } from 'viem';
import { useConnection, usePublicClient, useWriteContract } from 'wagmi';
import { chainContracts } from '../config/contracts';
import { erc20Abi } from '../contracts/abi/erc20';
import { momoRouterAbi } from '../contracts/abi/MomoRouter';
import { parseTransactionError, type TxPhase } from '../lib/errors';
import { swapDeadline } from '../lib/format';

type StepStatus = 'idle' | 'awaiting_wallet' | 'pending' | 'confirmed' | 'failed';

export type RemoveLiquidityParams = {
  pair: Address;
  tokenA: Address;
  tokenB: Address;
  liquidity: bigint;
  minAmountA: bigint;
  minAmountB: bigint;
  nativeA: boolean;
  nativeB: boolean;
};

export function useRemoveLiquidity(onSuccess?: () => void) {
  const { address } = useConnection();
  const publicClient = usePublicClient();
  const { writeContractAsync, isPending: isWritePending } = useWriteContract();
  const [phase, setPhase] = useState<TxPhase>('idle');
  const [approvalStatus, setApprovalStatus] = useState<StepStatus>('idle');
  const [removeStatus, setRemoveStatus] = useState<StepStatus>('idle');
  const [approvalHash, setApprovalHash] = useState<`0x${string}` | undefined>();
  const [removeHash, setRemoveHash] = useState<`0x${string}` | undefined>();
  const [errorMessage, setErrorMessage] = useState<string | undefined>();

  const reset = useCallback(() => {
    setPhase('idle');
    setApprovalStatus('idle');
    setRemoveStatus('idle');
    setApprovalHash(undefined);
    setRemoveHash(undefined);
    setErrorMessage(undefined);
  }, []);

  const removeLiquidity = useCallback(async (params: RemoveLiquidityParams) => {
    if (!address || !publicClient) return;
    reset();
    setPhase('preparing');
    let currentStep: 'approval' | 'remove' = 'approval';
    try {
      const allowance = await publicClient.readContract({
        address: params.pair,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [address, chainContracts.router],
      });
      if (allowance < params.liquidity) {
        setApprovalStatus('awaiting_wallet');
        setPhase('awaiting_wallet');
        const hash = await writeContractAsync({
          address: params.pair,
          abi: erc20Abi,
          functionName: 'approve',
          args: [chainContracts.router, maxUint256],
        });
        setApprovalHash(hash);
        setApprovalStatus('pending');
        setPhase('pending');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('LP token approval transaction reverted');
      }
      setApprovalStatus('confirmed');
      currentStep = 'remove';
      setRemoveStatus('awaiting_wallet');
      setPhase('awaiting_wallet');
      const hash = params.nativeA
        ? await writeContractAsync({
          address: chainContracts.router, abi: momoRouterAbi, functionName: 'removeLiquidityETH',
          args: [params.tokenB, params.liquidity, params.minAmountB, params.minAmountA, address, swapDeadline()],
        })
        : params.nativeB
          ? await writeContractAsync({
            address: chainContracts.router, abi: momoRouterAbi, functionName: 'removeLiquidityETH',
            args: [params.tokenA, params.liquidity, params.minAmountA, params.minAmountB, address, swapDeadline()],
          })
          : await writeContractAsync({
            address: chainContracts.router, abi: momoRouterAbi, functionName: 'removeLiquidity',
            args: [params.tokenA, params.tokenB, params.liquidity, params.minAmountA, params.minAmountB, swapDeadline()],
          });
      setRemoveHash(hash);
      setRemoveStatus('pending');
      setPhase('pending');
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error('Liquidity removal transaction reverted');
      setRemoveStatus('confirmed');
      setPhase('confirmed');
      onSuccess?.();
    } catch (error) {
      setPhase('failed');
      setErrorMessage(parseTransactionError(error));
      if (currentStep === 'approval') setApprovalStatus('failed');
      else setRemoveStatus('failed');
    }
  }, [address, onSuccess, publicClient, reset, writeContractAsync]);

  return {
    removeLiquidity,
    reset,
    phase,
    approvalStatus,
    removeStatus,
    approvalHash,
    removeHash,
    errorMessage,
    isBusy: isWritePending || phase === 'preparing' || phase === 'awaiting_wallet' || phase === 'pending',
  };
}
