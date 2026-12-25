import type { AdminFeedback, AdminImport, AdminUser } from "@/lib/api/contract";

/**
 * A few hundred made-up people, the same ones every time, for seeing how the admin pages hold up. Used by the made-up server and by
 * scripts/seed.ts. None of them exist.
 */

const FIRST = "Imogen Priya Tess Mei Zara Noor Clara Anika Freya Juno Leila Ruby Isla Aria Hana Thea Wren Mila Saanvi Edie Ngaire Bronte Amara Lucia Yasmin Orla Kiri Daphne Rumi Esme Sana Willa Petra Nina Odette Talia Greta Mina Skye Vera".split(" ");
const LAST = "Vale Raman Holloway Tanaka Lindqvist Aziz Whitlock Bose Moss Castellan Haddad Okoye Fairweather Nakamura Petrakis Lam Quartermain Sørensen Achterberg Mbeki Dunleavy Rossi Kaur Winterbourne Park Obi Thistlewood Marchetti Ngata Ellsworth".split(" ");

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Repeatable, so a screenshot today matches one from yesterday. */
export const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};

export const makePeople = (count: number, now: number): AdminUser[] => {
  const roll = dice(7);
  return Array.from({ length: count }, (_, i): AdminUser => {
    const first = FIRST[(i * 7 + Math.floor(i / FIRST.length)) % FIRST.length];
    const last = LAST[(i * 11 + 3) % LAST.length];
    // Most of a year group signs up in the first fortnight, and a few trickle in after.
    const joined = now - Math.floor((i / count) ** 0.7 * 60 * DAY + roll() * 9 * HOUR) - HOUR;
    const confirmed = roll() > 0.06;
    const timetable = confirmed && roll() > 0.12;
    return {
      id: `user-${i}`, name: `${first} ${last}`, email: `${first}.${last}${i >= 300 ? i : ""}@example.com`.toLowerCase().replace("ø", "o"),
      emailVerified: confirmed, role: i === 3 ? "admin" : "student", owner: false, yearGroup: confirmed ? 9 : null, disabled: i === 17 || i === 120,
      hasTimetable: timetable, importsThisMonth: timetable && roll() > 0.4 ? 1 + Math.floor(roll() * 3) : 0,
      lastActiveAt: confirmed ? new Date(Math.max(joined, now - Math.floor(roll() ** 3 * 20 * DAY))).toISOString() : null,
      createdAt: new Date(joined).toISOString(),
    };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

export const makeImports = (people: Pick<AdminUser, "email">[], now: number, { count = 77, trouble = false } = {}): AdminImport[] => {
  const roll = dice(21);
  return Array.from({ length: count }, (_, i): AdminImport => {
    const bad = trouble && i < 8 ? i % 5 !== 2 : roll() < 0.07;
    const code = trouble && i < 8 ? "no_credit" : ["not_a_timetable", "unreadable", "timeout", "not_a_timetable"][Math.floor(roll() * 4)];
    const cost = bad && code === "no_credit" ? 0 : 0.31 + roll() * 0.14;
    return {
      id: `import-${i}`, userEmail: i % 23 === 9 ? null : people[(i * 5) % people.length].email, status: bad ? "failed" : "ok", errorCode: bad ? code : null,
      model: "gpt-6-luna", inputTokens: cost ? 8_100 + Math.floor(roll() * 900) : 0, outputTokens: cost ? 4_200 + Math.floor(roll() * 700) : 0,
      costCents: cost, durationMs: bad && code === "timeout" ? 60_000 : 6_200 + Math.floor(roll() * 5_200), issues: bad ? 0 : Math.floor(roll() * 3.4),
      createdAt: new Date(now - Math.floor((i + roll()) * 4.1 * HOUR) - 9 * 60_000).toISOString(),
    };
  });
};

export const makeFeedback = (now: number): AdminFeedback[] => {
  const at = (hours: number) => new Date(now - hours * HOUR).toISOString();
  return [
    { id: "f1", userName: "Priya Raman", userEmail: "priya.raman@example.com", kind: "idea", message: "Could the week view show which room is closest to the canteen?", page: "/week", status: "open", createdAt: at(5) },
    { id: "f2", userName: "Mei Tanaka", userEmail: "mei.tanaka@example.com", kind: "problem", message: "It read my Period 3 on Wednesday as History but it’s Geography. Easy to fix by hand, just letting you know.", page: "/import", status: "open", createdAt: at(28) },
    {
      id: "f4", userName: "Bronte Quartermain", userEmail: "bronte.quartermain@example.com", kind: "problem", page: "/today", status: "open", createdAt: at(51),
      message: "On Thursday the bells were wrong. We had assembly in the hall and it ran over, so Period 3 started at 11:35, and the countdown said I was already late.\n\nIs there a way to know in advance? Our year adviser usually sends an email the day before if that helps.",
    },
    { id: "f3", userName: null, userEmail: null, kind: "other", message: "Thank you, this is so much better than the portal.", page: null, status: "done", createdAt: at(90) },
  ];
};
