"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { AuthKitProvider } from "@farcaster/auth-kit";
import { useState, type ReactNode } from "react";
import { wagmiConfig } from "@/lib/wagmi";
import { config } from "@/lib/config";
import { SessionProvider } from "@/hooks/use-session";

const farcasterRpcUrls = [process.env.NEXT_PUBLIC_OPTIMISM_RPC_URL || "https://mainnet.optimism.io"];

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false } } }));
  const domain = new URL(config.appUrl).host;
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <AuthKitProvider config={{ domain, siweUri: `${config.appUrl}/onboarding`, rpcUrls: farcasterRpcUrls, relay: "https://relay.farcaster.xyz" }}>
          <SessionProvider>{children}</SessionProvider>
        </AuthKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
