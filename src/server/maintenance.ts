import "server-only";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { addDays, sydneyTime } from "@/lib/timetable/time";
import type { CurrentUser } from "./auth/session";
import { background } from "./background";
import { getDb } from "./db";
import { audit, dailyActive, importLog, job, rateLimit, session, user, verification } from "./db/schema";
import { log } from "./log";
import { startOfDay } from "./time";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** "Last active" is written at most this often for each person, plus once when a new day starts. */
const VISIT_EVERY = 6 * HOUR;

/** Notes that someone is using the app, after they've had their answer. Most of the time there's nothing to write. */
export const recordVisit = (person: CurrentUser) => {
  const now = new Date();
  const today = startOfDay(now);
  const last = person.lastActiveAt;
  if (last && last >= today && now.getTime() - last.getTime() < VISIT_EVERY) return;
  background("visit", async () => {
    const db = await getDb();
    const [seen] = await db
      .update(user)
      .set({ lastActiveAt: now })
      .where(and(eq(user.id, person.id), or(isNull(user.lastActiveAt), lt(user.lastActiveAt, today))))
      .returning({ schoolId: user.schoolId });
    if (!seen) {
      // Someone we've already counted today.
      await db.update(user).set({ lastActiveAt: now }).where(and(eq(user.id, person.id), lt(user.lastActiveAt, new Date(now.getTime() - VISIT_EVERY))));
      return;
    }
    await db
      .insert(dailyActive)
      .values({ schoolId: seen.schoolId, date: sydneyTime(now).date, count: 1 })
      .onConflictDoUpdate({ target: [dailyActive.schoolId, dailyActive.date], set: { count: sql`${dailyActive.count} + 1` } });
    await tidyOnceADay(now);
  });
};

/** How long things are kept. docs/SETUP.md and the privacy page say the same. */
const KEEP = { importLog: 100 * DAY, audit: 365 * DAY, unconfirmed: 30 * DAY, dailyActive: 60 };

/**
 * Clears out what's no longer needed. The day's first visitors set it off, and only one of them gets to do it, so there's
 * no scheduled job to set up.
 */
const tidyOnceADay = async (now: Date) => {
  const db = await getDb();
  const [mine] = await db
    .insert(job)
    .values({ name: "tidy", ranAt: now })
    .onConflictDoUpdate({ target: job.name, set: { ranAt: now }, setWhere: lt(job.ranAt, new Date(now.getTime() - 20 * HOUR)) })
    .returning();
  if (mine) await tidy(now);
};

export const tidy = async (now = new Date()) => {
  const db = await getDb();
  const before = (age: number) => new Date(now.getTime() - age);
  await db.delete(session).where(lt(session.expiresAt, now));
  await db.delete(verification).where(lt(verification.expiresAt, now));
  await db.delete(rateLimit).where(lt(rateLimit.resetAt, now));
  await db.delete(importLog).where(lt(importLog.createdAt, before(KEEP.importLog)));
  await db.delete(audit).where(lt(audit.createdAt, before(KEEP.audit)));
  await db.delete(dailyActive).where(lt(dailyActive.date, addDays(sydneyTime(now).date, -KEEP.dailyActive)));
  // Someone who never confirmed their address may have had it typed in by somebody else.
  await db.delete(user).where(and(eq(user.emailVerified, false), lt(user.createdAt, before(KEEP.unconfirmed))));
  log.info("tidy");
};
