import { handler } from "@/lib/server/http";
import { HttpError } from "@/lib/server/session";
import { parseRecipient, identityId } from "@/lib/handles";
import { resolveHandleOnChain } from "@/lib/server/chain";
import { db } from "@/lib/server/db";
import type { Platform } from "@/lib/config";

/** Resolve "farcaster:@alice" / "telegram:@alice" → verified wallet (on-chain) + profile (app DB). */
export const GET = handler(async (req: Request) => {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const ref = parseRecipient(q);
  if (!ref) throw new HttpError(400, "Use farcaster:@name, telegram:@name or a 0x address.");
  if (ref.kind === "address") return { kind: "address", address: ref.address, verified: false };
  if (ref.kind !== "handle") throw new HttpError(400, "Unsupported recipient.");
  const wallet = await resolveHandleOnChain(ref.platform as Platform, ref.handle);
  if (!wallet) return { kind: "handle", platform: ref.platform, handle: ref.handle, address: null, verified: false };
  const profile = await db().findIdentity(ref.platform, ref.handle).catch(() => null);
  return {
    kind: "handle",
    platform: ref.platform,
    handle: ref.handle,
    address: wallet,
    identityId: identityId(ref.platform as Platform, ref.handle),
    verified: true,
    displayName: profile?.display_name ?? null,
    avatarUrl: profile?.avatar_url ?? null,
  };
});
