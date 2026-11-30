"use client";

import { useState } from "react";
import { Plus, Sparkles, Workflow } from "lucide-react";
import { useAccount } from "wagmi";
import { useRules } from "@/hooks/use-chain-data";
import { RuleCard, ruleCategory, useLegNames } from "@/components/automations";
import { Button, Card, Empty, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { ConnectOptions } from "@/components/wallet";
import { config } from "@/lib/config";

type Tab = "all" | "split" | "event" | "recurring";

export default function AutomationsPage() {
  const { isConnected } = useAccount();
  const { rules, isLoading, error } = useRules();
  const name = useLegNames(rules);
  const [tab, setTab] = useState<Tab>("all");
  const [showEnded, setShowEnded] = useState(false);
  const visible = rules.filter((r) => (tab === "all" || ruleCategory(r) === tab) && (showEnded || r.status !== 3));

  return (
    <div>
      <PageHeader
        title="Automations"
        subtitle="Rules you set once. Reactive Network executes them on-chain."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" href="/assistant">
              <Sparkles className="size-4" /> Ask AI
            </Button>
            <Button href="/automations/new">
              <Plus className="size-4" /> New
            </Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "all", label: "All" },
            { value: "split", label: "Automatic splits" },
            { value: "event", label: "Event-triggered" },
            { value: "recurring", label: "Scheduled & recurring" },
          ]}
          className="max-w-full overflow-x-auto"
        />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showEnded} onChange={(e) => setShowEnded(e.target.checked)} className="accent-ink" /> Show ended
        </label>
      </div>

      {!isConnected ? (
        <Card className="mx-auto max-w-md p-6">
          <p className="font-medium">Connect your wallet to see your automations</p>
          <p className="mb-4 mt-1 text-sm text-muted">Automations are stored on-chain in HandlePayAutomation, owned by your wallet.</p>
          <ConnectOptions />
        </Card>
      ) : isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : error ? (
        <Card className="p-5 text-sm text-danger">Couldn&apos;t read automations from {config.networkName}: {error.message}</Card>
      ) : visible.length === 0 ? (
        <Card>
          <Empty
            icon={<Workflow className="size-5" />}
            title={rules.length ? "Nothing in this category" : "No automations yet"}
            body='Try: "Whenever I receive 100 USDC, send 20 USDC to @alice" or "Split every payment 70/20/10".'
            action={
              <div className="flex gap-2">
                <Button href="/assistant" variant="secondary">
                  <Sparkles className="size-4" /> Ask the assistant
                </Button>
                <Button href="/automations/new">Create manually</Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <RuleCard key={r.id.toString()} r={r} name={name} />
          ))}
        </div>
      )}
    </div>
  );
}
