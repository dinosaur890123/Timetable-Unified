"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Box } from "@/lib/client/import/locate";
import { placeOf } from "@/lib/client/import/editor";
import type { Dots, Landing } from "./dots/engine";

/** Where a class would be in a picture that's nothing but a timetable. Near enough for the dots, when it couldn't be found. */
const guess = (key: string, block: DOMRect, column: DOMRect): Box => {
  const { weekday } = placeOf(key);
  return { x: (weekday - 1) / 5, y: 0.08 + 0.9 * ((block.top - column.top) / Math.max(1, column.height)), w: 0.2, h: 0.9 * (block.height / Math.max(1, column.height)) };
};

/** What's on screen for the dots to become: the classes of the week, or on a phone, today's and the rest in miniature. */
const landingsIn = (root: HTMLElement, boxes: Record<string, Box> | null): Landing[] => {
  const inView = (rect: DOMRect) => rect.width > 0 && rect.right > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight && rect.bottom > 0;
  const landings = new Map<string, Landing>();
  for (const element of root.querySelectorAll<HTMLElement>("[data-key][data-subject], [data-mini][data-subject]")) {
    const key = element.dataset.key ?? element.dataset.mini!;
    const to = element.getBoundingClientRect();
    if (landings.has(key) && element.dataset.mini) continue;
    if (!inView(to)) continue;
    const column = element.parentElement!.getBoundingClientRect();
    landings.set(key, {
      from: boxes?.[key] ?? guess(key, to, column), to, colour: getComputedStyle(element).backgroundColor,
      after: (placeOf(key).weekday - 1) * 0.045 + 0.06 * ((to.top - column.top) / Math.max(1, column.height)),
    });
  }
  return [...landings.values()];
};

/**
 * The screenshot turning into the week. `cover` starts it over the picture, `land` sends it to the grid, and everything else is a way
 * to stop. Without it (reduced motion, no WebGL, a slow device) `covered` just stays false.
 */
export const useDots = () => {
  const dots = useRef<Dots | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [covered, setCovered] = useState(false);
  /** It's been tried here and can't be done. */
  const [cant, setCant] = useState(false);

  const stop = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    dots.current = null;
    setCovered(false);
  }, []);
  useEffect(() => stop, [stop]);

  const cover = useCallback((image: HTMLImageElement, picture: Blob) => {
    if (controller.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setCant(true);
    const mine = new AbortController();
    controller.current = mine;
    const corner = parseFloat(getComputedStyle(image).borderTopLeftRadius) || 0;
    const block = 0.5625 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    void (async () => {
      const { createDots } = await import("./dots/engine");
      await image.decode().catch(() => {});
      if (mine.signal.aborted) return;
      const made = await createDots({
        picture, corners: { from: corner, to: block },
        stage: () => { const { left, top, width, height } = image.getBoundingClientRect(); return width ? { left, top, width, height } : null; },
        onReady: () => setCovered(true),
        onGiveUp: () => { dots.current = null; setCant(true); setCovered(false); },
      }, mine.signal);
      if (mine.signal.aborted) return made?.destroy();
      dots.current = made;
      if (!made) setCant(true);
    })().catch(() => setCant(true));
  }, []);

  const gather = useCallback(async () => {
    const mine = controller.current;
    await dots.current?.gather();
    if (controller.current === mine) stop();
  }, [stop]);

  /** Resolves once the real week should be showing. Straight away, if there's nothing to wait for or they'd rather get on with it. */
  const land = useCallback(async (root: HTMLElement, boxes: Record<string, Box> | null) => {
    const mine = dots.current;
    const landings = mine ? landingsIn(root, boxes) : [];
    if (!mine || !landings.length) return stop();
    const skip = () => mine.destroy();
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "resize"] as const;
    events.forEach((name) => window.addEventListener(name, skip, { passive: true }));
    await mine.land(landings);
    events.forEach((name) => window.removeEventListener(name, skip));
    // The dots have become the blocks, so the blocks can take over underneath them.
    mine.leave(220);
    dots.current = null;
    controller.current = null;
  }, [stop]);

  return { covered, cant, cover, gather, land, stop, active: useCallback(() => dots.current !== null, []) };
};
