"use client";

import { useSyncExternalStore } from "react";

/** Nothing but a finger to use it with, so there's no point talking about keys. */
export const TOUCH_ONLY = "(hover: none) and (pointer: coarse)";

/** Whether a media query matches. For behaviour: use CSS for how things look. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (tell) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", tell);
      return () => media.removeEventListener("change", tell);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
