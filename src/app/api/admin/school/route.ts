import { z } from "zod";
import { schoolDataSchema } from "@/lib/api/contract";
import { saveSchool } from "@/server/admin/school";
import { route } from "@/server/http/route";
import { getSchoolData } from "@/server/timetables";

export const GET = route({ access: "admin" }, async ({ db, user }) => ({ school: await getSchoolData(db, user.schoolId) }));

export const PUT = route({ access: "admin", body: z.object({ school: schoolDataSchema }), maxBytes: 256_000 }, async ({ db, user, body }) => ({
  school: await saveSchool(db, user, body.school),
}));
