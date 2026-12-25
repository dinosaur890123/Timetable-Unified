import { profilePatchSchema } from "@/lib/api/contract";
import { route } from "@/server/http/route";
import { updateProfile } from "@/server/profile";

export const PATCH = route({ access: "user", body: profilePatchSchema }, async ({ db, user, body }) => ({ user: await updateProfile(db, user, body) }));
