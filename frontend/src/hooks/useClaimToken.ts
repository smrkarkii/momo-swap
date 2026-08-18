import { useCallback, useState } from 'react';
import { parseUnits, type Address } from 'viem';
import {
  useConnection,
  usePublicClient,
  useWriteContract,
} from 'wagmi';
import type { TokenConfig } from '../config/contracts';
import { erc20Abi } from '../contracts/abi/erc20';
import { parseTransactionError, type TxPhase } from '../lib/errors';

export const TEST_TOKEN_CLAIM = '10000';

export function useClaimToken(token: TokenConfig, onSuccess?: () => void) {
  const { address } = useConnection();
  const publicClient = usePublicClient();
  const { writeContractAsync, isPending: isWritePending } = useWriteContract();
  const [phase, setPhase] = useState<TxPhase>('idle');
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();
  const [errorMessage, setErrorMessage] = useState<string | undefined>();

  const reset = useCallback(() => {
    setPhase('idle');
    setTxHash(undefined);
    setErrorMessage(undefined);
  }, []);

  const claim = useCallback(async () => {
    if (!address || !publicClient) return;

    setPhase('preparing');
    setTxHash(undefined);
    setErrorMessage(undefined);

    try {
      const amount = parseUnits(TEST_TOKEN_CLAIM, token.decimals);
      setPhase('awaiting_wallet');
      const hash = await writeContractAsync({
        address: token.address,
        abi: erc20Abi,
        functionName: 'mint',
        args: [address as Address, amount],
      });
      setTxHash(hash);
      setPhase('pending');

      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') {
        throw new Error('Token claim transaction reverted');
      }

      setPhase('confirmed');
      onSuccess?.();
    } catch (error) {
      setPhase('failed');
      setErrorMessage(parseTransactionError(error));
    }
  }, [address, onSuccess, publicClient, token, writeContractAsync]);

  return {
    claim,
    reset,
    phase,
    txHash,
    errorMessage,
    isBusy: isWritePending || phase === 'preparing' || phase === 'awaiting_wallet' || phase === 'pending',
  };
}
