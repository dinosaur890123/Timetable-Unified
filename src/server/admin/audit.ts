import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { AuditEntry } from "@/lib/api/contract";
import type { Db, Tx } from "../db";
import { audit, user } from "../db/schema";

type Actor = { id: string; schoolId: string };
type Entry = { action: string; targetUserId?: string; target?: string | null; detail?: string | null };

/** Writes down who did what. Goes in the same transaction as the change, so there's never one without the other. */
export const record = (tx: Tx, actor: Actor, { action, targetUserId, target, detail }: Entry) =>
  tx.insert(audit).values({ id: crypto.randomUUID(), schoolId: actor.schoolId, actorId: actor.id, action, targetUserId, target: target?.slice(0, 200), detail: detail?.slice(0, 500) });

/** Addresses are looked up now, not stored then, so someone who has deleted their account isn't named here either. */
export const listAudit = async (db: Db, schoolId: string): Promise<AuditEntry[]> => {
  const actor = alias(user, "actor");
  const subject = alias(user, "subject");
  const rows = await db
    .select({
      id: audit.id,
      actorEmail: actor.email,
      action: audit.action,
      target: sql<string | null>`coalesce(${subject.email}, ${audit.target}, case when ${audit.targetUserId} is not null then 'Deleted account' end)`,
      detail: audit.detail,
      createdAt: audit.createdAt,
    })
    .from(audit)
    .leftJoin(actor, eq(actor.id, audit.actorId))
    .leftJoin(subject, eq(subject.id, audit.targetUserId))
    .where(eq(audit.schoolId, schoolId))
    .orderBy(desc(audit.createdAt), desc(audit.id))
    .limit(200);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
};
