import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { announcementInputSchema, type Announcement } from "@/lib/api/contract";
import type { CurrentUser } from "../auth/session";
import type { Db } from "../db";
import { announcement } from "../db/schema";
import { ApiError } from "../http/errors";
import { record } from "./audit";

const time = z.iso.datetime({ offset: true });
/** The contract, with times that have to be real ones. */
export const inputSchema = announcementInputSchema.extend({ startsAt: time, endsAt: time.nullable() });
type Input = z.infer<typeof inputSchema>;

const toAnnouncement = (row: typeof announcement.$inferSelect): Announcement => ({
  id: row.id,
  title: row.title,
  body: row.body,
  tone: row.tone,
  startsAt: row.startsAt.toISOString(),
  endsAt: row.endsAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

const checkTimes = (startsAt: Date, endsAt: Date | null) => {
  if (endsAt && endsAt <= startsAt) throw new ApiError("bad_request", "It has to end after it starts.");
};

export const listAnnouncements = async (db: Db, schoolId: string) =>
  (await db.select().from(announcement).where(eq(announcement.schoolId, schoolId)).orderBy(desc(announcement.createdAt), desc(announcement.id)).limit(200)).map(toAnnouncement);

export const createAnnouncement = async (db: Db, actor: CurrentUser, input: Input): Promise<Announcement> => {
  const startsAt = new Date(input.startsAt);
  const endsAt = input.endsAt === null ? null : new Date(input.endsAt);
  checkTimes(startsAt, endsAt);
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(announcement).values({ ...input, startsAt, endsAt, id: crypto.randomUUID(), schoolId: actor.schoolId }).returning();
    await record(tx, actor, { action: "announcement.create", target: row.title });
    return toAnnouncement(row);
  });
};

const mine = (actor: CurrentUser, id: string) => and(eq(announcement.id, id), eq(announcement.schoolId, actor.schoolId));
const gone = () => new ApiError("not_found", "That announcement isn't there any more.");

export const updateAnnouncement = (db: Db, actor: CurrentUser, id: string, patch: Partial<Input>): Promise<Announcement> =>
  db.transaction(async (tx) => {
    const [before] = await tx.select().from(announcement).where(mine(actor, id)).for("update");
    if (!before) throw gone();
    const startsAt = patch.startsAt === undefined ? before.startsAt : new Date(patch.startsAt);
    const endsAt = patch.endsAt === undefined ? before.endsAt : patch.endsAt === null ? null : new Date(patch.endsAt);
    checkTimes(startsAt, endsAt);
    const [row] = await tx.update(announcement).set({ ...patch, startsAt, endsAt }).where(mine(actor, id)).returning();
    await record(tx, actor, { action: "announcement.update", target: row.title });
    return toAnnouncement(row);
  });

export const deleteAnnouncement = (db: Db, actor: CurrentUser, id: string) =>
  db.transaction(async (tx) => {
    const [row] = await tx.delete(announcement).where(mine(actor, id)).returning();
    if (row) await record(tx, actor, { action: "announcement.delete", target: row.title });
  });
