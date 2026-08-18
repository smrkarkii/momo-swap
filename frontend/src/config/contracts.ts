import { type Address, zeroAddress } from 'viem';

export type TokenConfig = {
  address: Address;
  name: string;
  symbol: string;
  decimals: number;
};

export type ChainContracts = {
  chainId: number;
  rpcUrl: string;
  factory: Address;
  router: Address;
  tokens: TokenConfig[];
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
    }));
  } catch {
    return [];
  }
}

function parseAddress(raw: string | undefined): Address {
  if (raw && raw.startsWith('0x') && raw.length === 42) {
    return raw as Address;
  }
  return zeroAddress;
}

/** Contract addresses and chain config loaded from Vite env vars. */
export const chainContracts: ChainContracts = {
  chainId: Number(import.meta.env.VITE_CHAIN_ID ?? '31337'),
  rpcUrl: import.meta.env.VITE_RPC_URL ?? 'http://127.0.0.1:8545',
  factory: parseAddress(import.meta.env.VITE_FACTORY_ADDRESS),
  router: parseAddress(import.meta.env.VITE_ROUTER_ADDRESS),
  tokens: parseTokens(import.meta.env.VITE_TOKENS),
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
    chainContracts.tokens.length >= 2
  );
}
