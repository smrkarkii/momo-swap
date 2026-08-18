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

export type LiquidityStep = 'idle' | 'wrapA' | 'wrapB' | 'approvalA' | 'approvalB' | 'liquidity';

type LiquidityParams = {
  tokenA: Address;
  tokenB: Address;
  amountA: bigint;
  amountB: bigint;
  minAmountA: bigint;
  minAmountB: bigint;
  wrapNativeA: boolean;
  wrapNativeB: boolean;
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
  const [wrapAStatus, setWrapAStatus] = useState<StepStatus>('idle');
  const [wrapBStatus, setWrapBStatus] = useState<StepStatus>('idle');
  const [liquidityStatus, setLiquidityStatus] = useState<StepStatus>('idle');
  const [approvalAHash, setApprovalAHash] = useState<`0x${string}` | undefined>();
  const [approvalBHash, setApprovalBHash] = useState<`0x${string}` | undefined>();
  const [wrapAHash, setWrapAHash] = useState<`0x${string}` | undefined>();
  const [wrapBHash, setWrapBHash] = useState<`0x${string}` | undefined>();
  const [liquidityHash, setLiquidityHash] = useState<`0x${string}` | undefined>();
  const [errorMessage, setErrorMessage] = useState<string | undefined>();

  const reset = useCallback(() => {
    setStep('idle');
    setPhase('idle');
    setApprovalAStatus('idle');
    setApprovalBStatus('idle');
    setWrapAStatus('idle');
    setWrapBStatus('idle');
    setLiquidityStatus('idle');
    setApprovalAHash(undefined);
    setApprovalBHash(undefined);
    setWrapAHash(undefined);
    setWrapBHash(undefined);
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
      const wrapEth = async (
        shouldWrap: boolean,
        amount: bigint,
        token: Address,
        step: 'wrapA' | 'wrapB',
        setStatus: (status: StepStatus) => void,
        setHash: (hash: `0x${string}` | undefined) => void,
      ) => {
        if (!shouldWrap) return;
        currentStep = step;
        setStep(step);
        setStatus('awaiting_wallet');
        setPhase('awaiting_wallet');
        const hash = await writeContractAsync({
          address: token,
          abi: erc20Abi,
          functionName: 'deposit',
          value: amount,
        });
        setHash(hash);
        setStatus('pending');
        setPhase('pending');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('ETH wrapping transaction reverted');
        setStatus('confirmed');
      };

      await wrapEth(params.wrapNativeA, params.amountA, params.tokenA, 'wrapA', setWrapAStatus, setWrapAHash);
      await wrapEth(params.wrapNativeB, params.amountB, params.tokenB, 'wrapB', setWrapBStatus, setWrapBHash);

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
      const failedStep = currentStep as LiquidityStep;
      if (failedStep === 'approvalA') setApprovalAStatus('failed');
      if (failedStep === 'approvalB') setApprovalBStatus('failed');
      if (failedStep === 'wrapA') setWrapAStatus('failed');
      if (failedStep === 'wrapB') setWrapBStatus('failed');
      if (failedStep === 'liquidity') setLiquidityStatus('failed');
    }
  }, [address, onSuccess, publicClient, reset, writeContractAsync]);

  return {
    addLiquidity,
    reset,
    step,
    phase,
    approvalAStatus,
    approvalBStatus,
    wrapAStatus,
    wrapBStatus,
    liquidityStatus,
    approvalAHash,
    approvalBHash,
    wrapAHash,
    wrapBHash,
    liquidityHash,
    errorMessage,
    isBusy: isWritePending || phase === 'preparing' || phase === 'awaiting_wallet' || phase === 'pending',
  };
}
