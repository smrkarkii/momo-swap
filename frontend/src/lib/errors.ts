import { BaseError, ContractFunctionRevertedError } from 'viem';

const ERROR_MESSAGES: Record<string, string> = {
  MomoRouter__SlippageCheckFail: 'Slippage tolerance exceeded',
  MomoRouter__DeadlineCrossed: 'Deadline exceeded',
  MomoRouter__NoLiquidityPair: 'No liquidity pool exists for this pair',
  MomoRouter_InsufficientLiquidity: 'Insufficient LP token balance',
  MomoRouter_NoLiquidityOwned: 'No liquidity owned',
  MomoRouter__InsufficientETH: 'Insufficient ETH sent for this swap',
  MomoRouter__ETHTransferFailed: 'ETH transfer failed. Use a wallet that can receive ETH.',
  MomoRouter__InvalidETHSender: 'Only the configured WETH contract can send ETH to the Router',
};

export function parseTransactionError(error: unknown): string {
  if (!error) return 'Unknown error';

  if (error instanceof BaseError) {
    const revertError = error.walk(
      (e) => e instanceof ContractFunctionRevertedError,
    ) as ContractFunctionRevertedError | undefined;

    if (revertError?.data?.errorName && ERROR_MESSAGES[revertError.data.errorName]) {
      return ERROR_MESSAGES[revertError.data.errorName];
    }

    const shortMessage = error.shortMessage?.toLowerCase() ?? '';
    if (shortMessage.includes('user rejected') || shortMessage.includes('user denied')) {
      return 'Transaction rejected';
    }
    if (shortMessage.includes('insufficient funds')) {
      return 'Insufficient ETH for gas';
    }

    return error.shortMessage ?? error.message;
  }

  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('user rejected') || msg.includes('user denied')) {
      return 'Transaction rejected';
    }
    return error.message;
  }

  return String(error);
}

export type TxPhase =
  | 'idle'
  | 'preparing'
  | 'awaiting_wallet'
  | 'pending'
  | 'confirmed'
  | 'failed';

export function txPhaseLabel(phase: TxPhase): string {
  switch (phase) {
    case 'preparing':
      return 'Preparing';
    case 'awaiting_wallet':
      return 'Waiting for wallet confirmation';
    case 'pending':
      return 'Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'failed':
      return 'Failed';
    default:
      return '';
  }
}
