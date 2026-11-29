import "server-only";
import { privateKeyToAccount } from "viem/accounts";
import { randomBytes } from "node:crypto";
import type { Address } from "viem";
import { chain, PLATFORM, type Platform } from "../config";
import { env } from "./env";
import { requireDeployed } from "./chain";

/**
 * Issues EIP-712 identity attestations consumed by HandleRegistry.register().
 * Only called after the backend has verified the social account AND the wallet
 * (SIWF + verified-address check, or the Telegram one-time deep link).
 */
export async function signAttestation(params: {
  platform: Platform;
  handle: string;
  platformUserId: bigint;
  wallet: Address;
}) {
  const { registry } = requireDeployed();
  const account = privateKeyToAccount(env.attesterKey());
  const attestation = {
    platform: PLATFORM[params.platform],
    handle: params.handle,
    platformUserId: params.platformUserId,
    wallet: params.wallet,
    nonce: BigInt("0x" + randomBytes(32).toString("hex")),
    deadline: BigInt(Math.floor(Date.now() / 1000) + 30 * 60),
  };
  const signature = await account.signTypedData({
    domain: { name: "HandlePay HandleRegistry", version: "1", chainId: chain.id, verifyingContract: registry },
    types: {
      IdentityAttestation: [
        { name: "platform", type: "uint8" },
        { name: "handle", type: "string" },
        { name: "platformUserId", type: "uint64" },
        { name: "wallet", type: "address" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "IdentityAttestation",
    message: attestation,
  });
  return { attestation, signature, verifier: account.address };
}
