"use client";

import { useAccount, useReadContract, useReadContracts } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { config } from "@/lib/config";
import { erc20Abi, handlePayAutomationAbi } from "@/lib/abi";
import { api } from "@/lib/api";
import type { ActivityItem } from "@/lib/server/indexer";

export function useUsdc() {
  const { address } = useAccount();
  const q = { enabled: Boolean(address), refetchInterval: 15_000 };
  const bal = useReadContract({ address: config.usdc, abi: erc20Abi, functionName: "balanceOf", args: [address!], query: q });
  const ra = useReadContract({ address: config.usdc, abi: erc20Abi, functionName: "allowance", args: [address!, config.router!], query: { ...q, enabled: q.enabled && Boolean(config.router) } });
  const aa = useReadContract({ address: config.usdc, abi: erc20Abi, functionName: "allowance", args: [address!, config.automation!], query: { ...q, enabled: q.enabled && Boolean(config.automation) } });
  return {
    balance: bal.data,
    routerAllowance: ra.data,
    automationAllowance: aa.data,
    isLoading: bal.isLoading,
    error: bal.error,
    refetch: async () => {
      await Promise.all([bal.refetch(), ra.refetch(), aa.refetch()]);
    },
  };
}

export type RuleView = {
  id: bigint;
  owner: `0x${string}`;
  kind: number; // 1 split, 2 scheduled
  status: number; // 1 active, 2 paused, 3 cancelled
  token: `0x${string}`;
  minTrigger: bigint;
  maxPerExecution: bigint;
  maxTotal: bigint;
  totalExecuted: bigint;
  executions: number;
  maxExecutions: number;
  interval: bigint;
  nextExecution: bigint;
  lastExecuted: bigint;
  createdAt: bigint;
  name: string;
  legs: { recipient: `0x${string}`; bps: number; fixedAmount: bigint; identityId: `0x${string}` }[];
};

/** All automation rules owned by the connected wallet, read straight from HandlePayAutomation. */
export function useRules() {
  const { address } = useAccount();
  const automation = config.automation;
  const ids = useReadContract({
    address: automation,
    abi: handlePayAutomationAbi,
    functionName: "getOwnerRules",
    args: [address!],
    query: { enabled: Boolean(address && automation), refetchInterval: 20_000 },
  });
  const list = (ids.data ?? []) as readonly bigint[];
  const details = useReadContracts({
    contracts: list.flatMap((id) => [
      { address: automation!, abi: handlePayAutomationAbi, functionName: "getRule", args: [id] } as const,
      { address: automation!, abi: handlePayAutomationAbi, functionName: "getLegs", args: [id] } as const,
    ]),
    query: { enabled: list.length > 0, refetchInterval: 20_000 },
  });
  const rules: RuleView[] = [];
  list.forEach((id, i) => {
    const r = details.data?.[i * 2];
    const l = details.data?.[i * 2 + 1];
    if (r?.status !== "success" || l?.status !== "success") return;
    const rule = r.result as Omit<RuleView, "id" | "legs">;
    rules.push({ ...rule, id, kind: Number(rule.kind), status: Number(rule.status), legs: l.result as RuleView["legs"] });
  });
  rules.sort((a, b) => Number(b.id - a.id));
  return {
    rules,
    isLoading: ids.isLoading || details.isLoading,
    error: ids.error ?? details.error,
    refetch: async () => {
      await ids.refetch();
      await details.refetch();
    },
  };
}

export function useActivity() {
  const { address } = useAccount();
  return useQuery({
    queryKey: ["activity", address],
    queryFn: () => api<{ items: ActivityItem[] }>(`/api/activity?address=${address}`).then((r) => r.items),
    enabled: Boolean(address && config.router),
    refetchInterval: 20_000,
  });
}

export function useStatus() {
  return useQuery({
    queryKey: ["status"],
    queryFn: () =>
      api<{
        integrations: { ai: boolean; attester: boolean; neynar: boolean; telegram: boolean; database: string; session: boolean };
        contractsDeployed: boolean;
      }>("/api/status"),
    staleTime: 60_000,
  });
}
