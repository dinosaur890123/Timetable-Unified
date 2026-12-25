"use client";

import { useEffect, useRef } from "react";
import { ARC_PATHS } from "./arcs";
import { spinAt, watchSpin } from "./spin";

/** The logo, with one arc lit. In the app that's the period you're in, and it turns when the ring's wound up. */
export const DayMark = ({ lit = 0, size = 26, className }: { lit?: number; size?: number; className?: string }) => {
  const turning = useRef<SVGGElement>(null);
  useEffect(() => {
    let raf = 0;
    const turn = () => {
      const { angle, active } = spinAt();
      if (turning.current) turning.current.style.transform = active ? `rotate(${angle}rad)` : "";
      raf = active ? requestAnimationFrame(turn) : 0;
    };
    const stop = watchSpin(() => { if (!raf) raf = requestAnimationFrame(turn); });
    return () => {
      cancelAnimationFrame(raf);
      stop();
    };
  }, []);
  return (
    <svg viewBox="4 4 40 40" width={size} height={size} aria-hidden="true" className={className}>
      <g ref={turning} fill="none" strokeWidth="4.6" strokeLinecap="round" style={{ transformOrigin: "24px 24px" }}>
        {ARC_PATHS.map((d, i) => <path key={d} d={d} stroke={i === lit ? "var(--accent)" : "currentColor"} style={{ transition: "stroke 300ms ease" }} />)}
      </g>
      <circle cx="24" cy="24" r="3.6" fill="currentColor" />
    </svg>
  );
};
