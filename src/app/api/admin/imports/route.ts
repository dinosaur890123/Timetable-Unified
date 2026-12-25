import { listImports } from "@/server/admin/overview";
import { route } from "@/server/http/route";

export const GET = route({ access: "admin" }, async ({ db, user }) => ({ imports: await listImports(db, user.schoolId) }));
