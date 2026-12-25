import { z } from "zod";
import { setFeedbackStatus } from "@/server/admin/overview";
import { route } from "@/server/http/route";

export const PATCH = route({ access: "admin", body: z.object({ status: z.enum(["open", "done"]) }) }, async ({ db, user, params, body }) => ({
  feedback: await setFeedbackStatus(db, user, params.id, body.status),
}));
