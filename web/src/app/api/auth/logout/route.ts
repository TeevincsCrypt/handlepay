import { handler } from "@/lib/server/http";
import { clearSession } from "@/lib/server/session";

export const POST = handler(async () => {
  await clearSession();
  return { ok: true };
});
