import { z } from "zod/v4";
import { handler } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { parseInstruction } from "@/lib/server/ai";
import { assistantContext, planFromInstruction } from "@/lib/server/plan";
import { requireDeployed } from "@/lib/server/chain";
import { db } from "@/lib/server/db";
import type { AssistantResult } from "@/lib/actions";

const Body = z.object({ prompt: z.string().min(1).max(1000) });

/**
 * AI assistant endpoint: natural language → Claude structured instruction → deterministic
 * validation & on-chain resolution → executable preview. Nothing is executed here.
 */
export const POST = handler(async (req: Request): Promise<AssistantResult> => {
  const { address } = await requireSession();
  requireDeployed();
  const { prompt } = Body.parse(await req.json());
  const ins = await parseInstruction(prompt, await assistantContext(address));
  const { action, errors } = await planFromInstruction(ins, address);
  const row = await db().saveAiInstruction({
    wallet_address: address,
    source: "web",
    original_prompt: prompt,
    parsed_instruction: ins,
    validation_status: ins.clarification_question ? "needs_clarification" : errors.length || !action ? "invalid" : "valid",
    validation_errors: errors,
    approval_status: "pending",
    transaction_hash: null,
  });
  return { instructionId: row.id, explanation: ins.explanation, parsed: ins, action, errors, clarification: ins.clarification_question };
});
