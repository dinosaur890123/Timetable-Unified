import { createAnnouncement, inputSchema, listAnnouncements } from "@/server/admin/announcements";
import { route } from "@/server/http/route";

export const GET = route({ access: "admin" }, async ({ db, user }) => ({ announcements: await listAnnouncements(db, user.schoolId) }));

export const POST = route({ access: "admin", body: inputSchema }, async ({ db, user, body }) => ({ announcement: await createAnnouncement(db, user, body) }));
