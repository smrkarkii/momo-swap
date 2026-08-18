import { createConfig, http } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { momoChain } from '../config/chains';

export const wagmiConfig = createConfig({
  chains: [momoChain],
  connectors: [injected()],
  transports: {
    [momoChain.id]: http(momoChain.rpcUrls.default.http[0]),
  },
});
