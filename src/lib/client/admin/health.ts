import type { AdminImport, AdminOverview, SchoolUsage } from "@/lib/api/contract";
import { termName } from "@/lib/timetable/changes";
import { supportedYears } from "@/lib/timetable/engine";
import { addDays, daysBetween } from "@/lib/timetable/time";
import type { SchoolData } from "@/lib/timetable/types";
import { dayMonth, longDate, plural } from "../format";
import { reasonFor } from "./imports";
import { sortTerms, weekNow } from "./school";
import { dollars } from "./words";

/** Whether anything needs someone. Worst first. Pure, so every warning can be tested. */

export type Matter = { id: string; tone: "danger" | "warn" | "info"; text: string; action?: { label: string; href: string } };

type Sources = { overview: AdminOverview; school: SchoolData; usage: SchoolUsage; imports: AdminImport[]; now: number; today: string };

const HOUR = 3_600_000;
const NEAR_CAP = 0.75;
const RUNNING_OUT = 60;
/** How far ahead a term has to be before it's too early to ask about its weeks. */
const ASK_AHEAD = 45;

const failed = (list: AdminImport[]) => list.filter((i) => i.status === "failed");

/** The last few imports going wrong much more often than the ones before them. */
export const failureJump = (imports: AdminImport[], now: number): { failed: number; of: number; reason: string } | null => {
  const recent = imports.filter((i) => now - Date.parse(i.createdAt) < 72 * HOUR).slice(0, 10);
  const bad = failed(recent);
  if (recent.length < 4 || bad.length < 3 || bad.length / recent.length < 0.4) return null;
  const earlier = imports.slice(recent.length, recent.length + 50);
  if (earlier.length >= 5 && bad.length / recent.length < 2 * (failed(earlier).length / earlier.length)) return null;
  const counts = new Map<string, number>();
  for (const { errorCode } of bad) counts.set(reasonFor(errorCode).short, (counts.get(reasonFor(errorCode).short) ?? 0) + 1);
  const [reason] = [...counts].sort((a, b) => b[1] - a[1])[0];
  return { failed: bad.length, of: recent.length, reason };
};

const letters = ({ school, usage, today }: Sources): Matter | null => {
  const week = weekNow(school, today);
  if (!week || week.checked || daysBetween(today, week.date) > ASK_AHEAD) return null;
  const timetables = usage.years.reduce((n, y) => n + y.timetables, 0);
  const swapped = usage.years.reduce((n, y) => n + y.swapped, 0);
  const many = timetables >= 5 && swapped / timetables >= 0.2;
  const claim = week.current ? `This week is showing as week ${week.letter}` : `${termName(week.term)} starts on week ${week.letter}`;
  return {
    id: "letter", tone: "warn",
    text: many ? `${claim}, but ${swapped} of ${timetables} students have swapped their weeks. It may be the wrong way round.` : `${claim}. That’s a guess until someone checks it.`,
    action: { label: "Check it", href: "/admin/bells" },
  };
};

const money = ({ overview: { imports, working }, today }: Sources): Matter[] => {
  const { spendCents, capCents, enabled } = imports;
  const nextMonth = `${addDays(`${today.slice(0, 7)}-28`, 4).slice(0, 7)}-01`;
  if (!working.importing) return [{ id: "import-key", tone: "warn", text: "Importing isn’t set up, so students can only add classes by hand. It needs an OpenAI key in Vercel." }];
  if (!enabled) return [{ id: "paused", tone: "warn", text: "Importing is switched off. Students can only add classes by hand.", action: { label: "Settings", href: "/admin/settings" } }];
  if (spendCents >= capCents) return [{ id: "cap", tone: "danger", text: `Importing has stopped, because this month’s ${dollars(capCents)} is spent. It starts again on ${dayMonth(nextMonth)}.`, action: { label: "Change the cap", href: "/admin/settings" } }];
  if (spendCents < capCents * NEAR_CAP) return [];
  const left = daysBetween(today, nextMonth);
  return [{ id: "near-cap", tone: "warn", text: `${dollars(spendCents)} of this month’s ${dollars(capCents)} for importing is spent, with ${plural(left, "day")} to go.`, action: { label: "Change the cap", href: "/admin/settings" } }];
};

const calendar = ({ school, usage, today }: Sources): Matter[] => {
  const matters: Matter[] = [];
  const open = supportedYears(school);
  for (const year of usage.years) {
    if (!year.students || open.includes(year.yearGroup)) continue;
    matters.push({ id: `bells-${year.yearGroup}`, tone: "danger", text: `Year ${year.yearGroup} has no bells, so ${plural(year.students, "student sees", "students see")} a blank day.`, action: { label: "Add bells", href: "/admin/bells" } });
  }
  if (!open.length) matters.push({ id: "bells", tone: "danger", text: "No year has any bells, so nobody can use Synchron.", action: { label: "Add bells", href: "/admin/bells" } });
  const last = sortTerms(school.terms).at(-1);
  const action = { label: "Add a term", href: "/admin/bells#terms" };
  if (!last || last.end < today) matters.push({ id: "terms", tone: "danger", text: "There are no more term dates, so nobody has any classes showing.", action });
  else if (daysBetween(today, last.end) <= RUNNING_OUT) matters.push({ id: "terms", tone: "warn", text: `The term dates run out on ${longDate(last.end)}.`, action });
  return matters;
};

const accounts = ({ overview: { users, working } }: Sources): Matter[] => {
  if (!working.email) return [{ id: "email", tone: "danger", text: "Emails aren’t going out, so nobody new can get in and nobody can reset a password. Check Resend." }];
  const { newThisWeek, unconfirmedThisWeek: stuck } = users;
  if (stuck < 5 || stuck / newThisWeek < 0.3) return [];
  return [{ id: "stuck", tone: "warn", text: `${stuck} of this week’s ${newThisWeek} sign-ups never opened their email. It may be going to junk, or Resend’s 100 a day may have run out.`, action: { label: "See who", href: "/admin/people?show=unconfirmed" } }];
};

export const mattersFor = (sources: Sources): Matter[] => {
  const { overview, imports, now } = sources;
  const jump = failureJump(imports, now);
  const all = [
    ...accounts(sources),
    ...calendar(sources),
    ...money(sources),
    jump && ({ id: "failing", tone: "warn", text: `${jump.failed} of the last ${jump.of} imports failed, mostly because ${jump.reason}.`, action: { label: "See them", href: "/admin/imports" } } satisfies Matter),
    letters(sources),
    overview.openFeedback > 0 && ({ id: "feedback", tone: "info", text: `${plural(overview.openFeedback, "message")} from students to read.`, action: { label: "Read", href: "/admin/feedback" } } satisfies Matter),
  ].filter((m): m is Matter => Boolean(m));
  const order = { danger: 0, warn: 1, info: 2 };
  return all.sort((a, b) => order[a.tone] - order[b.tone]);
};

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
/** The page's title is the answer. */
export const verdict = (matters: Matter[]): string => {
  const serious = matters.filter((m) => m.tone === "danger").length;
  const n = matters.filter((m) => m.tone !== "info").length;
  if (serious) return n === 1 ? "Something’s wrong" : `${COUNT[n] ?? n} things need you`;
  if (n) return n === 1 ? "One thing to check" : `${COUNT[n] ?? n} things to check`;
  return "All’s well";
};
