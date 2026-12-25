import { getOverview } from "@/server/admin/overview";
import { route } from "@/server/http/route";

export const GET = route({ access: "admin" }, ({ db, user }) => getOverview(db, user.schoolId));
