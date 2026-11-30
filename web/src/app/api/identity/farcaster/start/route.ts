import { handler } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import { startChannel } from "@/lib/server/farcaster-channel";

/** Creates a Sign In With Farcaster request for the signed-in wallet and returns the QR/deep-link URL. */
export const POST = handler(async () => {
  const { address } = await requireSession();
  return startChannel(address);
});
