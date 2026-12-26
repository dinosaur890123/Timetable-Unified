/**
 * Reads a picture with the real pipeline and shows what a student would get, what it cost and how long it took.
 * Nothing is saved, and none of it counts against anyone's limits.
 *
 *   npm run try-import -- path/to/picture.png
 *   npm run try-import -- path/to/picture.png --model gpt-6.1-terra --year 9 --week A --json
 *
 * Needs OPENAI_API_KEY, in the environment or in .env.local. The picture goes to OpenAI, so use one you're allowed to share.
 */
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { SCHOOLS } from "@/lib/schools";
import { scheduleFor } from "@/lib/timetable/engine";
import { weekSchema } from "@/lib/timetable/types";
import { interpret } from "@/server/import";
import { ReadError, readWithOpenAI } from "@/server/import/client";
import { preparePicture } from "@/server/import/image";
import { costOf, DEFAULT_MODEL, MICROS_PER_CENT, modelInfo } from "@/server/import/models";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const cents = (micros: number) => `${(micros / MICROS_PER_CENT).toFixed(3)}c`;

const main = async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      model: { type: "string", default: process.env.OPENAI_MODEL || DEFAULT_MODEL },
      school: { type: "string", default: "sghs" },
      year: { type: "string", default: "9" },
      week: { type: "string" },
      json: { type: "boolean", default: false },
    },
  });
  const [file] = positionals;
  if (!file) throw new Error("Say which picture: npm run try-import -- path/to/picture.png");
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY isn't set. Put it in .env.local.");

  const school = SCHOOLS[values.school];
  const yearGroup = Number(values.year);
  const schedule = school && scheduleFor(school.defaults, yearGroup);
  if (!schedule) throw new Error(`There are no bells for Year ${values.year} at "${values.school}".`);
  const week = values.week ? weekSchema.parse(values.week) : null;

  const started = Date.now();
  const views = await preparePicture(readFileSync(file));
  const drawn = Date.now();
  const { looks, usage } = await readWithOpenAI({ views, schedule, homeSlotName: school.homeSlotName, model: values.model, userId: "try-import" });
  const read = Date.now();
  const outcome = interpret({ looks }, { schedule, yearGroup, week, catalogue: school.subjects });

  if (values.json) console.log(JSON.stringify(outcome, null, 2));
  else if ("failure" in outcome) console.log(`${outcome.failure.code}: ${outcome.failure.message}`);
  else {
    const { draft } = outcome;
    const names = new Map(draft.subjects.map((subject) => [subject.id, subject]));
    console.log(`Week ${draft.week ?? "not shown"}`);
    for (const lesson of draft.lessons) {
      const subject = names.get(lesson.subjectId)!;
      console.log(`${DAYS[lesson.weekday - 1]} ${lesson.slotId.padEnd(3)} ${subject.name.padEnd(28)} ${(lesson.teacher ?? "-").padEnd(20)} ${lesson.room ?? "-"}`);
    }
    console.log(`\nSubjects: ${draft.subjects.map((subject) => `${subject.name} (${subject.short}, colour ${subject.colour})`).join(", ")}`);
    console.log(draft.issues.length ? "\nTo check:" : "\nNothing to check.");
    for (const issue of draft.issues) {
      const where = [issue.weekday && DAYS[issue.weekday - 1], issue.slotId].filter(Boolean).join(" ") || "All";
      console.log(`  ${where.padEnd(7)} ${issue.field.padEnd(8)} ${issue.message}`);
    }
  }
  const price = modelInfo(values.model).known ? cents(costOf(values.model, usage)) : `at most ${cents(costOf(values.model, usage))} (no price for this model in models.ts)`;
  console.log(`\n${values.model}: ${looks.length} looks, ${price}, ${usage.inputTokens} tokens in and ${usage.outputTokens} out`);
  console.log(`${((read - drawn) / 1000).toFixed(1)}s reading, ${((drawn - started) / 1000).toFixed(1)}s preparing the picture`);
};

main().catch((error: unknown) => {
  const reason = error instanceof ReadError ? `OpenAI didn't read it (${error.code}).` : error instanceof Error ? error.message : String(error);
  console.error(reason);
  process.exitCode = 1;
});
