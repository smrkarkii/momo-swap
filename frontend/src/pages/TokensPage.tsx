import { ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useChainId, useConnection } from 'wagmi';
import { chainContracts, contractsConfigured, swapAssets, type TokenConfig } from '../config/contracts';
import { momoChain } from '../config/chains';
import { useClaimToken, TEST_TOKEN_CLAIM } from '../hooks/useClaimToken';
import { useNativeBalance, useTokenBalance } from '../hooks/useTokenBalance';
import { useRouterWeth } from '../hooks/useRouterWeth';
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
  const iconLabel = token.icon || token.symbol.slice(0, 2).toUpperCase();
  const hasIconImage = token.icon?.startsWith('/') || token.icon?.startsWith('https://');

  return (
    <article className="supported-token">
      <div className="supported-token-main">
        {hasIconImage ? (
          <img className="supported-token-icon" src={token.icon} alt="" />
        ) : (
          <span className="supported-token-icon supported-token-icon--fallback" aria-hidden>{iconLabel}</span>
        )}
        <div>
          <h2>{token.name}</h2>
          <p>{token.symbol} <span>·</span> {momoChain.name}</p>
        </div>
      </div>
      <div className="supported-token-meta">
        <span>{token.decimals} decimals</span>
        {chainContracts.blockExplorerUrl && (
          <a className="link" href={`${chainContracts.blockExplorerUrl}/token/${token.address}`} target="_blank" rel="noreferrer">
            Contract <ExternalLink size={12} />
          </a>
        )}
      </div>
      <div className="supported-token-actions">
        <span className="supported-token-balance">Balance <strong>{isLoading ? 'Loading…' : formatTokenAmount(balance, token.decimals)} {token.symbol}</strong></span>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!canClaim}
          onClick={() => void claimState.claim()}
        >
          {claimState.isBusy ? 'Claiming…' : `Claim ${Number(TEST_TOKEN_CLAIM).toLocaleString()}`}
        </button>
      </div>
      {!isConnected && <p className="card-hint">Connect your wallet to claim.</p>}
      {wrongNetwork && <p className="card-hint card-hint--error">Switch to {momoChain.name} to claim.</p>}
      <TxStatus
        phase={claimState.phase}
        txHash={claimState.txHash}
        errorMessage={claimState.errorMessage}
        onDismiss={claimState.reset}
        presentation="toast"
      />
    </article>
  );
}

function NativeTokenCard() {
  const { address } = useConnection();
  const { balance, isLoading } = useNativeBalance(address);
  return (
    <article className="supported-token">
      <div className="supported-token-main">
        <span className="supported-token-icon supported-token-icon--fallback" aria-hidden>ETH</span>
        <div><h2>Ether</h2><p>ETH <span>·</span> Native asset</p></div>
      </div>
      <div className="supported-token-meta"><span>18 decimals</span></div>
      <div className="supported-token-actions">
        <span className="supported-token-balance">Balance <strong>{isLoading ? 'Loading…' : formatTokenAmount(balance, 18)} ETH</strong></span>
        <span className="text-muted">Native wallet balance</span>
      </div>
    </article>
  );
}

export function TokensPage() {
  const { weth } = useRouterWeth();
  const tokens = useMemo(() => swapAssets(weth), [weth]);
  return (
    <div className="page page-wide">
      <section className="page-intro">
        <div className="eyebrow"><Sparkles size={14} /> Sepolia testnet</div>
        <h1>Supported tokens</h1>
        <p>Claim test tokens to try direct swaps and liquidity on MomoSwap.</p>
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
          {tokens.map((token) => token.isNative ? <NativeTokenCard key="native-eth" /> : <TokenCard key={token.address} token={token} />)}
        </div>
      )}

      <div className="page-note">
        <RefreshCw size={15} /> Claims are permissionless testnet mints. Each claim issues 10,000 tokens; ETH is not claimable.
        {chainContracts.blockExplorerUrl && (
          <a className="link" href={chainContracts.blockExplorerUrl} target="_blank" rel="noreferrer">
            Sepolia Explorer <ExternalLink size={13} />
          </a>
        )}
      </div>
    </div>
  );
}
