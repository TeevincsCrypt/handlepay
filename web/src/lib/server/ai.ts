import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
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

export async function parseInstruction(prompt: string, context: string): Promise<Instruction> {
  const client = new Anthropic({ apiKey: env.anthropicKey() });
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(InstructionSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: `<context>\n${context}\n</context>\n\n<user_message>\n${prompt}\n</user_message>` }],
    });
    if (response.stop_reason === "refusal") {
      throw new HttpError(422, "The assistant declined this request. Try rephrasing it as a payment instruction.");
    }
    if (!response.parsed_output) throw new HttpError(502, "The assistant returned an unreadable instruction. Please try again.");
    return response.parsed_output;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, "The assistant is busy right now. Try again in a moment.");
    if (e instanceof Anthropic.AuthenticationError) throw new HttpError(503, "The AI provider rejected the server's API key.");
    if (e instanceof Anthropic.APIError) throw new HttpError(502, `AI provider error (${e.status}).`);
    throw e;
  }
}
