import { z } from "zod/v4";
import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";
import { resolveHandleOnChain } from "@/lib/server/chain";

const Body = z.object({ platform: z.enum(["farcaster", "telegram"]) });

/** After the wallet's register() tx confirms, check the chain and mark the identity registered. */
export const POST = handler(async (req: Request) => {
  const { address } = await requireSession();
  const { platform } = Body.parse(await req.json());
  const identity = (await db().listIdentities(address)).find((i) => i.platform === platform);
  if (!identity) throw new HttpError(404, "Identity not found.");
  const onChain = await resolveHandleOnChain(platform, identity.normalized_handle);
  const registered = onChain?.toLowerCase() === address.toLowerCase();
  const { id: _id, ...rest } = identity;
  void _id;
  const updated = await db().upsertIdentity({ ...rest, verification_status: registered ? "registered" : "verified" });
  return { identity: updated, registered };
});
