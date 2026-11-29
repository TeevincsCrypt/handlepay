import { z } from "zod/v4";
import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";
import { planFromInstruction } from "@/lib/server/plan";
import type { Instruction } from "@/lib/server/ai";
import type { AssistantResult } from "@/lib/actions";
import { publicClient } from "@/lib/server/chain";

/** Re-open an instruction (e.g. one created from Telegram). Re-validated against current chain state. */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<AssistantResult & { prompt: string }> => {
  const { address } = await requireSession();
  const { id } = await ctx.params;
  const row = (await db().listAiInstructions(address, 100)).find((r) => r.id === id);
  if (!row) throw new HttpError(404, "Instruction not found for this wallet.");
  const ins = row.parsed_instruction as Instruction;
  const { action, errors } = await planFromInstruction(ins, address);
  return { instructionId: row.id, prompt: row.original_prompt, explanation: ins.explanation, parsed: ins, action, errors, clarification: ins.clarification_question };
});

const Patch = z.object({ approval_status: z.enum(["approved", "rejected"]), transaction_hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional() });

/** Record the user's decision. An "approved" status requires a confirmed transaction from this wallet. */
export const PATCH = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { address } = await requireSession();
  const { id } = await ctx.params;
  const body = Patch.parse(await req.json());
  if (body.approval_status === "approved") {
    if (!body.transaction_hash) throw new HttpError(400, "transaction_hash required");
    const receipt = await publicClient.waitForTransactionReceipt({ hash: body.transaction_hash as `0x${string}`, timeout: 60_000 });
    if (receipt.from.toLowerCase() !== address.toLowerCase() || receipt.status !== "success") throw new HttpError(400, "Transaction not confirmed for this wallet.");
  }
  await db().updateAiInstruction(address, id, { approval_status: body.approval_status, transaction_hash: body.transaction_hash ?? null });
  return { ok: true };
});
