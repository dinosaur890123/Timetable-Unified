import { adminSchoolPutSchema } from "@/lib/api/contract";
import { getSchoolForAdmin, saveSchool } from "@/server/admin/school";
import { route } from "@/server/http/route";

export const GET = route({ access: "admin" }, ({ db, user }) => getSchoolForAdmin(db, user.schoolId));

export const PUT = route({ access: "admin", body: adminSchoolPutSchema, maxBytes: 256_000 }, ({ db, user, body }) => saveSchool(db, user, body.school, body.version));
