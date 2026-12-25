import "server-only";
import { createHmac } from "node:crypto";
import OpenAI, { APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError, RateLimitError } from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { BellSchedule } from "@/lib/timetable/types";
import { authSecret, isProduction, openaiKey } from "../env";
import { fixtureReader } from "./fixture";
import type { View } from "./image";
import { addUsage, likelyUsage, MAX_OUTPUT_TOKENS, modelInfo, NO_USAGE, type Usage } from "./models";
import { instructionsFor, readingSchema, type Reading } from "./reading";

/** Asks OpenAI to copy a timetable out of a picture. Nothing about the picture or the answer is logged or kept by us. */

export type ReadRequest = { views: View[]; schedule: BellSchedule; homeSlotName: string; model: string; userId: string };
export type ReadResult = { looks: { reading: Reading; colour: boolean }[]; usage: Usage };
export type Reader = (request: ReadRequest) => Promise<ReadResult>;

/** Why nothing came back. `usage` is null when a request may have been charged for and we can't know how much. */
export class ReadError extends Error {
  name = "ReadError";
  constructor(
    readonly code: "timeout" | "connection" | "busy" | "no_credit" | "refused_key" | "bad_request" | "server" | "declined" | "too_long" | "bad_answer",
    readonly usage: Usage | null = NO_USAGE,
  ) {
    super(code);
  }
}

/** One look normally takes about ten seconds. */
const ATTEMPT_MS = 45_000;
/** A second try has to start before this, so everything fits well inside the route's two minutes. */
const RETRY_BEFORE_MS = 30_000;
/** Once two looks are back, how long the last one gets to catch up. */
const STRAGGLER_MS = 8_000;

let testReader: Reader | null = null;
export const setReaderForTests = (reader: Reader | null) => {
  testReader = reader;
};

/** Development can pretend, so the pages can be built without a key. Production can't. */
export const importingWorks = () => Boolean(testReader ?? openaiKey()) || !isProduction();
export const usingFixture = () => !testReader && !openaiKey();

export const readPicture: Reader = (request) => {
  if (testReader) return testReader(request);
  if (openaiKey()) return readWithOpenAI(request);
  if (isProduction()) throw new ReadError("refused_key");
  return fixtureReader(request);
};

/**
 * Takes every look at once and compares notes later. Two have to come back for there to be anything to compare, and then
 * the student isn't kept waiting for a slow third.
 */
export const readWithOpenAI: Reader = async (request) => {
  const giveUp = new AbortController();
  const looks: { index: number; reading: Reading; colour: boolean }[] = [];
  const failures: ReadError[] = [];
  let usage = NO_USAGE;
  const spend = (more: Usage) => {
    usage = addUsage(usage, more);
  };

  const all = Promise.all(
    request.views.map(async (view, index) => {
      try {
        const look = await readView(request, view, giveUp.signal);
        looks.push({ index, reading: look.reading, colour: view.colour });
        spend(look.usage);
      } catch (error) {
        const failure = asReadError(error);
        failures.push(failure);
        // Not knowing what it cost, assume the usual.
        spend(failure.usage ?? likelyUsage(view));
      }
      if (looks.length === 2) setTimeout(() => giveUp.abort(), STRAGGLER_MS).unref();
    }),
  );
  await all;

  if (looks.length < 2) throw new ReadError(failures[0].code, usage);
  looks.sort((a, b) => a.index - b.index);
  return { looks: looks.map(({ reading, colour }) => ({ reading, colour })), usage };
};

const readView = async (request: ReadRequest, view: View, signal: AbortSignal) => {
  const started = Date.now();
  try {
    return await attempt(request, view, signal);
  } catch (error) {
    const worthAnotherGo = ["busy", "server", "connection"].includes(asReadError(error).code);
    if (!worthAnotherGo || signal.aborted || Date.now() - started > RETRY_BEFORE_MS) throw error;
    await new Promise((resolve) => setTimeout(resolve, retryDelay(error)));
    return attempt(request, view, signal);
  }
};

const attempt = async ({ schedule, homeSlotName, model, userId }: ReadRequest, view: View, signal: AbortSignal): Promise<{ reading: Reading; usage: Usage }> => {
  const client = new OpenAI({ apiKey: openaiKey(), maxRetries: 0, timeout: ATTEMPT_MS, logLevel: "off" });
  const response = await client.responses.parse(
    {
      model,
      store: false,
      // With no breakpoints this turns prompt caching off. By default the whole request, picture included, would be put in
      // a cache at extra cost, and no two students ever send the same one.
      prompt_cache_options: { mode: "explicit" },
      // Lets OpenAI tell one misbehaving account from the rest of us, without telling them who it is.
      safety_identifier: createHmac("sha256", authSecret()).update(`openai:${userId}`).digest("hex").slice(0, 40),
      reasoning: { effort: modelInfo(model).effort },
      max_output_tokens: MAX_OUTPUT_TOKENS,
      instructions: instructionsFor(schedule, homeSlotName),
      input: [
        {
          role: "user",
          content: [
            { type: "input_image", image_url: `data:${view.type};base64,${view.bytes.toString("base64")}`, detail: "original" },
            { type: "input_text", text: "Copy this timetable." },
          ],
        },
      ],
      text: { format: zodTextFormat(readingSchema(schedule.slots.map((slot) => slot.id)), "timetable") },
    },
    { signal },
  );

  const usage: Usage = {
    inputTokens: response.usage?.input_tokens ?? 0,
    cachedTokens: response.usage?.input_tokens_details?.cached_tokens ?? 0,
    cacheWriteTokens: response.usage?.input_tokens_details?.cache_write_tokens ?? 0,
    outputTokens: response.usage?.output_tokens ?? 0,
  };
  if (response.output.some((item) => item.type === "message" && item.content.some((part) => part.type === "refusal"))) throw new ReadError("declined", usage);
  if (response.status === "incomplete") throw new ReadError(response.incomplete_details?.reason === "content_filter" ? "declined" : "too_long", usage);
  if (!response.output_parsed) throw new ReadError("bad_answer", usage);
  return { reading: response.output_parsed, usage };
};

const asReadError = (error: unknown): ReadError => {
  if (error instanceof ReadError) return error;
  if (error instanceof APIConnectionTimeoutError || error instanceof APIUserAbortError) return new ReadError("timeout", null);
  if (error instanceof APIConnectionError) return new ReadError("connection");
  if (error instanceof RateLimitError) return new ReadError(error.code === "insufficient_quota" ? "no_credit" : "busy");
  if (error instanceof APIError) {
    if (error.status === 401 || error.status === 403) return new ReadError("refused_key");
    return new ReadError(error.status !== undefined && error.status >= 500 ? "server" : "bad_request");
  }
  // The answer came back but wasn't what the schema promised, so it was charged for.
  return new ReadError("bad_answer", null);
};

const retryDelay = (error: unknown) => {
  const seconds = error instanceof APIError ? Number(error.headers?.get("retry-after")) : 0;
  return Math.min(Math.max(seconds * 1000 || 1000, 500), 5_000);
};
