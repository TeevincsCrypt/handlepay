import "server-only";
import { createAppClient, viemConnector } from "@farcaster/auth-client";
import { createPublicClient, getAddress, http, isAddress, type Address } from "viem";
import { optimism } from "viem/chains";
import { env } from "./env";
import { HttpError } from "./session";

export type FarcasterProfile = {
  fid: number;
  username: string;
  displayName: string | null;
  pfpUrl: string | null;
  custody: Address | null;
  verifiedAddresses: Address[];
  source: "neynar" | "fname-registry";
};

/**
 * Verify a Sign In With Farcaster (FIP-11) message. The auth-client checks the signature
 * against the FID's custody (or authorized auth) address in the Farcaster IdRegistry on OP Mainnet.
 */
export async function verifySiwf(args: { message: string; signature: `0x${string}`; nonce: string }) {
  const appClient = createAppClient({ ethereum: viemConnector({ rpcUrl: env.optimismRpc() }) });
  const res = await appClient.verifySignInMessage({
    nonce: args.nonce,
    domain: env.appDomain(),
    message: args.message,
    signature: args.signature,
    // The Farcaster app signs with an "auth address" authorized for the FID (checked on-chain in the
    // KeyRegistry by auth-client). That proves FID ownership; which wallet may be linked is decided
    // separately below (custody or verified addresses).
    acceptAuthAddress: true,
  });
  if (res.isError || !res.success) {
    throw new HttpError(401, res.error?.message ?? "Farcaster signature could not be verified.");
  }
  return { fid: res.fid, signer: getAddress(res.data.address) };
}

/** Fetch profile + verified addresses (Neynar), or username from the public fname registry. */
export async function fetchFarcasterProfile(fid: number, signer: Address): Promise<FarcasterProfile> {
  const key = env.neynarKey();
  if (key) {
    const r = await fetch(`https://api.neynar.com/v2/farcaster/user/bulk?fids=${fid}`, {
      headers: { "x-api-key": key, accept: "application/json" },
      cache: "no-store",
    });
    if (!r.ok) throw new HttpError(502, `Neynar lookup failed (${r.status}).`);
    const j = (await r.json()) as {
      users: {
        fid: number;
        username: string;
        display_name?: string;
        pfp_url?: string;
        custody_address?: string;
        verified_addresses?: { eth_addresses?: string[] };
      }[];
    };
    const u = j.users?.[0];
    if (!u) throw new HttpError(404, "Farcaster account not found.");
    return {
      fid,
      username: u.username,
      displayName: u.display_name ?? null,
      pfpUrl: u.pfp_url ?? null,
      custody: u.custody_address && isAddress(u.custody_address) ? getAddress(u.custody_address) : null,
      verifiedAddresses: (u.verified_addresses?.eth_addresses ?? []).filter((a) => isAddress(a)).map((a) => getAddress(a)),
      source: "neynar",
    };
  }
  // Fallback without an API key: username from Farcaster's public fname registry, and the custody
  // address read from the IdRegistry on OP Mainnet. Only the custody wallet can be linked this way.
  void signer;
  const r = await fetch(`https://fnames.farcaster.xyz/transfers/current?fid=${fid}`, { cache: "no-store" });
  if (!r.ok) throw new HttpError(502, "Could not look up the Farcaster username.");
  const j = (await r.json()) as { transfer?: { username?: string } };
  if (!j.transfer?.username) throw new HttpError(404, "This Farcaster account has no username (fname).");
  return { fid, username: j.transfer.username, displayName: null, pfpUrl: null, custody: await custodyOf(fid), verifiedAddresses: [], source: "fname-registry" };
}

// Farcaster IdRegistry on OP Mainnet (same constant as @farcaster/auth-client's ID_REGISTRY_ADDRESS).
const ID_REGISTRY = "0x00000000Fc6c5F01Fc30151999387Bb99A9f489b" as const;

async function custodyOf(fid: number): Promise<Address | null> {
  try {
    const client = createPublicClient({ chain: optimism, transport: http(env.optimismRpc()) });
    const a = await client.readContract({
      address: ID_REGISTRY,
      abi: [{ type: "function", name: "custodyOf", stateMutability: "view", inputs: [{ name: "fid", type: "uint256" }], outputs: [{ type: "address" }] }],
      functionName: "custodyOf",
      args: [BigInt(fid)],
    });
    return getAddress(a);
  } catch {
    return null;
  }
}

export function walletBelongsToFid(wallet: Address, p: FarcasterProfile) {
  const w = wallet.toLowerCase();
  return [p.custody, ...p.verifiedAddresses].some((a) => a?.toLowerCase() === w);
}
