import "server-only";
import { and, count, eq, gte, lt, sql, sum } from "drizzle-orm";
import type { AdminSettings } from "@/lib/api/contract";
import { addDays, sydneyTime } from "@/lib/timetable/time";
import type { Db, Tx } from "../db";
import { importLog, importMonth } from "../db/schema";
import { ApiError } from "../http/errors";
import { midnight, monthOf, startOfDay } from "../time";
import { MICROS_PER_CENT } from "./models";

/**
 * Who may import, and what it costs. The most an import could cost is set aside before OpenAI is asked, while holding the
 * school's row for the month, so requests that arrive together can't each think there's room for one more.
 */

/** Longer than the route is allowed to run, so anything still "running" after this died on the way. */
const ABANDONED_MS = 5 * 60_000;

type Asker = { id: string; schoolId: string };

const lockMonth = async (tx: Tx, schoolId: string, month: string): Promise<number> => {
  await tx.insert(importMonth).values({ schoolId, month }).onConflictDoNothing();
  const [row] = await tx
    .select({ spent: importMonth.spentMicros })
    .from(importMonth)
    .where(and(eq(importMonth.schoolId, schoolId), eq(importMonth.month, month)))
    .for("update");
  return row.spent;
};

const spend = (tx: Tx, schoolId: string, month: string, micros: number) =>
  tx
    .update(importMonth)
    .set({ spentMicros: sql`${importMonth.spentMicros} + ${micros}` })
    .where(and(eq(importMonth.schoolId, schoolId), eq(importMonth.month, month)));

export const countToday = async (db: Tx, userId: string, now = new Date()): Promise<number> => {
  const [{ used }] = await db
    .select({ used: count() })
    .from(importLog)
    .where(and(eq(importLog.userId, userId), eq(importLog.counted, true), gte(importLog.createdAt, startOfDay(now))));
  return used;
};

type Opening = { asker: Asker; settings: AdminSettings; model: string; reserve: number };

/** Sets the money aside and returns the import's id, or explains why not. */
export const openImport = (db: Db, { asker, settings, model, reserve }: Opening, now = new Date()): Promise<string> =>
  db.transaction(async (tx) => {
    const month = monthOf(now);
    let spent = await lockMonth(tx, asker.schoolId, month);

    // One that never finished may still have been charged for, so it's written off at the most it could have cost.
    const abandoned = await tx
      .update(importLog)
      .set({ status: "failed", errorCode: "abandoned", counted: false })
      .where(and(eq(importLog.schoolId, asker.schoolId), eq(importLog.status, "running"), lt(importLog.createdAt, new Date(now.getTime() - ABANDONED_MS))))
      .returning({ cost: importLog.costMicros });
    const lost = abandoned.reduce((total, { cost }) => total + cost, 0);
    if (lost) {
      await spend(tx, asker.schoolId, month, lost);
      spent += lost;
    }

    const [running] = await tx
      .select({ mine: sql<boolean | null>`bool_or(${importLog.userId} = ${asker.id})`, held: sum(importLog.costMicros).mapWith(Number) })
      .from(importLog)
      .where(and(eq(importLog.schoolId, asker.schoolId), eq(importLog.status, "running")));
    if (running.mine) throw new ApiError("conflict", "You're already importing one. Give it a moment to finish.", 20);

    if ((await countToday(tx, asker.id, now)) >= settings.importsPerDay) {
      const tomorrow = midnight(addDays(sydneyTime(now).date, 1));
      throw new ApiError(
        "rate_limited",
        "That's all your imports for today. Try again tomorrow, or add your classes by hand.",
        Math.ceil((tomorrow.getTime() - now.getTime()) / 1000),
      );
    }
    if (spent + (running.held ?? 0) + reserve > settings.monthlyCapCents * MICROS_PER_CENT) {
      throw new ApiError("imports_paused", "Importing is having a rest until next month. You can add your classes by hand.");
    }

    const id = crypto.randomUUID();
    await tx
      .insert(importLog)
      .values({ id, schoolId: asker.schoolId, userId: asker.id, status: "running", counted: true, model, costMicros: reserve, createdAt: now });
    return id;
  });

type Outcome = {
  errorCode: string | null;
  counted: boolean;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  durationMs: number;
  issues: number;
};

/** Swaps the money set aside for what it really cost. */
export const closeImport = (db: Db, id: string, schoolId: string, startedAt: Date, outcome: Outcome) =>
  db.transaction(async (tx) => {
    const month = monthOf(startedAt);
    await lockMonth(tx, schoolId, month); // the same order as openImport, so the two never wait on each other
    const closed = await tx
      .update(importLog)
      .set({ ...outcome, status: outcome.errorCode ? "failed" : "ok" })
      .where(and(eq(importLog.id, id), eq(importLog.status, "running")))
      .returning({ id: importLog.id });
    if (closed.length) await spend(tx, schoolId, month, outcome.costMicros);
  });
