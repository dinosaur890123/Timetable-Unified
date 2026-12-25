import { z } from "zod";

/**
 * The shared shape of everything the app shows. The server validates with these schemas, the browser reads the types,
 * and the screenshot parser has to produce them. Change them here and nowhere else.
 */

export const WEEKS = ["A", "B"] as const;
export const weekSchema = z.enum(WEEKS);
export type Week = z.infer<typeof weekSchema>;

/** Monday is 1, Friday is 5. */
export const weekdaySchema = z.number().int().min(1).max(5);

export const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const clockSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

// ---- Bells ---------------------------------------------------------------------------------------------------------

/** `class` is a numbered period, `home` is roll call (Hive at SGHS), `break` is recess or lunch. */
export const slotKindSchema = z.enum(["class", "home", "break"]);
export type SlotKind = z.infer<typeof slotKindSchema>;

export const bellSlotSchema = z
  .object({
    id: z.string().min(1).max(8),
    label: z.string().min(1).max(24),
    kind: slotKindSchema,
    start: clockSchema,
    end: clockSchema,
    /** Outside the normal day (periods 0 and 6). Only shown to someone who has a class in it. */
    optional: z.boolean().optional(),
  })
  .refine((slot) => slot.end > slot.start, { message: "A slot has to end after it starts", path: ["end"] });
export type BellSlot = z.infer<typeof bellSlotSchema>;

export const bellScheduleSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  /** The year groups this is the normal day for. Empty for a one-off day, which is only used through a calendar day. */
  yearGroups: z.array(z.number().int().min(7).max(12)),
  slots: z
    .array(bellSlotSchema)
    .min(1)
    .max(20)
    .refine((slots) => new Set(slots.map((s) => s.id)).size === slots.length, { message: "Two slots share an id" })
    .refine((slots) => slots.every((s, i) => i === 0 || s.start >= slots[i - 1].end), {
      message: "Slots have to be in order and can't overlap",
    }),
});
export type BellSchedule = z.infer<typeof bellScheduleSchema>;

// ---- The school calendar --------------------------------------------------------------------------------------------

export const termSchema = z
  .object({
    id: z.string().min(1).max(16), // "2027-1"
    name: z.string().min(1).max(24), // "Term 1"
    /** First and last days for students. */
    start: dateKeySchema,
    end: dateKeySchema,
    /** Monday of the week the school calls week 1, which can come before students are back. */
    weekOne: dateKeySchema,
    /** Whether week 1 is an A or a B week. Weeks alternate from there until the term ends. */
    weekOneLetter: weekSchema,
    /** Someone has checked that letter against the school's own calendar. Until then it's our best guess. */
    letterChecked: z.boolean().optional(),
  })
  .refine((t) => t.end >= t.start, { message: "A term has to end after it starts", path: ["end"] });
export type Term = z.infer<typeof termSchema>;

export const calendarDaySchema = z.object({
  date: dateKeySchema,
  /** `off` means no school. `bells` means school runs to a different schedule. `note` just says something. */
  type: z.enum(["off", "bells", "note"]),
  label: z.string().min(1).max(80),
  scheduleId: z.string().max(64).nullish(),
  /** Only these year groups. Everyone when missing or empty. */
  yearGroups: z.array(z.number().int().min(7).max(12)).nullish(),
});
export type CalendarDay = z.infer<typeof calendarDaySchema>;

export const schoolDataSchema = z.object({
  terms: z.array(termSchema),
  days: z.array(calendarDaySchema),
  schedules: z.array(bellScheduleSchema),
});
export type SchoolData = z.infer<typeof schoolDataSchema>;

// ---- A student's timetable -------------------------------------------------------------------------------------------

/** Index into the app's palette of subject colours, so a theme can redraw them. */
export const SUBJECT_COLOURS = 12;

export const subjectSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  short: z.string().trim().min(1).max(12),
  colour: z.number().int().min(0).max(SUBJECT_COLOURS - 1),
});
export type Subject = z.infer<typeof subjectSchema>;

export const lessonSchema = z.object({
  week: weekSchema,
  weekday: weekdaySchema,
  slotId: z.string().min(1).max(8),
  subjectId: z.string().min(1).max(40),
  teacher: z.string().trim().max(60).nullish(),
  room: z.string().trim().max(24).nullish(),
});
export type Lesson = z.infer<typeof lessonSchema>;

export const timetableSchema = z
  .object({
    yearGroup: z.number().int().min(7).max(12),
    /** The calendar year it belongs to. A timetable from last year is offered for replacement, never shown as current. */
    schoolYear: z.number().int().min(2020).max(2100),
    subjects: z.array(subjectSchema).max(40),
    lessons: z.array(lessonSchema).max(200),
  })
  .refine((t) => new Set(t.subjects.map((s) => s.id)).size === t.subjects.length, { message: "Two subjects share an id" })
  .refine((t) => t.lessons.every((l) => t.subjects.some((s) => s.id === l.subjectId)), {
    message: "A lesson points at a subject that isn't there",
  })
  .refine((t) => new Set(t.lessons.map((l) => `${l.week}${l.weekday}${l.slotId}`)).size === t.lessons.length, {
    message: "Two lessons share a slot",
  });
export type Timetable = z.infer<typeof timetableSchema>;

// ---- What the parser returns -------------------------------------------------------------------------------------------

/** Why the student should look at something before saving. */
export const importIssueSchema = z.object({
  weekday: weekdaySchema.nullable(),
  slotId: z.string().nullable(),
  field: z.enum(["subject", "teacher", "room", "slot", "week", "general"]),
  message: z.string().max(200),
});
export type ImportIssue = z.infer<typeof importIssueSchema>;

/** One screenshot is one week. It's a draft: nothing is saved until the student has checked it. */
export const importDraftSchema = z.object({
  /** Null when the screenshot doesn't say, so the student is asked. */
  week: weekSchema.nullable(),
  subjects: z.array(subjectSchema),
  lessons: z.array(lessonSchema.omit({ week: true })),
  issues: z.array(importIssueSchema),
});
export type ImportDraft = z.infer<typeof importDraftSchema>;
