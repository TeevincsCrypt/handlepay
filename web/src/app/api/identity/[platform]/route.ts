import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";

/** Disconnect a platform in the app. (On-chain unregister is a separate wallet transaction.) */
export const DELETE = handler(async (_req: Request, ctx: { params: Promise<{ platform: string }> }) => {
  const { address } = await requireSession();
  const { platform } = await ctx.params;
  if (platform !== "farcaster" && platform !== "telegram") throw new HttpError(400, "Unknown platform.");
  await db().removeIdentity(address, platform);
  return { ok: true };
});
