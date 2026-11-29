import { handler } from "@/lib/server/http";
import { issueNonce } from "@/lib/server/session";

export const GET = handler(async () => ({ nonce: await issueNonce("siwe") }));
