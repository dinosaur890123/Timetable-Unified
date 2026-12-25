import "server-only";
import { eq } from "drizzle-orm";
import { adminSettingsSchema, type AdminSettings } from "@/lib/api/contract";
import { DEFAULT_SCHOOL, SCHOOLS } from "@/lib/schools";
import { schoolDataSchema, type SchoolData } from "@/lib/timetable/types";
import { getDb } from "./db";
import { schoolConfig } from "./db/schema";
import { log } from "./log";

/** Used until an admin saves something else. A screenshot costs about 0.4 of a US cent to read, so the cap is over a thousand of them. */
export const DEFAULT_SETTINGS: AdminSettings = {
  signupsEnabled: true,
  importsEnabled: true,
  monthlyCapCents: 500,
  importsPerDay: 6,
};

export const schoolById = (id: string) => (Object.hasOwn(SCHOOLS, id) ? SCHOOLS[id] : DEFAULT_SCHOOL);

/** What an admin saved, or the defaults. Something saved that no longer fits the schema falls back too, and says so in the log. */
export const schoolDataFrom = (schoolId: string, saved: unknown): SchoolData => {
  const { defaults } = schoolById(schoolId);
  if (saved == null) return defaults;
  const parsed = schoolDataSchema.safeParse(saved);
  if (parsed.success) return parsed.data;
  log.warn("school.saved_data_invalid", { schoolId });
  return defaults;
};

export const settingsFrom = (saved: unknown): AdminSettings => {
  if (saved == null) return DEFAULT_SETTINGS;
  const parsed = adminSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...(saved as object) });
  if (parsed.success) return parsed.data;
  log.warn("school.saved_settings_invalid");
  return DEFAULT_SETTINGS;
};

/** The last settings read by this copy of the app. */
const remembered = new Map<string, { settings: AdminSettings; at: number }>();

export const getSettings = async (schoolId: string): Promise<AdminSettings> => {
  const db = await getDb();
  const [row] = await db.select({ settings: schoolConfig.settings }).from(schoolConfig).where(eq(schoolConfig.schoolId, schoolId));
  const settings = settingsFrom(row?.settings);
  remembered.set(schoolId, { settings, at: Date.now() });
  return settings;
};

/** Settings no older than this, without a query when we already have them. */
export const recentSettings = async (schoolId: string, maxAgeMs: number): Promise<AdminSettings> =>
  settingsReadWithin(schoolId, maxAgeMs) ?? getSettings(schoolId);

/** For inside a transaction, where asking the database again could wait on ourselves. */
export const settingsReadWithin = (schoolId: string, maxAgeMs: number): AdminSettings | null => {
  const entry = remembered.get(schoolId);
  return entry && Date.now() - entry.at <= maxAgeMs ? entry.settings : null;
};

export const rememberSettings = (schoolId: string, settings: AdminSettings) => remembered.set(schoolId, { settings, at: Date.now() });
