import { defineConfig } from "drizzle-kit";

/** `npm run db:generate` turns changes in the schema into a new SQL file in drizzle/. Commit it with the change. */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
});
