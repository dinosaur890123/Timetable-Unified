import { schoolForHost } from "@/lib/schools";
import { googleCredentials } from "@/server/env";
import { route } from "@/server/http/route";
import { recentSettings } from "@/server/school";

export const GET = route({ access: "public" }, async ({ request }) => {
  // Anyone at all can ask this, so it mostly answers from memory and lets the database sleep. Signing up checks again.
  const { signupsEnabled } = await recentSettings(schoolForHost(request.headers.get("host")).id, 300_000);
  return { google: googleCredentials() !== null, signups: signupsEnabled };
});
