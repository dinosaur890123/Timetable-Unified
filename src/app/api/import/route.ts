import { route } from "@/server/http/route";
import { importPicture } from "@/server/import";

/** Reading a picture takes about ten seconds. This is the most it's ever given. */
export const maxDuration = 120;

// The daily limit is the one students meet. This one is for scripts, because attempts that fail don't use up the day's.
export const POST = route({ access: "user", limit: { name: "import", max: 20, seconds: 3600 } }, ({ db, user, request }) => importPicture(db, user, request));
