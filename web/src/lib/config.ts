import { base, mainnet, sepolia, type Chain } from "viem/chains";
import { getAddress, isAddress, zeroAddress, type Address } from "viem";

/**
 * Network configuration. NEXT_PUBLIC_NETWORK selects a preset:
 *   "base"     → Base mainnet + Reactive mainnet (real funds)
 *   "ethereum" → Ethereum mainnet + Reactive mainnet (real funds)
 *   "sepolia"  → Ethereum Sepolia + Reactive Lasna testnet (default)
 * Contract addresses come from env vars written by contracts/script/deploy.sh — nothing is invented.
 * On mainnet, NEXT_PUBLIC_USDC_ADDRESS must be set (copied from Circle's official list).
 */

type Preset = {
  chain: Chain;
  name: string; // "Base"
  explorer: string;
  defaultRpc: string;
  /** Extra public RPCs tried automatically when one is rate-limited or down. */
  fallbackRpcs: string[];
  defaultUsdc?: Address;
  testnet: boolean;
  reactive: { chainId: number; name: string; explorer: string };
};

const PRESETS: Record<string, Preset> = {
  sepolia: {
    chain: sepolia,
    name: "Ethereum Sepolia",
    explorer: "https://sepolia.etherscan.io",
    defaultRpc: "https://ethereum-sepolia-rpc.publicnode.com",
    fallbackRpcs: ["https://sepolia.drpc.org"],
    // Circle's official USDC on Ethereum Sepolia.
    defaultUsdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    testnet: true,
    reactive: { chainId: 5318007, name: "Reactive Lasna", explorer: "https://lasna.reactscan.net" },
  },
  base: {
    chain: base,
    name: "Base",
    explorer: "https://basescan.org",
    defaultRpc: "https://mainnet.base.org",
    fallbackRpcs: ["https://base-rpc.publicnode.com", "https://base.drpc.org"],
    testnet: false,
    reactive: { chainId: 1597, name: "Reactive Network", explorer: "https://reactscan.net" },
  },
  ethereum: {
    chain: mainnet,
    name: "Ethereum",
    explorer: "https://etherscan.io",
    defaultRpc: "https://ethereum-rpc.publicnode.com",
    fallbackRpcs: ["https://eth.drpc.org"],
    testnet: false,
    reactive: { chainId: 1597, name: "Reactive Network", explorer: "https://reactscan.net" },
  },
};

function addr(v: string | undefined): Address | undefined {
  return v && isAddress(v) ? getAddress(v) : undefined;
}

const NETWORK_KEY = (process.env.NEXT_PUBLIC_NETWORK ?? "sepolia").toLowerCase();
const preset = PRESETS[NETWORK_KEY] ?? PRESETS.sepolia;

export const chain = preset.chain;
export const REACTIVE_CHAIN_ID = preset.reactive.chainId;

export const config = {
  appName: "HandlePay",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  network: NETWORK_KEY in PRESETS ? NETWORK_KEY : "sepolia",
  networkName: preset.name,
  isTestnet: preset.testnet,
  reactiveName: preset.reactive.name,
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || preset.defaultRpc,
  /** Ordered RPC list: your configured URL first, then the network's default and public fallbacks. */
  rpcUrls: [
    ...new Set(
      [process.env.NEXT_PUBLIC_RPC_URL, process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL, preset.defaultRpc, ...preset.fallbackRpcs].filter(
        (u): u is string => Boolean(u),
      ),
    ),
  ],
  explorer: preset.explorer,
  reactiveExplorer: preset.reactive.explorer,
  usdc: addr(process.env.NEXT_PUBLIC_USDC_ADDRESS) ?? preset.defaultUsdc ?? (zeroAddress as Address),
  usdcDecimals: 6,
  registry: addr(process.env.NEXT_PUBLIC_REGISTRY_ADDRESS),
  router: addr(process.env.NEXT_PUBLIC_ROUTER_ADDRESS),
  automation: addr(process.env.NEXT_PUBLIC_AUTOMATION_ADDRESS),
  reactive: addr(process.env.NEXT_PUBLIC_REACTIVE_ADDRESS),
  deployBlock: BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "0"),
  telegramBotUsername: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "",
  walletConnectProjectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "",
};

export const contractsDeployed = Boolean(config.registry && config.router && config.automation && config.usdc !== zeroAddress);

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
