import { handler } from "@/lib/server/http";
import { issueNonce, requireSession } from "@/lib/server/session";

export const GET = handler(async () => {
  await requireSession();
  return { nonce: await issueNonce("siwf") };
});
