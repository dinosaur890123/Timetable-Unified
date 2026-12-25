"use client";

import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { createRingField, type RingField, type Scene } from "./ringField";
import "./stage.css";

export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Stage = {
  /** True until a page has put the ring up, so the first one can make an entrance. */
  isEmpty: () => boolean;
  /** Hand the ring to a page. `words` are spelled out in dots, and only when the stage was empty. */
  show: (scene: Scene, words?: Element[]) => RingField;
};

const StageContext = createContext<Stage | null>(null);

export const useStage = () => {
  const stage = useContext(StageContext);
  if (!stage) throw new Error("useStage needs a Stage around it");
  return stage;
};

/**
 * The dark ground behind every signed-out page, with one canvas that stays put while the pages change on top of it. That's
 * what lets the ring glide from the landing page to a form instead of starting again.
 */
export const Stage = ({ children }: { children: React.ReactNode }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<RingField | null>(null);

  const stage = useMemo<Stage>(() => ({
    isEmpty: () => !fieldRef.current,
    show: (scene, words = []) => {
      if (fieldRef.current) fieldRef.current.show(scene);
      else fieldRef.current = createRingField({ host: hostRef.current!, scene, words, reducedMotion: prefersReducedMotion() });
      return fieldRef.current;
    },
  }), []);

  useEffect(() => () => {
    fieldRef.current?.destroy();
    fieldRef.current = null;
  }, []);

  return (
    <div className="lp-stage">
      <div ref={hostRef} className="lp-field" aria-hidden="true" />
      <StageContext value={stage}>{children}</StageContext>
    </div>
  );
};
