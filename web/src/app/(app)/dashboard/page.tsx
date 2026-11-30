"use client";

import Link from "next/link";
import { useAccount } from "wagmi";
import { ArrowRight, Send, Sparkles, Workflow, Activity as ActivityIcon } from "lucide-react";
import { useActivity, useRules, useUsdc } from "@/hooks/use-chain-data";
import { useSession } from "@/hooks/use-session";
import { formatUsdc } from "@/lib/handles";
import { RuleCard, useLegNames } from "@/components/automations";
import { ActivityRow } from "@/components/common";
import { Button, Card, CardHeader, Empty, Skeleton } from "@/components/ui";
import { ConnectOptions } from "@/components/wallet";
import { IdentitySection } from "@/components/identity";
import { config } from "@/lib/config";

export default function Dashboard() {
  const { isConnected } = useAccount();
  const { me, signedIn } = useSession();
  const { balance, isLoading: balLoading } = useUsdc();
  const { rules, isLoading: rulesLoading } = useRules();
  const activity = useActivity();
  const name = useLegNames(rules);
  const active = rules.filter((r) => r.status === 1);
  const executedTotal = rules.reduce((a, r) => a + r.totalExecuted, 0n);
  const runs = rules.reduce((a, r) => a + r.executions, 0);
  const failures = (activity.data ?? []).filter((a) => a.kind === "execution_failed").length;

  if (!isConnected) {
    return (
      <Card className="mx-auto max-w-md p-6">
        <h1 className="text-lg font-semibold tracking-tight">Welcome to HandlePay</h1>
        <p className="mb-5 mt-1 text-sm text-muted">Connect a wallet on {config.networkName} to get started.</p>
        <ConnectOptions />
      </Card>
    );
  }

  const greetingName = me?.identities?.[0] ? `@${me.identities[0].normalized_handle}` : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] md:text-[32px]">{greetingName ? `Hi, ${greetingName}` : "Home"}</h1>
        <p className="mt-1 text-[15px] text-muted">Your money, your handles, your automations.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
        <Card className="relative overflow-hidden border-white bg-gradient-to-br from-[#f1f0ff] via-[#e4e1ff] to-[#cfcaff] p-6">
          <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-white/50 blur-2xl" />
          <p className="relative text-sm font-medium text-ink-2">Available balance</p>
          {balLoading ? (
            <Skeleton className="mt-3 h-10 w-48 bg-white/60" />
          ) : (
            <p className="tabular relative mt-2 text-[44px] font-semibold leading-none tracking-[-0.03em]">
              {balance !== undefined ? formatUsdc(balance) : "—"} <span className="text-lg font-medium text-muted">USDC</span>
            </p>
          )}
          <p className="relative mt-2 text-xs text-muted">Read live from the USDC contract on {config.networkName}</p>
          <div className="relative mt-7 flex flex-wrap gap-2">
            <Link href="/send" className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-white hover:bg-ink-2">
              <Send className="size-4" /> Send
            </Link>
            <Link href="/assistant" className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-sm font-medium text-ink shadow-[var(--shadow-card)] hover:bg-white/90">
              <Sparkles className="size-4" /> Ask the assistant
            </Link>
          </div>
        </Card>
        <Card className="p-6">
          <p className="text-sm font-medium text-ink-2">Automation performance</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Metric k="Active rules" v={rulesLoading ? "…" : String(active.length)} />
            <Metric k="Runs via Reactive" v={rulesLoading ? "…" : String(runs)} />
            <Metric k="USDC automated" v={rulesLoading ? "…" : formatUsdc(executedTotal)} />
            <Metric k="Failed runs" v={activity.isLoading ? "…" : String(failures)} />
          </div>
          <Link href="/automations" className="mt-5 inline-flex items-center gap-1 text-sm font-medium hover:underline">
            Manage automations <ArrowRight className="size-4" />
          </Link>
        </Card>
      </div>

      {signedIn && (me?.identities?.length ?? 0) === 0 && (
        <IdentitySection platform="farcaster" title="Get paid by your handle" description="Link Farcaster (or Telegram in Settings) so people can pay @you instead of a 0x address." />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold tracking-tight">Active automations</h2>
            <Button size="sm" variant="ghost" href="/automations/new">
              New
            </Button>
          </div>
          {rulesLoading ? (
            <Skeleton className="h-36" />
          ) : active.length === 0 ? (
            <Card>
              <Empty icon={<Workflow className="size-5" />} title="No active automations" body='Ask: "Whenever I receive 100 USDC, send 20 USDC to @alice and keep the rest."' action={<Button size="sm" href="/assistant">Open assistant</Button>} />
            </Card>
          ) : (
            <div className="space-y-3">
              {active.slice(0, 3).map((r) => (
                <RuleCard key={r.id.toString()} r={r} name={name} />
              ))}
            </div>
          )}
        </section>
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold tracking-tight">Recent activity</h2>
            <Button size="sm" variant="ghost" href="/activity">
              All
            </Button>
          </div>
          <Card>
            {activity.isLoading ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : activity.error ? (
              <p className="p-5 text-sm text-danger">{(activity.error as Error).message}</p>
            ) : !activity.data?.length ? (
              <Empty icon={<ActivityIcon className="size-5" />} title="No activity yet" body="Payments and automation runs appear here once they're on-chain." />
            ) : (
              <div className="divide-y divide-line">
                {activity.data.slice(0, 5).map((a) => (
                  <ActivityRow key={a.id} item={a} showPipeline={false} />
                ))}
              </div>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-2xl bg-canvas px-3.5 py-3">
      <p className="tabular text-2xl font-semibold tracking-tight">{v}</p>
      <p className="text-xs text-muted">{k}</p>
    </div>
  );
}
