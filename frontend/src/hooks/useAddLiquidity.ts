import { useCallback, useState } from 'react';
import { maxUint256, type Address } from 'viem';
import {
  useConnection,
  usePublicClient,
  useWriteContract,
} from 'wagmi';
import { chainContracts } from '../config/contracts';
import { erc20Abi } from '../contracts/abi/erc20';
import { momoRouterAbi } from '../contracts/abi/MomoRouter';
import { parseTransactionError, type TxPhase } from '../lib/errors';
import { swapDeadline } from '../lib/format';

export type LiquidityStep = 'idle' | 'approvalA' | 'approvalB' | 'liquidity';

type LiquidityParams = {
  tokenA: Address;
  tokenB: Address;
  amountA: bigint;
  amountB: bigint;
  minAmountA: bigint;
  minAmountB: bigint;
};

type StepStatus = 'idle' | 'awaiting_wallet' | 'pending' | 'confirmed' | 'failed';

export function useAddLiquidity(onSuccess?: () => void) {
  const { address } = useConnection();
  const publicClient = usePublicClient();
  const { writeContractAsync, isPending: isWritePending } = useWriteContract();
  const [step, setStep] = useState<LiquidityStep>('idle');
  const [phase, setPhase] = useState<TxPhase>('idle');
  const [approvalAStatus, setApprovalAStatus] = useState<StepStatus>('idle');
  const [approvalBStatus, setApprovalBStatus] = useState<StepStatus>('idle');
  const [liquidityStatus, setLiquidityStatus] = useState<StepStatus>('idle');
  const [approvalAHash, setApprovalAHash] = useState<`0x${string}` | undefined>();
  const [approvalBHash, setApprovalBHash] = useState<`0x${string}` | undefined>();
  const [liquidityHash, setLiquidityHash] = useState<`0x${string}` | undefined>();
  const [errorMessage, setErrorMessage] = useState<string | undefined>();

  const reset = useCallback(() => {
    setStep('idle');
    setPhase('idle');
    setApprovalAStatus('idle');
    setApprovalBStatus('idle');
    setLiquidityStatus('idle');
    setApprovalAHash(undefined);
    setApprovalBHash(undefined);
    setLiquidityHash(undefined);
    setErrorMessage(undefined);
  }, []);

  const addLiquidity = useCallback(async (params: LiquidityParams) => {
    if (!address || !publicClient) return;

    reset();
    setPhase('preparing');
    setErrorMessage(undefined);

    let currentStep: LiquidityStep = 'idle';
    try {
      const allowanceA = await publicClient.readContract({
        address: params.tokenA,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [address, chainContracts.router],
      });

      if (allowanceA < params.amountA) {
        currentStep = 'approvalA';
        setStep('approvalA');
        setApprovalAStatus('awaiting_wallet');
        setPhase('awaiting_wallet');
        const hash = await writeContractAsync({
          address: params.tokenA,
          abi: erc20Abi,
          functionName: 'approve',
          args: [chainContracts.router, maxUint256],
        });
        setApprovalAHash(hash);
        setApprovalAStatus('pending');
        setPhase('pending');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('Token A approval transaction reverted');
        setApprovalAStatus('confirmed');
      } else {
        setApprovalAStatus('confirmed');
      }

      currentStep = 'approvalB';
      const allowanceB = await publicClient.readContract({
        address: params.tokenB,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [address, chainContracts.router],
      });

      if (allowanceB < params.amountB) {
        setStep('approvalB');
        setApprovalBStatus('awaiting_wallet');
        setPhase('awaiting_wallet');
        const hash = await writeContractAsync({
          address: params.tokenB,
          abi: erc20Abi,
          functionName: 'approve',
          args: [chainContracts.router, maxUint256],
        });
        setApprovalBHash(hash);
        setApprovalBStatus('pending');
        setPhase('pending');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('Token B approval transaction reverted');
        setApprovalBStatus('confirmed');
      } else {
        setApprovalBStatus('confirmed');
      }

      setStep('liquidity');
      currentStep = 'liquidity';
      setLiquidityStatus('awaiting_wallet');
      setPhase('awaiting_wallet');
      const hash = await writeContractAsync({
        address: chainContracts.router,
        abi: momoRouterAbi,
        functionName: 'addLiquidity',
        args: [
          params.tokenA,
          params.tokenB,
          params.amountA,
          params.amountB,
          params.minAmountA,
          params.minAmountB,
          swapDeadline(),
        ],
      });
      setLiquidityHash(hash);
      setLiquidityStatus('pending');
      setPhase('pending');
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error('Liquidity transaction reverted');

      setLiquidityStatus('confirmed');
      setPhase('confirmed');
      onSuccess?.();
    } catch (error) {
      setPhase('failed');
      setErrorMessage(parseTransactionError(error));
      if (currentStep === 'approvalA') setApprovalAStatus('failed');
      if (currentStep === 'approvalB') setApprovalBStatus('failed');
      if (currentStep === 'liquidity') setLiquidityStatus('failed');
    }
  }, [address, onSuccess, publicClient, reset, writeContractAsync]);

  return {
    addLiquidity,
    reset,
    step,
    phase,
    approvalAStatus,
    approvalBStatus,
    liquidityStatus,
    approvalAHash,
    approvalBHash,
    liquidityHash,
    errorMessage,
    isBusy: isWritePending || phase === 'preparing' || phase === 'awaiting_wallet' || phase === 'pending',
  };
}
