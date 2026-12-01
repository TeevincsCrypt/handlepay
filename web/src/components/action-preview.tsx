"use client";

import { useState } from "react";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { handlePayAutomationAbi } from "@/lib/abi";
import { ArrowRight, CalendarClock, CheckCircle2, PauseCircle, PlayCircle, ShieldCheck, Split, XCircle } from "lucide-react";
import Link from "next/link";
import type { ProposedAction, ResolvedRecipient } from "@/lib/actions";
import { callsFor } from "@/lib/calls";
import { useTxFlow, friendlyError } from "@/hooks/use-tx";
import { config } from "@/lib/config";
import { shortAddress } from "@/lib/handles";
import { Badge, Button, Notice } from "./ui";
import { HandleLabel, PlatformMark, TxSteps } from "./common";

function Recipient({ r }: { r: ResolvedRecipient }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {r.platform ? <PlatformMark platform={r.platform} size={16} /> : <span className="size-4 rounded-full bg-sunken ring-1 ring-line" />}
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{r.platform ? `@${r.handle}` : r.display}</p>
        <p className="truncate font-mono text-[11px] text-muted">
          {shortAddress(r.address)} · {r.source === "registry" ? "verified handle" : r.source === "saved_wallet" ? "saved wallet" : "wallet address"}
        </p>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="text-muted">{k}</span>
      <span className="text-right font-medium">{v}</span>
    </div>
  );
}

/**
 * Human-readable preview of exactly what will be signed, plus the signing flow.
 * Caps are editable for automations before anything is submitted.
 */
export function ActionPreview({ action: initial, onExecuted }: { action: ProposedAction; onExecuted?: (hashes: `0x${string}`[]) => void }) {
  const [action, setAction] = useState(initial);
  const { address } = useAccount();
  const wagmi = useConfig();
  const { steps, running, run } = useTxFlow();
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (action.type === "info") return <p className="text-sm leading-relaxed">{action.text}</p>;

  const execute = async () => {
    if (!address) return;
    setErr(null);
    try {
      const hashes = await run(callsFor(action, address, wagmi));
      setDone(true);
      onExecuted?.(hashes);
    } catch (e) {
      setErr(friendlyError(e));
    }
  };

  // Live beta cap from HandlePayAutomation.platformMaxPerExecution (0 = none).
  const capRead = useReadContract({
    address: config.automation,
    abi: handlePayAutomationAbi,
    functionName: "platformMaxPerExecution",
    query: { enabled: Boolean(config.automation) && (action.type === "split_rule" || action.type === "scheduled") },
  });
  const capUsdc = capRead.data && capRead.data > 0n ? Number(capRead.data) / 1e6 : null;
  const capProblem = (() => {
    if (action.type === "split_rule") {
      if (capUsdc !== null && Number(action.maxPerExecution) > capUsdc)
        return `HandlePay's beta limit is ${capUsdc} USDC per run — set "Max per execution" to ${capUsdc} or less.`;
      if (!(Number(action.maxPerExecution) > 0)) return `"Max per execution" must be greater than 0.`;
      if (Number(action.maxTotal) < Number(action.maxPerExecution)) return `"Lifetime cap" must be at least "Max per execution".`;
    }
    if (action.type === "scheduled") {
      if (capUsdc !== null && Number(action.amount) > capUsdc) return `HandlePay's beta limit is ${capUsdc} USDC per payment.`;
      if (Number(action.maxTotal) < Number(action.amount)) return `"Lifetime cap" must cover at least one payment.`;
    }
    return null;
  })();

  const capInput = (key: "maxPerExecution" | "maxTotal") =>
    action.type === "split_rule" || action.type === "scheduled" ? (
      <input
        className="tabular w-24 rounded-lg border border-line bg-surface px-2 py-1 text-right text-sm outline-none focus:border-ink/40"
        value={(action as Record<string, unknown>)[key] as string}
        disabled={running || done || (action.type === "scheduled" && key === "maxPerExecution")}
        onChange={(e) => /^\d*\.?\d{0,6}$/.test(e.target.value) && setAction({ ...action, [key]: e.target.value } as ProposedAction)}
      />
    ) : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-canvas px-4 py-2">
        {action.type === "payment" && (
          <>
            <div className="flex items-center gap-2 py-2 text-sm font-semibold">
              <ArrowRight className="size-4" /> One-time payment
            </div>
            <Row k="To" v={<Recipient r={action.recipient} />} />
            <Row k="Amount" v={<span className="tabular">{action.amount} USDC</span>} />
            {action.note && <Row k="Note" v={action.note} />}
            <Row k="Network" v={config.networkName} />
          </>
        )}
        {action.type === "split_rule" && (
          <>
            <div className="flex items-center gap-2 py-2 text-sm font-semibold">
              <Split className="size-4" /> Automatic split <Badge tone="accent">Reactive trigger</Badge>
            </div>
            <Row k="Trigger" v={`Every HandlePay payment you receive ≥ ${action.minTrigger} USDC`} />
            <div className="py-2">
              <p className="mb-2 text-sm text-muted">Distribution</p>
              <div className="space-y-2">
                {action.legs.map((l, i) => (
                  <div key={i} className="flex items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2 ring-1 ring-line">
                    <Recipient r={l.recipient} />
                    <span className="tabular shrink-0 text-sm font-semibold">{l.percent ? `${l.percent}%` : `${l.fixedAmount} USDC`}</span>
                  </div>
                ))}
              </div>
              {action.keptNote && <p className="mt-2 text-xs text-muted">{action.keptNote}</p>}
            </div>
            <Row k="Max per execution" v={<>{capInput("maxPerExecution")} USDC</>} />
            <Row k="Lifetime cap" v={<>{capInput("maxTotal")} USDC</>} />
          </>
        )}
        {action.type === "scheduled" && (
          <>
            <div className="flex items-center gap-2 py-2 text-sm font-semibold">
              <CalendarClock className="size-4" /> Scheduled payment <Badge tone="accent">Reactive Cron</Badge>
            </div>
            <Row k="To" v={<Recipient r={action.recipient} />} />
            <Row k="Amount" v={<span className="tabular">{action.amount} USDC</span>} />
            <Row k="Frequency" v={action.frequencyLabel} />
            <Row k="First payment" v={new Date(action.firstExecution * 1000).toLocaleString()} />
            <Row k="Payments" v={`Up to ${action.maxExecutions}`} />
            <Row k="Lifetime cap" v={<>{capInput("maxTotal")} USDC</>} />
          </>
        )}
        {action.type === "manage" && (
          <>
            <div className="flex items-center gap-2 py-2 text-sm font-semibold">
              {action.operation === "pause" ? <PauseCircle className="size-4" /> : action.operation === "resume" ? <PlayCircle className="size-4" /> : <XCircle className="size-4" />}
              {action.operation[0].toUpperCase() + action.operation.slice(1)} automation
            </div>
            <Row k="Automation" v={<Link className="underline" href={`/automations/${action.ruleId}`}>#{action.ruleId} · {action.ruleName}</Link>} />
          </>
        )}
      </div>

      {(action.type === "split_rule" || action.type === "scheduled") && (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-accent" />
          Funds stay in your wallet. You&apos;ll grant HandlePayAutomation a USDC allowance equal to the remaining caps of your automations — the contract can never spend more, and
          only authenticated Reactive callbacks can trigger it. Pause or cancel at any time.
        </p>
      )}

      {capProblem && !done && <Notice tone="warn">{capProblem}</Notice>}
      {!done && (
        <Button onClick={execute} loading={running} disabled={!config.router || Boolean(capProblem)} className="w-full sm:w-auto" variant="primary" size="lg">
          {action.type === "payment" ? "Approve & send" : action.type === "manage" ? "Confirm in wallet" : "Approve & activate"}
        </Button>
      )}
      <TxSteps steps={steps} />
      {err && !steps.some((s) => s.error) && <Notice tone="danger">{err}</Notice>}
      {done && (
        <Notice tone="accent" title={<span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-4" /> Done — confirmed on {config.networkName}</span>}>
          {action.type === "split_rule" || action.type === "scheduled" ? (
            <>
              Reactive Network is now watching for your trigger. Track runs in <Link className="underline" href="/automations">Automations</Link>.
            </>
          ) : action.type === "payment" ? (
            <>
              Sent to <HandleLabel value={action.recipient.display} />. See it in <Link className="underline" href="/activity">Activity</Link>.
            </>
          ) : (
            "The automation was updated."
          )}
        </Notice>
      )}
    </div>
  );
}
