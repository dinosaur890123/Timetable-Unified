import type { AuditEntry } from "@/lib/api/contract";
import { sydneyTime } from "@/lib/timetable/time";
import { curly, mediumDate, plural, relativeDay, sayTime } from "../format";

/** How the admin pages say money, times and who did what. */

export const dollars = (cents: number) => `US$${(cents / 100).toFixed(2)}`;
/** What one import cost, which is less than a cent. "0.36c" */
export const smallCents = (cents: number) => (cents === 0 ? "0c" : cents < 0.01 ? "under 0.01c" : `${cents >= 10 ? Math.round(cents) : cents.toFixed(2)}c`);

/** "Just now", "12 min ago", "Today at 9:20 am", "Yesterday at 4:05 pm", "Mon 11 May". */
export const ago = (iso: string, now: number, clock24: boolean): string => {
  const at = new Date(iso);
  const minutes = Math.floor((now - at.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  return whenever(iso, now, clock24);
};
/** The same without the "ago", for a time that might be ahead. */
export const whenever = (iso: string, now: number, clock24: boolean): string => {
  const { date, minutes } = sydneyTime(new Date(iso));
  const today = sydneyTime(new Date(now)).date;
  const day = relativeDay(date, today);
  if (/^(Today|Tomorrow|Yesterday)$/.test(day)) return `${day} at ${sayTime(Math.floor(minutes), clock24)}`;
  return `${mediumDate(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : ` ${date.slice(0, 4)}`}`;
};
/** The day and the time, however far away. A minute to midnight is "the end of" that day, which is what whoever chose it meant. */
export const exactly = (iso: string, now: number, clock24: boolean): string => {
  const { date, minutes } = sydneyTime(new Date(iso));
  const today = sydneyTime(new Date(now)).date;
  const day = relativeDay(date, today);
  const said = /^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : `${mediumDate(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : ` ${date.slice(0, 4)}`}`;
  return Math.floor(minutes) === 23 * 60 + 59 ? `the end of ${said}` : `${said} at ${sayTime(Math.floor(minutes), clock24)}`;
};
/** "today at 9:20 am", for the middle of a sentence. */
export const mid = (text: string) => text.replace(/^(Today|Tomorrow|Yesterday|Just)/, (word) => word.toLowerCase());

// ---- The log ---------------------------------------------------------------------------------------------------------------

export type Sentence = { text: string; lines: string[] };

const SWITCHES: Record<string, { on: string; off: string }> = {
  "sign-ups": { on: "opened sign-ups", off: "closed sign-ups" },
  importing: { on: "turned importing on", off: "turned importing off" },
};
const NUMBERS: Record<string, string> = { "monthly cap": "the monthly cap", "imports a day": "imports a day" };
const and = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0]);

/** "sign-ups: on to off, monthly cap: US$5.00 to US$2.50" as what somebody did. */
const settingsSaid = (detail: string | null): string | null => {
  const parts = (detail ?? "").split(", ").map((part) => /^(.+): (\S+) to (\S+)$/.exec(part));
  if (!parts.length || parts.some((p) => !p)) return null;
  return and(parts.map((p) => {
    const [, name, from, to] = p!;
    if (Object.hasOwn(SWITCHES, name) && (to === "on" || to === "off")) return SWITCHES[name][to];
    return `changed ${NUMBERS[name] ?? name} from ${from} to ${to}`;
  }));
};

const FEEDBACK: Record<string, string> = { problem: "a problem someone reported", idea: "someone’s idea", other: "someone’s message" };

/** What happened, as a sentence with nobody's code words in it. `me` turns an address into "You". */
export const sentenceFor = ({ actorEmail, action, target, detail }: AuditEntry, me: string): Sentence => {
  const who = actorEmail === null ? "Someone who’s since left" : actorEmail === me ? "You" : actorEmail;
  const gone = target === "Deleted account";
  const them = gone ? "someone whose account is gone" : target === me ? "you" : (target ?? "someone");
  const theirs = gone ? "the account of someone who’s since gone" : target === me ? "your account" : `${target ?? "someone"}’s account`;
  const say = (text: string, lines: string[] = []): Sentence => ({ text: `${who} ${text}`, lines });
  const title = target ? `“${curly(target)}”` : "an announcement";
  switch (action) {
    case "user.role":
      return say(detail === "Made an admin" ? `made ${them} an admin` : `took admin away from ${them}`);
    case "user.disable":
      return say(`turned off ${theirs}`);
    case "user.enable":
      return say(`turned ${theirs} back on`);
    case "user.delete":
      return say("deleted someone’s account");
    case "school.update": {
      const lines = (detail ?? "").split("\n").filter(Boolean);
      if (detail === "Saved with no changes") return say("saved the bells and dates without changing them");
      return say("changed the bells and dates", lines);
    }
    case "settings.update":
      return say(settingsSaid(detail) ?? (detail === "Saved with no changes" ? "saved the settings without changing them" : "changed the settings"), settingsSaid(detail) || !detail || detail === "Saved with no changes" ? [] : [detail]);
    case "announcement.create":
      return say(`announced ${title}`);
    case "announcement.update":
      return say(`edited the announcement ${title}`);
    case "announcement.delete":
      return say(`removed the announcement ${title}`);
    case "feedback.done":
    case "feedback.reopen": {
      const kind = /\((\w+)\)/.exec(target ?? "")?.[1] ?? "other";
      return say(action === "feedback.done" ? `marked ${FEEDBACK[kind] ?? FEEDBACK.other} as done` : `reopened ${FEEDBACK[kind] ?? FEEDBACK.other}`);
    }
    default: {
      // Something newer than this page. Better a plain guess than nothing.
      const words = action.replace(/[._]/g, " ");
      return say(`did something: ${words}${target ? `, ${target}` : ""}`, detail ? [detail] : []);
    }
  }
};

export const people = (n: number) => plural(n, "person", "people");
