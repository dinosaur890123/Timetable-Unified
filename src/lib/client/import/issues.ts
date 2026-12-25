import { placeOf, type Cell, type Flag } from "./editor";

/**
 * What the server says about a doubtful class often has the likely answers in it: "The room could be “113” or “118”." Picking them
 * out turns reading and typing into one tap. The wording is in src/server/import/draft.ts, and the test next door reads it from there,
 * so if it changes these simply stop being offered.
 */

export type Choice = { field: "subject" | "teacher" | "room"; /** Null means nothing's there. */ value: string | null };

const quoted = (text: string) => [...text.matchAll(/“([^”]+)”|\bnothing\b/g)].map((m) => m[1] ?? null);
const cutShort = (value: string | null) => value?.endsWith("…") ?? false;

export const choicesIn = ({ field, message }: Flag): Choice[] => {
  if (field !== "subject" && field !== "teacher" && field !== "room") return [];
  const values = ((): (string | null)[] => {
    const could = /could be (.+)\. Check/.exec(message);
    if (could) return quoted(could[1]);
    if (/ here, but .+ somewhere else\./.test(message)) return quoted(message);
    const rooms = /^Room (.+) here, but (.+) the other time\./.exec(message);
    if (rooms) return [rooms[1], rooms[2]];
    const might = /^There might be (.+) here, but/.exec(message);
    if (might) return [might[1]];
    const two = /^Two classes were in this spot: (.+)\. We kept (.+)\.$/.exec(message);
    if (two && two[1].startsWith(`${two[2]} and `)) return [two[2], two[1].slice(two[2].length + 5)];
    return [];
  })();
  return values.some(cutShort) ? [] : [...new Set(values)].map((value) => ({ field, value }));
};

/** Every choice for a slot, one row for each part of it. Those already chosen are included, so the row reads as the question. */
export const choicesFor = (flags: Flag[]) => flags.map((flag) => ({ flag, choices: choicesIn(flag) })).filter(({ choices }) => choices.length > 0);

export const isChosen = (choice: Choice, cell: Cell | undefined, subjectName: string | null) =>
  choice.field === "subject" ? choice.value?.toLowerCase() === subjectName?.toLowerCase() : Boolean(cell) && (cell![choice.field] ?? null) === choice.value;

export const isDay = (key: string, weekday: number) => placeOf(key).weekday === weekday;
