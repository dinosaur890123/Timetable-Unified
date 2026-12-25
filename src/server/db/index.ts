import "server-only";
import { attachDatabasePool } from "@vercel/functions/db-connections";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { ConfigError, databaseUrl } from "../env";
import { log } from "../log";
import * as schema from "./schema";

/**
 * Postgres. In production that's DATABASE_URL (Neon) over ordinary pooled connections, which Vercel keeps open between
 * requests. With no DATABASE_URL, development and tests use PGlite: real Postgres, inside the process.
 */

export type Db = NodePgDatabase<typeof schema>;
/** Either the database or a transaction on it. */
export type Tx = Pick<Db, "select" | "selectDistinct" | "insert" | "update" | "delete" | "execute">;

/** On globalThis so a reload in development doesn't open a second copy of the same files. */
const shared = globalThis as { __synchronDb?: Promise<Db> };

export const getDb = (): Promise<Db> =>
  (shared.__synchronDb ??= connect().catch((error) => {
    shared.__synchronDb = undefined;
    throw error;
  }));

const connect = async (): Promise<Db> => {
  const url = databaseUrl();
  if (url) return connectTo(url);
  if (process.env.NODE_ENV !== "production") {
    const { connectLocally } = await import("./local");
    return connectLocally();
  }
  throw new ConfigError("DATABASE_URL isn't set. Add a Postgres database to this deployment (docs/SETUP.md, step 2).");
};

const connectTo = (url: string): Db => {
  const pool = new Pool({
    connectionString: withStrictTls(url),
    max: 5,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
  });
  // Neon goes to sleep and drops idle connections. Without a listener that would take the whole process down.
  pool.on("error", (error) => log.error("db.idle", error));
  attachDatabasePool(pool);
  return drizzle(pool, { schema });
};

/** `pg` treats these modes as verify-full and warns about it each time. Saying what we mean keeps the logs quiet. */
export const withStrictTls = (url: string) => url.replace(/([?&]sslmode=)(prefer|require|verify-ca)\b/, "$1verify-full");
