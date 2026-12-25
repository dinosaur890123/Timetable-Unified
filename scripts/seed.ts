/**
 * Fills the local database with a few hundred made-up people, for working on the admin pages: npm run seed. Stop the server first,
 * because only one thing can have the database open. It starts again from nothing every time. Sign in with the password "password":
 *
 *   owner@example.com      an owner, if ADMIN_EMAILS has them
 *   admin@example.com      an admin
 *   student@example.com    a student with both weeks
 */
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import { hashPassword } from "better-auth/crypto";
import { dice, makeFeedback, makeImports, makePeople } from "@/lib/client/fixtures/people";
import { schoolYearFor } from "@/lib/timetable/engine";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { sghs } from "@/lib/schools/sghs";
import { addDays, sydneyTime } from "@/lib/timetable/time";
import { getDb } from "@/server/db";
import { account, announcement, audit, dailyActive, feedback, importLog, importMonth, timetable, user } from "@/server/db/schema";
import { databaseUrl, isProduction, localDataDir } from "@/server/env";
import { MICROS_PER_CENT } from "@/server/import/models";
import { monthOf } from "@/server/time";

const main = async () => {
  if (isProduction() || databaseUrl()) throw new Error("This only fills the local database. Unset DATABASE_URL.");
  await rm(path.resolve(localDataDir(), "pglite"), { recursive: true, force: true });
  const db = await getDb();
  const now = Date.now();
  const today = sydneyTime().date;
  const year = schoolYearFor(sghs.defaults, today);
  const roll = dice(3);
  const schoolId = "sghs";

  const someone = (id: string, name: string, role: "student" | "admin", ago: number) => ({
    id, name, email: `${id}@example.com`, emailVerified: true, role, yearGroup: 9, disabled: false, hasTimetable: true, lastActiveAt: new Date(now - 3_600_000).toISOString(), createdAt: new Date(now - ago).toISOString(),
  });
  const known = [someone("owner", "Odette Fairweather", "student", 70 * 86_400_000), someone("admin", "Imogen Vale", "admin", 69 * 86_400_000), someone("student", "Priya Raman", "student", 40 * 86_400_000)];
  const crowd = makePeople(Number(process.env.SEED_PEOPLE ?? 240), now).filter((p) => !["priya.raman@example.com", "imogen.vale@example.com", "odette.fairweather@example.com"].includes(p.email));
  const people = [...known, ...crowd];

  await db.insert(user).values(people.map((p) => ({
    id: p.id, name: p.name, email: p.email, emailVerified: p.emailVerified, role: p.role, yearGroup: p.yearGroup, disabled: p.disabled, schoolId,
    prefs: p.id.startsWith("user-") && roll() < 0.03 ? { flipWeeks: true } : null, lastActiveAt: p.lastActiveAt ? new Date(p.lastActiveAt) : null, createdAt: new Date(p.createdAt),
  })));
  const password = await hashPassword("password");
  await db.insert(account).values(known.map((p) => ({ id: randomUUID(), accountId: p.id, providerId: "credential", userId: p.id, password })));

  const sample = sampleTimetable(year);
  const extra = (slotId: string) => ({ week: "A" as const, weekday: 2, slotId, subjectId: "visual-arts", teacher: "S Larkin", room: "101" });
  await db.insert(timetable).values(people.filter((p) => p.hasTimetable).map((p) => {
    const more = p.id.startsWith("user-") ? [...(roll() < 0.05 ? [extra("0")] : []), ...(roll() < 0.15 ? [extra("6")] : [])] : [];
    return { userId: p.id, data: { ...sample, lessons: [...sample.lessons, ...more] } };
  }));

  const idOf = new Map(people.map((p) => [p.email, p.id]));
  const runs = makeImports(crowd, now, { count: 140 });
  await db.insert(importLog).values(runs.map((r) => ({
    id: r.id, schoolId, userId: r.userEmail ? idOf.get(r.userEmail) : null, status: r.status, errorCode: r.errorCode, counted: r.status === "ok", model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens,
    costMicros: Math.round(r.costCents * MICROS_PER_CENT), durationMs: r.durationMs, issues: r.issues, createdAt: new Date(r.createdAt),
  })));
  const spentMicros = runs.filter((r) => monthOf(new Date(r.createdAt)) === monthOf()).reduce((n, r) => n + Math.round(r.costCents * MICROS_PER_CENT), 0);
  await db.insert(importMonth).values({ schoolId, month: monthOf(), spentMicros });
  await db.insert(dailyActive).values([92, 104, 121, 38, 31, 126, 133, 129, 118, 109, 41, 36, 138, 96].map((count, i) => ({ schoolId, date: addDays(today, i - 13), count })));

  await db.insert(feedback).values(makeFeedback(now).map((f) => ({ id: f.id, schoolId, userId: f.userEmail ? (idOf.get(f.userEmail) ?? "student") : null, kind: f.kind, message: f.message, page: f.page, status: f.status, createdAt: new Date(f.createdAt) })));
  await db.insert(announcement).values([
    { id: randomUUID(), schoolId, title: "Sport is on the lower oval today", body: "Meet at the gate straight after Lunch 2. Bring a hat.", tone: "info", startsAt: new Date(now - 4 * 3_600_000), endsAt: new Date(now + 7 * 3_600_000) },
    { id: randomUUID(), schoolId, title: "Welcome back", body: "", tone: "info", startsAt: new Date(now - 400 * 3_600_000), endsAt: new Date(now - 260 * 3_600_000) },
  ]);
  await db.insert(audit).values([
    { id: randomUUID(), schoolId, actorId: "admin", action: "settings.update", detail: "imports a day: 3 to 6", createdAt: new Date(now - 3 * 3_600_000) },
    { id: randomUUID(), schoolId, actorId: "owner", action: "user.disable", targetUserId: crowd.find((p) => p.disabled)?.id, createdAt: new Date(now - 50 * 3_600_000) },
  ]);
  console.log(`${people.length} people in ${path.resolve(localDataDir())}. Sign in as owner@, admin@ or student@example.com with "password".`);
  process.exit(0);
};

void main();
