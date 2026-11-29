import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/lib/server/env";
import { handleUpdate, type TgUpdate } from "@/lib/server/telegram";

/** Telegram Bot API webhook. Authenticated with the secret_token set in setWebhook. */
export async function POST(req: Request) {
  let secret: string;
  try {
    secret = env.telegramWebhookSecret();
  } catch {
    return NextResponse.json({ error: "Telegram bot not configured" }, { status: 503 });
  }
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const update = (await req.json()) as TgUpdate;
  await handleUpdate(update);
  return NextResponse.json({ ok: true });
}
