import { listAudit } from "@/server/admin/audit";
import { route } from "@/server/http/route";

export const GET = route({ access: "admin" }, async ({ db, user }) => ({ entries: await listAudit(db, user.schoolId) }));
