import { z } from "zod/v4";
import { parseSiweMessage } from "viem/siwe";
import { handler } from "@/lib/server/http";
import { consumeNonce, createSession, HttpError } from "@/lib/server/session";
import { publicClient } from "@/lib/server/chain";
import { env } from "@/lib/server/env";
import { db } from "@/lib/server/db";

const Body = z.object({ message: z.string().max(4000), signature: z.string().regex(/^0x[0-9a-fA-F]+$/) });

/** Sign-In With Ethereum: proves wallet control to the backend (EIP-4361, EIP-1271 aware). */
export const POST = handler(async (req: Request) => {
  const { message, signature } = Body.parse(await req.json());
  const parsed = parseSiweMessage(message);
  if (!parsed.address || !parsed.nonce) throw new HttpError(400, "Malformed sign-in message.");
  if (!(await consumeNonce("siwe", parsed.nonce))) throw new HttpError(401, "Sign-in request expired. Please try again.");
  const ok = await publicClient.verifySiweMessage({ message, signature: signature as `0x${string}`, domain: env.appDomain(), nonce: parsed.nonce });
  if (!ok) throw new HttpError(401, "Signature does not match this wallet.");
  // Create the profile before the session, so a database problem can't leave a half-signed-in user.
  await db().upsertUser({ wallet_address: parsed.address });
  await createSession(parsed.address);
  return { address: parsed.address };
});
