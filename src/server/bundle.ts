import "server-only";
import { sql } from "drizzle-orm";
import type { Announcement, Bundle, Task } from "@/lib/api/contract";
import type { CurrentUser } from "./auth/session";
import type { Db } from "./db";
import { announcement, announcementDismissal, importLog, importMonth, schoolConfig, task, timetable } from "./db/schema";
import { importingWorks } from "./import/client";
import { MICROS_PER_CENT } from "./import/models";
import { schoolDataFrom, settingsFrom } from "./school";
import { iso, monthOf, startOfDay } from "./time";
import { tidySaved, timetableFrom } from "./timetables";
import { toUser } from "./users";

type Row = {
  timetable: unknown;
  school: unknown;
  settings: unknown;
  tasks: Task[];
  announcements: Announcement[];
  imports_today: number;
  spent: number;
};

/** Everything the app needs, in one trip to the database (a second one, before this, finds out who's asking). */
export const getBundle = async (db: Db, person: CurrentUser, now = new Date()): Promise<Bundle> => {
  const at = now.toISOString();
  const { rows } = await db.execute<Row>(sql`
    select
      (select ${timetable.data} from ${timetable} where ${timetable.userId} = ${person.id}) as timetable,
      (select ${schoolConfig.data} from ${schoolConfig} where ${schoolConfig.schoolId} = ${person.schoolId}) as school,
      (select ${schoolConfig.settings} from ${schoolConfig} where ${schoolConfig.schoolId} = ${person.schoolId}) as settings,
      (select coalesce(json_agg(json_build_object(
          'id', t.id, 'title', t.title, 'notes', t.notes, 'subjectId', t.subject_id, 'due', t.due, 'dueSlotId', t.due_slot_id,
          'doneAt', t.done_at, 'createdAt', t.created_at, 'updatedAt', t.updated_at) order by t.created_at, t.id), '[]')
        from ${task} t where t.user_id = ${person.id}) as tasks,
      (select coalesce(json_agg(json_build_object(
          'id', a.id, 'title', a.title, 'body', a.body, 'tone', a.tone, 'startsAt', a.starts_at, 'endsAt', a.ends_at,
          'createdAt', a.created_at) order by a.starts_at desc, a.id), '[]')
        from ${announcement} a
        where a.school_id = ${person.schoolId} and a.starts_at <= ${at}::timestamptz and (a.ends_at is null or a.ends_at > ${at}::timestamptz)
          and not exists (select 1 from ${announcementDismissal} d where d.announcement_id = a.id and d.user_id = ${person.id})) as announcements,
      (select count(*)::int from ${importLog}
        where ${importLog.userId} = ${person.id} and ${importLog.counted} and ${importLog.createdAt} >= ${startOfDay(now).toISOString()}::timestamptz) as imports_today,
      (select coalesce(sum(${importMonth.spentMicros}), 0)::float8 from ${importMonth}
        where ${importMonth.schoolId} = ${person.schoolId} and ${importMonth.month} = ${monthOf(now)}) as spent
  `);
  const row = rows[0];
  const settings = settingsFrom(row.settings);
  const enabled = settings.importsEnabled && importingWorks() && row.spent < settings.monthlyCapCents * MICROS_PER_CENT;
  const saved = timetableFrom(row.timetable);
  const { timetable: mine, tasks } = saved ? await tidySaved(db, person.id, person.schoolId, saved, row.tasks) : { timetable: null, tasks: row.tasks };
  return {
    user: toUser(person),
    timetable: mine,
    school: schoolDataFrom(person.schoolId, row.school),
    tasks: tasks.map((t) => ({ ...t, doneAt: iso(t.doneAt), createdAt: iso(t.createdAt), updatedAt: iso(t.updatedAt) })),
    announcements: row.announcements.map((a) => ({ ...a, startsAt: iso(a.startsAt), endsAt: iso(a.endsAt), createdAt: iso(a.createdAt) })),
    imports: { enabled, remainingToday: Math.max(0, settings.importsPerDay - row.imports_today) },
    serverTime: at,
  };
};
