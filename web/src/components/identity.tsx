"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSignIn, QRCode } from "@farcaster/auth-kit";
import { useAccount, useReadContract } from "wagmi";
import { Check, ExternalLink, Smartphone } from "lucide-react";
import { api } from "@/lib/api";
import { config, PLATFORM } from "@/lib/config";
import { handleRegistryAbi } from "@/lib/abi";
import { useSession } from "@/hooks/use-session";
import { useTxFlow, friendlyError } from "@/hooks/use-tx";
import type { IdentityRow } from "@/lib/server/db";
import { Avatar, Badge, Button, Card, Notice } from "./ui";
import { PlatformMark, TxSteps } from "./common";

/** Is this identity's handle currently mapped to the connected wallet in HandleRegistry? */
export function useOnChainIdentity(identity?: IdentityRow) {
  const { address } = useAccount();
  const q = useReadContract({
    address: config.registry,
    abi: handleRegistryAbi,
    functionName: "resolve",
    args: identity ? [PLATFORM[identity.platform], identity.normalized_handle] : undefined,
    query: { enabled: Boolean(identity && config.registry) },
  });
  return { registered: Boolean(address && q.data && q.data.toLowerCase() === address.toLowerCase()), ...q };
}

export function IdentityCard({ identity, onChanged }: { identity: IdentityRow; onChanged?: () => void }) {
  const { registered, refetch } = useOnChainIdentity(identity);
  const { steps, running, run } = useTxFlow();
  const [err, setErr] = useState<string | null>(null);

  const register = async () => {
    setErr(null);
    try {
      await run([
        {
          label: `Register ${identity.platform}:@${identity.normalized_handle} on HandleRegistry`,
          call: async () => {
            const { attestation, signature } = await api<{
              attestation: { platform: number; handle: string; platformUserId: string; wallet: `0x${string}`; nonce: string; deadline: string };
              signature: `0x${string}`;
            }>("/api/identity/attest", { method: "POST", json: { platform: identity.platform } });
            return {
              address: config.registry!,
              abi: handleRegistryAbi,
              functionName: "register",
              args: [
                { ...attestation, platformUserId: BigInt(attestation.platformUserId), nonce: BigInt(attestation.nonce), deadline: BigInt(attestation.deadline) },
                signature,
              ],
            } as const;
          },
        },
      ]);
      await api("/api/identity/sync", { method: "POST", json: { platform: identity.platform } });
      await refetch();
      onChanged?.();
    } catch (e) {
      setErr(friendlyError(e));
    }
  };

  return (
    <div className="rounded-2xl border border-line bg-canvas p-4">
      <div className="flex items-center gap-3">
        <div className="relative">
          <Avatar src={identity.avatar_url} name={identity.normalized_handle} size={40} />
          <span className="absolute -bottom-0.5 -right-0.5">
            <PlatformMark platform={identity.platform} size={16} />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">
            {identity.platform}:@{identity.normalized_handle}
          </p>
          <p className="truncate text-xs text-muted">{identity.display_name ?? (identity.platform === "farcaster" ? `FID ${identity.platform_user_id}` : "Telegram account")}</p>
        </div>
        {registered ? (
          <Badge tone="positive">
            <Check className="size-3" /> On-chain
          </Badge>
        ) : (
          <Badge tone="warn">Verified · not registered</Badge>
        )}
      </div>
      {!registered && config.registry && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted">Register this verified handle on-chain so people can pay {identity.platform}:@{identity.normalized_handle}.</p>
          <Button size="sm" onClick={register} loading={running}>
            Register on-chain
          </Button>
          <TxSteps steps={steps} />
          {err && !steps.some((s) => s.error) && <p className="text-sm text-danger">{err}</p>}
        </div>
      )}
    </div>
  );
}

export function FarcasterConnect() {
  const { refresh } = useSession();
  const [err, setErr] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  // One nonce per attempt: the server binds it to an httpOnly cookie, so fetching it twice would
  // invalidate the first one and make verification fail after you approve in the Farcaster app.
  const nonceRef = useRef<Promise<string> | null>(null);
  const startedFor = useRef<string | null>(null);
  const verifiedFor = useRef<string | null>(null);

  const getNonce = useCallback(() => {
    if (!nonceRef.current) {
      nonceRef.current = api<{ nonce: string }>("/api/identity/farcaster/nonce").then((r) => r.nonce);
    }
    return nonceRef.current;
  }, []);

  const sign = useSignIn({
    nonce: getNonce,
    timeout: 300_000,
    onSuccess: async (res) => {
      if (verifiedFor.current === res.nonce) return; // ignore repeated status callbacks
      verifiedFor.current = res.nonce;
      setVerifying(true);
      setErr(null);
      try {
        await api("/api/identity/farcaster/verify", { method: "POST", json: { message: res.message, signature: res.signature, nonce: res.nonce } });
        refresh();
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setVerifying(false);
      }
    },
    onError: (e) => setErr(e?.message ?? "Farcaster sign-in failed or timed out."),
  });
  const { signIn, url, isPolling, connect, channelToken } = sign;
  // Surface errors the auth-kit hook reports without calling onError (e.g. relay/polling failures).
  const hookError = sign.isError ? sign.error?.message ?? "Farcaster sign-in failed." : null;
  const shownError = err ?? hookError;

  // Start polling exactly once per QR code / channel.
  useEffect(() => {
    if (channelToken && startedFor.current !== channelToken) {
      startedFor.current = channelToken;
      signIn();
    }
  }, [channelToken, signIn]);

  const start = () => {
    nonceRef.current = null;
    verifiedFor.current = null;
    setErr(null);
    connect().catch((e) => setErr((e as Error).message));
  };

  return (
    <div className="space-y-4">
      {!url ? (
        <Button onClick={start}>
          <PlatformMark platform="farcaster" size={18} /> Sign in with Farcaster
        </Button>
      ) : (
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="w-fit rounded-xl border border-line bg-white p-2">
            <QRCode uri={url} size={168} />
          </div>
          <div className="space-y-3 text-sm">
            <p className="text-muted">Scan with your phone camera or open the link on the device where your Farcaster app is signed in, then tap <b>Sign in</b> there.</p>
            <a href={url} className="inline-flex items-center gap-2 font-medium text-ink hover:underline">
              <Smartphone className="size-4" /> Open in Farcaster <ExternalLink className="size-3" />
            </a>
            <p className="flex items-center gap-2 text-xs text-muted">
              {(verifying || isPolling) && <span className="pulse-dot size-1.5 rounded-full bg-accent" />}
              {verifying ? "Approved — verifying your Farcaster account…" : isPolling ? "Waiting for you to approve in the Farcaster app…" : ""}
            </p>
          </div>
        </div>
      )}
      {shownError && (
        <Notice tone="danger">
          <p>{shownError}</p>
          <button onClick={start} className="mt-2 font-medium underline">
            Try again
          </button>
        </Notice>
      )}
    </div>
  );
}

export function TelegramConnect() {
  const { refresh, me } = useSession();
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const linked = me?.identities?.some((i) => i.platform === "telegram");

  // Poll for the bot to confirm the one-time code.
  useEffect(() => {
    if (!link || linked) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [link, linked, refresh]);

  return (
    <div className="space-y-3">
      {!link ? (
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const r = await api<{ url: string }>("/api/identity/telegram/link", { method: "POST" });
              setLink(r.url);
              window.open(r.url, "_blank", "noopener");
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <PlatformMark platform="telegram" size={18} /> Link Telegram
        </Button>
      ) : !linked ? (
        <div className="space-y-2 text-sm">
          <p>
            Open the HandlePay bot and press <b>Start</b>. The link works once and expires in 10 minutes.
          </p>
          <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-medium hover:underline">
            Open Telegram <ExternalLink className="size-3" />
          </a>
          <p className="flex items-center gap-2 text-xs text-muted">
            <span className="pulse-dot size-1.5 rounded-full bg-accent" /> Waiting for the bot to confirm…
          </p>
        </div>
      ) : null}
      {err && <Notice tone="danger">{err}</Notice>}
    </div>
  );
}

export function IdentitySection({ platform, title, description }: { platform: "farcaster" | "telegram"; title: string; description: string }) {
  const { me, refresh } = useSession();
  const identity = me?.identities?.find((i) => i.platform === platform);
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-start gap-3">
        <PlatformMark platform={platform} size={28} />
        <div>
          <h3 className="font-semibold tracking-tight">{title}</h3>
          <p className="text-sm text-muted">{description}</p>
        </div>
      </div>
      {identity ? <IdentityCard identity={identity} onChanged={refresh} /> : platform === "farcaster" ? <FarcasterConnect /> : <TelegramConnect />}
    </Card>
  );
}
