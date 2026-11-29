import { handler } from "@/lib/server/http";
import { HttpError } from "@/lib/server/session";
import { env } from "@/lib/server/env";
import { notifyRecentActivity } from "@/lib/server/telegram";

/** Scheduled job (e.g. Vercel Cron): push Telegram notifications for recent on-chain events. */
export const GET = handler(async (req: Request) => {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "unauthorized");
  return notifyRecentActivity();
});
