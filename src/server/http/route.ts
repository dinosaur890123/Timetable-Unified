import "server-only";
import type { z } from "zod";
import { isTrustedOrigin } from "../auth/origins";
import { readSession, type CurrentUser } from "../auth/session";
import { getDb, type Db } from "../db";
import { ConfigError } from "../env";
import { log } from "../log";
import { recordVisit } from "../maintenance";
import { readJson } from "./body";
import { ApiError, errorResponse } from "./errors";
import { consume, consumeInMemory, tooMany, type Rule } from "./rate-limit";

type Access = "public" | "user" | "admin";

type Options<A extends Access, S extends z.ZodType | undefined> = {
  access: A;
  /** The JSON body it expects. */
  body?: S;
  /** The most it will read, in bytes. */
  maxBytes?: number;
  /** Counted in the database for each person, on top of the everyday limit. For things that cost something or could annoy someone. */
  limit?: Rule & { name: string };
  /** A tighter everyday limit, counted in memory. For reads big enough that asking over and over would use up the free plan. */
  brake?: Rule & { name: string };
};

export type RouteContext<A extends Access, S extends z.ZodType | undefined> = {
  request: Request;
  url: URL;
  params: Record<string, string>;
  db: Db;
  user: A extends "public" ? null : CurrentUser;
  body: S extends z.ZodType ? z.output<S> : undefined;
};

/** What it can return: something to send as JSON, nothing at all (204), or a Response of its own. */
type Result = Response | object | void;

const SAFE = new Set(["GET", "HEAD"]);
/** Far more than the app ever needs. It stops a runaway script, not a person. */
const EVERYDAY: Rule = { max: 240, seconds: 60 };

/**
 * Every route except Better Auth's own goes through here, in this order: is the request from our own pages, who is it,
 * are they allowed, is it too much, does the body make sense. Whatever goes wrong comes out as `{ error }`, with nothing
 * in it about how the server works.
 */
export const route =
  <A extends Access, S extends z.ZodType | undefined = undefined>(options: Options<A, S>, handler: (context: RouteContext<A, S>) => Promise<Result>) =>
  async (request: Request, segment?: { params: Promise<Record<string, string>> }): Promise<Response> => {
    let setCookies: string[] = [];
    try {
      if (!SAFE.has(request.method) && !isTrustedOrigin(request.headers.get("origin"))) {
        throw new ApiError("forbidden", "That request didn't come from Synchron.");
      }

      let user: CurrentUser | null = null;
      if (options.access !== "public") {
        const session = await readSession(request.headers);
        setCookies = session.setCookies;
        user = session.user;
        if (!user) throw new ApiError("unauthenticated", "You're signed out. Sign in to keep going.");
        const everyday = consumeInMemory("everyday", user.id, EVERYDAY);
        if (!everyday.allowed) throw tooMany(everyday.retryAfter);
        if (options.brake) {
          const braked = consumeInMemory(options.brake.name, user.id, options.brake);
          if (!braked.allowed) throw tooMany(braked.retryAfter);
        }
        if (options.access === "admin" && user.role !== "admin") throw new ApiError("forbidden", "That's only for admins.");
        if (options.limit) {
          const verdict = await consume(options.limit.name, user.id, options.limit);
          if (!verdict.allowed) throw tooMany(verdict.retryAfter);
        }
        recordVisit(user);
      }

      const params = (await segment?.params) ?? {};
      if (Object.values(params).some((value) => value.length > 64 || /[^\w-]/.test(value))) {
        throw new ApiError("not_found", "That isn't there any more.");
      }
      const body = options.body ? parse(options.body, await readJson(request, options.maxBytes ?? 16_384)) : undefined;

      const result = await handler({
        request,
        url: new URL(request.url),
        params,
        db: await getDb(),
        user,
        body,
      } as RouteContext<A, S>);
      return finish(result instanceof Response ? result : result ? Response.json(result) : new Response(null, { status: 204 }), setCookies);
    } catch (error) {
      return finish(errorResponse(asApiError(error, request)), setCookies);
    }
  };

const finish = (response: Response, setCookies: string[]) => {
  if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "no-store");
  // A handler that signs the person out has the last word on cookies.
  if (!response.headers.has("Set-Cookie")) for (const cookie of setCookies) response.headers.append("Set-Cookie", cookie);
  return response;
};

const parse = <S extends z.ZodType>(schema: S, value: unknown): z.output<S> => {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  // The messages on our own checks are written for people. Zod's aren't.
  const own = result.error.issues.find((issue) => issue.code === "custom");
  const field = result.error.issues[0]?.path.filter((part) => typeof part === "string").at(-1);
  throw new ApiError("bad_request", own ? `${own.message}.` : field ? `Something's not right with "${field.slice(0, 40)}".` : "That request didn't make sense.");
};

const asApiError = (error: unknown, request: Request): ApiError => {
  if (error instanceof ApiError) return error;
  log.error("route", error, { method: request.method, path: new URL(request.url).pathname.replace(/[^/]{16,}/g, ":id") });
  if (error instanceof ConfigError) return new ApiError("unavailable", "Synchron isn't fully set up yet. Try again later.");
  if (isDatabaseDown(error)) return new ApiError("unavailable", "We can't reach your data right now. Try again in a minute.", 30);
  return new ApiError("internal", "Something went wrong on our side. Try again in a minute.");
};

/** Connection trouble, and Neon saying the free allowance has run out (53000), rather than a bug. */
const isDatabaseDown = (error: unknown) => {
  for (let current = error, depth = 0; current instanceof Error && depth < 4; current = current.cause, depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^(ECONN|ETIMEDOUT|ENOTFOUND|EPIPE|EAI_AGAIN|08|53|57P)/.test(code)) return true;
    if (/timeout exceeded when trying to connect|Connection terminated|Query read timeout/.test(current.message)) return true;
  }
  return false;
};
