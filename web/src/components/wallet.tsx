"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount, useConnect, useSwitchChain } from "wagmi";
import { ChevronDown, LogOut, Wallet } from "lucide-react";
import { chain } from "@/lib/config";
import { shortAddress } from "@/lib/handles";
import { useSession } from "@/hooks/use-session";
import { friendlyError } from "@/hooks/use-tx";
import { Button, cx } from "./ui";
import { config } from "@/lib/config";

export function ConnectOptions({ onDone }: { onDone?: () => void }) {
  const { connectors, connectAsync, isPending } = useConnect();
  const [err, setErr] = useState<string | null>(null);
  const seen = new Set<string>();
  const list = connectors.filter((c) => (seen.has(c.name) ? false : (seen.add(c.name), true)));
  return (
    <div className="space-y-2">
      {list.map((c) => (
        <button
          key={c.uid}
          disabled={isPending}
          onClick={async () => {
            setErr(null);
            try {
              await connectAsync({ connector: c, chainId: chain.id });
              onDone?.();
            } catch (e) {
              setErr(friendlyError(e));
            }
          }}
          className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3.5 text-left text-sm font-medium transition hover:border-accent/40 hover:bg-accent-soft/40"
        >
          {c.name === "Injected" ? "Browser wallet" : c.name}
          <span className="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent"><Wallet className="size-4" /></span>
        </button>
      ))}
      {err && <p className="text-sm text-danger">{err}</p>}
    </div>
  );
}

/** Wallet + session control. Connecting a wallet and signing in are separate, explicit steps. */
export function WalletButton({ className }: { className?: string }) {
  const { address, isConnected, chainId } = useAccount();
  const { switchChain } = useSwitchChain();
  const { signedIn, signIn, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  if (isConnected && chainId !== chain.id) {
    return (
      <Button variant="secondary" size="sm" className={className} onClick={() => switchChain({ chainId: chain.id })}>
        Switch to {config.networkName}
      </Button>
    );
  }

  return (
    <div className={cx("relative", className)} ref={ref}>
      {!isConnected ? (
        <Button size="sm" onClick={() => setOpen((o) => !o)}>
          <Wallet className="size-4" /> Connect wallet
        </Button>
      ) : !signedIn ? (
        <Button
          size="sm"
          variant="accent"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await signIn();
            } catch (e) {
              setErr(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Sign in · {shortAddress(address)}
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setOpen((o) => !o)}>
          <span className="size-2 rounded-full bg-positive" />
          <span className="font-mono">{shortAddress(address)}</span>
          <ChevronDown className="size-3.5 text-muted" />
        </Button>
      )}
      {err && <p className="absolute right-0 top-10 z-30 w-64 rounded-lg bg-surface p-2 text-xs text-danger shadow-[var(--shadow-pop)]">{err}</p>}
      {open && (
        <div className="animate-in absolute right-0 top-11 z-30 w-72 rounded-[var(--radius-2xl)] border border-line bg-surface p-3 shadow-[var(--shadow-pop)]">
          {!isConnected ? (
            <>
              <p className="mb-2 px-1 text-sm font-medium">Connect a wallet</p>
              <ConnectOptions onDone={() => setOpen(false)} />
            </>
          ) : (
            <button
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-ink-2 hover:bg-sunken"
              onClick={async () => {
                setOpen(false);
                await signOut();
              }}
            >
              <LogOut className="size-4" /> Sign out
            </button>
          )}
        </div>
      )}
    </div>
  );
}
