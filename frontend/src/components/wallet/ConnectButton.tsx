import { useConnection, useConnect, useDisconnect, useSwitchChain } from 'wagmi';
import { Wallet } from 'lucide-react';
import { truncateAddress } from '../../lib/format';
import { chainContracts } from '../../config/contracts';
import { momoChain } from '../../config/chains';

export function ConnectButton() {
  const { address, isConnected, chainId } = useConnection();
  const { connect, isPending, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();

  const wrongNetwork = isConnected && chainId !== chainContracts.chainId;

  if (!isConnected) {
    const connector = connectors[0];
    return (
      <button
        type="button"
        className="btn btn-primary"
        disabled={!connector || isPending}
        onClick={() => connector && connect({ connector })}
      >
        <Wallet size={14} />
        Connect Wallet
      </button>
    );
  }

  if (wrongNetwork) {
    return (
      <div className="wallet-status">
        <span className="text-error">Wrong network</span>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={isSwitching}
          onClick={() => switchChain({ chainId: momoChain.id })}
        >
          Switch network
        </button>
      </div>
    );
  }

  return (
    <div className="wallet-status">
      <span className="wallet-address">{truncateAddress(address!)}</span>
      <span className="text-muted">{momoChain.name}</span>
      <button type="button" className="btn btn-ghost" onClick={() => disconnect()}>
        Disconnect
      </button>
    </div>
  );
}
