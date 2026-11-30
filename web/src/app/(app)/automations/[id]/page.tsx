"use client";

import { use } from "react";
import Link from "next/link";
import { useReadContracts } from "wagmi";
import { ArrowLeft, History } from "lucide-react";
import { config, addressUrl } from "@/lib/config";
import { handlePayAutomationAbi } from "@/lib/abi";
import { formatUsdc, shortAddress } from "@/lib/handles";
import { useActivity, type RuleView } from "@/hooks/use-chain-data";
import { RuleControls, RuleSummary, STATUS, frequencyLabel, ruleCategory, useLegNames } from "@/components/automations";
import { ActivityRow, HandleLabel } from "@/components/common";
import { Badge, Card, CardHeader, Empty, Skeleton } from "@/components/ui";
import { useAccount } from "wagmi";

export default function AutomationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const ruleId = BigInt(/^\d+$/.test(id) ? id : "0");
  const { address } = useAccount();
  const q = useReadContracts({
    contracts: [
      { address: config.automation!, abi: handlePayAutomationAbi, functionName: "getRule", args: [ruleId] },
      { address: config.automation!, abi: handlePayAutomationAbi, functionName: "getLegs", args: [ruleId] },
    ],
    query: { enabled: Boolean(config.automation), refetchInterval: 15_000 },
  });
  const activity = useActivity();
  const raw = q.data?.[0]?.status === "success" ? q.data[0].result : undefined;
  const legs = q.data?.[1]?.status === "success" ? q.data[1].result : [];
  const r: RuleView | null =
    raw && raw.owner !== "0x0000000000000000000000000000000000000000"
      ? { ...raw, id: ruleId, kind: Number(raw.kind), status: Number(raw.status), legs: [...legs] }
      : null;
  const name = useLegNames(r ? [r] : []);
  const history = (activity.data ?? []).filter((a) => a.ruleId === id && a.kind !== "automation_received");
  const isOwner = r && address && r.owner.toLowerCase() === address.toLowerCase();

  return (
    <div className="space-y-5">
      <Link href="/automations" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Automations
      </Link>
      {q.isLoading ? (
        <Skeleton className="h-48" />
      ) : !r ? (
        <Card>
          <Empty title="Automation not found" body={`There is no rule #${id} on HandlePayAutomation.`} />
        </Card>
      ) : (
        <>
          <Card className="p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-semibold tracking-tight">{r.name || `Automation #${id}`}</h1>
                  <Badge tone={r.status === 1 ? "positive" : r.status === 2 ? "warn" : "neutral"}>{STATUS[r.status]}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted">
                  #{id} · {ruleCategory(r) === "recurring" ? "Scheduled payment (Reactive Cron)" : "Triggered by incoming HandlePay payments"} · created{" "}
                  {new Date(Number(r.createdAt) * 1000).toLocaleDateString()}
                </p>
              </div>
              {isOwner && <RuleControls r={r} onChanged={() => q.refetch()} />}
            </div>
            <p className="mt-5 text-[15px]">
              <RuleSummary r={r} name={name} />
            </p>
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 text-sm sm:grid-cols-3">
              <D k="Total executed" v={`${formatUsdc(r.totalExecuted)} USDC`} />
              <D k="Lifetime cap" v={`${formatUsdc(r.maxTotal)} USDC`} />
              <D k="Per-execution cap" v={`${formatUsdc(r.maxPerExecution)} USDC`} />
              <D k="Successful runs" v={`${r.executions}${r.maxExecutions ? ` of ${r.maxExecutions}` : ""}`} />
              <D k="Last execution" v={r.lastExecuted > 0n ? new Date(Number(r.lastExecuted) * 1000).toLocaleString() : "Not yet"} />
              {r.kind === 2 ? (
                <>
                  <D k="Frequency" v={frequencyLabel(r.interval)} />
                  <D k="Next execution" v={r.status === 1 ? new Date(Number(r.nextExecution) * 1000).toLocaleString() : "—"} />
                </>
              ) : (
                <D k="Trigger" v={`≥ ${formatUsdc(r.minTrigger)} USDC received`} />
              )}
            </dl>
            <div className="mt-6 space-y-2">
              <p className="text-sm font-medium">Recipients</p>
              {r.legs.map((l, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 text-sm ring-1 ring-line">
                  <span className="flex min-w-0 items-center gap-2">
                    <HandleLabel value={name(l)} />
                    <a href={addressUrl(l.recipient)} target="_blank" rel="noreferrer" className="truncate font-mono text-xs text-muted hover:text-ink">
                      {shortAddress(l.recipient)}
                    </a>
                  </span>
                  <span className="tabular font-medium">{l.bps ? `${l.bps / 100}%` : `${formatUsdc(l.fixedAmount)} USDC`}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Execution history" subtitle={`Each run: origin event on ${config.networkName} → ${config.reactiveName} → authenticated callback on ${config.networkName}.`} />
            <div className="mt-3 divide-y divide-line">
              {activity.isLoading ? (
                <div className="p-5">
                  <Skeleton className="h-16" />
                </div>
              ) : history.length === 0 ? (
                <Empty icon={<History className="size-5" />} title="No executions yet" body={r.kind === 2 ? "The first payment runs when it's due." : "It runs when you next receive a qualifying HandlePay payment."} />
              ) : (
                history.map((h) => <ActivityRow key={h.id} item={h} />)
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function D({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-muted">{k}</dt>
      <dd className="tabular mt-0.5 font-medium">{v}</dd>
    </div>
  );
}
