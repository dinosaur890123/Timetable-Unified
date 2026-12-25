import "server-only";

/**
 * The OpenAI models we know the price of, in US dollars per million tokens. That's also millionths of a dollar per token,
 * which is what costs are kept in, so they add up without rounding.
 * From https://developers.openai.com/api/docs/pricing (Standard, short context), checked 25 December 2026.
 */

export type Effort = "none" | "low" | "medium" | "high";
type Model = { input: number; cached: number; cacheWrite: number; output: number; effort: Effort };

const MODELS: Record<string, Model> = {
  "gpt-6-luna": { input: 0.1, cached: 0.01, cacheWrite: 0.125, output: 0.5, effort: "none" },
  "gpt-6.1-terra": { input: 1, cached: 0.05, cacheWrite: 1.25, output: 5, effort: "none" },
  "gpt-6.2-sol": { input: 2, cached: 0.1, cacheWrite: 2.5, output: 10, effort: "low" },
  "gpt-6.3-astra": { input: 8, cached: 0.4, cacheWrite: 10, output: 40, effort: "low" },
};

/**
 * Chosen by scoring both on a real timetable, whole and spoiled in various ways. Reading it three times with Luna gets a
 * clean screenshot completely right, for a third of what Terra costs to read it once. On blurry ones they make the same
 * kind of mistakes, and it's the three looks that show them up. Thinking for longer only made either one slower.
 * scripts/try-import.ts runs any picture through any model.
 */
export const DEFAULT_MODEL = "gpt-6-luna";

/** A model that isn't listed is charged as the dearest one that is, so the spending cap still holds. */
export const modelInfo = (name: string): Model & { known: boolean } => {
  if (Object.hasOwn(MODELS, name)) return { ...MODELS[name], known: true };
  const dearest = Object.values(MODELS).reduce((a, b) => (b.output > a.output ? b : a));
  return { ...dearest, effort: "low", known: false };
};

export const MICROS_PER_CENT = 10_000;

export type Usage = { inputTokens: number; cachedTokens: number; cacheWriteTokens: number; outputTokens: number };
export const NO_USAGE: Usage = { inputTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };

export const costOf = (name: string, usage: Usage): number => {
  const price = modelInfo(name);
  const plain = Math.max(0, usage.inputTokens - usage.cachedTokens - usage.cacheWriteTokens);
  return Math.ceil(plain * price.input + usage.cachedTokens * price.cached + usage.cacheWriteTokens * price.cacheWrite + usage.outputTokens * price.output);
};

export const addUsage = (a: Usage, b: Usage): Usage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  cachedTokens: a.cachedTokens + b.cachedTokens,
  cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  outputTokens: a.outputTokens + b.outputTokens,
});

type Size = { width: number; height: number };

/** The most a model may write back for one look. A full week takes about 1,500. */
export const MAX_OUTPUT_TOKENS = 8_000;
/** The instructions and the shape of the answer, rounded up. */
const PROMPT_TOKENS = 2_000;
/** Pictures are charged by the 32-pixel square, times 1.2 on these models. Rounded up in case another differs. */
const imageTokens = ({ width, height }: Size) => Math.ceil(Math.ceil(width / 32) * Math.ceil(height / 32) * 1.5);
const usageFor = (view: Size, outputTokens: number): Usage => ({ ...NO_USAGE, inputTokens: PROMPT_TOKENS + imageTokens(view), outputTokens });

/** The most reading a picture could cost, which is set aside before asking. */
export const highestCost = (name: string, views: Size[]) => views.reduce((total, view) => total + costOf(name, usageFor(view, MAX_OUTPUT_TOKENS)), 0);

/** What to put down for a look that never came back, which OpenAI may have charged for anyway. */
export const likelyUsage = (view: Size): Usage => usageFor(view, 1_500);
