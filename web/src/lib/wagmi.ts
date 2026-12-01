import { createConfig, fallback, http } from "wagmi";
import { injected, walletConnect, coinbaseWallet } from "wagmi/connectors";
import { chain, config } from "./config";

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors: [
    injected(),
    coinbaseWallet({ appName: config.appName }),
    ...(config.walletConnectProjectId ? [walletConnect({ projectId: config.walletConnectProjectId, showQrModal: true })] : []),
  ],
  transports: { [chain.id]: fallback(config.rpcUrls.map((u) => http(u, { retryCount: 2, retryDelay: 600 }))) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
