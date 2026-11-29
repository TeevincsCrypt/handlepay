import { z } from "zod/v4";
import { handler } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";

const Body = z.object({
  display_name: z.string().max(64).nullable().optional(),
  notification_prefs: z.object({ telegram_payments: z.boolean(), telegram_automations: z.boolean() }).optional(),
});

export const PATCH = handler(async (req: Request) => {
  const { address } = await requireSession();
  const b = Body.parse(await req.json());
  return { user: await db().upsertUser({ wallet_address: address, ...b }) };
});
