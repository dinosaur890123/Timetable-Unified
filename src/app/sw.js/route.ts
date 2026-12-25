import { workerSource } from "@/lib/client/worker-source";

/**
 * The service worker. It's a route so that every deploy has its own version stamped into it, which is how the browser knows
 * there's something new. Built once with the rest of the app and served as a file.
 */
export const dynamic = "force-static";

const version = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? String(Date.now());

export const GET = () =>
  new Response(workerSource(version), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" },
  });
