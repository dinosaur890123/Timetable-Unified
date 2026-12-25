import { schoolForHost } from "@/lib/schools";
import { googleCredentials } from "@/server/env";
import { route } from "@/server/http/route";
import { recentSettings } from "@/server/school";

export const GET = route({ access: "public" }, async ({ request }) => {
  // Every visitor to the sign-in page asks this, so an answer up to half a minute old will do.
  const { signupsEnabled } = await recentSettings(schoolForHost(request.headers.get("host")).id, 30_000);
  return { google: googleCredentials() !== null, signups: signupsEnabled };
});
