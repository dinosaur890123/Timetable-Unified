import "server-only";
import type { AdminSettings } from "@/lib/api/contract";
import type { SchoolData } from "@/lib/timetable/types";
import type { CurrentUser } from "../auth/session";
import type { Db } from "../db";
import { schoolConfig } from "../db/schema";
import { ApiError } from "../http/errors";
import { getSettings, rememberSettings } from "../school";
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

const summary = (before: SchoolData, after: SchoolData) => {
  const parts = (["schedules", "terms", "days"] as const).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  const names = { schedules: "bells", terms: "terms", days: "calendar days" };
  return parts.length ? `Changed ${parts.map((key) => names[key]).join(", ")}` : "Saved with no changes";
};

export const saveSchool = async (db: Db, actor: CurrentUser, school: SchoolData): Promise<SchoolData> => {
  checkSchool(school);
  const before = await getSchoolData(db, actor.schoolId);
  const updatedAt = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(schoolConfig).values({ schoolId: actor.schoolId, data: school, updatedAt }).onConflictDoUpdate({ target: schoolConfig.schoolId, set: { data: school, updatedAt } });
    await record(tx, actor, { action: "school.update", detail: summary(before, school) });
  });
  return school;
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
