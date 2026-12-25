import "server-only";
import { eq } from "drizzle-orm";
import { siteFor } from "./auth/origins";
import type { CurrentUser } from "./auth/session";
import type { Db } from "./db";
import { account, announcement, announcementDismissal, feedback, importLog, session, task, timetable, user, verification } from "./db/schema";
import { toUser } from "./users";

/** Everything we hold about someone, as they'd want to read it. Passwords and session tokens stay out: a copy of those is only a risk. */
export const exportAccount = async (db: Db, person: CurrentUser, request: Request) => {
  const mine = person.id;
  const [timetables, tasks, messages, dismissed, imports, sessions, signIns] = await Promise.all([
    db.select({ timetable: timetable.data, updatedAt: timetable.updatedAt }).from(timetable).where(eq(timetable.userId, mine)),
    db
      .select({
        id: task.id,
        title: task.title,
        notes: task.notes,
        subjectId: task.subjectId,
        due: task.due,
        dueSlotId: task.dueSlotId,
        doneAt: task.doneAt,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
      })
      .from(task)
      .where(eq(task.userId, mine))
      .orderBy(task.createdAt),
    db
      .select({ kind: feedback.kind, message: feedback.message, page: feedback.page, status: feedback.status, createdAt: feedback.createdAt })
      .from(feedback)
      .where(eq(feedback.userId, mine))
      .orderBy(feedback.createdAt),
    db
      .select({ title: announcement.title })
      .from(announcementDismissal)
      .innerJoin(announcement, eq(announcement.id, announcementDismissal.announcementId))
      .where(eq(announcementDismissal.userId, mine)),
    db
      .select({ status: importLog.status, errorCode: importLog.errorCode, model: importLog.model, durationMs: importLog.durationMs, createdAt: importLog.createdAt })
      .from(importLog)
      .where(eq(importLog.userId, mine))
      .orderBy(importLog.createdAt),
    db
      .select({ signedInAt: session.createdAt, lastUsedAt: session.updatedAt, expiresAt: session.expiresAt, browser: session.userAgent })
      .from(session)
      .where(eq(session.userId, mine))
      .orderBy(session.createdAt),
    db.select({ method: account.providerId, addedAt: account.createdAt }).from(account).where(eq(account.userId, mine)),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    from: siteFor(request),
    account: { ...toUser(person), school: person.schoolId, lastActiveAt: person.lastActiveAt },
    signInMethods: signIns.map(({ method, addedAt }) => ({ method: method === "credential" ? "password" : method, addedAt })),
    signedInOn: sessions,
    timetable: timetables[0] ?? null,
    tasks,
    dismissedAnnouncements: dismissed.map(({ title }) => title),
    feedback: messages,
    screenshotImports: imports,
  };
};

/**
 * Removes someone and everything with them: sessions, sign-in methods, timetable, tasks, dismissals and feedback all go
 * with the account's own row. The import log keeps its costs, no longer attached to anyone.
 */
export const deleteAccount = (db: Db, userId: string) =>
  db.transaction(async (tx) => {
    await tx.delete(verification).where(eq(verification.value, userId));
    const deleted = await tx.delete(user).where(eq(user.id, userId)).returning({ id: user.id });
    return deleted.length > 0;
  });
