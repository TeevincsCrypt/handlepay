"use client";

import { useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAddress, maxUint256 } from "viem";
import { Check, Trash2, X } from "lucide-react";
import { RequireSession } from "@/components/app-shell";
import { IdentitySection } from "@/components/identity";
import { TxSteps } from "@/components/common";
import { Badge, Button, Card, CardHeader, Input, Notice, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { config } from "@/lib/config";
import { erc20Abi, handlePayAutomationAbi, handleRegistryAbi } from "@/lib/abi";
import { formatUsdc, shortAddress, toUnits } from "@/lib/handles";
import { useSession } from "@/hooks/use-session";
import { useStatus, useUsdc } from "@/hooks/use-chain-data";
import { useTxFlow, friendlyError } from "@/hooks/use-tx";
import type { SavedWalletRow } from "@/lib/server/db";

function Identities() {
  const { me, refresh } = useSession();
  const { steps, running, run } = useTxFlow();
  const [err, setErr] = useState<string | null>(null);
  const disconnect = async (platform: "farcaster" | "telegram", handle: string) => {
    if (!confirm(`Disconnect ${platform}:@${handle}? People will no longer be able to pay you by this handle.`)) return;
    setErr(null);
    try {
      await run([
        {
          label: `Unregister ${platform}:@${handle} on-chain`,
          call: async () => {
            // Only send a tx if the handle is actually registered to this wallet.
            const res = await fetch(`/api/resolve?q=${platform}:@${handle}`).then((r) => r.json());
            if (!res.address || res.address.toLowerCase() !== me?.address?.toLowerCase()) return null;
            return { address: config.registry!, abi: handleRegistryAbi, functionName: "unregister", args: [res.identityId] } as const;
          },
        },
      ]);
      await api(`/api/identity/${platform}`, { method: "DELETE" });
      refresh();
    } catch (e) {
      setErr(friendlyError(e));
    }
  };
  return (
    <section className="space-y-3">
      <h2 className="font-semibold tracking-tight">Linked identities</h2>
      <IdentitySection platform="farcaster" title="Farcaster" description="Verified via Sign In With Farcaster + your account's verified addresses." />
      <IdentitySection platform="telegram" title="Telegram" description="Verified via a one-time link with the HandlePay bot." />
      {me?.identities?.length ? (
        <div className="flex flex-wrap gap-2">
          {me.identities.map((i) => (
            <Button key={i.id} size="sm" variant="danger" onClick={() => disconnect(i.platform, i.normalized_handle)} disabled={running}>
              Disconnect {i.platform}:@{i.normalized_handle}
            </Button>
          ))}
        </div>
      ) : null}
      <TxSteps steps={steps} />
      {err && !steps.some((s) => s.error) && <p className="text-sm text-danger">{err}</p>}
    </section>
  );
}

function Wallets() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["wallets"], queryFn: () => api<{ wallets: SavedWalletRow[] }>("/api/wallets").then((r) => r.wallets) });
  const [label, setLabel] = useState("");
  const [addr, setAddr] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    setErr(null);
    try {
      await api("/api/wallets", { method: "POST", json: { label, address: addr.trim() } });
      setLabel("");
      setAddr("");
      qc.invalidateQueries({ queryKey: ["wallets"] });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <Card>
      <CardHeader title="Wallets" subtitle='Name your other wallets so you can say "send 20% to savings".' />
      <div className="space-y-2 p-5">
        {q.data?.map((w) => (
          <div key={w.id} className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2.5 ring-1 ring-line">
            <div>
              <p className="text-sm font-medium">{w.label}</p>
              <p className="font-mono text-xs text-muted">{w.address}</p>
            </div>
            <button
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-danger"
              aria-label={`Remove ${w.label}`}
              onClick={async () => {
                await api(`/api/wallets?id=${w.id}`, { method: "DELETE" });
                qc.invalidateQueries({ queryKey: ["wallets"] });
              }}
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <div className="grid gap-2 pt-2 sm:grid-cols-[140px_1fr_auto]">
          <Input placeholder="savings" value={label} onChange={(e) => setLabel(e.target.value)} />
          <Input placeholder="0x…" value={addr} onChange={(e) => setAddr(e.target.value)} invalid={Boolean(addr) && !isAddress(addr.trim())} />
          <Button onClick={add} disabled={!label.trim() || !isAddress(addr.trim())}>
            Save
          </Button>
        </div>
        {err && <p className="text-sm text-danger">{err}</p>}
      </div>
    </Card>
  );
}

function Limits() {
  const { address } = useAccount();
  const limit = useReadContract({ address: config.automation, abi: handlePayAutomationAbi, functionName: "dailyLimit", args: [address!], query: { enabled: Boolean(address && config.automation) } });
  const [value, setValue] = useState("");
  const { steps, running, run } = useTxFlow();
  const [err, setErr] = useState<string | null>(null);
  const save = async (v: bigint) => {
    setErr(null);
    try {
      await run([{ label: v === 0n ? "Remove daily limit" : `Set daily automation limit to ${formatUsdc(v)} USDC`, call: { address: config.automation!, abi: handlePayAutomationAbi, functionName: "setDailyLimit", args: [v] } as const }]);
      await limit.refetch();
      setValue("");
    } catch (e) {
      setErr(friendlyError(e));
    }
  };
  return (
    <Card>
      <CardHeader title="Spending limit" subtitle="A daily cap across all your automations, enforced by the contract on top of each rule's own caps." />
      <div className="space-y-3 p-5">
        <p className="text-sm">
          Current: <b>{limit.data === undefined ? "…" : limit.data === 0n ? "No daily limit (per-rule caps apply)" : `${formatUsdc(limit.data)} USDC / day`}</b>
        </p>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Input value={value} onChange={(e) => /^\d*\.?\d{0,6}$/.test(e.target.value) && setValue(e.target.value)} placeholder="e.g. 200" className="tabular pr-16" />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">USDC</span>
          </div>
          <Button onClick={() => save(toUnits(value))} disabled={!(Number(value) > 0)} loading={running}>
            Set
          </Button>
          {limit.data ? (
            <Button variant="ghost" onClick={() => save(0n)} disabled={running}>
              Remove
            </Button>
          ) : null}
        </div>
        <TxSteps steps={steps} />
        {err && !steps.some((s) => s.error) && <p className="text-sm text-danger">{err}</p>}
      </div>
    </Card>
  );
}

function Permissions() {
  const { routerAllowance, automationAllowance, refetch } = useUsdc();
  const { steps, running, run } = useTxFlow();
  const [err, setErr] = useState<string | null>(null);
  const revoke = async () => {
    setErr(null);
    try {
      await run([
        { label: "Pause every automation", call: { address: config.automation!, abi: handlePayAutomationAbi, functionName: "pauseAll", args: [] } as const },
        { label: "Revoke automation allowance", call: async () => (automationAllowance ? ({ address: config.usdc, abi: erc20Abi, functionName: "approve", args: [config.automation!, 0n] } as const) : null) },
        { label: "Revoke payment allowance", call: async () => (routerAllowance ? ({ address: config.usdc, abi: erc20Abi, functionName: "approve", args: [config.router!, 0n] } as const) : null) },
      ]);
      await refetch();
    } catch (e) {
      setErr(friendlyError(e));
    }
  };
  const fmt = (v?: bigint) => (v === undefined ? "…" : v === maxUint256 ? "Unlimited" : `${formatUsdc(v)} USDC`);
  return (
    <Card>
      <CardHeader title="Permissions" subtitle="USDC your wallet currently lets HandlePay contracts move." />
      <div className="space-y-3 p-5 text-sm">
        <div className="flex justify-between">
          <span className="text-muted">HandlePayRouter (one-off payments)</span>
          <span className="tabular font-medium">{fmt(routerAllowance)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">HandlePayAutomation (automations)</span>
          <span className="tabular font-medium">{fmt(automationAllowance)}</span>
        </div>
        <Button variant="danger" onClick={revoke} loading={running}>
          Pause all & revoke
        </Button>
        <TxSteps steps={steps} />
        {err && !steps.some((s) => s.error) && <p className="text-danger">{err}</p>}
      </div>
    </Card>
  );
}

function Notifications() {
  const { me, refresh } = useSession();
  const prefs = me?.user?.notification_prefs ?? { telegram_payments: true, telegram_automations: true };
  const hasTg = me?.identities?.some((i) => i.platform === "telegram");
  const toggle = async (k: keyof typeof prefs) => {
    await api("/api/settings", { method: "PATCH", json: { notification_prefs: { ...prefs, [k]: !prefs[k] } } });
    refresh();
  };
  return (
    <Card>
      <CardHeader title="Notifications" subtitle={hasTg ? "Sent by the HandlePay Telegram bot." : "Link Telegram to receive notifications."} />
      <div className="space-y-2 p-5">
        {(
          [
            ["telegram_payments", "Payments I receive"],
            ["telegram_automations", "Automation runs"],
          ] as const
        ).map(([k, l]) => (
          <label key={k} className="flex items-center justify-between rounded-xl bg-canvas px-3 py-2.5 text-sm ring-1 ring-line">
            {l}
            <input type="checkbox" className="size-4 accent-ink" checked={prefs[k]} disabled={!hasTg} onChange={() => toggle(k)} />
          </label>
        ))}
      </div>
    </Card>
  );
}

function Integrations() {
  const s = useStatus();
  if (!s.data) return null;
  const i = s.data.integrations;
  const rows: [string, boolean, string][] = [
    ["Contracts", s.data.contractsDeployed, "NEXT_PUBLIC_*_ADDRESS"],
    ["AI assistant (Claude)", i.ai, "ANTHROPIC_API_KEY"],
    ["Identity attester", i.attester, "ATTESTER_PRIVATE_KEY"],
    ["Farcaster profiles (Neynar)", i.neynar, "NEYNAR_API_KEY (optional)"],
    ["Telegram bot", i.telegram, "TELEGRAM_BOT_TOKEN"],
  ];
  return (
    <Card>
      <CardHeader title="Server integrations" subtitle={`Database: ${i.database === "supabase" ? "Supabase" : "local file (development)"}`} />
      <div className="divide-y divide-line px-5 pb-2 pt-2 text-sm">
        {rows.map(([n, ok, v]) => (
          <div key={n} className="flex items-center justify-between py-2.5">
            <span>{n}</span>
            {ok ? (
              <Badge tone="accent">
                <Check className="size-3" /> Configured
              </Badge>
            ) : (
              <Badge tone="warn">
                <X className="size-3" /> {v}
              </Badge>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function SettingsPage() {
  const { address } = useAccount();
  const { signOut } = useSession();
  return (
    <RequireSession>
      <PageHeader title="Settings" subtitle={address ? `Wallet ${shortAddress(address)}` : undefined} action={<Button variant="secondary" onClick={signOut}>Sign out</Button>} />
      {!config.automation && (
        <div className="mb-4">
          <Notice tone="warn">On-chain settings are unavailable until the contracts are configured.</Notice>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Identities />
          <Notifications />
        </div>
        <div className="space-y-6">
          <Wallets />
          <Limits />
          <Permissions />
          <Integrations />
        </div>
      </div>
    </RequireSession>
  );
}

