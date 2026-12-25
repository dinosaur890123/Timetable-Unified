import "server-only";
import type { ApiErrorBody, ErrorCode } from "@/lib/api/contract";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  too_large: 413,
  unreadable_image: 422,
  not_a_timetable: 422,
  rate_limited: 429,
  internal: 500,
  imports_paused: 503,
  unavailable: 503,
};

/** Something the person can be told. `message` is shown to them as it is. */
export class ApiError extends Error {
  name = "ApiError";
  constructor(
    readonly code: ErrorCode,
    message: string,
    /** Seconds until it's worth trying again. */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export const errorResponse = ({ code, message, retryAfter }: ApiError) => {
  const body: ApiErrorBody = { error: { code, message, ...(retryAfter !== undefined && { retryAfter }) } };
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (retryAfter !== undefined) headers.set("Retry-After", String(retryAfter));
  return Response.json(body, { status: STATUS[code], headers });
};
