import { z } from "zod/v4";
import { decodeEventLog } from "viem";
import { handler } from "@/lib/server/http";
import { HttpError, requireSession } from "@/lib/server/session";
import { publicClient, requireDeployed } from "@/lib/server/chain";
import { handlePayRouterAbi } from "@/lib/abi";
import { db } from "@/lib/server/db";
import { chain } from "@/lib/config";

const Body = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

/** Index a payment the user just sent — only after reading the real receipt from the chain. */
export const POST = handler(async (req: Request) => {
  const { address } = await requireSession();
  const { router } = requireDeployed();
  const { txHash } = Body.parse(await req.json());
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash as `0x${string}`, timeout: 90_000 });
  const log = receipt.logs.find((l) => l.address.toLowerCase() === router.toLowerCase());
  if (!log) throw new HttpError(400, "No HandlePay payment in this transaction.");
  const ev = decodeEventLog({ abi: handlePayRouterAbi, data: log.data, topics: log.topics, eventName: "PaymentSent" });
  if (ev.args.from.toLowerCase() !== address.toLowerCase()) throw new HttpError(403, "This payment was not sent by your wallet.");
  await db().recordPayment({
    transaction_hash: txHash,
    sender_wallet: ev.args.from.toLowerCase(),
    recipient_wallet: ev.args.to.toLowerCase(),
    recipient_identity: ev.args.identityId,
    token_address: ev.args.token.toLowerCase(),
    amount: ev.args.amount.toString(),
    chain_id: chain.id,
    status: receipt.status === "success" ? "confirmed" : "failed",
  });
  return { paymentId: ev.args.paymentId.toString(), status: receipt.status };
});
