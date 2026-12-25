import { getBundle } from "@/server/bundle";
import { route } from "@/server/http/route";

// Neon's free plan sends 5 GB a month, for the whole school. This keeps one runaway tab from using it.
export const GET = route({ access: "user", brake: { name: "bundle", max: 300, seconds: 3600 } }, ({ db, user }) => getBundle(db, user));
