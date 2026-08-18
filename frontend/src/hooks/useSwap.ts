import { useCallback, useState } from 'react';
import {
  useConnection,
  usePublicClient,
  useWriteContract,
} from 'wagmi';
import { maxUint256, type Address } from 'viem';
import { chainContracts } from '../config/contracts';
import { momoRouterAbi } from '../contracts/abi/MomoRouter';
import { erc20Abi } from '../contracts/abi/erc20';
import { applySlippage, swapDeadline } from '../lib/format';
import { parseTransactionError, type TxPhase } from '../lib/errors';
import type { SwapMode } from './useQuote';

type SwapParams = {
  mode: SwapMode;
  inputIsNative: boolean;
  outputIsNative: boolean;
  inputToken: Address;
  outputToken: Address;
  pairAddress: Address;
  /** Exact input (exactIn) or exact output (exactOut), supplied by the user. */
  amount: bigint;
  slippageBps: number;
};

export type SwapStepStatus = 'idle' | 'awaiting_wallet' | 'pending' | 'confirmed' | 'failed';

export function useSwap(onSuccess?: () => void) {
  const { address } = useConnection();
  const [phase, setPhase] = useState<TxPhase>('idle');
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();
  const [approvalStatus, setApprovalStatus] = useState<SwapStepStatus>('idle');
  const [approvalHash, setApprovalHash] = useState<`0x${string}` | undefined>();

  const publicClient = usePublicClient();
  const { writeContractAsync, isPending: isWritePending } = useWriteContract();

  const reset = useCallback(() => {
    setPhase('idle');
    setErrorMessage(undefined);
    setTxHash(undefined);
    setApprovalStatus('idle');
    setApprovalHash(undefined);
  }, []);

  const executeSwap = useCallback(
    async (params: SwapParams) => {
      if (!address || !publicClient) return;
      setErrorMessage(undefined);
      setTxHash(undefined);
      setApprovalHash(undefined);
      setApprovalStatus('idle');

      let approvalCompleted = false;
      try {
        setPhase('preparing');

        const { mode, inputIsNative, outputIsNative, inputToken, outputToken, pairAddress, amount, slippageBps } = params;
        const deadline = swapDeadline();
        // Recalculate immediately before approval/submission so a cached UI quote
        // never determines the user's slippage bounds.
        const freshQuote = await publicClient.readContract({
          address: chainContracts.router,
          abi: momoRouterAbi,
          functionName: mode === 'exactIn' ? 'calculateOutput' : 'calculateInput',
          args: [amount, pairAddress, inputToken, outputToken],
        });
        if (freshQuote <= 0n) throw new Error('The pool has no available liquidity for this swap');

        const amountInMax = mode === 'exactOut'
          ? applySlippage(freshQuote, slippageBps, 'maxIn')
          : amount;
        const requiredAllowance = amountInMax;

        if (!inputIsNative) {
          const allowance = await publicClient.readContract({
            address: inputToken,
            abi: erc20Abi,
            functionName: 'allowance',
            args: [address, chainContracts.router],
          });

          if (allowance < requiredAllowance) {
            setApprovalStatus('awaiting_wallet');
            setPhase('awaiting_wallet');

            const approvalHash = await writeContractAsync({
              address: inputToken,
              abi: erc20Abi,
              functionName: 'approve',
              args: [chainContracts.router, maxUint256],
            });

            setApprovalHash(approvalHash);
            setApprovalStatus('pending');
            setPhase('pending');
            const approvalReceipt = await publicClient.waitForTransactionReceipt({
              hash: approvalHash,
            });

            if (approvalReceipt.status !== 'success') {
              throw new Error('Token approval transaction reverted');
            }
            setApprovalStatus('confirmed');
            approvalCompleted = true;
          } else {
            setApprovalStatus('confirmed');
            approvalCompleted = true;
          }
        }

        setPhase('awaiting_wallet');

        let hash: `0x${string}`;
        if (inputIsNative && mode === 'exactIn') {
          const amountOutMin = applySlippage(freshQuote, slippageBps, 'minOut');
          hash = await writeContractAsync({
            address: chainContracts.router, abi: momoRouterAbi, functionName: 'swapExactEthForTokens',
            args: [amountOutMin, outputToken, address, deadline], value: amount,
          });
        } else if (inputIsNative) {
          hash = await writeContractAsync({
            address: chainContracts.router, abi: momoRouterAbi, functionName: 'swapEthForExactTokens',
            args: [amount, outputToken, address, deadline], value: amountInMax,
          });
        } else if (outputIsNative && mode === 'exactIn') {
          const amountOutMin = applySlippage(freshQuote, slippageBps, 'minOut');
          hash = await writeContractAsync({
            address: chainContracts.router, abi: momoRouterAbi, functionName: 'swapExactTokensForEth',
            args: [amount, amountOutMin, inputToken, address, deadline],
          });
        } else if (outputIsNative) {
          hash = await writeContractAsync({
            address: chainContracts.router, abi: momoRouterAbi, functionName: 'swapTokensForExactEth',
            args: [amount, amountInMax, inputToken, address, deadline],
          });
        } else if (mode === 'exactIn') {
          const amountOutMin = applySlippage(freshQuote, slippageBps, 'minOut');
          hash = await writeContractAsync({
            address: chainContracts.router,
            abi: momoRouterAbi,
            functionName: 'swapExactTokensForTokens',
            args: [
              amount,
              amountOutMin,
              inputToken,
              outputToken,
              address,
              deadline,
            ],
          });
        } else {
          hash = await writeContractAsync({
            address: chainContracts.router,
            abi: momoRouterAbi,
            functionName: 'swapTokensForExactTokens',
            args: [
              amount,
              amountInMax,
              inputToken,
              outputToken,
              address,
              deadline,
            ],
          });
        }

        setTxHash(hash);
        setPhase('pending');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('Swap transaction reverted');
        setPhase('confirmed');
        onSuccess?.();
      } catch (err) {
        setPhase('failed');
        if (!approvalCompleted) setApprovalStatus('failed');
        setErrorMessage(parseTransactionError(err));
      }
    },
    [address, onSuccess, publicClient, writeContractAsync],
  );

  return {
    executeSwap,
    reset,
    phase,
    errorMessage,
    txHash,
    isBusy: isWritePending || phase === 'preparing' || phase === 'awaiting_wallet' || phase === 'pending',
    approvalStatus,
    approvalHash,
  };
}
