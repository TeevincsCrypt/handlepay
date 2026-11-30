"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { Activity as ActivityIcon, RefreshCw } from "lucide-react";
import { useActivity } from "@/hooks/use-chain-data";
import { ActivityRow } from "@/components/common";
import { Button, Card, Empty, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { ConnectOptions } from "@/components/wallet";
import type { ActivityItem } from "@/lib/server/indexer";
import { config } from "@/lib/config";

type Filter = "all" | "payments" | "automations";
const isAutomation = (k: ActivityItem["kind"]) => k === "split_executed" || k === "scheduled_executed" || k === "execution_failed" || k === "automation_received";

export default function ActivityPage() {
  const { isConnected } = useAccount();
  const q = useActivity();
  const [filter, setFilter] = useState<Filter>("all");
  const items = (q.data ?? []).filter((i) => filter === "all" || (filter === "automations" ? isAutomation(i.kind) : !isAutomation(i.kind)));

  return (
    <div>
      <PageHeader
        title="Activity"
        subtitle={`Every payment and automation run, read from on-chain events on ${config.networkName}.`}
        action={
          <Button variant="secondary" size="sm" onClick={() => q.refetch()} loading={q.isFetching}>
            <RefreshCw className="size-4" /> Refresh
          </Button>
        }
      />
      <Segmented
        className="mb-4"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "All" },
          { value: "payments", label: "Payments" },
          { value: "automations", label: "Automation runs" },
        ]}
      />
      <Card>
        {!isConnected ? (
          <div className="mx-auto max-w-sm p-6">
            <p className="mb-3 text-sm text-muted">Connect your wallet to see its activity.</p>
            <ConnectOptions />
          </div>
        ) : q.isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : q.error ? (
          <p className="p-5 text-sm text-danger">Couldn&apos;t load activity: {(q.error as Error).message}</p>
        ) : items.length === 0 ? (
          <Empty icon={<ActivityIcon className="size-5" />} title="Nothing here yet" body="Send a payment or create an automation — every confirmed transaction shows up here with its hash." />
        ) : (
          <div className="divide-y divide-line">
            {items.map((i) => (
              <ActivityRow key={i.id} item={i} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
