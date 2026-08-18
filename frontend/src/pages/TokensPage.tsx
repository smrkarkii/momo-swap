import { Coins, ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import { useCallback } from 'react';
import { useChainId, useConnection } from 'wagmi';
import { chainContracts, contractsConfigured, type TokenConfig } from '../config/contracts';
import { momoChain } from '../config/chains';
import { useClaimToken, TEST_TOKEN_CLAIM } from '../hooks/useClaimToken';
import { useTokenBalance } from '../hooks/useTokenBalance';
import { formatTokenAmount } from '../lib/format';
import { TxStatus } from '../components/layout/TxStatus';

function TokenCard({ token }: { token: TokenConfig }) {
  const { address, isConnected } = useConnection();
  const chainId = useChainId();
  const wrongNetwork = isConnected && chainId !== chainContracts.chainId;
  const { balance, isLoading, refetch } = useTokenBalance(token.address, address);
  const refresh = useCallback(() => {
    void refetch();
  }, [refetch]);
  const claimState = useClaimToken(token, refresh);
  const canClaim = isConnected && !wrongNetwork && !claimState.isBusy;

  return (
    <article className="token-card">
      <div className="token-card-topline">
        <div className="token-mark"><Coins size={18} /></div>
        <span className="token-chip">Test token</span>
      </div>
      <div className="token-card-heading">
        <div>
          <h2>{token.name}</h2>
          <p>{token.symbol}</p>
        </div>
        <span className="token-decimals">{token.decimals} decimals</span>
      </div>
      <div className="balance-block">
        <span>Your balance</span>
        <strong>{isLoading ? 'Loading…' : formatTokenAmount(balance, token.decimals)}</strong>
        <small>{token.symbol}</small>
      </div>
      <button
        type="button"
        className="btn btn-primary btn-full"
        disabled={!canClaim}
        onClick={() => void claimState.claim()}
      >
        {claimState.isBusy ? 'Claiming…' : `Claim ${Number(TEST_TOKEN_CLAIM).toLocaleString()} ${token.symbol}`}
      </button>
      {!isConnected && <p className="card-hint">Connect your wallet to claim.</p>}
      {wrongNetwork && <p className="card-hint card-hint--error">Switch to {momoChain.name} to claim.</p>}
      <TxStatus
        phase={claimState.phase}
        txHash={claimState.txHash}
        errorMessage={claimState.errorMessage}
        onDismiss={claimState.reset}
      />
    </article>
  );
}

export function TokensPage() {
  return (
    <div className="page page-wide">
      <section className="page-intro">
        <div className="eyebrow"><Sparkles size={14} /> Sepolia testnet</div>
        <h1>Test tokens</h1>
        <p>Claim branded MomoSwap tokens to explore the liquidity experience.</p>
      </section>

      {!contractsConfigured() ? (
        <div className="panel config-panel">
          <h2>Connect the test deployment</h2>
          <p className="config-warning">
            Set the deployed factory, router, and branded token addresses in <code>frontend/.env</code>.
          </p>
        </div>
      ) : (
        <div className="token-grid">
          {chainContracts.tokens.map((token) => <TokenCard key={token.address} token={token} />)}
        </div>
      )}

      <div className="page-note">
        <RefreshCw size={15} /> Claims are permissionless testnet mints. Each claim issues 10,000 tokens.
        {chainContracts.blockExplorerUrl && (
          <a className="link" href={chainContracts.blockExplorerUrl} target="_blank" rel="noreferrer">
            Sepolia Explorer <ExternalLink size={13} />
          </a>
        )}
      </div>
    </div>
  );
}
