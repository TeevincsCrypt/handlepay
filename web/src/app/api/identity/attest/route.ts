import { z } from "zod/v4";
import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";
import { signAttestation } from "@/lib/server/attest";

const Body = z.object({ platform: z.enum(["farcaster", "telegram"]) });

/** Signs an on-chain registration attestation for an identity verified for this wallet. */
export const POST = handler(async (req: Request) => {
  const { address } = await requireSession();
  const { platform } = Body.parse(await req.json());
  const identity = (await db().listIdentities(address)).find((i) => i.platform === platform && i.verification_status !== "revoked");
  if (!identity) throw new HttpError(404, `Verify your ${platform} account first.`);
  const { attestation, signature } = await signAttestation({
    platform,
    handle: identity.normalized_handle,
    platformUserId: BigInt(identity.platform_user_id),
    wallet: address,
  });
  return {
    attestation: { ...attestation, platformUserId: attestation.platformUserId.toString(), nonce: attestation.nonce.toString(), deadline: attestation.deadline.toString() },
    signature,
  };
});
