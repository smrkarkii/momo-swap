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
      const approveToken = async (
        token: Address,
        amount: bigint,
        approval: 'approvalA' | 'approvalB',
        setStatus: (status: StepStatus) => void,
        setHash: (hash: `0x${string}` | undefined) => void,
      ) => {
        const allowance = await publicClient.readContract({
          address: token,
          abi: erc20Abi,
          functionName: 'allowance',
          args: [address, chainContracts.router],
        });
        if (allowance >= amount) {
          setStatus('confirmed');
          return;
        }
        currentStep = approval;
        setStep(approval);
        setStatus('awaiting_wallet');
        setPhase('awaiting_wallet');
        const hash = await writeContractAsync({
          address: token,
          abi: erc20Abi,
          functionName: 'approve',
          args: [chainContracts.router, maxUint256],
        });
        setHash(hash);
        setStatus('pending');
        setPhase('pending');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('Token approval transaction reverted');
        setStatus('confirmed');
      };

      if (!params.wrapNativeA) {
        await approveToken(params.tokenA, params.amountA, 'approvalA', setApprovalAStatus, setApprovalAHash);
      } else {
        setApprovalAStatus('confirmed');
      }

      if (!params.wrapNativeB) {
        await approveToken(params.tokenB, params.amountB, 'approvalB', setApprovalBStatus, setApprovalBHash);
      } else {
        setApprovalBStatus('confirmed');
      }

      setStep('liquidity');
      currentStep = 'liquidity';
      setLiquidityStatus('awaiting_wallet');
      setPhase('awaiting_wallet');
      const hash = params.wrapNativeA
        ? await writeContractAsync({
          address: chainContracts.router,
          abi: momoRouterAbi,
          functionName: 'addLiquidityETH',
          args: [params.tokenB, params.amountB, params.minAmountB, params.minAmountA, address, swapDeadline()],
          value: params.amountA,
        })
        : params.wrapNativeB
          ? await writeContractAsync({
            address: chainContracts.router,
            abi: momoRouterAbi,
            functionName: 'addLiquidityETH',
            args: [params.tokenA, params.amountA, params.minAmountA, params.minAmountB, address, swapDeadline()],
            value: params.amountB,
          })
          : await writeContractAsync({
            address: chainContracts.router,
            abi: momoRouterAbi,
            functionName: 'addLiquidity',
            args: [params.tokenA, params.tokenB, params.amountA, params.amountB, params.minAmountA, params.minAmountB, swapDeadline()],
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
