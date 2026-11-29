import { handler } from "@/lib/server/http";
import { integrationStatus } from "@/lib/server/env";
import { config, contractsDeployed } from "@/lib/config";

/** What is (and isn't) configured on this deployment — surfaced honestly in the UI. */
export const GET = handler(async () => ({
  integrations: integrationStatus(),
  contractsDeployed,
  contracts: { registry: config.registry ?? null, router: config.router ?? null, automation: config.automation ?? null, reactive: config.reactive ?? null, usdc: config.usdc },
}));
