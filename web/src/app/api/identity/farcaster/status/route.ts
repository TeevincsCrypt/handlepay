import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { clearChannel, farcasterAppClient, readChannel } from "@/lib/server/farcaster-channel";
import { verifySiwf, fetchFarcasterProfile, walletBelongsToFid } from "@/lib/server/farcaster";
import { normalizeHandle, shortAddress } from "@/lib/handles";
import { db } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/**
 * Polled by the browser. While the user hasn't approved: { state: "pending" }.
 * Once approved in the Farcaster app: verifies the signature server-side, checks the connected
 * wallet belongs to the FID (custody or verified address) and links the identity.
 */
export const GET = handler(async () => {
  const { address } = await requireSession();
  const { channelToken, nonce } = await readChannel(address);
  const st = await farcasterAppClient().status({ channelToken });
  if (st.isError) throw new HttpError(502, `Farcaster relay error: ${st.error?.message ?? "unknown"}`);
  if (st.data.state !== "completed" || !st.data.message || !st.data.signature) return { state: "pending" as const };

  // From here on the attempt is final: clear it so a failure means "start again" with a fresh QR.
  await clearChannel();
  const { fid, signer } = await verifySiwf({ message: st.data.message, signature: st.data.signature, nonce });
  const profile = await fetchFarcasterProfile(fid, signer);
  if (!walletBelongsToFid(address, profile)) {
    throw new HttpError(
      403,
      `Signed in as @${profile.username}, but your connected wallet ${shortAddress(address)} isn't linked to that Farcaster account. ` +
        `In the Farcaster app go to Settings → Verified Addresses and add ${shortAddress(address)}, then try again — or connect a wallet that's already verified there.` +
        (profile.source === "fname-registry" ? " (This server has no Neynar key, so only the account's custody wallet is accepted.)" : ""),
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
  return { state: "linked" as const, handle: identity.normalized_handle };
});
