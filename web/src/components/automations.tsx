"use client";

import Link from "next/link";
import { useState } from "react";
import { useReadContracts, useConfig, useAccount } from "wagmi";
import { CalendarClock, ChevronRight, PauseCircle, PlayCircle, Split, XCircle, Zap } from "lucide-react";
import { config, PLATFORM_NAME } from "@/lib/config";
import { handleRegistryAbi } from "@/lib/abi";
import { formatUsdc, shortAddress } from "@/lib/handles";
import { ZERO_BYTES32 } from "@/lib/actions";
import type { RuleView } from "@/hooks/use-chain-data";
import { callsFor } from "@/lib/calls";
import { useTxFlow, friendlyError } from "@/hooks/use-tx";
import { Badge, Button, Card, cx } from "./ui";
import { HandleLabel, TxSteps, timeAgo } from "./common";

export const STATUS = { 1: "Active", 2: "Paused", 3: "Ended" } as Record<number, string>;

export function ruleCategory(r: RuleView): "split" | "event" | "recurring" {
  if (r.kind === 2) return "recurring";
  return r.legs.every((l) => l.fixedAmount > 0n) ? "event" : "split";
}

export function frequencyLabel(seconds: bigint) {
  const s = Number(seconds);
  if (s === 86400) return "Every day";
  if (s === 604800) return "Every week";
  if (s === 2592000) return "Every 30 days";
  if (s % 86400 === 0) return `Every ${s / 86400} days`;
  if (s % 3600 === 0) return `Every ${s / 3600} h`;
  return `Every ${Math.round(s / 60)} min`;
}

/** Map leg identityIds back to "platform:@handle" using the on-chain registry. */
export function useLegNames(rules: RuleView[]) {
  const ids = [...new Set(rules.flatMap((r) => r.legs.map((l) => l.identityId)).filter((i) => i !== ZERO_BYTES32))];
  const q = useReadContracts({
    contracts: ids.map((id) => ({ address: config.registry!, abi: handleRegistryAbi, functionName: "getIdentity", args: [id] }) as const),
    query: { enabled: ids.length > 0 && Boolean(config.registry) },
  });
  const map = new Map<string, string>();
  ids.forEach((id, i) => {
    const r = q.data?.[i];
    if (r?.status === "success" && r.result.handle) map.set(id, `${PLATFORM_NAME[r.result.platform]}:@${r.result.handle}`);
  });
  return (leg: RuleView["legs"][number]) => map.get(leg.identityId) ?? shortAddress(leg.recipient);
}

export function RuleSummary({ r, name }: { r: RuleView; name: (l: RuleView["legs"][number]) => string }) {
  if (r.kind === 2) {
    const l = r.legs[0];
    return (
      <span>
        {formatUsdc(l.fixedAmount)} USDC → <HandleLabel value={name(l)} /> · {frequencyLabel(r.interval)}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      When you receive ≥ {formatUsdc(r.minTrigger)} USDC:
      {r.legs.map((l, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {l.bps ? `${l.bps / 100}%` : `${formatUsdc(l.fixedAmount)} USDC`} → <HandleLabel value={name(l)} />
          {i < r.legs.length - 1 && ","}
        </span>
      ))}
    </span>
  );
}

export function RuleControls({ r, onChanged }: { r: RuleView; onChanged?: () => void }) {
  const { address } = useAccount();
  const wagmi = useConfig();
  const { steps, running, run } = useTxFlow();
  const [err, setErr] = useState<string | null>(null);
  const act = async (operation: "pause" | "resume" | "cancel") => {
    if (!address) return;
    if (operation === "cancel" && !confirm(`Cancel “${r.name}”? This can't be undone.`)) return;
    setErr(null);
    try {
      await run(callsFor({ type: "manage", operation, ruleId: r.id.toString(), ruleName: r.name }, address, wagmi));
      onChanged?.();
    } catch (e) {
      setErr(friendlyError(e));
    }
  };
  if (r.status === 3) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {r.status === 1 ? (
          <Button size="sm" variant="secondary" onClick={() => act("pause")} loading={running}>
            <PauseCircle className="size-4" /> Pause
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => act("resume")} loading={running}>
            <PlayCircle className="size-4" /> Resume
          </Button>
        )}
        <Button size="sm" variant="danger" onClick={() => act("cancel")} disabled={running}>
          <XCircle className="size-4" /> Cancel
        </Button>
      </div>
      <TxSteps steps={steps} />
      {err && !steps.some((s) => s.error) && <p className="text-sm text-danger">{err}</p>}
    </div>
  );
}

export function RuleCard({ r, name }: { r: RuleView; name: (l: RuleView["legs"][number]) => string }) {
  const cat = ruleCategory(r);
  const Icon = cat === "recurring" ? CalendarClock : cat === "event" ? Zap : Split;
  const pct = r.maxTotal > 0n ? Number((r.totalExecuted * 1000n) / r.maxTotal) / 10 : 0;
  return (
    <Link href={`/automations/${r.id}`} className="block">
      <Card className="p-5 transition hover:border-line-strong">
        <div className="flex items-start gap-3">
          <div className={cx("grid size-10 shrink-0 place-items-center rounded-2xl", r.status === 1 ? "bg-ink text-white" : "bg-sunken text-muted")}>
            <Icon className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate font-medium">{r.name || `Automation #${r.id}`}</p>
              <Badge tone={r.status === 1 ? "positive" : r.status === 2 ? "warn" : "neutral"}>{STATUS[r.status]}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted">
              <RuleSummary r={r} name={name} />
            </p>
          </div>
          <ChevronRight className="mt-2 size-4 shrink-0 text-faint" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-canvas p-3.5 text-xs sm:grid-cols-4">
          <Stat k="Executed" v={`${formatUsdc(r.totalExecuted)} USDC`} />
          <Stat k="Runs" v={`${r.executions}${r.maxExecutions ? ` / ${r.maxExecutions}` : ""}`} />
          <Stat k="Last run" v={r.lastExecuted > 0n ? timeAgo(Number(r.lastExecuted)) : "Not yet"} />
          <Stat k={r.kind === 2 ? "Next payment" : "Lifetime cap"} v={r.kind === 2 ? (r.status === 1 ? new Date(Number(r.nextExecution) * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—") : `${formatUsdc(r.maxTotal)} USDC`} />
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      </Card>
    </Link>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <p className="text-muted">{k}</p>
      <p className="tabular mt-0.5 font-medium text-ink">{v}</p>
    </div>
  );
}
