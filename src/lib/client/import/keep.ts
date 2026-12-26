import type { Week } from "@/lib/timetable/types";
import type { WeekDraft } from "./editor";
import type { Box } from "./locate";
import type { Picture } from "./picture";

/**
 * Keeps an unfinished week on this device, so a refresh, a wrong tap on Back or a flat battery loses nothing. It belongs to one
 * student, lasts a day, and goes when it's saved or they sign out. The picture's too big for localStorage, so it's in IndexedDB
 * beside it, and it's forgotten at the same moments.
 */

const DAY = 24 * 3_600_000;
const PREFIX = "synchron:draft:"; // signing out clears everything that starts with synchron:
const PICTURE_DB = "synchron-picture";

/** `new` is a week being added. A saved week being changed has its own, so neither gets in the other's way. */
export type Slot = "new" | "edit-A" | "edit-B";
export type Origin = "picture" | "hand" | "copy" | "edit";

export type Kept = {
  v: 1;
  userId: string;
  at: number;
  origin: Origin;
  yearGroup: number;
  schoolYear: number;
  letter: Week;
  /** Why the week letter needs a look. Null once it's been answered. */
  letterNote: string | null;
  /** What the reader said about the picture as a whole, until it's been read. */
  notices: string[];
  week: WeekDraft;
  /** Where each class is in the picture, when that could be worked out. */
  boxes: Record<string, Box> | null;
  /** They've been asked once about saving with things still to check. */
  asked: boolean;
};
export type Belongs = Pick<Kept, "userId" | "yearGroup" | "schoolYear">;

const looksRight = (kept: Kept | null): kept is Kept =>
  kept?.v === 1 && Array.isArray(kept.week?.subjects) && Array.isArray(kept.week.flags) && Boolean(kept.week.cells && kept.week.last && kept.week.changed) && Array.isArray(kept.notices);

/** False when this browser won't hold on to it, so leaving really would lose it. */
export const keepDraft = (slot: Slot, kept: Omit<Kept, "v" | "at">): boolean => {
  try {
    localStorage.setItem(PREFIX + slot, JSON.stringify({ ...kept, v: 1, at: Date.now() } satisfies Kept));
    return true;
  } catch {
    return false;
  }
};

/** The draft as it's stored, which is the same text until something changes. */
export const storedDraft = (slot: Slot): string | null => {
  try {
    return localStorage.getItem(PREFIX + slot);
  } catch {
    return null;
  }
};

/** Null when there isn't one, it's someone else's, it's for another school year, or it's been there for a day. It follows them to a new year group. */
export const parseDraft = (stored: string | null, { userId, yearGroup, schoolYear }: Belongs, now = Date.now()): Kept | null => {
  try {
    const kept = JSON.parse(stored ?? "null") as Kept | null;
    return looksRight(kept) && kept.userId === userId && kept.schoolYear === schoolYear && now - kept.at < DAY ? (kept.yearGroup === yearGroup ? kept : { ...kept, yearGroup }) : null;
  } catch {
    return null;
  }
};
export const readDraft = (slot: Slot, who: Belongs) => parseDraft(storedDraft(slot), who);

const watchers = new Set<() => void>();
/** Tells you when one's been thrown away. Nothing's said about each change to it, because only the editor cares. */
export const watchDrafts = (tell: () => void) => {
  watchers.add(tell);
  return () => void watchers.delete(tell);
};
export const dropDraft = (slot: Slot) => {
  try {
    localStorage.removeItem(PREFIX + slot);
  } catch {
    // It was never kept.
  }
  watchers.forEach((tell) => tell());
};

// ---- The picture ----------------------------------------------------------------------------------------------------------------------

type KeptPicture = Picture & { userId: string; at: number };

const withStore = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(PICTURE_DB, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("picture");
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = opening.onblocked = () => reject(opening.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction("picture", mode);
      const request = run(transaction.objectStore("picture"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
};

/** Never throws. If it can't be kept, the week's still there without it. */
export const keepPicture = (picture: Picture, userId: string): Promise<void> =>
  withStore("readwrite", (store) => store.put({ ...picture, userId, at: Date.now() } satisfies KeptPicture, "latest")).then(() => {}, () => {});

export const readKeptPicture = async (userId: string): Promise<Picture | null> => {
  const kept = await withStore("readonly", (store) => store.get("latest") as IDBRequest<KeptPicture | undefined>).catch(() => undefined);
  if (!kept) return null;
  if (kept.userId === userId && Date.now() - kept.at < DAY && kept.blob instanceof Blob) return { blob: kept.blob, width: kept.width, height: kept.height };
  await dropPicture();
  return null;
};

export const dropPicture = (): Promise<void> => withStore("readwrite", (store) => store.clear()).then(() => {}, () => {});
