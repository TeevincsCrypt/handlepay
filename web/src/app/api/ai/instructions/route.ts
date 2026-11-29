import { handler } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";

export const GET = handler(async () => {
  const { address } = await requireSession();
  return { instructions: await db().listAiInstructions(address, 30) };
});
