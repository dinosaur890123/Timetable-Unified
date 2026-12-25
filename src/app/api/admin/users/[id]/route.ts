import { adminUserPatchSchema } from "@/lib/api/contract";
import { deleteUser, patchUser } from "@/server/admin/users";
import { route } from "@/server/http/route";

export const PATCH = route({ access: "admin", body: adminUserPatchSchema }, async ({ db, user, params, body }) => ({ user: await patchUser(db, user, params.id, body) }));

export const DELETE = route({ access: "admin" }, async ({ db, user, params }) => {
  await deleteUser(db, user, params.id);
});
