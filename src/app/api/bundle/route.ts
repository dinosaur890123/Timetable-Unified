import { getBundle } from "@/server/bundle";
import { route } from "@/server/http/route";

export const GET = route({ access: "user" }, ({ db, user }) => getBundle(db, user));
