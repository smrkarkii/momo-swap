import { useCallback, useEffect, useState } from 'react';
import {
  useConnection,
  usePublicClient,
  useWriteContract,
  useWaitForTransactionReceipt,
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
  inputToken: Address;
  outputToken: Address;
  /** Exact input amount (exactIn) or max input (exactOut). */
  inputAmount: bigint;
  /** Exact output amount (exactOut) or quoted output (exactIn). */
  outputAmount: bigint;
  slippageBps: number;
};

export function useSwap(onSuccess?: () => void) {
  const { address } = useConnection();
  const [phase, setPhase] = useState<TxPhase>('idle');
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();
  const [pendingParams, setPendingParams] = useState<SwapParams | undefined>();

  const publicClient = usePublicClient();
  const { writeContractAsync, isPending: isWritePending } = useWriteContract();

  const {
    data: swapReceipt,
    isLoading: isConfirming,
    isSuccess,
    isError: isReceiptError,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  useEffect(() => {
    if (txHash && isConfirming) setPhase('pending');
    if (isSuccess && swapReceipt?.status === 'success') {
      setPhase('confirmed');
      onSuccess?.();
    }
    if (isSuccess && swapReceipt?.status === 'reverted') {
      setPhase('failed');
      setErrorMessage(new Error('Swap transaction reverted').message);
    }
    if (isReceiptError) {
      setPhase('failed');
      setErrorMessage(parseTransactionError(receiptError));
    }
  }, [
    txHash,
    isConfirming,
    isReceiptError,
    isSuccess,
    onSuccess,
    receiptError,
    swapReceipt,
  ]);

  const reset = useCallback(() => {
    setPhase('idle');
    setErrorMessage(undefined);
    setTxHash(undefined);
    setPendingParams(undefined);
  }, []);

  const executeSwap = useCallback(
    async (params: SwapParams) => {
      if (!address) return;

      setPendingParams(params);
      setErrorMessage(undefined);
      setTxHash(undefined);

      try {
        setPhase('preparing');

        const { mode, inputToken, outputToken, inputAmount, outputAmount, slippageBps } =
          params;
        const deadline = swapDeadline();
        const amountInMax = applySlippage(inputAmount, slippageBps, 'maxIn');
        const requiredAllowance = mode === 'exactIn' ? inputAmount : amountInMax;

        if (!publicClient) {
          throw new Error('Unable to connect to the configured network');
        }

        const allowance = await publicClient.readContract({
          address: inputToken,
          abi: erc20Abi,
          functionName: 'allowance',
          args: [address, chainContracts.router],
        });

        if (allowance < requiredAllowance) {
          setPhase('awaiting_wallet');

          const approvalHash = await writeContractAsync({
            address: inputToken,
            abi: erc20Abi,
            functionName: 'approve',
            args: [chainContracts.router, maxUint256],
          });

          setPhase('pending');
          const approvalReceipt = await publicClient.waitForTransactionReceipt({
            hash: approvalHash,
          });

          if (approvalReceipt.status !== 'success') {
            throw new Error('Token approval transaction reverted');
          }
        }

        setPhase('awaiting_wallet');

        let hash: `0x${string}`;
        if (mode === 'exactIn') {
          const amountOutMin = applySlippage(outputAmount, slippageBps, 'minOut');
          hash = await writeContractAsync({
            address: chainContracts.router,
            abi: momoRouterAbi,
            functionName: 'swapExactTokensForTokens',
            args: [
              inputAmount,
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
              outputAmount,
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
      } catch (err) {
        setPhase('failed');
        setErrorMessage(parseTransactionError(err));
      }
    },
    [address, publicClient, writeContractAsync],
  );

  return {
    executeSwap,
    reset,
    phase,
    errorMessage,
    txHash,
    isBusy: isWritePending || isConfirming || phase === 'preparing' || phase === 'awaiting_wallet',
    pendingParams,
  };
}
