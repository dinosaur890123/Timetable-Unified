import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { localDataDir } from "../env";
import * as schema from "./schema";
import type { Db } from "./index";

/** Development keeps its database in .data/ (delete the folder to start again). Tests keep theirs in memory. */
export const connectLocally = async (): Promise<Db> => {
  const root = process.cwd();
  let directory = "memory://";
  if (process.env.NODE_ENV !== "test") {
    directory = path.resolve(root, localDataDir(), "pglite");
    mkdirSync(directory, { recursive: true });
  }
  const db = drizzle(await PGlite.create(directory), { schema });
  await migrate(db, { migrationsFolder: path.join(root, "drizzle") });
  return db as unknown as Db;
};
