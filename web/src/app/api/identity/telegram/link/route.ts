import { randomBytes } from "node:crypto";
import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { db, hashCode } from "@/lib/server/db";
import { config } from "@/lib/config";

/** Creates a single-use, 10-minute Telegram deep link bound to the signed-in wallet. */
export const POST = handler(async () => {
  const { address } = await requireSession();
  if (!config.telegramBotUsername || !process.env.TELEGRAM_BOT_TOKEN) {
    throw new HttpError(503, "The HandlePay Telegram bot isn't configured on this server (TELEGRAM_BOT_TOKEN / NEXT_PUBLIC_TELEGRAM_BOT_USERNAME).");
  }
  const code = randomBytes(18).toString("base64url"); // Telegram /start payload: [A-Za-z0-9_-], ≤64 chars
  await db().createLinkCode({ code_hash: hashCode(code), wallet_address: address, expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), used_at: null });
  return { url: `https://t.me/${config.telegramBotUsername}?start=${code}`, expiresInSeconds: 600 };
});
