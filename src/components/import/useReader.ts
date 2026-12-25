"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { store } from "@/lib/client/app";
import { keyOf } from "@/lib/client/import/editor";
import { locate, look, type Box } from "@/lib/client/import/locate";
import { inPieces, pixelsOf, type Picture } from "@/lib/client/import/picture";
import type { BellSchedule, ImportDraft, Week } from "@/lib/timetable/types";
import type { Trouble } from "./ReadingScreen";

export type Job = { picture: Picture; letter: Week | null; trouble: Trouble | null; queued: boolean };
export type Found = { draft: ImportDraft; boxes: Record<string, Box> | null };

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });

const troubleFrom = (error: unknown): Trouble => {
  if (!(error instanceof ApiError)) return { kind: "again", message: "Something went wrong. Try again in a moment." };
  const { code, message, retryAfter } = error;
  switch (code) {
    case "offline": return { kind: "again", message, offline: true };
    case "unauthenticated": return { kind: "sign-in", message: "You’re signed out. Sign in and your picture will be here waiting." };
    case "imports_paused": return { kind: "hand", message };
    // Out for the day, rather than just too quick.
    case "rate_limited": return { kind: retryAfter === undefined || retryAfter > 3600 ? "hand" : "again", message };
    case "not_a_timetable": case "unreadable_image": case "too_large": return { kind: "another", message };
    default: return { kind: "again", message };
  }
};

/** Reads one picture at a time. While the server does its part, this looks for where the classes are, a little at a time. */
export const useReader = (schedule: BellSchedule | null, onFound: (found: Found, job: Job) => void) => {
  const [job, setJob] = useState<Job | null>(null);
  const running = useRef<AbortController | null>(null);
  const found = useRef(onFound);
  useEffect(() => { found.current = onFound; });

  const stop = useCallback(() => {
    running.current?.abort();
    running.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const read = useCallback(async (picture: Picture, letter: Week | null) => {
    stop();
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    const base: Job = { picture, letter, trouble: null, queued: false };
    setJob(base);
    const seen = pixelsOf(picture).then((pixels) => (pixels ? inPieces(look(pixels), signal) : null)).catch(() => null);
    for (let tries = 0; !signal.aborted; tries++) {
      try {
        // Their year group has to have arrived, if they've only just said what it is.
        if (store.get().waiting) await Promise.race([store.settled(), pause(4000, signal)]);
        const { draft } = await api.importImage(picture.blob, letter ?? undefined, signal);
        const places = await Promise.race([seen, pause(400, signal).then(() => null)]);
        if (signal.aborted) return;
        const boxes = places && schedule ? locate(places, draft.lessons.map((l) => keyOf(l.weekday, l.slotId)), schedule) : null;
        running.current = null;
        found.current({ draft, boxes }, base);
        void store.refresh(); // for how many are left today
        return;
      } catch (error) {
        if (signal.aborted) return;
        // One they cancelled or refreshed away from is still being read, and it won't be long.
        if (error instanceof ApiError && error.code === "conflict" && tries < 5) {
          setJob({ ...base, queued: true });
          await pause(5000, signal);
          continue;
        }
        running.current = null;
        return setJob({ ...base, trouble: troubleFrom(error) });
      }
    }
  }, [schedule, stop]);

  /** A picture from before a refresh or signing in, ready to be read. */
  const wait = useCallback((picture: Picture, letter: Week | null) => setJob({ picture, letter, queued: false, trouble: { kind: "waiting", message: "This one hasn’t been read yet. The page closed before it was finished, and we’ve kept your picture." } }), []);
  const clear = useCallback(() => { stop(); setJob(null); }, [stop]);

  // Back online: carry on without being asked.
  const offline = job?.trouble?.offline ? job : null;
  useEffect(() => {
    if (!offline) return;
    const again = () => void read(offline.picture, offline.letter);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [offline, read]);

  return { job, read, wait, clear };
};
