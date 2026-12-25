import { z } from "zod";
import { deleteAccount } from "@/server/account";
import { clearSessionCookies } from "@/server/auth/session";
import { route } from "@/server/http/route";

export const DELETE = route({ access: "user", body: z.object({ confirm: z.literal("DELETE") }) }, async ({ db, user, request }) => {
  await deleteAccount(db, user.id);
  return new Response(null, { status: 204, headers: await clearSessionCookies(request.headers) });
});
