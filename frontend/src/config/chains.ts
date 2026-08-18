import { defineChain } from 'viem';
import { chainContracts } from '../config/contracts';

export const SEPOLIA_CHAIN_ID = 11155111;
const defaultBlockExplorerUrl =
  chainContracts.chainId === SEPOLIA_CHAIN_ID
    ? 'https://sepolia.etherscan.io'
    : undefined;
const blockExplorerUrl = chainContracts.blockExplorerUrl || defaultBlockExplorerUrl;

export const momoChain = defineChain({
  id: chainContracts.chainId,
  name:
    chainContracts.chainId === SEPOLIA_CHAIN_ID
      ? 'MomoSwap Sepolia'
      : 'MomoSwap Local',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [chainContracts.rpcUrl] },
  },
  blockExplorers: blockExplorerUrl
    ? {
        default: {
          name: 'Explorer',
          url: blockExplorerUrl,
        },
      }
    : undefined,
});

export const supportedChainIds = [chainContracts.chainId] as const;
