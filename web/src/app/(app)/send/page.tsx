"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { BadgeCheck, CircleAlert } from "lucide-react";
import { isAddress, getAddress } from "viem";
import { RequireSession } from "@/components/app-shell";
import { ActionPreview } from "@/components/action-preview";
import { PlatformMark } from "@/components/common";
import { Avatar, Button, Card, Input, Label, PageHeader, Segmented, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { normalizeHandle, parseRecipient, shortAddress, formatUsdc, toUnits } from "@/lib/handles";
import { useUsdc } from "@/hooks/use-chain-data";
import type { PaymentAction } from "@/lib/actions";
import { ZERO_BYTES32 } from "@/lib/actions";

type Mode = "farcaster" | "telegram" | "address";
type Resolved = { kind: string; platform?: string; handle?: string; address: `0x${string}` | null; identityId?: `0x${string}`; verified: boolean; displayName?: string | null; avatarUrl?: string | null };

function useDebounced<T>(v: T, ms = 350) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

function SendForm() {
  const params = useSearchParams();
  const { address } = useAccount();
  const { balance } = useUsdc();
  const initial = parseRecipient(params.get("to") ?? "");
  const [mode, setMode] = useState<Mode>(initial?.kind === "handle" ? initial.platform : initial?.kind === "address" ? "address" : "farcaster");
  const [who, setWho] = useState(initial?.kind === "handle" ? initial.handle : initial?.kind === "address" ? initial.address : "");
  const [amount, setAmount] = useState(params.get("amount") ?? "");
  const [note, setNote] = useState(params.get("note") ?? "");
  const [review, setReview] = useState<PaymentAction | null>(null);

  const query = useMemo(() => {
    if (mode === "address") return isAddress(who.trim()) ? who.trim() : null;
    const h = normalizeHandle(who);
    return h ? `${mode}:@${h}` : null;
  }, [mode, who]);
  const q = useDebounced(query);

  const res = useQuery({
    queryKey: ["resolve", q],
    queryFn: () => api<Resolved>(`/api/resolve?q=${encodeURIComponent(q!)}`),
    enabled: Boolean(q),
  });
  const r = q === query ? res.data : undefined;

  const amountValid = /^\d+(\.\d{1,6})?$/.test(amount) && Number(amount) > 0;
  const insufficient = amountValid && balance !== undefined && toUnits(amount) > balance;
  const self = r?.address && address && r.address.toLowerCase() === address.toLowerCase();
  const canReview = Boolean(r?.address && amountValid && !insufficient && !self);

  const startReview = () => {
    if (!r?.address) return;
    setReview({
      type: "payment",
      amount,
      note: note.slice(0, 140),
      recipient: {
        display: r.handle ? `${r.platform}:@${r.handle}` : shortAddress(r.address),
        address: getAddress(r.address),
        identityId: r.identityId ?? ZERO_BYTES32,
        platform: (r.platform as "farcaster" | "telegram") ?? null,
        handle: r.handle ?? null,
        source: r.handle ? "registry" : "address",
      },
    });
  };

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Send" subtitle="Pay anyone by their verified social handle." />
      <Card className="p-5 md:p-6">
        {!review ? (
          <div className="space-y-5">
            <Segmented
              value={mode}
              onChange={(m) => {
                setMode(m);
                setWho("");
              }}
              options={[
                { value: "farcaster", label: <><PlatformMark platform="farcaster" size={14} /> Farcaster</> },
                { value: "telegram", label: <><PlatformMark platform="telegram" size={14} /> Telegram</> },
                { value: "address", label: "Wallet" },
              ]}
            />
            <div>
              <Label>{mode === "address" ? "Wallet address" : `${mode === "farcaster" ? "Farcaster" : "Telegram"} handle`}</Label>
              <div className="relative">
                {mode !== "address" && <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint">@</span>}
                <Input
                  value={who}
                  onChange={(e) => setWho(e.target.value.replace(/^@/, ""))}
                  placeholder={mode === "address" ? "0x…" : "alice"}
                  className={mode !== "address" ? "pl-8" : ""}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>
              <div className="mt-3 min-h-[60px]">
                {query && (res.isFetching || q !== query) && (
                  <p className="flex items-center gap-2 text-sm text-muted">
                    <Spinner /> Resolving on-chain…
                  </p>
                )}
                {res.error && q === query && <p className="text-sm text-danger">{(res.error as Error).message}</p>}
                {r && !res.isFetching &&
                  (r.address ? (
                    <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas/60 p-3">
                      <Avatar src={r.avatarUrl} name={r.handle ?? r.address} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                          {r.handle ? `${r.platform}:@${r.handle}` : "Wallet address"}
                          {r.verified && <BadgeCheck className="size-4 text-accent" />}
                        </p>
                        <p className="truncate font-mono text-xs text-muted">{r.address}</p>
                        {r.verified ? (
                          <p className="text-xs text-accent-strong">Verified identity · registered on HandleRegistry</p>
                        ) : (
                          <p className="text-xs text-warn">Not a HandlePay identity — double-check the address.</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="flex items-center gap-2 text-sm text-muted">
                      <CircleAlert className="size-4 text-warn" /> {query} hasn&apos;t registered a verified wallet on HandlePay.
                    </p>
                  ))}
                {self && <p className="mt-2 text-sm text-danger">That&apos;s your own wallet.</p>}
              </div>
            </div>

            <div>
              <Label hint={balance !== undefined ? `Balance ${formatUsdc(balance)} USDC` : undefined}>Amount</Label>
              <div className="relative">
                <Input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => /^\d*\.?\d{0,6}$/.test(e.target.value) && setAmount(e.target.value)}
                  placeholder="0.00"
                  className="tabular h-14 pr-16 text-2xl font-semibold"
                  invalid={insufficient}
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-muted">USDC</span>
              </div>
              {insufficient && <p className="mt-1.5 text-sm text-danger">Not enough USDC in your wallet.</p>}
            </div>
            <div>
              <Label hint={`${note.length}/140`}>Note (optional, public on-chain)</Label>
              <Input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="Dinner on Friday" />
            </div>
            <Button size="lg" className="w-full" disabled={!canReview} onClick={startReview}>
              Review payment
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <ActionPreview
              action={review}
              onExecuted={(hashes) => {
                const payTx = hashes[hashes.length - 1];
                if (payTx) void api("/api/payments/record", { method: "POST", json: { txHash: payTx } }).catch(() => {});
              }}
            />
            <Button variant="ghost" size="sm" onClick={() => setReview(null)}>
              ← New payment
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function SendPage() {
  return (
    <RequireSession reason="Payments are sent from your wallet.">
      <Suspense>
        <SendForm />
      </Suspense>
    </RequireSession>
  );
}
