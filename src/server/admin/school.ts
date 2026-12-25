import "server-only";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { AdminSchool, AdminSettings, SchoolUsage } from "@/lib/api/contract";
import { changesAsText, describeChanges } from "@/lib/timetable/changes";
import { sydneyTime } from "@/lib/timetable/time";
import type { SchoolData } from "@/lib/timetable/types";
import type { CurrentUser } from "../auth/session";
import type { Db } from "../db";
import { schoolConfig, timetable, user } from "../db/schema";
import { ApiError } from "../http/errors";
import { getSettings, rememberSettings, schoolDataFrom } from "../school";
import { getSchoolData } from "../timetables";
import { record } from "./audit";

const refuse = (message: string) => new ApiError("bad_request", message);
const repeated = (values: string[]) => values.find((value, i) => values.indexOf(value) !== i);

/** What the schemas can't see: whether the parts agree with each other. A mistake here would show up in every student's day. */
export const checkSchool = ({ schedules, terms, days }: SchoolData) => {
  if (schedules.length > 40 || terms.length > 40 || days.length > 600) throw refuse("That's more than a school needs. Take out some old terms or days.");
  if (repeated(schedules.map(({ id }) => id))) throw refuse("Two bell schedules share an id.");
  if (repeated(terms.map(({ id }) => id))) throw refuse("Two terms share an id.");
  const year = repeated(schedules.flatMap(({ yearGroups }) => [...new Set(yearGroups)].map(String)));
  if (year) throw refuse(`Year ${year} is in two bell schedules. Each year needs just one.`);

  const inOrder = [...terms].sort((a, b) => a.start.localeCompare(b.start));
  inOrder.forEach((term, i) => {
    for (const date of [term.start, term.end, term.weekOne]) if (!isRealDate(date)) throw refuse(`${date} in ${term.name} isn't a real date.`);
    if (new Date(`${term.weekOne}T00:00:00Z`).getUTCDay() !== 1) throw refuse(`Week 1 of ${term.name} has to start on a Monday.`);
    if (term.weekOne > term.end) throw refuse(`Week 1 of ${term.name} is after the term ends.`);
    if (i > 0 && term.start <= inOrder[i - 1].end) throw refuse(`${inOrder[i - 1].name} and ${term.name} overlap.`);
  });

  const known = new Set(schedules.map(({ id }) => id));
  for (const day of days) {
    if (!isRealDate(day.date)) throw refuse(`${day.date} isn't a real date.`);
    if (day.type === "bells" && !known.has(day.scheduleId ?? "")) throw refuse(`Choose which bells to use for "${day.label}".`);
  }
};

const isRealDate = (date: string) => {
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date);
};

/** The same copy always gets the same version, however its keys happen to be ordered. */
const versionOf = (school: SchoolData) => {
  const ordered = JSON.stringify(school, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value,
  );
  return createHash("sha256").update(ordered).digest("hex").slice(0, 24);
};

/** How many students each year has, and which slots they have classes in, so an admin can be told who a change touches. */
const getUsage = async (db: Db, schoolId: string, now = new Date()): Promise<SchoolUsage> => {
  const thisYear = Number(sydneyTime(now).date.slice(0, 4));
  const mine = eq(user.schoolId, schoolId);
  const [years, slots] = await Promise.all([
    db.execute<{ year: number; students: number; timetables: number; swapped: number }>(sql`
      select ${user.yearGroup} as year, count(*)::int as students, count(${timetable.userId})::int as timetables,
        (count(*) filter (where ${timetable.userId} is not null and ${user.prefs} ->> 'flipWeeks' = 'true'))::int as swapped
      from ${user} left join ${timetable} on ${timetable.userId} = ${user.id}
      where ${mine} and ${user.yearGroup} is not null group by 1 order by 1`),
    db.execute<{ year: number; slot: string; students: number }>(sql`
      select ${user.yearGroup} as year, lesson ->> 'slotId' as slot, count(distinct ${user.id})::int as students
      from ${timetable} join ${user} on ${user.id} = ${timetable.userId}
        cross join lateral jsonb_array_elements(case when jsonb_typeof(${timetable.data} -> 'lessons') = 'array' then ${timetable.data} -> 'lessons' else '[]'::jsonb end) as lesson
      where ${mine} and ${user.yearGroup} is not null and lesson ->> 'slotId' is not null
        and ${timetable.data} ->> 'yearGroup' = ${user.yearGroup}::text and ${timetable.data} ->> 'schoolYear' >= ${String(thisYear)}
      group by 1, 2 order by 1, 2`),
  ]);
  return {
    years: years.rows.map(({ year, students, timetables, swapped }) => ({ yearGroup: year, students, timetables, swapped })),
    slots: slots.rows.map(({ year, slot, students }) => ({ yearGroup: year, slotId: slot, students })),
  };
};

export const getSchoolForAdmin = async (db: Db, schoolId: string): Promise<AdminSchool> => {
  const [school, usage] = await Promise.all([getSchoolData(db, schoolId), getUsage(db, schoolId)]);
  return { school, version: versionOf(school), usage };
};

/** `version` is the copy the admin started from. If somebody has saved another since, nothing is written and they're told. */
export const saveSchool = async (db: Db, actor: CurrentUser, school: SchoolData, version?: string): Promise<Pick<AdminSchool, "school" | "version">> => {
  checkSchool(school);
  const { schoolId } = actor;
  await db.transaction(async (tx) => {
    await tx.insert(schoolConfig).values({ schoolId }).onConflictDoNothing(); // so there's always a row to hold
    const [row] = await tx.select({ data: schoolConfig.data }).from(schoolConfig).where(eq(schoolConfig.schoolId, schoolId)).for("update");
    const before = schoolDataFrom(schoolId, row.data);
    if (version !== undefined && version !== versionOf(before)) throw new ApiError("conflict", "Someone else has changed the bells and dates since you opened them.");
    await tx.update(schoolConfig).set({ data: school, updatedAt: new Date() }).where(eq(schoolConfig.schoolId, schoolId));
    await record(tx, actor, { action: "school.update", detail: changesAsText(describeChanges(before, school)) || "Saved with no changes" });
  });
  return { school, version: versionOf(school) };
};

const SETTING_NAMES: Record<keyof AdminSettings, string> = {
  signupsEnabled: "sign-ups",
  importsEnabled: "importing",
  monthlyCapCents: "monthly cap",
  importsPerDay: "imports a day",
};
const show = (key: keyof AdminSettings, value: number | boolean) => (typeof value === "boolean" ? (value ? "on" : "off") : key === "monthlyCapCents" ? `US$${(value / 100).toFixed(2)}` : String(value));

export const saveSettings = async (db: Db, actor: CurrentUser, settings: AdminSettings): Promise<AdminSettings> => {
  const before = await getSettings(actor.schoolId);
  const changes = (Object.keys(SETTING_NAMES) as (keyof AdminSettings)[])
    .filter((key) => before[key] !== settings[key])
    .map((key) => `${SETTING_NAMES[key]}: ${show(key, before[key])} to ${show(key, settings[key])}`);
  const updatedAt = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(schoolConfig).values({ schoolId: actor.schoolId, settings, updatedAt }).onConflictDoUpdate({ target: schoolConfig.schoolId, set: { settings, updatedAt } });
    await record(tx, actor, { action: "settings.update", detail: changes.join(", ") || "Saved with no changes" });
  });
  rememberSettings(actor.schoolId, settings);
  return settings;
};
