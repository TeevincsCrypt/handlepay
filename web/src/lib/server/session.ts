import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { getAddress, type Address } from "viem";
import { env } from "./env";

const COOKIE = "hp_session";
const NONCE_COOKIE = "hp_nonce";

/**
 * Wallet session established with Sign-In With Ethereum (EIP-4361). The session only proves
 * which wallet is talking to the backend; it never authorizes moving funds — every payment
 * or automation still needs a transaction signed in the user's wallet.
 */
export async function createSession(address: Address) {
  const token = await new SignJWT({ address: getAddress(address) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(env.sessionSecret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function getSession(): Promise<{ address: Address } | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, env.sessionSecret());
    return { address: getAddress(payload.address as string) };
  } catch {
    return null;
  }
}

export async function requireSession() {
  const s = await getSession();
  if (!s) throw new HttpError(401, "Sign in with your wallet first.");
  return s;
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

/** One-time nonces bound to the browser via an httpOnly cookie. */
export async function issueNonce(purpose: string): Promise<string> {
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const token = await new SignJWT({ nonce, purpose })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("10m")
    .sign(env.sessionSecret());
  (await cookies()).set(`${NONCE_COOKIE}_${purpose}`, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  return nonce;
}

export async function consumeNonce(purpose: string, nonce: string): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(`${NONCE_COOKIE}_${purpose}`)?.value;
  jar.delete(`${NONCE_COOKIE}_${purpose}`);
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, env.sessionSecret());
    return payload.nonce === nonce && payload.purpose === purpose;
  } catch {
    return false;
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
