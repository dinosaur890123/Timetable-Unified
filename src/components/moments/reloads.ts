/** Notices when someone keeps reloading the page to see whether anything has changed. */
const TIMES = "synchron:reloads";
const DAY = "synchron:day";
/** Longer than this between reloads and it isn't impatience. */
const PATIENCE = 12_000;

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Then it just doesn't notice.
  }
};

let counted: { count: number; dayBefore: string | null } | null = null;
/** How many times in a row, worked out once per page load. */
const count = () => {
  if (counted) return counted;
  const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  const reloaded = entry?.type === "reload";
  const before = reloaded ? (read<number[]>(TIMES) ?? []) : [];
  const now = Date.now();
  const previous = before.at(-1);
  const streak = previous !== undefined && now - previous < PATIENCE ? [...before, now].slice(-20) : [now];
  write(TIMES, streak);
  counted = { count: streak.length - 1, dayBefore: reloaded ? read<string>(DAY) : null };
  return counted;
};

export const remarkFor = (times: number, on: string): string | null => {
  if (times < 3) return null;
  if (times === 3) return `Still ${on}. Nothing’s changed since your last refresh.`;
  if (times === 4) return `Yep. Still ${on}.`;
  if (times === 5) return "Refreshing doesn’t make the bell come faster.";
  return `That’s ${times} refreshes in a row.`;
};

/** Something dry to say, or nothing. `day` is what today looks like: if that has changed, the reload was worth it. */
export const impatience = (day: string, on: string): string | null => {
  const { count: times, dayBefore } = count();
  write(DAY, day);
  return dayBefore === day ? remarkFor(times, on) : null;
};
