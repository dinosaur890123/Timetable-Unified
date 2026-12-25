import { exportAccount } from "@/server/account";
import { route } from "@/server/http/route";

export const GET = route({ access: "user", limit: { name: "export", max: 10, seconds: 3600 } }, async ({ db, user, request }) =>
  new Response(JSON.stringify(await exportAccount(db, user, request), null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="synchron.json"' },
  }),
);
