"use client";

import { useEffect, useRef } from "react";
import { useStage } from "@/components/landing/Stage";
import { SiteFooter, SiteHeader } from "./AuthShell";
import "./auth.css";

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** For a page of words. The ring lights up arc by arc as you read down it. */
export const ReadingShell = ({ year, children }: { year: number; children: React.ReactNode }) => {
  const stage = useStage();
  const slotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const { documentElement: page } = document;
    const read = () => {
      const room = page.scrollHeight - page.clientHeight;
      return room > 8 ? clamp(window.scrollY / room) : 0;
    };
    // The engine redraws whenever the page scrolls, even with reduced motion, so this is always up to date.
    stage.show({
      slot: slotRef.current!,
      attention: 0.35,
      look: arc => {
        const elapsed = clamp(read() * 5 - arc);
        return { lit: elapsed === 0 ? 0 : elapsed < 1 ? 0.8 : 0.5, elapsed: elapsed === 1 ? 1.02 : elapsed, level: 0.4, gone: arc === 3 ? 0.24 : 0 };
      },
    });
  }, [stage]);

  return (
    <div className="auth auth--reading">
      <div className="auth-corner" aria-hidden="true"><div ref={slotRef} className="auth-ring" /></div>
      <SiteHeader />
      <main className="lp-wrap auth-main"><div className="auth-column auth-step">{children}</div></main>
      <SiteFooter year={year} current />
    </div>
  );
};
