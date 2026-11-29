import { z } from "zod/v4";
import { handler } from "@/lib/server/http";
import { consumeNonce, HttpError, requireSession } from "@/lib/server/session";
import { verifySiwf, fetchFarcasterProfile, walletBelongsToFid } from "@/lib/server/farcaster";
import { normalizeHandle, shortAddress } from "@/lib/handles";
import { db } from "@/lib/server/db";

const Body = z.object({ message: z.string().max(4000), signature: z.string().regex(/^0x[0-9a-fA-F]+$/), nonce: z.string() });

/**
 * Verifies Sign In With Farcaster, then requires the CONNECTED wallet to be the account's
 * custody address or one of its verified addresses. A username alone is never trusted.
 */
export const POST = handler(async (req: Request) => {
  const { address } = await requireSession();
  const body = Body.parse(await req.json());
  if (!(await consumeNonce("siwf", body.nonce))) throw new HttpError(401, "Farcaster sign-in expired. Please try again.");
  const { fid, signer } = await verifySiwf({ message: body.message, signature: body.signature as `0x${string}`, nonce: body.nonce });
  const profile = await fetchFarcasterProfile(fid, signer);
  if (!walletBelongsToFid(address, profile)) {
    throw new HttpError(
      403,
      `Your connected wallet ${shortAddress(address)} isn't verified on @${profile.username}. Add it under Verified Addresses in your Farcaster client, or connect a wallet that is.` +
        (profile.source === "fname-registry" ? " (Without a Neynar key only the custody wallet is accepted.)" : ""),
    );
  }
  const handle = normalizeHandle(profile.username);
  if (!handle) throw new HttpError(400, "Unsupported Farcaster username format.");
  const identity = await db().upsertIdentity({
    wallet_address: address,
    platform: "farcaster",
    platform_user_id: String(fid),
    normalized_handle: handle,
    display_name: profile.displayName,
    avatar_url: profile.pfpUrl,
    verification_status: "verified",
    verified_at: new Date().toISOString(),
    metadata: { fid, source: profile.source },
  });
  await db().upsertUser({ wallet_address: address, display_name: profile.displayName ?? `@${handle}`, avatar_url: profile.pfpUrl });
  return { identity };
});
