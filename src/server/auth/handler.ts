import "server-only";
import { ConfigError } from "../env";
import { readBytes } from "../http/body";
import { ApiError } from "../http/errors";
import { log } from "../log";
import { getAuth } from "./index";

/** Every auth form is a few short fields. */
const MAX_BYTES = 8_192;

/** Better Auth's own routes, in its own format (`{ code, message }`), because that's what its browser client expects. */
export const handleAuth = async (request: Request): Promise<Response> => {
  try {
    let checked = request;
    if (request.method !== "GET" && request.body) {
      const body = await readBytes(request, MAX_BYTES);
      checked = new Request(request.url, { method: request.method, headers: request.headers, body });
    }
    const auth = await getAuth();
    const response = await auth.handler(checked);
    if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof ApiError) return problem(413, "TOO_LARGE", error.message);
    log.error("auth.route", error);
    if (error instanceof ConfigError) return problem(503, "NOT_SET_UP", "Synchron isn't fully set up yet. Try again later.");
    return problem(500, "INTERNAL_SERVER_ERROR", "Something went wrong on our side. Try again in a minute.");
  }
};

const problem = (status: number, code: string, message: string) => Response.json({ code, message }, { status, headers: { "Cache-Control": "no-store" } });
