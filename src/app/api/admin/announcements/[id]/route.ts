import { deleteAnnouncement, inputSchema, updateAnnouncement } from "@/server/admin/announcements";
import { route } from "@/server/http/route";

export const PATCH = route({ access: "admin", body: inputSchema.partial() }, async ({ db, user, params, body }) => ({
  announcement: await updateAnnouncement(db, user, params.id, body),
}));

export const DELETE = route({ access: "admin" }, async ({ db, user, params }) => {
  await deleteAnnouncement(db, user, params.id);
});
