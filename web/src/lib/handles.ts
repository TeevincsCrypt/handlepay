import { encodeAbiParameters, keccak256, parseUnits, formatUnits, isAddress } from "viem";
import { PLATFORM, type Platform, config } from "./config";

/** A recipient as typed by a user or produced by the AI before resolution. */
export type RecipientRef =
  | { kind: "handle"; platform: Platform; handle: string }
  | { kind: "address"; address: `0x${string}` }
  | { kind: "label"; label: string }; // saved wallet, e.g. "savings"

const HANDLE_RE = /^[a-z0-9_.-]{1,64}$/;

/** Normalize a handle the same way HandleRegistry.isValidHandle expects: lowercase, no "@". */
export function normalizeHandle(raw: string): string | null {
  const h = raw.trim().replace(/^@+/, "").toLowerCase();
  return HANDLE_RE.test(h) ? h : null;
}

/**
 * Parse "farcaster:@alice", "telegram:@alice", "fc:alice", "tg:@alice" or a 0x address.
 * A bare "@alice" is ambiguous on purpose (two namespaces) — callers must supply a default.
 */
export function parseRecipient(input: string, defaultPlatform?: Platform): RecipientRef | null {
  const s = input.trim();
  if (isAddress(s)) return { kind: "address", address: s };
  const m = s.match(/^(farcaster|fc|telegram|tg)\s*:\s*(.+)$/i);
  if (m) {
    const platform: Platform = m[1].toLowerCase().startsWith("f") ? "farcaster" : "telegram";
    const handle = normalizeHandle(m[2]);
    return handle ? { kind: "handle", platform, handle } : null;
  }
  if (defaultPlatform) {
    const handle = normalizeHandle(s);
    return handle ? { kind: "handle", platform: defaultPlatform, handle } : null;
  }
  return null;
}

export function formatRef(r: RecipientRef): string {
  if (r.kind === "handle") return `${r.platform}:@${r.handle}`;
  if (r.kind === "label") return r.label;
  return shortAddress(r.address);
}

export function identityId(platform: Platform, handle: string): `0x${string}` {
  return keccak256(encodeAbiParameters([{ type: "uint8" }, { type: "string" }], [PLATFORM[platform], handle]));
}

export function shortAddress(a?: string) {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
}

export function toUnits(amount: string): bigint {
  return parseUnits(amount, config.usdcDecimals);
}
export function fromUnits(v: bigint | number | string): string {
  return formatUnits(BigInt(v), config.usdcDecimals);
}
/** "1,234.50" style, max 2 decimals unless the value needs more. */
export function formatUsdc(v: bigint | number | string): string {
  const n = Number(fromUnits(v));
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 0.01 && n > 0 ? 6 : 2 });
}
