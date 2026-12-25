import "server-only";

/**
 * Server logs. Errors are cut down to what helps fix them, because the full thing can carry a student's details: a failed
 * query, for one, prints every value that was in it.
 */

type Fields = Record<string, string | number | boolean | null | undefined>;

const describe = (error: unknown): Fields => {
  if (!(error instanceof Error)) return {};
  const cause = error.cause instanceof Error ? error.cause : error;
  const { code, constraint, table } = cause as { code?: unknown; constraint?: unknown; table?: unknown };
  const text = (value: unknown) => (typeof value === "string" ? value : undefined);
  // Our own ConfigError messages are written to be read. Anything else might quote what a student typed.
  const own = error.name === "ConfigError";
  return {
    error: error.name,
    message: own ? error.message : undefined,
    code: text(code),
    constraint: text(constraint),
    table: text(table),
    at: own ? undefined : firstFrame(cause),
  };
};

/** Where it was thrown, without the message on top. */
const firstFrame = (error: Error) => error.stack?.split("\n").find((line) => /^\s+at /.test(line))?.trim().slice(0, 200);

const write = (level: "info" | "warn" | "error", event: string, fields: Fields) => {
  if (process.env.NODE_ENV === "test" && !process.env.SHOW_LOGS) return;
  console[level](JSON.stringify({ level, event, ...fields }));
};

export const log = {
  info: (event: string, fields: Fields = {}) => write("info", event, fields),
  warn: (event: string, fields: Fields = {}) => write("warn", event, fields),
  error: (event: string, error: unknown, fields: Fields = {}) => write("error", event, { ...fields, ...describe(error) }),
};
