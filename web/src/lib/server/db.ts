import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { env } from "./env";

/**
 * Application database: profiles, linked identities, Telegram link codes, saved wallets,
 * AI instructions and indexed transactions. It is NOT the source of truth for funds or
 * authorization — the contracts are. Backed by Supabase (see /supabase/schema.sql); in local
 * development without Supabase it falls back to a JSON file in web/.data/ (never in production).
 */

export type IdentityRow = {
  id: string;
  wallet_address: string;
  platform: "farcaster" | "telegram";
  platform_user_id: string;
  normalized_handle: string;
  display_name: string | null;
  avatar_url: string | null;
  verification_status: "verified" | "registered" | "revoked";
  verified_at: string;
  metadata: Record<string, unknown>;
};

export type UserRow = {
  wallet_address: string;
  display_name: string | null;
  avatar_url: string | null;
  notification_prefs: { telegram_payments: boolean; telegram_automations: boolean };
  created_at: string;
};

export type SavedWalletRow = { id: string; wallet_address: string; label: string; address: string; created_at: string };

export type AiInstructionRow = {
  id: string;
  wallet_address: string;
  source: "web" | "telegram";
  original_prompt: string;
  parsed_instruction: unknown;
  validation_status: "valid" | "invalid" | "needs_clarification";
  validation_errors: string[];
  approval_status: "pending" | "approved" | "rejected";
  transaction_hash: string | null;
  created_at: string;
};

export type PaymentTxRow = {
  id: string;
  transaction_hash: string;
  sender_wallet: string;
  recipient_wallet: string;
  recipient_identity: string | null;
  token_address: string;
  amount: string;
  chain_id: number;
  status: "confirmed" | "failed";
  created_at: string;
};

type LinkCodeRow = { code_hash: string; wallet_address: string; expires_at: string; used_at: string | null };

type FileDb = {
  users: UserRow[];
  linked_identities: IdentityRow[];
  link_codes: LinkCodeRow[];
  saved_wallets: SavedWalletRow[];
  ai_instructions: AiInstructionRow[];
  payment_transactions: PaymentTxRow[];
  notified: string[];
};

const lc = (s: string) => s.toLowerCase();

/** Turn Supabase/PostgREST errors into setup hints an operator can act on. */
function dbErrorMessage(error: unknown): string {
  const msg = (error as { message?: string })?.message ?? String(error);
  if (/invalid path specified/i.test(msg)) return "Database error: SUPABASE_URL looks wrong — it should be just https://<project>.supabase.co.";
  if (/invalid api key|jwt|apikey/i.test(msg)) return "Database error: SUPABASE_SERVICE_ROLE_KEY is invalid — copy the service_role key from Supabase → Project Settings → API.";
  if (/relation .* does not exist|could not find the table/i.test(msg)) return "Database error: tables are missing — run supabase/schema.sql in the Supabase SQL Editor.";
  if (/permission denied|row-level security/i.test(msg)) {
    return `Database error: permission denied (${msg}). Run the GRANT statements at the end of supabase/schema.sql in the Supabase SQL Editor, and make sure SUPABASE_SERVICE_ROLE_KEY is the service_role/secret key.`;
  }
  return `Database error: ${msg}`;
}
const now = () => new Date().toISOString();
export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");

// ------------------------------------------------------------------ backends

interface Store {
  getUser(wallet: string): Promise<UserRow | null>;
  upsertUser(u: Partial<UserRow> & { wallet_address: string }): Promise<UserRow>;
  listIdentities(wallet: string): Promise<IdentityRow[]>;
  findIdentity(platform: string, handle: string): Promise<IdentityRow | null>;
  findIdentityByPlatformUser(platform: string, platformUserId: string): Promise<IdentityRow | null>;
  upsertIdentity(i: Omit<IdentityRow, "id">): Promise<IdentityRow>;
  removeIdentity(wallet: string, platform: string): Promise<void>;
  createLinkCode(row: LinkCodeRow): Promise<void>;
  consumeLinkCode(codeHash: string): Promise<LinkCodeRow | null>;
  listSavedWallets(wallet: string): Promise<SavedWalletRow[]>;
  addSavedWallet(row: Omit<SavedWalletRow, "id" | "created_at">): Promise<SavedWalletRow>;
  removeSavedWallet(wallet: string, id: string): Promise<void>;
  saveAiInstruction(row: Omit<AiInstructionRow, "id" | "created_at">): Promise<AiInstructionRow>;
  updateAiInstruction(wallet: string, id: string, patch: Partial<AiInstructionRow>): Promise<void>;
  listAiInstructions(wallet: string, limit: number): Promise<AiInstructionRow[]>;
  recordPayment(row: Omit<PaymentTxRow, "id" | "created_at">): Promise<void>;
  markNotified(key: string): Promise<boolean>; // true if newly marked
}

class SupabaseStore implements Store {
  constructor(private sb: SupabaseClient) {}
  private async one<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T | null> {
    const { data, error } = await p;
    if (error) throw new Error(dbErrorMessage(error));
    return data;
  }
  async getUser(w: string) {
    return this.one<UserRow>(this.sb.from("users").select("*").eq("wallet_address", lc(w)).maybeSingle());
  }
  async upsertUser(u: Partial<UserRow> & { wallet_address: string }) {
    const row = { ...u, wallet_address: lc(u.wallet_address) };
    return (await this.one<UserRow>(this.sb.from("users").upsert(row, { onConflict: "wallet_address" }).select().single()))!;
  }
  async listIdentities(w: string) {
    return (await this.one<IdentityRow[]>(this.sb.from("linked_identities").select("*").eq("wallet_address", lc(w)))) ?? [];
  }
  async findIdentity(platform: string, handle: string) {
    return this.one<IdentityRow>(
      this.sb.from("linked_identities").select("*").eq("platform", platform).eq("normalized_handle", handle).maybeSingle(),
    );
  }
  async findIdentityByPlatformUser(platform: string, uid: string) {
    return this.one<IdentityRow>(
      this.sb.from("linked_identities").select("*").eq("platform", platform).eq("platform_user_id", uid).maybeSingle(),
    );
  }
  async upsertIdentity(i: Omit<IdentityRow, "id">) {
    // The profile row must exist first (linked_identities.wallet_address → users). Never overwrites it.
    const { error: userErr } = await this.sb
      .from("users")
      .upsert({ wallet_address: lc(i.wallet_address) }, { onConflict: "wallet_address", ignoreDuplicates: true });
    if (userErr) throw new Error(dbErrorMessage(userErr));
    // One row per (platform, platform_user_id); a handle can only be held by one account.
    await this.sb.from("linked_identities").delete().eq("platform", i.platform).eq("normalized_handle", i.normalized_handle).neq("platform_user_id", i.platform_user_id);
    await this.sb.from("linked_identities").delete().eq("platform", i.platform).eq("wallet_address", lc(i.wallet_address)).neq("platform_user_id", i.platform_user_id);
    const row = { ...i, wallet_address: lc(i.wallet_address) };
    return (await this.one<IdentityRow>(
      this.sb.from("linked_identities").upsert(row, { onConflict: "platform,platform_user_id" }).select().single(),
    ))!;
  }
  async removeIdentity(w: string, platform: string) {
    await this.one(this.sb.from("linked_identities").delete().eq("wallet_address", lc(w)).eq("platform", platform));
  }
  async createLinkCode(row: LinkCodeRow) {
    await this.one(this.sb.from("telegram_link_codes").insert({ ...row, wallet_address: lc(row.wallet_address) }));
  }
  async consumeLinkCode(codeHash: string) {
    // Atomic single-use: only an unused, unexpired code is updated.
    const { data, error } = await this.sb
      .from("telegram_link_codes")
      .update({ used_at: now() })
      .eq("code_hash", codeHash)
      .is("used_at", null)
      .gt("expires_at", now())
      .select()
      .maybeSingle();
    if (error) throw new Error(dbErrorMessage(error));
    return data as LinkCodeRow | null;
  }
  async listSavedWallets(w: string) {
    return (await this.one<SavedWalletRow[]>(this.sb.from("saved_wallets").select("*").eq("wallet_address", lc(w)).order("created_at"))) ?? [];
  }
  async addSavedWallet(row: Omit<SavedWalletRow, "id" | "created_at">) {
    return (await this.one<SavedWalletRow>(
      this.sb.from("saved_wallets").upsert({ ...row, wallet_address: lc(row.wallet_address) }, { onConflict: "wallet_address,label" }).select().single(),
    ))!;
  }
  async removeSavedWallet(w: string, id: string) {
    await this.one(this.sb.from("saved_wallets").delete().eq("wallet_address", lc(w)).eq("id", id));
  }
  async saveAiInstruction(row: Omit<AiInstructionRow, "id" | "created_at">) {
    return (await this.one<AiInstructionRow>(
      this.sb.from("ai_instructions").insert({ ...row, wallet_address: lc(row.wallet_address) }).select().single(),
    ))!;
  }
  async updateAiInstruction(w: string, id: string, patch: Partial<AiInstructionRow>) {
    await this.one(this.sb.from("ai_instructions").update(patch).eq("wallet_address", lc(w)).eq("id", id));
  }
  async listAiInstructions(w: string, limit: number) {
    return (await this.one<AiInstructionRow[]>(
      this.sb.from("ai_instructions").select("*").eq("wallet_address", lc(w)).order("created_at", { ascending: false }).limit(limit),
    )) ?? [];
  }
  async recordPayment(row: Omit<PaymentTxRow, "id" | "created_at">) {
    await this.one(this.sb.from("payment_transactions").upsert(row, { onConflict: "transaction_hash" }));
  }
  async markNotified(key: string) {
    const { error } = await this.sb.from("notifications_sent").insert({ key });
    return !error;
  }
}

class FileStore implements Store {
  private file = path.join(process.cwd(), ".data", "db.json");
  private lock: Promise<unknown> = Promise.resolve();
  private async read(): Promise<FileDb> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8"));
    } catch {
      return { users: [], linked_identities: [], link_codes: [], saved_wallets: [], ai_instructions: [], payment_transactions: [], notified: [] };
    }
  }
  private async tx<T>(fn: (db: FileDb) => T): Promise<T> {
    const run = this.lock.then(async () => {
      const db = await this.read();
      const out = fn(db);
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.writeFile(this.file, JSON.stringify(db, null, 2));
      return out;
    });
    this.lock = run.catch(() => {});
    return run;
  }
  async getUser(w: string) {
    return (await this.read()).users.find((u) => u.wallet_address === lc(w)) ?? null;
  }
  async upsertUser(u: Partial<UserRow> & { wallet_address: string }) {
    return this.tx((db) => {
      const w = lc(u.wallet_address);
      let row = db.users.find((x) => x.wallet_address === w);
      if (!row) {
        row = { wallet_address: w, display_name: null, avatar_url: null, notification_prefs: { telegram_payments: true, telegram_automations: true }, created_at: now() };
        db.users.push(row);
      }
      Object.assign(row, { ...u, wallet_address: w });
      return row;
    });
  }
  async listIdentities(w: string) {
    return (await this.read()).linked_identities.filter((i) => i.wallet_address === lc(w));
  }
  async findIdentity(platform: string, handle: string) {
    return (await this.read()).linked_identities.find((i) => i.platform === platform && i.normalized_handle === handle) ?? null;
  }
  async findIdentityByPlatformUser(platform: string, uid: string) {
    return (await this.read()).linked_identities.find((i) => i.platform === platform && i.platform_user_id === uid) ?? null;
  }
  async upsertIdentity(i: Omit<IdentityRow, "id">) {
    return this.tx((db) => {
      const w = lc(i.wallet_address);
      db.linked_identities = db.linked_identities.filter(
        (x) =>
          !(x.platform === i.platform && x.platform_user_id !== i.platform_user_id && (x.normalized_handle === i.normalized_handle || x.wallet_address === w)),
      );
      let row = db.linked_identities.find((x) => x.platform === i.platform && x.platform_user_id === i.platform_user_id);
      if (!row) {
        row = { ...i, id: randomUUID(), wallet_address: w };
        db.linked_identities.push(row);
      } else Object.assign(row, { ...i, wallet_address: w });
      return row;
    });
  }
  async removeIdentity(w: string, platform: string) {
    await this.tx((db) => {
      db.linked_identities = db.linked_identities.filter((x) => !(x.wallet_address === lc(w) && x.platform === platform));
    });
  }
  async createLinkCode(row: LinkCodeRow) {
    await this.tx((db) => void db.link_codes.push({ ...row, wallet_address: lc(row.wallet_address) }));
  }
  async consumeLinkCode(codeHash: string) {
    return this.tx((db) => {
      const r = db.link_codes.find((c) => c.code_hash === codeHash && !c.used_at && c.expires_at > now());
      if (!r) return null;
      r.used_at = now();
      return { ...r };
    });
  }
  async listSavedWallets(w: string) {
    return (await this.read()).saved_wallets.filter((s) => s.wallet_address === lc(w));
  }
  async addSavedWallet(row: Omit<SavedWalletRow, "id" | "created_at">) {
    return this.tx((db) => {
      db.saved_wallets = db.saved_wallets.filter((s) => !(s.wallet_address === lc(row.wallet_address) && s.label === row.label));
      const r = { ...row, wallet_address: lc(row.wallet_address), id: randomUUID(), created_at: now() };
      db.saved_wallets.push(r);
      return r;
    });
  }
  async removeSavedWallet(w: string, id: string) {
    await this.tx((db) => {
      db.saved_wallets = db.saved_wallets.filter((s) => !(s.wallet_address === lc(w) && s.id === id));
    });
  }
  async saveAiInstruction(row: Omit<AiInstructionRow, "id" | "created_at">) {
    return this.tx((db) => {
      const r = { ...row, wallet_address: lc(row.wallet_address), id: randomUUID(), created_at: now() };
      db.ai_instructions.push(r);
      return r;
    });
  }
  async updateAiInstruction(w: string, id: string, patch: Partial<AiInstructionRow>) {
    await this.tx((db) => {
      const r = db.ai_instructions.find((x) => x.id === id && x.wallet_address === lc(w));
      if (r) Object.assign(r, patch);
    });
  }
  async listAiInstructions(w: string, limit: number) {
    return (await this.read()).ai_instructions.filter((x) => x.wallet_address === lc(w)).reverse().slice(0, limit);
  }
  async recordPayment(row: Omit<PaymentTxRow, "id" | "created_at">) {
    await this.tx((db) => {
      if (!db.payment_transactions.some((p) => p.transaction_hash === row.transaction_hash)) {
        db.payment_transactions.push({ ...row, id: randomUUID(), created_at: now() });
      }
    });
  }
  async markNotified(key: string) {
    return this.tx((db) => {
      if (db.notified.includes(key)) return false;
      db.notified.push(key);
      return true;
    });
  }
}

let store: Store | null = null;
export function db(): Store {
  if (store) return store;
  const url = env.supabaseUrl();
  const key = env.supabaseKey();
  if (url && key) {
    store = new SupabaseStore(createClient(url, key, { auth: { persistSession: false } }));
  } else {
    if (process.env.NODE_ENV === "production" && !process.env.HANDLEPAY_ALLOW_FILE_DB) {
      throw new Error("Database not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    }
    store = new FileStore();
  }
  return store;
}
