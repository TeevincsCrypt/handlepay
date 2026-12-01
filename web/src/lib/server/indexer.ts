import "server-only";
import { decodeEventLog, type Address, type Log } from "viem";
import { handlePayAutomationAbi, handlePayRouterAbi, handleRegistryAbi } from "../abi";
import { config, PLATFORM_NAME } from "../config";
import { publicClient, requireDeployed } from "./chain";
import { ZERO_BYTES32 } from "../actions";

/**
 * Builds a user's activity feed directly from on-chain logs (the source of truth).
 * No records are synthesized: every item corresponds to a real event with a real tx hash.
 *
 * RPC-friendly design (public RPCs rate-limit aggressively):
 *  - one log query per contract per block range (no per-user topic queries), filtered in memory;
 *  - a process-wide incremental cache: after the first scan only new blocks are fetched;
 *  - requests run sequentially, and concurrent callers share one in-flight sync;
 *  - block timestamps are cached forever.
 */

export type ActivityItem = {
  id: string;
  kind: "payment_sent" | "payment_received" | "split_executed" | "scheduled_executed" | "execution_failed" | "automation_received";
  txHash: `0x${string}`;
  blockNumber: string;
  timestamp: number | null;
  amount: string | null; // base units
  counterparty: Address | null;
  counterpartyHandle: string | null;
  ruleId: string | null;
  paymentId: string | null;
  originTxHash: `0x${string}` | null; // the PaymentSent that triggered a split
  memo: string | null;
  reason: string | null;
  legs: { recipient: Address; amount: string }[];
};

type Decoded = { log: Log; name: string; args: Record<string, unknown> };

const CHUNK = BigInt(process.env.LOG_CHUNK_BLOCKS ?? "10000");
const TTL_MS = 12_000;

type Cache = { scannedTo: bigint; router: Decoded[]; automation: Decoded[]; at: number };
let cache: Cache | null = null;
let inflight: Promise<Cache> | null = null;
const blockTime = new Map<string, number>();
const handleOf = new Map<string, string | null>();

function decode(abi: typeof handlePayRouterAbi | typeof handlePayAutomationAbi, logs: Log[]): Decoded[] {
  const out: Decoded[] = [];
  for (const log of logs) {
    try {
      const d = decodeEventLog({ abi, data: log.data, topics: log.topics });
      out.push({ log, name: d.eventName as string, args: (d.args ?? {}) as Record<string, unknown> });
    } catch {
      /* not one of ours */
    }
  }
  return out;
}

async function sync(): Promise<Cache> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache;
  if (inflight) return inflight;
  inflight = (async () => {
    const { router, automation } = requireDeployed();
    const latest = await publicClient.getBlockNumber();
    const start = cache ? cache.scannedTo + 1n : config.deployBlock;
    const r: Decoded[] = [];
    const a: Decoded[] = [];
    for (let from = start; from <= latest; from += CHUNK) {
      const to = from + CHUNK - 1n > latest ? latest : from + CHUNK - 1n;
      r.push(...decode(handlePayRouterAbi, await publicClient.getLogs({ address: router, fromBlock: from, toBlock: to })));
      a.push(...decode(handlePayAutomationAbi, await publicClient.getLogs({ address: automation, fromBlock: from, toBlock: to })));
    }
    cache = {
      scannedTo: latest,
      router: (cache?.router ?? []).concat(r),
      automation: (cache?.automation ?? []).concat(a),
      at: Date.now(),
    };
    return cache;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function timestamps(blocks: string[]) {
  for (const b of blocks) {
    if (blockTime.has(b)) continue;
    const blk = await publicClient.getBlock({ blockNumber: BigInt(b) });
    blockTime.set(b, Number(blk.timestamp));
  }
}

async function handles(ids: `0x${string}`[]) {
  const { registry } = requireDeployed();
  for (const id of ids) {
    if (handleOf.has(id)) continue;
    const idn = await publicClient.readContract({ address: registry, abi: handleRegistryAbi, functionName: "getIdentity", args: [id] });
    handleOf.set(id, idn.handle ? `${PLATFORM_NAME[idn.platform]}:@${idn.handle}` : null);
  }
}

const eq = (a: unknown, b: string) => typeof a === "string" && a.toLowerCase() === b;

export async function getActivity(wallet: Address): Promise<ActivityItem[]> {
  const me = wallet.toLowerCase();
  const { router: routerLogs, automation: autoLogs } = await sync();

  // My rules: from RuleCreated events (owner indexed).
  const myRules = new Set(
    autoLogs.filter((d) => d.name === "RuleCreated" && eq(d.args.owner, me)).map((d) => String(d.args.ruleId)),
  );
  const paymentTx = new Map(
    routerLogs.filter((d) => d.name === "PaymentSent").map((d) => [String(d.args.paymentId), d.log.transactionHash!]),
  );
  const legsByTx = new Map<string, { recipient: Address; amount: string }[]>();
  for (const d of autoLogs) {
    if (d.name !== "LegPaid" || !myRules.has(String(d.args.ruleId))) continue;
    const arr = legsByTx.get(d.log.transactionHash!) ?? [];
    arr.push({ recipient: d.args.recipient as Address, amount: String(d.args.amount) });
    legsByTx.set(d.log.transactionHash!, arr);
  }

  const base = (l: Log) => ({
    id: `${l.transactionHash}-${l.logIndex}`,
    txHash: l.transactionHash!,
    blockNumber: l.blockNumber!.toString(),
    timestamp: null,
    counterpartyHandle: null as string | null,
    ruleId: null as string | null,
    paymentId: null as string | null,
    originTxHash: null as `0x${string}` | null,
    memo: null as string | null,
    reason: null as string | null,
    legs: [] as { recipient: Address; amount: string }[],
  });

  const items: ActivityItem[] = [];
  for (const d of routerLogs) {
    if (d.name !== "PaymentSent") continue;
    const a = d.args;
    if (eq(a.from, me)) {
      items.push({
        ...base(d.log),
        kind: "payment_sent",
        amount: String(a.amount),
        counterparty: a.to as Address,
        paymentId: String(a.paymentId),
        memo: (a.memo as string) || null,
        counterpartyHandle: a.identityId !== ZERO_BYTES32 ? (a.identityId as string) : null,
      });
    }
    if (eq(a.to, me)) {
      items.push({ ...base(d.log), kind: "payment_received", amount: String(a.amount), counterparty: a.from as Address, paymentId: String(a.paymentId), memo: (a.memo as string) || null });
    }
  }
  for (const d of autoLogs) {
    const a = d.args;
    if (d.name === "SplitExecuted" && eq(a.owner, me)) {
      items.push({
        ...base(d.log),
        kind: "split_executed",
        amount: String(a.total),
        counterparty: null,
        ruleId: String(a.ruleId),
        paymentId: String(a.paymentId),
        originTxHash: paymentTx.get(String(a.paymentId)) ?? null,
        legs: legsByTx.get(d.log.transactionHash!) ?? [],
      });
    } else if (d.name === "ScheduledExecuted" && eq(a.owner, me)) {
      const legs = legsByTx.get(d.log.transactionHash!) ?? [];
      items.push({ ...base(d.log), kind: "scheduled_executed", amount: String(a.amount), counterparty: legs[0]?.recipient ?? null, ruleId: String(a.ruleId), legs });
    } else if (d.name === "ExecutionFailed" && myRules.has(String(a.ruleId))) {
      const pid = a.paymentId ? String(a.paymentId) : null;
      items.push({
        ...base(d.log),
        kind: "execution_failed",
        amount: null,
        counterparty: null,
        ruleId: String(a.ruleId),
        paymentId: pid && pid !== "0" ? pid : null,
        originTxHash: pid && pid !== "0" ? paymentTx.get(pid) ?? null : null,
        reason: (a.reason as string) ?? null,
      });
    } else if (d.name === "LegPaid" && eq(a.recipient, me)) {
      items.push({ ...base(d.log), kind: "automation_received", amount: String(a.amount), counterparty: null, ruleId: String(a.ruleId) });
    }
  }

  items.sort((x, y) => Number(BigInt(y.blockNumber) - BigInt(x.blockNumber)));
  const recent = items.slice(0, 100);

  // Enrich (cached, sequential): block timestamps and handles of identities paid.
  await timestamps([...new Set(recent.map((i) => i.blockNumber))]).catch(() => {});
  await handles([...new Set(recent.map((i) => i.counterpartyHandle).filter(Boolean))] as `0x${string}`[]).catch(() => {});
  for (const i of recent) {
    i.timestamp = blockTime.get(i.blockNumber) ?? null;
    if (i.counterpartyHandle) i.counterpartyHandle = handleOf.get(i.counterpartyHandle) ?? null;
  }
  return recent;
}
