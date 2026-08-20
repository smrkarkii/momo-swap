import { type Address, zeroAddress } from 'viem';

export type TokenConfig = {
  address: Address;
  name: string;
  symbol: string;
  decimals: number;
  /** Native ETH is a display asset; use the router WETH address on-chain. */
  isNative?: boolean;
  /** Token icon URL used in the token list and selector. */
  icon?: string;
};

/** A direct swap pair. Token addresses may be listed in either order. */
export type PairConfig = {
  tokenA: Address;
  tokenB: Address;
};

export type ChainContracts = {
  chainId: number;
  rpcUrl: string;
  factory: Address;
  router: Address;
  tokens: TokenConfig[];
  pairs: PairConfig[];
  blockExplorerUrl?: string;
};

function parseTokens(raw: string | undefined): TokenConfig[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as TokenConfig[];
    return parsed.filter(
      (t) =>
        typeof t.address === 'string' &&
        t.address.startsWith('0x') &&
        (typeof t.name === 'string' || typeof t.symbol === 'string') &&
        typeof t.symbol === 'string' &&
        typeof t.decimals === 'number',
    ).map((t) => ({
      ...t,
      name: t.name || `Momo ${t.symbol}`,
      icon: typeof t.icon === 'string' ? t.icon : undefined,
    }));
  } catch {
    return [];
  }
}

function parsePairs(raw: string | undefined, tokens: TokenConfig[]): PairConfig[] {
  if (!raw) {
    // Keeping this fallback makes existing deployments work while VITE_PAIRS is
    // introduced. Deployments can opt into a narrower direct-pair list later.
    return tokens.flatMap((tokenA, index) =>
      tokens.slice(index + 1).map((tokenB) => ({ tokenA: tokenA.address, tokenB: tokenB.address })),
    );
  }

  try {
    const seen = new Set<string>();
    return (JSON.parse(raw) as Array<{ tokenA?: string; tokenB?: string }>).flatMap((pair) => {
      if (!pair.tokenA || !pair.tokenB || !isAddress(pair.tokenA) || !isAddress(pair.tokenB)) return [];
      if (pair.tokenA.toLowerCase() === pair.tokenB.toLowerCase()) return [];
      const key = [pair.tokenA.toLowerCase(), pair.tokenB.toLowerCase()].sort().join(':');
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ tokenA: pair.tokenA as Address, tokenB: pair.tokenB as Address }];
    });
  } catch {
    return [];
  }
}

const hasExplicitPairs = Boolean(import.meta.env.VITE_PAIRS);

function parseAddress(raw: string | undefined): Address {
  if (raw && raw.startsWith('0x') && raw.length === 42) {
    return raw as Address;
  }
  return zeroAddress;
}

function isAddress(value: string): value is Address {
  return value.startsWith('0x') && value.length === 42;
}

export const nativeAsset: TokenConfig = {
  address: zeroAddress,
  name: 'Ether',
  symbol: 'ETH',
  decimals: 18,
  isNative: true,
  icon: '/tokens/ether.svg',
};

/** Resolves the virtual ETH asset to the router's runtime WETH address. */
export function resolveAssetAddress(token: TokenConfig | undefined, weth: Address | undefined): Address | undefined {
  if (!token) return undefined;
  return token.isNative ? weth : token.address;
}

/** Builds swap assets, replacing configured WETH with the virtual native ETH asset. */
export function swapAssets(weth: Address | undefined): TokenConfig[] {
  if (!weth || weth === zeroAddress) return chainContracts.tokens;
  const erc20Tokens = chainContracts.tokens.filter((token) => token.address.toLowerCase() !== weth.toLowerCase());
  return [nativeAsset, ...erc20Tokens];
}

/** Contract addresses and chain config loaded from Vite env vars. */
const tokens = parseTokens(import.meta.env.VITE_TOKENS);

export const chainContracts: ChainContracts = {
  chainId: Number(import.meta.env.VITE_CHAIN_ID ?? '31337'),
  rpcUrl: import.meta.env.VITE_RPC_URL ?? 'http://127.0.0.1:8545',
  factory: parseAddress(import.meta.env.VITE_FACTORY_ADDRESS),
  router: parseAddress(import.meta.env.VITE_ROUTER_ADDRESS),
  tokens,
  pairs: parsePairs(import.meta.env.VITE_PAIRS, tokens),
  blockExplorerUrl:
    import.meta.env.VITE_BLOCK_EXPLORER_URL ??
    (Number(import.meta.env.VITE_CHAIN_ID ?? '31337') === 11155111
      ? 'https://sepolia.etherscan.io'
      : undefined),
};

export function contractsConfigured(): boolean {
  return (
    chainContracts.factory !== zeroAddress &&
    chainContracts.router !== zeroAddress &&
    chainContracts.tokens.length >= 1
  );
}

export function pairedTokens(token: TokenConfig | undefined, assets: TokenConfig[], weth: Address | undefined): TokenConfig[] {
  const address = resolveAssetAddress(token, weth)?.toLowerCase();
  if (!address) return [];
  return assets.filter((candidate) => {
    const candidateAddress = resolveAssetAddress(candidate, weth)?.toLowerCase();
    if (!candidateAddress || candidateAddress === address) return false;
    if (!hasExplicitPairs) return true;
    return chainContracts.pairs.some((pair) =>
      (pair.tokenA.toLowerCase() === address && pair.tokenB.toLowerCase() === candidateAddress) ||
      (pair.tokenB.toLowerCase() === address && pair.tokenA.toLowerCase() === candidateAddress),
    );
  });
}
