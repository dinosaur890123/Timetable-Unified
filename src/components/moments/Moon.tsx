"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./moments.css";

const SEEN = "synchron:moon";
const LENGTH = 5600;
const LEAVING = 800;

/**
 * Past midnight, the moon comes up once. It plays the first time the app is open after twelve each night, whether that's someone
 * arriving or someone still here as the day turns over. Any press, key or scroll sends it away.
 */
export const Moon = ({ night, headline, detail }: { night: string; headline: string; detail: string }) => {
  const [stage, setStage] = useState<"waiting" | "up" | "leaving" | "gone">("waiting");
  const sky = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(SEEN) === night) return;
    } catch {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Not over the top of something they've opened, and not in a tab nobody's looking at.
    const waiting = setInterval(() => {
      if (document.hidden || document.querySelector("dialog[open]")) return;
      clearInterval(waiting);
      try {
        localStorage.setItem(SEEN, night);
      } catch {
        return;
      }
      setStage("up");
    }, 500);
    return () => clearInterval(waiting);
  }, [night]);

  useEffect(() => {
    if (stage !== "up") return;
    let moon: { destroy: () => void } | null = null;
    let gone = false;
    const leave = () => setStage("leaving");
    import("./moon").then(({ createMoon }) => {
      if (gone || !sky.current) return;
      moon = createMoon(sky.current);
      if (!moon) setStage("gone");
    }).catch(() => setStage("gone"));
    const timer = setTimeout(leave, LENGTH);
    const events = ["pointerdown", "keydown", "wheel", "touchmove"];
    events.forEach((type) => window.addEventListener(type, leave, { passive: true }));
    return () => {
      gone = true;
      clearTimeout(timer);
      events.forEach((type) => window.removeEventListener(type, leave));
      setTimeout(() => moon?.destroy(), LEAVING);
    };
  }, [stage]);

  useEffect(() => {
    if (stage !== "leaving") return;
    const timer = setTimeout(() => setStage("gone"), LEAVING);
    return () => clearTimeout(timer);
  }, [stage]);

  if (stage !== "up" && stage !== "leaving") return null;
  return createPortal(
    // The page's own heading says the same thing, and that's the one to read out.
    <div className="midnight" data-leaving={stage === "leaving" ? "" : undefined} aria-hidden="true">
      <div ref={sky} className="midnight__sky" />
      <div className="midnight__words">
        <p className="midnight__headline">{headline}</p>
        <p className="midnight__detail">{detail}</p>
      </div>
    </div>,
    document.body,
  );
};
