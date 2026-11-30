import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { randomBytes } from "node:crypto";
import { createAppClient, viemConnector } from "@farcaster/auth-client";
import { config } from "../config";
import { env } from "./env";
import { HttpError } from "./session";

/**
 * Server-driven Sign In With Farcaster. The server creates the relay channel, remembers it in a
 * signed httpOnly cookie bound to the signed-in wallet, polls the relay and verifies the signature
 * itself — the browser only renders the QR code and asks "done yet?". This avoids browser-side
 * relay polling and RPC calls that ad-blockers or backgrounded mobile tabs can silently break.
 */
const COOKIE = "hp_fc_channel";

export function farcasterAppClient() {
  return createAppClient({ ethereum: viemConnector({ rpcUrl: env.optimismRpc() }) });
}

export async function startChannel(wallet: string) {
  const nonce = randomBytes(16).toString("hex");
  const res = await farcasterAppClient().createChannel({
    siweUri: `${config.appUrl.replace(/\/$/, "")}/onboarding`,
    domain: env.appDomain(),
    nonce,
    acceptAuthAddress: true,
  });
  if (res.isError) throw new HttpError(502, `Could not reach Farcaster (${res.error?.message ?? "relay error"}). Try again.`);
  const token = await new SignJWT({ ch: res.data.channelToken, nonce, wallet: wallet.toLowerCase() })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("10m")
    .sign(env.sessionSecret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  return { url: res.data.url };
}

export async function readChannel(wallet: string) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) throw new HttpError(410, "This Farcaster sign-in expired. Start again.");
  try {
    const { payload } = await jwtVerify(token, env.sessionSecret());
    if (payload.wallet !== wallet.toLowerCase()) throw new Error("wallet changed");
    return { channelToken: payload.ch as string, nonce: payload.nonce as string };
  } catch {
    throw new HttpError(410, "This Farcaster sign-in expired. Start again.");
  }
}

export async function clearChannel() {
  (await cookies()).delete(COOKIE);
}
