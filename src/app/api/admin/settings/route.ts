import { z } from "zod";
import { adminSettingsSchema } from "@/lib/api/contract";
import { saveSettings } from "@/server/admin/school";
import { route } from "@/server/http/route";
import { getSettings } from "@/server/school";

export const GET = route({ access: "admin" }, async ({ user }) => ({ settings: await getSettings(user.schoolId) }));

export const PUT = route({ access: "admin", body: z.object({ settings: adminSettingsSchema }) }, async ({ db, user, body }) => ({
  settings: await saveSettings(db, user, body.settings),
}));
