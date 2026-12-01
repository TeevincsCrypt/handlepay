import "server-only";
import { createPublicClient, fallback, http, zeroAddress, type Address } from "viem";
import { chain, config, PLATFORM, type Platform } from "../config";
import { handleRegistryAbi, handlePayAutomationAbi, erc20Abi } from "../abi";
import { HttpError } from "./session";

/** Server reads: optional server-only SERVER_RPC_URL (keeps a keyed provider URL private), then the public list. */
const serverRpcs = [...new Set([process.env.SERVER_RPC_URL, ...config.rpcUrls].filter((u): u is string => Boolean(u)))];
export const publicClient = createPublicClient({
  chain,
  transport: fallback(serverRpcs.map((u) => http(u, { retryCount: 2, retryDelay: 600 }))),
});

export function requireDeployed() {
  if (!config.registry || !config.router || !config.automation) {
    throw new HttpError(503, "HandlePay contracts are not deployed/configured yet (NEXT_PUBLIC_*_ADDRESS).");
  }
  return { registry: config.registry, router: config.router, automation: config.automation };
}

/** Resolve a verified handle to its wallet using the on-chain HandleRegistry (source of truth). */
export async function resolveHandleOnChain(platform: Platform, handle: string): Promise<Address | null> {
  const { registry } = requireDeployed();
  const wallet = await publicClient.readContract({
    address: registry,
    abi: handleRegistryAbi,
    functionName: "resolve",
    args: [PLATFORM[platform], handle],
  });
  return wallet === zeroAddress ? null : wallet;
}

export async function usdcBalance(wallet: Address): Promise<bigint> {
  return publicClient.readContract({ address: config.usdc, abi: erc20Abi, functionName: "balanceOf", args: [wallet] });
}

/** Platform beta cap per automation run, in USDC (null = no cap). */
export async function platformCapUsdc(): Promise<number | null> {
  const { automation } = requireDeployed();
  const cap = await publicClient
    .readContract({ address: automation, abi: handlePayAutomationAbi, functionName: "platformMaxPerExecution" })
    .catch(() => 0n);
  return cap > 0n ? Number(cap) / 1e6 : null;
}

export async function ownerRules(owner: Address) {
  const { automation } = requireDeployed();
  const ids = await publicClient.readContract({ address: automation, abi: handlePayAutomationAbi, functionName: "getOwnerRules", args: [owner] });
  const rules = await Promise.all(
    ids.map(async (id) => {
      const [rule, legs] = await Promise.all([
        publicClient.readContract({ address: automation, abi: handlePayAutomationAbi, functionName: "getRule", args: [id] }),
        publicClient.readContract({ address: automation, abi: handlePayAutomationAbi, functionName: "getLegs", args: [id] }),
      ]);
      return { id, rule, legs };
    }),
  );
  return rules;
}
