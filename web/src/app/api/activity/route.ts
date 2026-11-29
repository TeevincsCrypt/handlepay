import { isAddress, getAddress } from "viem";
import { handler } from "@/lib/server/http";
import { HttpError } from "@/lib/server/session";
import { getActivity } from "@/lib/server/indexer";

/** Public on-chain activity for an address (the same data anyone can read on Etherscan). */
export const GET = handler(async (req: Request) => {
  const a = new URL(req.url).searchParams.get("address") ?? "";
  if (!isAddress(a)) throw new HttpError(400, "address required");
  return { items: await getActivity(getAddress(a)) };
});
