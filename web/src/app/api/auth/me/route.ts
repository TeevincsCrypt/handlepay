import { handler } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { db } from "@/lib/server/db";

export const GET = handler(async () => {
  const s = await getSession();
  if (!s) return { address: null };
  const [user, identities] = await Promise.all([db().getUser(s.address), db().listIdentities(s.address)]);
  return { address: s.address, user, identities };
});
