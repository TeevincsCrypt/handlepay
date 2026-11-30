"use client";

import { ArrowDownLeft, ArrowUpRight, Check, CircleAlert, ExternalLink, Repeat, Split, Zap, Loader2 } from "lucide-react";
import Link from "next/link";
import { config, contractsDeployed, reactiveUrl, txUrl, addressUrl } from "@/lib/config";
import { formatUsdc, shortAddress } from "@/lib/handles";
import type { ActivityItem } from "@/lib/server/indexer";
import type { TxStep } from "@/hooks/use-tx";
import { Badge, cx, Notice } from "./ui";

export function PlatformMark({ platform, size = 16 }: { platform: "farcaster" | "telegram"; size?: number }) {
  return platform === "farcaster" ? (
    <span className="inline-grid shrink-0 place-items-center rounded-[5px] bg-[#7c65c1] text-white" style={{ width: size, height: size }} aria-label="Farcaster">
      <svg viewBox="0 0 24 24" width={size * 0.66} height={size * 0.66} fill="currentColor" aria-hidden>
        <path d="M5 3h14v3h-1.6v15H15v-7.2a3 3 0 0 0-6 0V21H6.6V6H5z" />
      </svg>
    </span>
  ) : (
    <span className="inline-grid shrink-0 place-items-center rounded-full bg-[#2aa3df] text-white" style={{ width: size, height: size }} aria-label="Telegram">
      <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} fill="currentColor" aria-hidden>
        <path d="M21.5 3.6 2.9 10.8c-1.2.5-1.2 1.2 0 1.6l4.7 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.6-1.4zM8.4 13.6l9.4-5.9c.4-.3.9-.1.5.2l-7.6 6.9-.3 3.3z" />
      </svg>
    </span>
  );
}

export function HandleLabel({ value }: { value: string }) {
  const m = value.match(/^(farcaster|telegram):(.*)$/);
  if (!m) return <span>{value}</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <PlatformMark platform={m[1] as "farcaster" | "telegram"} size={14} />
      <span className="font-medium">{m[2]}</span>
    </span>
  );
}

export function TxLink({ hash, label }: { hash: string; label?: string }) {
  return (
    <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted hover:text-ink">
      {label ?? shortAddress(hash)}
      <ExternalLink className="size-3" />
    </a>
  );
}

export function TxSteps({ steps }: { steps: TxStep[] }) {
  if (!steps.length) return null;
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={i} className="flex items-start gap-3 text-sm">
          <span
            className={cx(
              "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
              s.status === "done" && "bg-positive text-white",
              s.status === "error" && "bg-danger text-white",
              (s.status === "signing" || s.status === "pending") && "bg-ink text-white",
              s.status === "idle" && "bg-sunken text-muted",
            )}
          >
            {s.status === "done" ? <Check className="size-3" /> : s.status === "error" ? "!" : s.status === "idle" ? i + 1 : <Loader2 className="size-3 animate-spin" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className={cx(s.status === "idle" && "text-muted")}>{s.label}</p>
            <p className="text-xs text-muted">
              {s.status === "signing" && "Confirm in your wallet…"}
              {s.status === "pending" && `Waiting for confirmation on ${config.networkName}…`}
              {s.status === "done" && !s.hash && "Already set — skipped"}
              {s.status === "error" && <span className="text-danger">{s.error}</span>}
            </p>
            {s.hash && <TxLink hash={s.hash} label={`View transaction ${shortAddress(s.hash)}`} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ContractsNotice() {
  if (contractsDeployed && !config.isTestnet) {
    return (
      <Notice tone="warn">
        HandlePay is in beta on {config.networkName}. Contracts are unaudited — use small amounts, and you can pause or cancel any automation at any time.
      </Notice>
    );
  }
  if (contractsDeployed) return null;
  return (
    <Notice tone="warn" title="Contracts not configured">
      This deployment doesn&apos;t have HandlePay contract addresses yet. Run <code className="font-mono">contracts/script/deploy.sh</code> and set the{" "}
      <code className="font-mono">NEXT_PUBLIC_*_ADDRESS</code> variables. Nothing on-chain is shown until then.
    </Notice>
  );
}

/**
 * The Reactive execution path for one automation run: origin event (origin chain) →
 * Reactive Network contract → authenticated callback (origin chain).
 */
export function ReactivePipeline({ originTx, callbackTx, compact }: { originTx: string | null; callbackTx: string; compact?: boolean }) {
  const node = (title: string, sub: React.ReactNode, tone: "ink" | "accent" = "ink") => (
    <div className="min-w-0 flex-1 rounded-2xl border border-line bg-canvas px-3 py-2">
      <p className={cx("text-[11px] font-medium uppercase tracking-wide", tone === "accent" ? "text-accent-strong" : "text-muted")}>{title}</p>
      <div className="mt-0.5 truncate text-xs">{sub}</div>
    </div>
  );
  return (
    <div className={cx("flex items-stretch gap-1.5", compact ? "flex-col sm:flex-row" : "flex-col md:flex-row")}>
      {node("1 · Origin event", originTx ? <TxLink hash={originTx} label={`PaymentSent ${shortAddress(originTx)}`} /> : <span className="text-muted">Cron tick (Reactive)</span>)}
      <div className="hidden items-center text-faint md:flex">→</div>
      {node(
        "2 · Reactive Network",
        config.reactive ? (
          <a className="inline-flex items-center gap-1 font-mono text-muted hover:text-ink" href={reactiveUrl()} target="_blank" rel="noreferrer">
            HandlePayReactive {shortAddress(config.reactive)} <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-muted">Reactive contract</span>
        ),
        "accent",
      )}
      <div className="hidden items-center text-faint md:flex">→</div>
      {node("3 · Callback executed", <TxLink hash={callbackTx} label={`Callback ${shortAddress(callbackTx)}`} />)}
    </div>
  );
}

const KIND_META: Record<ActivityItem["kind"], { label: string; icon: React.ReactNode; tone: string }> = {
  payment_sent: { label: "Sent", icon: <ArrowUpRight className="size-4" />, tone: "bg-sunken text-ink-2" },
  payment_received: { label: "Received", icon: <ArrowDownLeft className="size-4" />, tone: "bg-positive-soft text-positive" },
  split_executed: { label: "Split executed", icon: <Split className="size-4" />, tone: "bg-accent-soft text-accent" },
  scheduled_executed: { label: "Scheduled payment", icon: <Repeat className="size-4" />, tone: "bg-accent-soft text-accent" },
  execution_failed: { label: "Automation failed", icon: <CircleAlert className="size-4" />, tone: "bg-danger-soft text-danger" },
  automation_received: { label: "Received via automation", icon: <Zap className="size-4" />, tone: "bg-positive-soft text-positive" },
};

export function timeAgo(ts: number | null) {
  if (!ts) return "";
  const s = Math.floor(Date.now() / 1000) - ts;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ts * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function ActivityRow({ item, showPipeline = true }: { item: ActivityItem; showPipeline?: boolean }) {
  const meta = KIND_META[item.kind];
  const sign = item.kind === "payment_received" || item.kind === "automation_received" ? "+" : item.kind === "execution_failed" ? "" : "−";
  const who =
    item.counterpartyHandle ??
    (item.counterparty ? shortAddress(item.counterparty) : item.ruleId ? `Automation #${item.ruleId}` : "");
  return (
    <div className="px-5 py-4">
      <div className="flex items-center gap-3">
        <div className={cx("grid size-10 shrink-0 place-items-center rounded-2xl", meta.tone)}>{meta.icon}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium">{meta.label}</p>
            {item.ruleId && (
              <Link href={`/automations/${item.ruleId}`} className="shrink-0">
                <Badge>#{item.ruleId}</Badge>
              </Link>
            )}
          </div>
          <p className="truncate text-xs text-muted">
            {who && <HandleLabel value={who} />} {item.memo && <>· “{item.memo}”</>} {item.reason && <>· {item.reason}</>}
          </p>
        </div>
        <div className="text-right">
          {item.amount && (
            <p className={cx("tabular text-sm font-semibold", sign === "+" && "text-positive")}>
              {sign}
              {formatUsdc(item.amount)} <span className="text-xs font-normal text-muted">USDC</span>
            </p>
          )}
          <p className="text-xs text-muted">{timeAgo(item.timestamp)}</p>
        </div>
      </div>
      {item.legs.length > 0 && item.kind === "split_executed" && (
        <div className="ml-[52px] mt-2 flex flex-wrap gap-1.5">
          {item.legs.map((l, i) => (
            <a key={i} href={addressUrl(l.recipient)} target="_blank" rel="noreferrer" className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] text-accent-strong hover:text-ink">
              {formatUsdc(l.amount)} → {shortAddress(l.recipient)}
            </a>
          ))}
        </div>
      )}
      <div className="ml-[52px] mt-2">
        {showPipeline && (item.kind === "split_executed" || item.kind === "scheduled_executed" || item.kind === "execution_failed") ? (
          <ReactivePipeline originTx={item.originTxHash} callbackTx={item.txHash} compact />
        ) : (
          <TxLink hash={item.txHash} />
        )}
      </div>
    </div>
  );
}
