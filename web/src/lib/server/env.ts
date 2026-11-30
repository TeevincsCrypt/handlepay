import "server-only";

/** Server-only secrets. Each getter throws a readable error naming the missing variable. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new MissingConfigError(name);
  return v;
}

export class MissingConfigError extends Error {
  constructor(public variable: string) {
    super(`Server is missing ${variable}. See web/.env.example.`);
  }
}

export const env = {
  sessionSecret: () => {
    const s = required("SESSION_SECRET");
    if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
    return new TextEncoder().encode(s);
  },
  attesterKey: () => required("ATTESTER_PRIVATE_KEY") as `0x${string}`,
  groqKey: () => required("GROQ_API_KEY"),
  groqModel: () => process.env.GROQ_MODEL || undefined,
  neynarKey: () => process.env.NEYNAR_API_KEY || undefined,
  telegramToken: () => required("TELEGRAM_BOT_TOKEN"),
  telegramWebhookSecret: () => required("TELEGRAM_WEBHOOK_SECRET"),
  appDomain: () => new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").host,
  optimismRpc: () => process.env.OPTIMISM_RPC_URL || "https://mainnet.optimism.io",
  supabaseUrl: () => {
    // Accept common copy-paste variants: trailing slash, "/rest/v1", or any extra path.
    const raw = process.env.SUPABASE_URL?.trim();
    if (!raw) return undefined;
    let url: URL;
    try {
      url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    } catch {
      throw new Error("SUPABASE_URL is not a valid URL. Use your project URL, e.g. https://abcdefgh.supabase.co (Supabase → Project Settings → API).");
    }
    if (url.hostname === "supabase.com" || url.hostname.endsWith(".supabase.com")) {
      throw new Error("SUPABASE_URL is the Supabase dashboard link. Use the project URL instead, e.g. https://abcdefgh.supabase.co (Supabase → Project Settings → API → Project URL).");
    }
    return url.origin;
  },
  supabaseKey: () => process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined,
  cronSecret: () => process.env.CRON_SECRET || undefined,
};

/** Which integrations are configured — surfaced honestly in the UI. */
export function integrationStatus() {
  return {
    ai: Boolean(process.env.GROQ_API_KEY),
    attester: Boolean(process.env.ATTESTER_PRIVATE_KEY),
    neynar: Boolean(process.env.NEYNAR_API_KEY),
    telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME),
    database: process.env.SUPABASE_URL ? "supabase" : "local-file",
    session: Boolean(process.env.SESSION_SECRET),
  };
}
