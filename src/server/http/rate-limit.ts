import "server-only";
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { rateLimit } from "../db/schema";
import { authSecret } from "../env";
import { ApiError } from "./errors";

export type Rule = { max: number; seconds: number };
type Verdict = { allowed: boolean; retryAfter: number };

/** Turns an address or IP into something that can be counted without being kept. */
export const fingerprint = (value: string) => createHmac("sha256", authSecret()).update(value).digest("base64url").slice(0, 24);

/**
 * Counts against a limit in the database, in one statement, so it holds across every copy of the app and for requests
 * that arrive together. The window is fixed: hammering away doesn't push it back.
 */
export const consume = async (name: string, who: string, { max, seconds }: Rule): Promise<Verdict> => {
  const db = await getDb();
  const now = new Date();
  const resetAt = new Date(now.getTime() + seconds * 1000);
  const expired = sql`${rateLimit.resetAt} <= ${now.toISOString()}::timestamptz`;
  const [row] = await db
    .insert(rateLimit)
    .values({ key: `${name}:${fingerprint(who)}`, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
        resetAt: sql`case when ${expired} then excluded.reset_at else ${rateLimit.resetAt} end`,
      },
    })
    .returning();
  return { allowed: row.count <= max, retryAfter: Math.max(1, Math.ceil((row.resetAt.getTime() - now.getTime()) / 1000)) };
};

/**
 * The same, in this process's memory. For ordinary reads and saves, where a database write for each one would cost more
 * than it protects. Each copy of the app counts separately, so it's a brake, not a promise.
 */
const windows = new Map<string, { count: number; resetAt: number }>();
export const consumeInMemory = (name: string, who: string, { max, seconds }: Rule): Verdict => {
  const now = Date.now();
  if (windows.size > 10_000) for (const [key, entry] of windows) if (entry.resetAt <= now) windows.delete(key);
  const key = `${name}:${who}`;
  let entry = windows.get(key);
  if (!entry || entry.resetAt <= now) windows.set(key, (entry = { count: 0, resetAt: now + seconds * 1000 }));
  entry.count++;
  return { allowed: entry.count <= max, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
};

export const tooMany = (retryAfter: number) => new ApiError("rate_limited", `That's a lot at once. ${waitFor(retryAfter)}`, retryAfter);

const waitFor = (seconds: number) => {
  if (seconds < 90) return "Wait a minute and try again.";
  if (seconds < 5400) return `Try again in ${Math.ceil(seconds / 60)} minutes.`;
  return `Try again in ${Math.ceil(seconds / 3600)} hours.`;
};
