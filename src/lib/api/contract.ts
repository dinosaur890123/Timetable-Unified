import { z } from "zod";
import {
  dateKeySchema,
  importDraftSchema,
  schoolDataSchema,
  timetableSchema,
  weekSchema,
} from "@/lib/timetable/types";

/**
 * Every request and response between the browser and the server. Routes parse input with these and type their output
 * from them; the browser client does the reverse. See docs/CONTRACT.md for the list of routes.
 */

const id = z.string().min(1).max(64);
const timestamp = z.string(); // ISO 8601

// ---- Errors --------------------------------------------------------------------------------------------------------------

export const ERROR_CODES = [
  "bad_request",
  "unauthenticated",
  "forbidden",
  "not_found",
  "conflict",
  "too_large",
  "rate_limited",
  "imports_paused",
  "unreadable_image",
  "not_a_timetable",
  "unavailable",
  "internal",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
/** `message` is written for the student and can be shown as it is. */
export const errorSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string(), retryAfter: z.number().optional() }),
});
export type ApiErrorBody = z.infer<typeof errorSchema>;

// ---- The student ------------------------------------------------------------------------------------------------------------

export const prefsSchema = z.object({
  theme: z.enum(["system", "light", "dark"]).default("system"),
  accent: z.enum(["blue", "coral", "moss", "plum", "amber", "ink"]).default("blue"),
  /** The day ring behind the countdown. */
  ambient: z.boolean().default(true),
  clock24: z.boolean().default(false),
  flipWeeks: z.boolean().default(false),
  /** The school year they last said which year group they're in for, so they're asked once a year. */
  yearCheckedFor: z.number().int().min(2020).max(2100).nullable().default(null),
});
export type Prefs = z.infer<typeof prefsSchema>;

export const userSchema = z.object({
  id,
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  role: z.enum(["student", "admin"]),
  /** Null until they've finished /welcome. */
  yearGroup: z.number().int().nullable(),
  prefs: prefsSchema,
  createdAt: timestamp,
});
export type User = z.infer<typeof userSchema>;

const pref = prefsSchema.shape;
/** Only what was sent. `prefsSchema.partial()` fills in the defaults, so changing one preference would reset the rest. */
const prefsPatchSchema = z
  .object({
    theme: pref.theme.unwrap(),
    accent: pref.accent.unwrap(),
    ambient: pref.ambient.unwrap(),
    clock24: pref.clock24.unwrap(),
    flipWeeks: pref.flipWeeks.unwrap(),
    yearCheckedFor: pref.yearCheckedFor.unwrap(),
  })
  .partial();

export const profilePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    yearGroup: z.number().int().min(7).max(12),
    prefs: prefsPatchSchema,
  })
  .partial();
export type ProfilePatch = z.infer<typeof profilePatchSchema>;

// ---- Tasks --------------------------------------------------------------------------------------------------------------------

/** The browser makes the id, so saving the same task twice (after being offline, say) is harmless. */
export const taskSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(140),
  notes: z.string().max(2000).default(""),
  subjectId: z.string().max(40).nullable().default(null),
  due: dateKeySchema.nullable().default(null),
  /** Due at the start of this class, when it's tied to one. */
  dueSlotId: z.string().max(8).nullable().default(null),
  doneAt: timestamp.nullable().default(null),
  createdAt: timestamp,
  /** Last write wins on this. */
  updatedAt: timestamp,
});
export type Task = z.infer<typeof taskSchema>;

// ---- Announcements ---------------------------------------------------------------------------------------------------------------

export const announcementSchema = z.object({
  id,
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().max(600),
  tone: z.enum(["info", "warning"]),
  startsAt: timestamp,
  endsAt: timestamp.nullable(),
  createdAt: timestamp,
});
export type Announcement = z.infer<typeof announcementSchema>;

// ---- The bundle --------------------------------------------------------------------------------------------------------------------

/** Everything the app needs, in one request. It's kept on the device, so the app opens from this and works offline. */
export const bundleSchema = z.object({
  user: userSchema,
  timetable: timetableSchema.nullable(),
  school: schoolDataSchema,
  tasks: z.array(taskSchema),
  /** Current ones this student hasn't dismissed. */
  announcements: z.array(announcementSchema),
  imports: z.object({ enabled: z.boolean(), remainingToday: z.number().int() }),
  serverTime: timestamp,
});
export type Bundle = z.infer<typeof bundleSchema>;

export const timetablePutSchema = z.object({ timetable: timetableSchema });

// ---- Importing ------------------------------------------------------------------------------------------------------------------------

/** The browser shrinks the picture to fit before sending it. Vercel turns away anything over 4.5 MB. */
export const IMPORT_MAX_BYTES = 3_500_000;
export const IMPORT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const importResponseSchema = z.object({ draft: importDraftSchema, remainingToday: z.number().int() });
export type ImportResponse = z.infer<typeof importResponseSchema>;

// ---- Feedback --------------------------------------------------------------------------------------------------------------------------

export const feedbackPostSchema = z.object({
  kind: z.enum(["problem", "idea", "other"]),
  message: z.string().trim().min(3).max(2000),
  /** Where they were in the app. */
  page: z.string().max(100).optional(),
});

// ---- Admin ------------------------------------------------------------------------------------------------------------------------------

export const adminOverviewSchema = z.object({
  users: z.object({
    total: z.number(),
    newThisWeek: z.number(),
    activeToday: z.number(),
    withTimetable: z.number(),
    /** Signed up in the last seven days and never opened the link in the email. */
    unconfirmedThisWeek: z.number(),
  }),
  imports: z.object({
    today: z.number(),
    thisMonth: z.number(),
    failedThisMonth: z.number(),
    spendCents: z.number(),
    capCents: z.number(),
    enabled: z.boolean(),
  }),
  /** The last 14 days, oldest first. */
  daily: z.array(z.object({ date: dateKeySchema, signups: z.number(), active: z.number(), imports: z.number() })),
  openFeedback: z.number(),
  /** What the site needs from outside. False when a key is missing, or emails have just been failing. */
  working: z.object({ email: z.boolean(), importing: z.boolean() }),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;

export const adminUserSchema = z.object({
  id,
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  role: z.enum(["student", "admin"]),
  /** In ADMIN_EMAILS, so nobody can change them from here. */
  owner: z.boolean(),
  yearGroup: z.number().nullable(),
  disabled: z.boolean(),
  hasTimetable: z.boolean(),
  importsThisMonth: z.number(),
  lastActiveAt: timestamp.nullable(),
  createdAt: timestamp,
});
export type AdminUser = z.infer<typeof adminUserSchema>;
export const adminUsersSchema = z.object({ users: z.array(adminUserSchema), nextCursor: z.string().nullable(), total: z.number() });
/** Narrows the list of people. */
export const ADMIN_USER_FILTERS = ["everyone", "admins", "off", "unconfirmed"] as const;
export type AdminUserFilter = (typeof ADMIN_USER_FILTERS)[number];
export const adminUserPatchSchema = z.object({ role: z.enum(["student", "admin"]), disabled: z.boolean() }).partial();

export const adminSchoolSchema = z.object({
  school: schoolDataSchema,
  /** Stands for exactly this copy. Sent back when saving, so one admin can't undo another's change without knowing. */
  version: z.string(),
  /** Who a change would affect. */
  usage: z.object({
    years: z.array(z.object({ yearGroup: z.number(), students: z.number(), timetables: z.number(), /** Have swapped weeks A and B for themselves. */ swapped: z.number() })),
    /** How many students have a class in each slot, in timetables for this year or later. */
    slots: z.array(z.object({ yearGroup: z.number(), slotId: z.string(), students: z.number() })),
  }),
});
export type AdminSchool = z.infer<typeof adminSchoolSchema>;
export type SchoolUsage = AdminSchool["usage"];
export const adminSchoolPutSchema = z.object({ school: schoolDataSchema, version: z.string().max(64).optional() });

export const adminSettingsSchema = z.object({
  signupsEnabled: z.boolean(),
  importsEnabled: z.boolean(),
  /** Imports stop for the month when they've cost this much. */
  monthlyCapCents: z.number().int().min(0).max(100_000),
  importsPerDay: z.number().int().min(0).max(50),
});
export type AdminSettings = z.infer<typeof adminSettingsSchema>;

export const adminImportSchema = z.object({
  id,
  userEmail: z.string().nullable(),
  status: z.enum(["ok", "failed"]),
  errorCode: z.string().nullable(),
  model: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  costCents: z.number(),
  durationMs: z.number(),
  issues: z.number(),
  createdAt: timestamp,
});
export type AdminImport = z.infer<typeof adminImportSchema>;

export const announcementInputSchema = announcementSchema.omit({ id: true, createdAt: true });

export const adminFeedbackSchema = z.object({
  id,
  userName: z.string().nullable(),
  userEmail: z.string().nullable(),
  kind: z.enum(["problem", "idea", "other"]),
  message: z.string(),
  page: z.string().nullable(),
  status: z.enum(["open", "done"]),
  createdAt: timestamp,
});
export type AdminFeedback = z.infer<typeof adminFeedbackSchema>;

export const auditEntrySchema = z.object({
  id,
  actorEmail: z.string().nullable(),
  action: z.string(),
  target: z.string().nullable(),
  detail: z.string().nullable(),
  createdAt: timestamp,
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export { schoolDataSchema, weekSchema };
