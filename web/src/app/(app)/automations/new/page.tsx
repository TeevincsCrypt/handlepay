"use client";

import { useState } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { RequireSession } from "@/components/app-shell";
import { ActionPreview } from "@/components/action-preview";
import { Button, Card, Input, Label, Notice, PageHeader, Segmented } from "@/components/ui";
import { api } from "@/lib/api";
import { parseRecipient, shortAddress } from "@/lib/handles";
import { ZERO_BYTES32, type ProposedAction, type ResolvedRecipient } from "@/lib/actions";
import type { SavedWalletRow } from "@/lib/server/db";

type LegDraft = { to: string; mode: "percent" | "fixed"; value: string };
const num = /^\d*\.?\d{0,6}$/;

/** Resolve "farcaster:@x" | "telegram:@x" | 0x… | saved label to a verified recipient. */
async function resolveRecipient(input: string, saved: SavedWalletRow[]): Promise<ResolvedRecipient> {
  const label = saved.find((s) => s.label === input.trim().toLowerCase());
  if (label) return { display: label.label, address: getAddress(label.address), identityId: ZERO_BYTES32, platform: null, handle: null, source: "saved_wallet" };
  const ref = parseRecipient(input);
  if (!ref) throw new Error(`“${input}”: use farcaster:@name, telegram:@name, a 0x address or a saved wallet label.`);
  const r = await api<{ address: `0x${string}` | null; platform?: "farcaster" | "telegram"; handle?: string; identityId?: `0x${string}` }>(`/api/resolve?q=${encodeURIComponent(input.trim())}`);
  if (!r.address) throw new Error(`${input} hasn't registered a verified wallet on HandlePay.`);
  return r.handle
    ? { display: `${r.platform}:@${r.handle}`, address: getAddress(r.address), identityId: r.identityId!, platform: r.platform!, handle: r.handle, source: "registry" }
    : { display: shortAddress(r.address), address: getAddress(r.address), identityId: ZERO_BYTES32, platform: null, handle: null, source: "address" };
}

function Builder() {
  const [kind, setKind] = useState<"split" | "scheduled">("split");
  const saved = useQuery({ queryKey: ["wallets"], queryFn: () => api<{ wallets: SavedWalletRow[] }>("/api/wallets").then((r) => r.wallets) });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<ProposedAction | null>(null);

  // split
  const [trigger, setTrigger] = useState("100");
  const [legs, setLegs] = useState<LegDraft[]>([{ to: "", mode: "percent", value: "20" }]);
  // scheduled
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("10");
  const [interval, setIntervalS] = useState("604800");
  const [first, setFirst] = useState(() => new Date(Date.now() + 5 * 60_000).toISOString().slice(0, 16));
  const [count, setCount] = useState("12");

  const build = async () => {
    setErr(null);
    setBusy(true);
    try {
      const list = saved.data ?? [];
      if (kind === "split") {
        if (!(Number(trigger) > 0)) throw new Error("Enter a trigger amount greater than zero.");
        const resolved = await Promise.all(legs.map((l) => resolveRecipient(l.to, list)));
        const pct = legs.filter((l) => l.mode === "percent").reduce((a, l) => a + Number(l.value), 0);
        const fixed = legs.filter((l) => l.mode === "fixed").reduce((a, l) => a + Number(l.value), 0);
        if (pct > 100) throw new Error(`Percentages add up to ${pct}% — the maximum is 100%.`);
        if (fixed > Number(trigger)) throw new Error("Fixed amounts can't exceed the trigger amount.");
        if (legs.some((l) => !(Number(l.value) > 0))) throw new Error("Every recipient needs a share greater than zero.");
        const perExec = pct > 0 ? "1000" : String(fixed);
        setAction({
          type: "split_rule",
          name: resolved.map((r, i) => `${legs[i].mode === "percent" ? legs[i].value + "%" : legs[i].value} → ${r.display}`).join(", ").slice(0, 64),
          minTrigger: trigger,
          maxPerExecution: perExec,
          maxTotal: String(Number(perExec) * 10),
          maxExecutions: 0,
          legs: resolved.map((r, i) => ({ recipient: r, percent: legs[i].mode === "percent" ? Number(legs[i].value) : null, fixedAmount: legs[i].mode === "fixed" ? legs[i].value : null })),
          keptNote: pct < 100 && pct > 0 ? `You keep ${100 - pct}%.` : fixed > 0 ? "You keep everything above the fixed amounts." : null,
        });
      } else {
        const r = await resolveRecipient(to, list);
        const n = Math.max(1, Math.floor(Number(count)));
        const firstTs = Math.floor(new Date(first).getTime() / 1000);
        if (!(Number(amount) > 0)) throw new Error("Enter an amount greater than zero.");
        const labels: Record<string, string> = { "300": "Every 5 minutes", "3600": "Every hour", "86400": "Every day", "604800": "Every week", "2592000": "Every 30 days" };
        setAction({
          type: "scheduled",
          name: `${amount} USDC → ${r.display}`.slice(0, 64),
          recipient: r,
          amount,
          intervalSeconds: Number(interval),
          frequencyLabel: labels[interval],
          firstExecution: firstTs,
          maxExecutions: n,
          maxTotal: String(Number(amount) * n),
        });
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <Link href="/automations" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Automations
      </Link>
      <PageHeader title="New automation" subtitle="Prefer plain English? The assistant can build this for you." />
      <Card className="p-5 md:p-6">
        {action ? (
          <div className="space-y-4">
            <ActionPreview action={action} />
            <Button variant="ghost" size="sm" onClick={() => setAction(null)}>
              ← Edit
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <Segmented value={kind} onChange={setKind} options={[{ value: "split", label: "Split incoming payments" }, { value: "scheduled", label: "Scheduled payment" }]} />
            <p className="text-xs text-muted">
              Recipients: <code className="font-mono">farcaster:@name</code>, <code className="font-mono">telegram:@name</code>, a 0x address, or a saved wallet label
              {saved.data?.length ? ` (${saved.data.map((s) => s.label).join(", ")})` : ""}.
            </p>
            {kind === "split" ? (
              <>
                <div>
                  <Label hint="Smaller incoming payments are ignored">Trigger when I receive at least</Label>
                  <div className="relative">
                    <Input value={trigger} onChange={(e) => num.test(e.target.value) && setTrigger(e.target.value)} className="tabular pr-16" />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">USDC</span>
                  </div>
                </div>
                <div className="space-y-3">
                  <Label>Send</Label>
                  {legs.map((l, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-2 sm:flex-nowrap">
                      <Input value={l.to} placeholder="farcaster:@alice or savings" onChange={(e) => setLegs(legs.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} className="h-10 min-w-0 flex-1 basis-full sm:basis-auto" />
                      <Input value={l.value} onChange={(e) => num.test(e.target.value) && setLegs(legs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} className="tabular h-10 w-24" />
                      <Segmented value={l.mode} onChange={(m) => setLegs(legs.map((x, j) => (j === i ? { ...x, mode: m } : x)))} options={[{ value: "percent", label: "%" }, { value: "fixed", label: "USDC" }]} />
                      {legs.length > 1 && (
                        <button onClick={() => setLegs(legs.filter((_, j) => j !== i))} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-sunken" aria-label="Remove">
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  {legs.length < 5 && (
                    <Button variant="ghost" size="sm" onClick={() => setLegs([...legs, { to: "", mode: "percent", value: "" }])}>
                      <Plus className="size-4" /> Add recipient
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div>
                  <Label>Recipient</Label>
                  <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="telegram:@alice" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Amount (USDC)</Label>
                    <Input value={amount} onChange={(e) => num.test(e.target.value) && setAmount(e.target.value)} className="tabular" />
                  </div>
                  <div>
                    <Label>Number of payments</Label>
                    <Input value={count} onChange={(e) => /^\d{0,3}$/.test(e.target.value) && setCount(e.target.value)} className="tabular" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Frequency</Label>
                    <select value={interval} onChange={(e) => setIntervalS(e.target.value)} className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px]">
                      <option value="300">Every 5 minutes (testing)</option>
                      <option value="3600">Every hour</option>
                      <option value="86400">Every day</option>
                      <option value="604800">Every week</option>
                      <option value="2592000">Every 30 days</option>
                    </select>
                  </div>
                  <div>
                    <Label>First payment</Label>
                    <Input type="datetime-local" value={first} onChange={(e) => setFirst(e.target.value)} />
                  </div>
                </div>
                <p className="text-xs text-muted">Reactive Network&apos;s Cron checks due payments every few blocks; payments run at the first tick after they become due.</p>
              </>
            )}
            {err && <Notice tone="danger">{err}</Notice>}
            <Button size="lg" className="w-full" onClick={build} loading={busy}>
              Review automation
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function NewAutomation() {
  return (
    <RequireSession reason="Automations are owned by your wallet.">
      <Builder />
    </RequireSession>
  );
}
