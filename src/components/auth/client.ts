import { createAuthClient } from "better-auth/react";

/** Seconds the server last asked us to wait, from a 429. */
let retryAfter = 0;

export const authClient = createAuthClient({
  // The pages decide where to go next, so the client doesn't navigate by itself.
  disableDefaultFetchPlugins: true,
  fetchOptions: {
    onError: ({ response }) => {
      retryAfter = Number(response.headers.get("X-Retry-After") ?? response.headers.get("Retry-After")) || 0;
    },
  },
});

export type Problem = { code: string; status: number; retryAfter: number };
type Reply<T> = { data: T | null; error: { status: number; code?: string } | null };

/** Runs a request and turns every way it can go wrong, no connection included, into a `Problem`. */
export const attempt = async <T>(request: () => Promise<Reply<T>>): Promise<{ data: T | null; problem: Problem | null }> => {
  retryAfter = 0;
  try {
    const { data, error } = await request();
    if (!error) return { data, problem: null };
    return { data: null, problem: { code: error.code ?? "", status: error.status, retryAfter } };
  } catch {
    return { data: null, problem: { code: "NO_CONNECTION", status: 0, retryAfter: 0 } };
  }
};
