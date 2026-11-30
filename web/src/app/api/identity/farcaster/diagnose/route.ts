import { createPublicClient, http } from "viem";
import { optimism } from "viem/chains";
import { handler } from "@/lib/server/http";
import { env } from "@/lib/server/env";
import { config } from "@/lib/config";

/**
 * Health check for Sign In With Farcaster. Reports reachability and configuration only — never
 * secrets. Open /api/identity/farcaster/diagnose in a browser when Farcaster sign-in misbehaves.
 */
export const dynamic = "force-dynamic";

async function check(name: string, fn: () => Promise<string>) {
  const t = Date.now();
  try {
    return { name, ok: true, detail: await fn(), ms: Date.now() - t };
  } catch (e) {
    return { name, ok: false, detail: (e as Error).message?.slice(0, 200) ?? String(e), ms: Date.now() - t };
  }
}

export const GET = handler(async (req: Request) => {
  const requestHost = new URL(req.url).host;
  const appDomain = env.appDomain();
  const checks = await Promise.all([
    check("app domain matches this site", async () => {
      if (appDomain !== requestHost) throw new Error(`NEXT_PUBLIC_APP_URL host is "${appDomain}" but you opened "${requestHost}". Open the site at ${config.appUrl} or fix NEXT_PUBLIC_APP_URL.`);
      return appDomain;
    }),
    check("session secret configured", async () => {
      env.sessionSecret();
      return "ok";
    }),
    check("Optimism RPC (Farcaster registry)", async () => {
      const c = createPublicClient({ chain: optimism, transport: http(env.optimismRpc()) });
      return `block ${await c.getBlockNumber()} via ${new URL(env.optimismRpc()).host}`;
    }),
    check("Farcaster auth relay", async () => {
      const r = await fetch("https://relay.farcaster.xyz/v1/channel/status", { method: "GET", cache: "no-store" });
      return `reachable (HTTP ${r.status})`;
    }),
    check("Neynar API key", async () => {
      const key = env.neynarKey();
      if (!key) return "not set — only the account's custody wallet can be linked";
      const r = await fetch("https://api.neynar.com/v2/farcaster/user/bulk?fids=3", { headers: { "x-api-key": key }, cache: "no-store" });
      if (!r.ok) throw new Error(`Neynar rejected the key (HTTP ${r.status})`);
      return "valid";
    }),
    check("fname registry (fallback)", async () => {
      const r = await fetch("https://fnames.farcaster.xyz/transfers/current?fid=3", { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return "reachable";
    }),
  ]);
  return { appUrl: config.appUrl, requestHost, allOk: checks.every((c) => c.ok), checks };
});
