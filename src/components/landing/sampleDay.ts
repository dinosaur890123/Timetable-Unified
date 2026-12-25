// The made-up school day the landing page plays with, on Year 9's bells. Nothing here is live or real.

type Period = { start: number; end: number; name: string; room?: string; loose?: boolean };

export const PERIODS: Period[] = [
  { start: 535, end: 595, name: "Mathematics", room: "201" },
  { start: 600, end: 660, name: "Science", room: "501" },
  { start: 680, end: 740, name: "English", room: "305" },
  { start: 745, end: 805, name: "Sport", loose: true }, // out on the field, so its dots are too
  { start: 860, end: 920, name: "History", room: "402" }
];
const BREAKS = [
  { start: 660, end: 680, name: "Recess" },
  { start: 805, end: 845, name: "Lunch" },
  { start: 845, end: 860, name: "Hive" }
];

export const DAY_START = 510;
export const DAY_END = 945;
export const OPENING_TIME = 565;

// Each arc of the ring is one period; the gaps between arcs are the breaks.
const ARC_HALF = 29.2;
const STOPS = [
  [DAY_START, 0],
  ...PERIODS.flatMap((p, i) => [[p.start, 36 + 72 * i - ARC_HALF], [p.end, 36 + 72 * i + ARC_HALF]]),
  [DAY_END, 360]
];

const interpolate = (value: number, from: 0 | 1, to: 0 | 1) => {
  const last = STOPS.length - 1;
  if (value <= STOPS[0][from]) return STOPS[0][to];
  if (value >= STOPS[last][from]) return STOPS[last][to];
  const i = STOPS.findIndex(stop => value < stop[from]);
  const [a, b] = [STOPS[i - 1], STOPS[i]];
  return a[to] + (b[to] - a[to]) * (value - a[from]) / (b[from] - a[from]);
};

export const timeToAngle = (minutes: number) => interpolate(minutes, 0, 1);
export const angleToTime = (degrees: number) => interpolate(degrees, 1, 0);

export const clampTime = (minutes: number) => Math.min(DAY_END, Math.max(DAY_START, minutes));

const where = ({ name, room }: Period) => (room ? `${name}, room ${room}` : name);

/** Which bell the day is waiting on, and what to call this stretch of it. */
export const describeTime = (minutes: number) => {
  const live = PERIODS.findIndex(p => minutes >= p.start && minutes < p.end);
  if (live >= 0) return { live, label: `Period ${live + 1}`, detail: where(PERIODS[live]), left: PERIODS[live].end - minutes };
  const next = PERIODS.find(p => minutes < p.start);
  if (!next) return { live: -1, label: "After school", detail: "That was the last bell", left: 0 };
  const now = BREAKS.find(b => minutes >= b.start && minutes < b.end);
  const label = now?.name ?? (next === PERIODS[0] ? "Before school" : "Next up");
  return { live: -1, label, detail: where(next), left: (now?.end ?? next.start) - minutes };
};

/** How much of each period has gone, 0 to 1. */
export const periodFill = (minutes: number) => PERIODS.map(p => Math.min(1, Math.max(0, (minutes - p.start) / (p.end - p.start))));
