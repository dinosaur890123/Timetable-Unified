import type { AdminImport } from "@/lib/api/contract";

/** Why an import failed, for someone who doesn't know what a 429 is. `short` finishes "because ...". */

type Reason = { short: string; long: string; /** Whose problem it is. */ whose: "photo" | "openai" | "you" | "us" };

const PHOTO = "photo", OPENAI = "openai", YOU = "you", US = "us";
const REASONS: Record<string, Reason> = {
  not_a_timetable: { whose: PHOTO, short: "the picture wasn’t a timetable", long: "The picture wasn’t a timetable" },
  unreadable: { whose: PHOTO, short: "the picture was too hard to read", long: "Too blurry or cropped to read" },
  declined: { whose: PHOTO, short: "OpenAI wouldn’t read the picture", long: "OpenAI wouldn’t read the picture" },
  timeout: { whose: OPENAI, short: "OpenAI took too long", long: "OpenAI took too long to answer" },
  busy: { whose: OPENAI, short: "OpenAI was too busy", long: "OpenAI was too busy" },
  server: { whose: OPENAI, short: "OpenAI was having trouble", long: "OpenAI was having trouble" },
  connection: { whose: OPENAI, short: "OpenAI couldn’t be reached", long: "OpenAI couldn’t be reached" },
  too_long: { whose: OPENAI, short: "OpenAI’s answer didn’t finish", long: "OpenAI’s answer didn’t finish" },
  bad_answer: { whose: OPENAI, short: "OpenAI’s answer made no sense", long: "OpenAI’s answer made no sense" },
  no_credit: { whose: YOU, short: "the OpenAI account is out of credit", long: "The OpenAI account is out of credit. Add some on OpenAI’s billing page" },
  refused_key: { whose: YOU, short: "OpenAI turned the key down", long: "OpenAI turned the key down. Check OPENAI_API_KEY in Vercel" },
  bad_request: { whose: US, short: "OpenAI didn’t accept what we sent", long: "OpenAI didn’t accept what we sent. That’s a bug, or a model name it doesn’t know" },
  abandoned: { whose: US, short: "it stopped halfway", long: "It stopped halfway and never finished" },
  internal: { whose: US, short: "something broke on our side", long: "Something broke on our side. The details are in Vercel’s logs" },
};
const UNKNOWN: Reason = { whose: US, short: "of something we don’t have a name for", long: "Something we don’t have a name for" };

export const reasonFor = (code: string | null): Reason => (code !== null && Object.hasOwn(REASONS, code) ? REASONS[code] : UNKNOWN);

export type ImportFigures = { count: number; failed: number; rate: number; costCents: number; seconds: number; reasons: { reason: Reason; count: number }[] };

const middle = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[at] : (sorted[at - 1] + sorted[at]) / 2;
};

/** How a list of imports went. Time is the middle one of those that worked, so one slow one doesn't skew it. */
export const figuresFor = (imports: AdminImport[]): ImportFigures => {
  const failures = imports.filter((i) => i.status === "failed");
  const worked = imports.filter((i) => i.status === "ok");
  const counts = new Map<Reason, number>();
  for (const { errorCode } of failures) counts.set(reasonFor(errorCode), (counts.get(reasonFor(errorCode)) ?? 0) + 1);
  return {
    count: imports.length,
    failed: failures.length,
    rate: imports.length ? worked.length / imports.length : 0,
    costCents: imports.length ? imports.reduce((n, i) => n + i.costCents, 0) / imports.length : 0,
    seconds: middle(worked.map((i) => i.durationMs)) / 1000,
    reasons: [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
  };
};
