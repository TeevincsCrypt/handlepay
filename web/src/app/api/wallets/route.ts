import { z } from "zod/v4";
import { getAddress, isAddress } from "viem";
import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";

/** Saved wallets ("savings", "investments", …) the assistant can route payments to. */
export const GET = handler(async () => {
  const { address } = await requireSession();
  return { wallets: await db().listSavedWallets(address) };
});

const Body = z.object({ label: z.string().min(1).max(32), address: z.string() });
export const POST = handler(async (req: Request) => {
  const { address } = await requireSession();
  const b = Body.parse(await req.json());
  const label = b.label.trim().toLowerCase();
  if (!/^[a-z0-9 _-]+$/.test(label)) throw new HttpError(400, "Labels can use letters, numbers, spaces, - and _.");
  if (!isAddress(b.address)) throw new HttpError(400, "That isn't a valid wallet address.");
  return { wallet: await db().addSavedWallet({ wallet_address: address, label, address: getAddress(b.address) }) };
});

export const DELETE = handler(async (req: Request) => {
  const { address } = await requireSession();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id required");
  await db().removeSavedWallet(address, id);
  return { ok: true };
});
