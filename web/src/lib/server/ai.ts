import "server-only";
import Groq from "groq-sdk";
import { z } from "zod/v4";
import { env } from "./env";
import { HttpError } from "./session";

/**
 * Structured instruction schema. The model can ONLY return this shape — never free text
 * that gets executed. Everything here is re-validated deterministically in plan.ts and
 * again by the contracts.
 */
const Recipient = z.object({
  type: z
    .enum(["farcaster", "telegram", "unspecified_handle", "address", "saved_wallet"])
    .describe("farcaster/telegram when the platform is explicit; unspecified_handle for a bare @name; saved_wallet for labels like 'savings'"),
  value: z.string().describe("Handle WITHOUT '@', a 0x address, or the saved-wallet label"),
});

export const InstructionSchema = z.object({
  action: z.enum(["send_payment", "split_incoming", "scheduled_payment", "manage_automation", "show_info", "unsupported"]),
  token: z.enum(["USDC", "OTHER"]).describe("HandlePay only supports USDC. Use OTHER if the user asks for another asset."),
  explanation: z.string().describe("One or two plain sentences, addressed to the user, describing exactly what will happen."),
  payment: z
    .object({ recipient: Recipient, amount: z.string().describe("Decimal USDC amount, e.g. '5' or '12.50'"), note: z.string().nullable() })
    .nullable(),
  split: z
    .object({
      trigger_min_amount: z.string().nullable().describe("Minimum incoming payment that triggers the rule, e.g. '100'. null = any amount"),
      legs: z.array(
        z.object({
          recipient: Recipient,
          percent: z.number().nullable().describe("Percent of each incoming payment, e.g. 20 for 20%"),
          fixed_amount: z.string().nullable().describe("Fixed USDC amount per trigger, e.g. '20'"),
        }),
      ),
      keep_remainder: z.boolean().describe("True if the user keeps whatever is not distributed"),
      max_per_execution: z.string().nullable(),
      total_cap: z.string().nullable(),
    })
    .nullable(),
  schedule: z
    .object({
      recipient: Recipient,
      amount: z.string(),
      frequency: z.enum(["daily", "weekly", "monthly", "custom"]),
      custom_interval_seconds: z.number().nullable(),
      weekday: z.enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]).nullable(),
      day_of_month: z.number().nullable(),
      time_utc: z.string().nullable().describe("HH:MM in UTC if the user gave a time"),
      max_executions: z.number().nullable(),
      total_cap: z.string().nullable(),
    })
    .nullable(),
  manage: z
    .object({
      operation: z.enum(["pause", "resume", "cancel"]),
      target_rule_id: z.number().nullable().describe("Rule id from the provided automation list, if one clearly matches"),
      target_description: z.string(),
    })
    .nullable(),
  clarification_question: z.string().nullable().describe("Ask this when the instruction is ambiguous or missing an amount/recipient"),
  requires_approval: z.boolean().describe("Always true for anything that moves money or changes an automation"),
});

export type Instruction = z.infer<typeof InstructionSchema>;

const SYSTEM = `You are the HandlePay payment assistant. HandlePay lets people pay and automate USDC payments on Ethereum Sepolia using verified Farcaster and Telegram handles. Reactive Network watches on-chain events and triggers the user's automations.

Your job is to translate one user message into a single structured instruction. You never sign or send anything yourself: the user reviews a preview and signs every transaction in their own wallet, and the smart contracts enforce every spending limit.

Action types:
- send_payment: a one-off payment now ("Send 5 USDC to @alice").
- split_incoming: a rule that runs whenever the user RECEIVES a HandlePay payment ("Whenever I receive 100 USDC, send 20 to @sarah", "Split every payment 70/20/10 into spending, savings and investments"). Each leg has either a percent or a fixed_amount, never both. Percent legs must add up to at most 100. If a leg goes to a wallet that is clearly the user's own spending wallet, still include it as a saved_wallet leg; the server will treat it as kept.
- scheduled_payment: a recurring payment on a time schedule ("Pay @designer 50 USDC every month", "every Friday").
- manage_automation: pause, resume or cancel one of the user's existing automations from the provided list.
- show_info: questions about balances, automations or how HandlePay works. Put the answer in explanation.
- unsupported: anything else (other tokens, swaps, loans, sending to an exchange, etc.). Explain kindly in explanation.

Recipients:
- "farcaster:@x", "on Farcaster", "fc user @x" → type farcaster. "telegram:@x", "on Telegram", "tg @x" → type telegram.
- A bare "@x" with no platform → unspecified_handle (the server checks which platform has a verified registration).
- Words like savings, investments, rent, spending → saved_wallet with that label (lowercase).
- A 0x address → address.
- Strip the leading "@" from handles and lowercase them.

Rules:
- Only USDC is supported. Amounts are decimal strings without currency symbols.
- Never invent amounts, recipients or limits the user did not state; leave optional fields null. If a required amount or recipient is missing, set clarification_question.
- Fill exactly the object that matches the action and set the others to null.
- requires_approval is true for every action that moves money or changes an automation.
- Keep explanation short, concrete and friendly; mention amounts, recipients and frequency.`;

/** JSON Schema for the instruction, shared by Groq structured outputs and the JSON-mode prompt. */
function instructionJsonSchema() {
  const schema = z.toJSONSchema(InstructionSchema) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}

const DEFAULT_MODEL = "openai/gpt-oss-120b";

/**
 * Natural language → structured instruction, using Groq.
 * 1. Prefer Groq Structured Outputs (json_schema) — enforced by the API on supported models.
 * 2. If the configured model doesn't support it, fall back to JSON mode with the schema in the prompt.
 * 3. Always validate with Zod; one corrective retry if the model's JSON doesn't match.
 * Nothing returned here is executed: plan.ts validates it again and the user signs every action.
 */
export async function parseInstruction(prompt: string, context: string): Promise<Instruction> {
  const groq = new Groq({ apiKey: env.groqKey() });
  const model = env.groqModel() || DEFAULT_MODEL;
  const schema = instructionJsonSchema();
  const reasoning = model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" as const } : {};
  const user = `<context>\n${context}\n</context>\n\n<user_message>\n${prompt}\n</user_message>`;

  const call = async (mode: "schema" | "json", extra: { role: "user" | "assistant"; content: string }[] = []) => {
    const res = await groq.chat.completions.create({
      model,
      temperature: 0,
      max_completion_tokens: 2000,
      ...reasoning,
      response_format:
        mode === "schema"
          ? { type: "json_schema", json_schema: { name: "payment_instruction", schema, strict: false } }
          : { type: "json_object" },
      messages: [
        {
          role: "system",
          content: mode === "schema" ? SYSTEM : `${SYSTEM}\n\nRespond with ONE JSON object only, matching this JSON Schema exactly:\n${JSON.stringify(schema)}`,
        },
        { role: "user", content: user },
        ...extra,
      ],
    });
    return res.choices[0]?.message?.content ?? "";
  };

  try {
    let mode: "schema" | "json" = "schema";
    let raw: string;
    try {
      raw = await call("schema");
    } catch (e) {
      // Model without json_schema support → JSON mode.
      if (e instanceof Groq.BadRequestError) {
        mode = "json";
        raw = await call("json");
      } else throw e;
    }
    let parsed = safeParse(raw);
    if (!parsed.ok) {
      raw = await call(mode, [
        { role: "assistant", content: raw },
        { role: "user", content: `That JSON did not match the schema (${parsed.error}). Reply again with only the corrected JSON object.` },
      ]);
      parsed = safeParse(raw);
    }
    if (!parsed.ok) throw new HttpError(502, "The assistant returned an unreadable instruction. Please rephrase and try again.");
    return parsed.value;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof Groq.RateLimitError) throw new HttpError(429, "The assistant is busy right now. Try again in a moment.");
    if (e instanceof Groq.AuthenticationError) throw new HttpError(503, "The AI provider rejected the server's GROQ_API_KEY.");
    if (e instanceof Groq.NotFoundError) throw new HttpError(503, `Groq model "${model}" is not available. Set GROQ_MODEL to a current model.`);
    if (e instanceof Groq.APIError) throw new HttpError(502, `AI provider error (${e.status ?? "network"}).`);
    throw e;
  }
}

function safeParse(raw: string): { ok: true; value: Instruction } | { ok: false; error: string } {
  let json: unknown;
  try {
    // Tolerate a fenced block in JSON mode.
    json = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, ""));
  } catch {
    return { ok: false, error: "invalid JSON" };
  }
  const r = InstructionSchema.safeParse(json);
  return r.success ? { ok: true, value: r.data } : { ok: false, error: r.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}
