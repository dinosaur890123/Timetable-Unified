import "server-only";
import { and, count, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { ADMIN_USER_FILTERS, type AdminUser, type AdminUserFilter, type adminUserPatchSchema, type adminUsersSchema } from "@/lib/api/contract";
import type { CurrentUser } from "../auth/session";
import type { Db, Tx } from "../db";
import { importLog, session, timetable, user, verification } from "../db/schema";
import { adminEmails } from "../env";
import { cleanText } from "../http/body";
import { ApiError } from "../http/errors";
import { startOfMonth } from "../time";
import { isOwner, roleOf } from "../users";
import { record } from "./audit";

const PAGE = 30;

/** Written out, because inside a select from one table Drizzle leaves the table's name off, and the subqueries below would read their own `id`. */
const userId = sql.raw('"user"."id"');

const shown = (now: Date) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  emailVerified: user.emailVerified,
  role: user.role,
  yearGroup: user.yearGroup,
  disabled: user.disabled,
  lastActiveAt: user.lastActiveAt,
  createdAt: user.createdAt,
  hasTimetable: sql<boolean>`exists (select 1 from ${timetable} where ${timetable.userId} = ${userId})`,
  importsThisMonth: sql<number>`(select count(*)::int from ${importLog} where ${importLog.userId} = ${userId} and ${importLog.createdAt} >= ${startOfMonth(now).toISOString()}::timestamptz)`,
});

type Row = Omit<AdminUser, "owner" | "lastActiveAt" | "createdAt"> & { lastActiveAt: Date | null; createdAt: Date };
const toAdminUser = (row: Row): AdminUser => ({ ...row, role: roleOf(row), owner: isOwner(row), lastActiveAt: row.lastActiveAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString() });

/** Where a page ended: when the last person joined, and their id in case two joined at the same moment. */
const encodeCursor = (row: Row) => Buffer.from(`${row.createdAt.toISOString()} ${row.id}`).toString("base64url");
const decodeCursor = (cursor: string): { at: string; id: string } => {
  const [at = "", id = ""] = Buffer.from(cursor, "base64url").toString("utf8").split(" ");
  if (!/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(at) || Number.isNaN(Date.parse(at)) || !/^[\w-]{1,64}$/.test(id)) throw new ApiError("bad_request", "That page isn't there. Start the search again.");
  return { at, id };
};

const isFilter = (value: string | null): value is AdminUserFilter => ADMIN_USER_FILTERS.some((filter) => filter === value);
/** Owners count as admins, though it isn't written on their row. */
const only = (filter: AdminUserFilter): SQL | undefined => {
  if (filter === "off") return eq(user.disabled, true);
  if (filter === "unconfirmed") return eq(user.emailVerified, false);
  if (filter === "everyone") return undefined;
  const owners = [...adminEmails()];
  return or(eq(user.role, "admin"), owners.length ? and(eq(user.emailVerified, true), inArray(sql`lower(${user.email})`, owners)) : undefined);
};

type Search = { query: string; cursor: string | null; show: string | null };

export const listUsers = async (db: Db, schoolId: string, { query, cursor, show }: Search, now = new Date()): Promise<z.infer<typeof adminUsersSchema>> => {
  const words = cleanText(query).trim().slice(0, 100);
  const pattern = `%${words.replace(/[\\%_]/g, "\\$&")}%`;
  const matching: SQL | undefined = and(eq(user.schoolId, schoolId), words ? or(ilike(user.name, pattern), ilike(user.email, pattern)) : undefined, isFilter(show) ? only(show) : undefined);
  const from = cursor ? decodeCursor(cursor) : null;
  const [rows, [{ total }]] = await Promise.all([
    db
      .select(shown(now))
      .from(user)
      .where(and(matching, from ? sql`(${user.createdAt}, ${user.id}) < (${from.at}::timestamptz, ${from.id})` : undefined))
      .orderBy(sql`${user.createdAt} desc`, sql`${user.id} desc`)
      .limit(PAGE + 1),
    db.select({ total: count() }).from(user).where(matching),
  ]);
  const page = rows.slice(0, PAGE);
  return { users: page.map(toAdminUser), nextCursor: rows.length > PAGE ? encodeCursor(page[PAGE - 1]) : null, total };
};

/** The person being changed, locked until it's done. Admins only see their own school, and never change themselves or an owner. */
const lockTarget = async (tx: Tx, actor: CurrentUser, id: string) => {
  if (id === actor.id) throw new ApiError("forbidden", "You can't do that to your own account here.");
  const [target] = await tx.select().from(user).where(and(eq(user.id, id), eq(user.schoolId, actor.schoolId))).for("update");
  if (!target) throw new ApiError("not_found", "That person isn't here any more.");
  if (isOwner(target)) throw new ApiError("forbidden", "They're an owner, set in ADMIN_EMAILS, so they can only be changed there.");
  return target;
};

export const patchUser = async (db: Db, actor: CurrentUser, id: string, patch: z.infer<typeof adminUserPatchSchema>): Promise<AdminUser> => {
  await db.transaction(async (tx) => {
    const target = await lockTarget(tx, actor, id);
    if (patch.role !== undefined && patch.role !== target.role) {
      if (patch.role === "admin" && !target.emailVerified) throw new ApiError("conflict", "They haven't confirmed their email address yet, so they can't be an admin.");
      await tx.update(user).set({ role: patch.role, updatedAt: new Date() }).where(eq(user.id, id));
      await record(tx, actor, { action: "user.role", targetUserId: id, detail: patch.role === "admin" ? "Made an admin" : "Made a student" });
    }
    if (patch.disabled !== undefined && patch.disabled !== target.disabled) {
      await tx.update(user).set({ disabled: patch.disabled, updatedAt: new Date() }).where(eq(user.id, id));
      if (patch.disabled) {
        await tx.delete(session).where(eq(session.userId, id));
        await tx.delete(verification).where(eq(verification.value, id));
      }
      await record(tx, actor, { action: patch.disabled ? "user.disable" : "user.enable", targetUserId: id });
    }
  });
  const [row] = await db.select(shown(new Date())).from(user).where(eq(user.id, id));
  if (!row) throw new ApiError("not_found", "That person isn't here any more.");
  return toAdminUser(row);
};

export const deleteUser = (db: Db, actor: CurrentUser, id: string) =>
  db.transaction(async (tx) => {
    await lockTarget(tx, actor, id);
    await record(tx, actor, { action: "user.delete", targetUserId: id });
    await tx.delete(verification).where(eq(verification.value, id));
    await tx.delete(user).where(eq(user.id, id));
  });
