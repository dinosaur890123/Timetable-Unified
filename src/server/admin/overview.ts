import "server-only";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { AdminFeedback, AdminImport, AdminOverview } from "@/lib/api/contract";
import { addDays, sydneyTime, TIME_ZONE } from "@/lib/timetable/time";
import type { CurrentUser } from "../auth/session";
import type { Db } from "../db";
import { dailyActive, feedback, importLog, importMonth, schoolConfig, timetable, user } from "../db/schema";
import { emailWorks } from "../email";
import { ApiError } from "../http/errors";
import { importingWorks } from "../import/client";
import { MICROS_PER_CENT } from "../import/models";
import { settingsFrom } from "../school";
import { midnight, monthOf, startOfDay, startOfMonth } from "../time";
import { record } from "./audit";

type Numbers = {
  total: number;
  new_this_week: number;
  active_today: number;
  with_timetable: number;
  unconfirmed: number;
  imports_today: number;
  imports_month: number;
  imports_failed: number;
  spent: number;
  open_feedback: number;
  settings: unknown;
};

export const getOverview = async (db: Db, schoolId: string, now = new Date()): Promise<AdminOverview> => {
  const today = sydneyTime(now).date;
  const first = addDays(today, -13);
  const at = (date: Date) => sql`${date.toISOString()}::timestamptz`;
  const localDate = (column: typeof user.createdAt | typeof importLog.createdAt) => sql`(${column} at time zone ${TIME_ZONE}::text)::date`;
  const [numbers, daily] = await Promise.all([
    db.execute<Numbers>(sql`
      select
        (select count(*)::int from ${user} where ${eq(user.schoolId, schoolId)}) as total,
        (select count(*)::int from ${user} where ${eq(user.schoolId, schoolId)} and ${user.createdAt} >= ${at(midnight(addDays(today, -6)))}) as new_this_week,
        (select count(*)::int from ${user} where ${eq(user.schoolId, schoolId)} and ${user.lastActiveAt} >= ${at(startOfDay(now))}) as active_today,
        (select count(*)::int from ${timetable} join ${user} on ${user.id} = ${timetable.userId} where ${eq(user.schoolId, schoolId)}) as with_timetable,
        (select count(*)::int from ${user} where ${eq(user.schoolId, schoolId)} and ${eq(user.emailVerified, false)} and ${user.createdAt} >= ${at(midnight(addDays(today, -6)))}) as unconfirmed,
        (select count(*)::int from ${importLog} where ${eq(importLog.schoolId, schoolId)} and ${importLog.createdAt} >= ${at(startOfDay(now))}) as imports_today,
        (select count(*)::int from ${importLog} where ${eq(importLog.schoolId, schoolId)} and ${importLog.createdAt} >= ${at(startOfMonth(now))}) as imports_month,
        (select count(*)::int from ${importLog} where ${eq(importLog.schoolId, schoolId)} and ${importLog.status} = 'failed' and ${importLog.createdAt} >= ${at(startOfMonth(now))}) as imports_failed,
        (select coalesce(sum(${importMonth.spentMicros}), 0)::float8 from ${importMonth} where ${eq(importMonth.schoolId, schoolId)} and ${importMonth.month} = ${monthOf(now)}) as spent,
        (select count(*)::int from ${feedback} where ${eq(feedback.schoolId, schoolId)} and ${feedback.status} = 'open') as open_feedback,
        (select ${schoolConfig.settings} from ${schoolConfig} where ${eq(schoolConfig.schoolId, schoolId)}) as settings
    `),
    db.execute<{ date: string; signups: number; active: number; imports: number }>(sql`
      select to_char(day, 'YYYY-MM-DD') as date,
        (select count(*)::int from ${user} where ${eq(user.schoolId, schoolId)} and ${user.createdAt} >= ${at(midnight(first))} and ${localDate(user.createdAt)} = day::date) as signups,
        (select coalesce(sum(${dailyActive.count}), 0)::int from ${dailyActive} where ${eq(dailyActive.schoolId, schoolId)} and ${dailyActive.date} = day::date) as active,
        (select count(*)::int from ${importLog} where ${eq(importLog.schoolId, schoolId)} and ${importLog.createdAt} >= ${at(midnight(first))} and ${localDate(importLog.createdAt)} = day::date) as imports
      from generate_series(${first}::date, ${today}::date, interval '1 day') as day order by day
    `),
  ]);
  const n = numbers.rows[0];
  const settings = settingsFrom(n.settings);
  return {
    users: { total: n.total, newThisWeek: n.new_this_week, activeToday: n.active_today, withTimetable: n.with_timetable, unconfirmedThisWeek: n.unconfirmed },
    imports: {
      today: n.imports_today,
      thisMonth: n.imports_month,
      failedThisMonth: n.imports_failed,
      spendCents: n.spent / MICROS_PER_CENT,
      capCents: settings.monthlyCapCents,
      enabled: settings.importsEnabled,
    },
    daily: daily.rows.map(({ date, signups, active, imports }) => ({ date, signups, active, imports })),
    openFeedback: n.open_feedback,
    working: { email: emailWorks(), importing: importingWorks() },
  };
};

export const listImports = async (db: Db, schoolId: string): Promise<AdminImport[]> => {
  const rows = await db
    .select({ log: importLog, email: user.email })
    .from(importLog)
    .leftJoin(user, eq(user.id, importLog.userId))
    .where(and(eq(importLog.schoolId, schoolId), ne(importLog.status, "running")))
    .orderBy(desc(importLog.createdAt), desc(importLog.id))
    .limit(100);
  return rows.map(({ log, email }) => ({
    id: log.id,
    userEmail: email,
    status: log.status === "ok" ? "ok" : "failed",
    errorCode: log.errorCode,
    model: log.model,
    inputTokens: log.inputTokens,
    outputTokens: log.outputTokens,
    costCents: log.costMicros / MICROS_PER_CENT,
    durationMs: log.durationMs,
    issues: log.issues,
    createdAt: log.createdAt.toISOString(),
  }));
};

const feedbackRows = (db: Pick<Db, "select">) =>
  db
    .select({ row: feedback, name: user.name, email: user.email })
    .from(feedback)
    .leftJoin(user, eq(user.id, feedback.userId));
const toFeedback = ({ row, name, email }: { row: typeof feedback.$inferSelect; name: string | null; email: string | null }): AdminFeedback => ({
  id: row.id,
  userName: name,
  userEmail: email,
  kind: row.kind,
  message: row.message,
  page: row.page,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
});

export const listFeedback = async (db: Db, schoolId: string) =>
  (await feedbackRows(db).where(eq(feedback.schoolId, schoolId)).orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(300)).map(toFeedback);

export const setFeedbackStatus = (db: Db, actor: CurrentUser, id: string, status: "open" | "done"): Promise<AdminFeedback> =>
  db.transaction(async (tx) => {
    const mine = and(eq(feedback.id, id), eq(feedback.schoolId, actor.schoolId));
    const [changed] = await tx.update(feedback).set({ status }).where(mine).returning({ kind: feedback.kind });
    if (!changed) throw new ApiError("not_found", "That feedback isn't there any more.");
    await record(tx, actor, { action: status === "done" ? "feedback.done" : "feedback.reopen", target: `Feedback (${changed.kind})` });
    const [row] = await feedbackRows(tx).where(mine);
    return toFeedback(row);
  });
