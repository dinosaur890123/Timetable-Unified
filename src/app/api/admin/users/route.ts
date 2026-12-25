import { listUsers } from "@/server/admin/users";
import { route } from "@/server/http/route";

export const GET = route({ access: "admin" }, ({ db, user, url: { searchParams } }) =>
  listUsers(db, user.schoolId, { query: searchParams.get("q") ?? "", cursor: searchParams.get("cursor"), show: searchParams.get("show") }),
);
