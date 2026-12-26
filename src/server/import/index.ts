import "server-only";
import { eq, sql } from "drizzle-orm";
import { IMPORT_MAX_BYTES, type ErrorCode, type ImportResponse } from "@/lib/api/contract";
import { scheduleFor, schoolYearFor } from "@/lib/timetable/engine";
import { sydneyTime } from "@/lib/timetable/time";
import { weekSchema, type ImportDraft, type Week } from "@/lib/timetable/types";
import type { CurrentUser } from "../auth/session";
import type { Db } from "../db";
import { schoolConfig, timetable } from "../db/schema";
import { openaiModel } from "../env";
import { readBytes } from "../http/body";
import { ApiError } from "../http/errors";
import { log } from "../log";
import { schoolById, schoolDataFrom, settingsFrom } from "../school";
import { timetableFrom } from "../timetables";
import { importingWorks, ReadError, readPicture, usingFixture, type ReadResult } from "./client";
import { buildDraft, type Options } from "./draft";
import { preparePicture } from "./image";
import { closeImport, countToday, openImport } from "./ledger";
import { costOf, DEFAULT_MODEL, highestCost, modelInfo, NO_USAGE } from "./models";

/** What went wrong with an import, as it's kept in the log and as the student hears it. `counted` uses up one of their imports. */
type Failure = { reason: string; code: ErrorCode; message: string; counted: boolean };

const NOT_A_TIMETABLE: Failure = {
  reason: "not_a_timetable",
  code: "not_a_timetable",
  message: "That doesn't look like a timetable. Open the weekly view in your school's portal and take a screenshot of the whole week.",
  counted: true,
};
const UNREADABLE: Failure = {
  reason: "unreadable",
  code: "unreadable_image",
  message: "We couldn't read that one. A full, sharp screenshot from a computer works best.",
  counted: true,
};
const ourFault = (reason: string): Failure => ({
  reason,
  code: "unavailable",
  message: "We couldn't read it just now. It hasn't used up an import, so try again in a minute.",
  counted: false,
});

const tooBig = () => new ApiError("too_large", "That picture is too big. Crop it to the timetable or take a screenshot.");

/** Reads the upload: one picture, and maybe which week it is. */
const readUpload = async (request: Request): Promise<{ bytes: Uint8Array; week: Week | null }> => {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) throw new ApiError("bad_request", "Choose a picture to import.");
  // A little over, for the wrapping around the picture.
  const body = await readBytes(request, IMPORT_MAX_BYTES + 16_384).catch((error) => {
    throw error instanceof ApiError && error.code === "too_large" ? tooBig() : error;
  });
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "Content-Type": type } }).formData();
  } catch {
    throw new ApiError("bad_request", "That upload didn't arrive in one piece. Try again.");
  }
  const image = form.get("image");
  if (!(image instanceof Blob) || image.size === 0) throw new ApiError("bad_request", "Choose a picture to import.");
  if (image.size > IMPORT_MAX_BYTES) throw tooBig();
  const answer = form.get("week");
  const week = answer === null || answer === "" ? null : weekSchema.safeParse(answer).data;
  if (week === undefined) throw new ApiError("bad_request", "Choose Week A or Week B.");
  return { bytes: new Uint8Array(await image.arrayBuffer()), week };
};

/** What the looks add up to: a draft, or the reason there isn't one. */
export const interpret = ({ looks }: Pick<ReadResult, "looks">, options: Options): { draft: ImportDraft } | { failure: Failure } => {
  const saying = (kind: string) => looks.filter(({ reading }) => reading.kind === kind);
  if (saying("not_a_timetable").length * 2 > looks.length) return { failure: NOT_A_TIMETABLE };
  const read = saying("timetable");
  if (read.length * 2 < looks.length) return { failure: UNREADABLE };
  const draft = buildDraft(read.map(({ reading, colour }) => ({ sheet: reading, colour })), options);
  return draft.lessons.length ? { draft } : { failure: UNREADABLE };
};

/** Everything about the student and school an import needs, in one query. */
const getContext = async (db: Db, person: CurrentUser, now: Date) => {
  const { rows } = await db.execute<{ data: unknown; settings: unknown; mine: unknown }>(sql`
    select (select ${schoolConfig.data} from ${schoolConfig} where ${eq(schoolConfig.schoolId, person.schoolId)}) as data,
           (select ${schoolConfig.settings} from ${schoolConfig} where ${eq(schoolConfig.schoolId, person.schoolId)}) as settings,
           (select ${timetable.data} from ${timetable} where ${eq(timetable.userId, person.id)}) as mine`);
  const school = schoolDataFrom(person.schoolId, rows[0].data);
  const mine = timetableFrom(rows[0].mine);
  // Their other week keeps its names and colours, unless it's from another year.
  const current = mine && mine.yearGroup === person.yearGroup && mine.schoolYear === schoolYearFor(school, sydneyTime(now).date);
  return { settings: settingsFrom(rows[0].settings), school, known: current ? mine.subjects : [] };
};

export const importPicture = async (db: Db, person: CurrentUser, request: Request): Promise<ImportResponse> => {
  const { yearGroup } = person;
  if (yearGroup === null) throw new ApiError("bad_request", "Choose your year group first.");
  const startedAt = new Date();
  const { settings, school, known } = await getContext(db, person, startedAt);
  if (!settings.importsEnabled) throw new ApiError("imports_paused", "Importing is switched off at the moment. You can add your classes by hand.");
  if (!importingWorks()) throw new ApiError("unavailable", "Importing isn't set up yet. You can add your classes by hand.");
  const schedule = scheduleFor(school, yearGroup);
  if (!schedule) throw new ApiError("bad_request", `We don't have Year ${yearGroup}'s bell times yet.`);

  const { bytes, week } = await readUpload(request);
  const views = await preparePicture(bytes);

  const pretend = usingFixture();
  const model = pretend ? "fixture" : (openaiModel() ?? DEFAULT_MODEL);
  if (!pretend && !modelInfo(model).known) log.warn("import.unknown_price", { model });
  const id = await openImport(db, { asker: person, settings, model, reserve: pretend ? 0 : highestCost(model, views) }, startedAt);

  let usage = NO_USAGE;
  let outcome: ReturnType<typeof interpret>;
  try {
    const result = await readPicture({ views, schedule, homeSlotName: schoolById(person.schoolId).homeSlotName, model, userId: person.id });
    usage = result.usage;
    outcome = interpret(result, { schedule, yearGroup, week, known, catalogue: schoolById(person.schoolId).subjects });
  } catch (error) {
    if (error instanceof ReadError) {
      usage = error.usage ?? NO_USAGE;
      outcome = { failure: error.code === "declined" ? { ...UNREADABLE, reason: "declined" } : ourFault(error.code) };
      log.error("import.openai", error, { reason: error.code });
    } else {
      outcome = { failure: ourFault("internal") };
      log.error("import", error);
    }
  }

  const failure = "failure" in outcome ? outcome.failure : null;
  await closeImport(db, id, person.schoolId, startedAt, {
    errorCode: failure?.reason ?? null,
    counted: failure?.counted ?? true,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    costMicros: pretend ? 0 : costOf(model, usage),
    durationMs: Date.now() - startedAt.getTime(),
    issues: "draft" in outcome ? outcome.draft.issues.length : 0,
  });
  if ("failure" in outcome) throw new ApiError(outcome.failure.code, outcome.failure.message);
  return { draft: outcome.draft, remainingToday: Math.max(0, settings.importsPerDay - (await countToday(db, person.id, startedAt))) };
};
