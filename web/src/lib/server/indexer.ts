import "server-only";
import { getAbiItem, type Address, type Log } from "viem";
import { handlePayAutomationAbi, handlePayRouterAbi, handleRegistryAbi } from "../abi";
import { config, PLATFORM_NAME } from "../config";
import { publicClient, requireDeployed } from "./chain";
import { ZERO_BYTES32 } from "../actions";

/**
 * Builds a user's activity feed directly from on-chain logs (the source of truth).
 * No records are synthesized: every item corresponds to a real event with a real tx hash.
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

const ev = {
  paymentSent: getAbiItem({ abi: handlePayRouterAbi, name: "PaymentSent" }),
  splitExecuted: getAbiItem({ abi: handlePayAutomationAbi, name: "SplitExecuted" }),
  scheduledExecuted: getAbiItem({ abi: handlePayAutomationAbi, name: "ScheduledExecuted" }),
  executionFailed: getAbiItem({ abi: handlePayAutomationAbi, name: "ExecutionFailed" }),
  legPaid: getAbiItem({ abi: handlePayAutomationAbi, name: "LegPaid" }),
};

const CHUNK = BigInt(process.env.LOG_CHUNK_BLOCKS ?? "40000");

async function logsChunked<T>(fetcher: (from: bigint, to: bigint) => Promise<T[]>): Promise<T[]> {
  const latest = await publicClient.getBlockNumber();
  const out: T[] = [];
  for (let from = config.deployBlock; from <= latest; from += CHUNK) {
    const to = from + CHUNK - 1n > latest ? latest : from + CHUNK - 1n;
    out.push(...(await fetcher(from, to)));
  }
  return out;
}

const cache = new Map<string, { at: number; items: ActivityItem[] }>();

export async function getActivity(wallet: Address): Promise<ActivityItem[]> {
  const key = wallet.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10_000) return hit.items;

  const { router, automation, registry } = requireDeployed();
  const ruleIds = await publicClient.readContract({ address: automation, abi: handlePayAutomationAbi, functionName: "getOwnerRules", args: [wallet] });

  const [sent, received, splits, scheduled, failed, legsToMe, legsOfMine] = await Promise.all([
    logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: router, event: ev.paymentSent, args: { from: wallet }, fromBlock, toBlock })),
    logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: router, event: ev.paymentSent, args: { to: wallet }, fromBlock, toBlock })),
    logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: automation, event: ev.splitExecuted, args: { owner: wallet }, fromBlock, toBlock })),
    logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: automation, event: ev.scheduledExecuted, args: { owner: wallet }, fromBlock, toBlock })),
    ruleIds.length
      ? logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: automation, event: ev.executionFailed, args: { ruleId: [...ruleIds] }, fromBlock, toBlock }))
      : Promise.resolve([]),
    logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: automation, event: ev.legPaid, args: { recipient: wallet }, fromBlock, toBlock })),
    ruleIds.length
      ? logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: automation, event: ev.legPaid, args: { ruleId: [...ruleIds] }, fromBlock, toBlock }))
      : Promise.resolve([]),
  ]);

  // Origin payment tx for each split (paymentId → PaymentSent tx).
  const paymentIds = [...new Set(splits.map((l) => l.args.paymentId!).concat(failed.map((l) => l.args.paymentId!).filter((p) => p > 0n)))];
  const originLogs = paymentIds.length
    ? await logsChunked((fromBlock, toBlock) => publicClient.getLogs({ address: router, event: ev.paymentSent, args: { paymentId: paymentIds }, fromBlock, toBlock }))
    : [];
  const originTx = new Map(originLogs.map((l) => [l.args.paymentId!.toString(), l.transactionHash!]));

  const legsByTx = new Map<string, { recipient: Address; amount: string }[]>();
  for (const l of legsOfMine) {
    const arr = legsByTx.get(l.transactionHash!) ?? [];
    arr.push({ recipient: l.args.recipient!, amount: l.args.amount!.toString() });
    legsByTx.set(l.transactionHash!, arr);
  }

  const items: ActivityItem[] = [];
  const base = (l: Log) => ({
    id: `${l.transactionHash}-${l.logIndex}`,
    txHash: l.transactionHash!,
    blockNumber: l.blockNumber!.toString(),
    timestamp: null,
    counterpartyHandle: null,
    ruleId: null,
    paymentId: null,
    originTxHash: null,
    memo: null,
    reason: null,
    legs: [],
  });
  for (const l of sent)
    items.push({ ...base(l), kind: "payment_sent", amount: l.args.amount!.toString(), counterparty: l.args.to!, paymentId: l.args.paymentId!.toString(), memo: l.args.memo || null, counterpartyHandle: l.args.identityId !== ZERO_BYTES32 ? l.args.identityId! : null });
  for (const l of received)
    items.push({ ...base(l), kind: "payment_received", amount: l.args.amount!.toString(), counterparty: l.args.from!, paymentId: l.args.paymentId!.toString(), memo: l.args.memo || null });
  for (const l of splits)
    items.push({ ...base(l), kind: "split_executed", amount: l.args.total!.toString(), counterparty: null, ruleId: l.args.ruleId!.toString(), paymentId: l.args.paymentId!.toString(), originTxHash: originTx.get(l.args.paymentId!.toString()) ?? null, legs: legsByTx.get(l.transactionHash!) ?? [] });
  for (const l of scheduled)
    items.push({ ...base(l), kind: "scheduled_executed", amount: l.args.amount!.toString(), counterparty: legsByTx.get(l.transactionHash!)?.find(() => true)?.recipient ?? null, ruleId: l.args.ruleId!.toString(), legs: legsByTx.get(l.transactionHash!) ?? [] });
  for (const l of failed)
    items.push({ ...base(l), kind: "execution_failed", amount: null, counterparty: null, ruleId: l.args.ruleId!.toString(), paymentId: l.args.paymentId ? l.args.paymentId.toString() : null, originTxHash: l.args.paymentId ? originTx.get(l.args.paymentId.toString()) ?? null : null, reason: l.args.reason ?? null });
  for (const l of legsToMe)
    items.push({ ...base(l), kind: "automation_received", amount: l.args.amount!.toString(), counterparty: null, ruleId: l.args.ruleId!.toString() });

  // Timestamps (bounded number of distinct blocks).
  const blocks = [...new Set(items.map((i) => i.blockNumber))].slice(-200);
  const ts = new Map<string, number>();
  await Promise.all(
    blocks.map(async (b) => {
      const blk = await publicClient.getBlock({ blockNumber: BigInt(b) });
      ts.set(b, Number(blk.timestamp));
    }),
  );

  // Replace identityIds with handles from the registry.
  const ids = [...new Set(items.map((i) => i.counterpartyHandle).filter(Boolean))] as `0x${string}`[];
  const handles = new Map<string, string>();
  await Promise.all(
    ids.map(async (id) => {
      const idn = await publicClient.readContract({ address: registry, abi: handleRegistryAbi, functionName: "getIdentity", args: [id] });
      if (idn.handle) handles.set(id, `${PLATFORM_NAME[idn.platform]}:@${idn.handle}`);
    }),
  );

  for (const i of items) {
    i.timestamp = ts.get(i.blockNumber) ?? null;
    if (i.counterpartyHandle) i.counterpartyHandle = handles.get(i.counterpartyHandle) ?? null;
  }
  items.sort((a, b) => Number(BigInt(b.blockNumber) - BigInt(a.blockNumber)));
  cache.set(key, { at: Date.now(), items });
  return items;
}
