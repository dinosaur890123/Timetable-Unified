"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type InstallEvent = Event & { prompt: () => Promise<void> };

let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offer = event as InstallEvent;
    listeners.forEach((tell) => tell());
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    listeners.forEach((tell) => tell());
  });
}

/** How to put Synchron on this device: `ask` where the browser lets us, `ios` where it has to be done by hand, or nothing. */
export const useInstall = (): { how: "ask" | "ios" | null; ask: () => void } => {
  const available = useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => offer !== null, () => false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    // iPads say they're Macs, but Macs don't have touch screens.
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows
    setIos(Boolean(apple && !standalone));
  }, []);
  return {
    how: available ? "ask" : ios ? "ios" : null,
    ask: () => {
      void offer?.prompt();
      offer = null;
      listeners.forEach((tell) => tell());
    },
  };
};
