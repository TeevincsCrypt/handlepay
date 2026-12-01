import "server-only";
import { getAddress, isAddress, type Address } from "viem";
import type { Instruction } from "./ai";
import type { ProposedAction, ResolvedRecipient, SplitLeg } from "../actions";
import { ZERO_BYTES32 } from "../actions";
import { identityId, normalizeHandle, shortAddress, toUnits, fromUnits, formatUsdc } from "../handles";
import { resolveHandleOnChain, ownerRules, usdcBalance, platformCapUsdc } from "./chain";
import { db } from "./db";
import type { Platform } from "../config";

/**
 * Deterministic validation layer between the model and the wallet. It resolves every
 * recipient against the on-chain registry or the user's saved wallets, checks amounts and
 * percentages, applies explicit safety caps, and mirrors the contract's own constraints so the
 * user sees errors before signing. The contracts enforce all of this again.
 */

const MAX_SINGLE_PAYMENT = 10_000; // USDC, UX guard (contract caps are per-rule)
const DEFAULT_SPLIT_PER_EXECUTION = 1_000;
const DEFAULT_SCHEDULE_EXECUTIONS = 12;
const MIN_INTERVAL = 60;

type Ctx = { wallet: Address; errors: string[] };

function amountOk(raw: string | null | undefined, label: string, ctx: Ctx, max = MAX_SINGLE_PAYMENT): string | null {
  if (!raw) return (ctx.errors.push(`${label} is missing.`), null);
  const s = raw.replace(/[, ]/g, "").replace(/usdc$/i, "").replace(/^\$/, "");
  if (!/^\d+(\.\d{1,6})?$/.test(s)) return (ctx.errors.push(`${label} "${raw}" is not a valid USDC amount.`), null);
  const n = Number(s);
  if (n <= 0) return (ctx.errors.push(`${label} must be greater than zero.`), null);
  if (n > max) return (ctx.errors.push(`${label} exceeds the ${max.toLocaleString()} USDC safety limit.`), null);
  return s;
}

async function resolve(r: { type: string; value: string }, ctx: Ctx): Promise<ResolvedRecipient | null> {
  if (r.type === "address") {
    if (!isAddress(r.value)) return (ctx.errors.push(`"${r.value}" is not a valid wallet address.`), null);
    const a = getAddress(r.value);
    return { display: shortAddress(a), address: a, identityId: ZERO_BYTES32, platform: null, handle: null, source: "address" };
  }
  if (r.type === "saved_wallet") {
    const label = r.value.trim().toLowerCase();
    const saved = (await db().listSavedWallets(ctx.wallet)).find((s) => s.label === label);
    if (!saved) {
      ctx.errors.push(`You don't have a saved wallet called "${label}". Add it in Settings → Wallets, then try again.`);
      return null;
    }
    const a = getAddress(saved.address);
    return { display: label, address: a, identityId: ZERO_BYTES32, platform: null, handle: null, source: "saved_wallet" };
  }
  const handle = normalizeHandle(r.value);
  if (!handle) return (ctx.errors.push(`"${r.value}" is not a valid handle.`), null);
  const platforms: Platform[] = r.type === "farcaster" ? ["farcaster"] : r.type === "telegram" ? ["telegram"] : ["farcaster", "telegram"];
  const found: { platform: Platform; wallet: Address }[] = [];
  for (const p of platforms) {
    const w = await resolveHandleOnChain(p, handle);
    if (w) found.push({ platform: p, wallet: w });
  }
  if (found.length === 0) {
    const where = platforms.length === 1 ? `${platforms[0]}:@${handle}` : `@${handle} on Farcaster or Telegram`;
    ctx.errors.push(`${where} hasn't registered a verified wallet on HandlePay yet.`);
    return null;
  }
  if (found.length > 1 && found[0].wallet !== found[1].wallet) {
    ctx.errors.push(`@${handle} exists on both Farcaster and Telegram with different wallets. Say "farcaster:@${handle}" or "telegram:@${handle}".`);
    return null;
  }
  const { platform, wallet } = found[0];
  return { display: `${platform}:@${handle}`, address: wallet, identityId: identityId(platform, handle), platform, handle, source: "registry" };
}

function nextOccurrence(weekday: string | null, dayOfMonth: number | null, timeUtc: string | null, nowSec: number): number {
  const now = new Date(nowSec * 1000);
  const [hh, mm] = timeUtc && /^\d{1,2}:\d{2}$/.test(timeUtc) ? timeUtc.split(":").map(Number) : [now.getUTCHours(), now.getUTCMinutes() + 2];
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hh, mm));
  if (weekday) {
    const target = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].indexOf(weekday);
    while (d.getUTCDay() !== target || d.getTime() <= now.getTime()) d.setUTCDate(d.getUTCDate() + 1);
  } else if (dayOfMonth && dayOfMonth >= 1 && dayOfMonth <= 28) {
    d.setUTCDate(dayOfMonth);
    if (d.getTime() <= now.getTime()) d.setUTCMonth(d.getUTCMonth() + 1);
  } else if (d.getTime() <= now.getTime()) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return Math.floor(d.getTime() / 1000);
}

export async function planFromInstruction(ins: Instruction, wallet: Address): Promise<{ action: ProposedAction | null; errors: string[] }> {
  const ctx: Ctx = { wallet, errors: [] };
  if (ins.clarification_question) return { action: null, errors: [] };
  if (ins.token === "OTHER") return { action: null, errors: ["HandlePay currently supports USDC only."] };

  switch (ins.action) {
    case "send_payment": {
      if (!ins.payment) return { action: null, errors: ["The payment details are incomplete."] };
      const amount = amountOk(ins.payment.amount, "Amount", ctx);
      const recipient = await resolve(ins.payment.recipient, ctx);
      if (recipient && recipient.address === wallet) ctx.errors.push("You can't pay yourself.");
      if (amount) {
        const bal = await usdcBalance(wallet);
        if (bal < toUnits(amount)) ctx.errors.push(`Your wallet holds ${formatUsdc(bal)} USDC — not enough to send ${amount} USDC.`);
      }
      if (!amount || !recipient || ctx.errors.length) return { action: null, errors: ctx.errors };
      return { action: { type: "payment", recipient, amount, note: (ins.payment.note ?? "").slice(0, 140) }, errors: [] };
    }

    case "split_incoming": {
      const s = ins.split;
      if (!s || s.legs.length === 0) return { action: null, errors: ["Tell me where incoming payments should go."] };
      if (s.legs.length > 5) return { action: null, errors: ["A split can have at most 5 recipients."] };
      const legs: SplitLeg[] = [];
      let kept = 0;
      let percentTotal = 0;
      let fixedTotal = 0;
      for (const l of s.legs) {
        const hasPct = l.percent !== null && l.percent !== undefined;
        const hasFixed = Boolean(l.fixed_amount);
        if (hasPct === hasFixed) {
          ctx.errors.push("Each split recipient needs either a percentage or a fixed amount.");
          continue;
        }
        const r = await resolve(l.recipient, ctx);
        if (!r) continue;
        if (hasPct) {
          const pct = Number(l.percent);
          if (!(pct > 0 && pct <= 100) || Math.round(pct * 100) !== pct * 100) {
            ctx.errors.push(`${l.percent}% is not a valid share (use up to two decimals).`);
            continue;
          }
          percentTotal += pct;
          if (r.address === wallet) {
            kept += pct; // "70% to my spending wallet" when that's this wallet = keep it
            continue;
          }
          legs.push({ recipient: r, percent: pct, fixedAmount: null });
        } else {
          const amt = amountOk(l.fixed_amount, "Split amount", ctx);
          if (!amt) continue;
          if (r.address === wallet) continue;
          fixedTotal += Number(amt);
          legs.push({ recipient: r, percent: null, fixedAmount: amt });
        }
      }
      if (percentTotal > 100) ctx.errors.push(`The percentages add up to ${percentTotal}% — the total can't exceed 100%.`);
      const minTrigger = s.trigger_min_amount ? amountOk(s.trigger_min_amount, "Trigger amount", ctx, 1_000_000) : fixedTotal > 0 ? String(fixedTotal) : "1";
      if (minTrigger && fixedTotal > Number(minTrigger)) ctx.errors.push(`Fixed amounts (${fixedTotal} USDC) are larger than the trigger amount (${minTrigger} USDC).`);
      if (legs.length === 0 && !ctx.errors.length) ctx.errors.push("Every recipient is your own wallet — there is nothing to automate.");
      if (ctx.errors.length || !minTrigger) return { action: null, errors: ctx.errors };

      const pctLegsTotal = legs.reduce((a, l) => a + (l.percent ?? 0), 0);
      // Stay inside the on-chain beta cap (HandlePayAutomation.platformMaxPerExecution).
      const cap = await platformCapUsdc();
      const capped = (v: number) => (cap !== null ? Math.min(v, cap) : v);
      const perExecDefault = fixedTotal > 0 && pctLegsTotal === 0 ? fixedTotal : capped(DEFAULT_SPLIT_PER_EXECUTION);
      const maxPer = s.max_per_execution ? amountOk(s.max_per_execution, "Per-execution cap", ctx, 1_000_000) : String(perExecDefault);
      if (cap !== null && maxPer && Number(maxPer) > cap) {
        ctx.errors.push(`HandlePay's beta limit is ${cap} USDC per automation run — use a per-execution cap of ${cap} or less.`);
      }
      if (cap !== null && fixedTotal > cap) {
        ctx.errors.push(`The fixed amounts (${fixedTotal} USDC) are above HandlePay's beta limit of ${cap} USDC per run.`);
      }
      const maxTotal = s.total_cap ? amountOk(s.total_cap, "Total cap", ctx, 10_000_000) : String(Number(maxPer) * 10);
      if (!maxPer || !maxTotal || ctx.errors.length) return { action: null, errors: ctx.errors };
      if (Number(maxTotal) < Number(maxPer)) return { action: null, errors: ["The total cap must be at least the per-execution cap."] };

      const name = legs.map((l) => (l.percent ? `${l.percent}%` : `${l.fixedAmount}`) + ` → ${l.recipient.display}`).join(", ").slice(0, 64);
      const keptPct = 100 - pctLegsTotal;
      return {
        action: {
          type: "split_rule",
          name,
          minTrigger,
          maxPerExecution: maxPer,
          maxTotal,
          maxExecutions: 0,
          legs,
          keptNote: fixedTotal > 0 ? "You keep everything above the fixed amounts." : keptPct > 0 ? `You keep ${keptPct + 0}%${kept ? " (incl. your own wallet's share)" : ""}.` : null,
        },
        errors: [],
      };
    }

    case "scheduled_payment": {
      const s = ins.schedule;
      if (!s) return { action: null, errors: ["The schedule details are incomplete."] };
      const amount = amountOk(s.amount, "Amount", ctx);
      const recipient = await resolve(s.recipient, ctx);
      if (recipient && recipient.address === wallet) ctx.errors.push("You can't schedule a payment to yourself.");
      let interval = 0;
      let label = "";
      if (s.frequency === "daily") [interval, label] = [86_400, "Every day"];
      else if (s.frequency === "weekly") [interval, label] = [604_800, s.weekday ? `Every ${s.weekday[0].toUpperCase()}${s.weekday.slice(1)}` : "Every week"];
      else if (s.frequency === "monthly") [interval, label] = [2_592_000, "Every 30 days (monthly)"];
      else if (s.custom_interval_seconds && s.custom_interval_seconds >= MIN_INTERVAL) {
        interval = Math.floor(s.custom_interval_seconds);
        label = `Every ${interval >= 3600 ? `${(interval / 3600).toFixed(interval % 3600 ? 1 : 0)} h` : `${Math.round(interval / 60)} min`}`;
      } else ctx.errors.push("Custom schedules must repeat at least every 60 seconds.");
      const maxExec = s.max_executions && s.max_executions > 0 ? Math.min(Math.floor(s.max_executions), 520) : DEFAULT_SCHEDULE_EXECUTIONS;
      const schedCap = await platformCapUsdc();
      if (amount && schedCap !== null && Number(amount) > schedCap) {
        ctx.errors.push(`HandlePay's beta limit is ${schedCap} USDC per automation run — schedule ${schedCap} USDC or less per payment.`);
      }
      if (!amount || !recipient || ctx.errors.length) return { action: null, errors: ctx.errors };
      const maxTotal = s.total_cap ? amountOk(s.total_cap, "Total cap", ctx, 10_000_000) : fromUnits(toUnits(amount) * BigInt(maxExec));
      if (!maxTotal || Number(maxTotal) < Number(amount)) return { action: null, errors: [...ctx.errors, "The total cap must cover at least one payment."] };
      const first = nextOccurrence(s.frequency === "weekly" ? s.weekday : null, s.frequency === "monthly" ? s.day_of_month : null, s.time_utc, Math.floor(Date.now() / 1000));
      return {
        action: {
          type: "scheduled",
          name: `${amount} USDC → ${recipient.display}`.slice(0, 64),
          recipient,
          amount,
          intervalSeconds: interval,
          frequencyLabel: label,
          firstExecution: first,
          maxExecutions: maxExec,
          maxTotal,
        },
        errors: [],
      };
    }

    case "manage_automation": {
      const m = ins.manage;
      if (!m) return { action: null, errors: ["Which automation should I change?"] };
      const rules = await ownerRules(wallet);
      const match = m.target_rule_id ? rules.find((r) => Number(r.id) === m.target_rule_id) : rules.length === 1 ? rules[0] : undefined;
      if (!match) return { action: null, errors: [`I couldn't find a single automation matching "${m.target_description}". Open Automations to pick one.`] };
      const status = Number(match.rule.status); // 1 active, 2 paused, 3 cancelled
      if (status === 3) return { action: null, errors: [`"${match.rule.name}" is already cancelled.`] };
      if (m.operation === "pause" && status !== 1) return { action: null, errors: [`"${match.rule.name}" isn't active.`] };
      if (m.operation === "resume" && status !== 2) return { action: null, errors: [`"${match.rule.name}" isn't paused.`] };
      return { action: { type: "manage", operation: m.operation, ruleId: match.id.toString(), ruleName: match.rule.name }, errors: [] };
    }

    case "show_info":
      return { action: { type: "info", text: ins.explanation }, errors: [] };

    default:
      return { action: null, errors: [] };
  }
}

/** Compact, model-readable context about the user (no secrets). */
export async function assistantContext(wallet: Address): Promise<string> {
  const [saved, identities, rules, bal] = await Promise.all([
    db().listSavedWallets(wallet),
    db().listIdentities(wallet),
    ownerRules(wallet).catch(() => []),
    usdcBalance(wallet).catch(() => null),
  ]);
  const statusName = ["none", "active", "paused", "cancelled"];
  const kindName = ["none", "split", "scheduled"];
  return [
    `Today (UTC): ${new Date().toISOString()}`,
    `USDC balance: ${bal === null ? "unknown" : formatUsdc(bal)}`,
    `Linked identities: ${identities.map((i) => `${i.platform}:@${i.normalized_handle}`).join(", ") || "none"}`,
    `Saved wallet labels: ${saved.map((s) => s.label).join(", ") || "none"}`,
    `Automations:`,
    ...(rules.length
      ? rules.map((r) => `  - id ${r.id}: "${r.rule.name}" (${kindName[Number(r.rule.kind)]}, ${statusName[Number(r.rule.status)]})`)
      : ["  (none)"]),
  ].join("\n");
}
