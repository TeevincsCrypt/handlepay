"use client";

import { createContext, useCallback, useContext, useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useSignMessage, useDisconnect } from "wagmi";
import { createSiweMessage } from "viem/siwe";
import { api } from "@/lib/api";
import { chain, config } from "@/lib/config";
import type { IdentityRow, UserRow } from "@/lib/server/db";

type Me = { address: `0x${string}` | null; user?: UserRow | null; identities?: IdentityRow[] };

type SessionCtx = {
  me: Me | undefined;
  loading: boolean;
  signedIn: boolean; // backend session matches the connected wallet
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => void;
};

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const { disconnectAsync } = useDisconnect();
  const qc = useQueryClient();
  const { data: me, isLoading } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/auth/me") });

  const signedIn = Boolean(isConnected && me?.address && address && me.address.toLowerCase() === address.toLowerCase());

  const signIn = useCallback(async () => {
    if (!address) throw new Error("Connect a wallet first.");
    const { nonce } = await api<{ nonce: string }>("/api/auth/nonce");
    const url = new URL(config.appUrl);
    const message = createSiweMessage({
      address,
      chainId: chain.id,
      domain: url.host,
      uri: url.origin,
      nonce,
      version: "1",
      statement: "Sign in to HandlePay. This does not authorize any payment.",
      issuedAt: new Date(),
    });
    const signature = await signMessageAsync({ message });
    await api("/api/auth/verify", { method: "POST", json: { message, signature } });
    await qc.invalidateQueries({ queryKey: ["me"] });
  }, [address, signMessageAsync, qc]);

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" });
    await disconnectAsync().catch(() => {});
    qc.clear();
  }, [disconnectAsync, qc]);

  // If the wallet changes, the old backend session must not be used for the new wallet.
  useEffect(() => {
    if (me?.address && address && me.address.toLowerCase() !== address.toLowerCase()) {
      void api("/api/auth/logout", { method: "POST" }).then(() => qc.invalidateQueries({ queryKey: ["me"] }));
    }
  }, [address, me?.address, qc]);

  return (
    <Ctx.Provider value={{ me, loading: isLoading, signedIn, signIn, signOut, refresh: () => qc.invalidateQueries({ queryKey: ["me"] }) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSession outside SessionProvider");
  return c;
}
