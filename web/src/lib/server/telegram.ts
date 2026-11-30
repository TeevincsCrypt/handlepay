import "server-only";
import { getAbiItem, getAddress, type Address } from "viem";
import { env } from "./env";
import { db, hashCode } from "./db";
import { config } from "../config";
import { formatUsdc, normalizeHandle, shortAddress } from "../handles";
import { ownerRules, publicClient, requireDeployed, resolveHandleOnChain, usdcBalance } from "./chain";
import { handlePayAutomationAbi, handlePayRouterAbi } from "../abi";
import { parseInstruction } from "./ai";
import { planFromInstruction, assistantContext } from "./plan";

/**
 * HandlePay Telegram bot (webhook mode). The bot is an assistant and a notifier — it never
 * moves money. Every money action becomes a preview with a link back to HandlePay, where the
 * user reviews it and signs with their own wallet.
 */

type TgUser = { id: number; username?: string; first_name?: string };
type TgMessage = { message_id: number; chat: { id: number; type: string }; from?: TgUser; text?: string };
export type TgUpdate = { update_id: number; message?: TgMessage };
type Button = { text: string; url: string };

async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${env.telegramToken()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await r.json()) as { ok: boolean; description?: string };
  if (!j.ok) throw new Error(`Telegram ${method} failed: ${j.description}`);
  return j;
}

export function sendMessage(chatId: number, text: string, buttons?: Button[][]) {
  return tg("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const appLink = (p: string) => `${config.appUrl}${p}`;

/** Telegram inline buttons need public https URLs; for localhost we print the link instead. */
function linkButtons(text: string, path: string): Button[][] | undefined {
  const url = appLink(path);
  return url.startsWith("https://") ? [[{ text, url }]] : undefined;
}
function linkSuffix(path: string) {
  const url = appLink(path);
  return url.startsWith("https://") ? "" : `\n\n${esc(url)}`;
}

async function linkedWallet(from: TgUser): Promise<Address | null> {
  const row = await db().findIdentityByPlatformUser("telegram", String(from.id));
  return row && row.verification_status !== "revoked" ? getAddress(row.wallet_address) : null;
}

const HELP = `<b>HandlePay</b> — pay people by their social handle.

/link — connect this Telegram account to your HandlePay wallet
/balance — your USDC balance
/pay @handle 5 — prepare a payment (you confirm in HandlePay)
/automations — your active automations
/help — this message

Or just type, e.g. <i>"Send 5 USDC to @alice"</i> or <i>"Pause my weekly payment to @alice"</i>.
I never move money on my own: every payment opens a preview that you sign in your wallet.`;

export async function handleUpdate(update: TgUpdate) {
  const msg = update.message;
  if (!msg?.text || !msg.from) return;
  if (msg.chat.type !== "private") return; // money talk only in private chats
  const chatId = msg.chat.id;
  const text = msg.text.trim();
  const [cmdRaw, ...rest] = text.split(/\s+/);
  const cmd = cmdRaw.toLowerCase().replace(/@\w+$/, "");

  try {
    if (cmd === "/start" && rest[0]) return await completeLink(msg.from, chatId, rest[0]);
    if (cmd === "/start" || cmd === "/help") return void (await sendMessage(chatId, HELP));
    if (cmd === "/link")
      return void (await sendMessage(
        chatId,
        `To link this account, open HandlePay, connect your wallet and choose <b>Link Telegram</b>. You'll get a one-time button that brings you back here.${linkSuffix("/onboarding")}`,
        linkButtons("Open HandlePay", "/onboarding"),
      ));

    const wallet = await linkedWallet(msg.from);
    if (!wallet)
      return void (await sendMessage(chatId, `This Telegram account isn't linked to a HandlePay wallet yet. Send /link to get started.`));

    if (cmd === "/balance") {
      const bal = await usdcBalance(wallet);
      return void (await sendMessage(chatId, `Wallet <code>${shortAddress(wallet)}</code> holds <b>${formatUsdc(bal)} USDC</b> on ${config.networkName}.`));
    }
    if (cmd === "/automations") return await listAutomations(chatId, wallet);
    if (cmd === "/pay") return await preparePay(chatId, wallet, rest);
    if (cmd.startsWith("/")) return void (await sendMessage(chatId, `I don't know that command.\n\n${HELP}`));

    return await naturalLanguage(chatId, wallet, text);
  } catch (e) {
    console.error("telegram bot error", e);
    await sendMessage(chatId, `Something went wrong: ${esc((e as Error).message)}`).catch(() => {});
  }
}

async function completeLink(from: TgUser, chatId: number, code: string) {
  if (!from.username) {
    return void (await sendMessage(chatId, "Set a Telegram username first (Settings → Username) — people pay you by that handle. Then tap the link again."));
  }
  const row = await db().consumeLinkCode(hashCode(code));
  if (!row) return void (await sendMessage(chatId, "This link has expired or was already used. Generate a new one in HandlePay."));
  const handle = normalizeHandle(from.username)!;
  try {
    await saveTelegramIdentity(row.wallet_address, from, chatId, handle);
  } catch (e) {
    console.error("telegram link failed", e);
    return void (await sendMessage(chatId, "Linking failed on our side. Please generate a new link in HandlePay (Settings → Link Telegram) and try again."));
  }
  await sendMessage(
    chatId,
    `✅ Verified <b>telegram:@${esc(handle)}</b> for wallet <code>${shortAddress(row.wallet_address)}</code>.\n\nReturn to HandlePay to register it on-chain so people can pay @${esc(handle)}.`,
    linkButtons("Back to HandlePay", "/onboarding"),
  );
}

async function saveTelegramIdentity(wallet: string, from: TgUser, chatId: number, handle: string) {
  await db().upsertIdentity({
    wallet_address: wallet,
    platform: "telegram",
    platform_user_id: String(from.id),
    normalized_handle: handle,
    display_name: from.first_name ?? null,
    avatar_url: null,
    verification_status: "verified",
    verified_at: new Date().toISOString(),
    metadata: { chat_id: chatId },
  });
}

async function listAutomations(chatId: number, wallet: Address) {
  const rules = await ownerRules(wallet);
  const active = rules.filter((r) => Number(r.rule.status) !== 3);
  if (!active.length) return void (await sendMessage(chatId, "You have no active automations. Try: <i>Whenever I receive 100 USDC, send 20 USDC to @alice</i>"));
  const lines = active.map((r) => {
    const kind = Number(r.rule.kind) === 1 ? "Split" : "Scheduled";
    const status = Number(r.rule.status) === 1 ? "active" : "paused";
    return `• <b>${esc(r.rule.name)}</b> — ${kind}, ${status}, ${r.rule.executions} runs, ${formatUsdc(r.rule.totalExecuted)} USDC executed`;
  });
  await sendMessage(chatId, `<b>Your automations</b>\n${lines.join("\n")}`, linkButtons("Manage automations", "/automations"));
}

async function preparePay(chatId: number, wallet: Address, args: string[]) {
  const [who, amountRaw, ...noteParts] = args;
  const amount = amountRaw?.replace(/usdc/i, "");
  if (!who || !amount || !/^\d+(\.\d{1,6})?$/.test(amount)) {
    return void (await sendMessage(chatId, "Usage: <code>/pay @handle 5</code> or <code>/pay farcaster:@alice 10 lunch</code>"));
  }
  const explicit = who.match(/^(farcaster|fc|telegram|tg):/i);
  const handle = normalizeHandle(who.replace(/^(farcaster|fc|telegram|tg):/i, ""));
  if (!handle) return void (await sendMessage(chatId, "That doesn't look like a valid handle."));
  const platforms = explicit ? [explicit[1].toLowerCase().startsWith("f") ? "farcaster" : "telegram"] as const : (["telegram", "farcaster"] as const);
  for (const p of platforms) {
    const to = await resolveHandleOnChain(p, handle);
    if (!to) continue;
    if (to === wallet) return void (await sendMessage(chatId, "That handle belongs to your own wallet."));
    const q = new URLSearchParams({ to: `${p}:@${handle}`, amount, note: noteParts.join(" ").slice(0, 140) });
    return void (await sendMessage(
      chatId,
      `<b>Payment preview</b>\nTo: <b>${p}:@${esc(handle)}</b> (verified)\nWallet: <code>${shortAddress(to)}</code>\nAmount: <b>${esc(amount)} USDC</b> on ${config.networkName}\n\nOpen HandlePay to review and sign with your wallet.${linkSuffix(`/send?${q}`)}`,
      linkButtons("Review & sign", `/send?${q}`),
    ));
  }
  await sendMessage(chatId, `@${esc(handle)} hasn't registered a verified wallet on HandlePay yet.`);
}

async function naturalLanguage(chatId: number, wallet: Address, text: string) {
  if (!process.env.GROQ_API_KEY) {
    return void (await sendMessage(chatId, `Natural-language instructions aren't enabled on this server. Use the commands:\n\n${HELP}`));
  }
  const ins = await parseInstruction(text, await assistantContext(wallet));
  const { action, errors } = await planFromInstruction(ins, wallet);
  const saved = await db().saveAiInstruction({
    wallet_address: wallet,
    source: "telegram",
    original_prompt: text,
    parsed_instruction: ins,
    validation_status: ins.clarification_question ? "needs_clarification" : errors.length || !action ? "invalid" : "valid",
    validation_errors: errors,
    approval_status: "pending",
    transaction_hash: null,
  });
  if (ins.clarification_question) return void (await sendMessage(chatId, esc(ins.clarification_question)));
  if (errors.length) return void (await sendMessage(chatId, `${esc(ins.explanation)}\n\n⚠️ ${errors.map(esc).join("\n⚠️ ")}`));
  if (!action) return void (await sendMessage(chatId, esc(ins.explanation)));
  if (action.type === "info") return void (await sendMessage(chatId, esc(action.text)));
  const path = `/assistant?instruction=${saved.id}`;
  await sendMessage(chatId, `<b>Preview</b>\n${esc(ins.explanation)}\n\nNothing happens until you review and sign in HandlePay.${linkSuffix(path)}`, linkButtons("Review & sign", path));
}

// ------------------------------------------------------------ notifications

const paymentSent = getAbiItem({ abi: handlePayRouterAbi, name: "PaymentSent" });
const splitExecuted = getAbiItem({ abi: handlePayAutomationAbi, name: "SplitExecuted" });

/**
 * Notify linked Telegram users about payments received and automation runs in the last
 * `lookback` blocks. Idempotent (each log is notified once). Trigger from a cron job.
 */
export async function notifyRecentActivity(lookback = 600n) {
  const { router, automation } = requireDeployed();
  const latest = await publicClient.getBlockNumber();
  const fromBlock = latest > lookback ? latest - lookback : 0n;
  const [payments, splits] = await Promise.all([
    publicClient.getLogs({ address: router, event: paymentSent, fromBlock, toBlock: latest }),
    publicClient.getLogs({ address: automation, event: splitExecuted, fromBlock, toBlock: latest }),
  ]);
  let sent = 0;
  const notify = async (wallet: Address, key: string, text: string, kind: "telegram_payments" | "telegram_automations") => {
    const ids = await db().listIdentities(wallet);
    const tgId = ids.find((i) => i.platform === "telegram" && i.metadata?.chat_id);
    if (!tgId) return;
    const user = await db().getUser(wallet);
    if (user && user.notification_prefs?.[kind] === false) return;
    if (!(await db().markNotified(key))) return;
    await sendMessage(Number(tgId.metadata.chat_id), text, linkButtons("View activity", "/activity"));
    sent++;
  };
  for (const l of payments) {
    await notify(l.args.to!, `pay-${l.transactionHash}-${l.logIndex}`, `💸 You received <b>${formatUsdc(l.args.amount!)} USDC</b> from <code>${shortAddress(l.args.from!)}</code>${l.args.memo ? ` — “${esc(l.args.memo)}”` : ""}.`, "telegram_payments");
  }
  for (const l of splits) {
    await notify(l.args.owner!, `split-${l.transactionHash}-${l.logIndex}`, `⚡ Automation #${l.args.ruleId} ran via Reactive Network: distributed <b>${formatUsdc(l.args.total!)} USDC</b> from an incoming ${formatUsdc(l.args.incomingAmount!)} USDC payment.`, "telegram_automations");
  }
  return { scanned: payments.length + splits.length, sent };
}
