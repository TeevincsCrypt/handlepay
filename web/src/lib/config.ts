import { sepolia } from "viem/chains";
import { getAddress, isAddress, type Address } from "viem";

/**
 * Public, network-level configuration. Every address comes from environment variables that
 * are written by `contracts/script/deploy.sh` — nothing here is invented. If a contract is not
 * deployed yet the app says so instead of pretending.
 */

function addr(v: string | undefined): Address | undefined {
  return v && isAddress(v) ? getAddress(v) : undefined;
}

export const chain = sepolia;
export const REACTIVE_CHAIN_ID = 5318007; // Reactive Lasna testnet

export const config = {
  appName: "HandlePay",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  rpcUrl: process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com",
  explorer: "https://sepolia.etherscan.io",
  reactiveExplorer: "https://lasna.reactscan.net",
  // Circle's official USDC on Ethereum Sepolia (https://developers.circle.com/stablecoins/usdc-contract-addresses).
  usdc: addr(process.env.NEXT_PUBLIC_USDC_ADDRESS) ?? ("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address),
  usdcDecimals: 6,
  registry: addr(process.env.NEXT_PUBLIC_REGISTRY_ADDRESS),
  router: addr(process.env.NEXT_PUBLIC_ROUTER_ADDRESS),
  automation: addr(process.env.NEXT_PUBLIC_AUTOMATION_ADDRESS),
  reactive: addr(process.env.NEXT_PUBLIC_REACTIVE_ADDRESS),
  deployBlock: BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "0"),
  telegramBotUsername: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "",
  walletConnectProjectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "",
};

export const contractsDeployed = Boolean(config.registry && config.router && config.automation);

export function txUrl(hash: string) {
  return `${config.explorer}/tx/${hash}`;
}
export function addressUrl(a: string) {
  return `${config.explorer}/address/${a}`;
}
export function reactiveUrl(a = config.reactive ?? "") {
  return `${config.reactiveExplorer}/address/${a}`;
}

export const PLATFORM = { farcaster: 1, telegram: 2 } as const;
export type Platform = keyof typeof PLATFORM;
export const PLATFORM_NAME: Record<number, Platform> = { 1: "farcaster", 2: "telegram" };
