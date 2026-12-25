import { relations, sql } from "drizzle-orm";
import { bigint, boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * `user`, `session`, `account` and `verification` belong to Better Auth, plus a few columns of ours on `user`.
 * Anything a person owns goes when they do. Anything a school owns carries its `schoolId`.
 */

const at = (name: string) => timestamp(name, { withTimezone: true, precision: 3, mode: "date" });
const created = () => at("created_at").notNull().defaultNow();
const updated = () => at("updated_at").notNull().defaultNow();

// ---- Better Auth ---------------------------------------------------------------------------------------------------

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: created(),
    updatedAt: updated(),
    schoolId: text("school_id").notNull(),
    role: text("role", { enum: ["student", "admin"] }).notNull().default("student"),
    yearGroup: integer("year_group"),
    prefs: jsonb("prefs"),
    disabled: boolean("disabled").notNull().default(false),
    lastActiveAt: at("last_active_at"),
  },
  (t) => [index("user_school_created_idx").on(t.schoolId, t.createdAt.desc(), t.id.desc())],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    /** Better Auth wants the column. We never fill it in. */
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("session_user_idx").on(t.userId), index("session_expires_idx").on(t.expiresAt)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** Google's tokens. We never use them, so they're never kept. */
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    /** Hashed with scrypt. */
    password: text("password"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("account_user_idx").on(t.userId), uniqueIndex("account_provider_idx").on(t.providerId, t.accountId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    /** Hashed, so the table can't be used to reset anyone's password. */
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier), index("verification_expires_idx").on(t.expiresAt)],
);

export const userRelations = relations(user, ({ many }) => ({ sessions: many(session), accounts: many(account) }));
export const sessionRelations = relations(session, ({ one }) => ({ user: one(user, { fields: [session.userId], references: [user.id] }) }));
export const accountRelations = relations(account, ({ one }) => ({ user: one(user, { fields: [account.userId], references: [user.id] }) }));

// ---- What a student keeps --------------------------------------------------------------------------------------------

export const timetable = pgTable("timetable", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  data: jsonb("data").notNull(),
  updatedAt: updated(),
});

/** The browser makes the id, so it's only unique within one person's tasks. Someone else using the same id gets their own row. */
export const task = pgTable(
  "task",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    id: uuid("id").notNull(),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    subjectId: text("subject_id"),
    due: date("due", { mode: "string" }),
    dueSlotId: text("due_slot_id"),
    doneAt: at("done_at"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const feedback = pgTable(
  "feedback",
  {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["problem", "idea", "other"] }).notNull(),
    message: text("message").notNull(),
    page: text("page"),
    status: text("status", { enum: ["open", "done"] }).notNull().default("open"),
    createdAt: created(),
  },
  (t) => [index("feedback_school_idx").on(t.schoolId, t.createdAt.desc()), index("feedback_user_idx").on(t.userId)],
);

// ---- The school ------------------------------------------------------------------------------------------------------

/** What an admin has saved. Null means the defaults in src/lib/schools still apply. */
export const schoolConfig = pgTable("school_config", {
  schoolId: text("school_id").primaryKey(),
  data: jsonb("data"),
  settings: jsonb("settings"),
  updatedAt: updated(),
});

export const announcement = pgTable(
  "announcement",
  {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    tone: text("tone", { enum: ["info", "warning"] }).notNull(),
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at"),
    createdAt: created(),
  },
  (t) => [index("announcement_school_idx").on(t.schoolId, t.createdAt.desc())],
);

export const announcementDismissal = pgTable(
  "announcement_dismissal",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    announcementId: text("announcement_id").notNull().references(() => announcement.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.announcementId] }), index("dismissal_announcement_idx").on(t.announcementId)],
);

// ---- Importing -------------------------------------------------------------------------------------------------------

/**
 * One row per screenshot sent to be read: what it cost and whether it worked, never what was in it. When someone deletes
 * their account the row stays, with nothing left to say whose it was.
 */
export const importLog = pgTable(
  "import_log",
  {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    status: text("status", { enum: ["running", "ok", "failed"] }).notNull(),
    errorCode: text("error_code"),
    /** Whether it uses up one of the student's imports for the day. */
    counted: boolean("counted").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** Millionths of a US dollar. While it's running this is the most it could cost. */
    costMicros: bigint("cost_micros", { mode: "number" }).notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
    issues: integer("issues").notNull().default(0),
    createdAt: created(),
  },
  (t) => [
    index("import_log_user_idx").on(t.userId, t.createdAt),
    index("import_log_school_idx").on(t.schoolId, t.createdAt.desc()),
    uniqueIndex("import_log_one_at_a_time_idx").on(t.userId).where(sql`${t.status} = 'running'`),
  ],
);

/** What each month has cost so far. Kept apart from the log, so deleting accounts or old rows can't make room under the cap. */
export const importMonth = pgTable(
  "import_month",
  {
    schoolId: text("school_id").notNull(),
    /** "2027-02", in Sydney time. */
    month: text("month").notNull(),
    spentMicros: bigint("spent_micros", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.month] })],
);

// ---- Running the place -----------------------------------------------------------------------------------------------

/** Who changed what. People are stored by id and looked up when it's read, so a deleted account leaves no name or address. */
export const audit = pgTable(
  "audit",
  {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetUserId: text("target_user_id"),
    target: text("target"),
    detail: text("detail"),
    createdAt: created(),
  },
  (t) => [index("audit_school_idx").on(t.schoolId, t.createdAt.desc()), index("audit_actor_idx").on(t.actorId)],
);

/** How many different people used the app each day. Only a number: which days someone used it isn't kept. */
export const dailyActive = pgTable(
  "daily_active",
  {
    schoolId: text("school_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.date] })],
);

export const rateLimit = pgTable(
  "rate_limit",
  {
    /** Hashed, because it's made from addresses and IPs. */
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    resetAt: at("reset_at").notNull(),
  },
  (t) => [index("rate_limit_reset_idx").on(t.resetAt)],
);

/** When a housekeeping job last ran, so only one request a day does it. */
export const job = pgTable("job", {
  name: text("name").primaryKey(),
  ranAt: at("ran_at").notNull(),
});
